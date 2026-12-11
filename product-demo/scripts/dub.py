"""Gives an existing video a voice in another language.

  1. transcribe.py <video> --out <folder>                 the words and their timings
  2. dub.py lines <folder>/transcript.json --out <folder>
         writes lines.json: every sentence with its start, the time it has ("slot",
         seconds) and about how many characters fit in it ("fits"). Copy it to
         lines.<language>.json and fill each "say" with the translation, kept short
         enough to be spoken in the slot.
  3. dub.py make <video> <folder>/lines.es.json --voice es-ES-ElviraNeural
         [--keep 0.1] [--captions burn] [--font <file.ttf>] [--out <file.mp4>]
         voices every line, places it where the original was said, and writes the video
         with the new voice, translated subtitles (a track and a .srt) and, with
         "--captions burn", the subtitles drawn on the picture.

The voice is a Microsoft neural voice (sent to Microsoft as text; see voices.md) or a
Piper voice (offline). A line a little long for its slot may push the next one back by
up to 0.6 seconds; past that it is spoken up to a quarter faster; past that nothing is
delivered and the lines to shorten are listed.
"--keep" leaves the original sound under the new voice at that volume (0 to 0.5; 0 when
left out). The original voice cannot be removed from music it is mixed with.

Run with:  uv run --with pillow dub.py ...     (or python, after: pip install pillow)
"""
import json
import os
import re
import shutil
import subprocess
import sys
import wave

from spoken import fail, ffmpeg, run, probe, load_transcript, sentences, write_srt, find_font, caption_png, overlay_args

HERE = os.path.dirname(os.path.abspath(__file__))
PIPER = re.compile(r"[a-z]{2,3}_[A-Z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)")
RATE = 48000
FASTEST = 1.25          # a voice sped up more than this sounds rushed
LATEST = 0.6            # seconds a line may start after the original did
GAP = 0.08              # a breath between two lines
CHARS_A_SECOND = 15     # about what a natural voice speaks


def options(argv):
    opts, rest = {}, []
    while argv:
        a = argv.pop(0)
        if a.startswith("--"):
            if not argv:
                fail(f"{a} needs a value", 2)
            opts[a[2:]] = argv.pop(0)
        else:
            rest.append(a)
    return opts, rest


