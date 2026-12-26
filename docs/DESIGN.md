# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. The page is one quiet, monumental
building of pale stone, and the only thing that moves is the light (see [BUILDING.md](BUILDING.md)).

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
- **The building is a picture of the firm, not of its business.** So there are no towers, skylines, homes, plans,
  cranes or people, and no words about building. It is one wall, a few rooms, sky, sea and light.
- **The check guards this.** `npm run check` compares every page with the approved copy in `tools/copy.txt` and fails if
  retired terms appear. Private terms can be added to `tools/banned.local.txt`, which is not committed.

## What each part says

| Part | Room | Why |
| --- | --- | --- |
| The name | "Sky" is cut through to the sky, "stone" stands out, the full stop is the sun | The name explains itself |
| Under the offer | A hall of piers, open to the sky, at half past eight | A firm you can walk into |
| Practice | The open wall, with the shadow of a wing of the building | Reading comes first |
| Four facts | Four fins, each with its shadow | Things that can be measured |
| Investment Advisory | One round opening in the roof; one disc of light | Everything on one point |
| Management Consulting | Slats that order the light | Structure |
| Programme Management | Four arches in a line, and the sea | Many parts, one axis |
| Implementation & Oversight | A stair that climbs into daylight | Step by step, to the end |
| Strategic Insights | A dark room and one upright line of light | A clear line |
| Process | A sundial, whose shadow goes from stage one to stage four | Long horizons |
| Clients | Four stones on a terrace, each cut in its own way | Four kinds of client, one material |
| Contact | A water court at sunset, where half a circle and its reflection make the full stop of the name | The day ends well |

## Type

**Hedvig Letters Serif** for everything cut into the stone and for headings; **Geist** for reading, for the name and
for buttons. Both are loaded from Google Fonts.

| Role | Size | Notes |
| --- | --- | --- |
| Display (section titles) | `clamp(38px, 5.95vw, 138px)`, large `8.5vw` | Carved. The second clause is painted burnt orange |
| Offer (h1) | `clamp(27px, 2.84vw, 66px)` | Carved, two lines on a desktop |
| Lede | `clamp(20px, 2.02vw, 34px)` | Geist 400 |
| Headings (h3) | `clamp(22px, 1.65vw, 28px)` | Hedvig Letters Serif |
| Body | 17px / 1.62 | 16.5px on phones, 19px from 1800px |

Nothing is set smaller than 15px.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#0B0C10` | Text on stone; the small button in the bar |
| `--paper` | `#F4F2EE` | Text on the dark ground |
| `--accent` | `#F2A65E` | The sun: the full stop of the name, the main button, the ball of the dial, headings on dark stone |
| `--earth` | `#8A3F0F` | The second clause of a heading |
| `--wall` | changes with the hour | The bar at the top and the phone menu take the stone's colour of the moment |

The stone is limestone, warm in the sun and cool in the shade. Its colour on the page always comes from the light, so
never put a flat beige next to it.

## Layout

- The gutter is `4.306vw` (20 to 118px), the line on which the S of the name begins. There is no maximum width: the wall
  goes on.
- Slabs are a fifth of the page wide on a laptop, a sixth on a large screen, half on a phone.
- Breakpoints: at 1040px the five doorways become a list; at 900px the navigation becomes a menu; at 760px the name
  stands on two lines, the dial shrinks above its list, and the four stones stand in two pairs.

## Motion

- The sun moves with the scroll. The pointer moves it a little too, and moves the reader's eye, so rooms have depth.
  On a phone, a finger drawn sideways across the name does the same.
- The sunrise when the page opens takes about four seconds and never keeps anyone waiting: words and buttons work from
  the first moment.
- Blocks come forward when pointed at and give way when pressed. Pointing at a stage sends the shadow of the dial there.
- Nothing else moves. No reveals, no parallax on text.
- With less motion asked for, everything is still.

## Accessibility

- All words are HTML; the canvas is decoration (`aria-hidden`). Carved words stay selectable and are read as text.
- A skip link, visible focus, a real menu button, and Escape to close the menu.
- Body text on stone has a contrast of at least 7:1 in the sun and in the wings' shade. Text on the dark ground has at
  least 9:1.
