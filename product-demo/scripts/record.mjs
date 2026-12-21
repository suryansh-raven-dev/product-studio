#!/usr/bin/env node
// Drives the product through the shot list and records raw footage plus a
// timeline (frames, cursor path, measured camera rects, scene times).
//   node record.mjs <demo.json> --work <dir> --port 9333     the signed-in recording browser
//   node record.mjs <demo.json> --work <dir> --headless       pages that need no sign-in
// Run narrate.swift first: each scene is held for as long as its narration.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, copyFileSync } from "node:fs";
import { join, dirname, resolve, relative, isAbsolute, extname, basename } from "node:path";
import { launch, connect, shutdown, sleep, parseArgs } from "./lib/cdp.mjs";
import { ease, cropFor, sectionsOf, slideBox, viewportFor, MOVE_MS, NARRATION_LEAD_MS, NARRATION_TAIL_MS, TITLE_CARD_MS, COVER_TITLE_WEIGHT, EFFECTS, localize, safeUrl, placeProblems, shapeFor, dprFor, hiddenFor, PHONE_AGENT } from "./lib/timeline.mjs";

const args = parseArgs(process.argv.slice(2));
const specPath = args._[0];
if (!specPath || !args.work || (!args.port && !args.headless)) {
  console.error("usage: record.mjs <demo.json> --work <dir> (--port <n> | --headless)");
  process.exit(2);
}
const spec = localize(JSON.parse(readFileSync(specPath, "utf8")), args.lang);
const work = resolve(args.work);
// Where the shot list may send the browser is checked before anything else runs.
const specDir = resolve(dirname(specPath));
const places = placeProblems(spec, specDir);
if (places.length) throw new Error(places.join("\n"));
const narrationPath = join(work, "narration.json");
if (!existsSync(narrationPath)) throw new Error("No narration.json in the work folder. Run narrate.swift first.");
const narration = JSON.parse(readFileSync(narrationPath, "utf8"));
const speech = Object.fromEntries(narration.scenes.map((s) => [s.id, s]));
for (const s of spec.scenes) {
  if (!speech[s.id]) throw new Error(`Scene "${s.id}" has no narration. Run narrate.swift again.`);
}

