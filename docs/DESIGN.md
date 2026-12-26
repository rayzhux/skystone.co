# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. The page is a white floor. Five
slabs of polished agate stand on it, the sun over Dubai is behind them, and the words stand in the light that comes
through. How the stone works is in [STONE.md](STONE.md).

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

## Principles

1. **The offer first.** What the firm does, and a way to get in touch, are on the first screen in plain words.
2. **The stone supports the words.** It never carries information, never sits in the way, and asks nothing of the
   visitor. There is nothing to play with and nothing to find out.
3. **One material, one light, one typeface.** Colour comes only from the stone and the light through it.
4. **One big movement.** The wall opens into the five disciplines. Everything else answers quietly.
5. **An ordinary page underneath.** Normal scrolling, normal links, a normal menu, text that can be selected.

## Type

One family: **Commissioner**, from Google Fonts, with two of its axes: weight and `FLAR`. The larger it is set, the
more its strokes flare, as if cut deeper.

| Role | Size | Weight | Flare |
| --- | --- | --- | --- |
| Headline (h1) | `min(clamp(2.5rem, 1rem + 3.35vw, 5rem), 9.4svh)` | 330 to 340 | 100 |
| Section titles (h2) | `clamp(2.375rem, 1rem + 3.35vw, 4.75rem)`; larger in Contact | 330 to 340 | 100 |
| Figures and client names | `clamp(1.625rem …)` to `3.75rem` | 330 to 340 | 100 |
| Lede | `clamp(1.25rem, 1.08rem + .62vw, 1.6875rem)` | 400 | 0 |
| Small titles (h3) | `1.3125rem` | 500 | 60 |
| Body | `clamp(1rem, .96rem + .2vw, 1.125rem)` / 1.6 | 400 | 0 |

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--page` | `#fbfbfa` | The floor. The canvas draws the same white, so change both (`PAGE` in `stone/main.js`) |
| `--ink` | `#16131d` | Text and the main button |
| `--ink-2` | `#55515e` | Secondary text |
| `--rule` | ink at 14% | Hairlines |
| `--sun` | follows the hour | The dot in the name |
| `--metal` | follows the hour | The line that runs under a button when it is pointed at |

All other colour is the stone, and changes with the hour: indigo at night, rose at dawn, teal and copper by day, amber
and wine towards sunset. The palettes are in `stone/sky.js`.

## Layout

In order down the page:

1. **Opening.** Headline and buttons on the left; on the right the wall, which runs to the edge of the screen. The
   caption tells the time in Dubai. On phones the wall comes first and the headline stands in its light.
2. **Practice.** The words move past while the wall stays.
3. **Services.** The wall comes down and opens into five slabs, one above each discipline. Where the disciplines are a
   list, each slab swings round to face the visitor as it comes up.
4. **Process.** One long horizon in four lengths, held on the screen while the light and a seam of gold travel along
   it. Stages still to come are set in the second ink.
5. **Clients.** A table whose lines are slabs, cut very thin.
6. **Contact.** Words on the stone itself, always at sunset, with the email address as the main button.
7. **Footer.** In the last of the light: the name, the line, the disclaimer, the legal name and the privacy link.

The gutter is `clamp(20px, 5vw, 76px)` and the widest measure is 1560 px. Below 1000 px the disciplines become a list,
below 960 px the menu folds away, below 860 px the page is one column, and below 600 px everything stacks. Each section
has its own `scroll-margin-top`, so that the menu lands on the words and not on the air above them.

## Motion

- **On arrival** the five slabs rise out of the floor one after another, like a chart that climbs, while the morning
  goes by. It takes 2.6 seconds, the words are there from the start, and scrolling hurries it along.
- **On the way down** the wall opens, the horizon fills with gold and the contact wall closes. All of it follows the
  scroll and rests whenever the page does.
- **Under a pointer** the stone gives like honey and closes again, a light follows behind it, and a slab whose words are
  pointed at rises a little and turns to face the visitor.
- **Reduced motion:** everything is still and nothing is pinned.

## Pictures

`stills/` holds a picture of every slab for browsers that cannot draw the stone, and the social card. They are rendered
from the stone itself with `npm run stills`. No photography and no illustration.

## Accessibility

- A skip link, visible focus, a menu that closes with Escape, and headings in order.
- The canvas and every place for a slab are `aria-hidden`; nothing is said only by the stone.
- Text keeps a contrast of at least 4.5:1 at every hour. `npm run check` measures it on the contact wall.
- Fallbacks for reduced motion, no WebGL and no JavaScript: see [STONE.md](STONE.md).
