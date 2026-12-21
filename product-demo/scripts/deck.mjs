#!/usr/bin/env node
// The slide deck: the same recording, as slides to present at your own pace.
// A title slide from the cover, one slide per scene (its section heading, a
// looping cut of that moment, the narration as speaker notes) and the closing
// slide in the accent fill. Written as a Slidev deck (Markdown, editable), with
// a PDF copy made by the browser this skill already uses. No second recording.
//   node deck.mjs --work <dir> --out <folder> [--video <file.mp4>]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { parseArgs, launch, connect, shutdown, sleep } from "./lib/cdp.mjs";
import { openStage } from "./lib/stage.mjs";
import { cameraAt, cursorAt, fingerAt, frameFor, keyLabel } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
if (!args.work || !args.out) {
  console.error("usage: deck.mjs --work <dir> --out <folder> [--video <file.mp4>]");
  process.exit(2);
}
const work = resolve(args.work);
const out = resolve(args.out);
const video = args.video ? resolve(String(args.video)) : null;
const timeline = JSON.parse(readFileSync(join(work, "timeline.json"), "utf8"));
const edit = existsSync(join(work, "edit.json")) ? JSON.parse(readFileSync(join(work, "edit.json"), "utf8")) : null;
const { width: vw, height: vh } = timeline.viewport;
const frame = frameFor("wide", timeline.viewport, timeline.device === "phone" ? 2 : 1);
const frames = timeline.frames;
const fileAt = (t) => {
  let i = 0;
  while (i + 1 < frames.length && frames[i + 1].t <= t) i++;
  return frames[i].file;
};

rmSync(out, { recursive: true, force: true });
const images = join(out, "public", "images");
mkdirSync(images, { recursive: true });

