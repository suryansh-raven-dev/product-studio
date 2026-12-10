#!/usr/bin/env node
// Drives the product through the shot list and records raw footage plus a
// timeline (frames, cursor path, measured camera rects, scene times).
//   node record.mjs <demo.json> --work <dir> --port 9333     the signed-in recording browser
//   node record.mjs <demo.json> --work <dir> --headless       pages that need no sign-in
// Run narrate.swift first: each scene is held for as long as its narration.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launch, connect, shutdown, sleep, parseArgs } from "./lib/cdp.mjs";
import { ease, cropFor, sectionsOf, MOVE_MS, NARRATION_LEAD_MS, NARRATION_TAIL_MS, COVER_TITLE_WEIGHT } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
const specPath = args._[0];
if (!specPath || !args.work || (!args.port && !args.headless)) {
  console.error("usage: record.mjs <demo.json> --work <dir> (--port <n> | --headless)");
  process.exit(2);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const work = resolve(args.work);
const narrationPath = join(work, "narration.json");
if (!existsSync(narrationPath)) throw new Error("No narration.json in the work folder. Run narrate.swift first.");
const narration = JSON.parse(readFileSync(narrationPath, "utf8"));
const speech = Object.fromEntries(narration.scenes.map((s) => [s.id, s]));
for (const s of spec.scenes) {
  if (!speech[s.id]) throw new Error(`Scene "${s.id}" has no narration. Run narrate.swift again.`);
}

const viewport = { width: 1400, height: 900, ...(spec.viewport || {}) };
const toUrl = (u) => (/^[a-z]+:/i.test(u) ? u : pathToFileURL(resolve(dirname(specPath), u)).href);
const framesDir = join(work, "frames");
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

const port = Number(args.port || 9400 + Math.floor(Math.random() * 400));
const child = args.headless ? await launch({ port, profile: join(work, "profile-headless"), headless: true, size: viewport }) : null;
const cdp = await connect(port);

// Finds a "css=…" or "text=…" target and returns its on-screen box. Text takes
// the smallest visible element whose own text, label or placeholder matches.
const LOCATE = `(loc) => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  let el = null;
  if (loc.startsWith("text=")) {
    const want = loc.slice(5).trim().toLowerCase();
    const said = (n) => (n.innerText || n.value || "").trim().toLowerCase();
    const named = (n) => (n.getAttribute("aria-label") || n.getAttribute("placeholder") || n.getAttribute("title") || "").trim().toLowerCase();
    const all = [...document.body.querySelectorAll("*")].filter(visible);
    const area = (n) => { const r = n.getBoundingClientRect(); return r.width * r.height; };
    const pick = (list) => list.sort((a, b) => area(a) - area(b))[0] || null;
    el = pick(all.filter((n) => said(n) === want || named(n) === want)) || pick(all.filter((n) => said(n).includes(want)));
  } else {
    el = [...document.querySelectorAll(loc.replace(/^css=/, ""))].find(visible) || null;
  }
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // The control a click on this target presses: what the press highlight wraps.
  // A semantic control if there is one; otherwise the outermost wrapper that
  // still shows the hand cursor (a clickable row or card built from plain divs).
  let control = el.closest("button, a, input, textarea, select, label, summary, [role=button], [role=tab], [role=menuitem], [role=option], [role=link], [role=checkbox], [role=switch], [tabindex]");
  if (!control) {
    control = el;
    while (control.parentElement && control.parentElement !== document.body && getComputedStyle(control.parentElement).cursor === "pointer") control = control.parentElement;
  }
  const c = control.getBoundingClientRect();
  const whole = c.width > innerWidth * 0.7 || c.height > innerHeight * 0.5 ? r : c;
  const radius = parseFloat(getComputedStyle(whole === c ? control : el).borderTopLeftRadius) || 0;
  return { x: r.left, y: r.top, w: r.width, h: r.height, press: { x: whole.left, y: whole.top, w: whole.width, h: whole.height, radius } };
}`;
// The cover slide is built inside the product's own page and photographed
// there, so it wears the product's look by itself: its page colour, its text
// colour, its heading and body typefaces (web fonts included) and its accent.
// It is removed again before filming starts.
const COVER = `(cover, maxWeight) => {
  const nums = (c) => (/^rgb/.test(c || "") ? c.match(/[\\d.]+/g).map(Number) : null);
  const solid = (c) => { const p = nums(c); return !!c && c !== "transparent" && (!p || p.length < 4 || p[3] > 0.9); };
  const pageColour = () => {
    for (const el of [document.body, document.documentElement]) { const c = getComputedStyle(el).backgroundColor; if (solid(c)) return c; }
    return "rgb(255, 255, 255)";
  };
  const body = getComputedStyle(document.body);
  const shown = (el) => el.getBoundingClientRect().width > 0;
  const heading = [...document.querySelectorAll("h1, h2, h3, [role=heading]")].find(shown);
  const hs = heading ? getComputedStyle(heading) : body;
  // The accent: the most used saturated colour on the product's buttons, links and active tabs.
  const tally = new Map();
  const vivid = (p) => { const hi = Math.max(p[0], p[1], p[2]), lo = Math.min(p[0], p[1], p[2]); return hi > 0 && (hi - lo) / hi > 0.3; };
  for (const el of document.querySelectorAll("button, a, [role=button], [role=tab][aria-selected=true], input[type=submit], .Mui-selected")) {
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    for (const [c, weight] of [[s.backgroundColor, 3], [s.color, 1]]) {
      const p = nums(c);
      if (p && solid(c) && vivid(p)) { const key = "rgb(" + p[0] + ", " + p[1] + ", " + p[2] + ")"; tally.set(key, (tally.get(key) || 0) + weight); }
    }
  }
  // A screen whose controls are all neutral (a quiet home page) still shows the
  // brand somewhere: an icon, a selected tile, a border. Look everywhere before giving up.
  if (!tally.size) {
    for (const el of document.querySelectorAll("body *")) {
      if (!shown(el)) continue;
      const s = getComputedStyle(el);
      for (const c of [s.backgroundColor, s.color, s.fill, s.stroke, s.borderTopColor]) {
        const p = nums(c);
        if (p && solid(c) && vivid(p)) { const key = "rgb(" + p[0] + ", " + p[1] + ", " + p[2] + ")"; tally.set(key, (tally.get(key) || 0) + 1); }
      }
    }
  }
  const accent = ([...tally].sort((a, b) => b[1] - a[1])[0] || [body.color])[0];
  const weight = Math.min(maxWeight, Math.max(500, parseInt(hs.fontWeight, 10) || maxWeight));
  const W = innerWidth, H = innerHeight, background = pageColour();

  const make = (tag, css, text) => { const el = document.createElement(tag); Object.assign(el.style, css); if (text) el.textContent = text; return el; };
  const root = make("div", { position: "fixed", left: "0", top: "0", width: W + "px", height: H + "px", zIndex: "2147483647", background, color: body.color,
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", boxSizing: "border-box", margin: "0", padding: "0" });
  root.id = "__demo_cover";
  const rule = make("div", { width: W * 0.04 + "px", height: Math.max(3, W * 0.003) + "px", background: accent, borderRadius: "2px", marginBottom: W * 0.022 + "px" });
  const title = make("div", { fontFamily: hs.fontFamily, fontWeight: String(weight), letterSpacing: hs.letterSpacing, lineHeight: "1.15", maxWidth: "86%", margin: "0" }, cover.title.trim());
  const sub = make("div", { fontFamily: body.fontFamily, fontWeight: "400", lineHeight: "1.5", maxWidth: "62%", opacity: "0.74", marginTop: W * 0.02 + "px" }, cover.subtitle.replace(/\\s+/g, " ").trim());
  const block = make("div", { display: "flex", flexDirection: "column", alignItems: "center" });
  block.append(rule, title, sub); root.append(block);
  // On the root element, not the body: a product that zooms its body would scale the slide.
  document.documentElement.append(root);
  let t = W * 0.054, s = W * 0.0215;
  for (;;) {
    title.style.fontSize = t + "px"; sub.style.fontSize = s + "px";
    if (block.getBoundingClientRect().height <= H * 0.72 || s <= W * 0.013) break;
    t *= 0.96; s *= 0.95;
  }
  return { background, text: body.color, accent, titleFont: hs.fontFamily.split(",")[0].replace(/["']/g, "").trim(), bodyFont: body.fontFamily.split(",")[0].replace(/["']/g, "").trim(), titleWeight: weight };
}`;

const locate = (loc) => cdp.evaluate(`(${LOCATE})(${JSON.stringify(loc)})`);

async function waitFor(loc, where, timeout = 15000) {
  const until = Date.now() + timeout;
  for (;;) {
    const box = await locate(loc).catch(() => null);
    if (box) return box;
    if (Date.now() > until) throw new Error(`${where}: "${loc}" never appeared on screen.`);
    await sleep(100);
  }
}

// On screen means inside the recorded frame: an off-screen target is a shot
// list error (add a scroll step), never something to scroll to silently.
async function onScreen(loc, where) {
  const box = await waitFor(loc, where);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (cx < 0 || cy < 0 || cx > viewport.width || cy > viewport.height) {
    throw new Error(`${where}: "${loc}" is outside the recorded frame. Add a scroll step before it.`);
  }
  return { ...box, cx, cy };
}

await cdp.send("Page.enable");
await cdp.send("Runtime.enable");
await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 2, mobile: false });
await cdp.send("Page.bringToFront").catch(() => {});
// Keep the page focused whatever the window is doing: without this a click
// lands but the field never takes focus, and typed text goes nowhere.
await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
if (spec.url) await cdp.send("Page.navigate", { url: toUrl(spec.url) });
if (spec.ready) await waitFor(spec.ready, "start", 30000);
await sleep(600);

