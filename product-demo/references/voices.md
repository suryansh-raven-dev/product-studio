# Voices and platforms

- **A voice.** Two engines write the same output, so everything after them is identical:

  | Voice | Where | Needs | Notes |
  |---|---|---|---|
  | Siri (`narrate.swift`) | macOS only | Swift (Xcode command line tools), one Siri voice installed | offline; nothing leaves the machine |
  | Microsoft neural (`narrate_edge.py`) | Windows, Linux, macOS | `uv`, or Python with `pip install edge-tts`; internet | the voices Edge's Read Aloud uses, through the open-source `edge-tts` package |

  `make.mjs` picks Siri on a Mac and the neural voice everywhere else. A shot list whose
  `voice` ends in `Neural` (say `en-GB-SoniaNeural`) uses the neural voice on a Mac too:
  do that when Mac and Windows clips must sound the same.
- **Tell the person before the first neural run:** it is an unofficial route to
  Microsoft's service, it sends the narration text (only the text) to Microsoft, and it
  can stop working until `edge-tts` is updated. Never put anything confidential in
  narration voiced this way.
- List voices: `swift "${CLAUDE_SKILL_DIR}/scripts/narrate.swift" --voices` (Mac), or
  `uv run --with edge-tts "${CLAUDE_SKILL_DIR}/scripts/narrate_edge.py" --voices`. No Siri
  voice on a Mac: the person picks one once in System Settings > Accessibility > Read &
  Speak > System voice.

## Platforms

The self-test passes on macOS (both voices), Windows and Linux (neural voice, headless).
Signing in through the visible recording browser has been used on macOS only.
