# Guide

[Back to the README](../README.md)

- [Install what it needs](#install-what-it-needs)
- [Things you can ask for](#things-you-can-ask-for)
- [Voices](#voices)
- [Background music](#background-music)
- [The files you get](#the-files-you-get)
- [Use it in a chat app](#use-it-in-a-chat-app)
- [Use it from Slack](#use-it-from-slack)
- [Use a video you already have](#use-a-video-you-already-have)
- [When something goes wrong](#when-something-goes-wrong)
- [What it cannot do yet](#what-it-cannot-do-yet)
- [Other ways to install, and updates](#other-ways-to-install-and-updates)

## Install what it needs

The agent checks for these and tells you what is missing.

| Need | macOS | Windows | Linux (Debian, Ubuntu) |
|---|---|---|---|
| Node.js 22 or newer | `brew install node` | `winget install OpenJS.NodeJS` | from [nodejs.org](https://nodejs.org) |
| ffmpeg | `brew install ffmpeg` | `winget install ffmpeg` | `sudo apt install ffmpeg` |
| Chrome, Edge, Brave or Chromium | `brew install --cask google-chrome` (Safari cannot be used) | Edge is already there | `sudo apt install chromium` |
| Swift, for the Mac voices | `xcode-select --install` | not needed | not needed |
| uv, for the free voices and for videos you already have | `brew install uv` (optional) | `winget install astral-sh.uv` | see [uv's install page](https://docs.astral.sh/uv/) |

On another Linux, install the same things with its own package manager.

**On a Mac,** also install a Siri voice once: System Settings, Accessibility, Read & Speak,
System voice. English narration then needs nothing else. You need `uv` only for other
languages, offline Piper voices or a video you already have.

## Things you can ask for

**Shape and look**

| Say | You get |
|---|---|
| "square" or "for LinkedIn" | a square video |
| "vertical" or "for Shorts" | a vertical video |
| "on a phone" | your product in a drawn phone, with taps and swipes |
| "like a launch film" | the launch look: a floating card, title cards and dissolves |
| "in dark mode" | your product's dark theme, if it has one |
| "smaller, lighter captions" | your caption style with its size, weight or background changed |

**Extras**

| Say | You get |
|---|---|
| "show me it without the voice first" | a silent version to approve before any voice is made |
| "with a help article" | the steps in writing, with a picture for each click |
| "with a GIF" | a silent looping cut |
| "with a slide deck" | slides, speaker notes and a PDF |
| "also in Spanish" | a second video with its own voice and timing |
| "with soft background music" | a track you choose, quiet under the voice |
| "circle the button" or "count up to 40%" | [motion graphics](../product-demo/references/motion-graphics.md) in your product's colour |
| "end on a slide that says where to find it" | a closing slide |
| "with a picture of a busy team before the product" | a picture from your files or a free library, with its credit |

**Other starting points**

| Say | You get |
|---|---|
| "a demo of our command-line tool" | a terminal page that plays the commands and their output |
| "cut this webinar into clips for LinkedIn" | short square or vertical clips with captions |
| "dub this video into Spanish" | the same video with a Spanish voice and subtitles |
| "make it like this video" | a new demo with the same pacing and structure |

## Voices

| Voice | Works on | What leaves your computer |
|---|---|---|
| Siri, the default on a Mac | macOS | nothing |
| Microsoft neural voices, the default elsewhere and for other languages | all systems | the narration text goes to Microsoft |
| Piper: ask for "an offline voice" | all systems | nothing, after one download |

Don't use the Microsoft voices for anything confidential.
[More about voices](../product-demo/references/voices.md).

## Background music

Off unless you ask. Use your own track, or let the agent find one in free libraries that need
no account: Jamendo and Freesound (through Openverse), Wikimedia Commons and Free Music
Archive. It plays quietly, dips while the voice speaks, and its credit is saved beside the
video.

## The files you get

The video and thumbnail always come. The rest come when you ask.

| File | What it is |
|---|---|
| `<name>.mp4` | the narrated video, with captions also as a track you can switch off |
| `<name>-thumbnail.jpg` | the cover as a picture |
| `<name>-silent.mp4` | the silent version, to approve first |
| `<name>.gif` | a silent looping cut |
| `<name>-guide/guide.md` | the help article and its pictures |
| `<name>-deck/` | `slides.md`, `deck.pdf` and the pictures |
| `<name>.<language>.mp4` | the same video in another language |

## Use it in a chat app

A lighter version for ChatGPT, Claude and Gemini, with no coding agent. A chat app cannot open
your product, so you record the screen and the assistant tidies it up.

1. Paste this repository's link.
2. Upload a screen recording of the workflow.
3. Say what it shows: "This is how to create a task. Make it a tidy demo with captions."

You get a cover, trimmed steps, zooms, headings, captions and a closing card. You don't get a
generated voice, click highlights, a help article or a slide deck.

If the assistant cannot fetch the script, download [chat_video.py](../chat/chat_video.py) and
upload it too. How well this works depends on what each app allows, and Gemini is the most
limited. The assistant follows [CHAT.md](../CHAT.md).

## Use it from Slack

A bot for teams, on a small cloud server, so nobody has to install anything. Type
`/demo how to create a task`. The bot asks what it needs in a thread, records the app and posts
the video there. It can also tidy up recordings or screenshots you drop in.

Each person's videos run on their own Claude key, added once in a private form. For apps behind
a sign-in, an admin sets up a demo account once, so nobody types a password into Slack.
[Setup and safety](../slack/README.md).

## Use a video you already have

- **Cut it into clips.** The agent reads the words, suggests stretches that start and end
  cleanly, and cuts the ones you pick, with captions.
- **Dub it.** The words are translated, and a new voice speaks each line where the original
  was said, with subtitles.
- **Make one like it.** The agent measures a video's pacing so your new demo can follow the
  same structure, never the same words or pictures.

Reading the words happens on your computer. [How each works](../product-demo/references/existing-video.md).

## When something goes wrong

| You see | Do this |
|---|---|
| "No Chromium browser found" | install Chrome, Edge or Brave, or set `DEMO_BROWSER` to the browser's program file |
| "No natural voice installed" (Mac) | install a Siri voice: System Settings, Accessibility, Read & Speak, System voice |
| "The edge-tts package is missing" | install `uv`, or run `pip install edge-tts==7.4.2` |
| "Could not download the voice" (Piper) | check the connection; the voice downloads once |
| "Some lines are too long to be spoken" (dub) | shorten the lines it lists and run again |
| "the voice service did not answer" | check the internet connection and run again |
| "The shot list is not ready" | each line names one thing to fix; the agent fixes it and runs again |
| A step "never appeared on screen" | the product changed or loaded slowly; the agent walks the step again |
| `gate FAIL` | the failed line says what is missing; nothing is delivered until it passes |
| The product is behind a login | sign in yourself in the window the agent opens |

Still stuck? [Report it](../CONTRIBUTING.md#reporting-a-problem).

## What it cannot do yet

- Record installed desktop or phone apps. It records web products in a browser, and shows a
  command-line tool as a written terminal session.
- Download a video from a video site. Give it the file.
- Languages written without spaces (Chinese, Japanese, Thai) or right to left (Arabic, Hebrew).
- Sign in for you.

## Other ways to install, and updates

- **Copy the folder.** Put `product-demo` in `~/.claude/skills/` for every project, or in
  `<project>/.claude/skills/` for one.
- **Use one file.** Save [dist/product-demo.md](../dist/product-demo.md) as
  `<skills folder>/product-demo/SKILL.md`. It unpacks the rest itself.
- **Update in Claude Code.** Run `/plugin marketplace update product-studio`, or turn on
  auto-update once in `/plugin`, Marketplaces, product-studio. A copied folder or file never
  updates: copy it again.
- **Hear about new versions.** On GitHub choose Watch, Custom, Releases.
