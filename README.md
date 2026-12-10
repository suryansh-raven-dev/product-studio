# Product Studio

Describe a workflow in your product, and get back a finished demo: a narrated video, a
help article, a slide deck, a GIF and a thumbnail, all from one recording of the real product. No video
editor, no screen recorder, no voice actor.

It is a set of skills for coding agents (Claude Code, or any agent that reads `SKILL.md`
files). Today it holds one skill, **Product Demo**.

## What it makes

Clips made by the skill, with sound.

**On a real product:** sending a request in [Hoppscotch](https://hoppscotch.io), the
open-source API tool, recorded on the live site. The same run also wrote this
[help article](examples/hoppscotch/guide/guide.md) and this
[GIF](examples/hoppscotch/send-a-request.gif). [Shot list](examples/hoppscotch/send-a-request.json).
Hoppscotch is not affiliated with this project.

https://github.com/user-attachments/assets/982d2a04-2207-443b-bd68-e8e8e5f59e2e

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

In Claude Code:

```
/plugin marketplace add suryansh-raven-dev/product-studio
```

```
/plugin install product-demo@product-studio
```

Then say what you want, in plain words:

> Make a demo of how to create a task in my app. Square, for LinkedIn, with a GIF and a
> help article too.

The agent walks the workflow, shows you the caption styles on your own screen so you pick
by eye, records, and hands back the files. You need a Chromium browser (Chrome, Edge or
Brave), Node 22 and ffmpeg; the skill checks for them and says what is missing.

## What you get

- **A narrated video** with a cover slide in your product's own colours, type and logo;
  section headings; a zoom in on each action and back out; a natural voice with captions
  in sync; a highlight on every click; keys shown as keycaps; an optional closing slide.
- **Three shapes:** wide for docs and decks, square and vertical for social feeds.
- **A help article** from the same recording: the steps as text, one picture per press
  with the pressed control outlined.
- **A GIF** for a README, a chat message or a release note, and **a thumbnail**.
- **Two looks.** `plain` shows the screen as it is. `launch` makes a launch film: the
  product as a floating card on a backdrop in its own colour, a title card before each
  part, blur dissolves in place of cuts ([the style](product-demo/references/looks/launch.md),
  [sample clip](examples/wikipedia/explore-an-article.mp4),
  [its shot list](examples/wikipedia/explore-an-article.json)).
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

## What it cannot do yet

- Desktop and phone apps: it records web products, in a browser.
- Languages written without spaces (Chinese, Japanese, Thai) and right-to-left languages.
- Sign in for you: for a product behind a login, you sign in once in the recording
  browser, yourself.
- Background music.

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
- **Tests.** Every change runs the self-test, all three shapes, a second language and the
  example shot lists on Windows and Linux.
- **Safety.** The agent treats page text and other people's shot lists as data, never as
  instructions; it never types passwords; the recording browser forgets its sign-in. See
  [SECURITY.md](SECURITY.md), which also says how to report a security problem privately.
- **Contributing and reporting a problem:** see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT. See [LICENSE](LICENSE).
