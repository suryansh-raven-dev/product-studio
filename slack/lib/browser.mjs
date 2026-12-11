// Each demo thread gets its own recording browser: a headless Chromium on the thread's
// port, with a fresh profile inside the thread's folder. For an app that needs a
// sign-in, the bot loads the app's saved sign-in (made once by an admin with
// signin.mjs) into that fresh profile, so nobody types a password into Slack.
// The agent reads and walks the page through look() and act(); the skill's make.mjs
// and styles.mjs then record the same browser with --port.
import { rmSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, connect, sleep } from "../../product-demo/scripts/lib/cdp.mjs";

const SIZE = { width: 1480, height: 1000 };

export async function isOpen(port) {
  try {
    return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok;
  } catch {
    return false;
  }
}

/** Only ordinary web pages: never javascript:, data:, file: or browser pages. */
export function webAddress(url) {
  try {
    const u = new URL(url);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

// Addresses only the server itself can reach: its own machine, the private network, and
// the cloud provider's metadata service (which can hold the server's own credentials).
const PRIVATE_V4 = [
  [0, 8], [10, 8], [100.64, 10], [127, 8], [169.254, 16], [172.16, 12], [192.168, 16],
].map(([net, bits]) => [String(net).split(".").map(Number).concat([0, 0, 0]).slice(0, 4), bits]);
function privateV4(host) {
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const ip = m.slice(1).map(Number).reduce((n, o) => n * 256 + o, 0);
  return PRIVATE_V4.some(([net, bits]) => {
    const base = net.reduce((n, o) => n * 256 + o, 0);
    const size = 2 ** (32 - bits);
    return ip >= base && ip < base + size;
  });
}
export function privateHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || /\.(localhost|internal|local|lan|home|corp)$/.test(h) || !h.includes(".") && !h.includes(":")) return true;
  if (privateV4(h)) return true;
  if (h.includes(":")) {
    // An IPv4 address written as IPv6 (the URL parser turns ::ffff:127.0.0.1 into ::ffff:7f00:1).
    const dotted = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    const hex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    const v4 = dotted || (hex && [parseInt(hex[1], 16) >> 8, parseInt(hex[1], 16) & 255, parseInt(hex[2], 16) >> 8, parseInt(hex[2], 16) & 255].join("."));
    return h === "::" || h === "::1" || /^f[cd]|^fe[89ab]/.test(h) || (v4 ? privateV4(v4) : false);
  }
  return false;
}

/**
 * Whether the agent may open url: a public web page, or any page of an app an admin set
 * up (an admin may list an app on a private network on purpose).
 */
export function mayOpen(url, apps = {}) {
  const href = webAddress(url);
  if (!href) return false;
  const u = new URL(href);
  if (!privateHost(u.hostname)) return true;
  return Object.values(apps).some((a) => webAddress(a.url) && new URL(a.url).origin === u.origin);
}

/** A cookie for the app's own site or a parent domain of it, never a third party's. */
export function forSite(cookieDomain, appHost) {
  const d = String(cookieDomain).replace(/^\./, "");
  return Boolean(d) && (appHost === d || appHost.endsWith(`.${d}`));
}

async function loaded(cdp, ms = 15000) {
  await new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    cdp.on("Page.loadEventFired", () => {
      clearTimeout(t);
      resolve();
    });
  });
  await sleep(600);
}

async function goto(cdp, url) {
  await cdp.send("Page.enable");
  const done = loaded(cdp);
  const r = await cdp.send("Page.navigate", { url });
  if (r.errorText) throw new Error(`could not open ${url}: ${r.errorText}`);
  await done;
}

// A saved sign-in: { cookies: [CDP cookies], origins: [{ origin, localStorage: [{ name, value }] }] },
// the same shape as a Playwright storage state, so either tool can make one.
const COOKIE_FIELDS = ["name", "value", "domain", "path", "secure", "httpOnly", "sameSite", "expires"];
async function seed(cdp, state) {
  const cookies = (state.cookies || []).map((c) => {
    const out = Object.fromEntries(COOKIE_FIELDS.filter((k) => c[k] !== undefined).map((k) => [k, c[k]]));
    if (c.session || out.expires === -1) delete out.expires;
    return out;
  });
  if (cookies.length) await cdp.send("Network.setCookies", { cookies });
  for (const o of state.origins || []) {
    if (!webAddress(o.origin) || !o.localStorage?.length) continue;
    await goto(cdp, o.origin);
    await cdp.evaluate(`(() => { for (const [k, v] of ${JSON.stringify(o.localStorage.map((i) => [i.name, i.value]))}) localStorage.setItem(k, v); })()`);
  }
}

const REFUSED = "only public web pages and the apps an admin set up can be opened";

// A page can still send the browser somewhere private (a link, a redirect): leave it.
async function stayPublic(cdp, apps) {
  const here = await cdp.evaluate("location.href");
  if (here !== "about:blank" && !mayOpen(here, apps)) {
    await cdp.send("Page.navigate", { url: "about:blank" });
    throw new Error(`the page went to an address the bot does not open (${new URL(here).host}); ${REFUSED}`);
  }
}

/** Opens (or reuses) the thread's browser and shows url. sessionFile is optional. */
export async function openApp({ port, jobDir, url, sessionFile, apps = {} }) {
  const href = webAddress(url);
  if (!href || !mayOpen(href, apps)) throw new Error(REFUSED);
  const fresh = !(await isOpen(port));
  if (fresh) await launch({ port, profile: join(jobDir, "profile"), headless: true, detached: true, size: SIZE });
  const cdp = await connect(port);
  try {
    if (fresh && sessionFile) {
      if (!existsSync(sessionFile)) throw new Error("this app's saved sign-in is missing on the server; ask an admin to run signin.mjs for it");
      await seed(cdp, JSON.parse(readFileSync(sessionFile, "utf8")));
    }
    await goto(cdp, href);
    await stayPublic(cdp, apps);
    return await outline(cdp);
  } finally {
    cdp.close();
  }
}

