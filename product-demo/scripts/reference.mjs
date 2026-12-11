#!/usr/bin/env node
// Studies a video the person likes, so a new one can follow its pacing and structure
// (never its words, pictures or music). Works on a file on this machine: it does not
// download from video sites. Measures the cuts, the length of every shot, how the pace
// changes, how much of it is speech, and saves one still per shot plus a contact sheet
// to look at. With a transcript (transcribe.py) it adds the opening line, the speaking
// rate and the words said in each shot.
//   node reference.mjs <video> --out <folder> [--transcript <folder>/transcript.json] [--cut 0.3]
// Writes <folder>/reference.json, reference.md, sheet.jpg and shots/shot-01.jpg ...
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { parseArgs } from "./lib/cdp.mjs";

const args = parseArgs(process.argv.slice(2));
const die = (m, c = 1) => { console.error(m); process.exit(c); };
const file = args._[0];
if (!file || !args.out) die("usage: reference.mjs <video> --out <folder> [--transcript <transcript.json>] [--cut 0.3]", 2);
if (!existsSync(file)) die(`There is no file at ${file}.`, 2);
const out = resolve(String(args.out));
const MAX_STILLS = 24;
const run = (cmd, argv) => spawnSync(cmd, argv, { encoding: "utf8", maxBuffer: 1 << 28 });
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ── What the file is ────────────────────────────────────────────────────────
const probe = run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate", "-of", "json", file]);
if (probe.status !== 0) die(`ffprobe could not open ${basename(file)}. Is it a video file?`);
const info = JSON.parse(probe.stdout);
const video = (info.streams || []).find((s) => s.codec_type === "video");
if (!video) die(`${basename(file)} has no picture: this needs a video.`);
const seconds = Number(info.format?.duration) || 0;
if (seconds < 2) die(`${basename(file)} is shorter than two seconds.`);
const sound = (info.streams || []).some((s) => s.codec_type === "audio");
const [fa, fb] = String(video.r_frame_rate || "30/1").split("/").map(Number);
const shape = (() => { const r = video.width / video.height; return r > 1.6 ? "16:9" : r > 1.1 ? "5:4" : r > 0.9 ? "1:1" : r > 0.7 ? "4:5" : "9:16"; })();

// ── Cuts: frames that differ sharply from the one before ────────────────────
const sensitivity = Math.min(0.9, Math.max(0.05, Number(args.cut) || 0.3));
const scan = run("ffmpeg", ["-hide_banner", "-i", file, "-an", "-vf", `scale=320:-2,select='gt(scene,${sensitivity})',showinfo`, "-f", "null", "-"]);
const cuts = [...scan.stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > 0.2 && t < seconds - 0.2);
// Two cuts within a fifth of a second are one transition (a dissolve or a flash).
const edges = [0, ...cuts.filter((t, i) => i === 0 || t - cuts[i - 1] > 0.2), seconds];
const shots = edges.slice(0, -1).map((from, i) => ({ n: i + 1, from: round(from), to: round(edges[i + 1]), seconds: round(edges[i + 1] - from) }));
const lengths = shots.map((s) => s.seconds).sort((a, b) => a - b);
const third = seconds / 3;
const pace = [0, 1, 2].map((k) => round(shots.filter((s) => s.from >= k * third && s.from < (k + 1) * third).length / (third / 10), 1));

