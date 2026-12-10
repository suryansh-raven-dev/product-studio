#!/usr/bin/env node
// One command for the whole run: voice, record, edit, gate. Stops at the first
// step that fails, so a clip that reaches "gate PASS" has all three guarantees.
//   node make.mjs <demo.json> (--port 9333 | --headless) [--out <file.mp4>] [--work <dir>] [--shape wide|square|vertical]
//   node make.mjs <demo.json> --clean        delete the work folder when the clip is approved
import { readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { tmpdir, homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cdp.mjs";
import { specProblems, coverSay } from "./lib/timeline.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
const specPath = args._[0];
if (!specPath) {
  console.error("usage: make.mjs <demo.json> (--port <n> | --headless) [--out <file.mp4>] [--work <dir>] [--shape wide|square|vertical] | --clean");
  process.exit(2);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
if (!/^[a-z0-9][a-z0-9-]*$/.test(spec.name || "")) throw new Error('The shot list needs a "name" in lowercase-with-dashes.');
const work = resolve(args.work || join(tmpdir(), "product-demo", spec.name));
const out = resolve(args.out || join(homedir(), "Downloads", `${spec.name}-demo.mp4`));

if (args.clean) {
  rmSync(work, { recursive: true, force: true });
  console.log(`Removed ${work}`);
  process.exit(0);
}
if (!args.port && !args.headless) {
  console.error("Say where to record: --port <n> (the signed-in recording browser) or --headless (no sign-in needed).");
  process.exit(2);
}
const problems = specProblems(spec);
if (problems.length) {
  console.error(`The shot list is not ready:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
mkdirSync(work, { recursive: true });
const step = (label, cmd, argv) => {
  console.log(`\n== ${label}`);
  const r = spawnSync(cmd, argv, { stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`\n${label} failed. Fix it and run again; nothing was delivered.`);
    process.exit(r.status || 1);
  }
};
// The voice also reads the cover slide, as a scene of its own ahead of the rest.
const voiced = join(work, "voiced.json");
writeFileSync(voiced, JSON.stringify({ ...spec, scenes: [{ id: "cover", say: coverSay(spec.cover) }, ...spec.scenes, ...(spec.closing ? [{ id: "closing", say: coverSay(spec.closing) }] : [])] }));
// Two voices, one output shape. Siri voices exist only on a Mac; everywhere
// else, and whenever the shot list names a "...Neural" voice, the Microsoft
// neural voice is used (through edge-tts, run by uv when present, else python).
const neural = /Neural$/.test(spec.voice || "") || process.platform !== "darwin";
if (neural) {
  const script = join(here, "narrate_edge.py");
  const has = (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0;
  if (has("uv")) step("voice", "uv", ["run", "--quiet", "--with", "edge-tts", script, voiced, work]);
  else step("voice", has("python3") ? "python3" : "python", [script, voiced, work]);
} else step("voice", "swift", [join(here, "narrate.swift"), voiced, work]);
step("record", "node", [join(here, "record.mjs"), specPath, "--work", work, ...(args.headless ? ["--headless"] : ["--port", String(args.port)]), ...(args.shape ? ["--shape", String(args.shape)] : [])]);
step("edit", "node", [join(here, "compose.mjs"), "--work", work, "--out", out, ...(args.fps ? ["--fps", String(args.fps)] : []), ...(args.scale ? ["--scale", String(args.scale)] : [])]);
step("gate", "node", [join(here, "check.mjs"), "--work", work]);
console.log(`\nWork folder (delete with --clean once approved): ${work}`);