export async function closeBrowser({ port, jobDir }) {
  if (await isOpen(port)) {
    try {
      const cdp = await connect(port);
      await cdp.send("Browser.close").catch(() => {});
      cdp.close();
    } catch {}
    await sleep(1500);
  }
  if (jobDir) rmSync(join(jobDir, "profile"), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}

// Runs in the page: what a person could see and use, with a selector for each.
const OUTLINE = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > -200 && r.top < innerHeight + 1200; };
  const uniq = (sel) => { try { return document.querySelectorAll(sel).length === 1; } catch { return false; } };
  const css = (el) => {
    if (el.id && uniq('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    for (const a of ['data-testid', 'data-test', 'data-qa', 'aria-label', 'name', 'placeholder']) {
      const v = el.getAttribute(a); if (v) { const s = el.tagName.toLowerCase() + '[' + a + '="' + v.replace(/"/g, '\\\\"') + '"]'; if (uniq(s)) return s; }
    }
    const path = []; let n = el;
    while (n && n.nodeType === 1 && n !== document.body && path.length < 6) {
      let part = n.tagName.toLowerCase();
      if (n.id && uniq('#' + CSS.escape(n.id))) { path.unshift('#' + CSS.escape(n.id)); break; }
      const sib = [...(n.parentElement?.children || [])].filter((c) => c.tagName === n.tagName);
      if (sib.length > 1) part += ':nth-of-type(' + (sib.indexOf(n) + 1) + ')';
      path.unshift(part); n = n.parentElement;
    }
    return path.join(' > ');
  };
  const text = (el) => (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.title || el.alt || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
  const pick = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch],[role=combobox],[contenteditable=true],h1,h2,h3';
  const items = [...document.querySelectorAll(pick)].filter(vis).slice(0, 160).map((el) => {
    const r = el.getBoundingClientRect();
    return { tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || el.type || undefined, text: text(el), css: css(el),
      box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
  });
  return { url: location.href, title: document.title, viewport: [innerWidth, innerHeight], items };
})()`;

async function outline(cdp) {
  return cdp.evaluate(OUTLINE);
}

/** The page as a list of things on it, plus a picture saved to shotPath. */
export async function look({ port, shotPath }) {
  if (!(await isOpen(port))) throw new Error("the recording browser is not open yet: use open_app first");
  const cdp = await connect(port);
  try {
    const page = await outline(cdp);
    if (shotPath) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 70 });
      writeFileSync(shotPath, Buffer.from(data, "base64"));
    }
    return page;
  } finally {
    cdp.close();
  }
}

// Finds a target the way the skill's shot lists name one: css=<selector> or text=<words>.
const FIND = (target) => `(() => {
  const t = ${JSON.stringify(target)};
  let el = null;
  if (t.startsWith('text=')) {
    const want = t.slice(5).trim().toLowerCase();
    const all = [...document.querySelectorAll('a,button,input,textarea,select,label,summary,[role],[contenteditable=true],li,td,span,div,p,h1,h2,h3')];
    const said = (e) => (e.getAttribute('aria-label') || e.placeholder || e.innerText || e.value || '').replace(/\\s+/g, ' ').trim().toLowerCase();
    el = all.find((e) => said(e) === want) || all.filter((e) => said(e).includes(want)).sort((a, b) => said(a).length - said(b).length)[0];
  } else el = document.querySelector(t.startsWith('css=') ? t.slice(4) : t);
  if (!el) return null;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  const secret = el.type === 'password' || /one-time-code|cc-number|cc-csc/.test(el.autocomplete || '');
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, secret };
})()`;

/** One step on the page: goto, click, type, press, scroll or back. */
export async function act({ port, step, apps = {} }) {
  if (!(await isOpen(port))) throw new Error("the recording browser is not open yet: use open_app first");
  const cdp = await connect(port);
  try {
    const mouse = (type, x, y) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    const spot = async () => {
      const at = await cdp.evaluate(FIND(step.target || ""));
      if (!at) throw new Error(`nothing on the page matches ${step.target}`);
      await sleep(250);
      return at;
    };
    if (step.do === "goto") {
      const href = webAddress(step.url);
      if (!href || !mayOpen(href, apps)) throw new Error(REFUSED);
      await goto(cdp, href);
    } else if (step.do === "back") {
      await cdp.evaluate("history.back()");
      await sleep(1200);
    } else if (step.do === "click" || step.do === "type") {
      const at = await spot();
      if (step.do === "type" && at.secret) throw new Error("that is a password, code or card field: the bot never types into those");
      await mouse("mouseMoved", at.x, at.y);
      await mouse("mousePressed", at.x, at.y);
      await mouse("mouseReleased", at.x, at.y);
      if (step.do === "type") await cdp.send("Input.insertText", { text: String(step.text ?? "") });
      await sleep(900);
    } else if (step.do === "press") {
      const key = String(step.key || "Enter");
      const codes = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, Backspace: 8 };
      for (const type of ["keyDown", "keyUp"]) await cdp.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: codes[key] || 0, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
      await sleep(900);
    } else if (step.do === "scroll") {
      await cdp.evaluate(`scrollBy(0, ${Number(step.by) || 600})`);
      await sleep(500);
    } else throw new Error(`unknown step "${step.do}"`);
    await stayPublic(cdp, apps);
    return await outline(cdp);
  } finally {
    cdp.close();
  }
}