// ── Sound: how much is speech or music, and how loud ────────────────────────
let quiet = [], level = null;
if (sound) {
  const heard = run("ffmpeg", ["-hide_banner", "-i", file, "-vn", "-af", "silencedetect=noise=-35dB:d=0.4,volumedetect", "-f", "null", "-"]).stderr;
  const starts = [...heard.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...heard.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  quiet = starts.map((from, i) => ({ from: round(from), to: round(ends[i] ?? seconds) }));
  level = Number((heard.match(/mean_volume: (-?[\d.]+) dB/) || [])[1] ?? NaN);
}
const silent = quiet.reduce((n, q) => n + (q.to - q.from), 0);

// ── Words, when there is a transcript ───────────────────────────────────────
let words = null;
if (args.transcript) {
  if (!existsSync(String(args.transcript))) die(`There is no transcript at ${args.transcript}. Run transcribe.py first.`, 2);
  const t = JSON.parse(readFileSync(String(args.transcript), "utf8"));
  const all = t.segments.flatMap((s) => s.words);
  const spoken = t.segments.reduce((n, s) => n + (s.to - s.from), 0);
  const first = t.segments[0];
  words = {
    language: t.language, count: all.length, perMinute: spoken ? Math.round(all.length / (spoken / 60)) : 0,
    firstWordAt: all.length ? all[0].from : null, opening: first ? first.text : "",
    openingIsQuestion: first ? /\?\s*$/.test(first.text) : false, openingHasNumber: first ? /\d/.test(first.text) : false,
  };
  for (const s of shots) s.said = all.filter((w) => w.from >= s.from && w.from < s.to).map((w) => w.text).join(" ");
}

// ── One still per shot, and a contact sheet ─────────────────────────────────
rmSync(join(out, "shots"), { recursive: true, force: true });
mkdirSync(join(out, "shots"), { recursive: true });
const step = Math.max(1, shots.length / MAX_STILLS);
const shown = Array.from({ length: Math.min(shots.length, MAX_STILLS) }, (_, i) => shots[Math.floor(i * step)]);
shown.forEach((s, i) => {
  s.still = `shots/shot-${String(i + 1).padStart(2, "0")}.jpg`;
  run("ffmpeg", ["-hide_banner", "-y", "-v", "error", "-ss", String(s.from + s.seconds / 2), "-i", file, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", join(out, s.still)]);
});
const cols = Math.min(6, shown.length), rows = Math.ceil(shown.length / cols);
const cell = video.width >= video.height ? [320, 180] : [180, 320];
run("ffmpeg", ["-hide_banner", "-y", "-v", "error", "-start_number", "1", "-i", join(out, "shots", "shot-%02d.jpg"), "-frames:v", "1", "-vf", `scale=${cell[0]}:${cell[1]}:force_original_aspect_ratio=decrease,pad=${cell[0]}:${cell[1]}:(ow-iw)/2:(oh-ih)/2,tile=${cols}x${rows}:padding=4`, "-q:v", "4", join(out, "sheet.jpg")]);

const report = {
  file: basename(file), seconds: round(seconds), width: video.width, height: video.height, shape, fps: fb ? Math.round(fa / fb) : null,
  shots: { count: shots.length, average: round(seconds / shots.length), middle: lengths[Math.floor(lengths.length / 2)], shortest: lengths[0], longest: lengths[lengths.length - 1], opening: shots[0].seconds, per10s: { start: pace[0], middle: pace[1], end: pace[2] } },
  sound: sound ? { level: Number.isFinite(level) ? level : null, quietShare: round(silent / seconds), pauses: quiet.length } : null,
  words, list: shots,
};
writeFileSync(join(out, "reference.json"), JSON.stringify(report, null, 1));

const lines = [
  `# What ${report.file} does`, "",
  `- **Length and shape:** ${clock(seconds)} (${round(seconds, 1)}s), ${video.width}x${video.height} (${shape}).`,
  `- **Cuts:** ${shots.length} shot${shots.length === 1 ? "" : "s"}; a shot lasts ${report.shots.average}s on average (middle ${report.shots.middle}s, shortest ${report.shots.shortest}s, longest ${report.shots.longest}s).`,
  `- **Opening:** the first shot holds ${report.shots.opening}s${words?.firstWordAt != null ? `; the first word comes at ${round(words.firstWordAt, 1)}s` : ""}.`,
  `- **Pace:** ${pace[0]} cuts every 10s at the start, ${pace[1]} in the middle, ${pace[2]} at the end${pace[2] > pace[0] * 1.3 ? " (it speeds up)" : pace[2] < pace[0] * 0.7 ? " (it slows down)" : " (steady)"}.`,
  sound ? `- **Sound:** ${Math.round((1 - silent / seconds) * 100)}% of it has sound above a whisper, ${quiet.length} pause${quiet.length === 1 ? "" : "s"}${Number.isFinite(level) ? `, average level ${Math.round(level)} dB` : ""}.` : "- **Sound:** none.",
  ...(words ? [`- **Words:** ${words.count} words in ${words.language}, about ${words.perMinute} a minute while speaking.`, `- **Opening line:** "${words.opening}"${words.openingIsQuestion ? " (a question)" : ""}${words.openingHasNumber ? " (it leads with a number)" : ""}`] : ["- **Words:** no transcript given. Run transcribe.py and pass --transcript to add the opening line and the words in each shot."]),
  "", `Look at \`sheet.jpg\` (one still per shot${shots.length > MAX_STILLS ? `, ${MAX_STILLS} of ${shots.length} shown` : ""}) for what the measurements cannot tell: on-screen words, colours, framing, and whether music plays.`,
  "", "| Shot | From | Length | Still |" + (words ? " Said |" : ""), "|---|---|---|---|" + (words ? "---|" : ""),
  ...shots.map((s) => `| ${s.n} | ${clock(s.from)} | ${s.seconds}s | ${s.still || ""} |${words ? ` ${s.said || ""} |` : ""}`), "",
];
writeFileSync(join(out, "reference.md"), lines.join("\n"));
console.log(lines.slice(2, 9).join("\n"));
console.log(`\nreference: ${join(out, "reference.md")}\nstills: ${join(out, "sheet.jpg")}`);