const shape = shapeFor(spec, args.shape);
const phone = spec.device === "phone"; // touch in place of a pointer, at a phone's size
const dpr = dprFor(spec);
const viewport = viewportFor(shape, spec);
const toUrl = (u) => safeUrl(String(u), specDir);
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
// The same builder makes the closing slide. A slide may carry the product's
// logo (given, or found among the page's own icons) and, faintly behind the
// text, a blurred still of the product's own screen.
const COVER = `async (cover, maxWeight) => {
  const nums = (c) => (/^rgb/.test(c || "") ? c.match(/[\\d.]+/g).map(Number) : null);
  const solid = (c) => { const p = nums(c); return !!c && c !== "transparent" && (!p || p.length < 4 || p[3] > 0.9); };
  const pageColour = () => {
    for (const el of [document.body, document.documentElement]) { const c = getComputedStyle(el).backgroundColor; if (solid(c)) return c; }
    return "rgb(255, 255, 255)";
  };
  const body = getComputedStyle(document.body);
  // Only what the viewer can see counts: a closed menu's red "Log Out" once made the closing slide red.
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility !== "hidden" && !el.closest("[aria-hidden=true], [inert]");
  };
  // The page's main heading is its largest one, not the first in the markup (often a menu label).
  const heading = [...document.querySelectorAll("h1, h2, h3, [role=heading]")].filter(shown).sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
  const hs = heading ? getComputedStyle(heading) : body;
  // The accent: the most used saturated colour on the product's buttons, links and active tabs.
  const tally = new Map();
  // Vivid means a real colour: a dark ink with a faint tint (a near-black text colour) is not one.
  const vivid = (p) => { const hi = Math.max(p[0], p[1], p[2]), lo = Math.min(p[0], p[1], p[2]); return hi - lo >= 50 && (hi - lo) / hi > 0.3; };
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
  // W is what sizes are measured against; the slide itself is box.w by box.h.
  const W = cover.unit, H = cover.box.h, page = pageColour();
  // The closing slide must never pass for the cover: it is filled with the
  // product's accent, in whichever ink (white or near-black) reads best on it.
  const closing = cover.variant === "closing";
  const lum = (p) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
  const ap = nums(accent) || [40, 90, 200];
  const ink = 1.05 / (lum(ap) + 0.05) >= (lum(ap) + 0.05) / (lum([20, 24, 31]) + 0.05) ? "rgb(255, 255, 255)" : "rgb(20, 24, 31)";
  const background = closing ? "rgb(" + ap.slice(0, 3).join(", ") + ")" : page;
  let logo = null;
  if (cover.logo !== false && !closing) {
    let src = cover.logo;
    if (!src) {
      const size = (l) => (/svg/.test(l.type || l.href) ? 4096 : parseInt((l.getAttribute("sizes") || "0").split("x")[0], 10) || 0);
      const icons = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"], link[rel="mask-icon"]')].filter((l) => l.href).sort((a, b) => size(b) - size(a));
      src = icons[0] ? icons[0].href : null;
    }
    if (src) {
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
        // A found icon must be large enough to enlarge cleanly; a given logo is trusted.
        if (cover.logo || /svg/.test(src) || img.naturalWidth >= 64) logo = img;
      } catch (e) {}
    }
  }

  const make = (tag, css, text) => { const el = document.createElement(tag); Object.assign(el.style, css); if (text) el.textContent = text; return el; };
  const root = make("div", { position: "fixed", left: "0", top: "0", width: cover.box.w + "px", height: H + "px", zIndex: "2147483647", background, color: closing ? ink : body.color, overflow: "hidden",
    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", boxSizing: "border-box", margin: "0", padding: "0" });
  root.id = "__demo_cover";
  if (cover.backdrop && !closing) {
    const inset = -W * 0.04 + "px";
    root.append(make("div", { position: "absolute", left: inset, top: inset, right: inset, bottom: inset, backgroundImage: "url(" + cover.backdrop + ")", backgroundSize: "cover", backgroundPosition: "center top", filter: "blur(" + W * 0.006 + "px)" }));
    root.append(make("div", { position: "absolute", left: "0", top: "0", right: "0", bottom: "0", background, opacity: "0.86" }));
  }
  const rule = make("div", { width: W * 0.04 + "px", height: Math.max(3, W * 0.003) + "px", background: accent, borderRadius: "2px", marginBottom: W * 0.022 + "px" });
  const title = make("div", { fontFamily: hs.fontFamily, fontWeight: String(weight), letterSpacing: hs.letterSpacing, lineHeight: "1.15", maxWidth: "86%", margin: "0" }, cover.title.trim());
  const sub = make("div", { fontFamily: body.fontFamily, fontWeight: "400", lineHeight: "1.5", maxWidth: cover.box.w < cover.unit ? "80%" : "62%", opacity: closing ? "0.9" : "0.74", marginTop: W * 0.02 + "px" }, (cover.subtitle || "").replace(/\\s+/g, " ").trim());
  const block = make("div", { display: "flex", flexDirection: "column", alignItems: "center", position: "relative", width: "100%" });
  if (logo) {
    Object.assign(logo.style, { height: W * 0.058 + "px", width: "auto", maxWidth: "40%", objectFit: "contain", marginBottom: W * 0.026 + "px", borderRadius: W * 0.008 + "px" });
    block.append(logo);
  }
  if (!closing) block.append(rule);
  block.append(title);
  if (cover.subtitle) block.append(sub);
  root.append(block);
  // On the root element, not the body: a product that zooms its body would scale the slide.
  document.documentElement.append(root);
  let t = W * 0.054, s = W * 0.0215;
  for (;;) {
    title.style.fontSize = t + "px"; sub.style.fontSize = s + "px";
    if (block.getBoundingClientRect().height <= H * 0.72 || s <= W * 0.013) break;
    t *= 0.96; s *= 0.95;
  }
  return { variant: closing ? "closing" : "cover", logo: !!logo, logoSrc: logo ? logo.src : null, backdrop: !!cover.backdrop && !closing, background, text: closing ? ink : body.color, accent, titleFont: hs.fontFamily.split(",")[0].replace(/["']/g, "").trim(), bodyFont: body.fontFamily.split(",")[0].replace(/["']/g, "").trim(), titleStack: hs.fontFamily, bodyStack: body.fontFamily, titleWeight: weight };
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
await cdp.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: dpr, mobile: phone, ...(phone ? { screenOrientation: { type: "portraitPrimary", angle: 0 } } : {}) });
if (phone) {
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp.send("Emulation.setUserAgentOverride", { userAgent: PHONE_AGENT, platform: "iPhone" });
}
// Things the shot list keeps out of the footage (a toast, a hover tooltip on a phone).
// An adopted sheet, not a <style>: a strict page policy refuses the second.
const hide = hiddenFor(spec);
const HIDE = `(() => { const s = new CSSStyleSheet(); for (const h of ${JSON.stringify(hide)}) s.insertRule(h + " { display: none !important }"); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; return true; })()`;
let hider = null;
if (hide.length) {
  hider = (await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: HIDE })).identifier;
  if (!spec.url) await cdp.evaluate(HIDE);
}
await cdp.send("Page.bringToFront").catch(() => {});
// Keep the page focused whatever the window is doing: without this a click
// lands but the field never takes focus, and typed text goes nowhere.
await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
if (spec.url) await cdp.send("Page.navigate", { url: toUrl(spec.url) });
if (spec.ready) await waitFor(spec.ready, "start", 30000);
await sleep(600);
if (phone) {
  const laid = await cdp.evaluate("innerWidth");
  if (laid > viewport.width + 1) throw new Error(`This page does not fit a phone: it lays itself out ${laid} px wide, not ${viewport.width}. Record it without "device": "phone".`);
}

// Slides are built in a box of the clip's shape and photographed at its size.
const box = slideBox(shape, viewport, dpr, spec.device);
// The faint product screen behind a slide's text: a small still of the start page.
const backdrop =
  spec.cover.backdrop === false
    ? null
    : "data:image/jpeg;base64," + (await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 60, clip: { x: 0, y: 0, width: viewport.width, height: viewport.height, scale: 0.25 } })).data;
// A logo given as a file beside the shot list travels into the page as data.
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml", webp: "image/webp", gif: "image/gif" };
let logo = spec.cover.logo;
if (typeof logo === "string" && !/^(https?:|data:)/i.test(logo)) {
  const file = resolve(specDir, logo);
  const type = MIME[file.split(".").pop().toLowerCase()];
  if (!existsSync(file) || !type) throw new Error(`cover.logo "${logo}" is not an image file beside the shot list (png, jpg, svg, webp or gif).`);
  logo = `data:${type};base64,${readFileSync(file).toString("base64")}`;
}
async function slide(name, text) {
  const made = await cdp.evaluate(`(${COVER})(${JSON.stringify({ title: text.title, subtitle: text.subtitle || "", box, unit: box.unit, backdrop, logo, variant: name })}, ${COVER_TITLE_WEIGHT})`);
  await cdp.evaluate("document.fonts ? document.fonts.ready.then(() => true) : true");
  await sleep(300);
  const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 93, clip: { x: 0, y: 0, width: box.w, height: box.h, scale: box.scale } });
  writeFileSync(join(framesDir, `${name}.jpg`), Buffer.from(shot.data, "base64"));
  await cdp.evaluate('document.getElementById("__demo_cover")?.remove()');
  return made;
}
const coverStyle = await slide("cover", spec.cover);
// The logo sting: the logo alone on the product's page colour, photographed
// large, for the edit to bring in before the cover. Only with a logo to show.
let sting = false;
if (spec.cover.sting) {
  if (!coverStyle.logoSrc) console.log("sting: no logo was given or found on the page, so the clip opens on the cover as usual");
  else {
    sting = await cdp.evaluate(`(async (src, bg) => {
      const root = document.createElement("div");
      root.id = "__demo_cover";
      Object.assign(root.style, { position: "fixed", left: "0", top: "0", width: "480px", height: "320px", zIndex: "2147483647", background: bg, display: "flex", alignItems: "center", justifyContent: "center", margin: "0", padding: "0" });
      const img = new Image();
      img.src = src;
      try { await img.decode(); } catch (e) { return false; }
      Object.assign(img.style, { maxWidth: "400px", maxHeight: "240px", minHeight: "160px", width: "auto", height: "auto", objectFit: "contain" });
      root.append(img);
      document.documentElement.append(root);
      return true;
    })(${JSON.stringify(coverStyle.logoSrc)}, ${JSON.stringify(coverStyle.background)})`);
    if (sting) {
      await sleep(200);
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95, clip: { x: 0, y: 0, width: 480, height: 320, scale: 1 } });
      writeFileSync(join(framesDir, "logo.jpg"), Buffer.from(shot.data, "base64"));
    }
    await cdp.evaluate('document.getElementById("__demo_cover")?.remove()');
  }
}
delete coverStyle.logoSrc;
const cover = { title: spec.cover.title, subtitle: spec.cover.subtitle, image: "cover.jpg", style: coverStyle, audio: speech.cover?.file || null, audioMs: speech.cover?.ms || 0 };
const closing = spec.closing ? { title: spec.closing.title, subtitle: spec.closing.subtitle || "", image: "closing.jpg", style: await slide("closing", spec.closing), audio: speech.closing?.file || null, audioMs: speech.closing?.ms || 0 } : null;
await sleep(250);

let t0 = 0;
let startedAt = 0;
const now = () => Date.now() - t0;
const frames = [];
const cursor = [];
const clicks = [];
const camera = [];
const scenes = [];
const effects = [];
const snaps = {};
const touches = []; // when a finger is on the glass, on a phone clip
const cuts = []; // waits left out of the footage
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
    // On a phone the finger's path is only drawn: a mouse event would wake hover states no phone shows.
    if (!phone) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cur.x, y: cur.y });
    cursor.push({ t: now(), x: cur.x, y: cur.y });
    if (p >= 1) return;
    await sleep(16);
  }
}

const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
const tapped = () => phone && touches.push([now() - 420, now() + 420]);
// A swipe: the finger lands on the content, drags it, and holds before it lifts, so
// the page stops where the finger does. It starts in the middle of the screen (or of
// its target), never where the last tap was: a drag that begins on a button outside
// the scroller scrolls nothing. For the same reason the whole drag stays inside its
// target: a short panel takes several short swipes. dx and dy are how far it scrolls.
const SLOP = 15; // the first points of a drag are spent telling it from a tap
const SWIPE_MS = 700;
// A finger's move is lost when a still is being taken, or is taken before the page has
// acted on it (a 420 point swipe once scrolled 140, or nothing): the still in flight
// finishes first, and the page gets a moment before the next one.
async function between(act) {
  pressing = true;
  await shooting;
  await act();
  await sleep(20);
  pressing = false;
}
async function swipe(dx, dy, on, where) {
  // The part of the target (or of the screen) a finger can move in, clear of its edges.
  const lane = (from, size, whole) => {
    const lo = Math.max(0, from), hi = Math.min(whole, from + size), edge = Math.min(24, (hi - lo) * 0.1);
    return { lo: lo + edge, hi: hi - edge };
  };
  const across = lane(on ? on.x : 0, on ? on.w : viewport.width, viewport.width);
  const down = lane(on ? on.y : 0, on ? on.h : viewport.height, viewport.height);
  const reach = (l, whole) => Math.min(l.hi - l.lo - SLOP, whole * 0.62);
  if ((dx && reach(across, viewport.width) < 20) || (dy && reach(down, viewport.height) < 20)) throw new Error(`${where}: the target is too small to swipe in. Name the whole part that scrolls.`);
  const span = (d, l, whole) => Math.sign(d) * Math.min(Math.abs(d), reach(l, whole));
  let left = { x: dx, y: dy };
  while (Math.abs(left.x) > 1 || Math.abs(left.y) > 1) {
    const go = { x: span(left.x, across, viewport.width), y: span(left.y, down, viewport.height) };
    const far = { x: go.x + Math.sign(go.x) * SLOP, y: go.y + Math.sign(go.y) * SLOP };
    // Centred in its lane, so the drag begins and ends inside it.
    const from = { x: (across.lo + across.hi) / 2 + far.x / 2, y: (down.lo + down.hi) / 2 + far.y / 2 };
    await moveTo(from.x, from.y, 260);
    const began = now();
    await between(() => touch("touchStart", cur.x, cur.y));
    for (const start = Date.now(); ; ) {
      const p = Math.min(1, (Date.now() - start) / SWIPE_MS);
      cur = { x: from.x - far.x * ease(p), y: from.y - far.y * ease(p) };
      await between(() => touch("touchMove", cur.x, cur.y));
      cursor.push({ t: now(), x: cur.x, y: cur.y });
      if (p >= 1) break;
      await sleep(12); // the camera takes its next still here
    }
    await sleep(120);
    await between(() => touch("touchEnd"));
    touches.push([began - 180, now() + 220]);
    await sleep(260);
    left = { x: left.x - go.x, y: left.y - go.y };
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
  if (phone) await touch("touchStart", cur.x, cur.y);
  else await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
  tapped();
  clicks.push({ t: now(), x: cur.x, y: cur.y, where, kind: "click", box: box.press });
  await sleep(60);
  if (phone) await touch("touchEnd");
  else await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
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
  clicks.push({ t: now(), x: cur.x, y: cur.y, where: `key ${combo}`, kind: "key", key: combo });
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
      if (!step.cut) {
        await waitFor(step.for, where, step.timeout);
        break;
      }
      // The wait is left out of the footage: the clock stops with the camera.
      pressing = true;
      await shooting;
      {
        const from = Date.now(), t = now();
        await waitFor(step.for, where, step.timeout);
        await sleep(900); // what arrived settles before the camera is back on it
        t0 += Date.now() - from;
        cuts.push({ t, ms: Date.now() - from, where });
      }
      pressing = false;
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
    case "select": {
      // A native dropdown's list is drawn by the system, outside the page, so
      // it cannot be filmed. The cursor presses the control and the choice is
      // set on it; the viewer sees the press and the new value.
      const box = await onScreen(step.target, where);
      await moveTo(box.cx, box.cy);
      await sleep(140);
      tapped();
      clicks.push({ t: now(), x: cur.x, y: cur.y, where, kind: "click", box: box.press });
      await sleep(260);
      const picked = await cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(String(step.target).replace(/^css=/, ""))});
        if (!el || el.tagName !== "SELECT") return "not a dropdown";
        const want = ${JSON.stringify(String(step.value ?? ""))}.trim().toLowerCase();
        const opt = [...el.options].find((o) => o.value.trim().toLowerCase() === want || o.text.trim().toLowerCase() === want);
        if (!opt) return "no option: " + [...el.options].map((o) => o.text.trim()).join(", ");
        el.value = opt.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return "ok";
      })()`);
      if (picked === "not a dropdown") throw new Error(`${where}: "${step.target}" is not a native dropdown (a css= target on a <select>). For a custom menu, click it open and click the option.`);
      if (picked !== "ok") throw new Error(`${where}: "${step.value}" is not among its options (${picked.slice(11)}).`);
      await sleep(380);
      break;
    }
    case "type": {
      if (step.target) await click(step.target, where);
      // Passwords, one-time codes and card numbers are never typed by the
      // recorder: the person enters them, and the shot list skips that step.
      const secret = await cdp.evaluate(`(() => { const a = document.activeElement; if (!a) return false; const t = (a.getAttribute("type") || "").toLowerCase(), ac = (a.getAttribute("autocomplete") || "").toLowerCase(); return t === "password" || /password|one-time-code|cc-number|cc-csc/.test(ac); })()`);
      if (secret) throw new Error(`${where}: this field takes a password, code or card number. The recorder never types those: the person enters them in the recording browser, and the shot list leaves that step out.`);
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
    }
    case "key":
      await press(step.key);
      break;
    // Motion graphics: the recorder only notes when each begins, where it
    // points and what it says. The edit draws them (lib/stage.mjs).
    case "snapshot":
      snaps[step.as] = now();
      break;
    case "callout":
    case "spotlight":
    case "claim":
    case "stat":
    case "celebrate":
    case "cutaway":
    case "compare": {
      const ms = step.ms ?? EFFECTS[step.do];
      const found = step.target && !step.rect ? await onScreen(step.target, where) : null;
      const rect = step.rect || (found ? { x: found.x, y: found.y, w: found.w, h: found.h } : null);
      const radius = found ? found.press.radius : 0;
      const e = { kind: step.do, t: now(), ms, rect, radius, where };
      if (step.do === "callout" || step.do === "claim") e.text = String(step.text).trim();
      if (step.do === "spotlight") e.pad = step.pad ?? 10;
      if (step.do === "stat") Object.assign(e, { value: step.value, from: step.from ?? 0, prefix: step.prefix || "", suffix: step.suffix || "", label: (step.label || "").trim() });
      if (step.do === "compare") Object.assign(e, { beforeT: snaps[step.with], before: step.before || "Before", after: step.after || "After" });
      if (step.do === "cutaway") Object.assign(e, cutaway(step.file, where, effects.length));
      effects.push(e);
      // The screen holds while the effect plays, unless the step says to carry on under it.
      // A timer can wake a millisecond early, which would start the next effect inside this
      // one: wait on the clock the timeline is measured by.
      if (step.wait !== false) while (now() < e.t + ms) await sleep(e.t + ms - now());
      break;
    }
    case "scroll": {
      if (phone) {
        await swipe(step.dx ?? 0, step.dy ?? (step.dx ? 0 : 400), step.target ? await onScreen(step.target, where) : null, where);
        await sleep(350);
        break;
      }
      if (step.target) {
        const box = await onScreen(step.target, where);
        await moveTo(box.cx, box.cy);
      }
      for (let i = 0; i < 12; i++) {
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cur.x, y: cur.y, deltaX: (step.dx ?? 0) / 12, deltaY: (step.dy ?? (step.dx ? 0 : 400)) / 12 });
        await sleep(30);
      }
      await sleep(350);
      break;
    }
    default:
      throw new Error(`${where}: unknown step "${step.do}".`);
  }
}

