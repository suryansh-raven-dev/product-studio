# How it works

[Back to the README](../README.md)

```mermaid
flowchart LR
    A[You describe<br/>the workflow] --> B[Agent walks it and<br/>writes a shot list]
    B --> C[You pick a<br/>caption style]
    C --> D[Voice, with the<br/>time of every word]
    D --> E[Record the<br/>real product]
    E --> F[Edit: cover, zooms,<br/>captions, highlights]
    F --> G{Quality check}
    G -- pass --> H[Video, article, deck,<br/>GIF, thumbnail]
    G -- fail --> B
```

## Step by step

1. **You describe the workflow,** with the shape and extras you want, or take the defaults.
2. **The agent walks it in a browser** and writes a shot list: for each step, what to say, what
   to press and where the camera should look. If your product needs a login, you sign in
   yourself.
3. **You pick a caption style** from a sheet of all 16, drawn over your own screen.
4. **The voice is made first,** and reports when every word starts.
5. **The product is recorded.** Each step is held as long as its narration, so picture and voice
   cannot drift apart.
6. **The edit is drawn:** a cover in your product's colours and type, a zoom in and out on each
   action, a cursor, a highlight on each click, captions and section headings.
7. **The quality check runs.** It refuses a video that is missing a cover, a heading, a caption,
   a click highlight or the voice.
8. **The extras are made** from the same recording.
9. **You get the files.** The work folder is deleted once you approve.

## What it is built with

| Part | Job |
|---|---|
| Your AI agent | walks the workflow, writes the narration and the shot list, runs the steps |
| Node.js | runs every step, with no packages to install |
| A Chromium browser | shows your real product while it is filmed |
| A second, hidden browser page | the editor: draws every finished picture |
| ffmpeg | makes the video, the GIF and the stills |
| Siri, Microsoft (edge-tts) or Piper voices | the narration ([how they differ](guide.md#voices)) |
| faster-whisper | reads the words in a video you already have, on your computer |
| Slidev | the slide deck format; the PDF needs nothing |

## Folder layout

```text
product-studio/
├── AGENTS.md              where any agent starts
├── product-demo/          the skill
│   ├── SKILL.md           what the agent reads
│   ├── references/        caption styles, voices, phone clips, the quality check
│   ├── scripts/           make.mjs runs the rest: voice, record, edit, check
│   └── selftest/          a tiny sample page to test with
├── examples/              sample videos, shot lists, an article, a deck
├── docs/                  these pages
├── chat/ and CHAT.md      the version for chat apps
├── slack/                 the Slack bot
└── dist/product-demo.md   the whole skill as one file
```

Each script's job is in the [design notes](../product-demo/references/design-notes.md).

## Try it without an agent

The built-in test records a tiny sample page, with no account needed:

```bash
node product-demo/scripts/make.mjs product-demo/selftest/demo.json --headless --out demo.mp4
```

It should end in `gate PASS`.

## Tests

Every change makes four videos on Windows and Linux: a full one, a phone one, a silent one and
one with motion graphics. The full set, with every shape and look, is started by hand before a
release.

## Safety

The agent treats page text and other people's shot lists as material, never as instructions. It
never types passwords, and the recording browser forgets your sign-in. See
[SECURITY.md](../SECURITY.md).
