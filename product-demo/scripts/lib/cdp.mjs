// A minimal Chrome DevTools Protocol client: no dependencies, Node 22+.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

const WIN_ROOTS = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
const WIN_APPS = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe"];
const BY_PLATFORM = {
  darwin: [
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  win32: WIN_APPS.flatMap((app) => WIN_ROOTS.map((root) => `${root}\\${app}`)),
  linux: ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/brave-browser", "/usr/bin/microsoft-edge"],
};
const BROWSERS = [process.env.DEMO_BROWSER, ...(BY_PLATFORM[process.platform] || [])].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findBrowser() {
  const found = BROWSERS.find((p) => existsSync(p));
  if (!found) throw new Error("No Chromium browser found. Set DEMO_BROWSER to its executable.");
  return found;
}

async function alive(port) {
  try {
    return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok;
  } catch {
    return false;
  }
}

// The three anti-throttle flags matter: without them a covered or hidden
// window runs timers at 1 Hz and every step of the recording crawls.
export async function launch({ port, profile, headless = false, url = "about:blank", detached = false, size }) {
  if (await alive(port)) throw new Error(`Port ${port} is already in use; attach to it or pick another.`);
  mkdirSync(profile, { recursive: true });
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    ...(size ? [`--window-size=${size.width},${size.height}`] : []),
    ...(headless ? ["--headless=new", "--hide-scrollbars", "--mute-audio"] : []),
    url,
  ];
  const child = spawn(findBrowser(), args, { detached, stdio: "ignore" });
  if (detached) child.unref();
  for (let i = 0; i < 100; i++) {
    if (await alive(port)) return child;
    await sleep(150);
  }
  child.kill();
  throw new Error("The browser did not open its debugging port.");
}

export async function connect(port, { newTab = false } = {}) {
  if (!(await alive(port))) throw new Error(`No recording browser on port ${port}. Open it with: browser.mjs open <url>`);
  const base = `http://127.0.0.1:${port}`;
  const pages = (await (await fetch(`${base}/json/list`)).json()).filter(
    (t) => t.type === "page" && !t.url.startsWith("devtools://")
  );
  const target =
    !newTab && pages.length ? pages[0] : await (await fetch(`${base}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("Could not connect to the browser tab."));
  });
  let seq = 0;
  const pending = new Map();
  const handlers = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (!p) return;
      if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
      else p.resolve(msg.result);
    } else (handlers.get(msg.method) || []).forEach((fn) => fn(msg.params));
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject, method });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const on = (method, fn) => handlers.set(method, [...(handlers.get(method) || []), fn]);
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r.result.value;
  };
  return { send, on, evaluate, url: target.url, close: () => ws.close() };
}

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) out._.push(a);
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) out[a.slice(2)] = true;
    else out[a.slice(2)] = argv[++i];
  }
  return out;
}

// Closes a browser this run launched and removes its throwaway profile. The
// browser is still flushing files as it exits, so wait for it, then retry.
export async function shutdown(cdp, child, profile) {
  const { rmSync } = await import("node:fs");
  const gone = new Promise((r) => child.once("exit", r));
  await cdp.send("Browser.close").catch(() => {});
  cdp.close();
  await Promise.race([gone, sleep(4000)]);
  child.kill();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  } catch {
    console.warn(`Could not remove ${profile}; delete it by hand.`);
  }
}
