import { resolve, relative, isAbsolute } from "node:path";
import { existsSync, realpathSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
// Camera, cursor and caption maths shared by compose.mjs (which draws them)
// and check.mjs (which gates on them), so the gate judges what was drawn.

export const MOVE_MS = 750; // one camera move, eased
export const MIN_ZOOM = 1.25; // below this a "zoom" does not read as one
export const MAX_ZOOM = 2.2; // above this DPR-2 footage goes soft
export const CAPTION_BAND = 0.12; // bottom share of the frame the caption line may cover
export const CAPTION_MAX = 46; // characters: one line, never two
export const CAPTION_WIDTH = 0.9; // share of the frame width a caption line may take
export const HEADING_BAND = 0.1; // top share of the frame the section heading may cover
export const HEADING_MAX = 40; // characters: section headings are one short line
export const TITLE_MAX_WORDS = 3; // cover title: under 4 words
// A sub-header (cover or closing) is one short line: under 60 characters.
export const SUBTITLE_MAX_CHARS = 59;
export const chars = (s) => [...String(s || "").replace(/\s+/g, " ").trim()].length;
export const COVER_FADE_MS = 450;
export const COVER_LEAD_MS = 400; // quiet before the voice reads the cover
export const COVER_TAIL_MS = 500; // quiet after it
export const COVER_TITLE_WEIGHT = 600; // semibold is the heaviest a cover title may be
export const NARRATION_LEAD_MS = 350;
// The clip's look. "plain": the screen as recorded, edge to edge. "launch": the
// screen floats as a card on a soft backdrop in the product's accent, every
// section opens on a full-frame title card, and nothing cuts hard.
export const LOOKS = ["plain", "launch"];
export const TITLE_CARD_MS = 2100; // a section's title card, before its footage
export const CARD_IN_MS = 560; // the screen card settling in after a title card
export const CARD_OUT_MS = 320; // and leaving before the next
// Where the screen card sits on a wide "launch" clip: room above for the
// section label, room below for two rows of caption.
export function launchFrame(frame) {
  if (!frame.wide) return frame;
  const { W, H } = frame;
  const w = Math.round(W * 0.78), h = Math.round(H * 0.78);
  return { ...frame, wide: false, S: { x: Math.round((W - w) / 2), y: Math.round(H * 0.1), w, h, r: Math.round(W * 0.012) } };
}
export const NARRATION_TAIL_MS = 550;

// ── Motion graphics ─────────────────────────────────────────────────────────
// Effects a shot list places as steps, each for a length of time (ms when none
// is given). The recorder notes when each begins; the edit draws them.
//   callout    a ring around a control, with a short label beside it
//   spotlight  everything but one area dims
//   claim      a few large words over the dimmed screen
//   stat       a number that counts up, with a label under it
//   celebrate  a tick and a small burst where a task completes
//   compare    an earlier moment (a "snapshot" step) beside the screen as it is now
export const EFFECTS = { callout: 2400, spotlight: 2400, claim: 2200, stat: 2600, celebrate: 1500, compare: 3200, cutaway: 3200 };
export const CUTAWAY_TYPES = [".jpg", ".jpeg", ".png", ".webp", ".svg"]; // a still picture shown over the screen
export const CUTAWAY_SHARE = 0.25; // of the footage at most: a demo shows the product, not stock pictures
export const EFFECT_WORDS = ["text", "label", "before", "after", "prefix", "suffix"]; // what an effect prints, and a translation replaces
export const EFFECT_MIN_MS = 900; // shorter than this cannot be read
export const EFFECT_MAX_MS = 8000;
export const CALLOUT_MAX = 32; // characters: a label, never a sentence
export const CLAIM_MAX = 28;
export const STAT_LABEL_MAX = 32;
export const FRAMES = ["browser"]; // a window bar drawn around the screen
export const PROGRESS = ["bar", "chapters"]; // a thin line along the screen's foot
export const TRANSITIONS = ["dissolve", "slide", "wipe"]; // how a title card arrives ("launch" look)
export const STING_MS = 1500; // the logo alone, before the cover
export const SHUTTER_MS = 12; // motion blur: how long the shutter stays open (about a third of a frame at 30 a second)
// The screen inside a window bar: a card (as on the social shapes) with a bar
// of its own above the footage. S.bar is the bar's height.
export function framedFrame(frame) {
  const f = frame.wide ? launchFrame(frame) : frame;
  const bar = Math.round(f.U * 0.024);
  const h = f.S.h - bar;
  const w = Math.round((h * f.S.w) / f.S.h);
  return { ...f, S: { ...f.S, x: Math.round((f.W - w) / 2), y: f.S.y + bar, w, h, bar } };
}
// The effects on screen at one moment of the recording, each with how far
// through it is (0 to 1).
export const effectsAt = (timeline, t) => (timeline.effects || []).filter((e) => t >= e.t && t < e.t + e.ms).map((e) => ({ ...e, p: (t - e.t) / e.ms }));
// Whether an effect tied to a place is on camera for its whole length: inside
// the crop, or (in the "launch" look) inside the detail lifted out of the screen.
export function effectOnCamera(timeline, e) {
  if (!e.rect) return true;
  const cx = e.rect.x + e.rect.w / 2, cy = e.rect.y + e.rect.h / 2;
  for (let t = e.t; t <= e.t + e.ms; t += 100) {
    const box = timeline.look === "launch" ? liftAt(timeline, t)?.rect : cameraAt(timeline, t);
    if (box && (cx < box.x || cy < box.y || cx > box.x + box.w || cy > box.y + box.h)) return false;
  }
  return true;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

// A measured rect (viewport px) becomes a crop with the frame's aspect, kept
// inside the frame, with the subject clear of the caption band.
export function cropFor(rect, vw, vh, pad = 28) {
  if (!rect) return { x: 0, y: 0, w: vw, h: vh };
  const safe = 1 - CAPTION_BAND - HEADING_BAND;
  const needW = rect.w + 2 * pad;
  const needH = (rect.h + 2 * pad) / safe;
  let w = Math.max(needW, needH * (vw / vh));
  w = clamp(w, vw / MAX_ZOOM, vw);
  const h = w * (vh / vw);
  const x = clamp(rect.x + rect.w / 2 - w / 2, 0, vw - w);
  const y = clamp(rect.y + rect.h / 2 - h * (HEADING_BAND + safe / 2), 0, vh - h);
  return { x, y, w, h };
}

const lerp = (a, b, p) => a + (b - a) * p;
const mix = (a, b, p) => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: lerp(a.w, b.w, p), h: lerp(a.h, b.h, p) });