def lines(argv):
    opts, rest = options(argv)
    if len(rest) != 1 or "out" not in opts:
        fail("usage: dub.py lines <transcript.json> --out <folder>", 2)
    transcript = load_transcript(rest[0])
    sents = sentences(transcript)
    total = float(transcript.get("seconds") or sents[-1]["to"] + 1)
    rows = []
    for i, s in enumerate(sents):
        slot = (sents[i + 1]["from"] if i + 1 < len(sents) else total) - s["from"] - GAP
        rows.append({"n": i + 1, "from": round(s["from"], 2), "slot": round(slot, 2), "fits": int(slot * CHARS_A_SECOND), "text": s["text"], "say": ""})
    os.makedirs(opts["out"], exist_ok=True)
    path = os.path.join(opts["out"], "lines.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"file": transcript.get("file"), "language": transcript.get("language"), "seconds": total, "lines": rows}, f, ensure_ascii=False, indent=1)
    print(f"{len(rows)} lines: {path}")
    print('Copy it to lines.<language>.json and fill each "say" with the translation, no longer than "fits" characters.')


def speak(rows, voice, work):
    """Voices every line with the same narrators the demo recorder uses."""
    spec = os.path.join(work, "dub.json")
    with open(spec, "w", encoding="utf-8") as f:
        json.dump({"voice": voice, "scenes": [{"id": f"l{r['n']:04d}", "say": r["say"]} for r in rows]}, f, ensure_ascii=False)
    if PIPER.fullmatch(voice):
        script, package = "narrate_piper.py", "piper-tts[alignment]==1.9.0"
    elif voice.endswith("Neural"):
        script, package = "narrate_edge.py", "edge-tts==7.4.2"
    else:
        fail(f'"{voice}" is neither a Microsoft neural voice (like es-ES-ElviraNeural) nor a Piper voice (like en_GB-cori-high). See references/voices.md.', 2)
    command = ["uv", "run", "--quiet", "--with", package] if shutil.which("uv") else [sys.executable]
    done = subprocess.run(command + [os.path.join(HERE, script), spec, work])
    if done.returncode != 0:
        fail("The voice step failed. Nothing was delivered.")
    spoken = json.loads(open(os.path.join(work, "narration.json"), encoding="utf-8").read())["scenes"]
    return {s["id"]: s for s in spoken}


def pieces(text, start, end, limit=42):
    """A translated line as subtitle pieces short enough to read, sharing its time by length."""
    words, parts, current = text.split(), [], ""
    for w in words:
        if current and len(current) + 1 + len(w) > limit:
            parts.append(current)
            current = w
        else:
            current = (current + " " + w).strip()
    if current:
        parts.append(current)
    total, at, out = sum(len(p) for p in parts) or 1, start, []
    for p in parts:
        length = (end - start) * len(p) / total
        out.append({"from": at, "to": at + length, "text": p})
        at += length
    return out


def make(argv):
    opts, rest = options(argv)
    if len(rest) != 2 or "voice" not in opts:
        fail("usage: dub.py make <video> <lines.xx.json> --voice <voice> [--keep 0.1] [--captions burn] [--font <file.ttf>] [--out <file.mp4>]", 2)
    video, book = rest
    keep = float(opts.get("keep", 0))
    if not 0 <= keep <= 0.5:
        fail("--keep is the original sound's volume under the new voice, 0 to 0.5", 2)
    try:
        rows = json.loads(open(book, encoding="utf-8").read())["lines"]
    except Exception:
        fail(f"{book} is not a lines file. Make one with: dub.py lines <transcript.json> --out <folder>", 2)
    empty = [r["n"] for r in rows if not str(r.get("say", "")).strip()]
    if empty:
        fail(f'These lines have no translation in "say": {", ".join(map(str, empty[:12]))}{" ..." if len(empty) > 12 else ""}', 2)
    source = probe(video)
    if not source["width"]:
        fail(f"{video} has no picture.", 2)
    total = source["seconds"]
    out = opts.get("out") or re.sub(r"\.[^.]+$", "", video) + "." + re.sub(r"^lines\.|\.json$", "", os.path.basename(book)) + ".mp4"
    work = os.path.join(os.path.dirname(os.path.abspath(out)), "dub-work")
    os.makedirs(work, exist_ok=True)
    spoken = speak(rows, opts["voice"], work)

    # Each line is laid where the original was said. A line that runs a little long may
    # push the next one back by up to LATEST seconds; past that it is spoken faster, and
    # past FASTEST nothing is delivered.
    TRIM = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
    def sound_of(path, speed=1.0):
        tempo = f",atempo={speed:.4f}" if speed > 1.001 else ""
        return subprocess.run([ffmpeg(), "-v", "error", "-i", path, "-af", TRIM + tempo, "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], capture_output=True).stdout

    late, placed, cursor = [], [], 0.0
    for i, r in enumerate(rows):
        path = os.path.join(work, spoken[f"l{r['n']:04d}"]["file"])
        raw = sound_of(path)
        length = len(raw) / 2 / RATE
        start = max(float(r["from"]), cursor)
        room = ((float(rows[i + 1]["from"]) + LATEST) if i + 1 < len(rows) else total) - GAP - start
        speed = max(1.0, length / room) if room > 0 else 9
        if speed > FASTEST:
            late.append(f"  line {r['n']}: {length:.1f}s of speech for {max(room, 0):.1f}s of room. Shorten it by about {max(1, round((1 - room * FASTEST / length) * 100))}%: \"{r['say'][:60]}\"")
            speed = FASTEST
        if speed > 1.001:
            raw = sound_of(path, speed)
        placed.append({"row": r, "start": start, "speed": speed, "length": len(raw) / 2 / RATE, "raw": raw})
        cursor = start + len(raw) / 2 / RATE + GAP
    if late:
        fail("Some lines are too long to be spoken in the time the original gives them:\n" + "\n".join(late) + "\nShorten them in the lines file and run again; nothing was delivered.")

    # One sound track the length of the video, each line laid in at its moment.
    track = bytearray(int(total * RATE) * 2 + RATE * 2)
    for p in placed:
        at = int(p["start"] * RATE) * 2
        track[at:at + len(p["raw"])] = p["raw"][:max(0, len(track) - at)]
    voice_wav = os.path.join(work, "voice.wav")
    with wave.open(voice_wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(bytes(track[:int(total * RATE) * 2]))

    subs = [x for i, p in enumerate(placed) for x in pieces(p["row"]["say"], p["start"], min(p["start"] + max(p["length"], 1.0), placed[i + 1]["start"] if i + 1 < len(placed) else total))]
    srt = re.sub(r"\.mp4$", "", out) + ".srt"
    write_srt(srt, subs)

    burn = opts.get("captions") == "burn"
    inputs, steps, last = [], "", "0:v"
    if burn:
        even = lambda n: int(n) // 2 * 2
        W, H = even(source["width"]), even(source["height"])
        font = find_font(" ".join(s["text"] for s in subs), opts.get("font"))
        for i, s in enumerate(subs):
            s["png"] = os.path.join(work, f"sub-{i:04d}.png")
            caption_png(s["png"], s["text"], W, H, font, 0.88)
        inputs, steps, last = overlay_args(subs)
        steps = f"[0:v]scale={W}:{H},setsar=1[base];" + steps
        last = f"[{last}]"
    n = len(inputs) // 2
    sound = (f"[{n + 1}:a]loudnorm=I=-16:TP=-1.5:LRA=11[new];[0:a]volume={keep}[old];[new][old]amix=inputs=2:normalize=0:duration=first[snd]"
             if keep > 0 and source["sound"] else f"[{n + 1}:a]loudnorm=I=-16:TP=-1.5:LRA=11[snd]")
    picture = ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p"] if burn else ["-c:v", "copy"]
    run(["-i", video] + inputs + ["-i", voice_wav, "-i", srt, "-filter_complex", ";".join(x for x in [steps, sound] if x),
         "-map", last, "-map", "[snd]", "-map", f"{n + 2}:0"] + picture +
        ["-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-c:s", "mov_text", "-movflags", "+faststart", "-t", f"{total:.3f}", out])

    got = probe(out)
    heard = subprocess.run([ffmpeg(), "-hide_banner", "-i", out, "-vn", "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    level = float((re.search(r"mean_volume: (-?[\d.]+) dB", heard) or [0, -91])[1])
    if abs(got["seconds"] - total) > 0.5 or not got["sound"] or level < -40:
        fail(f"The dubbed video did not come out right ({got['seconds']:.1f}s of {total:.1f}s, level {level:.0f} dB). Do not deliver {out}.")
    shutil.rmtree(work, ignore_errors=True)
    faster = [p for p in placed if p["speed"] > 1.001]
    print(f"dub OK: {out}")
    print(f"  {len(placed)} lines in the voice {opts['voice']}, level {level:.0f} dB" + (f"; {len(faster)} spoken faster to fit (the fastest {max(p['speed'] for p in faster):.2f}x)" if faster else "; every line fits at its natural speed"))
    print(f"  subtitles: a track in the video, and {srt}" + ("; also drawn on the picture" if burn else ""))


def main():
    argv = sys.argv[1:]
    if argv[:1] == ["lines"]:
        lines(argv[1:])
    elif argv[:1] == ["make"]:
        make(argv[1:])
    else:
        fail("usage: dub.py lines <transcript.json> --out <folder>   |   dub.py make <video> <lines.xx.json> --voice <voice>", 2)


main()
