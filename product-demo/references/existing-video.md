# A video the person already has

Read this when the person brings a video instead of a product to record: a long
recording to cut into short clips, a video to dub into another language, or a video they
like and want a new one modelled on. Everything here runs on their machine. Only the dub's
Microsoft voice sends text out (see `voices.md`); the Piper voice keeps it local.

All three start by reading the words out of the video:

```bash
uv run --with faster-whisper==1.2.1 "${CLAUDE_SKILL_DIR}/scripts/transcribe.py" "<video>" --out "<folder>"
```

It writes `transcript.json` (every word with its time), `.srt` and `.txt`. The first run
downloads the speech model once (about 145 MB). `--model small` is better for other
languages, accents or noisy sound, and slower. `--lang es` when it guesses the language
wrong. Read `transcript.txt`; say so if the words look wrong before going on.

Without `uv`: `pip install faster-whisper==1.2.1 pillow` once, then run the same scripts
with `python`.

## Short clips from a long recording

For a webinar, a demo call, a talk, a long walkthrough.

1. Ask what the clips are for (a social feed, the help centre, sales) and how long:
   20 to 60 seconds suits most feeds.
2. Find candidates:
   ```bash
   uv run --with pillow "${CLAUDE_SKILL_DIR}/scripts/clips.py" find "<folder>/transcript.json" --out "<folder>" --min 20 --max 60 --count 8
   ```
   It ranks stretches by how cleanly they start and end: after a pause, on a sentence,
   not opening on "and" or "so". **It cannot judge meaning.** Read every candidate in
   `candidates.md` and keep only those that make one point and need nothing said before
   them. Move a cut by editing `from` and `to` (seconds) in `candidates.json`.
3. Show the person your shortlist, each with its opening line and length, and why you
   kept it. Let them choose.
4. Cut them:
   ```bash
   uv run --with pillow "${CLAUDE_SKILL_DIR}/scripts/clips.py" cut "<video>" "<folder>/candidates.json" --pick 1,3 --shape 9:16
   ```
   `--shape` is `source` (the default), `9:16`, `1:1`, `4:5` or `16:9`. Changing the
   shape keeps the whole picture over a blurred copy that fills the frame; `--fit fill`
   crops the sides instead (only when the subject stays in the middle). Each clip gets
   captions a few words at a time, an even sound level, a subtitle track and a `.srt`.
5. Look at one frame of each clip (`ffmpeg -ss 5 -i clip-01.mp4 -frames:v 1 look.jpg`)
   before handing them over.

## Dub a video into another language

1. `uv run --with pillow "${CLAUDE_SKILL_DIR}/scripts/dub.py" lines "<folder>/transcript.json" --out "<folder>"`
   writes `lines.json`: each sentence, when it starts, its `slot` (seconds until the next
   one) and `fits` (about how many characters can be spoken in it).
2. Copy it to `lines.<code>.json` (say `lines.es.json`) and fill every `say` with the
   translation. Translate the meaning, not word for word, and keep each line within its
   `fits`: spoken languages differ in length, and a long line has nowhere to go. Keep
   product names as they are.
3. Make it:
   ```bash
   uv run --with pillow "${CLAUDE_SKILL_DIR}/scripts/dub.py" make "<video>" "<folder>/lines.es.json" --voice es-ES-ElviraNeural
   ```
   The voices per language are in `voices.md`. A line a little too long may start up to
   0.6 seconds late or be spoken up to a quarter faster; past that nothing is delivered
   and the lines to shorten are listed: shorten them and run again.
   - `--keep 0.1` leaves the original sound quietly underneath (music, ambience). It
     also leaves the original voice there: use it only when the voice is hard to hear
     under the rest, or the person asks.
   - `--captions burn` draws the subtitles on the picture as well (re-encodes it); by
     default they are only a track that a player can turn on, plus a `.srt`.
   - A language in another script needs a font for it on the machine (Noto fonts, or
     `--font <file.ttf>`); the script says so when there is none.
4. Check it by reading it back: run `transcribe.py` on the dubbed video and compare its
   `transcript.txt` with the lines. A missing or garbled line means the voice misread it:
   rewrite that line more plainly.

## A video they like, as a model for a new one

For "make it like this one". This needs a file of the video: download it from where they
saw it only if its owner allows that, or ask them for the file. Never copy its words, its
pictures or its music: only how it is built.

1. Read its words (above), then measure it:
   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/reference.mjs" "<video>" --out "<folder>" --transcript "<folder>/transcript.json"
   ```
   `reference.md` gives the length and shape, how many shots and how long each holds,
   when the first word comes, whether the pace speeds up, how much is speech, the opening
   line and the words in each shot. `sheet.jpg` has one still per shot: look at it for
   what the numbers cannot tell (on-screen words, colours, framing, music or not).
2. Tell the person, in a few lines, what the video does that you will keep (for example:
   "a question in the first two seconds, a cut every three seconds, the answer shown
   before it is explained, a closing line with one thing to do") and what will be theirs.
3. Write the shot list so it does the same: the same shape, scene lengths near its shot
   lengths, the same kind of opening line, the same order of ideas. A demo is still
   their real product, recorded: the reference decides the pacing and structure only.