export function cameraAt(timeline, t) {
  const { width: vw, height: vh } = timeline.viewport;
  const wide = { x: 0, y: 0, w: vw, h: vh };
  let seg = { from: wide, to: wide, t0: 0 };
  const at = (s, time) => mix(s.from, s.to, ease(clamp((time - s.t0) / MOVE_MS, 0, 1)));
  for (const k of timeline.camera) {
    if (k.t > t) break;
    seg = { from: at(seg, k.t), to: cropFor(k.rect, vw, vh, k.pad), t0: k.t };
  }
  return at(seg, t);
}

// The "launch" look does not zoom the whole screen: it lifts the detail the
// camera is on out of it. Returns that detail (in page pixels) and how far it
// has lifted (0 to 1), or null on the whole screen. A detail that is most of
// the screen is not lifted.
export function liftAt(timeline, t) {
  const { width: vw, height: vh } = timeline.viewport;
  const box = (k) => {
    if (!k?.rect) return null;
    const pad = Math.min(k.pad ?? 28, 120);
    const x = clamp(k.rect.x - pad, 0, vw), y = clamp(k.rect.y - pad, 0, vh);
    const r = { x, y, w: clamp(k.rect.x + k.rect.w + pad, 0, vw) - x, h: clamp(k.rect.y + k.rect.h + pad, 0, vh) - y };
    return r.w * r.h > vw * vh * 0.62 || r.w < 8 || r.h < 8 ? null : r;
  };
  let i = -1;
  while (i + 1 < timeline.camera.length && timeline.camera[i + 1].t <= t) i++;
  if (i < 0) return null;
  const now = box(timeline.camera[i]), was = box(timeline.camera[i - 1]);
  const p = ease(clamp((t - timeline.camera[i].t) / MOVE_MS, 0, 1));
  if (now && was) return p < 0.5 ? { rect: was, p: 1 - p * 2 } : { rect: now, p: p * 2 - 1 };
  if (now) return { rect: now, p };
  return was && p < 1 ? { rect: was, p: 1 - p } : null;
}

export function cursorAt(timeline, t) {
  const pts = timeline.cursor;
  if (!pts.length) return null;
  if (t <= pts[0].t) return pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].t >= t) {
      const a = pts[i - 1];
      const b = pts[i];
      const p = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) };
    }
  }
  return pts[pts.length - 1];
}

// Words (as the voice reported them) become one-line captions: a sentence is
// split into the fewest lines that fit, of even length, never ending on a lone word.
export function chunkWords(words, max = CAPTION_MAX) {
  const sentences = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (/[.!?]["')]?$/.test(w.text)) {
      sentences.push(cur);
      cur = [];
    }
  }
  if (cur.length) sentences.push(cur);
  const len = (ws) => ws.reduce((n, w) => n + w.text.length, 0) + ws.length - 1;
  const out = [];
  for (const sentence of sentences) {
    const target = len(sentence) / Math.ceil(len(sentence) / max);
    const lines = [[]];
    for (const w of sentence) {
      const line = lines[lines.length - 1];
      const next = len([...line, w]);
      if (line.length && (next > max || len(line) >= target)) lines.push([w]);
      else line.push(w);
    }
    const last = lines.length - 1;
    if (last > 0 && lines[last].length === 1) {
      if (len([...lines[last - 1], ...lines[last]]) <= max) lines.splice(last - 1, 2, [...lines[last - 1], ...lines[last]]);
      else if (lines[last - 1].length > 2) lines[last].unshift(lines[last - 1].pop());
    }
    out.push(...lines);
  }
  return out;
}

