#!/usr/bin/env node
// Opens (or closes) the recording browser: a visible Chromium window with its
// own empty profile. The person signs in to the product there, once; record.mjs
// then drives that window. Their everyday browser and its sessions are never touched.
//   node browser.mjs open <url> --work <dir> [--port 9333]
//   node browser.mjs close [--port 9333]
import { join } from "node:path";
import { launch, connect, parseArgs } from "./lib/cdp.mjs";

const args = parseArgs(process.argv.slice(2));
const port = Number(args.port || 9333);
const [cmd, url] = args._;

if (cmd === "open") {
  if (!url || !args.work) throw new Error("usage: browser.mjs open <url> --work <dir> [--port 9333]");
  await launch({ port, profile: join(args.work, "profile"), url, detached: true, size: { width: 1480, height: 1000 } });
  console.log(`Recording browser open on port ${port}. Sign in there, then run record.mjs --port ${port}.`);
} else if (cmd === "close") {
  const cdp = await connect(port);
  await cdp.send("Browser.close").catch(() => {});
  console.log("Recording browser closed.");
} else {
  console.error("usage: browser.mjs open <url> --work <dir> | browser.mjs close");
  process.exit(2);
}
