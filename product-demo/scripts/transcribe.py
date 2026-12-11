"""Reads the words out of a video or sound file, with the moment each word is spoken.
Free and offline once the speech model is on the machine (the sound never leaves it).
The clip finder, the dubbing and the reference-video notes all start from its output.

    uv run --with faster-whisper==1.2.1 transcribe.py <video or audio> --out <folder>
        [--model base|small|medium]   base is quick and good for clear English; small or
                                      medium for other languages, accents or noisy sound
        [--lang en]                   the spoken language, when the guess is wrong
    python transcribe.py ...          (after: pip install faster-whisper==1.2.1)

Writes into <folder>:
    transcript.json   { file, language, seconds, model, segments: [ { from, to, text,
                        words: [ { text, from, to } ] } ] }   (times in seconds)
    transcript.srt    the same as subtitles
    transcript.txt    one timed line per segment, for reading

Speech models live in DEMO_WHISPER_MODELS, or ~/.cache/product-demo/whisper; a missing
one is downloaded once from Hugging Face (base is about 145 MB, small about 480 MB).
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

MODELS = ["tiny", "base", "small", "medium"]


def fail(message, code=1):
    print(message, file=sys.stderr)
    sys.exit(code)


def clock(seconds, comma=True):
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{',' if comma else '.'}{ms:03d}"


def main():
    argv = sys.argv[1:]
    opts, files = {}, []
    while argv:
        a = argv.pop(0)
        if a.startswith("--"):
            if not argv:
                fail(f"{a} needs a value", 2)
            opts[a[2:]] = argv.pop(0)
        else:
            files.append(a)
    if len(files) != 1 or "out" not in opts:
        fail("usage: transcribe.py <video or audio> --out <folder> [--model base|small|medium] [--lang en]", 2)
    source = Path(files[0])
    if not source.is_file():
        fail(f"There is no file at {source}.", 2)
    name = opts.get("model", "base")
    if name not in MODELS:
        fail(f'"{name}" is not one of: {", ".join(MODELS)}', 2)
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        fail("The faster-whisper package is missing. Install uv (https://docs.astral.sh/uv/) or run: pip install faster-whisper==1.2.1")

    store = Path(os.environ.get("DEMO_WHISPER_MODELS") or Path.home() / ".cache" / "product-demo" / "whisper")
    store.mkdir(parents=True, exist_ok=True)
    try:
        model = WhisperModel(name, device="cpu", compute_type="int8", download_root=str(store))
    except Exception as error:
        fail(f'Could not load the speech model "{name}" ({error}). The first use downloads it: check the connection.')
    # The sound is decoded by ffmpeg (every kind of file it can open), not by the package.
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        fail("ffmpeg is missing: install it first.")
    import numpy
    raw = subprocess.run([ffmpeg, "-v", "error", "-i", str(source), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True)
    sound = numpy.frombuffer(raw.stdout, dtype=numpy.float32)
    if raw.returncode != 0 or sound.size < 1600:
        fail(f"Could not read any sound in {source.name}. Is it a video or audio file with a sound track?")
    try:
        found, info = model.transcribe(sound, word_timestamps=True, vad_filter=True, language=opts.get("lang"))
        segments = []
        for s in found:
            words = [{"text": w.word.strip(), "from": round(w.start, 2), "to": round(w.end, 2)} for w in (s.words or []) if w.word.strip()]
            if words:
                segments.append({"from": round(s.start, 2), "to": round(s.end, 2), "text": s.text.strip(), "words": words})
    except Exception as error:
        fail(f"Could not read the words in {source.name} ({error}).")
    if not segments:
        fail(f"No speech was found in {source.name}.", 3)

    out = Path(opts["out"])
    out.mkdir(parents=True, exist_ok=True)
    (out / "transcript.json").write_text(json.dumps(
        {"file": source.name, "language": info.language, "seconds": round(info.duration, 2), "model": name, "segments": segments},
        ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "transcript.srt").write_text("".join(
        f"{i}\n{clock(s['from'])} --> {clock(s['to'])}\n{s['text']}\n\n" for i, s in enumerate(segments, 1)), encoding="utf-8")
    (out / "transcript.txt").write_text("".join(
        f"[{clock(s['from'], False)[3:-4]}] {s['text']}\n" for s in segments), encoding="utf-8")
    count = sum(len(s["words"]) for s in segments)
    print(f"{source.name}: {info.duration:.0f}s, language {info.language}, {count} words in {len(segments)} segments")
    print(f"transcript: {out / 'transcript.json'}")


main()