// The sixteen caption styles. "bar" is the plain subtitle (a dark bar,
// white regular text, one line); the others trade some calm for energy.
//   lines   rows a caption may take        max     characters per row
//   size    text size against the plain subtitle
//   mode    line      the whole line shows at once
//           highlight the word being spoken takes the accent colour
//           box       the word being spoken sits in an accent box
//           single    one word on screen at a time
//           fill      words take the accent as they are spoken, and keep it
//           prompter  words still to come are dim; spoken words light up
//   stroke  dark outline, as a share of the text size: what keeps a caption
//           with no background readable over a white product screen
export const CAPTION_STYLES = {
  subtitle: { n: 1, name: "Subtitle", group: "Plain", lines: 1, max: 46, size: 1.05, weight: 500, color: "#ffffff", stroke: 0.13, mode: "line", pos: "bottom" },
  spotlight: { n: 2, name: "Spotlight", group: "Spoken word", lines: 1, max: 30, size: 1.3, weight: 800, upper: true, color: "#ffffff", accent: "#FFD60A", stroke: 0.13, mode: "highlight", pos: "bottom" },
  punch: { n: 3, name: "Punch", group: "One word", lines: 1, max: 18, size: 2.5, weight: 900, upper: true, color: "#ffffff", stroke: 0.13, mode: "single", pos: "bottom", pop: true },
  tag: { n: 4, name: "Tag", group: "Spoken word", lines: 1, max: 38, size: 1.15, weight: 700, color: "#ffffff", accent: "#2979FF", stroke: 0.13, mode: "box", pos: "bottom" },
  surge: { n: 5, name: "Surge", group: "Spoken word", lines: 1, max: 24, size: 1.55, weight: 900, upper: true, color: "#ffffff", accent: "#22C55E", stroke: 0.12, mode: "highlight", pos: "bottom", grow: 1.06 },
  airy: { n: 6, name: "Airy", group: "Plain", lines: 2, max: 30, size: 1.05, weight: 300, upper: true, tracking: 0.16, color: "#ffffff", stroke: 0.06, shadow: true, mode: "line", pos: "bottom" },
  shout: { n: 7, name: "Shout", group: "Display", lines: 1, max: 18, size: 1.7, weight: 900, upper: true, color: "#84CC16", stroke: 0.12, mode: "line", pos: "upper" },
  marker: { n: 8, name: "Marker", group: "Display", lines: 1, max: 38, size: 1.2, weight: 700, color: "#FFC94A", stroke: 0.2, mode: "line", pos: "bottom" },
  note: { n: 9, name: "Note", group: "Display", lines: 1, max: 44, size: 1.05, weight: 600, color: "#111827", bg: "paper", mode: "line", pos: "top" },
  sprint: { n: 10, name: "Sprint", group: "Spoken word", lines: 1, max: 28, size: 1.35, weight: 800, upper: true, italic: true, color: "#ffffff", accent: "#FFD60A", stroke: 0.13, mode: "highlight", pos: "bottom" },
  reveal: { n: 11, name: "Reveal", group: "Fill as spoken", lines: 1, max: 44, size: 1.1, weight: 600, color: "#ffffff", dim: "rgba(255, 255, 255, 0.4)", bg: "bar", mode: "prompter", pos: "bottom" },
  chapter: { n: 12, name: "Chapter", group: "Display", lines: 2, max: 34, size: 1.2, weight: 600, serif: true, color: "#F59E0B", stroke: 0.13, mode: "line", pos: "bottom" },
  fill: { n: 13, name: "Fill", group: "Fill as spoken", lines: 2, max: 24, size: 1.3, weight: 800, upper: true, color: "#ffffff", accent: "#A855F7", stroke: 0.13, mode: "fill", pos: "bottom" },
  neon: { n: 14, name: "Neon", group: "Spoken word", lines: 1, max: 34, size: 1.25, weight: 700, color: "#FF4FD8", accent: "#ffffff", glow: "#FF4FD8", stroke: 0.1, mode: "highlight", pos: "bottom" },
  duet: { n: 15, name: "Duet", group: "Plain", lines: 2, max: 30, size: 1.2, weights: [300, 800], color: "#ffffff", stroke: 0.07, shadow: true, mode: "line", pos: "bottom", twoRows: true },
  bar: { n: 16, name: "Bar", group: "Plain", lines: 1, max: CAPTION_MAX, size: 1, weight: 400, color: "#ffffff", bg: "pill", mode: "line", pos: "bottom" },
};

// What a person may change about the style they picked.
export const CAPTION_BASE = 0.0205; // the plain subtitle's text size, as a share of the frame's unit
export const CAPTION_PX_MIN = { wide: 24, square: 30, vertical: 36 }; // smaller cannot be read at the size each shape is watched
export const CAPTION_PX_MAX = 96;
export const CAPTION_BG_MIN = 0.55; // fainter, and white words are lost over a white screen
export const CAPTION_FOOT = 0.955; // where a wide clip's caption ends, as a share of the frame's height
export const CAPTION_FOOT_MIN = 0.5;
const hasDarkBar = (st) => st.bg === "bar" || st.bg === "pill";

// The style a clip uses: the one its shot list names, with its accent swapped
// for the product's own (captions.accent "product") or any colour given, and its
// text size, weight, background and height as the shot list sets them. frame is
// what sizes are measured against: the clip's own, from frameFor().
export function captionStyle(captions, productAccent, frame) {
  const base = CAPTION_STYLES[captions?.style];
  if (!base) return null;
  const want = captions.accent === "product" ? productAccent : captions.accent;
  const natural = (frame?.U || WIDE_WIDTH) * CAPTION_BASE * base.size * (frame?.S?.phone ? PHONE.caption : 1);
  const px = Math.round(captions.size || natural);
  const max = frame?.S?.phone ? Math.min(base.max, PHONE.captionMax) : base.max;
  return {
    id: captions.style,
    ...base,
    ...(want && base.accent ? { accent: want } : {}),
    px,
    // Larger text takes fewer characters to a row, so a line still fits the frame.
    max: Math.max(12, Math.round(max * Math.min(1, natural / px))),
    ...(captions.weight ? { weight: captions.weight, ...(base.weights ? { weights: [captions.weight, captions.weight] } : {}) } : {}),
    ...(captions.background !== undefined && hasDarkBar(base) ? { bgAlpha: captions.background } : {}),
    ...(captions.foot ? { foot: captions.foot } : {}),
  };
}

const textLen = (ws) => ws.reduce((n, w) => n + w.text.length, 0) + ws.length - 1;

// Splits a caption's words over two rows of even length, each within the row limit.
function twoRows(ws, max) {
  let best = ws.length;
  let bestScore = Infinity;
  for (let k = 1; k < ws.length; k++) {
    const a = textLen(ws.slice(0, k));
    const b = textLen(ws.slice(k));
    const score = Math.max(a, b) + (a > max || b > max ? 1000 : 0);
    if (score < bestScore) [best, bestScore] = [k, score];
  }
  return best;
}

// One word at a time, except that a word spoken too fast to read ("a", "to")
// rides with the word after it.
function singles(words, audioMs, max) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const group = [words[i]];
    while (i + 1 < words.length && (words[i + 1].ms - group[0].ms < 260) && textLen([...group, words[i + 1]]) <= max) group.push(words[++i]);
    out.push(group);
  }
  return out;
}

