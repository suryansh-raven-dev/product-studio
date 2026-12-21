#!/usr/bin/env node
// The edit: turns raw footage + timeline into the delivered mp4. Each frame is
// drawn on a canvas in a headless browser (eased camera crop, cursor, click
// ripple, burned-in caption) and piped to ffmpeg, which adds the narration and
// a soft subtitle track. A canvas, because Homebrew's ffmpeg has no drawtext.
//   node compose.mjs --work <dir> --out <file.mp4> [--fps 30] [--scale <n>] [--music <file> [--music-volume 0.18]]
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { once } from "node:events";
import { parseArgs } from "./lib/cdp.mjs";
import { openStage } from "./lib/stage.mjs";
import { cameraAt, cursorAt, buildCaptions, captionStyle, captionAt, toSrt, coverMs, frameFor, wideScale, keyLabel, CAPTION_STYLES, COVER_FADE_MS, COVER_LEAD_MS, launchFrame, liftAt, CARD_IN_MS, CARD_OUT_MS, framedFrame, effectsAt, STING_MS, SHUTTER_MS, fingerAt } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.work || !args.out) {
  console.error("usage: compose.mjs --work <dir> --out <file.mp4> [--fps 30] [--scale <n>]");
  process.exit(2);
}
const work = resolve(args.work);
const out = resolve(args.out);
const MUSIC_LEVEL_DB = -16; // every track is brought to this average level before its volume applies
const fps = Number(args.fps || 30);
const timeline = JSON.parse(readFileSync(join(work, "timeline.json"), "utf8"));
const { width: vw, height: vh } = timeline.viewport;
const launch = timeline.look === "launch";
const phone = timeline.device === "phone";
const whole = frameFor(timeline.shape, timeline.viewport, Number(args.scale || wideScale(timeline.viewport, timeline.dpr || 2)), timeline.device);
const placed = launch ? launchFrame(whole) : whole;
// A window bar around the screen, when the shot list asks for one.
const frame = timeline.frame === "browser" ? framedFrame(placed) : placed;
const { W, H } = frame;

// The logo sting (when there is one) runs first, then the cover slide;
// everything recorded shifts later by their length.
const stingMs = timeline.sting ? STING_MS : 0;
const offset = stingMs + coverMs(timeline.cover);
const style = captionStyle(timeline.captions, timeline.cover?.style?.accent, frame);
if (!style) throw new Error("The recording names no caption style. Set captions.style in the shot list and record again.");
const shift = (c) => ({ ...c, start: c.start + offset, end: c.end + offset, words: c.words.map((w) => ({ ...w, at: w.at + offset })) });
const captions = buildCaptions(timeline, style).map(shift);
// The subtitle track is always whole lines, whatever the burned-in style does word by word.
writeFileSync(join(work, "captions.srt"), toSrt(buildCaptions(timeline, { id: "bar", ...CAPTION_STYLES.bar }).map(shift)));
// A heading runs from its section's first scene until the next section begins.
const headings = [];
for (const s of timeline.scenes) {
  if (headings.length && headings[headings.length - 1].text === s.section) headings[headings.length - 1].end = s.end + offset;
  else headings.push({ text: s.section, start: s.start + offset, end: s.end + offset });
}
headings[0].start = offset; // on screen from the first frame of footage
headings.forEach((h, i) => (h.end = headings[i + 1]?.start ?? timeline.total + offset));
// The optional closing slide fades in over the last frame of footage, is read
// aloud like the cover, and stays as long as that takes.
const closing = timeline.closing || null;
const footageEnd = timeline.total + offset;
const closingMs = closing ? coverMs(closing) : 0;
const total = footageEnd + closingMs;

