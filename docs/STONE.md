# The stone

Everything on the site that is not a word is one drawing: polished slabs of agate that stand on a white floor, with
the sun over Dubai behind them. It is computed live in the browser with WebGL2, from `public/stone/`. There are no
libraries, no image files (apart from the fallback stills) and no build step.

## The idea

- **The page is a floor.** The slabs stand on it, the sun is behind them, and what reaches the page has come through
  the stone. So the words stand in coloured light, and stay plain dark text on white.
- **One wall, five disciplines.** The opening wall is five slabs standing tight together. As the services arrive it
  comes down beside the heading, the slabs swing open like doors, slide along, and each one turns into the figure of
  its discipline. That is the one long movement of the page; everything else is quiet. On phones and upright tablets
  the five are one under the other, so each comes up turned to the side, swings round to face you and becomes its figure.
- **It is always now in Dubai.** The position of the sun sets the colours, where the light sits in the stone and which
  way it falls. Further down the page it is later, and the contact section is always lit by the coming sunset.

| Discipline | Figure | What the layers do |
| --- | --- | --- |
| Investment Advisory | `growth` | Every ring is a little wider than the last |
| Management Consulting | `order` | A tangle above is drawn into straight threads below |
| Programme Management | `together` | Several centres, held by the same outer layers |
| Implementation & Oversight | `fitted` | Layers with corners, each cut to the last one exactly |
| Strategic Insights | `clear` | What was tossed about settles into level lines |

## How a frame is made

1. `main.js` works out the moment: scroll, pointer, the hour for this part of the page, the palette for that hour.
2. `places.js` reads where the `data-stone` elements are on the screen and lists the slabs to draw: place, size, turn,
   figure, light. The HTML decides the layout; the canvas only follows it.
3. `fluid.js` moves a small map of how far the stone has been pushed by a hand or by scrolling, and lets it ease back.
4. `slabs.js` draws each slab once into a tiny picture (64 × 128), which is the light it will throw.
5. `floor.js` draws the page: for every point, which slabs light it, through which part of the stone, and how softly.
6. `slabs.js` draws the slabs over it, faces and sides, in true perspective.

The stone itself is in `agate.js`. A *figure* says how deep a point lies in the stone, from 0 (the dark outside) to 1
(the light heart). `core.js` is a core sample: every layer from the outside to the heart, cut once from a seed and
coloured by the GPU whenever the hour changes. The colour of a pixel is the layer at its depth, plus fibres, cloud,
polish, and gold in the joints and in one old crack.

| File | What it holds |
| --- | --- |
| `main.js` | Start-up, the hour, pointer, the frame loop, resolution, fallbacks |
| `places.js` | The choreography: which slabs, where, in what state, for the present scroll |
| `slabs.js` | Drawing slabs, and the tiny pictures for the floor |
| `floor.js` | The white floor and the light on it |
| `agate.js` | The figures and the look of the stone (GLSL) |
| `core.js` | The layers and their colours, as a texture |
| `sky.js` | Where the sun is over Dubai, and the palettes for the hours |
| `fluid.js` | The give in the stone |
| `noise.js`, `gl.js` | Shared noise textures; thin WebGL2 helpers |

## Changing it

- **Colours.** The palettes in `sky.js` (`MIDNIGHT` to `BLUE`), and at which height of the sun each applies (`RISE`,
  `SET`). Check a change at several hours with `/?h=6.8`, `/?h=12.5`, `/?h=17.5`, `/?h=22`.
- **Another stone.** `/?seed=12` cuts a different one. The site's seed is the default in `main.js`. A new seed needs
  a full look at every section, because the calm, dark layers are where words sit.
- **The movement of the wall.** `opening()` in `places.js`. `t` runs from 0, when the places for the five slabs come
  into view, to 1, where the page stops when the menu sends it to Services.
- **The opening.** `OPENING` in `main.js` is its length in seconds. Whoever scrolls at once does not wait for it.
- **After any change to the picture,** run `npm run stills`, so the pictures that stand in for the stone still match.

## Looking after the visitor

- **Fast scrolling.** The browser scrolls on between two frames of ours. So the canvas is taller than the screen, more of
  it is drawn on the side the page is going to, and in a very fast scroll it is held to the screen.
- **Slow machines.** If frames take longer than 21 ms, the canvas is drawn at a lower resolution, down to 45% each
  way. When nobody is moving it draws half as often, and it stops when the tab is hidden.
- **A slow graphics driver.** The page never waits for the shaders. After 1.2 seconds pictures stand in, and the live
  stone takes their place when it is ready.
- **No WebGL2, no JavaScript, or lost graphics.** Every slab has a picture, with a blurred reflection for its light.
- **Reduced motion.** The stone is still, nothing is pinned, nothing travels and nothing follows the pointer.
- **Words come first.** All text is ordinary HTML above the canvas, and the canvas is hidden from screen readers.
  Behind the words of the contact section the stone is kept dark, and the gold in it is dimmed.

## For the tools

`?h=16.5` sets the hour, `?seed=12` the stone, `?still` reduced motion and `?nointro` skips the opening. With `?stepped`
the page does not run by itself: `window.__stone.step(frames, seconds)` moves its clock. `tools/lib.mjs` wraps this.