// Captions are the narration, in sync by construction: each caption appears at
// the moment the voice starts its first word and leaves when the next begins,
// and every word carries the moment it is spoken (for the word-by-word styles).
export function buildCaptions(timeline, style = captionStyle(timeline.captions, timeline.cover?.style?.accent)) {
  const out = [];
  for (const s of timeline.scenes) {
    const groups = style.mode === "single" ? singles(s.words, s.audioMs, style.max) : chunkWords(s.words, style.max * style.lines);
    groups.forEach((group, i) => {
      const next = groups[i + 1];
      const words = group.map((w, j) => ({ text: style.upper ? w.text.toUpperCase() : w.text, at: s.narrationStart + (i === 0 && j === 0 ? 0 : w.ms) }));
      const split = style.lines === 2 && words.length > 1 && (style.twoRows || textLen(words) > style.max) ? twoRows(words, style.max) : words.length;
      out.push({
        scene: s.id,
        start: words[0].at,
        end: s.narrationStart + (next ? next[0].ms : s.audioMs + 250),
        text: words.map((w) => w.text).join(" "),
        firstWordMs: group[0].ms,
        words,
        split,
        rows: split < words.length ? 2 : 1,
      });
    });
  }
  return out;
}

// What a caption looks like at one moment: its rows of words, each marked as
// still to come (0), being spoken (1) or already spoken (2).
export function captionAt(caption, at) {
  const marked = caption.words.map((w, i) => {
    const next = caption.words[i + 1];
    return { t: w.text, s: at < w.at ? 0 : next && at >= next.at ? 2 : 1 };
  });
  const rows = caption.split < marked.length ? [marked.slice(0, caption.split), marked.slice(caption.split)] : [marked];
  return { rows, p: Math.min(1, (at - caption.start) / 150) };
}

