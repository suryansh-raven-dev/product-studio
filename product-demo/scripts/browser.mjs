#!/usr/bin/env node
// Opens (or closes) the recording browser: a visible Chromium window with its
// own empty profile. The person signs in to the product there, once; record.mjs
// then drives that window. Their everyday browser and its sessions are never touched.
//   node browser.mjs open <url> --work <dir> [--port 9333]
//   node browser.mjs close --work <dir> [--port 9333]   also forgets the sign-in
import { join } from "node:path";
import { rmSync } from "node:fs";
import { launch, connect, parseArgs, sleep } from "./lib/cdp.mjs";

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
  // The profile holds the person's signed-in session: it goes with the window.
  if (args.work) {
    await sleep(1500);
    try {
      rmSync(join(args.work, "profile"), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
      console.log("Recording browser closed; its sign-in is forgotten.");
    } catch {
      console.warn(`Recording browser closed, but ${join(args.work, "profile")} could not be removed: delete it by hand (it holds the sign-in).`);
    }
  } else console.log(`Recording browser closed. Its sign-in stays in the work folder's "profile" until you run make.mjs --clean or close with --work.`);
} else {
  console.error("usage: browser.mjs open <url> --work <dir> | browser.mjs close --work <dir>");
  process.exit(2);
}
