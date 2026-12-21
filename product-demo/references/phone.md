# Filming a product on a phone

Set `"device": "phone"` in the shot list. The product opens at a phone's size (440 x 860
points, three pixels to a point), told that it is on a phone, and is driven by real touch.
The clip is vertical (1080 x 1920): a drawn phone in the middle, the heading above it, the
captions below, nothing over the product.

```json
{
  "name": "tasks-on-mobile",
  "device": "phone",
  "captions": { "style": "reveal", "weight": 400, "background": 0.85 }
}
```

A working example: `selftest/phone.json` with `selftest/phone.html`.

## What changes

- **Touch, not a pointer.** `click` is a tap, with a fingertip dot that shows only while it
  touches. `scroll` is a swipe: `dy` is how far the page moves (`dx` for sideways), and a
  long one becomes several swipes. `move` is refused: a phone has nothing to hover with.
- **A swipe starts in the middle of the screen,** or of its `target`. Give a `target` when
  the part that scrolls is smaller than the screen (a sheet, a row of cards): a swipe that
  starts outside it scrolls nothing. The whole swipe stays inside the target, so a short
  panel takes several short ones.
- **Hover tooltips are hidden** (`[role=tooltip]`), because a phone never shows them. Add a
  product's own to `hide` if one slips through.
- **Text is larger.** A phone clip is watched small: headings are 54 px and captions about
  45 px. 31 px captions were tried and could not be read. Lines are 38 characters at most.
- **Keys are not drawn;** the status bar shows the time of the recording.
- `shape`, `viewport`, `look` and `frame` do not apply and are refused.

## Before recording

- Walk the workflow at 440 px wide first: menus fold away and panels become sheets.
- Close anything the clip should not open on, including an app-install banner.
- A page that is not made for phones is refused, with the width it laid itself out at.
- Zoom sparingly: the phone is already close. One zoom of 1.25x or more is still needed;
  a button in a corner or one card is a good subject. A row as wide as the screen is not.
- An app's own "zoom to item" can land far too close and look blurred. Close the panel and
  let the camera do it.
