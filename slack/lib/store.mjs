// The bot's two small records, kept as JSON files in the data folder:
// - keys: each person's own Claude API key, encrypted (AES-256-GCM) with BOT_SECRET.
//   Every video runs on the key of the person who started it.
// - threads: one entry per demo thread (who started it, its folder, its browser port,
//   its agent session), so a restart carries on where it left off.
import { randomBytes, createCipheriv, createDecipheriv, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

function jsonFile(file) {
  const load = () => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return {};
      throw e;
    }
  };
  const save = (all) => {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(all, null, 1), { mode: 0o600 });
    renameSync(tmp, file);
  };
  return { load, save };
}

/** A Claude API key as the Console issues it. */
export const looksLikeKey = (k) => typeof k === "string" && /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k.trim());

export function keyStore(file, secret) {
  if (!secret || secret.length < 32) throw new Error("BOT_SECRET must be at least 32 characters long.");
  const key = scryptSync(secret, "product-studio-slack-keys", 32);
  const f = jsonFile(file);
  return {
    has: (user) => Boolean(f.load()[user]),
    set(user, apiKey) {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
      c.setAAD(Buffer.from(user));
      const data = Buffer.concat([c.update(apiKey.trim(), "utf8"), c.final()]);
      const all = f.load();
      all[user] = { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64"), saved: new Date().toISOString() };
      f.save(all);
    },
    get(user) {
      const e = f.load()[user];
      if (!e) return null;
      const d = createDecipheriv("aes-256-gcm", key, Buffer.from(e.iv, "base64"), { authTagLength: 16 });
      d.setAAD(Buffer.from(user));
      d.setAuthTag(Buffer.from(e.tag, "base64"));
      return Buffer.concat([d.update(Buffer.from(e.data, "base64")), d.final()]).toString("utf8");
    },
    forget(user) {
      const all = f.load();
      const had = Boolean(all[user]);
      delete all[user];
      f.save(all);
      return had;
    },
  };
}

export const threadKey = (channel, ts) => `${channel}-${ts}`.replace(/[^A-Za-z0-9.-]/g, "_");

export function threadStore(file, { firstPort = 9400 } = {}) {
  const f = jsonFile(file);
  return {
    get: (id) => f.load()[id] || null,
    all: () => f.load(),
    put(id, patch) {
      const all = f.load();
      all[id] = { ...(all[id] || {}), ...patch };
      f.save(all);
      return all[id];
    },
    remove(id) {
      const all = f.load();
      delete all[id];
      f.save(all);
    },
    /** The lowest browser port no open thread is using. */
    freePort() {
      const used = new Set(Object.values(f.load()).map((t) => t.port));
      let p = firstPort;
      while (used.has(p)) p++;
      return p;
    },
  };
}

/** What finished videos cost on their makers' keys: the only honest basis for an estimate. */
export function costLog(file, keep = 50) {
  const f = jsonFile(file);
  return {
    add(usd) {
      if (!(usd > 0)) return;
      const all = f.load();
      all.videos = [...(all.videos || []), Math.round(usd * 100) / 100].slice(-keep);
      f.save(all);
    },
    /** { count, low, typical, high } over the last videos, or null with fewer than three. */
    summary() {
      const v = [...(f.load().videos || [])].sort((a, b) => a - b);
      if (v.length < 3) return null;
      return { count: v.length, low: v[0], typical: v[Math.floor(v.length / 2)], high: v[v.length - 1] };
    },
  };
}