const coverStyle = await cdp.evaluate(`(${COVER})(${JSON.stringify(spec.cover)}, ${COVER_TITLE_WEIGHT})`);
await cdp.evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
await sleep(300);
const coverShot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 93 });
writeFileSync(join(framesDir, "cover.jpg"), Buffer.from(coverShot.data, "base64"));
await cdp.evaluate('document.getElementById("__demo_cover")?.remove()');
await sleep(250);
const cover = { ...spec.cover, image: "cover.jpg", style: coverStyle, audio: speech.cover?.file || null, audioMs: speech.cover?.ms || 0 };

let t0 = 0;
const now = () => Date.now() - t0;
const frames = [];
const cursor = [];
const clicks = [];
const camera = [];
const scenes = [];
let cur = { x: viewport.width * 0.5, y: viewport.height * 0.55 };

// Footage is a loop of full-resolution stills (viewport x DPR 2), not the
// browser's screencast: the screencast ignores the emulated size and DPR and
// records the real window at 1x, so every zoom would be soft. Stills run at
// about 12 a second; the camera and cursor are drawn at full rate in the edit.
let seq = 0;
let filming = false;
let last = "";
let shooting = null; // the still in flight, if any
let pressing = false;
async function film() {
  while (filming) {
    if (pressing) {
      await sleep(5);
      continue;
    }
    const t = now();
    shooting = cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 88, optimizeForSpeed: true }).catch(() => null);
    const shot = await shooting;
    shooting = null;
    if (!shot || !filming) break;
    if (shot.data !== last) {
      last = shot.data;
      const file = `${String(++seq).padStart(6, "0")}.jpg`;
      writeFileSync(join(framesDir, file), Buffer.from(shot.data, "base64"));
      frames.push({ t: frames.length ? Math.round((t + now()) / 2) : 0, file });
    }
    await sleep(10);
  }
}

