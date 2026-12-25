# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. The name is the idea: the sky over
Dubai, set in stone. A live artwork of banded stone lies behind the page and can be played with (see
[ART.md](ART.md)); the words in front of it are large, plain and few.

## Positioning and voice

- **What the firm does.** Investment advisory and management consulting. The page presents five disciplines:
  Investment Advisory, Management Consulting, Programme Management, Implementation & Oversight, and Strategic
  Insights. The line is *Investment. Insights. Implementation.*
- **Voice.** Plain, senior and calm. Short sentences, no jargon, and not too technical. Say what we do and
  how; avoid adjectives about ourselves.
- **Language.** English only.

### Content rules

- **No names.** Never name clients, counterparties, programmes or individuals, and make no partnership or
  affiliation claims with named firms.
- **Legal copy stays verbatim.** That covers the footer disclaimer, the privacy page, `© 2024–2026`, and the
  legal name *Skystone Partners L.L.C-FZ* in the footer and structured data.
- **Retired positioning stays gone.** Construction, real estate and the earlier regional framing no longer
  describe the firm and must not come back.
- **No returns.** A growing stone is only a growing stone. Never show figures, multiples or charts in the artwork.
- **The check guards this.** `npm run check` fails if retired terms appear on the page. Private terms can be
  added to `tools/banned.local.txt`, which is not committed.

## Type

Two families from Google Fonts. **Marcellus**, whose letters are drawn like inscriptions cut in stone, for anything
to be looked at. **Geist** for anything to be read.

| Role | Face | Size |
| --- | --- | --- |
| The name, and the five words | Marcellus | as wide as the screen allows; drawn in the artwork |
| Clients heading | Marcellus | `clamp(3.4rem, 20.2vw, 23rem)`, thickened so the stone shows through it |
| Section headings | Marcellus | `clamp(2.7rem, 1.2rem + 6.2vw, 7rem)`; the second clause takes a colour from the hour |
| Lede | Geist 400 | `clamp(1.2rem, 1.05rem + .75vw, 1.65rem)` |
| Body | Geist 400 | 17 to 19px, line height 1.6 |
| Bar, buttons | Geist 500 | 15 to 16px |

## Colour

There is no fixed palette. Every colour comes from the height of the sun over Dubai: noon is turquoise, sunset is
violet and coral, midnight is near black with silver seams. `sky.js` holds a set of colours for each height and
mixes between them. Two things do not change: `--ink` (`#11151d`) for text on white stone, and white for text on
coloured stone.

White type on stone must reach 4.5:1 (3:1 for headings) at every hour. Use `data-quiet` on the element rather than a
shadow or a panel.

## Layout

1. **The slab.** The headline at top left, the name across the foot, the sun wherever it is.
2. **Practice and services.** One sheet of white stone. No panels; the text is on the stone.
3. **Five pieces.** Each fills the screen, with a small paper label like those beside works in a gallery.
4. **Process.** One stone, worked through four stages as the page scrolls.
5. **Clients.** Cut paper over moving stone.
6. **Contact.** The email address first; the visitor's own stone beside it.
7. **Footer.** The hour comes back to now.

Each part is a sheet of stone that slides over the last, with a thin metal edge. The gutter is
`clamp(20px, 4.2vw, 72px)` and the maximum width is 1440px.

## Accessibility

- The canvas is `aria-hidden`, and nothing is said only in it. The sun is a slider that works from the keyboard, with
  the time in words.
- Every piece has a **Show me** button. The still button stops all movement, and reduced motion starts it stopped.
- Sound is off until it is asked for.
- Touch never blocks scrolling.
