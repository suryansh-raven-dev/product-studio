#!/usr/bin/env node
// Builds a terminal page for demos of command-line products: one self-contained HTML
// file that looks like a terminal window and plays a written session. The shot list
// then records it like any other page: it types each command with a "type" step,
// presses Enter with a "key" step, and the page prints that command's output.
// Nothing is really run, so the demo is the same every time and shows no private paths.
//   node terminal.mjs <session.json> --out <folder>/terminal.html
//
// session.json:
//   { "title": "my-project",            the window's title (optional)
//     "prompt": "$",                    the prompt sign (optional)
//     "theme": "dark" | "light",        (optional, dark)
//     "accent": "#7ee787",              the prompt's colour (optional)
//     "commands": [
//       { "run": "npm install acme",    what the shot list types (for the record; the page
//                                       prints whatever was typed)
//         "output": ["added 12 packages", "+ done in 2s", "! 1 warning", "# a quiet note"],
//         "ms": 900 } ] }               how long the output takes to print (optional)
// An output line starting "+ " is green, "! " red, "# " dim; the mark is not shown.
//
// On the page: css=#prompt is the line being typed; css=#cmd-1, css=#out-1, css=#step-1 are
// the first command, its output and both together (then -2, -3 ...), for "focus" steps.
// The prompt hides while output prints: "wait" for css=#prompt after each Enter. After the
// last command's output, css=#done appears.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "./lib/cdp.mjs";

const args = parseArgs(process.argv.slice(2));
const die = (m) => { console.error(m); process.exit(2); };
if (!args._[0] || !args.out) die("usage: terminal.mjs <session.json> --out <folder>/terminal.html");

