#!/usr/bin/env node
// The help article: the same recording, as a written step-by-step guide. One
// still per press, framed as the camera framed it, with the pressed control
// outlined; the words are the narration. No second recording.
//   node guide.mjs --work <dir> --out <folder>
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "./lib/cdp.mjs";
import { openStage } from "./lib/stage.mjs";
import { cameraAt, cursorAt, fingerAt, frameFor, keyLabel } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.work || !args.out) {
  console.error("usage: guide.mjs --work <dir> --out <folder>");
  process.exit(2);
}
const work = resolve(args.work);
const out = resolve(args.out);
const timeline = JSON.parse(readFileSync(join(work, "timeline.json"), "utf8"));
const { width: vw, height: vh } = timeline.viewport;
// A phone's page is small in its own pixels, so its pictures are drawn at twice the size.
const phone = timeline.device === "phone";
const frame = frameFor("wide", timeline.viewport, phone ? 2 : 1);
const frames = timeline.frames;
const fileAt = (t) => {
  let i = 0;
  while (i + 1 < frames.length && frames[i + 1].t <= t) i++;
  return frames[i].file;
};

// One still per press; a scene with no press shows how it ends; the article
// closes on the result.
const shots = [];
timeline.scenes.forEach((s, i) => {
  const last = i === timeline.scenes.length - 1;
  const mine = timeline.clicks.filter((k) => k.t >= s.start && (k.t < s.end || last));
  for (const k of mine) shots.push({ scene: s.id, t: k.t, press: k });
  if (!mine.length || last) shots.push({ scene: s.id, t: Math.max(s.start, (last ? timeline.total : s.end) - 60), press: null });
});

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const stage = await openStage({ work, vw, vh, frame, bg: timeline.cover?.style?.background });
let n = 0;
for (const shot of shots) {
  const k = shot.press;
  shot.file = `step-${String(++n).padStart(2, "0")}.jpg`;
  const bytes = await stage.frame({
    file: fileAt(shot.t),
    crop: cameraAt(timeline, shot.t),
    cursor: k && k.kind !== "key" && !phone ? cursorAt(timeline, shot.t) : null,
    finger: k && k.kind !== "key" && phone ? fingerAt(timeline, shot.t) : null,
    keys: k && k.kind === "key" ? [{ label: keyLabel(k.key), p: 0.4 }] : [],
    ripples: k && k.kind !== "key" ? [{ x: k.x, y: k.y, box: k.box || null, p: 0.12 }] : [],
    heading: null, caption: null, cover: null, closing: null,
  });
  writeFileSync(join(out, shot.file), bytes);
}
await stage.close();

const lines = [`# ${timeline.cover.title}`, "", timeline.cover.subtitle, ""];
let section = null;
const problems = [];
for (const s of timeline.scenes) {
  if (s.section !== section) lines.push(`## ${(section = s.section)}`, "");
  if (!s.say) problems.push(`scene "${s.id}" has no text`);
  lines.push(s.say, "");
  const mine = shots.filter((x) => x.scene === s.id);
  if (!mine.length) problems.push(`scene "${s.id}" has no picture`);
  for (const x of mine) {
    lines.push(`![${x.press?.kind === "key" ? keyLabel(x.press.key) : x.file.replace(/\D/g, "")}](${x.file})`, "");
  }
}
if (timeline.closing) lines.push("---", "", `**${timeline.closing.title}.** ${timeline.closing.subtitle || ""}`.trim(), "");
writeFileSync(join(out, "guide.md"), lines.join("\n"));
if (problems.length) {
  console.error(`guide FAILED: ${problems.join("; ")}`);
  process.exit(1);
}
console.log(`guide OK: ${join(out, "guide.md")} (${timeline.scenes.length} steps of text, ${shots.length} pictures)`);
