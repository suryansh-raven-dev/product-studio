# The "launch" look

A product launch film, not a screen recording: the product floats on a soft backdrop in
its own colour, every part opens on a card of words, and nothing ever cuts hard. Use it
for an announcement, a landing page or a keynote; use `plain` for a how-to that should
show the screen as it is.

Ask for it with `"look": "launch"` in the shot list.

This file has two parts: what the look is (studied frame by frame from a 112-second
launch film for a software product), and how much of it the skill makes today.

## What the look is

### Rhythm

- About 40 shots in under two minutes: a new picture every 2 to 4 seconds. No shot is
  held still for longer than a breath.
- The film alternates two kinds of shot: **words** (a line of white text alone on the
  backdrop, 3 to 4 seconds) and **product** (one piece of the interface, 2 to 6 seconds).
  Words set up a question or name a feature; the product answers it.
- It opens on a real-world object (a paper document), not on the product, and reaches the
  product's name only after about 12 seconds.
- It ends on the logo alone, then a three-word promise with one line under it saying
  where to go next.

### The stage

- The product never fills the frame. It sits as a rounded card in the middle of a
  backdrop, with air all round it.
- The backdrop is one hue, the brand's accent, as a gradient: deep at the top, almost
  white at the bottom. Broad diagonal bands of light cross it and drift slowly. It is
  deep behind words and pale behind the product, so the product stays the brightest thing.
- Cards have large soft corners, a hairline of light on the edge, and a wide glow below
  in the accent, like frosted glass lit from behind. No hard drop shadows, no outlines
  in dark ink.
- One hue only. The interface brings its own colours (status greens and reds, a chart);
  the film adds none.

### Words on screen

- One geometric sans-serif, medium weight, white, centred, in sentence or title case.
  Never bold, never uppercase, never more than two lines.
- Words arrive one at a time, left to right, about a tenth of a second apart. Each fades
  up out of a blur and rises a few pixels as it sharpens. A word still arriving is
  fainter than one that has landed.
- A card of words leaves the way it came: it softens into a blur and fades while the
  next picture is already forming underneath.
- A big number counts up to its value and gains its label only once it stops.

### Transitions

- No hard cuts between different pictures. Every change is a blur dissolve: the
  outgoing picture grows slightly, blurs and fades; the incoming one starts slightly
  small and blurred, and settles as it sharpens. About a third to half a second.
- Words to product: the backdrop lightens from deep to pale while the card settles in.
- Product to a detail: everything round the detail fades and blurs into the backdrop
  until the detail stands alone on its own small card, then the camera moves in on it.
- Detail back to the whole: the surrounding interface fades back in round it.

### Motion

- Nothing is ever still. A card that is being read still breathes: a very slow drift
  or a scale change of about one percent.
- Everything eases out: quick to start, slow to settle. No bounce, no overshoot.
- Groups arrive staggered. Four cards land one after another, a tenth of a second
  apart, never together.
- Depth is used sparingly: a page tilted back in perspective and drifting, a phone
  rising from the bottom edge. One such shot every twenty seconds, not every shot.
- Moving the camera in on a detail blurs the frame for the length of the move
  (motion blur), so a fast move reads as speed, not as a jump.

### Pointer and presses

- The pointer appears only when something is actually pressed, and is small and plain.
- A press is quiet: the control answers in the accent colour; no ring of another colour.

### What it leaves out

- No talking head, no screen chrome (browser bar, tabs, desktop), no stock footage.
- No caption bar: the words on screen are the title cards. (This skill still burns in
  captions, because a clip is often watched muted; choose a quiet style.)

## The palette comes from the product

The reference film is painted in its product's brand colour. This look does the same
job for any product: it never brings colours of its own.

- The recorder reads the product's page colour, text colour, accent, and the typefaces
  of its largest heading and its body text.
- **Paper** backdrop: for a product that is mostly neutral and keeps its accent for
  links and buttons (an encyclopedia, a document tool). Title cards are the product's
  own paper and ink, set in its heading typeface, with a short rule in the accent. The
  closing card is the reverse: ink as the ground, paper as the words.
- **Accent** backdrop: for a product that wears its brand colour broadly. Title cards are
  the accent, darkened until white words read on it.
- The choice is made from the footage (how much of the screen wears the accent); set
  `"backdrop": "paper"` or `"backdrop": "accent"` in the shot list to choose yourself.
- Words must read: the quality check measures the contrast of the words on every title
  card against the lightest part of its backdrop and refuses a clip under 4.5 to 1.

## What the skill makes today

| Part of the look | In `"look": "launch"` |
|---|---|
| Product as a floating card on a backdrop in its own palette, drifting bands of light | Yes |
| Glass card: soft corners, hairline of light, accent glow | Yes |
| Cover, section title cards and closing as words on the backdrop | Yes |
| Words arriving one at a time out of a blur | Yes |
| Blur dissolve between title cards and the product, in both directions | Yes |
| The card always breathing | Yes |
| Presses answered in the accent colour | Yes |
| The product waits behind a title card, so nothing happens unseen | Yes |
| A detail lifted out on its own card while the rest of the screen falls back, soft and faint | Yes: wherever the shot list focuses on a control or an area |
| Tilted, in-perspective shots | Not yet |
| Counting numbers, staggered groups of cards | Not yet |
| Motion blur on camera moves | Not yet |
| Music | Yes, when asked for: the person's own track or a free one found by `find.mjs`, under the voice (SKILL.md, "Background music") |

## Writing a shot list for it

- Give every feature its own `section`: each new section is a title card, and the title
  cards are the film's rhythm. Aim for five to seven, each two to four words.
- Keep each scene short: one action, one sentence of narration.
- Each title card adds about two seconds, during which the product waits. A clip with
  six sections is about twelve seconds longer than the same clip in `plain`.
- A `focus` step on a control or an area lifts that detail out on its own card; a focus
  on most of the screen does not. Give the detail room with `pad`.
- Choose a quiet caption style (`bar` or `subtitle`); the loud ones fight the title cards.
