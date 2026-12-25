# skystone.co

Marketing site for **Skystone Partners**: investment advisory and management consulting, Dubai.

The words are the pictures. Everything large is set in Skystone Elastic, a typeface drawn in code for this site,
whose letters stretch, bend and change weight as you scroll and touch them. One orange dot carries the visitor from
the question mark at the top to the full stop at the bottom. It runs live in the browser on one WebGL2 canvas: no
libraries, no build step, no images.

It is deployed as a Cloudflare Worker with static assets; pushes to `main` deploy to production.

- [docs/DESIGN.md](docs/DESIGN.md): the idea, voice and content rules, type, colour, the page from top to bottom, motion
- [docs/TYPE.md](docs/TYPE.md): how the type engine works, and how to change a scene, a letter or the font

## Quick start

```bash
npm install
npm run dev        # wrangler dev: the site as the Worker serves it
npm run serve      # or a plain static server for public/ on http://127.0.0.1:8765
```

ES modules need a server; opening `index.html` from disk will not run it.

Dev helpers:
- `/?sun=2` shows the page with the sun 2° above the horizon (any height, `-14` to `90`).
- `/?hold` stops the clock. `__skystone.go('process', 0.5)` then goes to a moment of a scene and `__skystone.run(1)`
  plays one second of it.
- The still edition shows when the system asks for reduced motion.

## Structure

```
public/                 # everything the Worker serves
  index.html            # the one-pager: all of the text, in order
  styles.css            # both editions: the still page, and the live one on the stage
  site.js               # menu, links and transitions, sound button, the sky's sentence, office hours, the email
  type/
    main.js             # runs the live edition: the order of scenes, the clock, the scroll, the canvas
    scenes/             # hero, practice, services, process, clients, contact
    glyphs.js           # Skystone Elastic, drawn in code
    word.js setter.js   # a word that fills a space; a line of text set as large as a space allows
    line.js dot.js      # the elastic line and the dot
    shapes.js           # what everything is drawn with; stage.js sends it to WebGL, sheet.js to a 2D canvas
    wipe.js             # transitions between sections and pages
    daylight.js         # the sky over Dubai, worked out from the clock
    sound.js pointer.js math.js
    inner.js            # the small stages of the privacy and 404 pages
    skystone-elastic.woff2   # the same typeface as a variable font, for the still edition and small headings
  privacy/index.html    # privacy policy
  404.html              # not-found page
  og.jpg                # card for shared links, and the icons
  _headers              # caching and security headers
tools/                  # checks, profiler, share card and font tools (not deployed)
docs/                   # DESIGN.md, TYPE.md
wrangler.jsonc          # Cloudflare Worker config
```

## Tools

These run the real site in headless Chromium. Each starts its own local server for `public/` unless given a URL.

| Command | What it does |
| --- | --- |
| `npm run check [-- https://skystone.co]` | Scrolls through every moment at five window sizes and checks links, transitions, menu, email, sound, fallbacks, 404 and content rules. Exits non-zero on failure. |
| `npm run perf` | Reports what a frame costs in every scene, on a desktop and a phone. |
| `npm run card` | Renders `og.jpg` and `apple-touch-icon.png` from the page. |
| `npm run fit` | Fits the giant rows of the still edition to the page. Run it after changing a heading. |
| `npm run font` | Builds `skystone-elastic.woff2` from `glyphs.js`. Run it after changing a letter. |

Requirements:
- Playwright is intentionally not a dependency, so CI never installs it. Install it with
  `npm i --no-save playwright && npx playwright install chromium`, or set `PLAYWRIGHT_PATH` to an existing
  install. `CHROMIUM_PATH` selects a specific browser build.
- `font` needs Python with `pip install fonttools brotli`.
- The check reads extra excluded terms from `tools/banned.local.txt`, which is not committed.

## Deploy

Push to `main`. `.github/workflows/deploy.yml` deploys to Cloudflare Workers. To deploy by hand, run
`npm run deploy`.

Caching (`public/_headers`): HTML, CSS and JavaScript revalidate on every load (ETag 304s), so a deploy is never
half-applied in a returning visitor's browser. The font and the icons are cached for a week.
