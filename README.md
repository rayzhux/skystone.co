# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

The page is one continuous shot through a 3D world, from the last minute before dawn to full daylight, and the scroll
moves it. A dark stone crosses the sun, opens, breaks into thousands of crystals that take one form for each of the
five disciplines, climbs through four layers of cloud and ends in daylight over the name. It is rendered live in the
browser with WebGL2: no video file, no libraries, no build step.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/FILM.md](docs/FILM.md): how the film works, its timeline, and how to change, render and export it
- [docs/DESIGN.md](docs/DESIGN.md): positioning and content rules, the idea, type, colour, layout and interaction

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk shows the words without the film.

To look at one thing at a time:
- `/?t=6.05` holds one moment of the film. `window.__world.show(t)` then draws any other.
- `/?t=6.05&bare` leaves only the picture.
- `/?tier=high|medium|low` sets the amount of detail instead of guessing it from the machine.
- `/?gpu=any` accepts software rendering, for machines without a GPU. It is slow.
- `/#stone-250115-070707` shows one particular stone. Every visit otherwise cuts its own.

## Structure

```
public/                 # everything the Worker serves
  index.html            # the page: every scene says which moment of the film it holds
  styles.css            # Geist, three colours (ink, paper, one accent), scenes, navigation, bar, fallbacks
  site.js               # what works without the film: menu, office hours, copy address
  world/
    main.js             # boots the film, input, the bar, the fallbacks
    timeline.js         # scroll position -> film time, and the words arriving and leaving
    director.js         # film time -> a complete description of one frame
    engine.js           # that description -> the picture
    stone.js            # cuts and fractures a stone from a seed
    pieces.js           # stone, crystals and motes, with refraction
    glsl.js             # shared shader code: sky, shadow, the form of each discipline
    atmosphere.js       # sky, sun, haze and cloud
    type.js glyphs.js   # the 3D wordmark, numerals and titles
    post.js             # depth of field, bloom, light shafts, flare, grade
    noise.js            # noise volumes, baked on the GPU
    keepsake.js         # the stone of a visit: number, picture, link
    score.js            # the sound, synthesised live; loaded only when someone turns it on
    gl.js math.js       # thin WebGL2 and math helpers
  stills/               # one picture per scene in three shapes, for browsers that do not run the film, and og.jpg
  privacy/index.html    # privacy policy
  404.html              # not-found page
  _headers              # caching and security headers
tools/                  # render, export and check tooling (not deployed)
docs/                   # FILM.md, DESIGN.md
wrangler.jsonc          # Cloudflare Worker config
```

## Tools

These run the real site in headless Chromium. Each starts its own local server for `public/`. They work without a GPU,
only slower.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co] [group …]` | Runs the functional checks: words, film, stone, phone, stills, pages. Exits non-zero on failure. The groups share nothing and can run side by side. |
| `npm run perf` | Reports render cost per moment of the film on laptop, desktop and phone profiles. Needs a GPU to mean anything. |
| `npm run stills [-- shape or scene …]` | Renders the pictures in `public/stills/` from the film. |
| `npm run export [-- wide\|tall]` | Exports the film to MP4 in `exports/` (1080p and vertical, with the score). |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing
  install. `CHROMIUM_PATH` selects a specific browser build.
- `export` needs `ffmpeg`.
- `tools/glyphs.py` builds the outlines of the 3D letters from the font. It is only needed for new letters.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run
`npm run deploy`.

Caching (`public/_headers`):
- HTML, CSS, JS and the film's modules revalidate on every load (ETag 304s), so a deploy is never half-applied in a
  returning visitor's browser.
- Images under `/stills/` are cached for a day.
