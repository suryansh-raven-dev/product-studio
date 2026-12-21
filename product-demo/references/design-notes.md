# Design notes

Read before changing a script.

## What each file owns

| File | Owns |
|---|---|
| `scripts/make.mjs` | the whole run, the shot list pre-check, picking the voice engine, `--clean` |
| `scripts/browser.mjs` | opening and closing the sign-in recording browser |
| `scripts/narrate.swift` | the Siri voice (macOS): audio and word timings per scene |
| `scripts/narrate_edge.py` | the Microsoft neural voice (any OS): the same output |
| `scripts/narrate_silent.mjs` | the silent cut's stand-in for a voice: words timed by length, over silence |
| `scripts/record.mjs` | the product-styled cover still, driving the app, footage, cursor path, measured camera and press boxes |
| `scripts/compose.mjs` | the edit: every frame's content, the audio mix, the subtitle track |
| `scripts/styles.mjs` | the caption style sheet and preview clip the person picks from |
| `scripts/lib/stage.mjs` | the canvas every frame is drawn on: cover, heading, cursor, press, and all sixteen caption styles |
| `scripts/check.mjs` | the gate |
| `scripts/lib/timeline.mjs` | every limit, and the camera, caption and cover maths the edit and gate share |
| `scripts/lib/cdp.mjs` | the browser connection and browser discovery per OS (no dependencies) |
| `selftest/app.html` | a tiny page that proves the toolchain |
| `selftest/demo.json` | its shot list, and a working example of the format |
| `selftest/phone.html`, `phone.json` | the same for a phone clip: touch, a swipe, a cut wait, a tooltip and a closed red menu that must not show |

## Why it is built this way

- **Footage is full-resolution stills, about 12 a second, not the browser's screencast.**
  The screencast ignores the emulated size and records the window at 1x, so zooms came out
  soft and the frame the wrong shape. The camera, cursor, highlights and text are drawn at
  30 fps in the edit, so motion stays smooth; only in-app animation shows the lower rate.
- **A click waits for the still in flight.** A press that overlapped a still was swallowed
  about one run in four: the click landed on nothing and the typing after it went nowhere.
- **The page is held in focus** (`setFocusEmulationEnabled`), or a field in a background
  or headless window never takes the caret.
- **The edit is a canvas in a headless browser, piped to ffmpeg.** Stock ffmpeg builds
  often lack the `drawtext` and `subtitles` filters, so text cannot be drawn there.
- **The clip is cut with `-t`, never `-shortest`:** the subtitle stream ends early and
  would clip the last second.
- **Caption timing comes from the voice's word marks,** never from character counts: a
  share-of-the-sentence estimate drifts on every pause.
- **On a Mac the voice comes from `AVSpeechSynthesizer`, not `say`:** `say` reaches only
  compact voices and ignores a Siri system voice.
- **The recording browser runs with three anti-throttle flags.** Without them a covered
  window runs its timers once a second and every step crawls.
- **The cursor and the press highlight are drawn in the edit, not injected into the page,**
  so they survive navigation, never change the product's DOM, and stay crisp under zoom.
- **The cover is photographed inside the product's page, not drawn in the edit.** Only
  there are the product's web fonts and computed colours available; the edit page has
  neither. It is added to the root element (a product that zooms its body would scale it)
  and removed before filming.
- **The voice reads the cover as a scene of its own** (`cover`, added by `make.mjs`), so
  the slide's length is measured, not guessed.
- **Text inside the edit page's script is a template string:** a regex escape written
  there (`\s`) loses its backslash and silently eats letters. Keep text handling in Node.
- **Every browser call can fail.** A call fails when the tab's connection closes or after
  90 seconds without an answer. A headless browser that died mid-edit once left a run
  waiting for ever; on Linux it also starts with `--disable-dev-shm-usage` so it does not die.
- **Slides are photographed in a box of the clip's shape that fits inside the viewport,**
  at the clip's pixel size (`slideBox`). Resizing the viewport to the clip's shape instead
  would reflow a responsive product into its phone layout.
- **Square and vertical clips keep the recorded screen's proportions** on a card
  (`frameFor`). Cropping the screen to a tall shape would cut off the product.
- **A native dropdown is set from script, not clicked open:** its list is a system widget
  drawn outside the page, so stills never show it and a real click can stall the run.
- **The accent must be a real colour** (`vivid`): a near-black text colour with a faint
  tint once won the tally and gave a black accent.
- **Only what is on screen counts towards the accent.** A red "Log Out" row in a closed menu,
  laid out off screen, once turned a closing slide red.
- **A phone's page is driven by touch events alone.** One mouse event wakes hover states no
  phone has. The emulated pointer still rests where the last tap landed, so tooltips are
  hidden with an adopted style sheet (a page's security policy can refuse a `<style>`).
- **A swipe and the camera take turns.** A finger's move is lost when a still is in flight, or
  is taken before the page has acted on the move: a 420 point swipe once scrolled 140. The
  self-test page shows a button only after the full distance, so a short swipe fails the run.
- **The phone's top strip takes the page's corner pixel, the foot the middle colour of the
  last row.** One pixel at the foot flickers as content scrolls across it.
- **A cut wait stops the clock with the camera** (`t0` moves on by the wait), so captions,
  camera and voice stay in step with no edit afterwards.
- **A caption's text size travels as pixels** (`captionStyle(...).px`), worked out once where
  the line length is, so a larger size takes fewer characters to a line.
- Motion graphics follow the camera's own split: the recorder only notes when an effect
  begins, where it points (a measured box) and what it says; the edit draws it. So an
  effect is always in step with the footage, the gate can judge it from the timeline
  alone, and a new effect is one case in `record.mjs`, one drawing function in
  `lib/stage.mjs` and one row in `EFFECTS`. Keyframes on a timeline, eased, is also how
  the open-source recorders (Screenize, OpenScreen) model zooms and click effects.
- Motion blur is the average of eight camera positions over the time the shutter is open.
  Fewer positions show as separate ghosts at the fastest part of a move.
