#!/usr/bin/env node
// The silent cut's stand-in for a voice: the same narration.json and one audio file
// per scene as the real voices write, but the audio is silence and each word is timed
// by its length, at a voice's usual pace. Nothing is sent anywhere, so wording and
// picture can be agreed before the text goes to a voice service.
//   node narrate_silent.mjs <demo.json> <workdir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [specPath, work] = process.argv.slice(2);
if (!specPath || !work) {
  console.error("usage: narrate_silent.mjs <demo.json> <workdir>");
  process.exit(2);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const rate = Number(spec.rate) || 1;
const HZ = 24000;
// A mono 16-bit wav of nothing, this long.
function silence(ms) {
  const data = Buffer.alloc(Math.round((HZ * ms) / 1000) * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(HZ, 24); head.writeUInt32LE(HZ * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
mkdirSync(join(work, "audio"), { recursive: true });
const scenes = spec.scenes.map((s) => {
  let at = 0;
  const words = String(s.say).split(/\s+/).filter(Boolean).map((text) => {
    const word = { text, ms: Math.round(at) };
    at += (110 + [...text].length * 48 + (/[.!?]["')]?$/.test(text) ? 420 : /[,;:]$/.test(text) ? 200 : 0)) / rate;
    return word;
  });
  const ms = Math.round(at);
  writeFileSync(join(work, "audio", `${s.id}.wav`), silence(ms));
  console.log(`${s.id}: ${(ms / 1000).toFixed(1)}s (silent)`);
  return { id: s.id, file: `audio/${s.id}.wav`, ms, words };
});
writeFileSync(join(work, "narration.json"), JSON.stringify({ voice: "silent", voiceName: "none yet", scenes }, null, 2));
