// Files people drop into a demo thread: their own screen recordings, clips, screenshots,
// a logo, a voice or music track, or a shot list. Each is saved into the thread's
// "inputs" folder under a safe name. The bot's Slack token is only ever sent to Slack.
import { createWriteStream, existsSync, mkdirSync, statSync, rmSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const KINDS = {
  recording: [".mp4", ".mov", ".webm", ".mkv", ".m4v"],
  image: [".png", ".jpg", ".jpeg", ".webp", ".gif"],
  logo: [".svg"],
  sound: [".mp3", ".wav", ".m4a", ".aac", ".ogg"],
  "shot list": [".json"],
};
const LIMIT_MB = { recording: 1024, image: 25, logo: 2, sound: 100, "shot list": 1 };

export function kindOf(name) {
  const ext = extname(String(name)).toLowerCase();
  return Object.keys(KINDS).find((k) => KINDS[k].includes(ext)) || null;
}

/** A file name that is safe on disk and not already taken in dir. */
export function safeName(name, dir) {
  const ext = extname(String(name)).toLowerCase();
  let stem = basename(String(name), extname(String(name))).normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60) || "file";
  let candidate = `${stem}${ext}`;
  for (let i = 2; existsSync(join(dir, candidate)); i++) candidate = `${stem}-${i}${ext}`;
  return candidate;
}

export function isSlackFileUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "slack.com" || u.hostname.endsWith(".slack.com"));
  } catch {
    return false;
  }
}

/**
 * Downloads one Slack file into dir. Resolves { path, name, kind, mb }, or rejects with
 * a reason the bot can say to the person.
 */
export async function takeFile(file, { dir, token, fetchImpl = fetch }) {
  const kind = kindOf(file.name);
  if (!kind) throw new Error(`${file.name}: I can use recordings, images, a logo (svg), sound and shot lists (json), not this kind of file`);
  const mb = (file.size || 0) / 1e6;
  if (mb > LIMIT_MB[kind]) throw new Error(`${file.name}: a ${kind} can be at most ${LIMIT_MB[kind]} MB`);
  const url = file.url_private_download || file.url_private;
  if (!isSlackFileUrl(url)) throw new Error(`${file.name}: not a Slack file`);
  mkdirSync(dir, { recursive: true });
  const name = safeName(file.name, dir);
  const path = join(dir, name);
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, redirect: "follow" });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || type.startsWith("text/html")) throw new Error(`${file.name}: Slack would not hand the file over (does the app have files:read?)`);
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(path));
  } catch (e) {
    rmSync(path, { force: true });
    throw new Error(`${file.name}: the download broke off (${e.message})`);
  }
  return { path, name, kind, mb: statSync(path).size / 1e6 };
}