const SUB_LANG = { en: "eng", es: "spa", fr: "fra", de: "deu", it: "ita", pt: "por", nl: "nld", hi: "hin", id: "ind", tr: "tur", pl: "pol", sv: "swe", ru: "rus", vi: "vie", ko: "kor" };
const stage = await openStage({ work, vw, vh, frame, bg: timeline.cover?.style?.background, look: timeline.look, accent: timeline.cover?.style?.accent, palette: timeline.cover?.style, chrome: { address: timeline.address || "" } });
// The backdrop follows the product: its accent when the screen wears that colour
// broadly, its own paper and ink when the accent is only for links and buttons.
let palette = null;
if (launch) {
  const share = await stage.call("accentShare", timeline.frames[Math.floor(timeline.frames.length / 2)].file);
  palette = { ...(await stage.call("setBackdrop", timeline.backdrop || (share >= 0.06 ? "accent" : "paper"))), accentShare: +share.toFixed(3), chosen: timeline.backdrop ? "by the shot list" : "from the footage" };
  console.log(`look: launch, backdrop ${palette.mode} (${palette.chosen}; the accent covers ${(share * 100).toFixed(1)}% of the screen), title typeface ${palette.titleFont}`);
}
// The "launch" look: each section's title card, and the screen card that
// settles in after it and leaves before the next.
const titles = launch ? timeline.scenes.filter((s) => s.titleMs).map((s) => ({ text: s.section, start: s.start + offset, end: s.start + offset + s.titleMs })) : [];

