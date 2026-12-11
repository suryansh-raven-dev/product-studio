"""Speaks each scene's "say" line with a Piper voice: free, and fully offline once the
voice file is on the machine, so the narration text never leaves it. Writes one audio
file per scene plus narration.json, in the same shape narrate.swift writes.

Used when the shot list's "voice" is a Piper voice (say en_GB-cori-high), or when
DEMO_VOICE_ENGINE=piper is set. Run by make.mjs:
    uv run --with piper-tts==1.9.0 narrate_piper.py <demo.json> <workdir>
    python narrate_piper.py <demo.json> <workdir>     (after: pip install piper-tts==1.9.0)
    python narrate_piper.py --get <voice>             download a voice file (about 60-110 MB)

Voice files live in DEMO_PIPER_VOICES, or ~/.cache/product-demo/piper. A missing one is
downloaded once from the Piper voices collection on Hugging Face.

Word timings: each sentence is voiced on its own, so a sentence always starts on time.
Inside a sentence the voice's own sound-by-sound timings place each word when the voice
file has them; otherwise the words share the sentence's length by their letters.
"""
import json
import os
import re
import subprocess
import sys
import wave
from pathlib import Path

DEFAULT_VOICE = "en_GB-cori-high"
# Voices whose recordings are in the public domain, so a video may use them for anything.
# Many other Piper voices are for non-commercial use only: read a voice's model card first.
FREE_VOICES = {"en_GB-cori-high", "en_GB-cori-medium", "en_US-ljspeech-high", "en_US-ljspeech-medium"}
VOICE = re.compile(r"[a-z]{2,3}_[A-Z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)")


def fail(message, code=1):
    print(message, file=sys.stderr)
    sys.exit(code)


try:
    from piper_tts import PiperVoice, SynthesisConfig
except ImportError:
    try:
        from piper import PiperVoice, SynthesisConfig  # releases before the rename
    except ImportError:
        fail("The piper-tts package is missing. Install uv (https://docs.astral.sh/uv/) or run: pip install piper-tts==1.9.0")


def voices_dir():
    return Path(os.environ.get("DEMO_PIPER_VOICES") or Path.home() / ".cache" / "product-demo" / "piper")


def fetch(name):
    """Makes sure the voice file is on this machine; returns its path."""
    folder = voices_dir()
    model = folder / f"{name}.onnx"
    if model.exists() and (folder / f"{name}.onnx.json").exists():
        return model
    folder.mkdir(parents=True, exist_ok=True)
    print(f"Downloading the voice {name} once, into {folder} ...", file=sys.stderr)
    for module in ("piper_tts.download_voices", "piper.download_voices"):
        done = subprocess.run([sys.executable, "-m", module, "--download-dir", str(folder), name], capture_output=True, text=True)
        if done.returncode == 0 and model.exists():
            return model
    fail(f'Could not download the voice "{name}". Check the name (voices are listed at huggingface.co/rhasspy/piper-voices) and the connection.')


def spoken(say, respell):
    """The text sent to the voice: the caption text with any respellings, word for word."""
    out = []
    for token in say.split():
        core = token.strip(".,;:!?\"'()")
        out.append(token.replace(core, respell[core]) if core in respell else token)
    return out


def sentences(tokens):
    """Groups word positions into sentences, cut after . ! or ?"""
    groups, current = [], []
    for i, token in enumerate(tokens):
        current.append(i)
        if re.search(r"[.!?][\"')]*$", token):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def by_letters(tokens, total_ms):
    """Each word's start when the words share total_ms by their letters."""
    weights = [max(1, len(re.sub(r"\W", "", t))) + 1.5 for t in tokens]
    scale = total_ms / sum(weights)
    starts, at = [], 0.0
    for w in weights:
        starts.append(int(at))
        at += w * scale
    return starts