// One still per scene: its first press, outlined, or how the scene ends.
const stage = await openStage({ work, vw, vh, frame, bg: timeline.cover?.style?.background });
const slides = [];
for (const [i, s] of timeline.scenes.entries()) {
  const last = i === timeline.scenes.length - 1;
  const k = timeline.clicks.find((c) => c.t >= s.start && (c.t < s.end || last)) || null;
  const t = k ? k.t : Math.max(s.start, (last ? timeline.total : s.end) - 60);
  const base = `${String(i + 1).padStart(2, "0")}-${String(s.id).replace(/[^a-z0-9-]+/gi, "-")}`;
  const bytes = await stage.frame({
    file: fileAt(t),
    crop: cameraAt(timeline, t),
    cursor: k && k.kind !== "key" && timeline.device !== "phone" ? cursorAt(timeline, t) : null,
    finger: k && k.kind !== "key" && timeline.device === "phone" ? fingerAt(timeline, t) : null,
    keys: k && k.kind === "key" ? [{ label: keyLabel(k.key), p: 0.4 }] : [],
    ripples: k && k.kind !== "key" ? [{ x: k.x, y: k.y, box: k.box || null, p: 0.12 }] : [],
    heading: null, caption: null, cover: null, closing: null,
  });
  writeFileSync(join(images, `${base}.jpg`), bytes);
  const slide = { scene: s, still: `${base}.jpg`, loop: null };
  // The moving version: that scene alone, cut from the finished clip, silent.
  if (video && edit && existsSync(video)) {
    const from = (edit.offset + s.start) / 1000;
    const length = Math.max(1, ((last ? timeline.total : s.end) - s.start) / 1000);
    // A square or vertical clip holds the screen as a card; the slide shows
    // that card alone, so the loop is the screen's own shape at slide size.
    // The edit records where it put the card (a window bar or the launch look moves it).
    const card = edit.card ? { wide: false, W: edit.card.W, S: edit.card } : edit.shape === "wide" || !edit.shape ? { wide: true, W: edit.width } : frameFor(edit.shape, timeline.viewport);
    const z = edit.width / card.W;
    const even = (n) => Math.floor((n * z) / 2) * 2;
    const crop = card.wide ? "" : `crop=${even(card.S.w)}:${even(card.S.h)}:${even(card.S.x)}:${even(card.S.y)},`;
    const width = Math.min(card.wide ? edit.width : even(card.S.w), 720);
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(from), "-t", String(length), "-i", video, "-vf", `${crop}fps=8,scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, "-loop", "0", join(images, `${base}.gif`)]);
    if (r.status === 0) slide.loop = `${base}.gif`;
  }
  slides.push(slide);
}
await stage.close();

// Text is the person's own words; keep it from being read as markup or code.
const text = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\{\{/g, "&#123;&#123;").replace(/\r?\n/g, " ").trim();
const notes = (s) => `<!--\n${String(s ?? "").replace(/--+>/g, "").trim()}\n-->`;

const cover = timeline.cover;
const closing = timeline.closing;
const accent = cover.style?.accent || "rgb(31, 111, 235)";
const ink = closing?.style?.text || "rgb(255, 255, 255)";
// The deck is light or dark as the product's own cover is.
const [r, g, b] = (String(cover.style?.background || "").match(/\d+/g) || [255, 255, 255]).map(Number);
const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
const md = [
  "---",
  "theme: default",
  `title: ${JSON.stringify(String(cover.title))}`,
  `colorSchema: ${dark ? "dark" : "light"}`,
  "transition: slide-left",
  "layout: center",
  "class: text-center title-slide",
  "---",
  "",
  `# ${text(cover.title)}`,
  "",
  text(cover.subtitle),
  "",
  notes([cover.title, cover.subtitle].filter(Boolean).join(". ")),
  "",
];
const problems = [];
for (const x of slides) {
  const s = x.scene;
  if (!s.say) problems.push(`scene "${s.id}" has no speaker notes`);
  if (!existsSync(join(images, x.still))) problems.push(`scene "${s.id}" has no picture`);
  md.push("---", "class: step-slide", "---", "", `# ${text(s.section)}`, "", `<img class="shot" src="/images/${x.loop || x.still}" alt="${text(s.section).replace(/"/g, "&quot;")}" />`, "", notes(s.say), "");
}
if (closing) {
  md.push("---", "layout: center", "class: text-center closing-slide", "---", "", `# ${text(closing.title)}`, "", text(closing.subtitle), "", notes([closing.title, closing.subtitle].filter(Boolean).join(". ")), "");
}
writeFileSync(join(out, "slides.md"), md.join("\n"));
writeFileSync(
  join(out, "style.css"),
  `/* The product's own accent, read from the recording. */
:root { --deck-accent: ${accent}; --deck-closing-ink: ${ink}; --slidev-theme-primary: ${accent}; }
.slidev-layout.title-slide h1::before { content: ""; display: block; width: 48px; height: 4px; margin: 0 auto 20px; background: var(--deck-accent); border-radius: 2px; }
.slidev-layout.step-slide h1 { font-size: 1.9rem; margin-bottom: 0.75rem; }
.slidev-layout.step-slide .shot { display: block; max-width: 100%; max-height: 400px; margin: 0 auto; border-radius: 8px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18); }
.slidev-layout.closing-slide { background: var(--deck-accent); color: var(--deck-closing-ink); }
.slidev-layout.closing-slide h1, .slidev-layout.closing-slide p { color: var(--deck-closing-ink); opacity: 1; }
`,
);
writeFileSync(join(out, "package.json"), JSON.stringify({ private: true, type: "module", scripts: { dev: "slidev --open", build: "slidev build" }, dependencies: { "@slidev/cli": "^53.0.0", "@slidev/theme-default": "^0.25.0" } }, null, 2) + "\n");
writeFileSync(
  join(out, "README.md"),
  [`# ${text(cover.title)}: slide deck`, "", "Present it (needs Node.js; the first run downloads the slide tool):", "", "```", "npm install", "npm run dev", "```", "", "Press `o` for the overview and open presenter mode from the bar at the bottom left to see the speaker notes.", "", "Change any wording in `slides.md`. `deck.pdf` is the same deck as a file to send.", ""].join("\n"),
);

// The PDF copy: the same slides as stills, printed by the browser already here.
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const stillUrl = (f) => pathToFileURL(join(images, f)).href;
const pages = [
  `<section class="center"><i></i><h1>${esc(cover.title)}</h1><p>${esc(cover.subtitle)}</p></section>`,
  ...slides.map((x) => `<section><h2>${esc(x.scene.section)}</h2><img src="${stillUrl(x.still)}"><p class="say">${esc(x.scene.say)}</p></section>`),
  ...(closing ? [`<section class="center closing"><h1>${esc(closing.title)}</h1><p>${esc(closing.subtitle)}</p></section>`] : []),
];
const printPage = join(out, "print.html");
writeFileSync(
  printPage,
  `<!doctype html><meta charset="utf-8"><style>
@page { size: 1280px 720px; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 20px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: rgb(27, 36, 48); }
section { width: 1280px; height: 720px; padding: 44px 64px; page-break-after: always; overflow: hidden; display: flex; flex-direction: column; background: #fff; }
section.center { align-items: center; justify-content: center; text-align: center; }
section.center i { width: 48px; height: 4px; border-radius: 2px; background: ${accent}; margin-bottom: 24px; }
section.closing { background: ${accent}; color: ${ink}; }
h1 { font-size: 54px; font-weight: 600; margin: 0 0 16px; } h2 { font-size: 32px; font-weight: 600; margin: 0 0 18px; }
p { margin: 0; max-width: 900px; } p.say { flex: none; margin-top: 16px; font-size: 18px; max-width: none; } h2 { flex: none; }
/* The picture gives way to the words: long narration is never cut off. */
img { display: block; flex: 0 1 auto; min-height: 0; max-width: 100%; max-height: 480px; object-fit: contain; align-self: center; border-radius: 8px; box-shadow: 0 6px 24px rgba(0,0,0,.18); }
</style>${pages.join("")}`,
);
const port = 9800 + Math.floor(Math.random() * 150);
const profile = join(work, "profile-deck");
const child = await launch({ port, profile, headless: true, url: pathToFileURL(printPage).href, size: { width: 1280, height: 720 } });
const cdp = await connect(port);
let pdf = false;
try {
  for (let i = 0; i < 100 && !(await cdp.evaluate("document.readyState === 'complete' && [...document.images].every((i) => i.complete)").catch(() => false)); i++) await sleep(50);
  const r = await cdp.send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true });
  writeFileSync(join(out, "deck.pdf"), Buffer.from(r.data, "base64"));
  pdf = true;
} catch (e) {
  problems.push(`the PDF copy could not be made (${e.message})`);
}
await shutdown(cdp, child, profile);
rmSync(printPage, { force: true });

if (problems.length) {
  console.error(`deck FAILED: ${problems.join("; ")}`);
  process.exit(1);
}
const moving = slides.filter((x) => x.loop).length;
console.log(`deck OK: ${join(out, "slides.md")} (${slides.length + 1 + (closing ? 1 : 0)} slides, ${moving} moving, notes on every slide${pdf ? ", deck.pdf" : ""})`);