let launchCover = null;
const seconds = (total / 1000).toFixed(3);
const ff = ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-"];
// Narration clips in order: the cover's (when it has one), then each scene's.
const clips = [
  ...(timeline.cover.audio ? [{ file: timeline.cover.audio, at: stingMs + COVER_LEAD_MS }] : []),
  ...timeline.scenes.map((s) => ({ file: s.audio, at: s.narrationStart + offset })),
  ...(closing?.audio ? [{ file: closing.audio, at: footageEnd + COVER_FADE_MS + COVER_LEAD_MS }] : []),
];
for (const c of clips) ff.push("-i", join(work, c.file));
ff.push("-i", join(work, "captions.srt"));
const voices = clips.map((c, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(c.at)}:all=1[v${i}]`);
// The sting's sound: two soft notes, made here (no sound file to ship or licence).
let extra = 0;
if (stingMs) {
  ff.push("-f", "lavfi", "-i", "aevalsrc=0.22*sin(2*PI*659.25*t)*exp(-5*t)+0.2*sin(2*PI*987.77*t)*exp(-5*max(t-0.16\\,0))*gt(t\\,0.16):d=1.4:s=48000");
  extra = 1;
}
// Background music, when the shot list names a track: looped to the clip's length, faded in and
// out, and dipped while the voice speaks. The voice alone is also kept, so the gate can still tell
// a silent narration from one the music covers.
const music = args.music ? { file: resolve(String(args.music)), volume: Math.min(1, Math.max(0.01, Number(args["music-volume"] || 0.18))) } : null;
if (music) {
  // Tracks arrive at very different loudness, so each is first brought to one level; "volume"
  // then means the same for every track. The lift stops short of clipping the track's peaks.
  const heard = spawnSync("ffmpeg", ["-hide_banner", "-t", "120", "-i", music.file, "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr || "";
  const mean = Number((heard.match(/mean_volume: (-?[\d.]+) dB/) || [])[1]), peak = Number((heard.match(/max_volume: (-?[\d.]+) dB/) || [])[1]);
  if (!Number.isFinite(mean) || mean < -80) { console.error(`edit FAILED: the music file has no sound that can be read: ${music.file}`); process.exit(1); }
  music.gainDb = +Math.min(MUSIC_LEVEL_DB - mean, -1 - peak).toFixed(1);
  console.log(`music: ${music.file} (its own level ${mean.toFixed(0)} dB, brought to ${(mean + music.gainDb).toFixed(0)} dB, then played at ${music.volume})`);
}
const voiceOnly = join(work, "voice-only.m4a");
rmSync(voiceOnly, { force: true });
const chime = stingMs ? `[${clips.length + 2}:a]aresample=48000,adelay=120:all=1[chime]` : null;
if (chime) voices.push(chime);
const voiceMix = `${clips.map((_, i) => `[v${i}]`).join("")}${chime ? "[chime]" : ""}amix=inputs=${clips.length + extra}:normalize=0`;
let mix = [`${voiceMix},apad[a]`];
if (music) {
  ff.push("-stream_loop", "-1", "-i", music.file);
  const fadeOut = Math.max(0, total / 1000 - 1.6).toFixed(2);
  mix = [
    `${voiceMix},aformat=channel_layouts=stereo,apad,asplit=3[vk][vm][vo]`,
    `[${clips.length + 2 + extra}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${music.gainDb}dB,volume=${music.volume},afade=t=in:d=0.8,afade=t=out:st=${fadeOut}:d=1.6[m0]`,
    `[m0][vk]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=450[m1]`,
    `[vm][m1]amix=inputs=2:normalize=0:duration=first[a]`,
  ];
}
ff.push(
  "-filter_complex", [...voices, ...mix].join(";"),
  "-map", "0:v", "-map", "[a]", "-map", `${clips.length + 1}:s`,
  "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps),
  "-c:a", "aac", "-b:a", "160k", "-ac", "2",
  "-c:s", "mov_text", "-metadata:s:s:0", `language=${SUB_LANG[(timeline.lang || "en").slice(0, 2)] || "und"}`,
  // Cut by time, never -shortest: the subtitle stream would clip the ending.
  "-t", seconds, "-movflags", "+faststart", out,
  ...(music ? ["-map", "[vo]", "-c:a", "aac", "-b:a", "128k", "-t", seconds, voiceOnly] : [])
);
mkdirSync(dirname(out), { recursive: true });
const ffmpeg = spawn("ffmpeg", ff, { stdio: ["pipe", "inherit", "inherit"] });
const ffDone = once(ffmpeg, "close");

const PRESS_MS = 560;
// A key press has no place on screen, so the key itself is shown: a keycap
// that drops in over the footage and fades, unless the shot list turns keycaps off.
const keycaps = timeline.keycaps !== false;
const KEY_MS = 1300;
const widths = [];
for (const c of captions) c.width = +(await stage.call("measureCaption", style, captionAt(c, c.start).rows)).toFixed(3);
const frames = timeline.frames;
for (const h of headings) h.width = +(await stage.call("measureHeading", h.text)).toFixed(3);
const count = Math.ceil((total / 1000) * fps);
// Progress: how far through the footage, and where each section begins and ends.
const span = Math.max(1, footageEnd - offset);
const cuts = timeline.progress === "chapters" ? headings.map((h) => [(h.start - offset) / span, (h.end - offset) / span]) : [[0, 1]];
// A "compare" shows an earlier still: the frame that was on screen at its snapshot.
const fileAt = (ms) => { let k = 0; while (k + 1 < frames.length && frames[k + 1].t <= ms) k++; return frames[k].file; };
const blur = timeline.motionBlur !== false;
const moved = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs((a.w ?? 0) - (b.w ?? 0));
// A phone's clock: the time of day it was recorded.
const clockAt = (t) => { const d = new Date(Number(timeline.startedAt || 0) + t); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`; };
let fi = 0;
for (let i = 0; i < count; i++) {
  const at = (i * 1000) / fps; // time in the delivered clip
  const t = Math.min(timeline.total, Math.max(0, at - offset)); // time in the recording
  while (fi + 1 < frames.length && frames[fi + 1].t <= t) fi++;
  const live = at >= offset && at < footageEnd;
  const heading = headings.find((h) => at >= h.start && at < h.end);
  const said = captions.find((c) => at >= c.start && at < c.end);
  const frame = {
    file: frames[fi].file,
    crop: cameraAt(timeline, t),
    cursor: live && !phone ? cursorAt(timeline, t) : null,
    finger: live && phone ? fingerAt(timeline, t) : null,
    clock: phone ? clockAt(t) : null,
    keys: live && keycaps ? timeline.clicks.filter((c) => c.kind === "key" && t >= c.t && t - c.t < KEY_MS).map((c) => ({ label: keyLabel(c.key), p: (t - c.t) / KEY_MS })) : [],
    ripples: live ? timeline.clicks.filter((c) => c.kind !== "key" && t >= c.t && t - c.t < PRESS_MS).map((c) => ({ x: c.x, y: c.y, box: c.box || null, p: (t - c.t) / PRESS_MS })) : [],
    heading: heading ? { text: heading.text, p: Math.min(1, (at - heading.start) / 380) } : null,
    at,
    caption: said ? { style, ...captionAt(said, at) } : null,
    // The cover fades in over the end of the sting, when there is one.
    cover: at < offset && at >= stingMs - 320 ? { alpha: Math.min(1, (offset - at) / COVER_FADE_MS, stingMs ? (at - (stingMs - 320)) / 320 : 1), t: Math.max(0, at - stingMs), title: timeline.cover.title, subtitle: timeline.cover.subtitle } : null,
    sting: at < stingMs ? { t: at } : null,
    effects: live ? effectsAt(timeline, t).map((e) => (e.kind === "compare" ? { ...e, file: fileAt(e.beforeT) } : e)) : [],
    progress: timeline.progress && live ? { p: (at - offset) / span, cuts } : null,
    closing: closing && at >= footageEnd ? { alpha: Math.min(1, (at - footageEnd) / COVER_FADE_MS), t: at - footageEnd, title: closing.title, subtitle: closing.subtitle } : null,
  };
  if (blur && live) {
    // Motion blur: where the camera and the pointer were while the shutter was open.
    const then = cameraAt(timeline, Math.max(0, t - SHUTTER_MS));
    if (!launch && moved(then, frame.crop) > 1) frame.smear = [7, 6, 5, 4, 3, 2, 1].map((k) => cameraAt(timeline, Math.max(0, t - (SHUTTER_MS * k) / 8)));
    const was = cursorAt(timeline, Math.max(0, t - SHUTTER_MS));
    if (frame.cursor && was && moved(was, frame.cursor) > 4) frame.trail = [1, 0.66, 0.33].map((k) => cursorAt(timeline, Math.max(0, t - SHUTTER_MS * k)));
  }
  if (launch) {
    // A title card starts arriving while the product card (or the cover) is still
    // leaving, so its backdrop dissolves in and never cuts.
    const title = titles.find((x) => at >= x.start - CARD_OUT_MS && at < x.end + COVER_FADE_MS);
    const before = [...titles].reverse().find((x) => at >= x.end);
    const next = titles.find((x) => x.start > at);
    const leave = next ? next.start : footageEnd;
    // The whole screen stays in the card; the detail the camera is on lifts out of it.
    frame.crop = { x: 0, y: 0, w: vw, h: vh };
    frame.lift = live ? liftAt(timeline, t) : null;
    frame.card = { p: before ? Math.min(1, (at - before.end) / CARD_IN_MS) : 0, out: Math.min(1, Math.max(0, 1 - (leave - at) / CARD_OUT_MS)) };
    frame.title = title ? { text: title.text, t: Math.max(0, at - title.start), in: Math.min(1, (at - (title.start - CARD_OUT_MS)) / CARD_OUT_MS), out: Math.max(0, (at - title.end) / COVER_FADE_MS), enter: timeline.transition || "dissolve" } : null;
    // The small label takes over once the title card has gone.
    if (frame.heading) frame.heading = before && !(title && at < title.end) ? { text: frame.heading.text, p: Math.max(0, Math.min(1, (at - before.end - 320) / 380)) } : null;
  }
  const picture = await stage.frame(frame);
  // The launch cover as the video shows it, fully arrived: the thumbnail.
  if (launch && frame.cover && frame.cover.alpha >= 1) launchCover = picture;
  if (!ffmpeg.stdin.write(picture)) await once(ffmpeg.stdin, "drain");
  if (i % (fps * 5) === 0) console.log(`edit ${Math.round((i / count) * 100)}%`);
}
ffmpeg.stdin.end();
const [code] = await ffDone;

await stage.close();
rmSync(join(work, "launch-cover.jpg"), { force: true });
if (launchCover) writeFileSync(join(work, "launch-cover.jpg"), launchCover);
if (code !== 0) {
  console.error("edit FAILED: ffmpeg exited with " + code);
  process.exit(1);
}
writeFileSync(join(work, "edit.json"), JSON.stringify({ out, music: music ? { file: music.file, volume: music.volume, gainDb: music.gainDb, voiceOnly } : null, lang: timeline.lang || null, fps, width: W, height: H, shape: frame.shape, frames: count, offset, stingMs, footageEnd, closingMs, total, card: frame.wide ? null : frame.S.phone ? { x: frame.S.phone.x, y: frame.S.phone.y, w: frame.S.phone.w, h: frame.S.phone.h, W: frame.W } : { x: frame.S.x, y: frame.S.y - (frame.S.bar || 0), w: frame.S.w, h: frame.S.h + (frame.S.bar || 0), W: frame.W }, effects: (timeline.effects || []).length, frame: timeline.frame || null, progress: timeline.progress || null, motionBlur: blur, style: { id: style.id, name: style.name, lines: style.lines, mode: style.mode, accent: style.accent || null, px: style.px, weight: style.weight ?? null }, device: timeline.device || null, keycaps, captions, headings, look: timeline.look || "plain", palette }));
console.log(`edit OK: ${out} (${frame.shape} ${W}x${H}, ${seconds}s, ${captions.length} captions in the ${style.name} style)`);
