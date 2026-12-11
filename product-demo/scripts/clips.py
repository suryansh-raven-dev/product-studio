"""Turns one long recording (a webinar, a demo call, a talk) into short clips.

  1. transcribe.py <video> --out <folder>             the words and their timings
  2. clips.py find <folder>/transcript.json --out <folder> [--min 20] [--max 60] [--count 8]
         lists stretches that start and end cleanly, best first: candidates.json and
         candidates.md. It judges the cut points, not the meaning: read them, keep the
         ones that make one point and stand alone, and change "from"/"to" (seconds) in
         candidates.json where a cut should move.
  3. clips.py cut <video> <folder>/candidates.json --pick 1,3 [--shape 9:16|1:1|16:9|source]
         [--fit blur|fill] [--captions off] [--font <file.ttf>] [--out <folder>]
         cuts the picked ones: clip-01.mp4 ... with captions a few words at a time, an
         even sound level, a subtitle track and a .srt beside each.

Run with:  uv run --with pillow clips.py ...     (or python, after: pip install pillow)
"--fit blur" (the default) keeps the whole picture, over a blurred copy that fills the
new shape; "fill" crops the sides away instead.
"""
import json
import os
import re
import sys

from spoken import fail, run, probe, load_transcript, sentences, chunks, write_srt, find_font, caption_png, overlay_args

SIZES = {"9:16": (1080, 1920), "1:1": (1080, 1080), "16:9": (1920, 1080), "4:5": (1080, 1350)}
WEAK_STARTS = {"and", "but", "so", "because", "which", "or", "also", "then", "that", "it", "this", "they", "he", "she"}
HOOKS = re.compile(r"^(how|why|what|when|here'?s|imagine|most|the (best|biggest|one|first|only|real)|if you|you (can|don'?t|need)|stop|never|did you)\b", re.I)


def options(argv, flags=()):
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


def score(group):
    """How cleanly a run of sentences would stand as a clip, and why."""
    first, last = group[0], group[-1]
    seconds = last["to"] - first["from"]
    words = sum(len(s["words"]) for s in group)
    points, why = 0.0, []
    opener = re.sub(r"\W", "", first["words"][0]["text"]).lower()
    if first["before"] >= 0.4:
        points += 1; why.append("starts after a pause")
    if opener in WEAK_STARTS:
        points -= 1.5; why.append(f'opens on "{first["words"][0]["text"]}", which leans on what came before')
    if last["after"] >= 0.4:
        points += 1; why.append("ends on a pause")
    if first["text"].rstrip().endswith("?"):
        points += 1; why.append("opens with a question")
    elif HOOKS.search(first["text"]):
        points += 0.5; why.append("opens with a hook")
    if re.search(r"\d", first["text"]):
        points += 0.5; why.append("leads with a number")
    if len(first["words"]) <= 14:
        points += 0.5
    rate = words / seconds if seconds else 0
    if 1.8 <= rate <= 3.6:
        points += 1
    else:
        why.append("slow, with long gaps" if rate < 1.8 else "very fast speech")
    inner = sum(max(0, s["before"] - 0.6) for s in group[1:])
    if inner / seconds > 0.2:
        points -= 1; why.append("long silences inside")
    return round(points, 2), why


