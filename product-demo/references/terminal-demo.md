# A command-line product

Read this when the product is used from a terminal: a command-line tool, an installer, a
library's setup steps. A screen recording of a real terminal shows the person's own paths,
prompt and slow waits, and comes out different every run. Instead the session is written
down and played back on a page that looks like a terminal; the recorder films it like
any other page. Nothing is run.

1. Write the session, from the product's real documentation or the person's own run.
   Never invent output: copy what the command really prints, shortened to the lines that
   matter.
   ```json
   { "title": "acme: getting started", "prompt": "$", "theme": "dark",
     "commands": [
       { "run": "npm install -g acme", "output": ["added 38 packages in 3s", "+ acme is ready"], "ms": 900 },
       { "run": "acme build", "output": ["Building 1 page ...", "+ built in 0.4s", "# output in dist"], "ms": 800 } ] }
   ```
   A line starting `+ ` prints green, `! ` red, `# ` dim (the mark is not shown). `ms` is
   how long its output takes to print. A command is 70 characters at most and its output
   40 lines at most. `theme` is `dark` or `light`; `accent` colours the prompt.
2. Build the page beside the shot list:
   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/terminal.mjs" "<folder>/terminal-session.json" --out "<folder>/terminal.html"
   ```
   It prints the targets for each command.
3. Write the shot list with `"url": "terminal.html"` and `"ready": "css=#prompt"`. For
   each command: a `type` step with no target and the command as `text`, a `key` step
   with `Enter`, then `wait` for `css=#prompt` (it comes back when the output has
   finished; after the last command `css=#done` appears too). Then point the camera at
   what matters: `css=#cmd-2` (the second command), `css=#out-2` (its output) or
   `css=#step-2` (both), and back out with `"wide": true`.
4. Everything else is as for any demo: cover, sections, narration, captions, the gate.
   A full example is `selftest/terminal.json` with `selftest/terminal-session.json`.

Keep secrets out of the session: no real keys, tokens, hostnames or paths from the
person's machine. Use placeholders that look like what they stand for (`sk-...`,
`~/my-site`).
