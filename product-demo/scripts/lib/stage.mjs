// The stage: a canvas in a headless browser where every frame of the clip is
// drawn (footage crop, cursor, press highlight, heading, caption, cover). Shared
// by compose.mjs (the edit) and styles.mjs (the caption style sheet), so a style
// looks the same in the sheet a person picks from as in the clip they get.
import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { join, normalize, sep, extname } from "node:path";
import { once } from "node:events";
import { launch, connect, shutdown } from "./cdp.mjs";

function stagePage({ W, H, vw, vh, frame, bg, look = "plain", accent = "rgb(41, 121, 255)", palette = {}, chrome = null }) {
  return `<!doctype html><meta charset="utf-8"><canvas id="c" width="${W}" height="${H}"></canvas><script>
const canvas = document.getElementById("c");
const ctx = canvas.getContext("2d");
const W = ${W}, H = ${H}, VW = ${vw}, VH = ${vh};
// S: where the recorded screen sits on the canvas (all of it when the clip is
// wide; a rounded card otherwise). U: what text is sized against.
const WIDE = ${frame.wide}, U = ${frame.U}, S = ${JSON.stringify(frame.S)}, BG = ${JSON.stringify(bg)};
let img = null, file = null;
// The look: "plain" (the screen as recorded) or "launch" (see references/looks/launch.md).
const LOOK = ${JSON.stringify(look)}, AC = ${JSON.stringify((String(accent).match(/\d+/g) || [41, 121, 255]).slice(0, 3).map(Number))};
const PRESS = LOOK === "launch" ? AC.join(", ") : "41, 121, 255";
// The accent, lightened towards white (k from 0 to 1) or darkened (k below 0).
const tone = (k) => "rgb(" + AC.map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)).join(", ") + ")";
// The product's own palette, read from its page by the recorder: paper, ink,
// typefaces. The "launch" look is painted from these, never from fixed colours.
const nums = (c, d) => (String(c || "").match(/[\\d.]+/g) || d).slice(0, 3).map(Number);
const PAPER = nums(${JSON.stringify(palette.background || "")}, [255, 255, 255]), INK = nums(${JSON.stringify(palette.text || "")}, [27, 36, 48]);
const TITLE_FONT = ${JSON.stringify(palette.titleStack || "")} || SANS_STACK(), BODY_FONT = ${JSON.stringify(palette.bodyStack || "")} || SANS_STACK();
const TITLE_WEIGHT = Math.min(600, Math.max(400, ${Number(palette.titleWeight) || 500}));
function SANS_STACK() { return '-apple-system, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif'; }
const rgb = (c) => "rgb(" + c.map(Math.round).join(", ") + ")";
const blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// "paper": the backdrop is the product's own page and ink (a product whose
// colour is mostly neutral, with the accent kept for links and buttons).
// "accent": the backdrop is the accent itself (a product that wears its brand
// colour broadly). Set by compose.mjs from the footage, or by the shot list.
let MODE = "paper";
function setBackdrop(mode) { MODE = mode; return palette(); }
// The accent, darkened until white words read on it.
function accentDeep() { let c = AC.slice(); for (let i = 0; i < 40 && contrast([255, 255, 255], c) < 5; i++) c = c.map((v) => v * 0.94); return c; }
// Each kind of backdrop as its gradient stops (top to bottom) and the ink for words on it.
function backdrop(kind) {
  if (MODE === "accent") {
    const d = accentDeep();
    if (kind === "deep") return { stops: [blend(d, [0, 0, 0], 0.32), blend(d, [0, 0, 0], 0.12), d], text: [255, 255, 255], band: 0.09 };
    if (kind === "solid") return { stops: [blend(d, [0, 0, 0], 0.55), blend(d, [0, 0, 0], 0.4), blend(d, [0, 0, 0], 0.3)], text: [255, 255, 255], band: 0.05 };
    return { stops: [blend(AC, [255, 255, 255], 0.6), blend(AC, [255, 255, 255], 0.8), blend(AC, [255, 255, 255], 0.93)], text: INK, band: 0.18 };
  }
  const light = lum(PAPER) > 0.4;
  if (kind === "deep") return { stops: [blend(PAPER, INK, 0.015), blend(PAPER, INK, 0.05), blend(PAPER, INK, 0.1)], text: INK, band: light ? 0.55 : 0.04 };
  if (kind === "solid") return { stops: [blend(INK, PAPER, light ? 0 : 0.02), blend(INK, PAPER, 0.07), blend(INK, PAPER, 0.13)], text: PAPER, band: 0.04 };
  return { stops: [blend(PAPER, INK, 0.07), blend(PAPER, INK, 0.11), blend(PAPER, INK, 0.17)], text: INK, band: light ? 0.5 : 0.04 };
}
// What the gate reads: the mode, and the weakest contrast of words on each card
// (against every stop, with a band of light crossing it).
function palette() {
  const worst = (kind) => { const b = backdrop(kind); return +Math.min(...b.stops.flatMap((c) => [contrast(b.text, c), contrast(b.text, blend(c, [255, 255, 255], b.band))])).toFixed(2); };
  return { mode: MODE, paper: rgb(PAPER), ink: rgb(INK), accent: rgb(AC), titleFont: TITLE_FONT.split(",")[0].replace(/["']/g, "").trim(), cover: worst("deep"), closing: worst("solid") };
}
// How much of a frame of footage wears the accent (0 to 1).
async function accentShare(name) {
  const bmp = await createImageBitmap(await (await fetch("/frames/" + name)).blob());
  const c = new OffscreenCanvas(200, 130), g = c.getContext("2d");
  g.drawImage(bmp, 0, 0, 200, 130); bmp.close();
  const d = g.getImageData(0, 0, 200, 130).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.hypot(d[i] - AC[0], d[i + 1] - AC[1], d[i + 2] - AC[2]) < 70) n++;
  return n / (d.length / 4);
}
const easeOut = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
const SANS = '-apple-system, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const BASE = U * 0.0205; // the plain subtitle's text size
// The phone around the screen, when the clip is filmed on one: PK is canvas pixels to one of its points.
const PH = S.phone || null, PK = PH ? PH.k : 0;
// The window bar around the screen, when the shot list asks for one: its height
// and the address it shows. The card then runs from CY for CH.
const BAR = S.bar || 0, ADDRESS = ${JSON.stringify(chrome?.address || "")}, CY = S.y - BAR, CH = S.h + BAR;
const ACC = "rgb(" + AC.join(", ") + ")";
const ON_ACC = contrast([255, 255, 255], AC) >= 3 ? "#ffffff" : "#14181f";
const clamp01 = (p) => Math.min(1, Math.max(0, p));
// An effect's presence over its length: in quickly, held, out at the end.
const presence = (p) => Math.min(easeOut(p / 0.12), p > 0.86 ? clamp01((1 - p) / 0.14) : 1);
// Overshoots a little before it settles: a pop.
const pop = (p) => { const q = clamp01(p) - 1; return 1 + 2.70158 * q * q * q + 1.70158 * q * q; };
const bitmaps = {};
async function bitmap(name) {
  if (bitmaps[name]) return bitmaps[name];
  if (/\.svg$/i.test(name)) { // a drawing is decoded as an image element (it cannot run scripts there)
    const img = new Image();
    img.src = "/frames/" + name;
    await img.decode();
    if (!img.width || !img.height) throw new Error(name + " has no size: give the svg a width and height");
    return (bitmaps[name] = img);
  }
  bitmaps[name] = await createImageBitmap(await (await fetch("/frames/" + name)).blob());
  return bitmaps[name];
}

// Lays a caption out in its style: every row's words, measured.
function layout(st, rows) {
  const size = st.px || Math.round(BASE * st.size);
  ctx.letterSpacing = st.tracking ? (size * st.tracking).toFixed(1) + "px" : "0px";
  const out = rows.map((words, r) => {
    const weight = st.weights ? st.weights[Math.min(r, st.weights.length - 1)] : st.weight;
    const font = (st.italic ? "italic " : "") + weight + " " + size + "px " + (st.serif ? SERIF : SANS);
    ctx.font = font;
    const space = ctx.measureText(" ").width;
    const ws = words.map((w) => ({ t: w.t, s: w.s, w: ctx.measureText(w.t).width }));
    return { font, space, ws, width: ws.reduce((n, w) => n + w.w, 0) + space * (ws.length - 1) };
  });
  ctx.letterSpacing = "0px";
  return { size, rows: out, width: Math.max(...out.map((r) => r.width)) };
}
// A caption's widest row as a share of the frame: what the gate judges "fits" by.
function measureCaption(st, rows) { return layout(st, rows).width / W; }

function drawCaption(cap) {
  const st = cap.style, L = layout(st, cap.rows), size = L.size;
  const lineH = size * 1.28, blockH = L.rows.length * lineH;
  const padX = size * 0.8, padY = size * 0.42;
  // Bottom captions sit on one baseline band; "upper" and "top" sit clear of the heading.
  // Off the wide shape every caption sits in the band under the screen card.
  const mid = PH ? PH.y + PH.h + 42 + padY + blockH / 2 : !WIDE ? S.y + S.h + U * 0.028 + padY + blockH / 2 : st.pos === "top" ? H * 0.155 : st.pos === "upper" ? H * 0.27 : H * (st.foot || 0.955) - padY - blockH / 2;
  const top = mid - blockH / 2;
  ctx.save();
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  if (st.bg === "pill" || st.bg === "bar") {
    ctx.fillStyle = st.bg === "bar" ? "rgba(8, 10, 14, " + (st.bgAlpha ?? 0.9) + ")" : "rgba(17, 20, 24, " + (st.bgAlpha ?? 0.82) + ")";
    ctx.beginPath(); ctx.roundRect((W - L.width) / 2 - padX, top - padY, L.width + padX * 2, blockH + padY * 2, st.bg === "bar" ? size * 0.2 : size * 0.45); ctx.fill();
  } else if (st.bg === "paper") {
    ctx.shadowColor = "rgba(15, 23, 42, 0.28)"; ctx.shadowBlur = size * 0.5; ctx.shadowOffsetY = size * 0.14;
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect((W - L.width) / 2 - padX * 1.2, top - padY, L.width + padX * 2.4, blockH + padY * 2);
    ctx.shadowColor = "transparent";
  }
  L.rows.forEach((row, r) => {
    ctx.font = row.font;
    ctx.letterSpacing = st.tracking ? (size * st.tracking).toFixed(1) + "px" : "0px";
    let x = (W - row.width) / 2;
    const y = top + lineH * (r + 0.5);
    for (const w of row.ws) {
      const active = w.s === 1, spoken = w.s >= 1;
      let fill = st.color;
      if (st.mode === "highlight" && active) fill = st.accent;
      if (st.mode === "fill" && spoken) fill = st.accent;
      if (st.mode === "prompter" && !spoken) fill = st.dim;
      ctx.save();
      let grow = 1;
      if (st.grow && active) grow = st.grow;
      if (st.pop) grow = 1 + 0.28 * (1 - cap.p) * (1 - cap.p);
      if (grow !== 1) { ctx.translate(x + w.w / 2, y); ctx.scale(grow, grow); ctx.translate(-(x + w.w / 2), -y); }
      if (st.mode === "box" && active) {
        const bx = size * 0.24, by = size * 0.14;
        ctx.fillStyle = st.accent;
        ctx.beginPath(); ctx.roundRect(x - bx, y - size * 0.62 - by, w.w + bx * 2, size * 1.24 + by * 2, size * 0.24); ctx.fill();
      } else if (st.stroke) {
        ctx.lineWidth = size * st.stroke; ctx.strokeStyle = "rgba(10, 12, 16, 0.92)";
        if (st.shadow) { ctx.shadowColor = "rgba(0, 0, 0, 0.55)"; ctx.shadowBlur = size * 0.5; }
        ctx.strokeText(w.t, x, y);
        ctx.shadowColor = "transparent";
      }
      if (st.glow) { ctx.shadowColor = st.glow; ctx.shadowBlur = size * (active ? 1.1 : 0.55); }
      ctx.fillStyle = fill;
      ctx.fillText(w.t, x, y);
      if (st.glow && active) ctx.fillText(w.t, x, y); // a second pass: the spoken word burns brighter
      ctx.restore();
      x += w.w + row.space;
    }
  });
  ctx.restore();
}

// A small tag naming a style: only on the style sheet and the style preview clip.
function drawTag(text) {
  const size = Math.round(W * 0.019);
  ctx.save(); ctx.font = "700 " + size + "px " + SANS; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + size * 1.4;
  ctx.fillStyle = "#111827"; ctx.beginPath(); ctx.roundRect(W * 0.02, H * 0.035, w, size * 2, size * 0.4); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(text, W * 0.02 + size * 0.7, H * 0.035 + size + 1);
  ctx.restore();
}

// The style sheet: a grid of finished frames, one per style, for choosing by eye.
let sheet = null;
function sheetBegin(cols, rows, tw, th, gap) {
  sheet = document.createElement("canvas");
  sheet.width = cols * tw + (cols + 1) * gap; sheet.height = rows * th + (rows + 1) * gap;
  const s = sheet.getContext("2d"); s.fillStyle = "#e5e7eb"; s.fillRect(0, 0, sheet.width, sheet.height);
  sheet.grid = { cols, tw, th, gap };
}
function sheetTile(i) {
  const g = sheet.grid, s = sheet.getContext("2d");
  s.imageSmoothingQuality = "high";
  s.drawImage(canvas, g.gap + (i % g.cols) * (g.tw + g.gap), g.gap + Math.floor(i / g.cols) * (g.th + g.gap), g.tw, g.th);
}
function sheetDone() { return sheet.toDataURL("image/jpeg", 0.9); }

// The press: the control itself answers the click, like a haptic tap. It dips
// (a quick inward squeeze with a tint), then a ring springs outward and fades.
function drawPress(b, p, zoom, scale) {
  const dip = p < 0.3 ? Math.sin((p / 0.3) * Math.PI) : 0;
  const inset = 3 * dip * scale * zoom;
  const x = b.x + inset, y = b.y + inset, w = b.w - inset * 2, h = b.h - inset * 2;
  const r = Math.min(Math.max(b.radius, 6 * scale * zoom), Math.min(w, h) / 2);
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(" + PRESS + ", " + (0.2 * (1 - p)).toFixed(3) + ")"; ctx.fill();
  ctx.lineWidth = 2.5 * scale * Math.sqrt(zoom);
  ctx.strokeStyle = "rgba(" + PRESS + ", " + (0.95 * (1 - p * p)).toFixed(3) + ")"; ctx.stroke();
  if (p > 0.18) {
    const q = (p - 0.18) / 0.82, grow = 12 * (1 - Math.pow(1 - q, 3)) * scale * zoom;
    ctx.beginPath(); ctx.roundRect(b.x - grow, b.y - grow, b.w + grow * 2, b.h + grow * 2, r + grow);
    ctx.lineWidth = 2 * scale * Math.sqrt(zoom);
    ctx.strokeStyle = "rgba(" + PRESS + ", " + (0.6 * (1 - q)).toFixed(3) + ")"; ctx.stroke();
  }
}

// The section heading: a pill at the top that slides in when its part begins
// and stays, so a viewer joining midway knows what they are watching.
function drawHeading(text, p) {
  const size = Math.round(U * 0.0175), padX = size * 0.95, boxH = size * 2.1;
  ctx.font = '600 ' + size + 'px -apple-system, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const e = 1 - Math.pow(1 - p, 3);
  const boxW = ctx.measureText(text).width + padX * 2;
  const x = (W - boxW) / 2, y = (WIDE ? H * 0.032 : PH ? PH.y - boxH - 38 : CY - boxH - size * 0.9) - (1 - e) * size * 1.2;
  // The opposite of the caption on purpose: a light, lifted label with dark
  // semibold text, where the caption is a dark flat bar with white regular
  // text. The two must never be mistaken for each other.
  ctx.save(); ctx.globalAlpha = e;
  ctx.shadowColor = "rgba(15, 23, 42, 0.22)"; ctx.shadowBlur = size * 0.9; ctx.shadowOffsetY = size * 0.22;
  ctx.fillStyle = "rgba(255, 255, 255, 0.97)";
  ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, boxH / 2); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1, W / 1400); ctx.strokeStyle = "rgba(15, 23, 42, 0.14)"; ctx.stroke();
  ctx.fillStyle = "#111827";
  ctx.fillText(text, W / 2, y + boxH / 2 + 1);
  ctx.restore();
}
function measureHeading(text) {
  ctx.font = '600 ' + Math.round(U * 0.0175) + 'px -apple-system, "SF Pro Text", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  return ctx.measureText(text).width / W;
}

// The cover slide is a still photographed inside the product's own page (see
// record.mjs), so it already wears the product's colours and typefaces.
const slides = {};
async function drawSlide(name, alpha) {
  if (!slides[name]) slides[name] = await createImageBitmap(await (await fetch("/frames/" + name)).blob());
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(slides[name], 0, 0, W, H); ctx.restore();
}

// A pressed key, shown as a keycap low on the screen: it drops in, holds, fades.
function drawKey(label, p) {
  const size = Math.round(U * 0.03), padX = size * 0.75, h = size * 1.9;
  ctx.save();
  ctx.font = "600 " + size + "px " + SANS; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const w = Math.max(h, ctx.measureText(label).width + padX * 2);
  const inn = Math.min(1, p / 0.12), out = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;
  const dip = p < 0.25 ? Math.sin((p / 0.25) * Math.PI) * size * 0.12 : 0;
  const x = S.x + S.w / 2 - w / 2, y = S.y + S.h * 0.72 - h / 2 + dip;
  ctx.globalAlpha = inn * out;
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)"; ctx.shadowBlur = size * 0.7; ctx.shadowOffsetY = size * 0.2 - dip;
  ctx.fillStyle = "#1f2733"; ctx.beginPath(); ctx.roundRect(x, y, w, h, size * 0.38); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.5, size * 0.07); ctx.strokeStyle = "rgba(255, 255, 255, 0.28)"; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

function drawCursor(x, y, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.beginPath();
  [[0, 0], [0, 17.5], [4.4, 13.6], [7.4, 20.2], [10.2, 19], [7.2, 12.6], [13, 12.6]].forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = "#111"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.lineWidth = 1.4; ctx.strokeStyle = "#fff"; ctx.lineJoin = "round"; ctx.stroke();
  ctx.restore();
}

// A fingertip, on a phone clip: there is no pointer there, so it shows only while it touches.
function drawFinger(x, y, k, a) {
  ctx.save(); ctx.globalAlpha = a;
  ctx.shadowColor = "rgba(0, 0, 0, 0.3)"; ctx.shadowBlur = 6 * k;
  ctx.beginPath(); ctx.arc(x, y, 11 * k, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(70, 80, 95, 0.42)"; ctx.fill();
  ctx.shadowColor = "transparent"; ctx.lineWidth = 1.6 * k; ctx.strokeStyle = "rgba(255, 255, 255, 0.95)"; ctx.stroke();
  ctx.restore();
}
// The phone's body and the strips above and below the page. The strips take the page's
// own colours at its edges, so the screen reads as one surface.
const edge = new OffscreenCanvas(64, 1).getContext("2d", { willReadFrequently: true });
const box = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(PH.x + x * PK, PH.y + y * PK, w * PK, h * PK, [].concat(r).map((v) => v * PK)); };
let ink = { top: "#000", foot: "#000" }; // black or white, whichever reads on each strip
function drawPhone(img) {
  for (const [x, y, w, h] of [[-2.6, 176, 5, 34], [-2.6, 238, 5, 62], [-2.6, 316, 5, 62], [465.6, 262, 5, 102]]) { box(x, y, w, h, 2); ctx.fillStyle = "#3f4043"; ctx.fill(); }
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.3)"; ctx.shadowBlur = 46 * PK; ctx.shadowOffsetY = 14 * PK;
  box(0, 0, 468, 984, 76); ctx.fillStyle = "#4a4b4e"; ctx.fill();
  ctx.restore();
  const g = ctx.createLinearGradient(PH.x, 0, PH.x + PH.w, 0);
  g.addColorStop(0, "#77787c"); g.addColorStop(0.5, "#4b4c50"); g.addColorStop(1, "#5b5c60");
  box(0, 0, 468, 984, 76); ctx.fillStyle = g; ctx.fill();
  box(4, 4, 460, 976, 72); ctx.fillStyle = "#1c1d1f"; ctx.fill();
  box(5.2, 5.2, 457.6, 973.6, 71); ctx.fillStyle = "#000"; ctx.fill();
  // The top strip: the page's colour at its top left corner.
  edge.drawImage(img, 2, 1, 1, 1, 0, 0, 1, 1);
  const top = [...edge.getImageData(0, 0, 1, 1).data].slice(0, 3);
  // The foot: the middle colour of the page's last row (one pixel would flicker as content crosses it).
  edge.drawImage(img, 0, img.height - 1, img.width, 1, 0, 0, 64, 1);
  const d = edge.getImageData(0, 0, 64, 1).data, row = [];
  for (let i = 0; i < 64; i++) row.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]);
  const foot = row.sort((a, b) => lum(a) - lum(b))[32];
  box(14, 14, 440, 500, [62, 62, 0, 0]); ctx.fillStyle = rgb(top); ctx.fill();
  box(14, 500, 440, 470, [0, 0, 62, 62]); ctx.fillStyle = rgb(foot); ctx.fill();
  ink = { top: lum(top) > 0.25 ? "#000" : "#fff", foot: lum(foot) > 0.25 ? "#000" : "#fff" };
}
// What a phone draws over its own screen: the camera, the time, signal, wifi, battery and the home bar.
// The time is the recording's own, so it agrees with any time the product shows.
function drawPhoneTop(clock) {
  const X = (v) => PH.x + (14 + v) * PK, Y = (v) => PH.y + (14 + v) * PK;
  ctx.save();
  ctx.fillStyle = "#000"; ctx.beginPath(); ctx.roundRect(X(157), Y(14), 126 * PK, 37 * PK, 18.5 * PK); ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = ink.top;
  ctx.font = "600 " + 17 * PK + "px " + SANS; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(clock || "9:41", X(80), Y(33.5));
  [4.5, 7, 9.5, 12].forEach((h, i) => { ctx.beginPath(); ctx.roundRect(X(325 + i * 5), Y(39.5 - h), 3.2 * PK, h * PK, 1 * PK); ctx.fill(); });
  ctx.lineWidth = 2.4 * PK; ctx.lineCap = "butt";
  for (const r of [10.5, 6.6]) { ctx.beginPath(); ctx.arc(X(359.5), Y(39), r * PK, -Math.PI * 0.75, -Math.PI * 0.25); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(X(359.5), Y(39.6)); ctx.arc(X(359.5), Y(39.6), 3.8 * PK, -Math.PI * 0.75, -Math.PI * 0.25); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.globalAlpha = 0.4; ctx.lineWidth = 1.1 * PK; ctx.beginPath(); ctx.roundRect(X(374), Y(27), 25 * PK, 12.5 * PK, 3.8 * PK); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(X(400.2), Y(31.2), 1.5 * PK, 4.2 * PK, 0.7 * PK); ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.roundRect(X(376), Y(29), 21 * PK, 8.5 * PK, 2.2 * PK); ctx.fill();
  ctx.fillStyle = ink.foot; ctx.beginPath(); ctx.roundRect(X(147), Y(943), 146 * PK, 5 * PK, 2.5 * PK); ctx.fill();
  ctx.restore();
}

// ── Motion graphics ─────────────────────────────────────────────────────────
// Each is drawn inside the screen card, from an effect the recorder noted:
// p runs from 0 to 1 over its length. b: its place on the canvas.
// The callout: a ring that settles onto a control, and a short label beside it.
function drawCallout(b, text, p, radius) {
  const size = Math.round(U * 0.0165), pad = size * 0.45 * (1 + (1 - easeOut(p / 0.14)) * 1.6);
  const x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2, r = Math.max(radius + pad, size * 0.4);
  ctx.save(); ctx.globalAlpha = presence(p); ctx.lineJoin = "round";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, Math.min(w, h) / 2));
  // A white edge under the accent: the ring reads on any page colour, the accent's own included.
  ctx.lineWidth = Math.max(5, U * 0.0044); ctx.strokeStyle = "rgba(255, 255, 255, 0.95)"; ctx.stroke();
  ctx.lineWidth = Math.max(3, U * 0.0026); ctx.strokeStyle = ACC; ctx.stroke();
  ctx.font = "600 " + size + "px " + SANS; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const tw = ctx.measureText(text).width + size * 1.3, th = size * 2, gap = size * 0.5;
  // Clear of the heading above and the captions below (both sit over a wide clip's screen).
  const top = S.y + (WIDE ? H * 0.11 : gap), foot = S.y + S.h - (WIDE ? H * 0.15 : gap);
  const lx = Math.min(Math.max(x, S.x + gap), S.x + S.w - tw - gap);
  const ly = y - th - gap >= top ? y - th - gap : Math.min(y + h + gap, foot - th);
  ctx.shadowColor = "rgba(15, 23, 42, 0.3)"; ctx.shadowBlur = size * 0.8; ctx.shadowOffsetY = size * 0.2;
  ctx.fillStyle = ACC; ctx.beginPath(); ctx.roundRect(lx, ly, tw, th, size * 0.5); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.5, U * 0.0012); ctx.strokeStyle = "rgba(255, 255, 255, 0.9)"; ctx.stroke();
  ctx.fillStyle = ON_ACC; ctx.fillText(text, lx + size * 0.65, ly + th / 2 + 1);
  ctx.restore();
}
// The spotlight: the screen dims, except one area.
function drawSpotlight(b, p, radius, pad) {
  const x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2, r = Math.min(Math.max(radius + pad, U * 0.006), Math.min(w, h) / 2);
  ctx.save(); ctx.globalAlpha = presence(p);
  ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(8, 12, 20, 0.62)"; ctx.fill("evenodd");
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.lineWidth = Math.max(2, U * 0.0016); ctx.strokeStyle = "rgba(255, 255, 255, 0.85)"; ctx.stroke();
  ctx.restore();
}
// The scrim under a claim or a stat: the product falls back so the words lead.
function scrim(a) { ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = "rgba(8, 12, 20, 0.74)"; ctx.fillRect(S.x, S.y, S.w, S.h); ctx.restore(); }
// The claim: a few large words that arrive one at a time.
function drawClaim(text, p, ms) {
  const a = presence(p);
  scrim(a);
  let size = Math.round(U * 0.05);
  ctx.font = "700 " + size + "px " + TITLE_FONT;
  const widest = Math.max(...String(text).split(" ").map((w) => ctx.measureText(w).width));
  if (widest > S.w * 0.8) size = Math.floor(size * (S.w * 0.8) / widest);
  const head = drawWords(text, S.y + S.h / 2, size, 700, TITLE_FONT, "#ffffff", p * ms - 120, a, S.w * 0.8, 110);
  const rule = easeOut((p * ms - 60) / 420);
  ctx.save(); ctx.globalAlpha = a * rule; ctx.fillStyle = ACC;
  ctx.beginPath(); ctx.roundRect(W / 2 - U * 0.022 * rule, head.bottom + U * 0.012, U * 0.044 * rule, Math.max(4, U * 0.0036), 2); ctx.fill();
  ctx.restore();
}
// The cutaway: a still picture over the whole screen, pushing in slowly, with its credit.
function drawCutaway(img, m) {
  const a = presence(m.p), grow = 1 + 0.06 * m.p;
  const k = Math.max(S.w / img.width, S.h / img.height) * grow, w = img.width * k, h = img.height * k;
  ctx.save(); ctx.globalAlpha = a;
  ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();
  ctx.fillStyle = "#0b0e14"; ctx.fillRect(S.x, S.y, S.w, S.h);
  ctx.drawImage(img, S.x + (S.w - w) / 2, S.y + (S.h - h) / 2, w, h);
  if (m.credit) {
    const size = Math.max(11, Math.round(U * 0.011)), pad = size * 0.6;
    ctx.font = "500 " + size + "px " + TITLE_FONT;
    const tw = ctx.measureText(m.credit).width;
    ctx.fillStyle = "rgba(8, 12, 20, 0.62)";
    ctx.beginPath(); ctx.roundRect(S.x + pad, S.y + S.h - size - pad * 3, tw + pad * 2, size + pad * 2, pad); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText(m.credit, S.x + pad * 2, S.y + S.h - pad * 2 - size / 2);
  }
  ctx.restore();
}
// The stat: a number that counts up to its value, with a label under it.
function drawStat(m) {
  const a = presence(m.p);
  scrim(a);
  const dec = (String(m.value).split(".")[1] || "").length;
  const v = m.from + (m.value - m.from) * easeOut(m.p / 0.55);
  const text = m.prefix + v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m.suffix;
  const full = m.prefix + m.value.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m.suffix;
  let size = Math.round(U * 0.105);
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "700 " + size + "px " + SANS;
  // Sized by the finished number, so the figure does not shift as it counts.
  const fw = ctx.measureText(full).width;
  if (fw > S.w * 0.8) { size = Math.floor(size * (S.w * 0.8) / fw); ctx.font = "700 " + size + "px " + SANS; }
  const cy = S.y + S.h / 2 - (m.label ? U * 0.018 : 0), grow = 0.94 + 0.06 * easeOut(m.p / 0.2);
  ctx.save(); ctx.translate(W / 2, cy); ctx.scale(grow, grow);
  ctx.fillStyle = "#ffffff"; ctx.fillText(text, 0, 0);
  ctx.restore();
  ctx.fillStyle = ACC; ctx.beginPath(); ctx.roundRect(W / 2 - U * 0.022, cy + size * 0.62, U * 0.044, Math.max(4, U * 0.0036), 2); ctx.fill();
  if (m.label) {
    ctx.globalAlpha = a * easeOut((m.p - 0.12) / 0.2) * 0.9;
    ctx.font = "500 " + Math.round(U * 0.023) + "px " + SANS; ctx.fillStyle = "#ffffff";
    ctx.fillText(m.label, W / 2, cy + size * 0.62 + U * 0.04);
  }
  ctx.restore();
}
// The success moment: a tick pops in where the task completed, with a small
// burst in the product's own colour. The burst is the same on every run.
function drawCelebrate(cx, cy, p) {
  const R = U * 0.026, a = p > 0.78 ? clamp01((1 - p) / 0.22) : 1;
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const seed = Math.sin(i * 12.9898) * 43758.5453, rnd = seed - Math.floor(seed), rnd2 = (seed * 7.13) - Math.floor(seed * 7.13);
    const ang = (i / 26) * Math.PI * 2 + rnd * 0.5, q = clamp01((p - 0.06) / 0.8), reach = R * (2.2 + rnd2 * 3.4) * easeOut(q);
    const x = cx + Math.cos(ang) * reach, y = cy + Math.sin(ang) * reach + R * 2.4 * q * q;
    ctx.save(); ctx.globalAlpha = a * (q > 0 ? 1 - q * q : 0);
    ctx.translate(x, y); ctx.rotate(ang + q * (rnd - 0.5) * 9);
    ctx.fillStyle = [ACC, tone(0.45), tone(-0.32)][i % 3];
    const w = R * (0.18 + rnd2 * 0.16);
    if (i % 2) ctx.fillRect(-w, -w * 0.45, w * 2, w * 0.9); else { ctx.beginPath(); ctx.arc(0, 0, w * 0.7, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  const k = pop(p / 0.22);
  ctx.globalAlpha = a * clamp01(p / 0.08);
  ctx.translate(cx, cy); ctx.scale(k, k);
  ctx.shadowColor = "rgba(15, 23, 42, 0.3)"; ctx.shadowBlur = R * 0.7; ctx.shadowOffsetY = R * 0.16;
  ctx.fillStyle = ACC; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = R * 0.09; ctx.strokeStyle = "rgba(255, 255, 255, 0.95)"; ctx.stroke();
  // The tick draws itself, stroke by stroke.
  const d = clamp01((p - 0.1) / 0.2), pts = [[-0.42, 0.02], [-0.12, 0.32], [0.44, -0.3]];
  ctx.lineWidth = R * 0.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = ON_ACC;
  ctx.beginPath(); ctx.moveTo(pts[0][0] * R, pts[0][1] * R);
  const d1 = clamp01(d / 0.4), d2 = clamp01((d - 0.4) / 0.6);
  ctx.lineTo((pts[0][0] + (pts[1][0] - pts[0][0]) * d1) * R, (pts[0][1] + (pts[1][1] - pts[0][1]) * d1) * R);
  if (d2 > 0) ctx.lineTo((pts[1][0] + (pts[2][0] - pts[1][0]) * d2) * R, (pts[1][1] + (pts[2][1] - pts[1][1]) * d2) * R);
  if (d > 0) ctx.stroke();
  ctx.restore();
}
// Before and after: an earlier still of the same screen covers the left of the
// picture. It arrives whole, draws back to half, holds, then gives way.
function drawCompare(before, crop, sx, sy, m) {
  const p = m.p, a = clamp01(p / 0.08);
  const share = p < 0.14 ? 1 : p < 0.36 ? 1 - 0.5 * easeOut((p - 0.14) / 0.22) : p < 0.76 ? 0.5 : 0.5 * (1 - easeOut((p - 0.76) / 0.24));
  const edge = S.x + S.w * share;
  ctx.save(); ctx.globalAlpha = a;
  ctx.save(); ctx.beginPath(); ctx.rect(S.x, S.y, S.w * share, S.h); ctx.clip();
  ctx.drawImage(before, crop.x * sx, crop.y * sy, crop.w * sx, crop.h * sy, S.x, S.y, S.w, S.h);
  ctx.restore();
  if (share > 0.01 && share < 0.99) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)"; ctx.shadowBlur = U * 0.008;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(edge - Math.max(1.5, U * 0.0012), S.y, Math.max(3, U * 0.0024), S.h);
    ctx.beginPath(); ctx.arc(edge, S.y + S.h / 2, U * 0.011, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = ACC; ctx.beginPath(); ctx.arc(edge, S.y + S.h / 2, U * 0.0045, 0, Math.PI * 2); ctx.fill();
  }
  const size = Math.round(U * 0.0165), th = size * 2, ly = S.y + S.h * 0.14;
  ctx.font = "600 " + size + "px " + SANS; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const label = (text, cx, on, show) => {
    if (show < 0.02) return;
    const tw = ctx.measureText(text).width + size * 1.4;
    ctx.save(); ctx.globalAlpha = a * show;
    ctx.fillStyle = on ? ACC : "rgba(17, 20, 24, 0.86)"; ctx.beginPath(); ctx.roundRect(cx - tw / 2, ly, tw, th, th / 2); ctx.fill();
    ctx.fillStyle = on ? ON_ACC : "#ffffff"; ctx.fillText(text, cx, ly + th / 2 + 1);
    ctx.restore();
  };
  label(m.before, S.x + S.w * Math.max(share, 0.3) / 2, false, clamp01(share / 0.3));
  label(m.after, S.x + S.w * (1 + Math.min(share, 0.7)) / 2, true, clamp01((1 - share) / 0.3));
  ctx.restore();
}
// The window bar: three dots and the address, in the product's own paper and ink.
function drawChrome() {
  ctx.fillStyle = rgb(blend(PAPER, INK, 0.07)); ctx.fillRect(S.x, CY, S.w, BAR);
  ctx.fillStyle = rgb(blend(PAPER, INK, 0.16)); ctx.fillRect(S.x, S.y - 1, S.w, 1);
  const r = BAR * 0.14;
  for (let i = 0; i < 3; i++) { ctx.fillStyle = rgb(blend(PAPER, INK, 0.26)); ctx.beginPath(); ctx.arc(S.x + BAR * 0.5 + i * r * 3.3, CY + BAR / 2, r, 0, Math.PI * 2); ctx.fill(); }
  const w = S.w * 0.44, h = BAR * 0.6, x = S.x + (S.w - w) / 2, y = CY + (BAR - h) / 2;
  ctx.fillStyle = rgb(blend(PAPER, INK, 0.015)); ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = rgb(blend(PAPER, INK, 0.14)); ctx.stroke();
  if (ADDRESS) {
    ctx.font = "500 " + Math.round(BAR * 0.4) + "px " + SANS; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = rgb(blend(PAPER, INK, 0.62)); ctx.fillText(ADDRESS, S.x + S.w / 2, CY + BAR / 2 + 1, w * 0.9);
  }
}
// Progress: a thin line along the screen's foot, whole or cut into its sections.
function drawProgress(g) {
  const h = Math.max(4, Math.round(U * 0.0032)), y = S.y + S.h - h, gap = g.cuts.length > 1 ? Math.max(3, U * 0.002) : 0;
  ctx.save();
  g.cuts.forEach(([from, to]) => {
    const x = S.x + S.w * from + gap / 2, w = S.w * (to - from) - gap;
    ctx.fillStyle = "rgba(127, 135, 148, 0.42)"; ctx.fillRect(x, y, w, h);
    const done = clamp01((g.p - from) / (to - from));
    if (done > 0) { ctx.fillStyle = ACC; ctx.fillRect(x, y, w * done, h); }
  });
  ctx.restore();
}
// The logo sting: the product's logo alone on its page colour. It pops in, a
// ring of the accent opens around it, and the cover fades in over it.
async function drawSting(g) {
  const bmp = await bitmap("logo.jpg");
  ctx.save();
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  const k = 0.62 + 0.38 * pop(g.t / 520), h = Math.min(H * 0.34, U * 0.2) * k, w = h * bmp.width / bmp.height;
  const q = clamp01((g.t - 240) / 760);
  if (q > 0 && q < 1) { ctx.globalAlpha = 0.55 * (1 - q); ctx.lineWidth = Math.max(3, U * 0.003); ctx.strokeStyle = ACC; ctx.beginPath(); ctx.arc(W / 2, H / 2, h * 0.34 + q * U * 0.11, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = clamp01(g.t / 200);
  ctx.drawImage(bmp, W / 2 - w / 2, H / 2 - h / 2, w, h);
  ctx.restore();
}

// ── The "launch" look ───────────────────────────────────────────────────────
// The backdrop: the accent as a soft gradient, crossed by slow diagonal bands
// of light. Deep behind words (title cards), pale behind the product.
function drawBackdrop(kind, at) {
  const b = backdrop(kind);
  const g = ctx.createLinearGradient(0, 0, W * 0.22, H);
  b.stops.forEach((c, i) => g.addColorStop(i / (b.stops.length - 1), rgb(c)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const drift = Math.sin(at / 5200) * W * 0.035;
  for (const [cx, w, a] of [[0.16, 0.17, 1], [0.5, 0.08, 0.6], [0.8, 0.22, 0.8]]) {
    ctx.save(); ctx.translate(W * cx + drift, H / 2); ctx.rotate(-0.6);
    const band = ctx.createLinearGradient(-W * w / 2, 0, W * w / 2, 0);
    band.addColorStop(0, "rgba(255, 255, 255, 0)"); band.addColorStop(0.5, "rgba(255, 255, 255, " + (b.band * a).toFixed(3) + ")"); band.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = band; ctx.fillRect(-W * w / 2, -H * 1.3, W * w, H * 2.6); ctx.restore();
  }
  if (kind === "pale") {
    const glow = ctx.createRadialGradient(W * 0.42, H * 0.95, 0, W * 0.42, H * 0.95, W * 0.45);
    glow.addColorStop(0, "rgba(" + AC.join(", ") + ", " + (MODE === "accent" ? 0.34 : 0.16) + ")"); glow.addColorStop(1, "rgba(" + AC.join(", ") + ", 0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  }
  return b;
}
// Words that arrive one at a time: each fades up out of a blur and settles.
function drawWords(text, cy, size, weight, family, color, t, alpha, maxW, stagger) {
  ctx.font = weight + " " + size + "px " + family; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const space = ctx.measureText(" ").width, rows = [[]];
  let width = 0;
  for (const word of String(text).split(/\\s+/).filter(Boolean)) {
    const w = ctx.measureText(word).width;
    if (rows[rows.length - 1].length && width + space + w > maxW) { rows.push([]); width = 0; }
    width += (rows[rows.length - 1].length ? space : 0) + w;
    rows[rows.length - 1].push({ word, w });
  }
  const lineH = size * 1.26, top = cy - ((rows.length - 1) * lineH) / 2;
  let i = 0;
  rows.forEach((row, r) => {
    let x = (W - (row.reduce((n, w) => n + w.w, 0) + space * (row.length - 1))) / 2;
    for (const w of row) {
      const e = easeOut((t - i * stagger) / 460);
      if (e > 0.004) {
        ctx.save(); ctx.globalAlpha = alpha * e;
        if (e < 0.98) ctx.filter = "blur(" + ((1 - e) * size * 0.22).toFixed(2) + "px)";
        ctx.fillStyle = color; ctx.fillText(w.word, x, top + r * lineH + (1 - e) * size * 0.3);
        ctx.restore();
      }
      x += w.w + space; i++;
    }
  });
  return { landed: i * stagger + 460, top: top - lineH / 2, bottom: top + (rows.length - 1) * lineH + lineH / 2 };
}
// A full-frame card of words on the backdrop: the cover, a section's title,
// the closing. Set in the product's own typefaces and ink, with a short rule
// in its accent. It leaves by fading into the next picture, never by a cut.
function drawTitleCard({ kind, title, subtitle, t, alpha, enter = "dissolve", arrive = 1 }) {
  ctx.save(); ctx.globalAlpha = alpha;
  // How the card arrives: fading in (the default), sliding in from the right, or wiping across.
  if (enter === "slide" && arrive < 1) ctx.translate((1 - easeOut(arrive)) * W, 0);
  if (enter === "wipe" && arrive < 1) { ctx.beginPath(); ctx.rect(0, 0, W * easeOut(arrive), H); ctx.clip(); }
  const b = drawBackdrop(kind, t), ink = rgb(b.text);
  const size = Math.round(U * (subtitle ? 0.052 : 0.046));
  const head = drawWords(title, subtitle ? H * 0.44 : H * 0.5, size, TITLE_WEIGHT, TITLE_FONT, ink, t - 250, alpha, W * 0.78, 95);
  const rule = easeOut((t - 100) / 500);
  ctx.globalAlpha = alpha * rule;
  ctx.fillStyle = kind === "solid" || MODE === "accent" ? ink : rgb(AC);
  ctx.beginPath(); ctx.roundRect(W / 2 - (U * 0.02) * rule, head.top - U * 0.022, U * 0.04 * rule, Math.max(3, U * 0.003), 2); ctx.fill();
  if (subtitle) drawWords(subtitle, head.bottom + U * 0.045, Math.round(U * 0.0205), 400, BODY_FONT, ink, t - 250 - head.landed + 200, alpha * 0.86, W * 0.62, 38);
  ctx.restore();
}

async function render(f) {
  if (f.file !== file) {
    const bitmap = await createImageBitmap(await (await fetch("/frames/" + f.file)).blob());
    if (img) img.close();
    img = bitmap; file = f.file;
  }
  const sx = img.width / VW, sy = img.height / VH, c = f.crop, zoom = VW / c.w;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const LAUNCH = LOOK === "launch";
  const lift = LAUNCH && f.lift && f.lift.p > 0.002 ? f.lift : null;
  let cardAlpha = 1;
  if (LAUNCH) {
    // The card is never still: it breathes, settles in out of a blur after a
    // title card, and blurs away before the next.
    drawBackdrop("pale", f.at || 0);
    const m = f.card || { p: 1, out: 0 }, e = easeOut(m.p), at = f.at || 0;
    const k = (0.93 + 0.07 * e) * (1 + 0.04 * m.out) * (1 + 0.005 * Math.sin(at / 2600));
    // While a detail is lifted out, the screen behind it falls back: fainter and soft.
    const blur = (1 - e) * U * 0.012 + m.out * U * 0.01 + (lift ? lift.p * U * 0.005 : 0);
    cardAlpha = e * (1 - m.out);
    ctx.save();
    ctx.translate(W / 2, S.y + S.h / 2 + Math.sin(at / 3400) * U * 0.0025 + (1 - e) * U * 0.02); ctx.scale(k, k); ctx.translate(-W / 2, -(S.y + S.h / 2));
    ctx.globalAlpha = cardAlpha * (lift ? 1 - 0.66 * lift.p : 1);
    if (blur > 0.3) ctx.filter = "blur(" + blur.toFixed(2) + "px)";
  }
  if (!WIDE) {
    // The canvas wears the product's page colour; the screen is a lifted card on it.
    if (!LAUNCH) { ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H); }
    if (PH) {
      drawPhone(img);
      // The page is clipped to the screen's rounded glass as well as to its own area.
      ctx.save(); box(14, 14, 440, 956, 62); ctx.clip();
      ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();
    }
  }
  if (!WIDE && !PH) {
    ctx.save();
    if (LAUNCH) { ctx.shadowColor = MODE === "accent" ? "rgba(" + AC.map((v) => Math.round(v * 0.55)).join(", ") + ", 0.34)" : "rgba(" + INK.map(Math.round).join(", ") + ", 0.2)"; ctx.shadowBlur = U * 0.05; ctx.shadowOffsetY = U * 0.014; }
    else { ctx.shadowColor = "rgba(15, 23, 42, 0.22)"; ctx.shadowBlur = U * 0.03; ctx.shadowOffsetY = U * 0.008; }
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(S.x, CY, S.w, CH, S.r); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(S.x, CY, S.w, CH, S.r); ctx.clip();
    if (BAR) drawChrome();
    if (BAR) { ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip(); }
  }
  ctx.drawImage(img, c.x * sx, c.y * sy, c.w * sx, c.h * sy, S.x, S.y, S.w, S.h);
  // Motion blur: while the camera moves, the frame is the average of where it
  // was over the time the shutter stayed open.
  (f.smear || []).forEach((m, i) => { ctx.save(); ctx.globalAlpha = 1 / (i + 2); ctx.drawImage(img, m.x * sx, m.y * sy, m.w * sx, m.h * sy, S.x, S.y, S.w, S.h); ctx.restore(); });
  const fx = f.effects || [];
  // Effects tied to a place, drawn where a page rect lands on the canvas.
  const placed = (toOut, unit, has, order) => {
    for (const m of fx) {
      if (!m.rect || !order.includes(m.kind)) continue;
      if (has && !has({ x: m.rect.x + m.rect.w / 2, y: m.rect.y + m.rect.h / 2 })) continue;
      const a = toOut(m.rect), b = { x: a.x, y: a.y, w: m.rect.w * unit, h: m.rect.h * unit };
      if (m.kind === "spotlight") drawSpotlight(b, m.p, (m.radius || 0) * unit, (m.pad || 0) * unit);
      if (m.kind === "callout") drawCallout(b, m.text, m.p, (m.radius || 0) * unit);
      if (m.kind === "celebrate") drawCelebrate(b.x + b.w / 2, b.y + b.h / 2, m.p);
    }
  };
  const onScreen = (p) => ({ x: S.x + ((p.x - c.x) / c.w) * S.w, y: S.y + ((p.y - c.y) / c.h) * S.h });
  for (const m of fx) if (m.kind === "compare" && m.file) drawCompare(await bitmap(m.file), c, sx, sy, m);
  const stills = {};
  for (const m of fx) if (m.kind === "cutaway" && m.file) stills[m.file] = await bitmap(m.file);
  if (!lift) placed(onScreen, S.w / c.w, null, ["spotlight"]);
  // The presses and the pointer, drawn where a page point lands on the canvas.
  // unit: canvas pixels per page pixel there.
  const marks = (toOut, unit, zoom) => {
    const k = (S.w / VW) * Math.sqrt(zoom) * 1.35;
    let squeeze = 1;
    for (const r of f.ripples) {
      const p = toOut(r);
      if (r.box) {
        const a = toOut(r.box);
        drawPress({ x: a.x, y: a.y, w: r.box.w * unit, h: r.box.h * unit, radius: r.box.radius * unit }, r.p, zoom, S.w / VW);
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, (7 + 16 * r.p) * k, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + PRESS + ", " + (0.3 * (1 - r.p)).toFixed(3) + ")"; ctx.fill();
      if (r.p < 0.4) squeeze = Math.min(squeeze, 1 - 0.2 * Math.sin((r.p / 0.4) * Math.PI));
    }
    // The pointer's motion blur: fainter copies where it was while the shutter was open.
    (f.trail || []).forEach((q, i, all) => { const p = toOut(q); ctx.save(); ctx.globalAlpha = 0.34 * (i + 1) / all.length; drawCursor(p.x, p.y, k * squeeze); ctx.restore(); });
    if (f.cursor) { const p = toOut(f.cursor); drawCursor(p.x, p.y, k * squeeze); }
    if (f.finger) { const p = toOut(f.finger); drawFinger(p.x, p.y, (S.w / VW) * Math.sqrt(zoom) * 1.35 * squeeze, f.finger.a); }
  };
  if (!lift) marks(onScreen, S.w / c.w, zoom);
  if (!lift) placed(onScreen, S.w / c.w, null, ["callout", "celebrate"]);
  for (const key of f.keys || []) drawKey(key.label, key.p);
  // Words that take the whole screen, and the progress line, sit over everything in the card.
  const words = () => {
    for (const m of fx) {
      if (m.kind === "cutaway" && stills[m.file]) drawCutaway(stills[m.file], m);
      if (m.kind === "claim") drawClaim(m.text, m.p, m.ms);
      if (m.kind === "stat") drawStat(m);
      if (m.kind === "celebrate" && !m.rect) drawCelebrate(S.x + S.w / 2, S.y + S.h / 2, m.p);
    }
  };
  if (!lift) words();
  if (f.progress) drawProgress(f.progress);
  if (!WIDE) ctx.restore();
  if (PH) drawPhoneTop(f.clock);
  if (LAUNCH) {
    // A hairline of light on the card's edge, as glass has.
    ctx.lineWidth = Math.max(1.5, U * 0.0016); ctx.strokeStyle = MODE === "accent" ? "rgba(255, 255, 255, 0.85)" : "rgba(" + INK.map(Math.round).join(", ") + ", 0.12)";
    ctx.beginPath(); ctx.roundRect(S.x, CY, S.w, CH, S.r); ctx.stroke();
    ctx.restore();
  }
  if (lift) {
    // The detail leaves its place in the screen and comes forward on a card of
    // its own, as large as the stage allows.
    const r = lift.rect, p = lift.p, base = S.w / VW;
    const unit = base + (Math.min((S.w * 0.92) / r.w, (S.h * 0.86) / r.h, base * 2.6) - base) * p;
    const w = r.w * unit, h = r.h * unit;
    const x = S.x + r.x * base + (W / 2 - r.w * unit / 2 - (S.x + r.x * base)) * p;
    const y = S.y + r.y * base + (S.y + S.h / 2 - r.h * unit / 2 - (S.y + r.y * base)) * p;
    const rad = S.r * (0.35 + 0.65 * p);
    ctx.save(); ctx.globalAlpha = cardAlpha * Math.min(1, p * 4);
    ctx.save();
    ctx.shadowColor = "rgba(" + (MODE === "accent" ? AC.map((v) => Math.round(v * 0.5)) : INK.map(Math.round)).join(", ") + ", " + ((MODE === "accent" ? 0.4 : 0.28) * p).toFixed(3) + ")"; ctx.shadowBlur = U * 0.045 * p; ctx.shadowOffsetY = U * 0.014 * p;
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.clip();
    ctx.drawImage(img, r.x * sx, r.y * sy, r.w * sx, r.h * sy, x, y, w, h);
    const onLift = (q) => ({ x: x + (q.x - r.x) * unit, y: y + (q.y - r.y) * unit });
    const inLift = (q) => q.x >= r.x && q.y >= r.y && q.x <= r.x + r.w && q.y <= r.y + r.h;
    marks(onLift, unit, unit / base);
    placed(onLift, unit, inLift, ["callout", "celebrate"]);
    ctx.restore();
    ctx.lineWidth = Math.max(1.5, U * 0.0016); ctx.strokeStyle = "rgba(255, 255, 255, " + (0.85 * p).toFixed(3) + ")";
    ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); ctx.stroke();
    ctx.restore();
  }
  // Over a lifted detail too: the words take the whole card.
  if (lift && fx.length) { ctx.save(); ctx.globalAlpha = cardAlpha; ctx.beginPath(); ctx.roundRect(S.x, S.y, S.w, S.h, BAR ? [0, 0, S.r, S.r] : S.r); ctx.clip(); words(); ctx.restore(); }
  if (f.heading) drawHeading(f.heading.text, f.heading.p);
  if (f.caption) drawCaption(f.caption);
  if (f.tag) drawTag(f.tag);
  if (f.sting) await drawSting(f.sting);
  if (LAUNCH) {
    if (f.title) { const enter = f.title.enter || "dissolve", arrive = f.title.in ?? 1; drawTitleCard({ kind: "deep", title: f.title.text, t: f.title.t, alpha: enter === "dissolve" ? Math.min(arrive, 1 - Math.min(1, f.title.out)) : 1 - Math.min(1, f.title.out), enter, arrive }); }
    if (f.cover) drawTitleCard({ kind: "deep", title: f.cover.title, subtitle: f.cover.subtitle, t: f.cover.t, alpha: f.cover.alpha });
    if (f.closing) drawTitleCard({ kind: "solid", title: f.closing.title, subtitle: f.closing.subtitle, t: f.closing.t, alpha: f.closing.alpha });
  } else {
    if (f.cover) await drawSlide("cover.jpg", f.cover.alpha);
    if (f.closing) await drawSlide("closing.jpg", f.closing.alpha);
  }
  return canvas.toDataURL("image/jpeg", 0.93);
}
window.ready = true;
</script>`;
}

