# Motion graphics

Read this when the person asks for a callout, a spotlight, a big claim, a number, a
before and after, a success moment, a window bar, a progress line, a logo sting, or a
different way for title cards to arrive.

None of these is on by default except motion blur. Use one only where it helps the
viewer follow the workflow: a clip with an effect in every scene is harder to watch, not
easier. One or two a clip is the usual amount.

## Effects placed as steps

Each is a step in a scene. The screen holds while it plays (`"wait": false` lets the
next step carry on under it). `ms` is how long it stays, from 900 to 8000.

| Step | What the viewer sees | Fields |
|---|---|---|
| `callout` | a ring settles onto a control, with a short label beside it | `target` (or `rect`), `text` (32 characters at most), `ms` (2400) |
| `spotlight` | the screen dims, except one area | `target` (or `rect`), `pad` (10), `ms` (2400) |
| `claim` | a few large words over the dimmed screen, arriving one at a time | `text` (28 characters at most), `ms` (2200) |
| `stat` | a number counts up to its value, with a label under it | `value`, `from` (0), `prefix`, `suffix`, `label` (32 characters at most), `ms` (2600) |
| `celebrate` | a tick pops in with a small burst in the product's colour | `target` (left out: the middle of the screen), `ms` (1500) |
| `snapshot` | nothing: it remembers the screen as it is now | `as`, a name |
| `compare` | the remembered screen covers the left half, a divider between, then gives way | `with` (a snapshot's name), `before`, `after` (the two labels), `ms` (3200) |
| `cutaway` | a still picture fills the screen, pushing in slowly, with its credit in a corner | `file` (jpg, png, webp or svg beside the shot list), `ms` (3200) |

```json
{ "do": "callout", "target": "css=#search", "text": "Search starts here" },
{ "do": "snapshot", "as": "before" },
{ "do": "click", "target": "text=Apply" },
{ "do": "focus", "wide": true },
{ "do": "compare", "with": "before" },
{ "do": "stat", "value": 3, "suffix": "x", "label": "faster than scrolling" },
{ "do": "celebrate", "target": "css=#saved" }
```

Rules the gate holds them to:

- An effect that points at a place (`callout`, `spotlight`, `celebrate` with a target)
  must be on camera for its whole length. Focus on its area first, or go wide.
- `claim`, `stat` and `compare` take the whole screen: two of them never overlap.
- A `compare` needs a `snapshot` earlier in the shot list. Take both at the same camera
  position and scroll position, or the two halves will not line up.
- In the `launch` look a detail the camera is on is lifted in front of the screen, so a
  `spotlight` or `compare` behind it would not be seen. Go wide first. A `callout`
  inside the lifted detail is drawn on it.
- Every number in a `stat` and every word in a `claim` must be true of the product. Ask
  the person for the figure; never make one up.
- The words follow the on-screen text rules: no long dash, short, and translated under
  `languages.<code>.effects` (the original text mapped to its translation).

## Settings for the whole clip

| Field | What it does |
|---|---|
| `"frame": "browser"` | draws a window bar (three dots and an address) around the screen; a wide clip then shows the screen as a card on the product's page colour. `"address"` sets the text; left out, it is the host of `url` |
| `"progress": "bar"` | a thin line along the foot of the screen that fills as the footage plays; `"chapters"` cuts it into one piece per section |
| `"transition": "slide"` | `launch` look only: how each title card arrives. `dissolve` (default), `slide` or `wipe` |
| `"cover": { "sting": true }` | opens on the product's logo alone for a second and a half (it pops in, with two soft notes) before the cover. Needs a logo: `cover.logo`, or an icon found on the page |
| `"motionBlur": false` | turns off the blur drawn on camera moves and fast pointer travel (on by default) |

## What was left out, and why

- **Lower third** (a name and role strip): it belongs under a person on camera, and these
  clips show none.
- **Speeding through a wait**: each scene is timed to its narration, so there is no dead
  time to skip. To shorten a long typed entry, give `type` a smaller `delay`.
- **A device mockup** (a phone or laptop around the screen): the window bar is the one
  frame offered.