const stamp = (ms) => {
  const p = (n, l = 2) => String(Math.floor(n)).padStart(l, "0");
  return `${p(ms / 3600000)}:${p((ms / 60000) % 60)}:${p((ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export const toSrt = (captions) =>
  captions.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");

const words = (s) => (s || "").trim().split(/\s+/).filter(Boolean);

// The cover has no fixed length. It stays for as long as its text takes: the
// time the voice needs to read it aloud, or the time a person needs to read it
// silently (about 230 ms a word), whichever is longer; then it fades.
export const coverReadMs = (cover) => 600 + (words(cover?.title).length + words(cover?.subtitle).length) * 230;
export const coverSpokenMs = (cover) => (cover?.audioMs ? COVER_LEAD_MS + cover.audioMs + COVER_TAIL_MS : 0);
export const coverMs = (cover) => Math.max(coverReadMs(cover), coverSpokenMs(cover)) + COVER_FADE_MS;
// What the voice says over the cover: its title, then its sub-header.
export const coverSay = (cover) => `${cover.title.trim().replace(/[.!?]+$/, "")}. ${(cover.subtitle || "").replace(/\s+/g, " ").trim()}`.trim();

// Every scene belongs to a section: it names one, or continues the last one named.
// The clip's shape. "wide" is the recorded screen itself, edge to edge. "square"
// and "vertical" (for social feeds) set the screen on a canvas as a rounded card,
// with the heading above it and the captions below it, never over the product.
// unit: what text is sized against, as a multiple of the canvas width (a tall
// canvas is viewed closer, so its text is larger for its width).
export const SHAPES = { wide: null, square: { w: 1080, h: 1080, unit: 1.3 }, vertical: { w: 1080, h: 1920, unit: 1.7 } };
// The screen size recorded when a shot list names none: the proportions that
// fill each shape. Wide is 16:9, so the clip is 1920x1080; the social shapes
// take the proportions of the room between heading and captions, so the card
// reaches the canvas's side margins instead of floating small in the middle.
export const VIEWPORTS = { wide: { width: 1600, height: 900 }, square: { width: 1100, height: 750 }, vertical: { width: 900, height: 1260 } };
export const viewportFor = (shape, spec) => (spec?.device === "phone" ? { ...PHONE.page } : { ...(VIEWPORTS[shape] || VIEWPORTS.wide), ...(spec?.viewport || {}) });
// The device a clip is filmed on. None: a desktop browser. "phone": the product at
// a phone's size, driven by touch, inside a drawn phone on a vertical canvas.
export const DEVICES = ["phone"];
// The phone, in its own points: the body, the screen inside it, and the page
// area between the status bar and the home indicator. caption and unit set its
// text sizes: at the vertical shape's own, words came out too small beside a phone.
export const PHONE = { w: 468, h: 984, screen: { x: 14, y: 14, w: 440, h: 956, r: 62 }, status: 62, page: { width: 440, height: 860 }, dpr: 3, unit: 2.86, slide: 2, caption: 0.65, captionMax: 38, top: 200, foot: 180 };
export const PHONE_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
export const dprFor = (spec) => (spec?.device === "phone" ? PHONE.dpr : 2);
// The shape a run delivers. A phone clip is always vertical.
export function shapeFor(spec, override) {
  const shape = override || spec?.shape || (spec?.device === "phone" ? "vertical" : "wide");
  if (!(shape in SHAPES)) throw new Error(`shape "${shape}" is not one of: ${Object.keys(SHAPES).join(", ")}`);
  if (spec?.device === "phone" && shape !== "vertical") throw new Error(`"device": "phone" makes a vertical clip: drop the "${shape}" shape.`);
  return shape;
}
// Selectors hidden while filming. A phone never shows a hover tooltip, but the
// emulated one keeps its pointer where the last tap landed, so they appear there.
export const hiddenFor = (spec) => [...(spec?.device === "phone" ? ["[role=tooltip]"] : []), ...(spec?.hide || [])];
const TOUCH_FADE_MS = 180;
// The fingertip at one moment: where it is and how present (0 to 1), or null.
export function fingerAt(timeline, t) {
  const a = Math.max(0, ...(timeline.touches || []).map(([from, to]) => Math.min(1, (t - from) / TOUCH_FADE_MS, (to - t) / TOUCH_FADE_MS)));
  return a > 0 ? { ...cursorAt(timeline, t), a } : null;
}
// A wide clip is delivered 1920 px across whatever width was recorded (footage
// is captured at twice the viewport, so this never enlarges a pixel).
export const WIDE_WIDTH = 1920;
export const wideScale = (viewport, dpr = 2) => Math.min(dpr, WIDE_WIDTH / viewport.width);
// How much of a social canvas the screen card covers (0 to 1): what the gate
// judges "fills the frame" by.
export const cardShare = (frame) => { const c = frame.S.phone || frame.S; return frame.wide ? 1 : (c.w * c.h) / (frame.W * frame.H); };
export const CARD_SHARE_MIN = { square: 0.5, vertical: 0.5 };
export function frameFor(shape, viewport, scale = 1, device = null) {
  const even = (n) => Math.round(n / 2) * 2;
  if (device === "phone") {
    const { w: W, h: H } = SHAPES.vertical;
    const h = H - PHONE.top - PHONE.foot, k = h / PHONE.h, w = PHONE.w * k, x = (W - w) / 2, y = PHONE.top;
    const page = { x: x + PHONE.screen.x * k, y: y + (PHONE.screen.y + PHONE.status) * k, w: viewport.width * k, h: viewport.height * k, r: 0 };
    return { shape: "vertical", wide: false, W, H, U: W * PHONE.unit, S: { ...page, phone: { x, y, w, h, k } } };
  }
  const s = SHAPES[shape];
  if (!s) {
    const W = even(viewport.width * scale);
    const H = even(viewport.height * scale);
    return { shape: "wide", wide: true, W, H, U: W, S: { x: 0, y: 0, w: W, h: H, r: 0 } };
  }
  const W = s.w;
  const H = s.h;
  const U = W * s.unit;
  const margin = W * 0.04;
  const top = U * 0.075; // room for the heading
  const bottom = U * 0.15; // room for two rows of the largest caption style
  let w = W - margin * 2;
  let h = (w * viewport.height) / viewport.width;
  if (h > H - top - bottom - margin * 2) {
    h = H - top - bottom - margin * 2;
    w = (h * viewport.width) / viewport.height;
  }
  const y = (H - (top + h + bottom)) / 2 + top;
  return { shape, wide: false, W, H, U, S: { x: Math.round((W - w) / 2), y: Math.round(y), w: Math.round(w), h: Math.round(h), r: Math.round(U * 0.012) } };
}
// Where a slide (cover, closing) is built inside the product's page: a box of
// the clip's shape that fits the recorded viewport, photographed at the
// clip's own pixel size.
export function slideBox(shape, viewport, dpr = 2, device = null) {
  const s = device === "phone" ? { ...SHAPES.vertical, unit: PHONE.slide } : SHAPES[shape];
  if (!s) return { w: viewport.width, h: viewport.height, unit: viewport.width, scale: 1 };
  let h = viewport.height;
  let w = (h * s.w) / s.h;
  if (w > viewport.width) {
    w = viewport.width;
    h = (w * s.h) / s.w;
  }
  return { w: Math.round(w), h: Math.round(h), unit: Math.round(w * s.unit), scale: s.w / (Math.round(w) * dpr) };
}

export function sectionsOf(scenes) {
  let current = null;
  return scenes.map((s) => (current = s.section || current));
}

// How a pressed key reads on screen and in the help article.
const KEY_NAMES = { escape: "Esc", enter: "Enter", tab: "Tab", meta: "Cmd", control: "Ctrl", alt: "Alt", shift: "Shift", arrowup: "Up", arrowdown: "Down", arrowleft: "Left", arrowright: "Right", backspace: "Delete", " ": "Space" };
export const keyLabel = (combo) => String(combo).split("+").map((k) => KEY_NAMES[k.toLowerCase()] || (k.length === 1 ? k.toUpperCase() : k)).join(" + ");

// What one run can deliver besides the video.
export const OUTPUTS = ["video", "thumbnail", "gif", "guide", "deck"];

// Other languages. A shot list's "languages" holds, per language code, the
// translated words; the steps, targets and timing rules are shared. A language
// with no voice named takes the default below (Microsoft neural voices).
export const LANGUAGE_VOICES = {
  es: "es-ES-ElviraNeural", fr: "fr-FR-DeniseNeural", de: "de-DE-KatjaNeural", it: "it-IT-ElsaNeural",
  pt: "pt-BR-FranciscaNeural", nl: "nl-NL-ColetteNeural", hi: "hi-IN-SwaraNeural", id: "id-ID-GadisNeural",
  tr: "tr-TR-EmelNeural", pl: "pl-PL-ZofiaNeural", sv: "sv-SE-SofieNeural", ru: "ru-RU-SvetlanaNeural",
  vi: "vi-VN-HoaiMyNeural", ko: "ko-KR-SunHiNeural",
};
// The shot list as one language reads it. No code: the shot list as written.
export function localize(spec, code) {
  if (!code || code === "base") return spec;
  const l = spec.languages?.[code];
  if (!l) throw new Error(`The shot list has no "${code}" under "languages" (it has: ${Object.keys(spec.languages || {}).join(", ") || "none"}).`);
  return {
    ...spec,
    languages: undefined,
    lang: code,
    voice: l.voice || LANGUAGE_VOICES[code],
    respell: l.respell || {},
    pronounce: l.pronounce || {},
    cover: { ...spec.cover, ...(l.cover || {}) },
    closing: spec.closing ? { ...spec.closing, ...(l.closing || {}) } : undefined,
    // Words an effect puts on screen (a callout's label, a claim, a stat's label) are translated by their own text.
    scenes: (spec.scenes || []).map((s) => ({ ...s, say: l.say?.[s.id], section: s.section ? l.sections?.[s.section] : s.section, steps: (s.steps || []).map((x) => (x.do in EFFECTS ? { ...x, ...Object.fromEntries(EFFECT_WORDS.filter((k) => x[k]).map((k) => [k, l.effects?.[x[k]] ?? x[k]])) } : x)) })),
  };
}
// Captions are laid out word by word, left to right, with a space between
// words. Scripts that work differently are refused rather than drawn wrong.
const NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/; // Japanese, Chinese, Thai
const RIGHT_TO_LEFT = /[\u0590-\u08ff]/; // Hebrew, Arabic

// Where a shot list may send the browser: web addresses, or files inside its
// own folder. Nothing else (no javascript:, data: or browser-internal pages, no
// files elsewhere on disk). Returns the address to open, or throws.
export function safeUrl(u, specDir) {
  if (/^https?:\/\//i.test(u)) return u;
  const file = /^file:/i.test(u) ? fileURLToPath(u) : /^[a-z][a-z0-9+.-]+:/i.test(u) ? null : resolve(specDir, u);
  const r = file ? relative(resolve(specDir), file) : "";
  if (!file || !r || r.startsWith("..") || isAbsolute(r)) throw new Error(`"${u}": a shot list may open only http(s) addresses, or a file inside its own folder.`);
  return pathToFileURL(file).href;
}
// Every address and local file a shot list names, checked before anything runs.
export function placeProblems(spec, specDir) {
  const out = [];
  const urls = [spec.url, ...(spec.scenes || []).flatMap((s) => (s.steps || []).filter((x) => x.do === "goto").map((x) => x.url))].filter(Boolean);
  for (const u of urls) {
    try { safeUrl(String(u), specDir); } catch (e) { out.push(e.message); }
  }
  const logo = spec.cover?.logo;
  if (typeof logo === "string" && !/^(https?:|data:image\/)/i.test(logo)) {
    const r = relative(resolve(specDir), resolve(specDir, logo));
    if (!r || r.startsWith("..") || isAbsolute(r)) out.push(`cover.logo "${logo}" must be an image file inside the shot list's folder, or a web address.`);
  }
  // Background music is a sound file inside the shot list's folder: the user's own, or one find.mjs took.
  const music = spec.music?.file;
  if (spec.music !== undefined && typeof music !== "string") out.push('music needs a "file": a sound file inside the shot list\'s folder');
  else if (music !== undefined) {
    const r = relative(resolve(specDir), resolve(specDir, music));
    if (!r || r.startsWith("..") || isAbsolute(r) || /^[a-z]+:\/\//i.test(music)) out.push(`music.file "${music}" must be a sound file inside the shot list's folder, not a web address.`);
    else if (!MUSIC_TYPES.test(music)) out.push(`music.file "${music}" is not a sound file (mp3, m4a, aac, wav, ogg, oga, opus, flac).`);
    else if (!existsSync(resolve(specDir, music))) out.push(`music.file "${music}" was not found beside the shot list.`);
    else {
      // A link inside the folder that points outside it is outside it.
      const real = relative(realpathSync(resolve(specDir)), realpathSync(resolve(specDir, music)));
      if (!real || real.startsWith("..") || isAbsolute(real)) out.push(`music.file "${music}" points outside the shot list's folder.`);
    }
  }
  return out;
}
export const MUSIC_TYPES = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i;
// A Piper voice's name: language_REGION-speaker-quality. Free, and offline once downloaded.
export const PIPER_VOICE = /^[a-z]{2,3}_[A-Z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)$/;
export const MUSIC_VOLUME = 0.18; // under a voice; the mix also dips it while the voice speaks

