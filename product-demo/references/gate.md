# What the gate checks

| Group | Fails when |
|---|---|
| File | no video, wrong size, length off from cover + recording, raw footage below twice the viewport |
| Closing slide (when there is one) | a title of 4 words or more, a line of 60 characters or more, held for less time than the voice or a reader needs, not read aloud |
| Cover | no title or sub-header, a title of 4 words or more, a sub-header of 60 characters or more, held for less time than the voice or a reader needs, not read aloud, not styled from the product's page, a title heavier than semibold |
| Coverage | no list of interactions, an interaction tied to no scene, a scene that shows none of them |
| Sections | a scene under no heading, a heading too long for one short line, any stretch of footage with no heading on screen |
| Zoom | no zoom of 1.25x+, never back to the whole screen, footage not opening and closing wide, above 2.2x, crop leaves the frame, a focus too large to zoom, a click off camera |
| Press | a click with no control to highlight, a key press with no key to show, a tap on a phone clip with no fingertip |
| Effects (when the shot list has any) | an effect that points at a place while it is off camera, an effect running past the end of the recording, two full-screen effects (claim, stat, compare) at once, a compare with no earlier snapshot, a spotlight or compare behind a lifted detail in the launch look |
| Captions | no style chosen, a scene without a caption, a caption over its style's row limit or wider than the frame, a caption not starting on its first spoken word, a voice that gave no word timings, on screen too briefly to read, a long dash, no subtitle track |
| Voice | a robotic voice, no audio track, a scene whose narration is silent or longer than its scene |

A silent cut (`--silent`) is held to everything except the voice, and its pass says so:
`gate PASS (silent cut, for approval)`.

The shot list rules (cover, sections, dashes, narration present) are also checked before
anything is voiced, so a bad shot list costs seconds, not a render.
