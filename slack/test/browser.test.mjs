// The thread's recording browser for real: a headless Chromium on the sample app.
// Skipped on a machine with no Chromium browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openApp, look, act, closeBrowser, isOpen } from "../lib/browser.mjs";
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
  const session = join(jobDir, "harbor.session.json");
  writeFileSync(session, JSON.stringify({ cookies: [{ name: "sid", value: "demo-123", domain: "127.0.0.1", path: "/", secure: false, httpOnly: false, session: true }], origins: [{ origin: url.slice(0, -1), localStorage: [{ name: "workspace", value: "Demo" }] }] }));
  try {
    const apps = { harbor: { url } };
    await assert.rejects(openApp({ port, jobDir, url }), /only public web pages/, "a private address that is not a listed app");
    const page = await openApp({ port, jobDir, url, sessionFile: session, apps });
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
    server.close();
    assert.equal(await isOpen(port), false);
    assert.equal(existsSync(join(jobDir, "profile")), false, "the profile (and its sign-in) is gone");
    rmSync(jobDir, { recursive: true, force: true });
  }
});
