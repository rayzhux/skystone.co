# The map

The page is drawn on a living map. One canvas stays behind the words, and everything on it is a line: real terrain,
real water, the real stars. As the reader scrolls, one landscape flows into the next, and a single gold line is
carried through all of them. The page opens on the name as an engraved island and closes on it again.

It is raw WebGL2 in `public/map/`: no libraries, no build step. [DESIGN.md](DESIGN.md) says why each landscape
belongs to its section; this file says how they are made and how to change them.

## The idea in one paragraph

A landscape is two numbers at every point, both *counted in lines*: how high the ground is, and how far the point is
from the shore. Wherever one of the numbers passes a whole number, there is a line. So two landscapes can be mixed
like two sounds: while the numbers slide from one to the other the lines move, join and part, and never break. That is
the whole effect. Nothing is a picture of a line; every line is worked out again for every point of the screen, which
is why they stay sharp at any size.

## What happens in a frame

1. `page.js` reads the page: which stretches of it are on the screen, how far the reader is into each, where the words
   are, and whether an edge between paper and night is passing.
2. `main.js` turns that into a landscape, or two of them part-way mixed, with a camera and a look.
3. `engraver.js` draws it:
   - **field**: a landscape's two pictures, made once, on first use. "Lines" holds the two counts, each as a whole
     part and a fraction, because a half float cannot hold 100.03 closely enough. "Relief" holds slope, height and how
     enclosed the ground is.
   - **mix**: the two landscapes blended. The change crosses the land as a ragged front, not all at once.
   - **land**: a grid of points lifted to its height, and a shader that works out the lines, their weight, the light,
     the sheets, the gold line and the space around the words.
   - **sky**: the colours of the sky, the sun and its rings.
   - **stars**, **figures**, **wadis** and **section lines**, where a landscape has them.
   - **edge**: the join between a paper sheet and a night sheet, over the finished picture.

At rest it draws every other frame. After forty seconds without a movement the water runs down and drawing stops
until the reader does something.

## The land is real

| File | What it is | Size |
| --- | --- | --- |
| `land/coast.bin` | The Musandam coast, 26.00–26.45° N, 56.09–56.59° E | 127 KB |
| `land/massif.bin` | Jebel Jais, Wadi Bih and the streams that feed it | 144 KB |
| `land/dunes.bin` | The dunes of Liwa | 140 KB |
| `land/name.bin` | The word Skystone, as the distance from the edge of its letters | 30 KB |
| `land/stars.bin` | 5,044 stars, all that the eye can see, and the lines of the constellations | 32 KB |

The heights are NASA's SRTM survey at about 30 metres. `tools/land.mjs` cuts out each place, takes the radar's
speckle out, finds the shore, follows the water downhill to find the wadis, and packs a million heights into a file
the size of a photograph (a wavelet, quantised and gzipped). `map/land.js` unpacks it in a worker, so the page never
waits. Phones stop at a quarter of the points.

The stars stand where they stand over Dubai at this minute: `sky.js` works out how far the sky has turned.

## The atlas

`atlas.js` lists every landscape. It is the file to change.

**`FIELDS`** says how a landscape is made:

| Setting | Meaning |
| --- | --- |
| `kind` | `land` (a height file), `calm` (level ruled lines), `ridges` (a height file cut into straight profiles), `print` (a thumb), `sea` (open water to the horizon) |
| `land` | Which file |
| `up` | Height in the picture for one metre of ground. The relief is raised to about two and a half times life; the dunes, which are low and wide, much more |
| `every` | Metres between lines |
| `shore` | How closely the water lines are spaced |
| `margin`, `sea` | The share of the picture in which the land gives way to what lies beyond it, and the shape of the open water it ends in |
| `rule` | Straight lines: direction, where they start, how many |
| `repeat`, `tile` | Whether the relief carries on past the picture, and whether its lines do |
| `put` | Moves, turns and scales a land, so that the name can lie where the coast is about to be |

**`PLATES`** says how a landscape is seen, in page order. `view` is the camera on wide screens and `tall` on phones:
the point it looks at, its distance, the bearing it looks along, its height in degrees, the lens, and where that point
sits on the screen. `to` is where the view and look have got to by the time the reader leaves. `tallLook` changes the
look on phones, `tallField` uses another landscape there, `fit` keeps a word's width inside the screen, and `pin`
keeps a bright horizon above the words.

**The look** (`BASE` has the defaults):

| Setting | Meaning |
| --- | --- |
| `paper`, `ground`, `water` | The sheet, the land where it differs, and the water near the shore |
| `inkA`, `inkB`, `inkC`, `waterInk` | The inks, from the foot of the land to the top, and at sea |
| `shade`, `glow` | What the paper turns to in shadow and in light |
| `far`, `mid`, `top`, `below` | The sky from the horizon up, and under it |
| `goldInk`, `goldLit`, `gold`, `hold` | The gold line: its two tones; at which count it runs, its strength, its width; and whether it keeps its strength beside words, for a line that is clear of them |
| `light` | Bearing and height of the light |
| `lines`, `weight`, `tone`, `crowd` | Strength of all lines; thinnest and thickest; how level ground, shade and hollows darken them; how dark crowded lines may become |
| `haze`, `fade` | The distances over which the land pales; a place, and the distances from it over which it ends |
| `swell`, `tide`, `wave` | How much the water lines sway, which way they drift, and how high the sea itself moves |
| `part` | How the water lines ring the words |
| `step`, `sheet`, `sheetA`, `sheetB` | Cuts the land into level sheets |
| `sun`, `rings`, `ring`, `skyHeight`, `gleam` | The sun, its rings, how high the colours reach, its path on the water |
| `stars`, `figures`, `trail` | The stars, the constellations, how far the stars have been drawn into arcs |
| `sections`, `sectionAt` | How many section lines cross the ridges, and where |
| `wadis`, `wadiWide` | The gold streams |
| `print` | Turns the lines into the mark of a thumb |

