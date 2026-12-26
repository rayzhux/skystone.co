# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

The page is the wall of a building. Pale limestone carries the words; real rooms are cut into it; and one sun, the
sun over Dubai on 21 December, moves across all of it as the reader scrolls, from sunrise at the top to sunset at
the foot. It is drawn live in the browser with WebGL2: no libraries, no build step, no video.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/BUILDING.md](docs/BUILDING.md): how the building works, and how to change its rooms, light and words
- [docs/DESIGN.md](docs/DESIGN.md): positioning and content rules, type, colour, layout and motion

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk will not run the building.

Dev helpers, as queries on any page:
- `?live` runs the building even without a graphics card or with less motion asked for, and exposes
  `window.__building` (`S` is its state; `picture()` draws one frame).
- `?hour=16.5` holds the sun at that solar hour. `?noon` skips the sunrise. `?dpr=1` fixes the resolution.

## Structure

```
public/                 # everything the Worker serves
  index.html            # the one-pager; data- attributes say where rooms, carved words and sun hours are
  styles.css            # type, colour, layout, and the version with still pictures
  site.js               # menu, office hours, copy address, where the reader is
  building/
    main.js             # reads the page, moves the sun, draws each picture
    sun.js              # where the sun stands at every hour, and the colour of its light
    glsl.js             # shader code that everything shares: sky, film curve, stone, shadows
    stone.js            # the limestone, made on the graphics card when the page opens
    room.js lights.js   # a room: its shape, its traced light, and the exact sunlight inside it
    wall.js carve.js    # the open wall, blocks that stand out of it, and words cut into it
    dial.js water.js    # the sundial's rod, and the pool in the last room
    distance.js shapes.js gl.js   # letters turned into distances, drawing helpers, WebGL2 helpers
  light/                # each room's shape (.json) and traced light (.webp), made by tools/light
    still/ og.jpg       # still pictures and the sharing card, made by tools/stills.mjs
  privacy/index.html    # privacy policy
  404.html              # not-found page
  _headers              # caching and security headers
tools/                  # making and checking (not deployed)
docs/                   # BUILDING.md, DESIGN.md
wrangler.jsonc          # Cloudflare Worker config
```

## Tools

The `npm run` tools open the real site in headless Chromium. Each starts its own local server for `public/` unless
given a URL. On a machine without a graphics card, put `SOFTWARE_GL=1` in front.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co]` | Checks that the building runs on desktop and phone, that menus and buttons work, that the page is whole without graphics, motion or scripts, that nothing sticks out from 320 to 2200 pixels, and that every approved word is in place (`tools/copy.txt`). Exits non-zero on failure. |
| `npm run perf` | Reports what one picture costs at seven places down the page, on laptop, desktop and phone profiles. |
| `npm run stills [-- name …]` | Draws the still pictures, the sharing card and the touch icon from the live page. Run it after any change to the picture. |
| `python tools/light/rooms.py [name …]` | Builds rooms and traces their light. See [docs/BUILDING.md](docs/BUILDING.md). |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing
  install. `CHROMIUM_PATH` selects a specific browser build.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run
`npm run deploy`.

Caching (`public/_headers`): HTML, CSS, JS and the rooms revalidate on every load (ETag 304s), so a deploy is never
half-applied in a returning visitor's browser. A room's `.json` and `.webp` belong together; never replace only one.
