import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kindOf, safeName, isSlackFileUrl, takeFile } from "../lib/files.mjs";
import { forSite, webAddress, mayOpen, privateHost } from "../lib/browser.mjs";

const dir = mkdtempSync(join(tmpdir(), "studio-files-"));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const reply = (body, type = "video/mp4", ok = true) => ({ ok, headers: new Headers({ "content-type": type }), body: new Response(body).body });

test("knows the kinds of files people drop", () => {
  assert.equal(kindOf("Screen Recording.MOV"), "recording");
  assert.equal(kindOf("shot.png"), "image");
  assert.equal(kindOf("logo.svg"), "logo");
  assert.equal(kindOf("voice.m4a"), "sound");
  assert.equal(kindOf("demo.json"), "shot list");
  assert.equal(kindOf("run.sh"), null);
});

test("names files safely and never over another", () => {
  assert.equal(safeName("../../etc/Screen Recording 2026.mov", dir), "Screen-Recording-2026.mov");
  writeFileSync(join(dir, "a.png"), "x");
  assert.equal(safeName("a.png", dir), "a-2.png");
});

test("sends the bot token to Slack only", async () => {
  assert.ok(isSlackFileUrl("https://files.slack.com/files-pri/T1-F1/download/a.mov"));
  assert.ok(!isSlackFileUrl("https://files.slack.com.evil.test/a.mov"));
  assert.ok(!isSlackFileUrl("http://files.slack.com/a.mov"));
  let called = false;
  await assert.rejects(
    takeFile({ name: "a.mov", size: 10, url_private_download: "https://evil.test/a.mov" }, { dir, token: "xoxb-t", fetchImpl: async () => ((called = true), reply("x")) }),
    /not a Slack file/
  );
  assert.equal(called, false);
});

test("downloads a recording with the bot token", async () => {
  let auth;
  const f = await takeFile(
    { name: "My clip.mov", size: 5, url_private_download: "https://files.slack.com/files-pri/T1-F1/download/clip.mov" },
    { dir, token: "xoxb-t", fetchImpl: async (_u, o) => ((auth = o.headers.Authorization), reply("hello")) }
  );
  assert.equal(auth, "Bearer xoxb-t");
  assert.equal(f.kind, "recording");
  assert.equal(readFileSync(f.path, "utf8"), "hello");
});

test("refuses other kinds, files too big, and Slack's sign-in page", async () => {
  const url = "https://files.slack.com/x";
  await assert.rejects(takeFile({ name: "x.exe", size: 1, url_private: url }, { dir, token: "t" }), /not this kind/);
  await assert.rejects(takeFile({ name: "x.png", size: 30e6, url_private: url }, { dir, token: "t" }), /at most 25 MB/);
  await assert.rejects(takeFile({ name: "x.png", size: 10, url_private: url }, { dir, token: "t", fetchImpl: async () => reply("<html>", "text/html") }), /files:read/);
});

test("a saved sign-in keeps only the app's own cookies; only web pages open", () => {
  assert.ok(forSite(".harbor.example", "app.harbor.example"));
  assert.ok(forSite("app.harbor.example", "app.harbor.example"));
  assert.ok(!forSite(".tracker.test", "app.harbor.example"));
  assert.ok(!forSite("example", "app.harbor-example"));
  assert.ok(webAddress("https://app.harbor.example/tasks"));
  for (const u of ["javascript:alert(1)", "file:///etc/passwd", "chrome://settings", "data:text/html,x"]) assert.equal(webAddress(u), null);
});

test("never opens the server's own or private addresses, unless an admin listed the app", () => {
  for (const h of ["localhost", "127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "[::1]", "[fd00::1]", "[fe80::1]", "[::ffff:127.0.0.1]", "metadata.google.internal", "printer.local", "intranet"]) {
    assert.ok(privateHost(h), h);
    assert.equal(mayOpen(`http://${h}/x`), false, h);
  }
  for (const h of ["harbor.example", "8.8.8.8", "172.32.0.1", "[2606:4700::1111]"]) assert.ok(mayOpen(`https://${h}/`), h);
  const apps = { staging: { url: "http://10.0.0.5:3000/app" } };
  assert.ok(mayOpen("http://10.0.0.5:3000/other", apps));
  assert.equal(mayOpen("http://10.0.0.5:4000/", apps), false);
});

test("other ways to write or name a private address are refused too", () => {
  for (const h of ["localhost.", "metadata.google.internal.", "[::7f00:1]", "[64:ff9b::a9fe:a9fe]", "[2002:7f00:1::]", "192.0.0.192"]) assert.equal(mayOpen(`http://${h}/`), false, h);
  for (const h of ["harbor.example.", "[2606:4700::1111]", "[64:ff9b::808:808]"]) assert.ok(mayOpen(`https://${h}/`), h);
});
