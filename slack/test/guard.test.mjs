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

test("runs the tools for an existing video only on files in the thread's folder", () => {
  const scripts = join(repo, "product-demo", "scripts");
  for (const command of [
    `python3 ${join(scripts, "transcribe.py")} ./in/talk.mp4 --out ./talk --model small`,
    `python3 ${join(scripts, "clips.py")} find ./talk/transcript.json --out ./talk --min 20 --max 60`,
    `python3 ${join(scripts, "clips.py")} cut ./in/talk.mp4 ./talk/candidates.json --pick 1,3 --shape 9:16`,
    `python3 ${join(scripts, "dub.py")} make ./in/talk.mp4 ./talk/lines.es.json --voice es-ES-ElviraNeural --out ./out/talk.es.mp4`,
    `node ${join(scripts, "reference.mjs")} ./in/liked.mp4 --out ./ref --transcript ./ref/transcript.json`,
    `node ${join(scripts, "terminal.mjs")} ./terminal-session.json --out ./terminal.html`,
  ]) assert.equal(check("Bash", { command }), null, command);
  for (const command of [
    `python3 ${join(scripts, "narrate_edge.py")} ./a.json ./work`,
    `python3 ${join(scripts, "clips.py")} cut ${join(repo, "examples", "harbor", "app.html")} ./talk/candidates.json --pick 1`,
    `python3 ${join(scripts, "clips.py")} cut ./in/talk.mp4 /srv/studio/jobs/other/candidates.json --pick 1`,
    `python3 ${join(scripts, "transcribe.py")} ./in/talk.mp4 --out /srv/studio/keys`,
    `python3 ${join(scripts, "dub.py")} make ./in/talk.mp4 ./talk/lines.es.json --voice x --font /etc/fonts/a.ttf`,
    `node ${join(scripts, "reference.mjs")} /etc/passwd --out ./ref`,
    `node ${join(scripts, "terminal.mjs")} ./terminal-session.json --out ${join(repo, "product-demo", "terminal.html")}`,
    "uv run --with pillow clips.py find ./t.json --out ./talk",
  ]) assert.notEqual(check("Bash", { command }), null, command);
});

test("ffmpeg may not take filters, commands or playlists from a file", () => {
  for (const command of [
    "ffmpeg -f lavfi -i color=s=600x80 -filter_complex_script g.txt -frames:v 1 ./out.png",
    "ffmpeg -i ./a.mp4 -filter_script:v g.txt ./b.mp4",
    "ffmpeg -i ./a.mp4 -/filter_complex g.txt ./b.mp4",
    "ffmpeg -i ./a.mp4 -vf sendcmd=f=c.txt,drawtext=text=x ./b.mp4",
    "ffmpeg -protocol_whitelist file,http,tcp -i list.m3u8 ./b.mp4",
    "ffmpeg -i list.m3u8 ./b.mp4",
    "ffprobe -f hls list.txt",
  ]) assert.ok(check("Bash", { command }), `should refuse: ${command}`);
  for (const command of [
    "ffmpeg -y -i ./a.mp4 -vf scale=640:-2,fps=12 ./b.gif",
    "ffmpeg -y -i ./a.mp4 -preset medium -crf 20 -pix_fmt yuv420p ./b.mp4",
    "ffprobe -v error -show_entries format=duration ./a.mp4",
  ]) assert.equal(check("Bash", { command }), null, command);
});
