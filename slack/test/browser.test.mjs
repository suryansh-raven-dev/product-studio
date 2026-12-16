// The thread's recording browser for real: a headless Chromium on the sample app.
// Skipped on a machine with no Chromium browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openApp, look, act, closeBrowser, isOpen } from "../lib/browser.mjs";
import { openGateway } from "../lib/gateway.mjs";
import { findBrowser, connect } from "../../product-demo/scripts/lib/cdp.mjs";

let hasBrowser = true;
try {
  findBrowser();
} catch {
  hasBrowser = false;
}

const harbor = readFileSync(resolve(import.meta.dirname, "..", "..", "examples", "harbor", "app.html"));
const port = 9471;

test("opens the app signed in, reads it, clicks and types, refuses a password field", { skip: !hasBrowser && "no Chromium browser" }, async () => {
  const jobDir = mkdtempSync(join(tmpdir(), "studio-browser-"));
  const server = createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end(req.url === "/login" ? '<input type="password" id="pw"><button id="go">Sign in</button>' : harbor);
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let gate;
  const session = join(jobDir, "harbor.session.json");
  writeFileSync(session, JSON.stringify({ cookies: [{ name: "sid", value: "demo-123", domain: "127.0.0.1", path: "/", secure: false, httpOnly: false, session: true }], origins: [{ origin: url.slice(0, -1), localStorage: [{ name: "workspace", value: "Demo" }] }] }));
  try {
    const apps = { harbor: { url } };
    const gateway = (gate = await openGateway(apps)).url;
    await assert.rejects(openApp({ port, jobDir, url, gateway }), /only public web pages/, "a private address that is not a listed app");
    const page = await openApp({ port, jobDir, url, sessionFile: session, gateway, apps });
    assert.ok(page.items.length > 5, "lists what is on the page");
    assert.ok(page.items.every((i) => i.css && Array.isArray(i.box)));
    const cdp = await connect(port);
    assert.equal(await cdp.evaluate("document.cookie"), "sid=demo-123");
    assert.equal(await cdp.evaluate("localStorage.getItem('workspace')"), "Demo");
    cdp.close();

    const button = page.items.find((i) => i.tag === "button" && i.text);
    const after = await act({ port, apps, step: { do: "click", target: `css=${button.css}` } });
    assert.ok(after.items.length);
    const shot = join(jobDir, "look.jpg");
    await look({ port, shotPath: shot });
    assert.ok(existsSync(shot));

    await act({ port, apps, step: { do: "goto", url: `${url}login` } });
    await assert.rejects(act({ port, apps, step: { do: "type", target: "css=#pw", text: "hunter2" } }), /never types/);
    await assert.rejects(act({ port, apps, step: { do: "goto", url: "javascript:alert(1)" } }), /only public web pages/);
    await assert.rejects(act({ port, apps, step: { do: "goto", url: "http://169.254.169.254/latest/meta-data/" } }), /only public web pages/);
    await assert.rejects(act({ port, apps, step: { do: "click", target: "text=No Such Button Here" } }), /nothing on the page/);
  } finally {
    await closeBrowser({ port, jobDir });
    gate?.close();
    server.close();
    assert.equal(await isOpen(port), false);
    assert.equal(existsSync(join(jobDir, "profile")), false, "the profile (and its sign-in) is gone");
    rmSync(jobDir, { recursive: true, force: true });
  }
});

test("a page cannot frame, load, fetch or be sent to a private address", { skip: !hasBrowser && "no Chromium browser" }, async () => {
  const jobDir = mkdtempSync(join(tmpdir(), "studio-gateway-"));
  const listen = async (handler) => {
    const s = createServer(handler).listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    return s;
  };
  const hits = [];
  const secret = await listen((req, res) => {
    hits.push(req.url);
    res.setHeader("access-control-allow-origin", "*");
    res.end("SECRET");
  });
  const at = `127.0.0.1:${secret.address().port}`;
  const named = `sneaky.example:${secret.address().port}`;
  const page = await listen((req, res) => {
    if (req.url === "/away") return res.writeHead(302, { location: `http://${at}/redirect` }).end();
    res.setHeader("content-type", "text/html");
    res.end(`<h1>Public Page</h1><iframe src="http://${at}/frame"></iframe><iframe src="http://${named}/named"></iframe><iframe src="/away"></iframe>
      <img src="http://${at}/img"><script>fetch("http://${at}/fetch").catch(() => {}); new WebSocket("ws://${at}/socket"); fetch("https://${named}/tls").catch(() => {})</script>`);
  });
  const url = `http://127.0.0.1:${page.address().port}/`;
  const apps = { page: { url } };
  const toHere = (name, options, done) => (options.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4));
  const gate = await openGateway(apps, toHere);
  try {
    const seen = await openApp({ port: port + 1, jobDir, url, gateway: gate.url, apps });
    assert.ok(seen.items.some((i) => i.text === "Public Page"), "the listed app itself still opens");
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(hits, [], "nothing reached the private server");
  } finally {
    await closeBrowser({ port: port + 1, jobDir });
    for (const s of [gate, page, secret]) s.close();
    rmSync(jobDir, { recursive: true, force: true });
  }
});

test("the gateway passes public addresses on, both ways of asking", async () => {
  const site = createServer((req, res) => res.end(`${req.method} ${req.url} for ${req.headers.host}`)).listen(0, "127.0.0.1");
  await new Promise((r) => site.once("listening", r));
  const gate = await openGateway();
  const { port: gatePort } = new URL(gate.url);
  const { request } = await import("node:http");
  try {
    // No name service in a test: a listed app by address stands in for a page that may be opened.
    const own = await openGateway({ a: { url: `http://127.0.0.1:${site.address().port}/` } });
    const via = new URL(own.url).port;
    const text = await new Promise((ok, fail) => request({ host: "127.0.0.1", port: via, path: `http://127.0.0.1:${site.address().port}/x?y=1`, headers: { host: "app" } }, (r) => { let b = ""; r.on("data", (d) => (b += d)).on("end", () => ok(b)); }).on("error", fail).end());
    assert.equal(text, "GET /x?y=1 for app");
    const tunnel = (p, path) => new Promise((ok, fail) => request({ host: "127.0.0.1", port: p, method: "CONNECT", path }).on("connect", (r, s) => { s.destroy(); ok(r.statusCode); }).on("error", fail).end());
    assert.equal(await tunnel(via, `127.0.0.1:${site.address().port}`), 200);
    assert.equal(await tunnel(gatePort, `127.0.0.1:${site.address().port}`), 403);
    assert.equal(await tunnel(gatePort, "[::1]:443"), 403);
    own.close();
  } finally {
    gate.close();
    site.close();
  }
});