// A cutaway's picture: it must sit in the shot list's folder, is copied beside the frames
// for the edit, and carries the credit find.mjs recorded for it (none for the person's own).
function cutaway(file, where, n) {
  const full = resolve(specDir, String(file));
  const rel = relative(specDir, full);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new Error(`${where}: "${file}" is outside the shot list's folder. Put the picture beside the shot list.`);
  if (!existsSync(full)) throw new Error(`${where}: there is no picture at ${full}.`);
  const name = `cutaway-${n + 1}${extname(full).toLowerCase()}`;
  copyFileSync(full, join(work, "frames", name));
  let credit = null;
  try { credit = JSON.parse(readFileSync(join(dirname(full), "credits.json"), "utf8"))[basename(full)]; } catch { /* the person's own picture */ }
  if (!credit) return { file: name, credit: null };
  const licence = String(credit.licenceName || "").replace(/ \(.*/, "");
  return { file: name, credit: `Picture: ${credit.author}, ${licence}`, creditLine: `"${credit.title}" by ${credit.author}, ${licence}${credit.licenceUrl ? ` (${credit.licenceUrl})` : ""}. ${credit.page}`, shareAlike: !!credit.shareAlike };
}

let failure = null;
let filmed = null;
try {
  t0 = startedAt = Date.now();
  cursor.push({ t: 0, ...cur });
  if (!phone) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cur.x, y: cur.y });
  filming = true;
  filmed = film();

  const sections = sectionsOf(spec.scenes);
  for (const [n, scene] of spec.scenes.entries()) {
    const start = now();
    // In the "launch" look a section opens on a title card: the product waits
    // behind it, so nothing happens unseen.
    const titleMs = spec.look === "launch" && (n === 0 || sections[n] !== sections[n - 1]) ? TITLE_CARD_MS : 0;
    if (titleMs) await sleep(titleMs);
    if (n === 0) await sleep(700); // an establishing beat on the whole screen
    for (const [i, step] of (scene.steps || []).entries()) await run(step, `scene "${scene.id}" step ${i + 1} (${step.do})`);
    const audioMs = speech[scene.id].ms;
    const hold = start + titleMs + NARRATION_LEAD_MS + audioMs + NARRATION_TAIL_MS - now();
    if (hold > 0) await sleep(hold);
    scenes.push({ id: scene.id, section: sections[n], say: scene.say, start, end: now(), titleMs, narrationStart: start + titleMs + NARRATION_LEAD_MS, audioMs, audio: speech[scene.id].file, words: speech[scene.id].words || [] });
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
  if (hider) await cdp.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: hider }).catch(() => {});
  if (phone) {
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false }).catch(() => {});
    await cdp.send("Emulation.setUserAgentOverride", { userAgent: "" }).catch(() => {});
  }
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
  JSON.stringify({ name: spec.name, lang: spec.lang || null, shape, look: spec.look || "plain", backdrop: spec.backdrop || null, effects, sting, frame: spec.frame || null, address: spec.address ?? (/^https?:/i.test(spec.url || "") ? new URL(spec.url).host.replace(/^www\./, "") : ""), progress: spec.progress || null, transition: spec.transition || "dissolve", motionBlur: spec.motionBlur !== false, captions: spec.captions, cover, closing, coverage: spec.coverage, device: spec.device || null, keycaps: spec.keycaps ?? !phone, touches, cuts, startedAt, viewport, dpr, total, voice: narration.voice, voiceName: narration.voiceName, scenes, camera, clicks, cursor, frames })
);
for (const s of scenes) console.log(`scene ${s.id}: ${(s.start / 1000).toFixed(1)}s to ${(s.end / 1000).toFixed(1)}s, speech ${(s.audioMs / 1000).toFixed(1)}s`);
for (const k of camera) {
  const r = k.rect ? `${Math.round(k.rect.x)},${Math.round(k.rect.y)} ${Math.round(k.rect.w)}x${Math.round(k.rect.h)}` : "whole screen";
  console.log(`camera ${(k.t / 1000).toFixed(1)}s: ${k.target} [${r}] zoom ${k.zoom}x`);
}
console.log(`shape: ${shape}; cover ${coverStyle.logo ? "with the product's logo" : "without a logo"}${coverStyle.backdrop ? ", over a faint still of the product" : ""}${closing ? "; closing slide" : ""}`);
console.log(`cover: page ${coverStyle.background}, text ${coverStyle.text}, accent ${coverStyle.accent}, title ${coverStyle.titleFont} ${coverStyle.titleWeight}, body ${coverStyle.bodyFont}`);
for (const e of effects) console.log(`effect ${(e.t / 1000).toFixed(1)}s: ${e.kind}${e.text ? ` "${e.text}"` : ""} for ${(e.ms / 1000).toFixed(1)}s`);
for (const c of cuts) console.log(`cut ${(c.t / 1000).toFixed(1)}s: ${(c.ms / 1000).toFixed(1)}s of waiting left out (${c.where}). Say so when you hand the clip over`);
console.log(`capture OK: ${(total / 1000).toFixed(1)}s, ${frames.length} frames, ${clicks.length} clicks`);
