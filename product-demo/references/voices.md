# Voices and platforms

- **A voice.** Two engines write the same output, so everything after them is identical:

  | Voice | Where | Needs | Notes |
  |---|---|---|---|
  | Siri (`narrate.swift`) | macOS only | Swift (Xcode command line tools), one Siri voice installed | offline; nothing leaves the machine |
  | Microsoft neural (`narrate_edge.py`) | Windows, Linux, macOS | `uv`, or Python with `pip install edge-tts==7.4.2`; internet | the voices Edge's Read Aloud uses, through the open-source `edge-tts` package |

  `make.mjs` picks Siri on a Mac and the neural voice everywhere else. A shot list whose
  `voice` ends in `Neural` (say `en-GB-SoniaNeural`) uses the neural voice on a Mac too:
  do that when Mac and Windows clips must sound the same.
- **Tell the person before the first neural run:** it is an unofficial route to
  Microsoft's service, it sends the narration text (only the text) to Microsoft, and it
  can stop working until `edge-tts` is updated. Never put anything confidential in
  narration voiced this way.
- List voices: `swift "${CLAUDE_SKILL_DIR}/scripts/narrate.swift" --voices` (Mac), or
  `uv run --with edge-tts==7.4.2 "${CLAUDE_SKILL_DIR}/scripts/narrate_edge.py" --voices`. No Siri
  voice on a Mac: the person picks one once in System Settings > Accessibility > Read &
  Speak > System voice.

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
