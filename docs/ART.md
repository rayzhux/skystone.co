# The artwork

One canvas lies behind the whole page. It shows the sky over Dubai as it is at this moment, drawn as polished
stone: the bands are cut along the light in the sky, the sun and moon are set in metal, and the name is mother of
pearl. It behaves like marbled ink. Everything on it can be moved, and it settles again.

It is WebGL2 with no libraries, no build step and no images. All the words are ordinary HTML in front of the
canvas, so without it the page still reads from top to bottom.

## What a visitor can do

| Where | Piece | What it does |
| --- | --- | --- |
| Top | The slab | Moving across it stirs the stone and the name. Dragging the sun (or moon) moves the whole page through the day. |
| Investment Advisory | **Hold** | Press and hold to grow an agate. It grows faster the longer it is held; the word shows wherever stone has grown. |
| Management Consulting | **Comb** | Drag to draw tangled marble into straight threads. The word is raised only where the threads are in order. |
| Programme Management | **Conduct** | Discs turn at their own pace until a hand brings them into step; then they show one picture. |
| Implementation & Oversight | **Set** | Loose stones hang over their places. Press one and it drops in, and a few neighbours follow. |
| Strategic Insights | **Look** | Grains move one way outside the letters and the other way inside. A still frame shows nothing. |
| Process | The stone | Rough, opened, cut and polished as the page scrolls, one state for each stage. It turns under the hand. |
| Clients | Cut paper | The words are holes in a white sheet with the stone moving behind. |
| Contact | The visitor's stone | Cut from this visit: its seed, the hour the sun was left at, how far the stone was stirred, and which words were found. It can be kept as a picture or a link. |

Every piece has a **Show me** button, so nothing depends on being able to drag or hold.

The page is one day long. It opens at the present hour in Dubai, each piece further down is a later hour chosen
for its light, and the footer comes back round to now (`sky.schedule` in `time.js`).

## How it is put together

```
main.js      the director: sheets, scroll, the hour, one step and one render, frame-rate governor
panel.js     the sun as a slider, the clock, still, sound and "Show me" buttons
sky.js       where the sun is over Dubai (NOAA's equations) and the colours for its height, mixed in OKLab
time.js      the path of the sun across the screen, and the hours the page visits
stone.js     GLSL and data for banded stone: a lookup of 1024 bands, minerals, metal seams
word.js      lettering as signed distance fields, inlaid as pearl
fluid.js     a Navier–Stokes solver that moves two displacement maps, one for stone and one for lettering
scene.js     what every scene shares, and how one sheet slides over another
post.js      bloom, tone and grain
hands.js     mouse and up to four fingers, as points in one set of coordinates
visit.js     what the visitor's stone is made from, and the twelve characters that carry it in a link
slab.js pale.js hold.js comb.js conduct.js set.js look.js pebble.js windows.js keep.js     one scene each
keepsake.js  the words and buttons round the visitor's stone, and the picture of it
sound.js     struck and rubbed stone, synthesised; loaded only when sound is turned on
gl.js noise.js   thin WebGL2 and noise helpers
```

Things worth knowing before changing anything:

- **Coordinates.** Everything is in slab units: `y` runs 0 to 1 up the screen, `x` is centred and measured in screen
  heights. A sheet's own height is `zone.H`, and `zone.base` is where its foot is on the screen.
- **A sheet is an element.** Any element with `data-scene` becomes a sheet, drawn where the element is. A scene
  only supplies `vec3 scene(vec2 uv, vec2 p)`; `scene.js` adds the edge, the metal rim and the shadow. Scenes other
  than the first two are separate modules, loaded as they come near.
- **Nothing is ever blurred by stirring.** The fluid moves *displacements*, not colours, and the picture is drawn
  fresh from the undisturbed design at the displaced position. Left alone the displacements decay to nothing: the
  lettering in a few seconds, the stone more slowly. The lettering ignores slow currents and the sun springs back
  quickly, so both can always be read and found.
- **White type stays readable.** `hush()` holds the light field down behind an element marked `data-quiet`
  *before* the bands are cut, so the bands open out round the words instead of being dimmed.
- **The interface takes the hour's colours.** `--c0` to `--c6`, `--rock`, `--metal`, `--sun` and `--paper` are
  rewritten as the hour changes. The values in `styles.css` are noon.

## Keeping up

- Drawing is capped at 2.6 million pixels on a computer and 1.1 million on a phone.
- Shaders compile without blocking. Only the slab is needed to start; the rest are prepared one at a time afterwards.
- If frames run long, the canvas lowers its own resolution. If that does not help, it stops trying.
- Nothing is drawn while the tab is hidden, or once the artwork has been held still and has settled.

## When it cannot run

| Case | What happens |
| --- | --- |
| Reduced motion | It begins still, with no opening. The still button starts it. *Look* shows its word plainly. |
| No WebGL2 | `poster.jpg` or `poster-tall.jpg`, the colours of that picture, and no controls or playing notes. |
| No JavaScript | The same, with all four stages laid out. |
| Graphics lost | The page shows plain colour until the browser gives them back, then the artwork starts again. |

## Address options, for working on it

`?h=17.3` sets the hour, `?seed=7` the cut, `?still`, `?nointro` and `?tier=light` do what they say. `?stepped`
stops the clock and exposes `window.__art`, whose `step(frames, seconds)` moves it on; the tools use this.

## Images

`npm run stills` renders `og.jpg`, `poster.jpg` and `poster-tall.jpg` from the artwork itself (seed 58, 17:21), and `apple-touch-icon.png` from `favicon.svg`: the S of Marcellus over banded stone around a sun, in the colours of that same hour.
