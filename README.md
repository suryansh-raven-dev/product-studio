# Product Studio

Describe a workflow in your product, and get back a finished demo: a narrated video, a
help article, a slide deck, a GIF and a thumbnail, all from one recording of the real
product. No video editor, no screen recorder, no voice actor.

![A demo made by Product Studio: sending a request in Hoppscotch](examples/hoppscotch/send-a-request.gif)

*Made from one sentence: "Show how to send a request." The full clip, with voice, is
[below](#what-it-makes).*

**One recording, three shapes.** Wide for YouTube, docs and decks (1920x1080), square for
LinkedIn, vertical for Reels and Shorts.

| Wide | Square | Vertical |
|:---:|:---:|:---:|
| <img src="examples/stills/wide.jpg" alt="A wide clip in the launch look" height="250"> | <img src="examples/stills/square.jpg" alt="A square clip" height="250"> | <img src="examples/stills/vertical.jpg" alt="A vertical clip" height="250"> |

**And the rest of the post, from the same recording:** a
[help article](examples/hoppscotch/guide/guide.md), a
[slide deck](examples/harbor/create-a-task-deck/deck.pdf), a
[GIF](examples/hoppscotch/send-a-request.gif) and a thumbnail.

It is free and open source, and it runs on your own computer: no account, no API key, no
subscription. It works through an AI coding agent (Claude Code, Codex, Cursor, Gemini CLI
or any agent that can run commands on your computer). Today it holds one skill,
**Product Demo**.

## What it makes

Clips made by the skill, with sound.

**On a real product:** sending a request in [Hoppscotch](https://hoppscotch.io), the
open-source API tool, recorded on the live site. The same run also wrote this
[help article](examples/hoppscotch/guide/guide.md) and this
[GIF](examples/hoppscotch/send-a-request.gif). [Shot list](examples/hoppscotch/send-a-request.json).
Hoppscotch is not affiliated with this project.

https://github.com/user-attachments/assets/982d2a04-2207-443b-bd68-e8e8e5f59e2e

**With motion graphics:** creating a task in the sample app that ships with this
repository. A logo sting, a labelled ring, a before and after, a spotlight, a success
tick, a counting number and a few large words, inside a browser window bar with a
progress line. [Clip with sound](examples/harbor/clips/motion-graphics.mp4).
[Shot list](examples/harbor/motion-graphics.json).

![Motion graphics in a demo: a callout, a before and after, a spotlight, a tick, a number and a claim](examples/harbor/clips/motion-graphics.gif)

**Square, for social feeds:** finding an article on [Wikipedia](https://www.wikipedia.org),
recorded on the live site, then jumping to a section and switching to dark. The same run
also wrote this [help article](examples/wikipedia/guide/guide.md) and this
[GIF](examples/wikipedia/find-an-article.gif). [Shot list](examples/wikipedia/find-an-article.json).
The page shown is the article
"[Water cycle](https://en.wikipedia.org/wiki/Water_cycle)" by Wikipedia contributors,
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Wikipedia is a trademark
of the Wikimedia Foundation, which is not affiliated with this project.

https://github.com/user-attachments/assets/bb21147d-04d4-4937-94eb-1d4ed85cbef7

**On a small sample app**, to show the three shapes and more kinds of interaction:

**Create A Task** (wide): a form, a validation message, a dropdown, a confirmation, a closing slide. [Shot list](examples/harbor/create-a-task.json).

https://github.com/user-attachments/assets/d2d2ec99-7b50-4d91-a2f3-2651d113bfb2

**Review Blocked Work** (square): a menu, scrolling, a side panel with tabs, word-by-word captions. [Shot list](examples/harbor/filter-and-review.json).

https://github.com/user-attachments/assets/8ca98a66-b64c-4792-bb4a-db0295967c7f

**Search By Keyboard** (vertical): keyboard shortcuts shown as keycaps, dark mode. [Shot list](examples/harbor/shortcuts-in-dark-mode.json).

https://github.com/user-attachments/assets/5989fc2c-57e2-42cb-b35f-73fa69794d5e

## Start in two minutes

**Never used a coding agent?** Install one (Claude Code, Codex, Cursor and Gemini CLI all
work), open it in any empty folder, and paste this, with your own workflow and address:

> Clone https://github.com/suryansh-raven-dev/product-studio and follow its AGENTS.md.
> Make a vertical demo, for Reels, of how to create a task at https://my-product.example.

The agent fetches the skill, tells you if anything is missing on your computer and how to
install it, opens your product, and comes back with the files. If your product needs a
login, it opens a browser window and you sign in there yourself.

**Claude Code**

```
/plugin marketplace add suryansh-raven-dev/product-studio
```

```
/plugin install product-demo@product-studio
```

**Any other agent** (Codex, Cursor, Gemini CLI, Copilot, Windsurf and the like)

```bash
git clone https://github.com/suryansh-raven-dev/product-studio
```

Open the cloned folder in your agent and ask for a demo. The agent reads
[AGENTS.md](AGENTS.md), which sends it to the skill's instructions.

Then say what you want, in plain words:

> Make a demo of how to create a task in my app. Square, for LinkedIn, with a GIF and a
> help article too.

The agent walks the workflow, shows you the caption styles on your own screen so you pick
by eye, records, and hands back the files. You need a Chromium browser (Chrome, Edge or
Brave), Node 22 and ffmpeg; the skill checks for them and says what is missing
([how to install them](#install-what-it-needs)).

## Use it in a chat app (ChatGPT, Claude, Gemini)

A lighter mode, with no coding tools. A chat app cannot open your product, so you record
the screen yourself and the assistant polishes it:

1. Paste this repository's link.
2. Drop a screen recording of the workflow.
3. Say what it shows: "This is how to create a task. Make it a tidy demo with captions."

The assistant follows [CHAT.md](CHAT.md) and edits the recording with one small script,
[chat/chat_video.py](chat/chat_video.py): a cover card, trimmed steps, zooms, headings,
captions and a closing card. If the assistant says it cannot fetch the script, download
that one file and drop it in the chat too.

Chat mode has no generated voice, click highlights, help article or slide deck; those
need the full skill below. It runs on a computer and in this repository's tests; inside
the three chat apps it depends on what each app's sandbox allows, and Gemini's is the
most limited.

## Use it from Slack

For a team: a bot on a small cloud server, so anyone in a channel can get a video
without installing anything. Type `/demo how to create a task`. The bot opens a thread,
asks what it needs, records the app and posts the video there. Or drop a recording, clips
or screenshots you already have, and it polishes those. Each person's videos run on their
own Claude key, added once in a private form; the bot says what videos have cost so far
before it starts, and what each step used. Apps behind a sign-in are set up once by an
admin with a demo account, so nobody types a password into Slack. Setup and safety:
[slack/README.md](slack/README.md).

## Already have a video?

The same skill works on a video you already have, on your own machine:

- **Short clips from a long recording.** A webinar or a demo call goes in; it reads the
  words, suggests stretches that start and end cleanly, and cuts the ones you pick into
  vertical, square or wide clips with captions.
- **Dub it into another language.** It reads the words, you (or the agent) translate
  them, and a new voice speaks each line where the original was said, with translated
  subtitles.
- **Make one like this.** Give it a video you like: it measures the pacing (how often it
  cuts, when the first word comes, how it opens) so your new demo can follow the same
  structure, never the same words or pictures.

Reading the words runs offline (Whisper, through faster-whisper). How each works:
[product-demo/references/existing-video.md](product-demo/references/existing-video.md).

## Contents

0. [What it makes](#what-it-makes)
1. [Start in two minutes](#start-in-two-minutes)
2. [Use it in a chat app](#use-it-in-a-chat-app-chatgpt-claude-gemini), or [from Slack](#use-it-from-slack), or on [a video you already have](#already-have-a-video)
3. [What you get](#what-you-get)
4. [What it is built with](#what-it-is-built-with)
5. [How it is put together](#how-it-is-put-together)
6. [Folder layout](#folder-layout)
7. [How it works, step by step](#how-it-works-step-by-step)
8. [Install what it needs](#install-what-it-needs)
9. [Things you can ask for](#things-you-can-ask-for)
10. [What you get back](#what-you-get-back)
11. [When something goes wrong](#when-something-goes-wrong)
12. [What people use it for](#what-people-use-it-for)
13. [What it cannot do yet](#what-it-cannot-do-yet)
14. [For the technically minded](#for-the-technically-minded)

## What you get

- **A narrated video** with a cover slide in your product's own colours, type and logo;
  section headings; a zoom in on each action and back out; a natural voice with captions
  in sync; a highlight on every click; keys shown as keycaps; an optional closing slide.
- **Three shapes:** wide for docs, decks and video sites (1920x1080), square and vertical
  for social feeds, with the product filling the frame in each.
- **Phone clips:** the product at a phone's size inside a drawn phone, with taps, swipes and
  a fingertip in place of the pointer.
- **A help article** from the same recording: the steps as text, one picture per press
  with the pressed control outlined.
- **A GIF** for a README, a chat message or a release note, and **a thumbnail**.
- **Background music, when you ask for it.** Your own track, or one found in free
  libraries with no account or key: Jamendo and Freesound (through Openverse), Wikimedia
  Commons and Free Music Archive (the Internet Archive's copy). It plays quietly under
  the voice, dips while the voice speaks, and its credit is written beside the video.
- **Two looks.** `plain` shows the screen as it is. `launch` makes a launch film: the
  product as a floating card on a backdrop in its own colour, a title card before each
  part, blur dissolves in place of cuts ([the style](product-demo/references/looks/launch.md),
  [sample clip](examples/wikipedia/explore-an-article.mp4),
  [its shot list](examples/wikipedia/explore-an-article.json)).
- **Motion graphics, when you ask for them.** A labelled ring around a control, a
  spotlight, a few large words, a number that counts up, a before and after, a success
  tick, a browser window bar, a progress line and a logo sting, all drawn in your
  product's own colour ([the list](product-demo/references/motion-graphics.md),
  [sample clip](examples/harbor/clips/motion-graphics.mp4)). Camera moves carry motion
  blur.
- **A slide deck** to present at your own pace: one slide per step with a looping cut of
  that moment, your narration as speaker notes, and a PDF copy to send
  ([sample PDF](examples/harbor/create-a-task-deck/deck.pdf),
  [its slides](examples/harbor/create-a-task-deck/slides.md)).
- **Other languages** from the same steps, each with its own voice and timing.
- **A quality check** that refuses to deliver a clip that misses any of the above.

Works on macOS, Windows and Linux. Free and open source (MIT).

### Caption styles

All 16 caption styles, one after another, each with its number and name (silent).

![The 16 caption styles, played in turn](examples/caption-styles.gif)

## What it is built with

| Part | Job |
|---|---|
| The agent (the skill) | walks your workflow, writes the narration and the shot list, runs the steps |
| Node.js | runs every step; no packages to install |
| A Chromium browser | shows your real product and is driven and filmed through its developer connection |
| A second, hidden browser page | the editor: draws the cover, camera moves, cursor, click highlights and captions on every frame |
| ffmpeg | encodes the video, the GIF and the stills |
| A Mac's Siri voices | narration made on the computer |
| edge-tts (through `uv`) | free neural voices on Windows and Linux, and for other languages |
| Piper (through `uv`) | a free voice that runs offline, on any system |
| faster-whisper (through `uv`) | reads the words out of a video you already have, offline |
| Slidev | the slide deck format (only if you present from the deck itself; the PDF needs nothing) |

## How it is put together

```mermaid
flowchart LR
    A[You: the workflow<br/>to show] --> B[Agent walks it<br/>and writes a shot list]
    B --> C[You pick a<br/>caption style]
    C --> D[Voice: audio +<br/>word timings]
    D --> E[Record: the real product,<br/>each step as long as its voice]
    E --> F[Edit: cover, zooms, cursor,<br/>highlights, captions]
    F --> G{Quality check}
    G -- pass --> H[Video]
    H --> I[Help article, deck,<br/>GIF, thumbnail]
    G -- fail --> B
```

## Folder layout

```text
product-studio/
├── README.md
├── AGENTS.md                         where any agent starts
├── .claude-plugin/marketplace.json   how Claude Code installs it
├── product-demo/                     the skill
│   ├── SKILL.md                      what the agent reads
│   ├── references/                   caption styles, voices, the checks, the launch look
│   ├── scripts/
│   │   ├── make.mjs                  runs everything below, in order
│   │   ├── record.mjs                drives and films the product
│   │   ├── compose.mjs               the edit: every finished frame
│   │   ├── check.mjs                 the quality check
│   │   ├── guide.mjs, deck.mjs       the help article and the slide deck
│   │   ├── styles.mjs                the caption style sheet you pick from
│   │   ├── browser.mjs               opens the recording browser for sign-in
│   │   ├── terminal.mjs              a terminal page for command-line demos
│   │   ├── transcribe.py             reads the words out of a video
│   │   ├── clips.py, dub.py          short clips, and a dub into another language
│   │   ├── reference.mjs             measures a video you like
│   │   └── narrate.swift, narrate_edge.py, narrate_piper.py   the voices
│   └── selftest/                     a tiny sample page and its shot lists
├── examples/                         sample clips, shot lists, a guide, a deck
├── CHAT.md                           what an assistant in a chat app reads
├── chat/chat_video.py                the chat engine: one Python file
├── slack/                            the Slack bot (setup in slack/README.md)
└── dist/product-demo.md              the whole skill as one file
```

## How it works, step by step

1. **You describe the workflow.** "Show how to create a task in my app." Say the shape
   (wide, square, vertical) and the extras you want, or take the defaults.
2. **The agent walks it in a browser** and writes a shot list: for each step, what to
   say, what to press and where the camera should look. If the product needs a login, it
   opens the recording browser and you sign in there yourself.
3. **You pick a caption style** from a sheet of all 16, drawn over your own screen.
4. **The voice is made first.** Each step is spoken, and the voice reports when every
   word starts.
5. **The product is recorded.** Each step is held exactly as long as its narration, so
   picture and voice cannot drift. Every press and key is noted with its position.
6. **The edit is drawn.** A cover in your product's own colours and type, a zoom in on
   each action and back out, a drawn cursor, a highlight on each press, captions on the
   voice's word timings, section headings, an optional closing slide.
7. **The quality check runs.** It reads the finished clip and refuses one that is
   missing a cover, a section heading, a caption, a click highlight, or the voice.
8. **The extras are made** from the same recording: help article, slide deck, GIF,
   thumbnail, and each other language.
9. **You get the files.** The work folder is deleted once you approve.

## Install what it needs

| Need | macOS | Windows | Linux (Debian, Ubuntu) |
|---|---|---|---|
| Node.js 22+ | `brew install node` | `winget install OpenJS.NodeJS` | from [nodejs.org](https://nodejs.org) |
| ffmpeg | `brew install ffmpeg` | `winget install ffmpeg` | `sudo apt install ffmpeg` |
| Chrome, Edge, Brave or Chromium | `brew install --cask google-chrome` (Safari cannot be used) | Edge is already there | `sudo apt install chromium` |
| Swift (runs the Siri voices) | `xcode-select --install` | not needed | not needed |
| uv (free voices, and the tools for a video you already have) | `brew install uv`, only for other languages, Piper or an existing video | `winget install astral-sh.uv` | see [uv's install page](https://docs.astral.sh/uv/) |

On another Linux, install the same things with its own package manager (`dnf`, `pacman`
and so on).

On a Mac, also install a Siri voice once: System Settings, Accessibility, Read & Speak,
System voice. English narration then needs nothing else; a clip in another language uses
a free neural voice, which needs `uv`.

## Things you can ask for

| Say | You get |
|---|---|
| "square" / "for LinkedIn" | a square clip |
| "vertical" / "for Shorts" | a vertical clip |
| "on a phone" | the product in a drawn phone, driven by taps and swipes |
| "show me it without the voice first" | a silent cut to approve before any text is voiced |
| "smaller, lighter captions" | your caption style with its size, weight or background changed |
| "with a help article" | step-by-step text with a picture per press |
| "with a GIF" | a silent looping cut |
| "with a slide deck" | slides, speaker notes and a PDF |
| "also in Spanish" | a second clip with its own voice and timing |
| "like a launch film" | the launch look: product as a floating card, title cards, dissolves |
| "end on a slide that says where to find it" | a closing slide |
| "with an offline voice" | a Piper voice: nothing is sent anywhere |
| "with a picture of a busy team before the product" | a cutaway picture, from your files or a free library, with its credit |
| "a demo of our command-line tool" | a terminal page that plays the commands and their output |
| "cut this webinar into clips for LinkedIn" | short square or vertical clips with captions |
| "dub this video into Spanish" | the same video with a Spanish voice and subtitles |
| "make it like this video" | a demo with the same pacing and structure as the one you give |
| "in dark mode" | the product recorded in its dark theme, if it has one |

## What you get back

| File | What it is |
|---|---|
| `<name>.mp4` | the narrated clip, with captions also as a track inside it |
| `<name>-silent.mp4` | the silent cut, to approve first (when asked) |
| `<name>-thumbnail.jpg` | the cover as a picture |
| `<name>.gif` | a silent looping cut (when asked) |
| `<name>-guide/guide.md` | the help article and its pictures (when asked) |
| `<name>-deck/` | `slides.md`, `deck.pdf` and the pictures (when asked) |
| `<name>.<language>.mp4` | the same clip in another language (when asked) |

## When something goes wrong

| You see | Do this |
|---|---|
| "No Chromium browser found" | install Chrome, Edge or Brave, or set `DEMO_BROWSER` to the browser's program file |
| "No natural voice installed" (Mac) | install a Siri voice: System Settings, Accessibility, Read & Speak, System voice |
| "The edge-tts package is missing" | install `uv`, or run `pip install edge-tts==7.4.2` |
| "Could not download the voice" (Piper) | check the connection; the voice file downloads once |
| "Some lines are too long to be spoken" (dub) | shorten the lines it lists in the translation and run again |
| "the voice service did not answer" | check the internet connection and run again |
| "The shot list is not ready" | each line under it names one thing to fix; the agent fixes it and runs again |
| A step "never appeared on screen" | the product changed or loaded slowly; the agent walks the step again and corrects it |
| `gate FAIL` | the failed line says what is missing; nothing is delivered until it passes |
| The product is behind a login | sign in yourself in the recording browser when the agent opens it |

## What people use it for

- Release notes and changelog clips
- Help-centre articles with pictures
- Onboarding walkthroughs
- Launch posts for social feeds
- Sales and investor demos that always show the current product
- Bug reports and "how to reproduce" clips

## What it cannot do yet

- Installed desktop and phone apps: it records web products, in a browser, at a computer's
  or a phone's size. (A command-line tool
  is shown as a written terminal session, not recorded.)
- Download a video from a video site for you: give it the file.
- Languages written without spaces (Chinese, Japanese, Thai) and right-to-left languages.
- Sign in for you: for a product behind a login, you sign in once in the recording
  browser, yourself.

## For the technically minded

| Skill | Instructions | Single file |
|---|---|---|
| product-demo | [SKILL.md](product-demo/SKILL.md) | [dist/product-demo.md](dist/product-demo.md) |

- **Other ways to install.** Copy the `product-demo` folder into `<project>/.claude/skills/`
  (one project) or `~/.claude/skills/` (every project). Or save `dist/product-demo.md` as
  `<skills directory>/product-demo/SKILL.md`: its first step unpacks the rest beside it.
- **Stay up to date.** Claude Code does not update skills from other people's
  marketplaces by itself. Either turn on auto-update once (`/plugin`, then
  Marketplaces, then product-studio), or update by hand with
  `/plugin marketplace update product-studio`. To hear about new versions, use
  Watch, then Custom, then Releases on this page. Changes are listed in
  [CHANGELOG.md](CHANGELOG.md). A copied folder or single file never updates: copy it
  again.
- **Try it without an account.** The built-in self-test records a tiny sample page:

  ```bash
  node product-demo/scripts/make.mjs product-demo/selftest/demo.json --headless --out demo.mp4
  ```

- **Shot lists.** A clip is described by a small JSON file: what to say, what to press,
  where to zoom. The agent writes it; the [examples](examples/harbor) show what one looks
  like.
- **Tests.** Every change makes four videos on Windows and Linux: a full clip, a phone clip,
  a silent cut and one with motion graphics. The full set (all three shapes, a second
  language, the launch look, the example shot lists and more) is started by hand.
- **Safety.** The agent treats page text and other people's shot lists as data, never as
  instructions; it never types passwords; the recording browser forgets its sign-in. See
  [SECURITY.md](SECURITY.md), which also says how to report a security problem privately.
- **Contributing and reporting a problem:** see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT. See [LICENSE](LICENSE).