## How the page talks to the map

The HTML carries it all, in attributes:

| Attribute | On | Meaning |
| --- | --- | --- |
| `data-plate="coast"` | a section, or an empty step beside the services list | This stretch of scrolling belongs to that landscape |
| `data-plate-flow` | a discipline | The same, when the page is one narrow column |
| `data-quiet="90"` | a block of words | Keep the drawing quiet behind it, fading over that many pixels. `data-quiet-flow` in the narrow column |
| `data-edge="l"` | with `data-quiet` | Carry the quiet space on past the left (`l`) or right (`r`) of the screen |
| `data-island` | with `data-quiet` | Let the water lines ring these words like an island |
| `data-pin` | the words of a night section | They push a bright horizon up ahead of them, so white words are never over a bright sky |
| `data-gold` | the line under the practice heading | The map's gold shore is slid until it lies exactly here |
| `data-opening` | the map | Open on the name |

At most eight blocks of words can be on the screen at once (`QUIET` in `shaders.js`).

## Paper and night

Neighbours of the same tone flow into one another. Paper and night do not: half-way between white and navy no colour
of type can be read. There the page has an **edge**, an engraved join in which level rules thicken until they are the
next sheet, with the gold line where they meet. It belongs to the boundary between the two sections and scrolls with
them, so words are always on the sheet they were set for. A section is `.on-paper` or `.on-night` in the HTML, and
that never changes.

The services list stays on the screen while the edge to the night sky passes, so there are two copies of it, one in
each tone, and the edge shows the right half of each (`tones()` in `page.js`; the copy is made in `site.js`). The menu
and the place name take the tone of whatever is behind them.

## When it cannot be drawn

- **A slow machine** gets a coarser drawing: fewer points, and a looser grid under the land. `pace.js` decides by the
  middle one of twenty waits between frames, and tries the finest drawing again once frames have come on time for a
  while. Where a coarser drawing brings no more frames it is taken back at once: a phone saving its battery, or Safari
  showing the page inside another page, allows only thirty frames a second however little is drawn.
- **No WebGL2, or a machine that cannot keep up at all:** `stills.js` shows pictures of the same landscapes, which
  follow the page in the same way.
- **No JavaScript:** the words on paper and night, with a picture of the coast at the top.
- **Reduced motion:** no opening and no drifting. The map changes only when the reader scrolls, and holds still
  otherwise.
- **Lost graphics context, or a terrain file that will not load:** the pictures take over.
- **Data saver:** landscapes are fetched only when they are reached.

## Tools

They run the real page in headless Chromium. On a machine without a graphics card, set `SOFTWARE_GL=1`.

| Command | What it does |
| --- | --- |
| `node tools/check.mjs [pace] [map] [words] [lowwords] [phonewords] [page] [links] [phone] [still] [pages]` | The checks; all of them by default. The three about words measure the contrast of every line of type against the finished drawing at about forty heights |
| `node tools/perf.mjs [laptop] [desktop] [phone]` | Milliseconds a frame for every landscape |
| `node tools/pictures.mjs [key] [still] [og] [icon]` | Makes the small pictures, the fallback pictures, the sharing card and the icon from the map. **Run it after any change to how a landscape looks** |
| `node tools/land.mjs [coast] [massif] [dunes]` | Makes the terrain files |
| `node tools/name.mjs`, `node tools/stars.mjs` | Make the name and the stars |

In the browser: `/?settled` skips the opening, `/?stills` shows the fallback pictures, `/?map` never falls back to
them, and `/?hold` draws nothing until `__map.paint(seconds)` is called, which then draws exactly one frame.

## Changing it

- **Another colour, light or view:** change the plate in `atlas.js`, look at it, then run the pictures and the checks.
- **Another place:** add its bounds to `PLACES` in `tools/land.mjs`, run it, add a field and a plate, put `data-plate`
  on the section, and name it in `PLACES` in `site.js`. The name must be true.
- **More or fewer lines:** `every` for land, `shore` for water. Phones are best with fewer (`tallField`).
- **Other words for the island:** `WORD` in `tools/name.mjs`.

## Credits

- **Terrain:** NASA Shuttle Radar Topography Mission (SRTM), one arc-second, by NASA and the USGS. Public domain. The
  tiles were read from the Terrain Tiles data set on the AWS Registry of Open Data.
- **Stars and constellations:** [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, under the BSD
  3-Clause licence, whose text is in `public/map/land/CREDITS.txt` and is served with the data.
- **Typefaces:** Libre Caslon Display and Geist, both under the SIL Open Font License, from Google Fonts.