def by_sounds(chunk, count):
    """Each word's start from the voice's own sound timings, or None when the voice file
    has none or its words do not line up one to one with the caption's."""
    marks = getattr(chunk, "phoneme_alignments", None)
    if not marks:
        return None
    starts, at, fresh = [], 0, True
    for mark in marks:
        sound = mark.phoneme
        if sound == " ":
            fresh = True
        elif fresh and sound not in "^$_.,;:!?":
            starts.append(int(at * 1000 / chunk.sample_rate))
            fresh = False
        at += mark.num_samples
    return starts if len(starts) == count else None


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == "--get":
        if not VOICE.fullmatch(sys.argv[2]):
            fail(f'"{sys.argv[2]}" is not a Piper voice name (like en_GB-cori-high).', 3)
        print(fetch(sys.argv[2]))
        return
    if len(sys.argv) < 3:
        fail("usage: narrate_piper.py <demo.json> <workdir>", 2)
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    work = Path(sys.argv[2])
    (work / "audio").mkdir(parents=True, exist_ok=True)
    name = spec.get("voice") or DEFAULT_VOICE
    if not VOICE.fullmatch(name):
        name = DEFAULT_VOICE
    if name.endswith("low"):
        fail(f'"{name}" is a low-quality voice and sounds robotic. Use its medium or high version.', 3)
    if name not in FREE_VOICES:
        print(f'note: check the licence of "{name}" on its model card (huggingface.co/rhasspy/piper-voices) before publishing: several Piper voices are for non-commercial use only. Public domain: {", ".join(sorted(FREE_VOICES))}.', file=sys.stderr)
    respell = spec.get("respell") or {}
    model = fetch(name)
    try:
        voice = PiperVoice.load(model, include_alignments=True)
    except TypeError:
        voice = PiperVoice.load(model)
    config = SynthesisConfig(length_scale=1 / float(spec.get("rate", 1)))

    rows = []
    for scene in spec["scenes"]:
        tokens = scene["say"].split()
        said = spoken(scene["say"], respell)
        path = work / "audio" / f'{scene["id"]}.wav'
        times, at_ms, rate = [], 0, None
        with wave.open(str(path), "wb") as out:
            for group in sentences(said):
                text = " ".join(said[i] for i in group)
                try:
                    chunks = list(voice.synthesize(text, config, include_alignments=True))
                except TypeError:
                    chunks = list(voice.synthesize(text, config))
                if not chunks:
                    fail(f'Scene "{scene["id"]}": the voice produced no audio.')
                if rate is None:
                    rate = chunks[0].sample_rate
                    out.setnchannels(chunks[0].sample_channels)
                    out.setsampwidth(chunks[0].sample_width)
                    out.setframerate(rate)
                frames = sum(len(c.audio_int16_array) for c in chunks)
                length = frames * 1000 // rate
                exact = by_sounds(chunks[0], len(group)) if len(chunks) == 1 else None
                times += [at_ms + t for t in (exact or by_letters([said[i] for i in group], length))]
                for c in chunks:
                    out.writeframes(c.audio_int16_bytes)
                gap = int(rate * 0.18)  # a breath between sentences
                out.writeframes(b"\x00" * gap * chunks[0].sample_width * chunks[0].sample_channels)
                at_ms += length + 180
        if at_ms < 200:
            fail(f'Scene "{scene["id"]}": the voice produced no audio.')
        rows.append({"id": scene["id"], "file": f"audio/{path.name}", "ms": at_ms,
                     "words": [{"text": t, "ms": m} for t, m in zip(tokens, times)]})
        print(f'{scene["id"]}: {at_ms / 1000:.1f}s')
    speaker = name.split("-")[1].replace("_", " ").title()
    (work / "narration.json").write_text(json.dumps(
        {"voice": name, "voiceName": speaker, "language": name.split("-")[0].replace("_", "-"), "scenes": rows},
        indent=2), encoding="utf-8")
    print(f"voice: {name} (offline)")


main()
