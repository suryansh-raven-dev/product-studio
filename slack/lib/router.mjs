// The bot's Slack side, without Slack's library, so it can be tested with a fake client.
// One demo = one thread. The person who starts it owns it: only their messages reach the
// agent, and every turn runs on their own Claude key. A thread runs one turn at a time;
// messages that arrive meanwhile are handed over together when the turn ends.
import { mkdirSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { threadKey } from "./store.mjs";
import { takeFile } from "./files.mjs";
import { firstPrompt, replyPrompt } from "./prompt.mjs";

export const HELP = [
  "*Product Studio* makes narrated demo videos of a web app, or polishes a recording you already have.",
  "• `/demo` starts a thread (add what you want, e.g. `/demo how to create a task in Harbor`). You can also mention me in a channel.",
  "• In the thread, answer my questions, or drop your own recordings, clips or screenshots.",
  "• Type `stop` in the thread to stop what I am doing, and `done` when you have your video (I then delete the thread's files).",
  "• `/demo key` adds your Claude API key (each video runs on your own key). `/demo forget` removes it.",
].join("\n");

const MAX_MARKDOWN = 11000;

export function createRouter({ slack, keys, threads, apps, cfg, runTurn, closeBrowser, botToken, fetchImpl, costs }) {
  const live = new Map(); // thread id -> { abort, pending: [] }
  let running = 0;
  const waiting = [];
  const slot = () => (running < cfg.maxJobs ? (running++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
  const free = () => (waiting.length ? waiting.shift()() : running--);

  async function post(thread, text, extra = {}) {
    for (let i = 0; i < text.length; i += MAX_MARKDOWN) {
      const part = text.slice(i, i + MAX_MARKDOWN);
      await slack.chat.postMessage({ channel: thread.channel, thread_ts: thread.ts, text: part.slice(0, 3000), blocks: [{ type: "markdown", text: part }], ...extra });
    }
  }
  const note = (thread, text) => slack.chat.postMessage({ channel: thread.channel, thread_ts: thread.ts, text, blocks: [{ type: "context", elements: [{ type: "mrkdwn", text }] }] });
  const react = (channel, ts, name, on) => (on ? slack.reactions.add({ channel, timestamp: ts, name }) : slack.reactions.remove({ channel, timestamp: ts, name })).catch(() => {});

  const keyButton = (channel) => [
    { type: "section", text: { type: "mrkdwn", text: "Each video runs on your own Claude API key. Add yours once; only you can use it." } },
    { type: "actions", elements: [{ type: "button", action_id: "add_key", text: { type: "plain_text", text: "Add My Claude Key" }, style: "primary", value: channel || "" }] },
  ];

  function open(channel, ts, user) {
    const id = threadKey(channel, ts);
    const jobDir = join(cfg.dataDir, "jobs", id);
    mkdirSync(join(jobDir, "out"), { recursive: true });
    return threads.put(id, { id, channel, ts, owner: user, jobDir, port: threads.freePort(), created: Date.now(), sessionId: null });
  }

  async function turn(thread, prompt, { cue } = {}) {
    const state = live.get(thread.id) || { pending: [] };
    live.set(thread.id, state);
    if (state.abort) {
      state.pending.push({ prompt, cue });
      return;
    }
    state.abort = new AbortController();
    if (cue) react(thread.channel, cue, "hourglass_flowing_sand", true);
    if (running >= cfg.maxJobs) await note(thread, "Another demo is being made right now; I'll start as soon as it finishes.");
    await slot();
    try {
      const apiKey = keys.get(thread.owner);
      if (!apiKey) {
        await slack.chat.postMessage({ channel: thread.channel, thread_ts: thread.ts, text: "Add your Claude key to go on.", blocks: keyButton(thread.channel) });
        return;
      }
      const current = threads.get(thread.id) || thread;
      const r = await runTurn({ prompt, thread: current, apiKey, apps, cfg, slack, say: (t) => post(current, t), abort: state.abort });
      // What this thread has used since its last finished video is that video's cost.
      const spent = (current.spent || 0) + (r.cost || 0);
      const sinceVideo = (current.sinceVideo || 0) + (r.cost || 0);
      const video = (r.posted || []).includes(".mp4");
      if (video) costs?.add(sinceVideo);
      threads.put(thread.id, { ...(r.sessionId ? { sessionId: r.sessionId } : {}), spent, sinceVideo: video ? 0 : sinceVideo });
      const cost = r.cost != null ? `This step used $${r.cost.toFixed(2)} on your Claude key${spent > r.cost + 0.005 ? `; $${spent.toFixed(2)} so far in this thread` : ""}.` : null;
      if (r.error === "stopped") await note(thread, "Stopped. Tell me what to do next.");
      else if (r.error === "budget") await note(thread, `I stopped at this step's limit of $${cfg.maxUsdPerTurn}. Reply to carry on.`);
      else if (r.error && /401|authentication|invalid x-api-key|api key/i.test(r.error)) {
        await slack.chat.postMessage({ channel: thread.channel, thread_ts: thread.ts, text: "Your Claude key was refused.", blocks: [{ type: "section", text: { type: "mrkdwn", text: "Your Claude key was refused. Add a working one, then reply here." } }, ...keyButton(thread.channel).slice(1)] });
      } else if (r.error) await note(thread, `Something went wrong: ${String(r.error).slice(0, 300)}. Reply to try again.`);
      else if (cost) await note(thread, cost);
    } finally {
      free();
      if (cue) react(thread.channel, cue, "hourglass_flowing_sand", false);
      state.abort = null;
      const next = state.pending.splice(0);
      if (next.length) turn(thread, next.map((n) => n.prompt).join("\n\n"), { cue: next.at(-1).cue });
    }
  }

  /** What a video is likely to cost, from what finished videos here really cost. */
  function estimate() {
    const cap = `I stop any single step at $${cfg.maxUsdPerTurn}, and show what each step used.`;
    const past = costs?.summary();
    if (!past) return `This runs on your own Claude key. Too few videos have been made here to estimate the cost yet. ${cap}`;
    const money = (n) => `$${n.toFixed(2)}`;
    return `This runs on your own Claude key. The last ${past.count} videos made here cost ${money(past.low)} to ${money(past.high)} each, typically about ${money(past.typical)}. ${cap}`;
  }

  /** /demo, or a mention outside a thread: a new demo thread under parentTs (or a new post). */
  async function start({ channel, user, text, parentTs }) {
    if (!keys.has(user)) return { ephemeral: { text: "Add your Claude key first.", blocks: keyButton(channel) } };
    let ts = parentTs;
    if (!ts) {
      try {
        ts = (await slack.chat.postMessage({ channel, text: `<@${user}> is making a demo video${text ? `: ${text}` : ""}. Reply in this thread.` })).ts;
      } catch (e) {
        const why = e.data?.error;
        return { ephemeral: { text: why === "not_in_channel" || why === "channel_not_found" ? "Invite me to this channel first: `/invite @Product Studio`." : `I could not post here (${why || e.message}).` } };
      }
    }
    const thread = open(channel, ts, user);
    await note(thread, estimate()).catch(() => {});
    turn(thread, firstPrompt({ user, text, apps }));
    return { thread };
  }

  async function command({ channel, user, text = "", triggerId }) {
    const words = text.trim();
    const verb = words.toLowerCase();
    if (verb === "help") return { ephemeral: { text: HELP } };
    if (verb === "key") return { modal: keyModal(channel), triggerId };
    if (verb === "forget") return { ephemeral: { text: keys.forget(user) ? "Your Claude key is removed." : "I had no key for you." } };
    return start({ channel, user, text: words });
  }

  async function message(ev) {
    if (ev.bot_id || (ev.subtype && ev.subtype !== "file_share")) return;
    const parent = ev.thread_ts;
    if (!parent) return;
    const thread = threads.get(threadKey(ev.channel, parent));
    if (!thread || thread.closed) return;
    if (ev.user !== thread.owner) {
      await slack.chat.postEphemeral({ channel: ev.channel, thread_ts: parent, user: ev.user, text: `This demo belongs to <@${thread.owner}>, so I only follow their messages here. Type \`/demo\` to start your own.` }).catch(() => {});
      return;
    }
    const said = (ev.text || "").trim();
    if (/^stop$/i.test(said)) {
      const state = live.get(thread.id);
      if (state?.abort) state.abort.abort();
      else await note(thread, "Nothing is running.");
      return;
    }
    if (/^done$/i.test(said)) return finish(thread, "Done. I have deleted this thread's files and recordings; the videos posted here stay.");
    const files = [];
    const skipped = [];
    for (const f of ev.files || []) {
      try {
        files.push(await takeFile(f, { dir: join(thread.jobDir, "inputs"), token: botToken, fetchImpl }));
      } catch (e) {
        skipped.push(e.message);
      }
    }
    await turn(thread, replyPrompt({ user: ev.user, text: said, files, skipped }), { cue: ev.ts });
  }

  /** Mentions: a mention in a known thread is an ordinary reply (the message event has it). */
  async function mention(ev) {
    const parent = ev.thread_ts || ev.ts;
    if (threads.get(threadKey(ev.channel, parent))) return;
    const text = (ev.text || "").replace(/<@[A-Z0-9]+>/g, "").trim();
    const r = await start({ channel: ev.channel, user: ev.user, text, parentTs: parent });
    if (r.ephemeral) await slack.chat.postEphemeral({ channel: ev.channel, thread_ts: parent, user: ev.user, ...r.ephemeral }).catch(() => {});
  }

  async function finish(thread, words) {
    live.get(thread.id)?.abort?.abort();
    await closeBrowser({ port: thread.port, jobDir: thread.jobDir }).catch(() => {});
    // The agent keeps its conversation under ~/.claude/projects/<its folder>: it goes too.
    try {
      rmSync(join(homedir(), ".claude", "projects", realpathSync(thread.jobDir).replace(/[^A-Za-z0-9]/g, "-")), { recursive: true, force: true });
    } catch {}
    rmSync(thread.jobDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    threads.remove(thread.id);
    live.delete(thread.id);
    if (words) await note(thread, words).catch(() => {});
  }

  /** Deletes threads older than the configured number of days (their sign-ins and footage). */
  async function sweep(now = Date.now()) {
    for (const t of Object.values(threads.all())) {
      if (now - t.created > cfg.jobTtlDays * 864e5 && !live.get(t.id)?.abort) await finish(t, `This demo thread is ${cfg.jobTtlDays} days old, so I have deleted its files. Type \`/demo\` to start a new one.`);
    }
  }

  return { command, message, mention, start, finish, sweep, keyModal };
}

export function keyModal(channel) {
  return {
    type: "modal",
    callback_id: "key_modal",
    private_metadata: channel || "",
    title: { type: "plain_text", text: "Your Claude Key" },
    submit: { type: "plain_text", text: "Save" },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: "Videos you start run on this key, and only for you. It is stored encrypted on the bot's server. Make one in the Claude Console under API keys, and set a monthly limit there." } },
      { type: "input", block_id: "key", label: { type: "plain_text", text: "API key" }, element: { type: "plain_text_input", action_id: "value", placeholder: { type: "plain_text", text: "sk-ant-…" } } },
    ],
  };
}
