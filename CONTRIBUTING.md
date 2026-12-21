# Contributing

Fixes, new skills and reports of clips that came out wrong are all welcome.

## Reporting a problem

Open an issue with the "A clip failed or looked wrong" form. The most useful things to
attach are the lines the run printed (above all the `gate` lines) and, when you can share
it, the shot list. Leave out anything private: narration text, product names, screenshots
of real data.

## Changing a skill

1. Run its self-test before and after your change (no account needed):

   ```bash
   node product-demo/scripts/make.mjs product-demo/selftest/demo.json --headless --out demo.mp4
   ```

   It must end in `gate PASS`. Watch the clip too: the gate checks rules, not taste.
2. Rebuild the single-file copy, or the tests fail:

   ```bash
   node tools/build-single.mjs product-demo
   ```

3. Open a pull request. Changes reach `main` only through a pull request whose Windows
   and Linux tests have passed; nobody can push to `main` directly, force-push or delete it.

## Releasing

Installed copies update only when the version changes, so every release:

1. When the release changes how clips are drawn or recorded, start the full set of test videos
   (about 40 minutes; pull requests make only four):

   ```bash
   gh workflow run product-demo --ref <branch>
   ```

2. Raise `version` in `.claude-plugin/marketplace.json` and add its notes to
   `CHANGELOG.md`, in the same commit as the change.
3. Once the Windows and Linux tests pass, publish a GitHub release tagged `v<version>`
   with `dist/product-demo.md` attached. People watching releases are notified, and
   anyone with auto-update on gets it the next time Claude Code starts.

## Adding a skill

- One folder per skill, named like the skill, with a `SKILL.md` at its top.
- Keep `SKILL.md` short: what the agent must know every time. Put scripts in `scripts/`
  and anything read only sometimes in `references/`, and say in `SKILL.md` when to open it.
- Scripts are run, not read: give each a usage line and clear error messages.
- Give it a self-test that needs no account, and a workflow in `.github/workflows/` that
  runs it on every system the skill claims to support.
- Add it to `.claude-plugin/marketplace.json` and to the table in the README.
- No company, client or personal names anywhere in a skill.