def find(argv):
    opts, rest = options(argv)
    if len(rest) != 1 or "out" not in opts:
        fail("usage: clips.py find <transcript.json> --out <folder> [--min 20] [--max 60] [--count 8]", 2)
    low, high, count = float(opts.get("min", 20)), float(opts.get("max", 60)), int(opts.get("count", 8))
    if not 5 <= low < high <= 180:
        fail("--min and --max are seconds, between 5 and 180, min below max", 2)
    transcript = load_transcript(rest[0])
    sents = sentences(transcript)
    found = []
    for i in range(len(sents)):
        best = None
        for j in range(i, len(sents)):
            seconds = sents[j]["to"] - sents[i]["from"]
            if seconds > high:
                break
            if seconds >= low:
                points, why = score(sents[i:j + 1])
                points += 0.5 * (1 - abs(seconds - (low + high) / 2) / (high - low))  # nearer the middle length
                if best is None or points > best["score"]:
                    best = {"from": round(max(0, sents[i]["from"] - 0.15), 2), "to": round(sents[j]["to"] + 0.25, 2), "score": round(points, 2),
                            "why": why, "text": " ".join(s["text"] for s in sents[i:j + 1])}
        if best:
            found.append(best)
    if not found:
        fail(f"No stretch of {low:.0f} to {high:.0f} seconds starts and ends on a sentence. Try a wider --min and --max.", 3)
    kept = []
    for c in sorted(found, key=lambda c: -c["score"]):
        overlap = max((min(c["to"], k["to"]) - max(c["from"], k["from"])) / min(c["to"] - c["from"], k["to"] - k["from"]) for k in kept) if kept else 0
        if overlap < 0.3:
            kept.append(c)
        if len(kept) >= count:
            break
    for n, c in enumerate(kept, 1):
        c["n"], c["seconds"] = n, round(c["to"] - c["from"], 1)
    os.makedirs(opts["out"], exist_ok=True)
    book = os.path.join(opts["out"], "candidates.json")
    with open(book, "w", encoding="utf-8") as f:
        json.dump({"file": transcript.get("file"), "transcript": os.path.abspath(rest[0]), "clips": kept}, f, ensure_ascii=False, indent=1)
    stamp = lambda s: f"{int(s // 60)}:{int(s % 60):02d}"
    lines = ["# Clip candidates", "",
             "Ranked by how cleanly each starts and ends, not by what it says. Read them: keep the ones that make one point and need nothing before them. Move a cut by changing \"from\" or \"to\" in candidates.json.", ""]
    for c in kept:
        lines += [f"## {c['n']}. {stamp(c['from'])} to {stamp(c['to'])} ({c['seconds']}s, score {c['score']})", "",
                  ("Why: " + "; ".join(c["why"]) + ".") if c["why"] else "Why: an even stretch of speech.", "", "> " + c["text"], ""]
    with open(os.path.join(opts["out"], "candidates.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    for c in kept:
        print(f"{c['n']:>2}. {stamp(c['from'])}-{stamp(c['to'])}  {c['seconds']:>5}s  score {c['score']:>4}  {c['text'][:70]}")
    print(f"\ncandidates: {os.path.join(opts['out'], 'candidates.md')}")


def cut(argv):
    opts, rest = options(argv)
    if len(rest) != 2 or "pick" not in opts:
        fail("usage: clips.py cut <video> <candidates.json> --pick 1,3 [--shape 9:16|1:1|16:9|4:5|source] [--fit blur|fill] [--captions off] [--font <file.ttf>] [--out <folder>]", 2)
    video, book = rest
    shape, fit = opts.get("shape", "source"), opts.get("fit", "blur")
    if shape != "source" and shape not in SIZES:
        fail(f'--shape is one of: source, {", ".join(SIZES)}', 2)
    if fit not in ("blur", "fill"):
        fail("--fit is blur or fill", 2)
    try:
        plan = json.loads(open(book, encoding="utf-8").read())
        picks = [next(c for c in plan["clips"] if c["n"] == int(n)) for n in opts["pick"].split(",")]
    except (StopIteration, ValueError, KeyError, OSError):
        fail(f"--pick names numbers from {book} (for example --pick 1,3).", 2)
    source = probe(video)
    if not source["width"] or not source["sound"]:
        fail(f"{video} needs both a picture and sound.", 2)
    words = [w for s in load_transcript(plan["transcript"])["segments"] for w in s["words"]]
    out = opts.get("out") or os.path.dirname(os.path.abspath(book))
    work = os.path.join(out, "clip-work")
    os.makedirs(work, exist_ok=True)
    even = lambda n: int(n) // 2 * 2
    W, H = SIZES[shape] if shape != "source" else (even(source["width"]), even(source["height"]))
    same = abs(W / H - source["width"] / source["height"]) < 0.02
    if same:
        base = f"[0:v]scale={W}:{H},setsar=1[base]"
    elif fit == "fill":
        base = f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1[base]"
    else:
        base = (f"[0:v]split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=24:2,eq=brightness=-0.12[bg];"
                f"[b]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[base]")
    # Captions sit under the picture when it is letterboxed into a taller shape, else near the foot.
    shown = min(H, W * source["height"] / source["width"])
    y_share = 0.84 if same or fit == "fill" or (H - shown) / 2 < H * 0.12 else (H / 2 + shown / 2 + (H - shown) / 4) / H
    made = []
    for c in picks:
        start, end = float(c["from"]), min(float(c["to"]), source["seconds"])
        length = end - start
        if length < 3:
            fail(f"Clip {c['n']} would be {length:.1f}s long: check its \"from\" and \"to\".", 2)
        inside = [{"text": w["text"], "from": max(0, w["from"] - start), "to": min(length, w["to"] - start)} for w in words if w["from"] >= start - 0.05 and w["to"] <= end + 0.3]
        lines = chunks(inside)
        name = f"clip-{c['n']:02d}"
        srt = os.path.join(out, name + ".srt")
        write_srt(srt, lines)
        inputs, steps, last = [], "", "base"
        if opts.get("captions", "on") != "off" and lines:
            font = find_font(" ".join(l["text"] for l in lines), opts.get("font"))
            for i, l in enumerate(lines):
                l["png"] = os.path.join(work, f"{name}-{i:03d}.png")
                caption_png(l["png"], l["text"], W, H, font, y_share)
            inputs, steps, last = overlay_args(lines)
        sound = f"[0:a]loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:d=0.12,afade=t=out:st={max(0, length - 0.18):.3f}:d=0.18[snd]"
        target = os.path.join(out, name + ".mp4")
        run(["-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", video] + inputs + ["-i", srt,
             "-filter_complex", ";".join(x for x in [base, steps, sound] if x),
             "-map", f"[{last}]", "-map", "[snd]", "-map", f"{len(inputs) // 2 + 1}:0",
             "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30",
             "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-c:s", "mov_text", "-movflags", "+faststart", "-t", f"{length:.3f}", target])
        got = probe(target)
        if abs(got["seconds"] - length) > 0.5 or not got["sound"] or got["width"] != W:
            fail(f"{name}.mp4 did not come out right ({got['seconds']:.1f}s, expected {length:.1f}s). Nothing was delivered for it.")
        for l in lines:
            if l.get("png"):
                os.remove(l["png"])
        made.append(target)
        print(f"{name}.mp4: {length:.1f}s, {W}x{H}, {len(lines)} caption lines")
    try:
        os.rmdir(work)
    except OSError:
        pass
    print("\nclips OK:\n" + "\n".join("  " + m for m in made))


def main():
    argv = sys.argv[1:]
    if argv[:1] == ["find"]:
        find(argv[1:])
    elif argv[:1] == ["cut"]:
        cut(argv[1:])
    else:
        fail("usage: clips.py find <transcript.json> --out <folder>   |   clips.py cut <video> <candidates.json> --pick 1,3", 2)


main()
