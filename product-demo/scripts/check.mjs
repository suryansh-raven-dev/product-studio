#!/usr/bin/env node
// The gate. A demo is deliverable only when this prints "gate PASS": it must
// zoom in and back out, caption every scene, and carry a natural voice that
// is audible in every scene. Exit code 1 on any failure.
//   node check.mjs --work <dir>
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { parseArgs } from "./lib/cdp.mjs";
import { cameraAt, specProblems, CAPTION_STYLES, coverReadMs, coverSpokenMs, MIN_ZOOM, MAX_ZOOM, CAPTION_MAX, CAPTION_WIDTH, COVER_FADE_MS, COVER_LEAD_MS, COVER_TITLE_WEIGHT, coverSay, frameFor, cardShare, CARD_SHARE_MIN, effectOnCamera, EFFECTS, liftAt, CUTAWAY_SHARE } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.work) {
  console.error("usage: check.mjs --work <dir>");
  process.exit(2);
}
const work = resolve(args.work);
const need = (name) => {
  const p = join(work, name);
  if (!existsSync(p)) {
    console.error(`gate FAIL: ${name} is missing. Run narrate, record and compose first.`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(p, "utf8"));
};
const timeline = need("timeline.json");
const edit = need("edit.json");
// With background music the mixed track is never silent, so every narration is measured on the voice alone.
const voiceTrack = edit.music ? edit.music.voiceOnly : edit.out;
const { width: vw, height: vh } = timeline.viewport;
const silent = timeline.voice === "silent"; // a cut made to be approved before it is voiced
const phone = timeline.device === "phone";

const rows = [];
const add = (group, ok, text) => rows.push({ group, ok, text });
const sec = (ms) => `${(ms / 1000).toFixed(1)}s`;

// ── The file ────────────────────────────────────────────────────────────────
const probe = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", edit.out], { encoding: "utf8" });
const info = probe.status === 0 ? JSON.parse(probe.stdout) : { streams: [], format: {} };
const stream = (type) => info.streams.find((s) => s.codec_type === type);
const video = stream("video");
const duration = Number(info.format.duration || 0) * 1000;
const stingMs0 = edit.stingMs || 0;
add("file", !!video && video.width === edit.width && video.height === edit.height, `video ${video ? `${video.width}x${video.height} ${video.codec_name}` : "missing"}`);
add("file", Math.abs(duration - edit.total) < 700, `length ${sec(duration)} (${stingMs0 ? `logo sting ${sec(stingMs0)} + ` : ""}cover ${sec(edit.offset - stingMs0)} + recording ${sec(timeline.total)}${edit.closingMs ? ` + closing ${sec(edit.closingMs)}` : ""}), shape ${edit.shape || "wide"}`);

// A social clip is watched on a phone: a screen card that covers less than
// half the canvas leaves the product too small to read there.
if (edit.shape && edit.shape !== "wide") {
  const share = cardShare(frameFor(edit.shape, timeline.viewport, 1, timeline.device));
  const min = CARD_SHARE_MIN[edit.shape];
  add("file", share >= min, share >= min ? `the ${phone ? "phone" : "screen"} fills ${Math.round(share * 100)}% of the ${edit.shape} frame` : `the screen fills only ${Math.round(share * 100)}% of the ${edit.shape} frame (needs ${Math.round(min * 100)}%): record a ${edit.shape === "vertical" ? "taller" : "squarer"} viewport, or leave "viewport" out to take the shape's own`);
}

// ── Cover slide and section headings ────────────────────────────────────────
const said = specProblems({ cover: timeline.cover, closing: timeline.closing || undefined, coverage: timeline.coverage, scenes: timeline.scenes, captions: timeline.captions });
const uncovered = said.filter((p) => /coverage/.test(p));
add("coverage", !uncovered.length, uncovered.length ? uncovered[0] : `all ${timeline.coverage.length} interactions the viewer must see are shown by a scene`);
const count = (s) => (s || "").trim().split(/\s+/).filter(Boolean).length;
add("cover", !said.some((p) => p.startsWith("cover.title")), `title "${timeline.cover?.title || ""}" (${count(timeline.cover?.title)} words, must be under 4)`);
add("cover", !said.some((p) => p.startsWith("cover.subtitle")), `sub-header ${[...(timeline.cover?.subtitle || "").trim()].length} characters (must be under 60)`);
// No fixed length: the cover must last as long as its text takes to hear and to read.
const stingMs = edit.stingMs || 0;
const held = edit.offset - stingMs - COVER_FADE_MS;
const cover = timeline.cover || {};
add("cover", held + 1 >= coverReadMs(cover) && held + 1 >= coverSpokenMs(cover), `cover holds ${sec(held)}: reading its ${count(cover.title) + count(cover.subtitle)} words takes ${sec(coverReadMs(cover))}, the voice takes ${sec(coverSpokenMs(cover))}`);
const coverLevel = cover.audio ? Number((spawnSync("ffmpeg", ["-hide_banner", "-ss", String((stingMs + COVER_LEAD_MS) / 1000), "-t", String(cover.audioMs / 1000), "-i", voiceTrack, "-map", "0:a", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/mean_volume: (-?[\d.]+) dB/) || [])[1] ?? -91) : -91;
if (!silent) add("cover", coverLevel > -40, cover.audio ? `the voice reads the cover aloud (${sec(cover.audioMs)}, level ${coverLevel.toFixed(0)} dB)` : "the cover has no narration: run through make.mjs so the voice reads it");
const st = cover.style;
add("cover", !!st && existsSync(join(work, "frames", cover.image || "-")), st ? `styled from the product${st.logo ? ", with its logo" : ""}: page ${st.background}, text ${st.text}, accent ${st.accent}, title in ${st.titleFont}, body in ${st.bodyFont}` : "the cover was not styled from the product's page");
// Every word on a slide is heard: the voice's own word marks are matched,
// in order, against the slide's title and sub-header.
const spoken = (() => { try { return JSON.parse(readFileSync(join(work, "narration.json"), "utf8")).scenes; } catch { return []; } })();
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const unheard = (id, slide) => {
  const heard = (spoken.find((s) => s.id === id)?.words || []).map((w) => norm(w.text)).join(" ");
  let at = 0;
  return coverSay(slide).split(/\s+/).map(norm).filter(Boolean).filter((w) => { const i = heard.indexOf(w, at); if (i < 0) return true; at = i + w.length; return false; });
};
for (const [id, slide] of [["cover", timeline.cover], ["closing", timeline.closing]]) {
  if (!slide) continue;
  const missed = unheard(id, slide);
  if (!silent) add("cover", !missed.length, missed.length ? `the voice skips words on the ${id} slide: ${missed.slice(0, 6).join(", ")}` : `every word on the ${id} slide is read aloud, title and sub-header`);
}
// The closing slide is optional; when there is one it is held and read like the cover.
const closing = timeline.closing;
if (closing) {
  const heldEnd = edit.closingMs - COVER_FADE_MS;
  add("cover", !said.some((p) => p.startsWith("closing.")), said.find((p) => p.startsWith("closing.")) || `closing slide "${closing.title}" (${count(closing.title)} words, must be under 4)`);
  add("cover", heldEnd + 1 >= coverReadMs(closing) && heldEnd + 1 >= coverSpokenMs(closing), `closing slide holds ${sec(heldEnd)}: reading it takes ${sec(coverReadMs(closing))}, the voice takes ${sec(coverSpokenMs(closing))}`);
  const at = (edit.footageEnd + COVER_FADE_MS + COVER_LEAD_MS) / 1000;
  const level = closing.audio ? Number((spawnSync("ffmpeg", ["-hide_banner", "-ss", String(at), "-t", String(closing.audioMs / 1000), "-i", voiceTrack, "-map", "0:a", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/mean_volume:\s*(-?[\d.]+)/) || [])[1] ?? -91) : -91;
  add("cover", closing.style?.variant === "closing" && closing.style.background !== timeline.cover?.style?.background, closing.style?.variant === "closing" ? `closing slide looks unlike the cover: filled with ${closing.style.background}, text ${closing.style.text}` : "the closing slide was built like the cover: record again");
  if (silent) add("cover", existsSync(join(work, "frames", closing.image || "-")), "the closing slide has its picture");
  else add("cover", level > -40 && existsSync(join(work, "frames", closing.image || "-")), closing.audio ? `the voice reads the closing slide aloud (${sec(closing.audioMs)}, level ${level.toFixed(0)} dB)` : "the closing slide has no narration: run through make.mjs so the voice reads it");
}
add("cover", !!st && st.titleWeight <= COVER_TITLE_WEIGHT, `title weight ${st?.titleWeight ?? "?"} (semibold, ${COVER_TITLE_WEIGHT}, is the heaviest allowed)`);
if (timeline.look === "launch") {
  const p = edit.palette;
  add("cover", !!p && p.cover >= 4.5 && p.closing >= 4.5, p ? `launch look in the product's palette (${p.mode}: paper ${p.paper}, ink ${p.ink}, accent ${p.accent}, typeface ${p.titleFont}); words on title cards contrast ${p.cover}:1, on the closing ${p.closing}:1 (4.5:1 at least)` : "the launch look recorded no palette: run the edit again");
}
add("sections", timeline.scenes.every((s) => s.section), timeline.scenes.every((s) => s.section) ? `every scene sits under a heading: ${edit.headings.map((h) => `"${h.text}" from ${sec(h.start)}`).join(", ")}` : "a scene has no section heading");
const wideHead = edit.headings.filter((h) => !(h.width <= (edit.shape && edit.shape !== "wide" ? 0.92 : 0.6)));
add("sections", wideHead.length === 0, wideHead.length ? `heading too long for the top of the frame: "${wideHead[0].text}"` : "every heading fits one short line");
const gaps = edit.headings.some((h, i) => i && Math.abs(h.start - edit.headings[i - 1].end) > 1) || edit.headings[0]?.start > edit.offset + 1;
add("sections", !gaps, gaps ? "a stretch of footage has no heading on screen" : "a heading is on screen for the whole of the footage");
for (const p of said.filter((p) => p.startsWith("a long dash"))) add("cover", false, p);

// Zooms are cut from the raw footage, so it must be the full DPR-2 frame.
const raw = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(work, "frames", timeline.frames[0].file)], { encoding: "utf8" }).stdout.trim();
add("file", raw === `${vw * timeline.dpr},${vh * timeline.dpr}`, `raw footage ${raw.replace(",", "x") || "missing"} (needs ${vw * timeline.dpr}x${vh * timeline.dpr} so zooms stay sharp)`);

// ── Zoom in, zoom out ───────────────────────────────────────────────────────
const samples = [];
for (let t = 0; t <= timeline.total; t += 50) {
  const c = cameraAt(timeline, t);
  samples.push({ t, c, zoom: vw / c.w });
}
const peak = samples.reduce((a, b) => (b.zoom > a.zoom ? b : a));
const zoomIns = timeline.camera.filter((k) => k.rect && k.zoom >= MIN_ZOOM).length;
const firstIn = samples.find((s) => s.zoom >= MIN_ZOOM);
const backOut = firstIn && samples.find((s) => s.t > firstIn.t && s.zoom < 1.02);
add("zoom", zoomIns >= 1, `${zoomIns} zoom-in${zoomIns === 1 ? "" : "s"}, peak ${peak.zoom.toFixed(2)}x at ${sec(peak.t)} (needs at least one of ${MIN_ZOOM}x or more)`);
add("zoom", !!backOut, backOut ? `zooms back out to the whole screen by ${sec(backOut.t)}` : "never zooms back out to the whole screen");
add("zoom", samples[0].zoom < 1.02 && samples[samples.length - 1].zoom < 1.02, "opens and closes on the whole screen");
add("zoom", peak.zoom <= MAX_ZOOM + 0.01, `stays sharp (peak ${peak.zoom.toFixed(2)}x, limit ${MAX_ZOOM}x)`);
const inFrame = samples.every(({ c }) => c.x >= -0.5 && c.y >= -0.5 && c.x + c.w <= vw + 0.5 && c.y + c.h <= vh + 0.5);
add("zoom", inFrame, "camera never leaves the recorded frame");
for (const k of timeline.camera.filter((k) => k.rect && k.zoom < MIN_ZOOM)) {
  add("zoom", false, `focus on ${k.target} at ${sec(k.t)} only reaches ${k.zoom}x: the subject is too large, pick a smaller one or go wide`);
}
// Only a click has a place on screen; a key press is shown as a keycap instead.
const lost = timeline.clicks.filter((k) => {
  if (k.kind !== "click") return false;
  const c = cameraAt(timeline, k.t);
  const m = 12;
  return k.x < c.x + m || k.y < c.y + m || k.x > c.x + c.w - m || k.y > c.y + c.h - m;
});
add("zoom", lost.length === 0, lost.length ? `click off camera: ${lost.map((k) => k.where).join("; ")}. Focus on its area first` : `all ${timeline.clicks.filter((k) => k.kind === "click").length} clicks happen on camera`);
const keyed = timeline.clicks.filter((k) => k.kind === "key");
if (keyed.length) add("press", keyed.every((k) => k.key), `${keyed.length} key press${keyed.length === 1 ? "" : "es"} ${edit.keycaps === false ? "made, not drawn on screen (keycaps are off)" : "shown as a keycap"}: ${keyed.map((k) => k.key).join(", ")}`);

// ── Press highlight ─────────────────────────────────────────────────────────
const presses = timeline.clicks.filter((k) => k.kind === "click");
const bare = presses.filter((k) => !k.box || k.box.w < 2 || k.box.h < 2);
add("press", bare.length === 0, bare.length ? `no control to highlight for: ${bare[0].where}` : `all ${presses.length} clicks highlight the control they press`);

if (phone) {
  const unseen = presses.filter((k) => !(timeline.touches || []).some(([from, to]) => k.t >= from && k.t <= to));
  add("press", !unseen.length, unseen.length ? `no fingertip shown for a tap: ${unseen[0].where}` : `filmed on a phone: every tap shows a fingertip (${(timeline.touches || []).length} touches, swipes included)`);
}
for (const c of timeline.cuts || []) add("file", true, `${sec(c.ms)} of waiting was cut at ${sec(c.t + edit.offset)}: say so when you hand the clip over`);

// ── Motion graphics ─────────────────────────────────────────────────────────
// An effect the viewer cannot see, or cannot read in time, is not delivered.
const fx = timeline.effects || [];
if (fx.length) {
  add("effects", edit.effects === fx.length && fx.every((e) => e.kind in EFFECTS), `${fx.length} effect${fx.length === 1 ? "" : "s"} drawn: ${[...new Set(fx.map((e) => e.kind))].map((k) => `${fx.filter((e) => e.kind === k).length} ${k}`).join(", ")}`);
  const off = fx.filter((e) => !effectOnCamera(timeline, e));
  add("effects", !off.length, off.length ? `${off[0].kind} off camera: ${off[0].where}. Point the camera at its area first (or go wide)` : "every effect that points at a place is on camera for its whole length");
  const late = fx.filter((e) => e.t + e.ms > timeline.total + 1);
  add("effects", !late.length, late.length ? `${late[0].kind} runs past the end of the recording: ${late[0].where}` : "every effect finishes inside the recording");
  // Two sets of words over the screen at once cannot both be read.
  const wordy = fx.filter((e) => e.kind === "claim" || e.kind === "stat" || e.kind === "compare" || e.kind === "cutaway");
  const clash = wordy.find((e, i) => wordy.some((o, j) => j > i && o.t < e.t + e.ms && e.t < o.t + o.ms));
  add("effects", !clash, clash ? `two full-screen effects overlap at ${sec(clash.t)}: ${clash.where}` : "full-screen effects never overlap");
  // A demo shows the product: borrowed pictures may only take a small part of it.
  const cuts = fx.filter((e) => e.kind === "cutaway");
  if (cuts.length) {
    const share = cuts.reduce((n, e) => n + e.ms, 0) / timeline.total;
    add("effects", share <= CUTAWAY_SHARE, `cutaway pictures take ${Math.round(share * 100)}% of the footage (limit ${CUTAWAY_SHARE * 100}%: the rest shows the product)`);
    const lost = cuts.filter((e) => !existsSync(join(work, "frames", e.file || "-")));
    add("effects", !lost.length, lost.length ? `the picture for a cutaway is missing: ${lost[0].where}` : `every cutaway has its picture${cuts.some((e) => e.credit) ? ", with its credit on screen" : ""}`);
  }
  // In the launch look a detail lifted out of the screen stands in front of it: a spotlight
  // or a compare drawn on the screen behind would not be seen.
  if (timeline.look === "launch") {
    const hidden = fx.filter((e) => (e.kind === "compare" || e.kind === "spotlight") && [0, 0.5, 1].some((k) => liftAt(timeline, e.t + e.ms * k)));
    add("effects", !hidden.length, hidden.length ? `${hidden[0].kind} is behind a lifted detail in the launch look: ${hidden[0].where}. Go wide first ("focus" with "wide": true)${hidden[0].kind === "spotlight" ? ", or drop it: the lift already dims the rest" : ""}` : "no effect is hidden behind a lifted detail");
  }
  const blind = fx.filter((e) => e.kind === "compare" && !(e.beforeT >= 0));
  add("effects", !blind.length, blind.length ? `compare has no earlier snapshot: ${blind[0].where}` : "every compare has its earlier still");
}
if (timeline.sting) add("cover", existsSync(join(work, "frames", "logo.jpg")) && stingMs > 0, `opens on the logo sting (${sec(stingMs)}), then the cover`);

// ── Captions ────────────────────────────────────────────────────────────────
for (const s of timeline.scenes) {
  const mine = edit.captions.filter((c) => c.scene === s.id);
  add("captions", mine.length > 0, `scene ${s.id}: ${mine.length} caption${mine.length === 1 ? "" : "s"}`);
}
// Fit is judged in the chosen style: its row limit, and each row inside the frame.
const cs = edit.style || {};
add("captions", !!CAPTION_STYLES[cs.id], CAPTION_STYLES[cs.id] ? `style ${CAPTION_STYLES[cs.id].n} ${cs.name} (${CAPTION_STYLES[cs.id].group})${cs.accent ? `, accent ${cs.accent}` : ""}, text ${cs.px || "?"} px` : "no caption style was chosen");
const long = edit.captions.filter((c) => c.rows > (cs.lines || 1) || !(c.width <= CAPTION_WIDTH));
const widest = Math.max(...edit.captions.map((c) => c.width || 9));
const rowWord = cs.lines === 2 ? "two rows at most" : "a single line";
add("captions", long.length === 0, long.length ? `does not fit ${rowWord} in this style: "${long[0].text}". Shorten that word or phrase` : `every caption is ${rowWord} (widest ${Math.round(widest * 100)}% of the frame)`);
// In sync means cut on the voice's own word marks: a line appears when its
// first word is spoken and leaves when the next line's first word begins.
const unsynced = timeline.scenes.filter((s) => !s.words?.length);
const drift = edit.captions.filter((c, i) => {
  const s = timeline.scenes.find((x) => x.id === c.scene);
  const first = edit.captions.findIndex((x) => x.scene === c.scene) === i;
  return !s || Math.abs(c.start - (edit.offset + s.narrationStart + (first ? 0 : c.firstWordMs))) > 1 || c.end > edit.offset + s.narrationStart + s.audioMs + 300;
});
const marks = timeline.scenes.reduce((n, s) => n + (s.words?.length || 0), 0);
add("captions", !unsynced.length && !drift.length, unsynced.length ? `scene ${unsynced[0].id}: the voice gave no word timings, captions cannot be synced` : drift.length ? `out of sync with the voice: "${drift[0].text}"` : `in sync with the voice: each line starts on its first spoken word (${marks} word marks)`);
// One-word-at-a-time styles flash by design; every other style must be readable.
const least = cs.mode === "single" ? 200 : 600;
const fast = edit.captions.filter((c) => c.end - c.start < least);
add("captions", fast.length === 0, fast.length ? `on screen under ${least / 1000}s: "${fast[0].text}"` : cs.mode === "single" ? "each word shows as it is spoken" : "every caption stays long enough to read");
const dashes = edit.captions.filter((c) => /[–—]/.test(c.text));
add("captions", dashes.length === 0, dashes.length ? `dash in a caption: "${dashes[0].text}"` : "no long dashes in captions");
add("captions", !!stream("subtitle"), stream("subtitle") ? "subtitle track present (can be switched off in a player)" : "subtitle track missing");

// ── Voiceover ───────────────────────────────────────────────────────────────
const natural = /siri|premium|enhanced|Neural$|-(medium|high)$/i.test(timeline.voice || "");
if (silent) add("voice", true, "no voice yet: this is the silent cut, for approval before it is voiced");
else add("voice", natural, `voice ${timeline.voiceName || "?"} (${timeline.voice || "none"})${natural ? "" : ": a compact voice, sounds robotic"}`);
add("voice", !!stream("audio"), stream("audio") ? `audio track ${stream("audio").codec_name}` : "audio track missing");
// With background music the mixed track is never silent, so the narration is measured on the
// voice alone (kept by the edit), and the music is checked against it.
const levelOf = (file, fromMs, lengthMs) => Number((spawnSync("ffmpeg", ["-hide_banner", "-ss", String(fromMs / 1000), "-t", String(lengthMs / 1000), "-i", file, "-map", "0:a", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/mean_volume: (-?[\d.]+) dB/) || [])[1] ?? -91);
if (edit.music) {
  add("music", existsSync(voiceTrack), existsSync(voiceTrack) ? "the voice was kept on its own, so each narration is still measured without the music" : "the voice-only track is missing: edit again");
  // Where the voice is silent the music must be heard, and while the voice speaks the mix must
  // stay close to the voice alone (the music is under it).
  const quiet = [...(spawnSync("ffmpeg", ["-hide_banner", "-i", voiceTrack, "-af", "silencedetect=noise=-50dB:d=0.5", "-f", "null", "-"], { encoding: "utf8" }).stderr || "").matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)]
    .map((m) => ({ from: (Number(m[1]) - Number(m[2])) * 1000 + 100, ms: Number(m[2]) * 1000 - 200 }))
    // not the fade in at the start or the fade out at the end
    .map((g) => { const from = Math.max(g.from, 1000), to = Math.min(g.from + g.ms, edit.total - 1800); return { from, ms: to - from }; })
    .filter((g) => g.ms >= 300).sort((a, b) => b.ms - a.ms)[0];
  const between = quiet ? levelOf(edit.out, quiet.from, quiet.ms) : -91;
  add("music", between > -50, quiet ? `music is heard between the voice's lines (${between.toFixed(0)} dB in the ${sec(quiet.ms)} pause at ${sec(quiet.from)})` : "no pause in the voice long enough to hear the music in");
  const worst = timeline.scenes.map((s) => ({ id: s.id, over: levelOf(edit.out, edit.offset + s.narrationStart, s.audioMs) - levelOf(voiceTrack, edit.offset + s.narrationStart, s.audioMs) })).sort((a, b) => b.over - a.over)[0];
  if (!silent) add("music", worst.over < 3, `music stays under the voice (at most ${worst.over.toFixed(1)} dB added while it speaks, in scene ${worst.id}; must be under 3)`);
}
for (const s of timeline.scenes) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-ss", String((edit.offset + s.narrationStart) / 1000), "-t", String(s.audioMs / 1000), "-i", voiceTrack, "-map", "0:a", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const mean = Number((r.stderr.match(/mean_volume: (-?[\d.]+) dB/) || [])[1] ?? -91);
  if (!silent) add("voice", mean > -40, `scene ${s.id}: narration ${sec(s.audioMs)}, level ${mean.toFixed(0)} dB${mean > -40 ? "" : " (silent)"}`);
  add("voice", s.end - s.start >= s.audioMs, `scene ${s.id}: ${silent ? "time for the narration" : "narration"} fits its scene`);
}

let group = "";
for (const r of rows) {
  if (r.group !== group) console.log(`\n${(group = r.group).toUpperCase()}`);
  console.log(`  ${r.ok ? "ok  " : "FAIL"}  ${r.text}`);
}
const failed = rows.filter((r) => !r.ok).length;
console.log(failed ? `\ngate FAIL: ${failed} problem${failed === 1 ? "" : "s"}. Do not deliver ${edit.out}` : `\ngate PASS${silent ? " (silent cut, for approval)" : ""}: ${edit.out}`);
process.exit(failed ? 1 : 0);