// frame: from frameFor() in timeline.mjs. bg: the canvas colour around the
// screen card (used only when the clip is not wide).
export async function openStage({ work, vw, vh, frame, bg = "rgb(244, 246, 249)", look = "plain", accent, palette, chrome }) {
  const { W, H } = frame;
  const page = stagePage({ W, H, vw, vh, frame, bg, look, accent: accent || undefined, palette: palette || {}, chrome });
  // A local server so the canvas may read back the frames it draws.
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split("?")[0]);
    if (path === "/") return res.writeHead(200, { "content-type": "text/html" }).end(page);
    const file = normalize(join(work, path));
    if (!file.startsWith(join(work, "frames") + sep) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": { ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" }[extname(file).toLowerCase()] || "image/jpeg" });
    createReadStream(file).pipe(res);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = 9800 + Math.floor(Math.random() * 150);
  const profile = join(work, "profile-stage");
  const child = await launch({ port, profile, headless: true, size: { width: W, height: H } });
  const cdp = await connect(port);
  await cdp.send("Page.enable");
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; i < 100 && !(await cdp.evaluate("window.ready === true").catch(() => false)); i++) await new Promise((r) => setTimeout(r, 50));
  return {
    call: (fn, ...args) => cdp.evaluate(`${fn}(${args.map((a) => JSON.stringify(a)).join(", ")})`),
    // One finished frame, as JPEG bytes.
    frame: async (f) => {
      const url = await cdp.evaluate(`render(${JSON.stringify(f)})`);
      return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    },
    close: async () => {
      await shutdown(cdp, child, profile);
      server.close();
    },
  };
}
