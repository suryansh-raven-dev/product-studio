# Caption styles

Sixteen looks, grouped into five families by how they treat the words.

| # | id | Name | Family | Look |
|---|---|---|---|---|
| 1 | `subtitle` | Subtitle | Plain | white sentence case, dark outline, one line, low |
| 2 | `spotlight` | Spotlight | Spoken word | bold capitals; the spoken word turns yellow |
| 3 | `punch` | Punch | One word | one huge bold word at a time, popping in |
| 4 | `tag` | Tag | Spoken word | sentence case; the spoken word sits in a coloured box |
| 5 | `surge` | Surge | Spoken word | large capitals; the spoken word turns green and swells |
| 6 | `airy` | Airy | Plain | light, widely spaced capitals over two rows |
| 7 | `shout` | Shout | Display | short groups of heavy green capitals, higher in the frame |
| 8 | `marker` | Marker | Display | warm yellow text with a thick dark outline, one line |
| 9 | `note` | Note | Display | dark text on a white paper strip near the top |
| 10 | `sprint` | Sprint | Spoken word | bold italic capitals; the spoken word turns yellow |
| 11 | `reveal` | Reveal | Fill as spoken | a dark teleprompter bar; words light up as they are spoken |
| 12 | `chapter` | Chapter | Display | orange serif text over two rows |
| 13 | `fill` | Fill | Fill as spoken | two rows of capitals filling with purple as they are spoken |
| 14 | `neon` | Neon | Spoken word | glowing pink text; the spoken word burns white |
| 15 | `duet` | Duet | Plain | a thin first row over a bold second row |
| 16 | `bar` | Bar | Plain | white regular text on a dark rounded bar, one line |

What to recommend, when asked:
- **A product walkthrough, tutorial or anything people will watch to learn:** a plain
  style. `bar` reads on any screen, busy or blank; `subtitle` is lighter.
- **A `square` or `vertical` clip:** recommend a spoken-word style first. A feed is
  often watched with the sound off and at arm's length, where the larger, moving caption
  is what gets read; `bar` and `subtitle` stay the quiet choice for a tutorial.
- **A short teaser for social feeds, fast speech:** a spoken-word style (`spotlight`, `tag`,
  `sprint`) or `fill`. They pull the eye to the caption, away from the product, so
  they suit clips where the voice carries the message.
- **A hook or punchline of a few words:** `punch`. Not for a whole walkthrough.
- **A branded series:** one display look kept across every clip, with the product's
  accent (`"accent": "product"`).
- Product screens are often white, which is why every style without a background wears a
  dark outline. `note` and `shout` sit higher and can cover the product: check the
  full-size preview against the scenes before agreeing to them.
- For a clip shown to colleagues or customers who want it calm: `reveal` at `"size": 28,
  "weight": 400, "background": 0.85` (45 px on a phone clip, which is its own default).
- One style per clip, and the same style across a series.
