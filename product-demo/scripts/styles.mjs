#!/usr/bin/env node
// The caption style sheet: all sixteen styles drawn over the product's own
// screen, saying a line of the clip's own narration, so the person picks a
// style by eye before anything is recorded.
//   node styles.mjs <demo.json> (--port 9333 | --headless) [--work <dir>] [--clip]
// Writes caption-styles.jpg (a 4x4 grid, each tile numbered and named) and,
// with --clip, caption-styles.mp4 (each style playing in turn, about 50s),
// which shows what a still cannot: how the word-by-word styles move.
//   node styles.mjs <demo.json> ... --only highlight      one style, full frame
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { launch, connect, shutdown, sleep, parseArgs } from "./lib/cdp.mjs";
import { openStage } from "./lib/stage.mjs";
import { CAPTION_STYLES, captionStyle, buildCaptions, captionAt, frameFor, wideScale, viewportFor, localize, safeUrl, shapeFor, dprFor, PHONE_AGENT } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
const specPath = args._[0];
if (!specPath || (!args.port && !args.headless)) {
  console.error("usage: styles.mjs <demo.json> (--port <n> | --headless) [--work <dir>] [--clip] [--only <style>] [--shape wide|square|vertical]");
  process.exit(2);
}
const spec = localize(JSON.parse(readFileSync(specPath, "utf8")), args.lang);
// The name becomes a folder: the same rule as make.mjs, so it cannot point elsewhere.
if (!/^[a-z0-9][a-z0-9-]*$/.test(spec.name || "")) throw new Error('The shot list needs a "name" in lowercase-with-dashes.');
const work = resolve(args.work || join(tmpdir(), "product-demo", spec.name));
const shape = shapeFor(spec, args.shape);
const phone = spec.device === "phone";
const viewport = viewportFor(shape, spec);
mkdirSync(join(work, "frames"), { recursive: true });

// 1. A still of the product's own screen, to put the captions over.
const port = Number(args.port || 9400 + Math.floor(Math.random() * 400));
const child = args.headless ? await launch({ port, profile: join(work, "profile-headless"), headless: true, size: viewport }) : null;
const cdp = await connect(port);
await cdp.send("Page.enable");
await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: dprFor(spec), mobile: phone });
if (phone) await cdp.send("Emulation.setUserAgentOverride", { userAgent: PHONE_AGENT, platform: "iPhone" });
if (spec.url) {
  const url = safeUrl(String(spec.url), dirname(resolve(specPath)));
  if (cdp.url !== url) await cdp.send("Page.navigate", { url });
}
await sleep(1500);
const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
writeFileSync(join(work, "frames", "styles-bg.jpg"), Buffer.from(shot.data, "base64"));
if (child) await shutdown(cdp, child, join(work, "profile-headless"));
else {
  await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  if (phone) await cdp.send("Emulation.setUserAgentOverride", { userAgent: "" }).catch(() => {});
  cdp.close();
}

// 2. A line of the clip's own narration, with stand-in word timings (the real
// ones come from the voice later; here they only drive the word effects).
const say = spec.scenes?.[0]?.say || "Pick the caption style that suits this clip best.";
const WORD_MS = 300;
const words = say.split(/\s+/).filter(Boolean).map((text, i) => ({ text, ms: i * WORD_MS }));
const sample = { scenes: [{ id: "sample", words, narrationStart: 0, audioMs: words.length * WORD_MS }] };
// Drawn in the clip's own shape, so the pick is made on what will be delivered.
const frame = frameFor(shape, viewport, wideScale(viewport), spec.device);
const ids = Object.keys(CAPTION_STYLES).filter((id) => !args.only || id === args.only);
if (!ids.length) throw new Error(`Unknown style "${args.only}". Styles: ${Object.keys(CAPTION_STYLES).join(", ")}`);
const styled = ids.map((id) => {
  // The sheet shows each style as it comes; one style alone wears the shot list's own size, weight and background.
  const own = args.only ? spec.captions || {} : { accent: spec.captions?.accent };
  const style = captionStyle({ ...own, style: id }, null, frame);
  return { id, style, captions: buildCaptions(sample, style) };
});
const tag = (st) => `${String(st.n).padStart(2, "0")}  ${st.name}`;
const base = { file: "styles-bg.jpg", crop: { x: 0, y: 0, w: viewport.width, h: viewport.height }, cursor: null, ripples: [], heading: null, cover: null };

const { W, H } = frame;
const stage = await openStage({ work, vw: viewport.width, vh: viewport.height, frame });

// 3. The sheet: each style caught mid-line, on the word being spoken.
const cols = ids.length > 1 ? 4 : 1;
const tw = ids.length > 1 ? (frame.wide ? 700 : 420) : W;
await stage.call("sheetBegin", cols, Math.ceil(ids.length / cols), tw, Math.round((tw * H) / W), ids.length > 1 ? 16 : 0);
for (const [i, s] of styled.entries()) {
  const c = s.captions[Math.min(1, s.captions.length - 1)];
  const mid = c.words[Math.floor((c.words.length - 1) / 2)];
  await stage.frame({ ...base, caption: { style: s.style, ...captionAt(c, mid.at + 1), p: 1 }, tag: tag(s.style) });
  await stage.call("sheetTile", i);
}
const sheetUrl = await stage.call("sheetDone");
const sheetPath = join(work, args.only ? `caption-style-${args.only}.jpg` : "caption-styles.jpg");
writeFileSync(sheetPath, Buffer.from(sheetUrl.slice(sheetUrl.indexOf(",") + 1), "base64"));
console.log(`style sheet: ${sheetPath}`);

// 4. The clip: every style playing the line in turn.
if (args.clip) {
  const fps = 30;
  const each = words.length * WORD_MS + 500;
  const clipPath = join(work, args.only ? `caption-style-${args.only}.mp4` : "caption-styles.mp4");
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", clipPath], { stdio: ["pipe", "inherit", "inherit"] });
  const done = once(ffmpeg, "close");
  for (const s of styled) {
    for (let i = 0; i < (each / 1000) * fps; i++) {
      const at = (i * 1000) / fps;
      const c = s.captions.find((x) => at >= x.start && at < x.end);
      const jpeg = await stage.frame({ ...base, caption: c ? { style: s.style, ...captionAt(c, at) } : null, tag: tag(s.style) });
      if (!ffmpeg.stdin.write(jpeg)) await once(ffmpeg.stdin, "drain");
    }
  }
  ffmpeg.stdin.end();
  await done;
  console.log(`style clip: ${clipPath}`);
}
await stage.close();
console.log(ids.map((id) => `${String(CAPTION_STYLES[id].n).padStart(2)} ${id} (${CAPTION_STYLES[id].name}, ${CAPTION_STYLES[id].group})`).join("\n"));
