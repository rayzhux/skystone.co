# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

The page is a white floor with five slabs of polished agate standing on it. The sun over Dubai is behind them, and the
words stand in the light that comes through. The stone and the light are computed live in the browser with WebGL2: no
image of a stone, no libraries, no build step.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/DESIGN.md](docs/DESIGN.md): positioning and content rules, principles, type, colour, layout and motion
- [docs/STONE.md](docs/STONE.md): how the stone and its light work, and how to change them

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk will not draw the stone.

Look at the page at another hour of the Dubai day with `/?h=17.5`. More options are in
[docs/STONE.md](docs/STONE.md#for-the-tools).

## Structure

```
public/                 # everything the Worker serves
  index.html            # the one-pager
  styles.css            # type, colour, layout, and the fallback pictures
  site.js               # menu, bar, copy address, office hours
  stone/                # the stone and its light (see docs/STONE.md)
  stills/               # pictures of the slabs for browsers without WebGL, and the social card
  privacy/index.html    # privacy policy
  404.html              # not-found page: the wall, with one slab missing
  _headers              # caching and security headers
tools/                  # render and check tooling (not deployed)
docs/                   # DESIGN.md, STONE.md
wrangler.jsonc          # Cloudflare Worker config
```

## Tools

These run the real site in headless Chromium with the GPU on. Each starts its own local server for `public/`
unless given a URL.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co]` | Runs the functional checks: the stone, contrast at every hour, content rules, screen sizes, fallbacks, reduced motion, 404. Exits non-zero on failure. `ONLY=sizes,less` runs some of the groups. |
| `npm run perf` | Reports what the stone costs to draw at each part of the page on laptop, desktop and phone profiles. |
| `npm run stills [-- name …]` | Renders the fallback pictures, the social card and the home-screen icon into `public/`. Run it after any change to the stone. |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing
  install. `CHROMIUM_PATH` selects a specific browser build.
- On a machine without a graphics card, set `SOFTWARE_GL=1`. The picture is the same, only slower.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run
`npm run deploy`.

Caching (`public/_headers`):
- HTML, CSS, JS and the stone's modules revalidate on every load (ETag 304s), so a deploy is never half-applied in a
  returning visitor's browser.
- Images under `/stills/` are cached for a week. Give a replaced image a new filename or a `?v=` query.
