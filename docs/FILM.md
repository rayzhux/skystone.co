# The film

The page is one continuous shot, rendered live in the browser with WebGL2: no video file, no libraries, no build step.
Film time is the scroll position. It runs from 0, the last minute before dawn, to 15, full day.

## Timeline

| Film time | Section | What happens |
| --- | --- | --- |
| 0 | Hero | The stone hangs over the name. The sun is the full stop after it. |
| 1 | Practice | The stone crosses the sun, which flares on its edge: an eclipse, whichever stone it is. |
| 1.5–2 | Practice | It opens. Light finds its way through the joints, then through the crystals inside. |
| 2.5 | Services | It breaks. |
| 3 | Investment Advisory | A spiral in which every turn stands taller than the last. |
| 4 | Management Consulting | A tangle, combed into parallel currents by a front that passes through it. |
| 5 | Programme Management | Seven orbits at different tilts fall into one plane. The large pieces are a stone again. |
| 6 | Implementation & Oversight | A lattice locks together from the bottom up, and a sheet of light scans it. |
| 7 | Strategic Insights | A sea of crystal settles until one line of light runs through it. |
| 8 | Process | The stone takes the crystals with it and starts to climb. |
| 9–12 | Four stages | A cloud deck between each stage and the next. The sky goes from ink to accent to paper. |
| 13 | Clients | High over the last deck, in full day, the stone divides in four. |
| 14 | Contact | It closes in front of the sun. The light comes through the vein, and the crystals in the air draw a ring round both. |
| 15 | Footer | The name in ink rises out of the clouds, and the sun comes down to be its full stop, in the exact accent colour. |

## How it works

`direct(t, clock, view)` in `director.js` is a pure function from film time to a complete description of one frame:
camera, sun, sky, cloud, matter, letters and lens. The engine turns one description into one picture and keeps nothing
between frames. That is what lets the scroll run it in either direction, jump anywhere, and render any moment alone.

```
index.html    data-from / data-to on each .scene: which moment of the film it holds
timeline.js   scroll position ─► film time, and the words of each scene arriving and leaving
main.js       input, the spring between scroll and film, the bar, fallbacks
director.js   film time ─► a description of the frame
engine.js     the description ─► the picture:
                shadow map ─► stone, crystals, letters (multisampled) ─► sky ─► haze and clouds ─► motes ─► lens ─► titles
```

| File | What it holds |
| --- | --- |
| `stone.js` | Cuts a stone from a seed: a convex hull of chiselled planes, a vein, and a Voronoi fracture into about 370 pieces that fit each other exactly |
| `pieces.js` | The pieces, the loose crystals and the motes. Amber is refracted by following the ray through each piece's own planes |
| `glsl.js` | Shared shader code: the sky, the shadow, the poses of every form, and the morph between two of them |
| `atmosphere.js` | The sky and sun, volumetric haze that the stone casts shadows through, and the cloud decks |
| `post.js` | Depth of field, bloom, the streak, light shafts, lens flare, and the grade |
| `type.js`, `glyphs.js` | The 3D wordmark and numerals, and the titles that stand in the picture |
| `noise.js` | Bakes the noise volumes on the GPU at the start |
| `keepsake.js` | The stone of a visit: its number, its picture, its link |
| `score.js` | The sound, synthesised live and led by the film. Loaded only when someone turns it on |
| `gl.js`, `math.js` | Thin WebGL2 and math helpers |

### Composition

Every shot is framed twice, for wide and for tall windows, and blended between the two by aspect ratio. Words belong at
the left of wide frames and at the foot of tall ones, so the lens is shifted, not the camera turned: verticals stay
straight and the horizon stays level.

`view.feet` tells the director how much of the frame the page needs at its foot in the first shot, in the last shot and
under a discipline's name. In return `heroSpot` and `titleSpot` tell the page where to put what belongs to the picture.

### Colour

The print's tone curve is a plain exponential, so it can be inverted: `print('#F2A65E')` in `director.js` is the scene
value that comes out as exactly that colour. The accent sky, the skies of the day and the sun of the last frame are set
with it. By day the light is warm paper and the shade a very light ink, so white clouds keep their depth.

## Changing the film

- **Move a scene in time.** Change its `data-from` and `data-to` in the page. The film slows into each scene and out of
  it by itself.
- **Change a shot.** Edit its row in `SHOTS`. Everything between two rows is one smooth move.
- **Change the light.** Sun, sky, cloud and lens are tracks of `[time, value]` pairs in `direct()`.
- **A new form.** Write its pose in `glsl.js`, give it a `FORM` id, add its parameters to `par` and a `go(...)` to the
  list of moves in `direct()`. Each move starts from the form the previous one ended in.
- **After any of these,** run `npm run stills`, so that visitors without the live film see the same thing.

Query parameters, for looking at one thing at a time:

| Parameter | Effect |
| --- | --- |
| `?t=6.05` | Hold one moment. `window.__world.show(t, seconds)` then draws any other. |
| `&clock=20` | The time on the clock that everything moving by itself follows |
| `&bare` | Only the picture: no words, controls or grain |
| `?tier=high\|medium\|low` | The amount of detail, instead of guessing it from the machine |
| `?gpu=any` | Accept software rendering (slow) |
| `#stone-250115-070707` | One particular stone |

## Fallbacks

- **Reduced motion, data saver, no WebGL2, software rendering, a lost context, or a machine that cannot keep up**: one
  still picture per scene, from `public/stills/`, cross-faded as the page scrolls. Three shapes are kept so that no
  window has to crop a composition: `wide` (16:10), `mid` (4:5) and `tall` (phones). The first and last scenes, which
  carry the name, have two more: `pano` and `full`.
- **No JavaScript, a script that does not arrive, or a browser from before 2022**: plain text over a sky that goes from
  ink to paper.
- **Print**: black on white.

## Performance

Detail comes in three tiers, chosen from the kind of pointer, the number of cores and the memory. On top of that the
page measures itself: it times a frame before the curtain opens, lowers its resolution when frames run long (down to
half), raises it again when there is room, and hands over to the stills if even that is not enough. A screen that only
asks for thirty frames a second is told apart from a slow machine by timing the picture itself. Haze and cloud are
marched at a quarter of the resolution and laid back along the edges of the picture.

`npm run perf` prints milliseconds per frame for each scene. Run it on a machine with a GPU.

## Exports

```bash
npm run stills                     # every still and the link preview card
node tools/stills.mjs tall hero    # just one
npm run export                     # exports/skystone-film-1920x1080.mp4 and -1080x1920.mp4, with the score
```

Rendering is deterministic: the same moment of the same stone always gives the same picture.
