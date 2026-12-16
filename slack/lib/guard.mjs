// What the agent may do on the server. The bot checks every tool call twice: in a
// PreToolUse hook (it runs for every call, even one Claude Code would allow by itself)
// and in canUseTool (so nothing waits on a permission prompt nobody can answer).
// Files: read inside this thread's folder or the repository, write only inside the
// thread's folder, never the browser profile or the sign-in. Commands: one program from
// a short list, plain arguments, no shell.
import { resolve, relative, isAbsolute } from "node:path";
import { readFileSync } from "node:fs";

const READ = new Set(["Read", "Glob", "Grep"]);
const WRITE = new Set(["Write", "Edit", "MultiEdit"]);
const HARMLESS = new Set(["TodoWrite"]);
const SCRIPTS = ["make.mjs", "styles.mjs", "find.mjs", "guide.mjs", "deck.mjs", "terminal.mjs", "reference.mjs"];
// The tools for a video the person already has. They write beside the files they are
// given, so everything they are pointed at must be in the thread's own folder.
const PY_SCRIPTS = ["transcribe.py", "clips.py", "dub.py"];
const PROGRAMS = new Set(["ls", "mkdir", "cp", "mv", "ffmpeg", "ffprobe", "du", "file"]);
const WRITERS = new Set(["mkdir", "cp", "mv", "ffmpeg"]);
const SHELL = /[;&|`$<>\\\n\r*?~{}()!#]/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// ffmpeg can be told to read its filters, commands or playlists from a file, and what that
// file names is never checked here: a filter script could draw any file on the server into a
// picture. So no options that read such a file or widen what ffmpeg opens, and no playlists.
const FFMPEG_OPTION = /^--?(\/|filter(_complex)?_script\b|protocol_(whitelist|blacklist)\b|allowed_(segment_)?extensions\b|extension_picky\b|enable_drefs\b|use_absolute_path\b|safe\b|[vasf]?pre\b|init_hw_device\b)/i;
const FFMPEG_FILTER = /\b(a?sendcmd|a?zmq|ladspa|lv2|frei0r(_src)?)\b/i;
const PLAYLIST = /\.(m3u8?|mpd|ffconcat|ism|sdp)$/i;
const PLAYLIST_FORMAT = /^(concat|hls|applehttp|dash|imf|sdp|tee)$/i;

export function inside(dir, p) {
  const rel = relative(dir, p);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Splits a command on spaces, honouring '…' and "…". Null for unbalanced quotes. */
export function words(command) {
  const out = [];
  let cur = "";
  let quote = null;
  let quoted = false;
  for (const ch of command) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      quoted = true;
    } else if (/\s/.test(ch)) {
      if (cur || quoted) out.push(cur);
      cur = "";
      quoted = false;
    } else cur += ch;
  }
  if (quote) return null;
  if (cur || quoted) out.push(cur);
  return out;
}

/** Every web address written anywhere in a shot list. */
export function addressesIn(value, out = []) {
  if (typeof value === "string") {
    if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(value.trim())) out.push(value.trim());
  } else if (value && typeof value === "object") for (const v of Object.values(value)) addressesIn(v, out);
  return out;
}

export function makeGuard({ jobDir, repoDir, port, mayOpen = () => true, toolPrefix = "mcp__studio__" }) {
  const job = resolve(jobDir);
  const repo = resolve(repoDir);
  // Of the repository, only the skill, the chat engine and their guides: the bot's own
  // folder can hold its settings file and, without Docker, its data.
  const shared = ["product-demo", "chat", "examples", "CHAT.md", "AGENTS.md"].map((p) => resolve(repo, p));
  const skillScripts = resolve(repo, "product-demo", "scripts");
  const chatEngine = resolve(repo, "chat", "chat_video.py");
  const secret = [resolve(job, "profile"), resolve(job, "session.json")];
  const at = (p) => resolve(job, String(p));
  const hidden = (p) => secret.some((d) => inside(d, at(p)));
  const readable = (p) => (inside(job, at(p)) || shared.some((d) => inside(d, at(p)))) && !hidden(p);
  const writable = (p) => inside(job, at(p)) && !hidden(p);
  const pathLike = (w) => w.includes("/") || w.startsWith(".");

  function command(text) {
    if (typeof text !== "string" || !text.trim()) return "an empty command";
    if (SHELL.test(text)) return "pipes, variables, redirects and wildcards are not allowed here: run one program with plain arguments";
    const w = words(text);
    if (!w || !w.length) return "the quotes in that command do not balance";
    const [program, ...rest] = w;
    let args = rest;
    let own = false; // every path must be the thread's own
    if (program === "node") {
      const script = rest[0] ? at(rest[0]) : "";
      if (!SCRIPTS.some((s) => script === resolve(skillScripts, s))) return `node may only run the skill's scripts: ${SCRIPTS.join(", ")}`;
      args = rest.slice(1);
    } else if (program === "python3" || program === "python") {
      const script = rest[0] ? at(rest[0]) : "";
      own = PY_SCRIPTS.some((s) => script === resolve(skillScripts, s));
      if (script !== chatEngine && !own) return `python may only run the chat engine (chat/chat_video.py) and the skill's ${PY_SCRIPTS.join(", ")}`;
      args = rest.slice(1);
    } else if (!PROGRAMS.has(program)) return `"${program}" is not one of the programs this bot runs`;
    const writes = WRITERS.has(program) || own;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (SCHEME.test(a)) return "web addresses cannot go in a command; open them with the open_app tool";
      if (a.includes("/") && /[=:]/.test(a)) return `${a}: a path cannot be part of an option or filter here`;
      if (program === "ffmpeg" || program === "ffprobe") {
        if (PLAYLIST_FORMAT.test(a) || PLAYLIST.test(a)) return "ffmpeg's concat and playlist readers are not allowed here";
        if (FFMPEG_OPTION.test(a)) return `${a} is not allowed here: write the filters in the command itself`;
        if (FFMPEG_FILTER.test(a)) return "that filter reads its commands from outside the command line and is not allowed here";
      }
      if (a === "--port" && Number(args[i + 1]) !== port) return `this thread's recording browser is on port ${port}`;
      if ((a === "--out" || a === "--work") && !writable(args[i + 1] ?? "")) return `${a} must point inside this thread's folder`;
      if (a === "--headless") return `record in this thread's browser instead: open it with open_app, then pass --port ${port}`;
      if (pathLike(a) && !(writes ? writable(a) : readable(a))) return `${a} is outside this thread's folder`;
    }
    // A shot list opens its own addresses: they must be ones the bot may open.
    const list = program === "node" && args.find((a) => a.endsWith(".json"));
    if (list && inside(job, at(list))) {
      let spec = null;
      try {
        spec = JSON.parse(readFileSync(at(list), "utf8"));
      } catch {}
      const bad = addressesIn(spec).find((u) => !mayOpen(u));
      if (bad) return `the shot list opens ${bad}, which the bot does not open: only public web pages and the apps an admin set up`;
    }
    return null;
  }

  /** Null when the call may run, else the reason it may not. */
  return function check(name, input = {}) {
    if (name.startsWith(toolPrefix) || HARMLESS.has(name)) return null;
    if (READ.has(name)) {
      for (const p of [input.file_path, input.path, input.pattern && isAbsolute(input.pattern) ? input.pattern.split(/[*?{[]/)[0] : null]) {
        if (p != null && !readable(p)) return `${p} is outside this thread's folder`;
      }
      if (typeof input.pattern === "string" && input.pattern.includes("..")) return "a search may not climb out of this thread's folder";
      return null;
    }
    if (WRITE.has(name)) return writable(input.file_path ?? "") ? null : "files may only be written inside this thread's folder";
    if (name === "Bash") return command(input.command);
    return `${name} is not available to this bot`;
  };
}

/** The base set of built-in tools the agent gets; anything else does not exist for it. */
export const BUILT_IN_TOOLS = ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "TodoWrite"];
