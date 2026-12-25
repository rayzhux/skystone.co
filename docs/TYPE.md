# The type engine

`public/type/` draws everything set large on the site and runs the live edition of the page. No libraries and no build
step: the browser loads these modules as they are.

## One frame

```
scroll ─► main.js ─► the scene that is on ─► Word / Setter ─► glyphs.js ─► Shapes ─► Stage ─► one draw call
              │            │
              │            └─► k.show(element, opacity, x, y): puts the real text where it belongs
              └─► Dot, Line, Pointer, Spring: whatever is moving takes a step
```

1. `main.js` reads the scroll position, eases towards it, and finds the scene and how far through it we are (`p`, 0 to 1).
2. The scene describes flat shapes, back to front: fields, letters, lines, the dot. Everything is one triangle strip.
3. `stage.js` sends the strip to the graphics card in one draw call. A frame takes 0.01 to 1.2 ms of script on a laptop
   (`npm run perf`), so there is room for slow devices.

The canvas fills the window and never moves. The document keeps its height, so scrolling, the scroll bar, find in page
and screen readers work as on any page.

**Saving power.** After 25 seconds without input it draws every other frame, and after three minutes none. Where the
graphics card is the slow part, `watch()` lowers the resolution, never the frame rate.

## Letters

A letter in `glyphs.js` is a function that draws strokes into a box, whatever its size: `(pen, w, h, s, t, r)` is the
width and height of the box, the thickness of uprights and levels, and the radius of corners. Widening a letter widens its
counters, not its stems.

- `Word` shares a width between its letters. `lean(x, amount, reach)` makes the ones near `x` swell, `layout(x0, x1, gap)`
  places them, and `draw(stage, top, bottom, weight, colour, options)` pours them between two curves. `top` and `bottom` are
  functions of `x`, usually the `at` of a `Line`.
- `Setter` takes any text, breaks it into even rows for a given space, and moves the letters that are already there to
  their new places.
- `options.each(i, char, box)` can move, tint or bend each letter on its way out. `services.js` uses it for all that its words
  do.

To change or add a letter, edit the table `G` in `glyphs.js`, then run `npm run font` so that the still edition has it too.

## Lines and the dot

`Line` is a string of 96 points with a wave equation, stepped fast enough to be stable at any frame rate.
`hit(x, velocity)` knocks it, `pluck()` in `pointer.js` lets the pointer catch, pull and release it, and `push` moves all
of it when the page is scrolled hard. `Dot.ride(line, …)` falls on a line, sinks in, is thrown back
(no higher than `ceil`) and rolls towards `home`. `leap()` throws it so that it comes down in a given place at a given time,
and `fall()` is the flight.

## Scenes

A scene is a function that takes the kit `k` (size of the window, stage, dot, pointer, colours) and returns:

| | |
| --- | --- |
| `frame(p, dt)` | draws one moment |
| `size()` | measures its text again, when the window changes |
| `enter(direction)`, `leave()` | the scene comes on, from above (1) or below (−1), and goes off |
| `rest` | the moment a link leads to, 0 to 1 |

`SCRIPT` in `main.js` lists the scenes, the section each belongs to, and its length in screens of scrolling. Things to know:

- After a jump `k.snap` is true for one frame: springs must go straight to where they would have come to rest.
- Two scenes that meet must agree on what is there. Places that carry over go through `k.marks`.
- `k.ink(ink, ground)` sets the colour of the navigation, and what it is on. Call it every frame.
- `npm run check` goes through every scene at six sizes and fails if a text never fits in the window.

## Transitions

`wipe.js` draws on a 2D canvas above the page, with the same letters. Between pages, `leave()` stores the word in
`sessionStorage`; a script in the head of the next page keeps it covered until `arrive()` opens it.

## The still edition

`styles.css` is the plain page by default, and `html.live` turns the same markup into overlays for the stage. Giant headings
carry their two sizes (wide windows and phones, in % of the width) in `data-fit`. `npm run fit` works out the width setting
that makes each row fill the page and writes it into the markup.
