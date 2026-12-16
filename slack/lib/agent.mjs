// Runs one turn of a thread's agent: Claude Code (through the Agent SDK) working in the
// thread's folder, on the key of the person who started the thread, with only the
// tools the guard allows and four of the bot's own: open_app, look, act, post_file.
import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { existsSync, statSync, mkdirSync } from "node:fs";
import { join, resolve, extname, basename } from "node:path";
import { makeGuard, inside, BUILT_IN_TOOLS } from "./guard.mjs";
import { systemPrompt } from "./prompt.mjs";
import { openApp, look, act, mayOpen } from "./browser.mjs";

const POSTABLE = new Set([".mp4", ".gif", ".jpg", ".jpeg", ".png", ".webp", ".md", ".html", ".pdf", ".zip"]);
const ok = (text) => ({ content: [{ type: "text", text }] });
const fail = (text) => ({ content: [{ type: "text", text }], isError: true });
const brief = (page) => JSON.stringify(page);

function studioTools({ thread, apps, dataDir, gateway, slack, posted }) {
  const job = thread.jobDir;
  return createSdkMcpServer({
    name: "studio",
    version: "1.0.0",
    tools: [
      tool(
        "open_app",
        "Opens this thread's recording browser on an app from the app list (by its key) or on a public web address the person gave, and returns what is on the page: each visible control and heading with its text, a CSS selector and its box.",
        { app: z.string().optional().describe("The app's key from the app list"), url: z.string().optional().describe("A web address, or a page inside the app") },
        async ({ app, url }) => {
          try {
            const a = app ? apps[app] : null;
            if (app && !a) return fail(`No app called "${app}" is set up. Set up: ${Object.keys(apps).join(", ") || "none"}.`);
            const page = await openApp({
              port: thread.port,
              jobDir: job,
              url: url || a?.url,
              sessionFile: a?.session ? resolve(dataDir, a.session) : null,
              gateway,
              apps,
            });
            return ok(`Recording browser open on port ${thread.port}.\n${brief(page)}`);
          } catch (e) {
            return fail(`Could not open it: ${e.message}`);
          }
        }
      ),
      tool(
        "look",
        "Lists what is on the recording browser's page now (text, CSS selector and box for each visible control and heading) and saves a picture of it to ./look.jpg, which you can Read.",
        {},
        async () => {
          try {
            return ok(brief(await look({ port: thread.port, shotPath: join(job, "look.jpg") })));
          } catch (e) {
            return fail(e.message);
          }
        }
      ),
      tool(
        "act",
        'Does one thing on the recording browser\'s page, then returns the page as look does. target is "css=<selector>" or "text=<visible words>". It never types into password, code or card fields.',
        {
          do: z.enum(["goto", "click", "type", "press", "scroll", "back"]),
          target: z.string().optional(),
          text: z.string().optional().describe("What to type"),
          key: z.enum(["Enter", "Escape", "Tab", "ArrowDown", "ArrowUp", "Backspace"]).optional(),
          url: z.string().optional(),
          by: z.number().optional().describe("Pixels to scroll; negative goes up"),
        },
        async (step) => {
          try {
            return ok(brief(await act({ port: thread.port, step, apps })));
          } catch (e) {
            return fail(e.message);
          }
        }
      ),
      tool(
        "post_file",
        "Posts a file from this thread's folder into the Slack thread: a video, GIF, picture, help article or deck.",
        { path: z.string(), comment: z.string().optional().describe("One short line shown with the file") },
        async ({ path, comment }) => {
          const full = resolve(job, path);
          if (!inside(job, full) || inside(join(job, "profile"), full)) return fail("Only files inside this thread's folder can be posted.");
          if (!existsSync(full) || !statSync(full).isFile()) return fail(`There is no file at ${path}.`);
          if (!POSTABLE.has(extname(full).toLowerCase())) return fail(`Files of this kind are not posted: ${extname(full)}`);
          try {
            await slack.filesUploadV2({ channel_id: thread.channel, thread_ts: thread.ts, file: full, filename: basename(full), ...(comment ? { initial_comment: comment } : {}) });
            posted.push(extname(full).toLowerCase());
            return ok("Posted to the thread.");
          } catch (e) {
            return fail(`Slack refused the file: ${e.data?.error || e.message}`);
          }
        }
      ),
    ],
  });
}

/** The environment the agent runs with: never the bot's own Slack tokens or secret. */
export function agentEnv({ apiKey, jobDir }) {
  const keep = ["PATH", "HOME", "LANG", "LC_ALL", "DEMO_BROWSER", "TZ", "NODE_OPTIONS", "DEMO_VOICE_ENGINE", "DEMO_PIPER_VOICES", "DEMO_WHISPER_MODELS"];
  const env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  const tmp = join(jobDir, "tmp");
  mkdirSync(tmp, { recursive: true });
  return { ...env, TMPDIR: tmp, ANTHROPIC_API_KEY: apiKey, CLAUDE_AGENT_SDK_CLIENT_APP: "product-studio-slack/1.0" };
}

/**
 * Runs one turn. say(text) posts the agent's words to the thread as they come.
 * Resolves { sessionId, cost, error, posted } (posted: the kinds of file sent to the thread).
 */
export async function runTurn({ prompt, thread, apiKey, apps, cfg, slack, say, abort }) {
  const check = makeGuard({ jobDir: thread.jobDir, repoDir: cfg.repoDir, port: thread.port, mayOpen: (u) => mayOpen(u, apps) });
  let sessionId = thread.sessionId;
  const posted = [];
  let result = null;
  let error = null;
  const q = query({
    prompt,
    options: {
      cwd: thread.jobDir,
      model: cfg.model,
      effort: cfg.effort,
      resume: thread.sessionId || undefined,
      env: agentEnv({ apiKey, jobDir: thread.jobDir }),
      settingSources: [],
      tools: BUILT_IN_TOOLS,
      mcpServers: { studio: studioTools({ thread, apps, dataDir: cfg.dataDir, gateway: cfg.gateway, slack, posted }) },
      permissionMode: "default",
      canUseTool: async (name, input) => {
        const why = check(name, input);
        return why ? { behavior: "deny", message: why } : { behavior: "allow", updatedInput: input };
      },
      hooks: {
        PreToolUse: [
          {
            hooks: [
              async (input) => {
                const why = check(input.tool_name, input.tool_input || {});
                return why ? { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: why } } : {};
              },
            ],
          },
        ],
      },
      systemPrompt: { type: "preset", preset: "claude_code", append: systemPrompt({ repoDir: cfg.repoDir, port: thread.port }) },
      maxTurns: cfg.maxTurns,
      maxBudgetUsd: cfg.maxUsdPerTurn,
      abortController: abort,
      stderr: (d) => cfg.log?.(`[agent ${thread.id}] ${d}`),
    },
  });
  try {
    for await (const m of q) {
      if (m.session_id) sessionId = m.session_id;
      // A failed request comes back as an assistant message with error set: the bot
      // reports those itself, in words the person can act on.
      if (m.type === "assistant" && !m.parent_tool_use_id && !m.error) {
        for (const b of m.message?.content || []) if (b.type === "text" && b.text.trim()) await say(b.text.trim());
      }
      if (m.type === "result") result = m;
    }
  } catch (e) {
    error = abort?.signal.aborted ? "stopped" : e.message;
  }
  if (result?.is_error && !error) error = result.subtype === "error_max_budget_usd" ? "budget" : result.subtype === "error_max_turns" ? "turns" : result.result || result.subtype;
  return { sessionId, cost: result?.total_cost_usd ?? null, error, posted };
}
