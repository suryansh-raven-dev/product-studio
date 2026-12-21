#!/usr/bin/env node
// One command for the whole run: voice, record, edit, gate. Stops at the first
// step that fails, so a clip that reaches "gate PASS" has all three guarantees.
//   node make.mjs <demo.json> (--port 9333 | --headless) [--out <file.mp4>] [--work <dir>] [--shape wide|square|vertical]
//                [--outputs video,thumbnail,gif,guide,deck] [--lang <code>|base] [--silent]
//   --silent: the clip with captions and no voice, to approve before anything is voiced
//   node make.mjs <demo.json> --clean        delete the work folder when the clip is approved
import { readFileSync, writeFileSync, rmSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname, resolve, basename } from "node:path";
import { tmpdir, homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/cdp.mjs";
import { specProblems, placeProblems, coverSay, localize, OUTPUTS, MUSIC_VOLUME, PIPER_VOICE } from "./lib/timeline.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
const specPath = args._[0];
if (!specPath) {
  console.error("usage: make.mjs <demo.json> (--port <n> | --headless) [--out <file.mp4>] [--work <dir>] [--shape wide|square|vertical] [--outputs video,thumbnail,gif,guide,deck] [--lang <code>|base] [--silent] | --clean");
  process.exit(2);
}
const whole = JSON.parse(readFileSync(specPath, "utf8"));
if (!/^[a-z0-9][a-z0-9-]*$/.test(whole.name || "")) throw new Error('The shot list needs a "name" in lowercase-with-dashes.');
const codes = Object.keys(whole.languages || {});
const lang = args.lang && args.lang !== "base" ? String(args.lang) : null;
const tag = (path, code) => (code ? path.replace(/(\.mp4)?$/i, `.${code}$1`) : path);
const baseWork = resolve(args.work || join(tmpdir(), "product-demo", whole.name));
const baseOut = resolve(args.out || join(homedir(), "Downloads", `${whole.name}-${args.silent ? "silent" : "demo"}.mp4`));
const work = lang ? `${baseWork}.${lang}` : baseWork;
const out = tag(baseOut, lang);

if (args.clean) {
  for (const w of [baseWork, ...codes.map((c) => `${baseWork}.${c}`)]) rmSync(w, { recursive: true, force: true });
  console.log(`Removed ${baseWork}${codes.length ? ` and its ${codes.length} language folders` : ""}`);
  process.exit(0);
}
if (!args.port && !args.headless) {
  console.error("Say where to record: --port <n> (the signed-in recording browser) or --headless (no sign-in needed).");
  process.exit(2);
}
const problems = [...placeProblems(whole, dirname(resolve(specPath))), ...specProblems(args.shape ? { ...whole, shape: String(args.shape) } : whole)]; // judged in the shape this run delivers
if (problems.length) {
  console.error(`The shot list is not ready:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
const outputs = args.outputs ? String(args.outputs).split(",").map((o) => o.trim()).filter(Boolean) : args.silent ? ["video"] : whole.outputs || ["video", "thumbnail"];
for (const o of outputs) {
  if (!OUTPUTS.includes(o)) {
    console.error(`--outputs: "${o}" is not one of: ${OUTPUTS.join(", ")}`);
    process.exit(2);
  }
}
const spec = localize(whole, lang);
// Background music is off unless the shot list names a track (the user's own, or one find.mjs took).
const musicFile = whole.music?.file ? resolve(dirname(resolve(specPath)), whole.music.file) : null;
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
// A silent cut has none of them: words are timed as a voice would speak them, over silence.
// Three voices, one output shape. Siri voices exist only on a Mac. A Piper voice
// (named like en_US-lessac-high, or DEMO_VOICE_ENGINE=piper) is free and offline on every
// system. Otherwise, off a Mac or for a "...Neural" voice, the Microsoft neural voice is
// used (through edge-tts). Both Python voices are run by uv when present, else python.
const has = (cmd) => spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0;
const python = (script, pkg) => (has("uv") ? step("voice", "uv", ["run", "--quiet", "--with", pkg, script, voiced, work]) : step("voice", has("python3") ? "python3" : "python", [script, voiced, work]));
const named = spec.voice || "";
const piper = PIPER_VOICE.test(named) || (!named && process.env.DEMO_VOICE_ENGINE === "piper");
if (args.silent) step("silent cut", "node", [join(here, "narrate_silent.mjs"), voiced, work]);
else if (piper) python(join(here, "narrate_piper.py"), "piper-tts[alignment]==1.9.0");
else if (/Neural$/.test(named) || process.platform !== "darwin") python(join(here, "narrate_edge.py"), "edge-tts==7.4.2");
else step("voice", "swift", [join(here, "narrate.swift"), voiced, work]);
step("record", "node", [join(here, "record.mjs"), specPath, "--work", work, ...(args.headless ? ["--headless"] : ["--port", String(args.port)]), ...(args.shape ? ["--shape", String(args.shape)] : []), ...(lang ? ["--lang", lang] : [])]);
step("edit", "node", [join(here, "compose.mjs"), "--work", work, "--out", out, ...(args.fps ? ["--fps", String(args.fps)] : []), ...(args.scale ? ["--scale", String(args.scale)] : []), ...(musicFile ? ["--music", musicFile, "--music-volume", String(whole.music.volume ?? MUSIC_VOLUME)] : [])]);
step("gate", "node", [join(here, "check.mjs"), "--work", work]);

// The same recording, in its other forms. Only after the gate has passed.
const beside = (suffix) => out.replace(/\.mp4$/i, "") + suffix;
// A borrowed track carries its credit (find.mjs records it beside the file).
const borrowed = (() => { try { return (JSON.parse(readFileSync(join(work, "timeline.json"), "utf8")).effects || []).filter((e) => e.kind === "cutaway" && e.creditLine); } catch { return []; } })();
if (borrowed.length && !musicFile) {
  writeFileSync(beside("-credits.txt"), ["Credits for the pictures in this video. Paste them where the video is posted.", "", ...borrowed.map((e) => e.creditLine), ...(borrowed.some((e) => e.shareAlike) ? ["", "A picture here is share-alike (CC BY-SA): a video that uses it is shared under the same licence."] : [])].join("\n") + "\n");
  console.log(`\ncredits OK: ${beside("-credits.txt")}`);
}
if (musicFile) {
  let credit = null;
  try { credit = JSON.parse(readFileSync(join(dirname(musicFile), "credits.json"), "utf8"))[basename(musicFile)]; } catch { /* the user's own track: nothing to credit */ }
  if (credit) {
    writeFileSync(beside("-credits.txt"), ["Credit for the music in this video. Paste it where the video is posted.", "", `"${credit.title}" by ${credit.author}, ${String(credit.licenceName).replace(/ \(.*/, "")}${credit.licenceUrl ? ` (${credit.licenceUrl})` : ""}. ${credit.page}`, ...(credit.shareAlike ? ["", "This track is share-alike (CC BY-SA): a video that uses it is shared under the same licence."] : []), ...(borrowed.length ? ["", "Pictures:", ...borrowed.map((e) => e.creditLine)] : []), ...(borrowed.some((e) => e.shareAlike) ? ["", "A picture here is share-alike (CC BY-SA): a video that uses it is shared under the same licence."] : [])].join("\n") + "\n");
    console.log(`\ncredits OK: ${beside("-credits.txt")}`);
  } else console.log("\nmusic: no credit recorded beside the track, so none was written (your own track needs none).");
}
if (outputs.includes("thumbnail")) {
  // The cover as the video shows it: the launch look draws its own.
  const drawn = join(work, "launch-cover.jpg");
  const cover = existsSync(drawn) ? drawn : join(work, "frames", "cover.jpg");
  if (existsSync(cover)) {
    copyFileSync(cover, beside("-thumbnail.jpg"));
    console.log(`\nthumbnail OK: ${beside("-thumbnail.jpg")}`);
  }
}
if (outputs.includes("gif")) {
  // Silent and looping, for a README, a chat message or a release note: the
  // footage alone, without the cover and closing slides.
  const edit = JSON.parse(readFileSync(join(work, "edit.json"), "utf8"));
  const from = whole.gif?.from ?? edit.offset / 1000;
  const to = whole.gif?.to ?? edit.footageEnd / 1000;
  const width = Math.min(edit.width, edit.width >= edit.height ? 720 : 480);
  step("gif", "ffmpeg", ["-y", "-loglevel", "error", "-ss", String(from), "-t", String(Math.max(1, to - from)), "-i", out, "-vf", `fps=10,scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, "-loop", "0", beside(".gif")]);
  console.log(`gif OK: ${beside(".gif")}`);
}
if (outputs.includes("guide")) step("guide", "node", [join(here, "guide.mjs"), "--work", work, "--out", beside("-guide")]);
if (outputs.includes("deck")) step("deck", "node", [join(here, "deck.mjs"), "--work", work, "--out", beside("-deck"), "--video", out]);
if (args.silent) console.log("\nThis is the silent cut, for approval. Once the person agrees to it, run again without --silent to add the voice (the screen is recorded again, to fit the voice's own pace).");
console.log(`\nWork folder (delete with --clean once approved): ${work}`);

// Then each other language: the same steps, its own voice, words and timing.
if (!args.lang && codes.length) {
  const pass = process.argv.slice(3).filter((a, i, all) => !["--work", "--out"].includes(a) && !["--work", "--out"].includes(all[i - 1]));
  for (const code of codes) {
    console.log(`\n==== language: ${code}`);
    const r = spawnSync("node", [fileURLToPath(import.meta.url), specPath, ...pass, "--work", baseWork, "--out", baseOut, "--lang", code], { stdio: "inherit" });
    if (r.status !== 0) process.exit(r.status || 1);
  }
}
