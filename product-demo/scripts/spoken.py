"""Shared by clips.py and dub.py: turns a transcript (transcribe.py) into sentences and
short caption lines, writes subtitles, and draws caption pictures with Pillow (many
ffmpeg builds cannot draw text themselves)."""
import json
import os
import re
import shutil
import subprocess
import sys

FONT_PLACES = ["/usr/share/fonts", "/usr/local/share/fonts", os.path.expanduser("~/.fonts"), "/System/Library/Fonts",
               "/Library/Fonts", os.path.expanduser("~/Library/Fonts"), "C:\\Windows\\Fonts"]
LATIN = ["Inter-Bold", "DejaVuSans-Bold", "LiberationSans-Bold", "NotoSans-Bold", "Arial Bold", "arialbd", "segoeuib", "Helvetica", "FreeSansBold"]
# Scripts a Latin font cannot draw, and font families that can.
SCRIPTS = [
    (re.compile("[\u0900-\u097f]"), ["NotoSansDevanagari", "Lohit-Devanagari", "Nirmala", "Mangal", "KohinoorDevanagari", "Kohinoor.", "Devanagari Sangam MN"]),
    (re.compile("[\u0400-\u04ff]"), ["DejaVuSans-Bold", "NotoSans-Bold", "Arial Bold", "arialbd", "Helvetica"]),
    (re.compile("[\uac00-\ud7af]"), ["NotoSansCJK", "NotoSansKR", "AppleSDGothicNeo", "malgunbd", "malgun"]),
    (re.compile("[\u3040-\u30ff\u4e00-\u9fff]"), ["NotoSansCJK", "NotoSansJP", "NotoSansSC", "Hiragino Sans GB", "PingFang", "msyhbd", "msyh"]),
    (re.compile("[\u0600-\u06ff]"), ["NotoSansArabic", "NotoNaskhArabic", "GeezaPro", "arialbd"]),
]
_fonts = None


def fail(message, code=1):
    print(message, file=sys.stderr)
    sys.exit(code)


def ffmpeg():
    exe = shutil.which("ffmpeg")
    if not exe:
        fail("ffmpeg is missing: install it first.")
    return exe


def run(args):
    r = subprocess.run([ffmpeg(), "-hide_banner", "-y", "-v", "error"] + args, capture_output=True, text=True, errors="replace")
    if r.returncode != 0:
        fail("ffmpeg could not do a step:\n" + "\n".join(r.stderr.strip().splitlines()[-6:]))


def probe(path):
    """Length, picture size and whether there is sound."""
    r = subprocess.run([shutil.which("ffprobe") or "ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", path],
                       capture_output=True, text=True)
    if r.returncode != 0:
        fail(f"Could not open {path}. Is it a video file?")
    d = json.loads(r.stdout)
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), None)
    return {"seconds": float(d.get("format", {}).get("duration") or 0), "width": v and v.get("width"), "height": v and v.get("height"),
            "sound": any(s.get("codec_type") == "audio" for s in d.get("streams", []))}


def load_transcript(path):
    try:
        t = json.loads(open(path, encoding="utf-8").read())
        assert isinstance(t["segments"], list)
        return t
    except Exception:
        fail(f"{path} is not a transcript. Make one with transcribe.py.", 2)


def sentences(transcript, gap=0.8):
    """The transcript as sentences: cut after . ! ? and at any pause longer than `gap`."""
    words = [w for s in transcript["segments"] for w in s["words"]]
    out, current = [], []
    for i, w in enumerate(words):
        current.append(w)
        last = i + 1 == len(words)
        pause = 0 if last else words[i + 1]["from"] - w["to"]
        if last or re.search(r"[.!?…。！？][\"')\]]*$", w["text"]) or pause > gap:
            out.append({"from": current[0]["from"], "to": current[-1]["to"], "text": " ".join(x["text"] for x in current), "words": current})
            current = []
    for i, s in enumerate(out):
        s["before"] = s["from"] - (out[i - 1]["to"] if i else 0)        # the pause ahead of it
        s["after"] = (out[i + 1]["from"] - s["to"]) if i + 1 < len(out) else 9.0
    return out


