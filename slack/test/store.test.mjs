import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keyStore, threadStore, looksLikeKey, threadKey } from "../lib/store.mjs";

const dir = mkdtempSync(join(tmpdir(), "studio-store-"));
const SECRET = "x".repeat(40);
const KEY = "sk-ant-api03-" + "A".repeat(40);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("keys are stored encrypted, per person, and can be removed", () => {
  const keys = keyStore(join(dir, "keys.json"), SECRET);
  keys.set("U1", KEY);
  assert.equal(keys.get("U1"), KEY);
  assert.equal(keys.has("U2"), false);
  const raw = readFileSync(join(dir, "keys.json"), "utf8");
  assert.ok(!raw.includes(KEY) && !raw.includes("sk-ant"));
  assert.equal(statSync(join(dir, "keys.json")).mode & 0o777, 0o600);
  assert.equal(keys.forget("U1"), true);
  assert.equal(keys.get("U1"), null);
});

test("a key cannot be read with another secret or moved to another person", () => {
  const keys = keyStore(join(dir, "k2.json"), SECRET);
  keys.set("U1", KEY);
  assert.throws(() => keyStore(join(dir, "k2.json"), "y".repeat(40)).get("U1"));
  const all = JSON.parse(readFileSync(join(dir, "k2.json"), "utf8"));
  all.U9 = all.U1;
  writeFileSync(join(dir, "k2.json"), JSON.stringify(all));
  assert.throws(() => keys.get("U9"));
});

test("a short secret is refused", () => {
  assert.throws(() => keyStore(join(dir, "k3.json"), "short"));
});

test("recognises a Claude key", () => {
  assert.ok(looksLikeKey(KEY));
  assert.ok(!looksLikeKey("sk-proj-abc"));
  assert.ok(!looksLikeKey("hello"));
});

test("threads get their own browser port and survive a reload", () => {
  const file = join(dir, "threads.json");
  const a = threadStore(file);
  const id = threadKey("C1", "1700.0001");
  a.put(id, { port: a.freePort(), owner: "U1" });
  a.put("other", { port: a.freePort() });
  assert.deepEqual([a.get(id).port, a.get("other").port], [9400, 9401]);
  assert.equal(threadStore(file).get(id).owner, "U1");
  a.remove(id);
  assert.equal(a.freePort(), 9400);
});
