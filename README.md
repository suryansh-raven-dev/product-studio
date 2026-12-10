# Product Studio

Skills that let a coding agent make product media: narrated demo videos, walkthroughs
and the like, recorded from the real product. They work in Claude Code and any agent that
reads `SKILL.md` files. Each folder is one skill and stands alone: its instructions, the
scripts it runs, and notes it opens only when needed.

| Skill | What it does |
|---|---|
| [product-demo](product-demo/SKILL.md) | Records a narrated demo video of any web product: cover slide, section headings, zoom in and out, captions in sixteen styles in sync with a natural voice, and a highlight on every click. macOS, Windows and Linux. |

## Install a skill

Copy its folder into your skills directory:

- one project: `<project>/.claude/skills/<skill>/`
- every project: `~/.claude/skills/<skill>/`

Then ask for it by name, for example `/product-demo`.

## One file instead of a folder

`dist/<skill>.md` is the same skill packed into a single file. Save it as
`<skills directory>/<skill>/SKILL.md`; its first step unpacks the rest beside it.
Rebuild after changing a skill:

```bash
node tools/build-single.mjs product-demo
```

## Adding a skill

- One folder per skill, named like the skill, with a `SKILL.md` at its top.
- Keep `SKILL.md` short: what the agent must know every time. Put scripts in `scripts/`
  and anything read only sometimes in `references/`, and say in `SKILL.md` when to open it.
- Scripts are run, not read: give each a usage line and clear error messages.
- Give it a self-test that needs no account, and a workflow in `.github/workflows/` that
  runs it on every system the skill claims to support.
- No company, client or personal names anywhere in a skill.

## Licence

MIT. See [LICENSE](LICENSE).