async function moveTo(x, y, ms) {
  const from = { ...cur };
  const dur = ms ?? Math.min(900, Math.max(280, Math.hypot(x - from.x, y - from.y) * 0.9));
  const start = Date.now();
  for (;;) {
    const p = Math.min(1, (Date.now() - start) / dur);
    cur = { x: from.x + (x - from.x) * ease(p), y: from.y + (y - from.y) * ease(p) };
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cur.x, y: cur.y });
    cursor.push({ t: now(), x: cur.x, y: cur.y });
    if (p >= 1) return;
    await sleep(16);
  }
}

async function click(loc, where) {
  const box = await onScreen(loc, where);
  await moveTo(box.cx, box.cy);
  await sleep(140);
  const at = { x: cur.x, y: cur.y, button: "left", clickCount: 1 };
  // A press that overlaps a still being taken can be swallowed (the click
  // lands on nothing, about one run in four): let the still finish first.
  pressing = true;
  await shooting;
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
  clicks.push({ t: now(), x: cur.x, y: cur.y, where, kind: "click", box: box.press });
  await sleep(60);
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
  pressing = false;
  await sleep(380);
}

const KEYS = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
const MODS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
async function press(combo) {
  const parts = combo.split("+");
  const key = parts.pop();
  const modifiers = parts.reduce((m, p) => m | (MODS[p] || 0), 0);
  const letter = key.length === 1;
  const params = {
    key,
    modifiers,
    code: letter ? `Key${key.toUpperCase()}` : key,
    windowsVirtualKeyCode: letter ? key.toUpperCase().charCodeAt(0) : KEYS[key],
  };
  if (!params.windowsVirtualKeyCode) throw new Error(`Unknown key "${key}".`);
  clicks.push({ t: now(), x: cur.x, y: cur.y, where: `key ${combo}`, kind: "key" });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...params, ...(key === "Enter" ? { text: "\r" } : {}) });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  await sleep(300);
}