let session;
try {
  session = JSON.parse(readFileSync(args._[0], "utf8"));
} catch (e) {
  die(`Could not read ${args._[0]}: ${e.message}`);
}
const problems = [];
if (!Array.isArray(session.commands) || !session.commands.length) problems.push('"commands" must list at least one command');
(session.commands || []).forEach((c, i) => {
  if (typeof c.run !== "string" || !c.run.trim()) problems.push(`command ${i + 1}: "run" is the command text`);
  if (c.output && !(Array.isArray(c.output) && c.output.every((l) => typeof l === "string"))) problems.push(`command ${i + 1}: "output" is a list of lines`);
  if ((c.output || []).length > 40) problems.push(`command ${i + 1}: more than 40 lines of output will not be read; keep the lines that matter`);
  if (c.run.length > 70) problems.push(`command ${i + 1}: longer than 70 characters, it would not fit one line at a readable size`);
});
if (session.theme && !["dark", "light"].includes(session.theme)) problems.push('"theme" is dark or light');
if (session.accent && !/^#[0-9a-f]{3,8}$/i.test(session.accent)) problems.push('"accent" is a colour like #7ee787');
if (problems.length) die(problems.join("\n"));

const light = session.theme === "light";
const C = light
  ? { page: "#eef1f5", win: "#ffffff", bar: "#e6e9ee", text: "#1f2328", dim: "#6e7781", ok: "#1a7f37", bad: "#cf222e", accent: session.accent || "#0969da", edge: "#d0d7de" }
  : { page: "#0b0e14", win: "#11151c", bar: "#1a1f29", text: "#e6edf3", dim: "#7d8590", ok: "#7ee787", bad: "#ff7b72", accent: session.accent || "#7ee787", edge: "#262c36" };
// The session travels as JSON inside the page; "<" is escaped so no line can close the script.
const data = JSON.stringify({ title: String(session.title || "terminal"), prompt: String(session.prompt || "$"), commands: session.commands.map((c) => ({ output: c.output || [], ms: Math.max(0, Math.min(8000, Number(c.ms) || 0)) })) }).replace(/</g, "\\u003c");

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Terminal</title>
<meta name="theme-color" content="${C.accent}">
<style>
  :root { --accent: ${C.accent}; }
  html, body { height: 100%; margin: 0; }
  body { background: ${C.page}; color: ${C.text}; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; display: grid; place-items: center; }
  #term { width: min(1100px, 86vw); height: min(680px, 82vh); background: ${C.win}; border: 1px solid ${C.edge}; border-radius: 12px; box-shadow: 0 30px 80px rgba(0,0,0,${light ? 0.18 : 0.5}); display: flex; flex-direction: column; overflow: hidden; }
  #bar { height: 40px; background: ${C.bar}; display: flex; align-items: center; padding: 0 14px; gap: 8px; border-bottom: 1px solid ${C.edge}; flex: none; }
  #bar i { width: 12px; height: 12px; border-radius: 50%; background: ${C.edge}; }
  #bar h1 { flex: 1; margin: 0 50px 0 0; text-align: center; font-size: 13px; font-weight: 500; color: ${C.dim}; }
  #screen { flex: 1; overflow: hidden; padding: 20px 24px; display: flex; flex-direction: column; justify-content: flex-start; font: 19px/1.6 ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace; }
  #lines { display: flex; flex-direction: column; }
  .cmd, #now { display: flex; gap: 12px; white-space: pre; }
  .sign { color: var(--accent); font-weight: 600; }
  .out { white-space: pre-wrap; margin: 2px 0 12px; }
  .out div { min-height: 1.6em; }
  .ok { color: ${C.ok}; } .bad { color: ${C.bad}; } .dim { color: ${C.dim}; }
  #prompt { flex: 1; background: none; border: 0; outline: 0; color: inherit; font: inherit; padding: 0; caret-color: var(--accent); }
  #done { width: 4px; height: 4px; }
</style></head>
<body>
<main id="term">
  <div id="bar"><i></i><i></i><i></i><h1 id="title"></h1></div>
  <div id="screen"><div id="lines"></div><div id="now"><span class="sign"></span><input id="prompt" autofocus autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Command line"></div></div>
</main>
<script type="application/json" id="session">${data}</script>
<script>
  const S = JSON.parse(document.getElementById("session").textContent);
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  $("title").textContent = S.title;
  document.querySelector("#now .sign").textContent = S.prompt;
  const input = $("prompt"), lines = $("lines"), screen = $("screen"), now = $("now");
  let at = 0, busy = false;
  const keep = () => { input.focus(); const over = lines.scrollHeight + now.offsetHeight + 40 - screen.clientHeight; lines.style.marginTop = over > 0 ? -over + "px" : "0"; };
  document.addEventListener("click", keep);
  input.addEventListener("blur", () => setTimeout(keep, 0));
  input.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter" || busy || !input.value.trim()) return;
    e.preventDefault();
    busy = true;
    const n = at + 1, c = S.commands[at] || { output: [], ms: 0 };
    const step = el("div"); step.id = "step-" + n;
    const cmd = el("div", "cmd"); cmd.id = "cmd-" + n;
    cmd.append(el("span", "sign", S.prompt), el("span", "", input.value));
    const out = el("div", "out"); out.id = "out-" + n;
    step.append(cmd, out); lines.append(step);
    input.value = ""; now.style.visibility = "hidden"; keep();
    const gap = c.output.length ? c.ms / c.output.length : 0;
    for (const raw of c.output) {
      if (gap) await new Promise((r) => setTimeout(r, gap));
      const mark = { "+ ": "ok", "! ": "bad", "# ": "dim" }[raw.slice(0, 2)];
      out.append(el("div", mark || "", mark ? raw.slice(2) : raw)); keep();
    }
    at++; busy = false; now.style.visibility = "visible"; keep();
    if (at >= S.commands.length && !$("done")) { const d = el("span"); d.id = "done"; d.setAttribute("aria-label", "session finished"); screen.append(d); }
  });
  keep();
</script>
</body></html>
`;
const out = resolve(String(args.out));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`terminal page: ${out}`);
console.log(`In the shot list: "url": "${out.split(/[\\/]/).pop()}", "ready": "css=#prompt". For each command: a "type" step (no target) with its text, then a "key" step with "Enter", then "wait" for css=#prompt (it comes back when the output has finished); css=#done appears after the last.`);
session.commands.forEach((c, i) => console.log(`  ${i + 1}. ${c.run}  ->  css=#cmd-${i + 1}, css=#out-${i + 1}, css=#step-${i + 1}`));
