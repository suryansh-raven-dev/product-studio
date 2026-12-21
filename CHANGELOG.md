# Changes

## Unreleased

- Phone clips: `"device": "phone"` films the product at a phone's size inside a drawn phone,
  with taps, swipes and a fingertip in place of the pointer, larger text and no hover
  tooltips (`references/phone.md`).
- The silent cut: `--silent` makes the clip with captions and no voice, to approve before any
  text is voiced.
- Captions can be adjusted: `captions.size`, `weight`, `background` (how solid the dark bar
  is) and `foot` (lift them off a box at the bottom of the product's screen).
- `"keycaps": false` leaves pressed keys off the screen; `hide` keeps parts of the page out of
  the footage; `"cut": true` on a `wait` leaves a long wait out, and the run says how much.
- Fixed on macOS 27: the Siri voice took 90 seconds a line, because it no longer sends the
  empty last buffer the script waited for.
- Fixed: the slides' accent could come from a button in a closed menu, off screen.
- Notes from real demos: an Indian English voice, respelling abbreviations, keeping names out
  of frame, and why the camera's motion is best left alone.

- Security, for anyone running the Slack bot: ffmpeg may no longer take filters, commands
  or playlists from a file (one could draw any file the bot can read into a picture). The
  recording browser's traffic now goes through a gateway in the bot that refuses private
  addresses however they are written, named, framed or redirected to. The caption style
  sheet checks the shot list's `name` as the recorder does, so it cannot write outside its
  work folder.

- A free voice that runs offline on any system (Piper): name one in `voice`
  (`en_GB-cori-high`), or set `DEMO_VOICE_ENGINE=piper`. The voice file downloads once;
  after that the narration never leaves the machine. Captions follow its own word
  timings.
- Cutaway pictures: `{ "do": "cutaway", "file": "media/x.jpg" }` shows a still over the
  screen for a moment, with its credit in a corner and in `<name>-credits.txt`. Find one
  in the free libraries with `find.mjs --kind image`. The gate refuses a clip where
  cutaways take more than a quarter of the footage.
- Terminal demos: `terminal.mjs` turns a written command-line session into a page that
  looks like a terminal and plays each command's output when Enter is pressed; the
  recorder films it like any page (`references/terminal-demo.md`).
- For a video the person already has (`references/existing-video.md`):
  `transcribe.py` reads its words offline; `clips.py` suggests stretches that start and
  end cleanly and cuts the chosen ones into captioned clips in any shape; `dub.py` voices
  a translation line by line where the original was said, with subtitles;
  `reference.mjs` measures a video the person likes (cuts, pace, opening) so a new one
  can follow its structure.
- Slack bot: before it starts, it says what videos made there have cost (once there are
  three), and each step's note adds the thread's running total. The server image narrates
  with Piper, so narration text stays on the server, and carries the new tools.

- Two effects placed back to back no longer count as overlapping: the recorder now holds
  each one for its full length by the timeline's own clock (a timer waking a millisecond
  early made the gate fail now and then).

- A Slack bot (`slack/`): `/demo` opens a thread where the bot asks what to make, records
  the app with the Product Demo skill and posts the video, or polishes a recording, clips
  or screenshots dropped into the thread. It runs on a small cloud server (Docker, Socket
  Mode, no public address). Each video runs on the key of the person who asked, added once
  in a private form and stored encrypted. Apps behind a sign-in use a demo account an admin
  saves once with `slack/signin.mjs`. The agent can only read and write inside its thread's
  folder and run the skill's own programs, only the thread's owner steers it, and `done`
  (or three days) deletes the thread's files.

- A sample clip of the motion graphics, with its shot list and a GIF, in
  `examples/harbor`; the README shows it.

## 1.9.0

- Motion graphics, each only when the shot list asks for it. As steps: `callout` (a ring
  on a control with a short label), `spotlight` (the screen dims around one area),
  `claim` (a few large words), `stat` (a number that counts up), `celebrate` (a tick and
  a small burst), and `snapshot` with `compare` (before and after, side by side). For the
  whole clip: `"frame": "browser"` (a window bar), `"progress"` (a line along the foot,
  whole or by section), `"transition"` (title cards slide or wipe in, launch look) and
  `"cover": { "sting": true }` (the logo alone, with two soft notes, before the cover).
  All take the product's own accent colour.
