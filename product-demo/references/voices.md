# Voices and platforms

- **A voice.** Three engines write the same output, so everything after them is identical:

  | Voice | Where | Needs | Notes |
  |---|---|---|---|
  | Siri (`narrate.swift`) | macOS only | Swift (Xcode command line tools), one Siri voice installed | offline; nothing leaves the machine |
  | Microsoft neural (`narrate_edge.py`) | Windows, Linux, macOS | `uv`, or Python with `pip install edge-tts==7.4.2`; internet | the voices Edge's Read Aloud uses, through the open-source `edge-tts` package |
| Piper (`narrate_piper.py`) | Windows, Linux, macOS | `uv`, or Python with `pip install "piper-tts[alignment]==1.9.0"`; internet once, for the voice file | offline; nothing leaves the machine; a little less natural than the other two |

  `make.mjs` picks Siri on a Mac and the neural voice everywhere else. A shot list whose
  `voice` ends in `Neural` (say `en-GB-SoniaNeural`) uses the neural voice on a Mac too:
  do that when Mac and Windows clips must sound the same. A `voice` named like
  `en_GB-cori-high` is a Piper voice, on any system; with no `voice` named,
  `DEMO_VOICE_ENGINE=piper` makes Piper the default (the Slack bot's server sets it).
- **Piper voices.** The first run downloads the voice file once (60 to 110 MB) into
  `~/.cache/product-demo/piper`, or `DEMO_PIPER_VOICES`. Use a public-domain voice for
  anything published: `en_GB-cori-high` (the default, British, female) or
  `en_US-ljspeech-high` (American, female). Many other Piper voices are for
  non-commercial use only: read a voice's model card on huggingface.co/rhasspy/piper-voices
  before choosing it. `low` voices sound robotic and are refused. Piper voices are named
  by language too (`de_DE-...`, `es_ES-...`), so other languages can stay offline, but
  check each one's licence.
- **Tell the person before the first neural run:** it is an unofficial route to
  Microsoft's service, it sends the narration text (only the text) to Microsoft, and it
  can stop working until `edge-tts` is updated. Never put anything confidential in
  narration voiced this way.
- List voices: `swift "${CLAUDE_SKILL_DIR}/scripts/narrate.swift" --voices` (Mac), or
  `uv run --with edge-tts==7.4.2 "${CLAUDE_SKILL_DIR}/scripts/narrate_edge.py" --voices`. No Siri
  voice on a Mac: the person picks one once in System Settings > Accessibility > Read &
  Speak > System voice.

- **An Indian English voice:** `en-IN-PrabhatNeural` (male) at `"rate": 1.1` was picked for
  real demos; at 1 it is a little slow. `en-IN-NeerjaNeural` is the female one.
- **Abbreviations and codes.** Neural voices read "SOP" as a word and stumble on "P-101A".
  Respell them: `"SOP": "S-O-P"`, `"Q&A": "Q-and-A"`, `"P-101A": "P one zero one A"`. The
  caption keeps the plain spelling. Listen to each before delivery.
- **The Siri voice on macOS 27** no longer sends the empty last buffer older versions did, so
  every line waited 90 seconds. `narrate.swift` now also takes the voice's own "finished".

## Other languages

A language in the shot list's `languages` with no `voice` takes this Microsoft neural
voice. Name another in that language's `voice` to change it (list them with `--voices`).

| Code | Voice | Code | Voice |
|---|---|---|---|
| es | es-ES-ElviraNeural | hi | hi-IN-SwaraNeural |
| fr | fr-FR-DeniseNeural | id | id-ID-GadisNeural |
| de | de-DE-KatjaNeural | tr | tr-TR-EmelNeural |
| it | it-IT-ElsaNeural | pl | pl-PL-ZofiaNeural |
| pt | pt-BR-FranciscaNeural | sv | sv-SE-SofieNeural |
| nl | nl-NL-ColetteNeural | ru | ru-RU-SvetlanaNeural |
| vi | vi-VN-HoaiMyNeural | ko | ko-KR-SunHiNeural |

On a machine without fonts for a script (a bare Linux server and Hindi, say) captions
draw as empty boxes: install a font for that script first.

## Platforms

The self-test passes on macOS (both voices), Windows and Linux (neural voice, headless).
Signing in through the visible recording browser has been used on macOS only.
