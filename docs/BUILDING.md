# The building

One canvas behind the page draws a stone wall, the rooms cut into it, and the sunlight on both. The canvas is glued
to the page: it scrolls with it, reaches a little beyond the window at the top and bottom, and is redrawn whenever the
page, the pointer or the sun moves. When nothing moves, nothing is drawn.

## The idea in five rules

1. **The page is the wall.** The plane of the page is stone at true size: one CSS pixel on the page is one pixel on
   the wall. Rooms go back from it in true perspective, seen from the middle of the window.
2. **There is one sun.** Its place is worked out for Dubai (25.2° north) on 21 December, for a wall that faces due
   south. Morning light comes from the right, evening light from the left. Every shadow follows from it.
3. **Scrolling is the day.** An element with `data-sun="8.55"` says what the solar time is when it is in the middle of
   the window. The page runs from sunrise (6.8) to just before sunset (17.2).
4. **Words belong to the building.** Headings are cut into the stone, buttons are blocks that stand out of it, and
   "Sky" in the name is an opening to the sky while "stone" is stone. All of it is still ordinary, selectable HTML.
5. **It never stands in the way.** The page is complete without it: see *Without the building* below.

## What the page tells it

| Attribute | Meaning |
| --- | --- |
| `data-room="hall"` | A room, seen through this element. `data-focus="x y"` says which part to keep when it is cropped. |
| `data-carve` | Text to cut into the wall. An `<em>` inside it gets the second colour. |
| `data-cast` | An area whose `data-block` elements stand out of the wall. `data-block="15 11"` is how far, on large and small screens; `data-stone` is `stone`, `fine`, `sun`, `dark` or `bronze`; `data-label` moves with the face of the block. |
| `data-wing="right .4 .72"` | A wing of the building beyond the edge of the page. Only its shadow is seen. How far it stands out (share of the page's width) and how dark its shadow is; three more numbers do the same for phones. |
| `data-dial`, `data-hour`, `data-stage` | The sundial, the four numbers under it, and the four stages. |
| `data-dark` | Dark stone: the ground at the foot of the page. |
| `data-sun="9.4@-.28 14.6@.24"` | Solar time, here for two places: when the middle of the element is .28 of a window above the middle, and .24 below. Hours must only go forward down the page. |
| `data-wall-top` | The top edge of the wall. Above it is open sky. |

## How a picture is made

- **Bounced light is traced beforehand.** `tools/light/trace.cpp` follows light backwards through each room, 1,296
  paths for every point of its surfaces, and stores three kinds separately: light from the sky, light from the ground,
  and sunlight that has bounced at least once, for nine positions of the sun. The page mixes them for the hour.
- **Direct sunlight is worked out exactly, for every pixel.** `lights.js` has one function per room that says how much
  of the sun's disc a point can see. Shadows are therefore sharp where things touch and soft further away, at any size
  and any hour, without shadow maps.
- **Stone** is made on the graphics card when the page opens (`stone.js`), so there is nothing to download.
- **The four stones on the terrace** are turned to the evening sun, so each has a face in light and a face in shade. The
  layers in them are worked out in depth (`bedding` in `lights.js`), so they run round corners and through openings.
  The terrace looks away from the sun and has its own sky: slate blue, then rose in the last hour (`awayAt` in `sun.js`).
- **Carved words** are measured letter by letter from the browser's own layout, turned into a distance field, and
  drawn as V-shaped cuts.
- **Water** is a true mirror picture of the court, bent by ripples; the ripples also throw light on the wall.
- **The sundial** is real: its rod is parallel to the axis of the earth and its shadow crosses the four hour lines at
  9.4, 11.1, 12.9 and 14.6.

## The opening

The page opens in the last minute before sunrise, on a still picture of that moment (`light/still/dawn.webp`), so that
something is there at once. The building then takes over in the same light, and the sun comes down the wall.

## Speed

- Rooms are fetched and headings are cut nearest first, shortly before they are needed.
- At most 9.6 million pixels are drawn. While things move, the page watches how fast pictures come and lowers its
  resolution if they are late (`keepPace` in `main.js`). When everything rests it draws one picture at full
  resolution.
- A device that cannot keep up even then gets the still pictures.

## Without the building

With no graphics card, no scripts, less motion asked for, or an error, the page shows still pictures of the same rooms on a
wall of real stone (`:is(.still, .no-js)` in `styles.css`). In print and in high-contrast mode only the words remain.

## Changing it

**Words.** Edit the HTML, then the approved copy in `tools/copy.txt`. Headings are cut again by themselves.

**The light on the page.** Change the hours in `data-sun`, or the colours in `sun.js`.

**A room.** Its shape is in `tools/light/rooms.py` and its direct sunlight in `public/building/lights.js`; the two must
describe the same walls. Set the tools up once:

```bash
cd tools/light
g++ -O3 -march=native -ffast-math -fopenmp trace.cpp -o trace
pip install numpy scipy shapely pillow mapbox-earcut fonttools
# Geist (open source, from Google Fonts) at weight 600, as one plain font file:
fonttools varLib.instancer "Geist[wght].ttf" wght=600 -o geist600.ttf
```

Then:

```bash
python rooms.py court            # a quick look: 400 paths
python rooms.py court -n1296     # finished quality, one to two minutes on four cores
cd ../.. && npm run stills court
```

**After any change to the picture** run `npm run stills` and `npm run check`.
