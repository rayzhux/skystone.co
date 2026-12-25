# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. The page is one continuous shot
through a 3D world, from the last minute before dawn to full daylight, and the scroll moves it (see
[FILM.md](FILM.md)). Everything on top of that is quiet, readable and built from three colours.

## Positioning and voice

- **What the firm does.** Investment advisory and management consulting. The page presents five disciplines:
  Investment Advisory, Management Consulting, Programme Management, Implementation & Oversight, and Strategic
  Insights. The line is *Investment. Insights. Implementation.*
- **Voice.** Plain, senior and calm. Short sentences, no jargon, and not too technical. Say what we do and
  how; avoid adjectives about ourselves.
- **Language.** English only.

### Content rules

- **No names.** Never name clients, counterparties, programmes or individuals, and make no partnership or
  affiliation claims with named firms.
- **Legal copy stays verbatim.** That covers the footer disclaimer, the privacy page, `© 2024–2026`, and the
  legal name *Skystone Partners L.L.C-FZ* in the footer and structured data.
- **Retired positioning stays gone.** Construction, real estate and the earlier regional framing no longer
  describe the firm and must not come back.
- **The check guards this.** `npm run check` fails if retired terms appear on the page. Private terms can be
  added to `tools/banned.local.txt`, which is not committed.

## The idea

A dark stone with a vein of amber crystal hangs over a sea of cloud. Scrolling raises the sun.

- The stone crosses the sun, opens, and breaks into thousands of crystals.
- The crystals take one form for each discipline, and each form shows what the discipline does (the table is in
  [FILM.md](FILM.md)).
- The stone is whole again and climbs through four layers of cloud, one for each stage of an engagement, while the
  sky goes from ink to accent to paper.
- It divides in four for the four kinds of client, closes in front of the sun inside a ring of light, and ends in
  daylight over the name.

The sun is the dot after the name. It is the full stop of the 3D wordmark in the first and last frames, the dot of
the small wordmark, the playhead of the bar at the foot of the window, and the disc that rises in the browser tab.

Rules for the picture:

- **One object.** The stone is the only thing in the world, besides cloud, light and the letters. No buildings,
  skylines, landscapes, people or stock photography.
- **One light.** Everything is lit by the sun, the sky and the coal inside the stone. There are no coloured lamps.
- **No claims.** The page never says what the stone is or where it comes from.

## Type

One family, **Geist**, loaded from Google Fonts at weights 300–700.

| Role | Size | Weight | Notes |
| --- | --- | --- | --- |
| The name, in the world | 86–90% of the frame's width | 600 | Real 3D letters, built from Geist's outlines (`tools/glyphs.py`) |
| Names of the disciplines, in the world | up to 19% of the frame's height a line | 600 / 300 | Set in the picture plane of their shot; crystals pass in front of them |
| Display (section titles) | `clamp(42px, min(6.4vw, 11.6svh), 124px)` | 600 | Tracking −0.045em. The second clause is set in **300** instead of italics (Geist has none) |
| Stage titles | `clamp(34px, min(4.5vw, 8.6svh), 84px)` | 600 | Tracking −0.04em |
| Hero title (h1) | `clamp(19px, 11px + 0.8vw, 30px)` | 500 | Modest on purpose: the name is the picture |
| Body | `clamp(17px, 10px + 0.55vw, 22px)` / 1.52 | 400 | |
| Controls | 13–15px | 400 / 500 | |

Sizes are capped by the height of the window as well as its width, because every scene has to fit one window.

## Colour

Three colours, plus alpha steps of the first two.

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#0B0C10` | The night; words by day |
| `--paper` | `#F4F2EE` | The day; words by night |
| `--sun` | `#F2A65E` | The sun, amber light, focus rings by night, hover |

A section with the class `day` swaps ink and paper for its words; `html.is-day` does the same for the navigation and
the bar once the sky is bright enough. The accent is never used for text on paper: it fails contrast there. The page
background and the browser's own interface (`theme-color`) take the colour of the sky at every moment.

## Layout

Every scene is pinned to one window while the film passes behind it.

1. **Before dawn** · the name, the page title, and the two things to try: press and hold, and scroll
2. **Practice** · three scenes: the statement, how we work, four facts
3. **Services** · a title, then one scene for each discipline
4. **Process** · a title, then one scene for each stage, with a 3D numeral behind the stone
5. **Clients** · the stone in four parts, one kind of client under each
6. **Contact** · the email button, copy button, office, hours (with live open or closed status) and languages
7. **Daylight** · the name again, the line, the disclaimer, the legal name and the privacy link

- **Wide windows** keep the words left and the subject right. **Tall ones** (narrower than 19:20, or less than 760 px
  wide) keep the subject up and the words under it; the film reframes itself at the same line (`STACKED` in
  `world/main.js`).
- **The film leaves room for the words.** The page measures how tall its text at the foot of the frame is and the
  first shot, the last shot and the names of the disciplines stand clear of it.
- **More words than window.** On phones Contact and the footer scroll on, and the picture rides up with them.
- **The other pages** are one shot each: the 404 page loses the stone in a cloud, and the privacy text scrolls beside
  the stone in daylight.

## Interaction

- **Scroll** is the camera. Film time follows it on a spring, so a wheel click becomes a camera move.
- **Menu.** Near scenes glide past; far ones cut, through the colour the sky will have there.
- **Press and hold** anywhere while the stone is whole and it opens.
- **The pointer** leans the camera and parts the crystals.
- **The bar** is the same scroll as a horizon with the sun on it: play, seek, and sound (off until asked for).
- **Your stone.** Every visit cuts its own stone from the moment of arrival in Dubai. The footer offers it as a
  picture and as a link that shows the same stone to anyone. Nothing is stored or sent.

## Accessibility

- A skip link, visible focus (accent by night, ink by day), and ARIA on the bar (a slider with value text, and a pressed
  state on the sound button). Reaching something with the keyboard brings its scene to rest.
- The picture is `aria-hidden`; `#world-description` describes it for screen readers. The names of the disciplines are
  headings in the page as well as letters in the world.
- Fallbacks for reduced motion, no WebGL2 and no JavaScript are in [FILM.md](FILM.md).
