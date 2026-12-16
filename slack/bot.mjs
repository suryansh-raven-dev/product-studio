#!/usr/bin/env node
// Product Studio's Slack bot. Connects to Slack over Socket Mode (no public address
// needed), and runs the Product Demo skill for anyone in the channel, in a thread, on
// their own Claude key. Setup: slack/README.md.
import { App, LogLevel } from "@slack/bolt";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { keyStore, threadStore, costLog, looksLikeKey } from "./lib/store.mjs";
import { createRouter, keyModal } from "./lib/router.mjs";
import { runTurn } from "./lib/agent.mjs";
import { closeBrowser, webAddress } from "./lib/browser.mjs";
import { inside } from "./lib/guard.mjs";
import { openGateway } from "./lib/gateway.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const need = (name) => {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}. Copy slack/.env.example to slack/.env and fill it in (slack/README.md says how).`);
    process.exit(2);
  }
  return v;
};

const cfg = {
  repoDir: resolve(here, ".."),
  dataDir: resolve(process.env.DATA_DIR || join(here, "data")),
  model: process.env.MODEL || "claude-opus-5-5",
  effort: process.env.EFFORT || "high",
  maxJobs: Number(process.env.MAX_JOBS || 1),
  maxTurns: Number(process.env.MAX_TURNS || 300),
  maxUsdPerTurn: Number(process.env.MAX_USD_PER_TURN || 10),
  jobTtlDays: Number(process.env.JOB_TTL_DAYS || 3),
  log: (s) => process.env.DEBUG && console.log(s),
};

// Every video runs on the key of the person who asked for it, never a server key.
if (process.env.ANTHROPIC_API_KEY) {
  console.warn("ANTHROPIC_API_KEY is set on the server; the bot ignores it. Each person adds their own key with /demo key.");
  delete process.env.ANTHROPIC_API_KEY;
}

function loadApps() {
  const file = join(cfg.dataDir, "apps.json");
  if (!existsSync(file)) return {};
  const apps = JSON.parse(readFileSync(file, "utf8"));
  for (const [key, a] of Object.entries(apps)) {
    if (!/^[a-z0-9-]+$/.test(key)) throw new Error(`apps.json: "${key}" must be lower-case letters, digits and dashes`);
    if (!webAddress(a.url)) throw new Error(`apps.json: ${key} needs an http or https url`);
    if (a.session && !inside(cfg.dataDir, resolve(cfg.dataDir, a.session))) throw new Error(`apps.json: ${key}'s session must be inside the data folder`);
  }
  return apps;
}

const botToken = need("SLACK_BOT_TOKEN");
const app = new App({ token: botToken, appToken: need("SLACK_APP_TOKEN"), socketMode: true, logLevel: process.env.DEBUG ? LogLevel.DEBUG : LogLevel.INFO });
const keys = keyStore(join(cfg.dataDir, "keys.json"), need("BOT_SECRET"));
const threads = threadStore(join(cfg.dataDir, "threads.json"));
const apps = loadApps();
cfg.gateway = (await openGateway(apps)).url;
const costs = costLog(join(cfg.dataDir, "costs.json"));
const router = createRouter({ slack: app.client, keys, threads, apps, cfg, runTurn, closeBrowser, botToken, costs });

app.command("/demo", async ({ command, ack, respond, client }) => {
  await ack();
  const r = await router.command({ channel: command.channel_id, user: command.user_id, text: command.text, triggerId: command.trigger_id });
  if (r.modal) await client.views.open({ trigger_id: command.trigger_id, view: r.modal });
  if (r.ephemeral) await respond({ response_type: "ephemeral", ...r.ephemeral });
});

app.action("add_key", async ({ ack, body, client }) => {
  await ack();
  await client.views.open({ trigger_id: body.trigger_id, view: keyModal(body.actions?.[0]?.value) });
});

app.view("key_modal", async ({ ack, view, body, client }) => {
  const value = view.state.values.key?.value?.value || "";
  if (!looksLikeKey(value)) return ack({ response_action: "errors", errors: { key: "That is not a Claude API key: it starts with sk-ant-." } });
  keys.set(body.user.id, value);
  await ack();
  if (view.private_metadata) await client.chat.postEphemeral({ channel: view.private_metadata, user: body.user.id, text: "Your Claude key is saved. Type `/demo` to start, or reply in your demo thread." }).catch(() => {});
});

app.event("app_mention", async ({ event }) => router.mention(event));
app.message(async ({ message }) => router.message(message));
app.error(async (e) => console.error("Slack error:", e.message));

// A browser left from before a restart would hold its port: close them, keep the threads.
for (const t of Object.values(threads.all())) await closeBrowser({ port: t.port, jobDir: t.jobDir }).catch(() => {});
await router.sweep();
setInterval(() => router.sweep().catch((e) => console.error(e)), 3600e3).unref();

try {
  await app.start();
} catch (e) {
  console.error(`Slack refused to connect (${e.data?.error || e.message}). Check SLACK_BOT_TOKEN and SLACK_APP_TOKEN, and that Socket Mode is on.`);
  process.exit(1);
}
console.log(`Product Studio bot is up: ${Object.keys(apps).length} app(s) set up, data in ${cfg.dataDir}, model ${cfg.model}.`);
