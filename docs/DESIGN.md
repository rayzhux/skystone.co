# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. The whole page is a fine-line living
map: thousands of engraved contour lines that flow from one landscape to the next as the reader scrolls. The words are
few, still and large, and nothing is ever drawn over them. [MAP.md](MAP.md) explains how the map works.

## The idea

An adviser gives a client a good map and then walks the route with them. So the page is an engraved chart, as exact as
a banknote, of the real ground around Dubai. **One gold line** is carried through all of it, because the practice's
own promise is *Clear advice. Carried through.*

| Section | Landscape | Why |
| --- | --- | --- |
| Opening | The name Skystone as an island, which re-forms into the coast | The firm is on the map |
| The offer | The Musandam coast, whose shore is gold | Where the known meets the unknown |
| Practice | The same shore pulled into one straight gold line under the heading | Complexity made clear |
| Investment Advisory | Jebel Jais, a line for every 25 metres | Every height is measured |
| Management Consulting | The dunes of Liwa | Structure in something that is always moving |
| Programme Management | Wadi Bih, its streams in gold | Many streams brought into one |
| Implementation & Oversight | The same mountains cut into exact level sheets | Built as specified |
| Strategic Insights | The stars over Dubai at this minute, which turn into arcs | Reading the long view |
| Process | Four gold section lines across the ridges, while the sun comes up | Four stages, over long horizons |
| Clients | A thumb print | The people |
| Contact | Open water and the sun's path to the reader | An open door |
| Footer | The name as an island again | |

## Positioning and voice

- **What the firm does.** Investment advisory and management consulting. The page presents five disciplines:
  Investment Advisory, Management Consulting, Programme Management, Implementation & Oversight, and Strategic
  Insights. The line is *Investment. Insights. Implementation.*
- **Voice.** Plain, senior and calm. Short sentences, no jargon, and not too technical. Say what we do and how; avoid
  adjectives about ourselves.
- **Language.** English only, British spelling.

### Content rules

- **No names.** Never name clients, counterparties, programmes or individuals, and make no partnership or affiliation
  claims with named firms.
- **Legal copy stays verbatim.** That covers the footer disclaimer, the privacy page, `© 2024–2026`, and the legal name
  *Skystone Partners L.L.C-FZ* in the footer and structured data.
- **Retired positioning stays gone.** Construction, real estate and the earlier regional framing no longer describe the
  firm and must not come back.
- **The map tells the truth.** Every place name, height and spacing shown on the page is real. If a landscape changes,
  so does its caption (`PLACES` in `site.js`).
- **The check guards this.** `npm run check` fails if retired terms appear on the page. Private terms can be added to
  `tools/banned.local.txt`, which is not committed.

## Type

Two faces from Google Fonts. **Libre Caslon Display**, cut like the capitals on an engraved plate, for what is said.
**Geist** for the detail.

| Role | Face | Size |
| --- | --- | --- |
| The offer (h1) | Caslon | `clamp(37px, min(4.35vw, 7.6vh), 78px)` / 1.04 |
| Section headings | Caslon | `clamp(46px, 6.9vw, 124px)` / 0.98 |
| Services heading | Caslon | `clamp(38px, min(3.9vw, 7vh), 64px)` |
| Items | Caslon | 22 to 32px |
| Figures | Caslon | `clamp(48px, 5.4vw, 92px)` |
| Lede | Geist 400 | `clamp(21px, 1.85vw, 29px)` / 1.42 |
| Body | Geist 400 | 17px / 1.62, and 16.5px on phones |
| Labels | Geist 500 | 15 to 16px, in sentence case |
| Place names, readings | Geist 400 | 13px, and 12.5px on phones: the smallest type on the page |

The second half of a heading is set in the ink of the gold line. Headings and text are simply there: they do not slide,
stretch or fade in. The map does the moving, and the only words that change with it are the name of the place on show
and the services list, which opens at the discipline whose landscape is behind it.

## Colour

Two sheets, and one gold that is on both.

| Token | On paper | On night | Use |
| --- | --- | --- | --- |
| `--ground` | `#f2f7f7` | `#0a2140` | The sheet |
| `--fg` | `#0b2342` | `#f6f8fb` | Words |
| `--fg-2` | `#2b4260` | `#d5dfec` | Supporting words |
| `--second` | `#85560f` | `#f4ca80` | The second half of a heading |
| `--gold` | `#b97f1f` | `#f0bf6a` | Rules, the full stop in the wordmark, the button at night |

Each landscape has its own inks and its own tint of paper: sea blue for the coast, plum and coral for Jebel Jais, burnt
orange for the dunes, green for the wadis, teal for the sheets, lapis for the night, rose and gold for the sunrise.
They are in `public/map/atlas.js`.

- Text on paper is at least 4.5 to 1 against what is really behind it, lines and all, and so is text on night. The
  check measures this on the finished drawing at forty heights of the page: wide, in a low window and on a phone.
- Between paper and night there is always an edge, never a fade, because words cannot be read half-way.

## Layout

Words stand on the left and the landscape has the right. On phones the words stand at the foot of the screen and the
landscape above them.

Each section opens on its landscape, so its words come a little later. Links in the menu go further in, to where the
heading, and on Contact the email button too, are in front of the reader (`scroll-margin-top` in `styles.css`).

1. **The offer** is on the first screen with its button, over the coast.
2. **Practice**: heading, the gold line across the whole screen, the lede and two short columns, four facts.
3. **Services**: the list stays in place while its five landscapes go by, like the key of a map. A click on a title
   brings its landscape up. On phones each discipline has a screen of its own.
4. **Process**: the heading, then four stages in a row. Each is lit as its section line crosses the ridges.
5. **Clients**: four short entries beside the print.
6. **Contact**: the email address is the button. Copy button, office, hours with live open or closed status, languages.
7. **Footer**: the name, the line, the disclaimer, the legal name and the privacy link.

The menu is always there, with *Begin a conversation* beside it. The gutter is `clamp(20px, 4.6vw, 84px)`, the widest
line of content 1560px, and the page becomes one column below 900px.

## Motion

- **The reader drives it.** Landscapes change with the scroll and stop when it stops. Scrolling is the browser's own:
  nothing is slowed down, snapped or taken over.
- **At rest** the water drifts and the light moves a little, slowly enough to miss. After forty seconds it stops.
- **The opening** lasts about five seconds, is over at the first scroll, and never hides the words.
- **The pointer** leans the light, and lights up the whole of the contour under it, with its true height or its true
  distance from the shore.
- **Reduced motion:** no opening, no drifting, no transitions.

## Accessibility

- A skip link, visible focus, real headings in order, real links and buttons. The map is `aria-hidden`, because the
  words next to it carry the meaning.
- The page can be read without the map, without WebGL and without JavaScript (see [MAP.md](MAP.md)).
- Targets on phones are at least 44px high.