def chunks(words, max_words=4, max_seconds=1.8, max_chars=22):
    """Caption lines of a few words, each shown from its first word until the next line."""
    out, current = [], []
    for i, w in enumerate(words):
        current.append(w)
        text = " ".join(x["text"] for x in current)
        last = i + 1 == len(words)
        nxt = None if last else words[i + 1]
        full = len(current) >= max_words or (nxt and (len(text) + 1 + len(nxt["text"]) > max_chars or nxt["to"] - current[0]["from"] > max_seconds))
        stop = re.search(r"[.!?,;:…。！？]$", w["text"]) and len(current) >= 2
        pause = nxt and nxt["from"] - w["to"] > 0.5
        if last or full or stop or pause:
            end = w["to"] + 0.25 if last or pause else nxt["from"]
            out.append({"from": current[0]["from"], "to": max(end, current[0]["from"] + 0.3), "text": text})
            current = []
    return out


def clock(seconds):
    ms = max(0, int(round(seconds * 1000)))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def write_srt(path, lines):
    with open(path, "w", encoding="utf-8") as f:
        for i, c in enumerate(lines, 1):
            f.write(f"{i}\n{clock(c['from'])} --> {clock(c['to'])}\n{c['text']}\n\n")


def find_font(text, chosen=None):
    """A bold font on this machine that can draw the text's script."""
    global _fonts
    if chosen:
        if not os.path.isfile(chosen):
            fail(f"There is no font file at {chosen}.", 2)
        return chosen
    if _fonts is None:
        _fonts = []
        for place in FONT_PLACES:
            for root, _dirs, files in os.walk(place):
                if root.count(os.sep) - place.count(os.sep) > 4:
                    continue
                _fonts += [os.path.join(root, f) for f in files if f.lower().endswith((".ttf", ".otf", ".ttc"))]
    wanted = next((names for pattern, names in SCRIPTS if pattern.search(text or "")), LATIN)
    for name in wanted:
        bold = [p for p in _fonts if os.path.basename(p).lower().startswith(name.lower())]
        if bold:
            return sorted(bold, key=lambda p: ("bold" not in os.path.basename(p).lower(), len(p)))[0]
    if wanted is not LATIN:
        fail("No font on this machine can draw this language's script, so captions would be empty boxes. Install one (a Noto font for the script) or pass --font <file.ttf>.")
    return _fonts[0] if _fonts else None


def caption_png(path, text, width, height, font_file, y_share=0.8):
    """One caption line as a see-through picture the size of the frame: white words on a
    dark rounded bar, shrunk to fit the width."""
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    size = round(min(width, height) * 0.058)
    while True:
        font = ImageFont.truetype(font_file, size) if font_file else ImageFont.load_default()
        box = draw.textbbox((0, 0), text, font=font)
        tw, th = box[2] - box[0], box[3] - box[1]
        if tw <= width * 0.86 or size <= 14 or not font_file:
            break
        size -= 2
    pad_x, pad_y = round(size * 0.55), round(size * 0.38)
    x, y = (width - tw) / 2, height * y_share - th / 2
    draw.rounded_rectangle([x - pad_x, y - pad_y, x + tw + pad_x, y + th + pad_y], radius=round(size * 0.35), fill=(12, 16, 24, 218))
    draw.text((x - box[0], y - box[1]), text, font=font, fill=(255, 255, 255, 255))
    img.save(path)


def overlay_args(pngs):
    """ffmpeg inputs and a filter chain that shows each caption picture during its time.
    Returns (input arguments, filter text, name of the last video pad); the video to draw
    on must be the pad [base]."""
    inputs, steps, last = [], [], "base"
    for i, c in enumerate(pngs):
        inputs += ["-i", c["png"]]
        steps.append(f"[{last}][{i + 1}:v]overlay=enable='between(t,{c['from']:.3f},{c['to']:.3f})'[v{i}]")
        last = f"v{i}"
    return inputs, ";".join(steps), last
