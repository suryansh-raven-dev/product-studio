import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { makeGuard, words, addressesIn } from "../lib/guard.mjs";
import { mayOpen } from "../lib/browser.mjs";

const repo = resolve(import.meta.dirname, "..", "..");
const job = "/srv/studio/jobs/C1-1700000000.000100";
const check = makeGuard({ jobDir: job, repoDir: repo, port: 9401 });
const make = join(repo, "product-demo", "scripts", "make.mjs");

test("splits commands on spaces, keeping quoted words whole", () => {
  assert.deepEqual(words(`node "a b.mjs" 'c d' e`), ["node", "a b.mjs", "c d", "e"]);
  assert.equal(words(`node "open`), null);
});

test("runs the skill's scripts on this thread's browser, writing inside the thread", () => {
  assert.equal(check("Bash", { command: `node "${make}" ./shots.json --port 9401 --out ./out/demo.mp4 --work ./work/demo` }), null);
  assert.equal(check("Bash", { command: `python3 ${join(repo, "chat", "chat_video.py")} ./plan.json --out ./out/demo.mp4` }), null);
  assert.equal(check("Bash", { command: "ffmpeg -y -ss 3 -i ./out/demo.mp4 -frames:v 1 ./look.jpg" }), null);
  assert.equal(check("Bash", { command: "ls ./out" }), null);
});

test("refuses shells, other programs, other ports and paths outside the thread", () => {
  for (const command of [
    "cat /etc/passwd",
    "env",
    "curl https://example.com",
    `node "${make}" ./s.json --port 9400`,
    `node "${make}" ./s.json --headless`,
    `node "${make}" ./s.json --port 9401 --out /tmp/x.mp4`,
    `node ${join(repo, "product-demo", "scripts", "browser.mjs")} open https://x.test --work .`,
    "node -e process.exit(1)",
    "ls ./out; rm -rf /",
    "ls $HOME",
    "ls ../other-thread",
    "cp ./out/demo.mp4 /srv/studio/keys.json",
    "ffmpeg -i https://evil.test/x.mp4 ./o.mp4",
    "ls ./profile",
    "python3 -c print(1)",
    "ffmpeg -i ./a.mp4 -vf movie=/srv/studio/keys.json ./b.mp4",
    "ffmpeg -f concat -safe 0 -i ./list.txt ./b.mp4",
    `ls ${join(repo, "slack")}`,
  ]) {
    assert.ok(check("Bash", { command }), `should refuse: ${command}`);
  }
});

test("reads the repo and the thread, writes only the thread, never the sign-in", () => {
  assert.equal(check("Read", { file_path: join(repo, "product-demo", "SKILL.md") }), null);
  assert.equal(check("Read", { file_path: "./inputs/clip.mov" }), null);
  assert.ok(check("Read", { file_path: "/srv/studio/keys.json" }));
  assert.ok(check("Read", { file_path: join(repo, "slack", ".env") }), "the bot's own settings");
  assert.ok(check("Read", { file_path: join(repo, "slack", "data", "keys.json") }), "data kept inside the repo");
  assert.ok(check("Read", { file_path: join(repo, ".git", "config") }));
  assert.equal(check("Read", { file_path: join(repo, "CHAT.md") }), null);
  assert.ok(check("Read", { file_path: "./session.json" }));
  assert.ok(check("Read", { file_path: "./profile/Default/Cookies" }));
  assert.equal(check("Write", { file_path: "./shots.json" }), null);
  assert.ok(check("Write", { file_path: join(repo, "product-demo", "SKILL.md") }));
  assert.ok(check("Edit", { file_path: "/etc/hosts" }));
  assert.ok(check("Glob", { pattern: "/srv/studio/**" }));
  assert.ok(check("Glob", { pattern: "../**/*.json" }));
  assert.equal(check("Glob", { pattern: "inputs/*" }), null);
});

test("only the bot's own tools and the listed built-ins exist", () => {
  assert.equal(check("mcp__studio__post_file", {}), null);
  assert.equal(check("TodoWrite", {}), null);
  for (const t of ["WebFetch", "WebSearch", "Task", "mcp__other__thing", "NotebookEdit"]) assert.ok(check(t, {}), t);
});

test("a shot list may only open public pages and the apps an admin set up", () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-guard-"));
  const apps = { staging: { url: "http://10.0.0.5:3000/app" } };
  const guard = makeGuard({ jobDir: dir, repoDir: repo, port: 9401, mayOpen: (u) => mayOpen(u, apps) });
  const run = (spec) => {
    writeFileSync(join(dir, "s.json"), JSON.stringify(spec));
    return guard("Bash", { command: `node "${make}" ./s.json --port 9401 --out ./out/a.mp4` });
  };
  try {
    assert.equal(run({ url: "https://harbor.example/tasks", steps: [{ goto: true, url: "app.html" }] }), null);
    assert.equal(run({ url: "http://10.0.0.5:3000/app/tasks" }), null, "an app an admin listed");
    assert.match(run({ url: "https://ok.example", steps: [{ goto: true, url: "http://169.254.169.254/latest/meta-data/" }] }), /169\.254/);
    assert.match(run({ url: "http://localhost:9400/json" }), /does not open/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.deepEqual(addressesIn({ a: ["//x.test/y", "app.html", { b: "https://z.test" }] }), ["//x.test/y", "https://z.test"]);
});