// What a shot list must say before anything is voiced or recorded.
export function specProblems(spec) {
  const out = [];
  if (spec.gif && !["from", "to"].every((k) => spec.gif[k] === undefined || (typeof spec.gif[k] === "number" && spec.gif[k] >= 0))) out.push("gif.from and gif.to are seconds, as numbers");
  if (spec.music?.volume !== undefined && !(typeof spec.music.volume === "number" && spec.music.volume > 0 && spec.music.volume <= 1)) out.push("music.volume is a number above 0 and at most 1 (0.18 when left out)");
  if (spec.backdrop !== undefined && !["paper", "accent"].includes(spec.backdrop)) out.push(`backdrop: "${spec.backdrop}" is not one of: paper, accent`);
  if (spec.look !== undefined && !LOOKS.includes(spec.look)) out.push(`look: "${spec.look}" is not one of: ${LOOKS.join(", ")}`);
  if (spec.frame !== undefined && !FRAMES.includes(spec.frame)) out.push(`frame: "${spec.frame}" is not one of: ${FRAMES.join(", ")}`);
  if (spec.progress !== undefined && !PROGRESS.includes(spec.progress)) out.push(`progress: "${spec.progress}" is not one of: ${PROGRESS.join(", ")}`);
  if (spec.transition !== undefined && !TRANSITIONS.includes(spec.transition)) out.push(`transition: "${spec.transition}" is not one of: ${TRANSITIONS.join(", ")}`);
  if (spec.transition && spec.transition !== "dissolve" && spec.look !== "launch") out.push(`transition "${spec.transition}" is how a title card arrives: it needs "look": "launch"`);
  if (spec.keycaps !== undefined && typeof spec.keycaps !== "boolean") out.push("keycaps is true or false (true when left out): whether a pressed key is drawn on screen");
  if (spec.device !== undefined && !DEVICES.includes(spec.device)) out.push(`device: "${spec.device}" is not one of: ${DEVICES.join(", ")}`);
  if (spec.device === "phone") {
    if (spec.shape && spec.shape !== "vertical") out.push('device "phone" makes a vertical clip: drop "shape", or set it to "vertical"');
    if (spec.viewport) out.push('device "phone" has its own screen size: drop "viewport"');
    if (spec.look && spec.look !== "plain") out.push('device "phone" is filmed in the plain look: drop "look"');
    if (spec.frame) out.push('device "phone" is already a frame: drop "frame"');
    for (const s of spec.scenes || []) (s.steps || []).forEach((x, i) => { if (x.do === "move") out.push(`scene "${s.id}" step ${i + 1} (move): a phone has no pointer to hover with`); });
  }
  if (spec.hide !== undefined && !(Array.isArray(spec.hide) && spec.hide.every((h) => typeof h === "string" && h.trim() && !/[{}]/.test(h)))) out.push('hide is a list of CSS selectors to keep out of the footage, such as [".toast"]');
  for (const s of spec.scenes || []) (s.steps || []).forEach((x, i) => { const where = `scene "${s.id}" step ${i + 1} (${x.do})`; if (x.cut !== undefined && x.do !== "wait") out.push(`${where}: only a "wait" can be cut`); else if (x.cut !== undefined && typeof x.cut !== "boolean") out.push(`${where}: "cut" is true or false, without quotes`); });
  if (spec.motionBlur !== undefined && typeof spec.motionBlur !== "boolean") out.push("motionBlur is true or false (true when left out)");
  // Motion graphics placed as steps: short words, a readable length, a place to point at.
  const snaps = new Set();
  for (const s of spec.scenes || []) {
    (s.steps || []).forEach((x, i) => {
      const where = `scene "${s.id}" step ${i + 1} (${x.do})`;
      if (x.do === "snapshot") {
        if (!x.as) out.push(`${where}: name the moment ("as": "before") so a later "compare" can show it`);
        else snaps.add(x.as);
      }
      if (!(x.do in EFFECTS)) return;
      if (x.ms !== undefined && !(typeof x.ms === "number" && x.ms >= EFFECT_MIN_MS && x.ms <= EFFECT_MAX_MS)) out.push(`${where}: "ms" is between ${EFFECT_MIN_MS} and ${EFFECT_MAX_MS}`);
      if ((x.do === "callout" || x.do === "spotlight") && !x.target && !x.rect) out.push(`${where}: needs a "target" (or a "rect") to point at`);
      if (x.do === "callout" && !x.text) out.push(`${where}: needs "text", the label beside the ring`);
      if (x.do === "callout" && chars(x.text) > CALLOUT_MAX) out.push(`${where}: "${x.text}" is over ${CALLOUT_MAX} characters: a callout is a label, not a sentence`);
      if (x.do === "claim" && !x.text) out.push(`${where}: needs "text"`);
      if (x.do === "claim" && chars(x.text) > CLAIM_MAX) out.push(`${where}: "${x.text}" is over ${CLAIM_MAX} characters: a claim is a few large words`);
      if (x.do === "stat" && typeof x.value !== "number") out.push(`${where}: "value" is the number to count up to`);
      if (x.do === "stat" && x.from !== undefined && typeof x.from !== "number") out.push(`${where}: "from" is a number (0 when left out)`);
      if (x.do === "stat" && chars(x.label) > STAT_LABEL_MAX) out.push(`${where}: label "${x.label}" is over ${STAT_LABEL_MAX} characters`);
      if (x.do === "compare" && !snaps.has(x.with)) out.push(`${where}: no earlier "snapshot" step is named "${x.with ?? ""}"`);
      if (x.do === "cutaway" && !CUTAWAY_TYPES.some((t) => String(x.file || "").toLowerCase().endsWith(t))) out.push(`${where}: "file" is a picture beside the shot list (${CUTAWAY_TYPES.join(", ")})`);
      if ([x.text, x.label, x.before, x.after].some((t) => /[–—]/.test(t || ""))) out.push(`${where}: a long dash appears in on-screen text: use a comma, colon or full stop`);
    });
  }
  for (const o of spec.outputs || []) if (!OUTPUTS.includes(o)) out.push(`outputs: "${o}" is not one of: ${OUTPUTS.join(", ")}`);
  for (const [code, l] of Object.entries(spec.languages || {})) {
    const say = (m) => out.push(`languages.${code}: ${m}`);
    if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(code)) say("a language is named by its code, such as es, fr or pt-BR");
    if (!l.voice && !LANGUAGE_VOICES[code]) say("no default voice for this language: name one in \"voice\" (see references/voices.md)");
    if (!l.cover?.title || !l.cover?.subtitle) say("cover.title and cover.subtitle need a translation");
    if (spec.closing && !l.closing?.title) say("closing.title needs a translation");
    if (spec.closing?.subtitle && !l.closing?.subtitle) say("closing.subtitle needs a translation");
    for (const s of spec.scenes || []) {
      if (!l.say?.[s.id]) say(`scene "${s.id}" has no translated narration under "say"`);
      if (s.section && !l.sections?.[s.section]) say(`section "${s.section}" has no translation under "sections"`);
      for (const x of s.steps || []) if (x.do in EFFECTS) for (const k of EFFECT_WORDS.slice(0, 4)) if (x[k] && !l.effects?.[x[k]]) say(`"${x[k]}" (a ${x.do} in scene "${s.id}") has no translation under "effects"`);
    }
    const local = localize(spec, code);
    const text = [local.cover?.title, local.cover?.subtitle, ...local.scenes.map((s) => s.say)].filter(Boolean).join(" ");
    if (NO_SPACES.test(text)) say("languages written without spaces between words (Chinese, Japanese, Thai) are not supported yet");
    else if (RIGHT_TO_LEFT.test(text)) say("right-to-left languages (Arabic, Hebrew) are not supported yet");
    else if (!out.some((p) => p.startsWith(`languages.${code}:`))) for (const p of specProblems(local)) if (!/^coverage|^scene ".*" shows nothing|^captions\.|^outputs|^shape/.test(p)) say(p);
  }
  const title = words(spec.cover?.title);
  const subtitle = words(spec.cover?.subtitle);
  if (!title.length) out.push('cover.title is missing: every clip opens on a cover slide that names the workflow');
  else if (title.length > TITLE_MAX_WORDS) out.push(`cover.title has ${title.length} words: it must be under 4 ("${spec.cover.title}")`);
  if (!subtitle.length) out.push("cover.subtitle is missing: one or two sentences on what this workflow is about");
  else if (chars(spec.cover.subtitle) > SUBTITLE_MAX_CHARS) out.push(`cover.subtitle has ${chars(spec.cover.subtitle)} characters: it must be under 60 ("${spec.cover.subtitle}")`);
  const sections = sectionsOf(spec.scenes || []);
  (spec.scenes || []).forEach((s, i) => {
    if (!sections[i]) out.push(`scene "${s.id}" is in no section: give the first scene of each part a "section" heading`);
    if (s.section && s.section.length > HEADING_MAX) out.push(`section "${s.section}" is over ${HEADING_MAX} characters: a heading is one short line`);
    if (!s.say) out.push(`scene "${s.id}" has no narration ("say")`);
    if (s.id === "cover") out.push('a scene may not be called "cover": that name is the cover slide\'s');
  });
  if (spec.shape && !(spec.shape in SHAPES)) out.push(`shape "${spec.shape}" is not one of: ${Object.keys(SHAPES).join(", ")}`);
  // The closing slide is optional; when there is one it follows the cover's rules.
  if (spec.closing) {
    const ct = words(spec.closing.title);
    const cs = words(spec.closing.subtitle);
    if (!ct.length) out.push("closing.title is missing: the closing slide needs a title, or drop \"closing\"");
    else if (ct.length > TITLE_MAX_WORDS) out.push(`closing.title has ${ct.length} words: it must be under 4 ("${spec.closing.title}")`);
    if (chars(spec.closing.subtitle) > SUBTITLE_MAX_CHARS) out.push(`closing.subtitle has ${chars(spec.closing.subtitle)} characters: it must be under 60 ("${spec.closing.subtitle}")`);
  }
  for (const s of spec.scenes || []) if (s.id === "closing") out.push('a scene may not be called "closing": that name is the closing slide\'s');
  // Coverage: the interactions the viewer must see, each shown by a scene.
  const ids = new Set((spec.scenes || []).map((s) => s.id));
  const coverage = spec.coverage || [];
  if (!coverage.length) out.push('coverage is missing: list every interaction the viewer must see, each with the "scene" that shows it');
  for (const c of coverage) {
    if (!c.what) out.push("a coverage item has no \"what\"");
    else if (!ids.has(c.scene)) out.push(`coverage "${c.what}" is shown by no scene (scene "${c.scene ?? ""}" does not exist)`);
  }
  if (coverage.length) {
    for (const s of spec.scenes || []) {
      if (!coverage.some((c) => c.scene === s.id)) out.push(`scene "${s.id}" shows nothing on the coverage list: add what it shows, or drop the scene`);
    }
  }
  // The caption style is a choice the person makes by eye, never a silent default.
  if (!spec.captions?.style) out.push('captions.style is missing: show the person the style sheet (styles.mjs), then write the style they pick');
  else if (!CAPTION_STYLES[spec.captions.style]) out.push(`captions.style "${spec.captions.style}" is not one of: ${Object.keys(CAPTION_STYLES).join(", ")}`);
  else {
    const c = spec.captions, st = CAPTION_STYLES[c.style];
    const num = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
    const least = CAPTION_PX_MIN[spec.device === "phone" ? "vertical" : spec.shape] || CAPTION_PX_MIN.wide;
    if (c.size !== undefined && !num(c.size, least, CAPTION_PX_MAX)) out.push(`captions.size is the text height in pixels of the delivered clip, from ${least} to ${CAPTION_PX_MAX} for this shape`);
    if (c.weight !== undefined && !(num(c.weight, 300, 900) && c.weight % 100 === 0)) out.push("captions.weight is 300 to 900 in hundreds (400 is regular, 600 semibold)");
    if (c.background !== undefined && !hasDarkBar(st)) out.push(`captions.background sets how solid a caption's dark bar is: style "${c.style}" has none (bar and reveal do)`);
    else if (c.background !== undefined && !num(c.background, CAPTION_BG_MIN, 1)) out.push(`captions.background is between ${CAPTION_BG_MIN} and 1 (1 is solid): fainter than that, words are lost over a white screen`);
    if (c.foot !== undefined && !num(c.foot, CAPTION_FOOT_MIN, CAPTION_FOOT)) out.push(`captions.foot is where the caption ends, as a share of the frame's height, from ${CAPTION_FOOT_MIN} to ${CAPTION_FOOT}`);
    else if (c.foot !== undefined && (st.pos !== "bottom" || spec.device || (spec.shape && spec.shape !== "wide"))) out.push("captions.foot lifts a caption that sits at the bottom of a wide clip: this style or shape places its own");
  }
  const all = [spec.cover?.title, spec.cover?.subtitle, spec.closing?.title, spec.closing?.subtitle, ...(spec.scenes || []).flatMap((s) => [s.section, s.say])].filter(Boolean);
  if (all.some((t) => /[\u2013\u2014]/.test(t))) out.push("a long dash appears in on-screen text: use a comma, colon or full stop");
  return out;
}