async function run(step, where) {
  switch (step.do) {
    case "goto":
      await cdp.send("Page.navigate", { url: toUrl(step.url) });
      break;
    case "wait":
      await waitFor(step.for, where, step.timeout);
      break;
    case "pause":
      await sleep(step.ms ?? 600);
      break;
    case "focus": {
      // The camera's subject is MEASURED on the live page at this moment,
      // never guessed from a click point, then kept inside the frame.
      const found = step.wide || step.rect ? null : await waitFor(step.target, where);
      const rect = step.wide ? null : step.rect || { x: found.x, y: found.y, w: found.w, h: found.h };
      const pad = step.pad ?? 28;
      const crop = cropFor(rect, viewport.width, viewport.height, pad);
      camera.push({ t: now(), rect, pad, target: step.wide ? "wide" : step.target || "rect", zoom: +(viewport.width / crop.w).toFixed(2) });
      await sleep(MOVE_MS + 150);
      break;
    }
    case "move": {
      const box = await onScreen(step.target, where);
      await moveTo(box.cx, box.cy);
      break;
    }
    case "click":
      await click(step.target, where);
      break;
    case "type":
      if (step.target) await click(step.target, where);
      for (const ch of step.text) {
        await cdp.send("Input.insertText", { text: ch });
        await sleep(step.delay ?? 55);
      }
      await sleep(250);
      // Typing that lands nowhere records a demo of nothing: stop here.
      const landed = await cdp.evaluate(`(() => { const a = document.activeElement; return a && a !== document.body ? a.tagName + "|" + ((a.value ?? "") + (a.innerText ?? "")) : ""; })()`);
      if (!landed.includes(step.text)) {
        throw new Error(`${where}: the typed text did not land in a field (focus is on ${landed ? landed.split("|")[0].toLowerCase() : "nothing"}). Click the field first (give "type" a target).`);
      }
      break;
    case "key":
      await press(step.key);
      break;
    case "scroll": {
      if (step.target) {
        const box = await onScreen(step.target, where);
        await moveTo(box.cx, box.cy);
      }
      for (let i = 0; i < 12; i++) {
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cur.x, y: cur.y, deltaX: 0, deltaY: (step.dy ?? 400) / 12 });
        await sleep(30);
      }
      await sleep(350);
      break;
    }
    default:
      throw new Error(`${where}: unknown step "${step.do}".`);
  }
}

let failure = null;
let filmed = null;
try {
  t0 = Date.now();
  cursor.push({ t: 0, ...cur });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cur.x, y: cur.y });
  filming = true;
  filmed = film();

  const sections = sectionsOf(spec.scenes);
  for (const [n, scene] of spec.scenes.entries()) {
    const start = now();
    if (n === 0) await sleep(700); // an establishing beat on the whole screen
    for (const [i, step] of (scene.steps || []).entries()) await run(step, `scene "${scene.id}" step ${i + 1} (${step.do})`);
    const audioMs = speech[scene.id].ms;
    const hold = start + NARRATION_LEAD_MS + audioMs + NARRATION_TAIL_MS - now();
    if (hold > 0) await sleep(hold);
    scenes.push({ id: scene.id, section: sections[n], say: scene.say, start, end: now(), narrationStart: start + NARRATION_LEAD_MS, audioMs, audio: speech[scene.id].file, words: speech[scene.id].words || [] });
  }
  // Every recording ends on the whole screen.
  if (camera.length && camera[camera.length - 1].rect) {
    camera.push({ t: now(), rect: null, pad: 0, target: "wide", zoom: 1 });
    await sleep(MOVE_MS + 300);
  }
} catch (err) {
  failure = err;
}
const total = now();
filming = false;
await filmed;
if (child) await shutdown(cdp, child, join(work, "profile-headless"));
else {
  await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  cdp.close();
}
if (failure) {
  console.error(`capture FAILED: ${failure.message}`);
  process.exit(1);
}
if (!frames.length) {
  console.error("capture FAILED: the browser sent no footage. Is its window minimised?");
  process.exit(1);
}

writeFileSync(
  join(work, "timeline.json"),
  JSON.stringify({ name: spec.name, captions: spec.captions, cover, coverage: spec.coverage, viewport, dpr: 2, total, voice: narration.voice, voiceName: narration.voiceName, scenes, camera, clicks, cursor, frames })
);
for (const s of scenes) console.log(`scene ${s.id}: ${(s.start / 1000).toFixed(1)}s to ${(s.end / 1000).toFixed(1)}s, speech ${(s.audioMs / 1000).toFixed(1)}s`);
for (const k of camera) {
  const r = k.rect ? `${Math.round(k.rect.x)},${Math.round(k.rect.y)} ${Math.round(k.rect.w)}x${Math.round(k.rect.h)}` : "whole screen";
  console.log(`camera ${(k.t / 1000).toFixed(1)}s: ${k.target} [${r}] zoom ${k.zoom}x`);
}
console.log(`cover: page ${coverStyle.background}, text ${coverStyle.text}, accent ${coverStyle.accent}, title ${coverStyle.titleFont} ${coverStyle.titleWeight}, body ${coverStyle.bodyFont}`);
console.log(`capture OK: ${(total / 1000).toFixed(1)}s, ${frames.length} frames, ${clicks.length} clicks`);
