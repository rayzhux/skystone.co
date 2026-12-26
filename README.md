# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

The page is a fine-line living map. Behind the words, thousands of engraved contour lines flow from one landscape to
the next as the reader scrolls: the real terrain around Dubai, the stars over the city at that minute, and the firm's
name as an island. It is drawn live in the browser with WebGL2: no video file, no libraries, no build step.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/DESIGN.md](docs/DESIGN.md): the idea, positioning and content rules, type, colour, layout and motion
- [docs/MAP.md](docs/MAP.md): how the map works, and how to change, check and render it

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk will not draw the map.

In the browser:
- `/?settled` skips the opening.
- `/?stills` shows the still pictures that take over where the map cannot be drawn.

## Structure

```
public/                 # everything the Worker serves
  index.html            # the one-pager
  styles.css            # two faces, two sheets (paper and night), the words that lie on the map
  site.js               # menu, services list, stages, place names, office hours, copy address
  map/
    main.js             # joins the page to the map: what to draw, and when
    page.js             # where the reader is, where the words are, the edges between paper and night
    pace.js             # how finely it is drawn, by how well the machine keeps up
    atlas.js            # every landscape: how it is made, seen and inked. The file to change
    engraver.js         # the engine: makes landscapes, mixes two, draws them as lines
    shaders.js          # all the GLSL
    land.js             # unpacks the terrain, in a worker
    sky.js camera.js gl.js   # the sky over Dubai, the camera, thin WebGL2 helpers
    stills.js stills/   # the same landscapes as pictures, where the map cannot be drawn
    key/                # the small pictures in the services list
    land/               # terrain, stars and the name, packed (see CREDITS.txt)
    og.jpg              # the picture shown when the site is shared
  privacy/index.html    # privacy policy
  404.html              # not-found page
  _headers              # caching and security headers
tools/                  # rendering, data and checks (not deployed)
docs/                   # DESIGN.md, MAP.md
wrangler.jsonc          # Cloudflare Worker config
```

The previous design's film is still in the repository and is not used by this one: `public/film/`, `public/stills/`,
`docs/FILM.md`, `tools/export.mjs`, `tools/stills.mjs` and `tools/stills.json`. Those tools need the previous home page
to run. All of it can be removed once this design is chosen.

## Tools

These run the real site in headless Chromium. Each starts its own local server for `public/` unless given a URL.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co]` | The checks: every landscape draws, every line of words keeps its contrast, menu, phone, fallbacks, reduced motion, 404, content rules. Exits non-zero on failure. |
| `npm run perf` | Milliseconds a frame for every landscape on laptop, desktop and phone screens. |
| `npm run pictures [-- key\|still\|og\|icon]` | Makes the site's pictures from the map. Run it after any change to how a landscape looks. |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing install.
  `CHROMIUM_PATH` selects a specific browser build.
- On a machine without a graphics card, set `SOFTWARE_GL=1`.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run `npm run deploy`.

Caching (`public/_headers`):
- HTML, CSS, JavaScript and the terrain files revalidate on every load (ETag 304s), so a deploy is never half-applied
  in a returning visitor's browser.
- Pictures are cached for a week. Give a replaced picture a new filename or a `?v=` query.
