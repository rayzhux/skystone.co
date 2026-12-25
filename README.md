# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

Behind the page is a live artwork: the sky over Dubai at this hour, drawn as polished stone that can be stirred like
ink. It runs in the browser with WebGL2: no images, no libraries, no build step. Five of the page's sections are
small pieces to play with, one for each discipline.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/ART.md](docs/ART.md): what the artwork does, how it is put together, and how to work on it
- [docs/DESIGN.md](docs/DESIGN.md): positioning and content rules, type, colour, layout and accessibility

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk will not run the artwork.

To see another hour or another stone, add `?h=17.3` or `?seed=7` to the address. The rest of the options are in
[docs/ART.md](docs/ART.md).

## Structure

```
public/                 # everything the Worker serves
  index.html            # the one-pager
  styles.css            # type, layout, and the colours the artwork rewrites as the hour changes
  site.js               # menu, bar, arrivals, stages, copy address, office hours
  art/                  # the artwork, one module per part (listed in docs/ART.md)
    og.jpg poster*.jpg  # social card, and the pictures shown where the artwork cannot run
  privacy/index.html    # privacy policy
  404.html              # not-found page
  _headers              # caching and security headers
tools/                  # checks and rendering (not deployed)
docs/                   # ART.md, DESIGN.md
wrangler.jsonc          # Cloudflare Worker config
```

## Tools

These run the real site in headless Chromium with the GPU on. Each starts its own local server for `public/`
unless given a URL.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co]` | Runs the functional checks: the sun, the five pieces, sharing, fallbacks, reduced motion, 404, content rules. Exits non-zero on failure. |
| `npm run perf` | Reports render cost for each part of the page on laptop, desktop and phone profiles. |
| `npm run stills [-- name …]` | Renders the social card and the posters into `public/art/`, and the home-screen icon from `favicon.svg`. |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing
  install. `CHROMIUM_PATH` selects a specific browser build.
- `SOFTWARE_GL=1` draws without a GPU, for containers. The pictures are the same; it is only slow.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run
`npm run deploy`.

Caching (`public/_headers`):
- HTML, CSS, JS and everything under `/art/` revalidate on every load (ETag 304s), so a deploy is never half-applied
  in a returning visitor's browser.
