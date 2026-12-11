#!/usr/bin/env node
// For an admin, on their own computer: saves a sign-in to one app so the bot can record
// it without anyone typing a password into Slack. Opens a separate browser window with
// an empty profile; you sign in there with a DEMO account, come back and press Enter.
// It writes the app's cookies and local storage (only the app's own site) to a file,
// then closes the window and deletes its profile. Copy that file to the server's
// data/sessions/ folder and name it in data/apps.json (slack/README.md).
//   node slack/signin.mjs <app-key> <url> [--out <file>] [--port 9339]
import { writeFileSync, mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { launch, connect, parseArgs, sleep } from "../product-demo/scripts/lib/cdp.mjs";
import { forSite } from "./lib/browser.mjs";

const args = parseArgs(process.argv.slice(2));
const [key, url] = args._;
if (!key || !/^[a-z0-9-]+$/.test(key) || !/^https?:\/\//.test(url || "")) {
  console.error("usage: node slack/signin.mjs <app-key> <https://app.address> [--out <file>] [--port 9339]");
  process.exit(2);
}
const port = Number(args.port || 9339);
const out = resolve(args.out || `${key}.session.json`);
const host = new URL(url).hostname;

const profile = mkdtempSync(join(tmpdir(), "studio-signin-"));
const child = await launch({ port, profile, url, size: { width: 1280, height: 900 } });
console.log(`\nA browser window opened on ${url}.\nSign in there with the demo account (never a personal one), wait until the app has loaded,\nthen come back here and press Enter.`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
await rl.question("");
rl.close();

const cdp = await connect(port);
try {
  const { cookies } = await cdp.send("Network.getAllCookies");
  const mine = cookies.filter((c) => forSite(c.domain, host));
  const here = await cdp.evaluate("({ origin: location.origin, items: Object.entries(localStorage) })");
  const origins = forSite(new URL(here.origin).hostname, host) ? [{ origin: here.origin, localStorage: here.items.map(([name, value]) => ({ name, value })) }] : [];
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ app: key, url, saved: new Date().toISOString(), cookies: mine, origins }, null, 1), { mode: 0o600 });
  console.log(`Saved ${mine.length} cookie(s) and ${origins[0]?.localStorage.length || 0} local storage item(s) to ${out}.`);
  console.log("This file IS a signed-in session: keep it like a password, copy it only to the bot's server, and delete your copy afterwards.");
} finally {
  await cdp.send("Browser.close").catch(() => {});
  cdp.close();
  await sleep(1500);
  child.kill();
  rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
