<div align="center">

# Product Studio

**Describe it. Get the demo.**

Turn a workflow in your product into a narrated video, a help article, a slide deck,<br>
a GIF and a thumbnail, all from one recording of the real thing.

[![Release](https://img.shields.io/github/v/release/suryansh-raven-dev/product-studio?label=release&color=1f6feb)](https://github.com/suryansh-raven-dev/product-studio/releases)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f6feb)](LICENSE)
![Works on macOS, Windows and Linux](https://img.shields.io/badge/works%20on-macOS%20%7C%20Windows%20%7C%20Linux-1f6feb)

[Get started](#get-started) · [Examples](docs/examples.md) · [Guide](docs/guide.md) · [How it works](docs/how-it-works.md)

<img src="examples/hoppscotch/send-a-request.gif" alt="A demo made by Product Studio: sending a request in Hoppscotch" width="720">

<sub>Made from one sentence: "Show how to send a request." <a href="docs/examples.md">Watch it with sound</a>.</sub>

</div>

## What you get

| Output | What it is |
|---|---|
| **Narrated video** | Zooms, captions, a highlight on every click and a natural voice, with a cover in your product's own colours |
| **Help article** | The steps in writing, with a picture for each click ([sample](examples/hoppscotch/guide/guide.md)) |
| **Slide deck** | One slide per step with speaker notes, and a PDF to send ([sample](examples/harbor/create-a-task-deck/deck.pdf)) |
| **GIF, thumbnail** | For a README, a chat message or a post |
| **Other languages** | The same steps again, with a new voice and new captions |

Every video passes a quality check before you see it. If a caption, a zoom or the voice is
missing, it isn't delivered.

### One workflow, any screen

| Wide | Square | Vertical | Phone |
|:---:|:---:|:---:|:---:|
| <img src="examples/stills/wide.jpg" alt="A wide clip" height="180"> | <img src="examples/stills/square.jpg" alt="A square clip" height="180"> | <img src="examples/stills/vertical.jpg" alt="A vertical clip" height="180"> | <img src="examples/stills/phone.jpg" alt="A clip of a product on a phone" height="180"> |
| YouTube, docs, decks | LinkedIn | Reels, Shorts | Web apps |

## Get started

You need an AI coding agent, such as Claude Code, Codex, Cursor or Gemini CLI. Product
Studio runs on your own computer and is free, with no account or API key of its own.

**In Claude Code,** run these two commands:

```
/plugin marketplace add suryansh-raven-dev/product-studio
```

```
/plugin install product-demo@product-studio
```

**In any other agent,** paste this, with your own workflow and address:

```text
Clone https://github.com/suryansh-raven-dev/product-studio and follow its AGENTS.md.
Make a demo of how to create a task at https://my-product.example.
```

**Then ask in plain words:**

> Make a demo of how to create a task in my app. Square, for LinkedIn, with a GIF.

The agent checks what your computer needs and [helps you install it](docs/guide.md#install-what-it-needs).
If your product needs a login, you sign in yourself, in a window it opens.

## Ask for what you want

| Say | You get |
|---|---|
| "on a phone" | your product in a drawn phone, with taps and swipes |
| "show me it without the voice first" | a silent version to approve |
| "with a help article and slides" | both, from the same recording |
| "also in Spanish" | a second video with its own voice |
| "like a launch film" | title cards, and your product as a floating card |
| "cut this webinar into clips" | short captioned clips from a video you already have |

[See everything you can ask for](docs/guide.md#things-you-can-ask-for).

## How it works

1. **You describe the workflow.** The agent walks through it in your real product.
2. **You pick a caption style** from 16, drawn over your own screen.
3. **It records and edits.** Each step lasts as long as its spoken line, so picture and voice stay together.
4. **You get the files,** once the quality check passes.

[Read how it is built](docs/how-it-works.md).

## Other ways to use it

- **[In ChatGPT, Claude or Gemini](docs/guide.md#use-it-in-a-chat-app):** upload a screen recording and get it back tidied, with captions and zooms.
- **[In Slack](slack/README.md):** type `/demo how to create a task` and the video arrives in the thread.
- **[On a video you already have](docs/guide.md#use-a-video-you-already-have):** cut it into clips, dub it, or copy its pacing.

## Good to know

- **Web products only.** It records in a browser, at a computer's or a phone's size. Installed apps can't be recorded.
- **Your sign-in stays yours.** It never types passwords, and the saved sign-in is deleted once you approve the video.
- **What leaves your computer.** Some voices are made by Microsoft's service, which receives the narration text. Mac voices and [offline voices](docs/guide.md#voices) send nothing.
- **Not yet supported:** Chinese, Japanese, Thai, Arabic and Hebrew captions.

---

[What's new](CHANGELOG.md) · [Report a problem or contribute](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT licence](LICENSE)

<sub>Hoppscotch, shown above, is not affiliated with this project.</sub>