- Motion blur on camera moves and fast pointer travel, on by default
  (`"motionBlur": false` turns it off).
- The gate checks them: an effect that points at a place must be on camera for its whole
  length, full-screen effects never overlap, a compare has its earlier still, and
  nothing is hidden behind a lifted detail in the launch look.
- Words an effect shows are translated under `languages.<code>.effects`.
- The slide deck's looping cuts follow the screen card wherever the edit put it.

## 1.8.0

- Vertical and square clips fill the frame. Each shape now records its own screen size
  when the shot list names none (vertical 900 x 1260, square 1100 x 750), so the product
  reaches the canvas's side margins instead of sitting small in the middle. The gate
  refuses a social clip whose screen covers under half the canvas.
- Wide clips are 1920x1080. The default recorded screen is 1600 x 900 and a wide clip is
  delivered 1920 px across, the size video sites and decks expect.
- Captions and headings on vertical clips are about a tenth larger.
- The sample clips, guide and deck are recorded again at the new sizes.
- README: the clips come first, with a start for people who have never used a coding
  agent.

## 1.7.0

- The music search reaches more music. Composed tracks are listed before sound effects
  and field recordings, Jamendo's tracks are named as such, and Free Music Archive is
  searched through the Internet Archive's copy of it. Sounds under 15 seconds are left
  out. Still no account or key.

## 1.6.0

- Background music, when asked for: `"music": { "file": ..., "volume": ... }` in the shot
  list. Your own track, or one found by the new `find.mjs` in two free libraries
  (Openverse, Wikimedia Commons; no account or key), with its credit written beside the
  video. Every track is brought to one level, dips while the voice speaks, and fades in
  and out. The gate checks the music is heard and stays under the voice.

## 1.5.0

- Chat mode: paste the repository link and drop a screen recording in ChatGPT, Claude or
  Gemini. The assistant follows `CHAT.md` and polishes it with `chat/chat_video.py`
  (Python, Pillow and ffmpeg): cover card, trimmed steps, zooms, headings, captions,
  closing card.

## 1.4.0

- A sub-header is one short line: under 60 characters on the cover and on the closing
  slide (it was 65 words and 30 words). A shot list with a longer one is refused.
- New look, `"look": "launch"`: a launch film instead of a plain screen recording. The
  product floats as a glass card on a backdrop in its own accent colour, each section
  opens on a title card whose words arrive one at a time, and title cards and product
  blur into each other in place of cuts. Its colours and typefaces are the product's own
  (paper, ink, accent, heading typeface), a focused detail lifts out on a card of its
  own, and the quality check refuses title cards whose words contrast under 4.5 to 1.
  The style is written up in
  `references/looks/launch.md`, with what is and is not made yet.

## 1.3.0

- New output, `deck`: the same recording as a slide deck to present at your own pace. A
  title slide from the cover, one slide per scene with a looping cut of that moment, the
  narration as speaker notes, the closing slide in the accent fill, and a PDF copy. It is
  a Slidev deck, so the wording is plain Markdown; each language gets its own.

## 1.2.0

- Safety: the agent treats pages and other people's shot lists as data, never as
  instructions; shot lists may open only web addresses and files in their own folder;
  the recorder never types into password, code or card fields; closing the recording
  browser forgets its sign-in; the single-file copy cannot unpack outside its folder;
  pinned voice package and workflow actions; read-only test workflow.
- The closing slide is filled with the product's accent, so it never looks like the
  cover, and the quality check confirms every word on both slides is read aloud.

## 1.1.0

- Install with one command from Claude Code (plugin marketplace).
- One recording now also gives a help article, a GIF and a thumbnail (`outputs`).
- Other languages from the same shot list (`languages`), each with its own voice and timing.
- Square and vertical clips, an optional closing slide, the product's logo on the cover.
- Dropdowns can be recorded; key presses show as keycaps.

## 1.0.0

- Narrated demo videos with a cover slide, section headings, zoom, captions in 16 styles
  in sync with the voice, and a highlight on every click. macOS, Windows and Linux.
