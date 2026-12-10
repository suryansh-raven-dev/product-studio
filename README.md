# Product Studio

Skills that let a coding agent make product media: narrated demo videos, walkthroughs
and the like, recorded from the real product. They work in Claude Code and any agent that
reads `SKILL.md` files. Each folder is one skill and stands alone: its instructions, the
scripts it runs, and notes it opens only when needed.

| Skill | What it does |
|---|---|
| [product-demo](product-demo/SKILL.md) | Records a narrated demo video of any web product: cover slide, section headings, zoom in and out, captions in sixteen styles in sync with a natural voice, and a highlight on every click. macOS, Windows and Linux. |

## Product Demo

A skill that lets a coding agent record narrated demo videos of your product. Describe a
workflow, and it films the real app and returns a finished clip.

Every video has:

- A cover slide in your product's own look
- Section headings, so viewers know what they're watching
- Zoom in on each action, and back out
- A natural voiceover with captions in sync, in 16 styles
- A highlight on every click

A built-in quality check refuses to deliver a clip that misses any of these.

Three clips made by the skill, with sound, recorded from the small sample app in
[`examples/harbor`](examples/harbor). Each has its shot list beside it.

**Create A Task** (wide): a form, a validation message, a dropdown, a confirmation, a closing slide.

https://github.com/user-attachments/assets/72a36ea1-73fa-479f-9b8f-435f00577787

**Review Blocked Work** (square): a menu, scrolling, a side panel with tabs, word-by-word captions.

https://github.com/user-attachments/assets/160806a6-2be6-4175-a9ea-bf8a3399f636

**Search By Keyboard** (vertical): keyboard shortcuts shown as keycaps, dark mode.

https://github.com/user-attachments/assets/42a8f971-0531-413e-9e35-a5f824715324

| Clip | Shape | Files |
|---|---|---|
| Create A Task | wide | [clip](examples/harbor/clips/create-a-task.mp4), [shot list](examples/harbor/create-a-task.json) |
| Review Blocked Work | square | [clip](examples/harbor/clips/filter-and-review.mp4), [shot list](examples/harbor/filter-and-review.json) |
| Search By Keyboard | vertical | [clip](examples/harbor/clips/shortcuts-in-dark-mode.mp4), [shot list](examples/harbor/shortcuts-in-dark-mode.json) |

### Caption styles

All 16 caption styles, one after another, each with its number and name (silent). The
skill shows this sheet for your own product before recording, so you pick by eye.

![The 16 caption styles, played in turn](examples/caption-styles.gif)

Works on macOS, Windows and Linux. No video editor needed. Free and open source (MIT).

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
