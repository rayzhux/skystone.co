# Design

skystone.co is a one-page site for Skystone Partners, an advisory firm in Dubai. Its title is also its story: *from the
first question to delivery*. The page opens on a question mark and closes on a full stop, and the dot under the one
becomes the other.

## The idea

There are three things on the page, and they are the same three from top to bottom.

- **The letters.** Sky is light and stone is heavy, so weight is the site's main means of expression. Letters go from a
  hairline to a solid block, and from very narrow to very wide, without being distorted.
- **The line.** Every rule is a string under tension. It can be plucked, pulled and landed on, and the words above and
  below it follow.
- **The dot.** There is only one. It is the point of the question mark, the sun on the horizon, the reader's place in a
  paragraph, the thing that acts in each discipline, and the last full stop.

Nothing else is needed: no photographs, no icons, no gradients except the sky.

## Positioning and voice

- **What the firm does.** Investment advisory and management consulting. The page presents five disciplines:
  Investment Advisory, Management Consulting, Programme Management, Implementation & Oversight, and Strategic
  Insights. The line is *Investment. Insights. Implementation.*
- **Voice.** Plain, senior and calm. Short sentences, no jargon, and not too technical. Say what we do and
  how; avoid adjectives about ourselves. The type is loud so that the words can stay quiet.
- **Language.** English only.

### Content rules

- **No names.** Never name clients, counterparties, programmes or individuals, and make no partnership or
  affiliation claims with named firms.
- **Legal copy stays verbatim.** That covers the footer disclaimer, the privacy page, `© 2024–2026`, and the
  legal name *Skystone Partners L.L.C-FZ* in the footer and structured data.
- **Retired positioning stays gone.** Construction, real estate and the earlier regional framing no longer
  describe the firm and must not come back.
- **The check guards this.** `npm run check` fails if retired terms appear on any page. Private terms can be
  added to `tools/banned.local.txt`, which is not committed.

## Type

| Face | Use |
| --- | --- |
| **Skystone Elastic** | Everything set large. Capitals only. Drawn in `public/type/glyphs.js`; the font file has a weight axis (100–900) and a width axis (25–300). |
| **Newsreader** | Everything that is read: the lede, the terms, descriptions. 18px and up, tracking −0.015 to −0.034em as it grows. |
| **Geist** | Everything that is used: navigation, buttons, labels, small print. 13px and up. |

- A giant heading always fills the width of the window, less a margin of 1.25%. Rows of one heading share their height,
  not their letter widths.
- One idea per row, one or two words. If a row needs more than about 14 letters, break it.

## Colour

From the top of the sky to the ground, always as flat fields that reach the edges.

| Token | Value | Use |
| --- | --- | --- |
| `--sky` | `#a9d6ff` | Investment Advisory, clients, the quieter pages. The hero's sky follows the real one, see below |
| `--sea` | `#1f4fff` | Management Consulting |
| `--sun` | `#ff5a1f` | The dot, Programme Management, contact |
| `--sand` | `#eccb98` | Implementation & Oversight, the ground |
| `--stone` | `#0e0e10` | Ink, Strategic Insights, process, the footer |
| `--paper` | `#ffffff` | The practice; type on sea and stone |

Text is stone on sky, sun, sand and paper, and paper on sea and stone. Sun is never a text colour.

**The sky over the hero is the sky over Dubai.** `daylight.js` works out the height of the sun there from the clock and
mixes the colours from it: blue at noon, orange and rose at dusk, stars at night. A sentence on the page says so.

## The page

| Section | What happens |
| --- | --- |
| **Opening** | A question mark is written, unrolls into a horizon, and its dot lands on it. *Sky* rises above the line in hairlines, *Stone* drops below it. The horizon can be pulled. |
| **Practice** | *Clear advice. Carried through.* in four rows that breathe. The dot reads the lede out, word by word. The work *ends when the work is done, not when the report is filed*: the dot flattens FILED, as thin as paper, and DONE comes up with the dot as its full stop. Four facts, whose weight follows the dot. |
| **Services** | *Five disciplines. One standard.* over an index of five strata. Each opens in turn, and its two words act it out: Advisory climbs, Consulting is untangled, Programme and Management fall into step, Implementation is checked letter by letter, and Insights comes out of the noise. |
| **Process** | The O of *long horizons* stretches until the window is inside it. The sun comes up in there, and the four stages stand along the way. |
| **Clients** | A drum of names rolls up out of the ground. The one facing you is heavy. At the end the dot swells until it is the page. |
| **Contact** | *Start with an email.* As soon as somebody types a first line, that line is set in its place, as large as it can be. Nothing is sent from the page: Enter opens their email app. |
| **Full stop** | The orange page shrinks into the last full stop of *Skystone.*, which leads back to the first question. |

Links between sections and pages go through a word: the name of the place comes up over the window, closes until it is
solid, and opens on the other side.

The privacy page keeps its heading pressed against the top edge, with the dot showing how far you have read. On the 404
page the dot is the zero, and it can be thrown.

## Motion

- **Everything has weight.** Springs and strings, not easing curves, wherever something is touched. Scrolling is native
  and never taken over; the stage follows it with a short lag.
- **Stops are readable.** Every section has a moment where it stands still, and links lead to that moment.
- **Hands first.** Pointer and finger get an answer in the same frame. Left alone, the page only breathes.

## Two editions

- **Live** needs WebGL2, a window at least 460px high, and a visitor who has not asked for less motion.
- **Still** is the same text in the same type as an ordinary page, each row fitted to the window. It is what visitors get
  otherwise: with reduced motion, without WebGL2 or JavaScript, and on paper.

## Accessibility

- The text is always real text in the document, in reading order; the canvas is `aria-hidden`.
- Links move the keyboard's place as well as the page. Tabbing to something whose scene is not on goes to that scene.
- Skip link, visible focus, a menu that takes the page behind it out of reach, status messages in a live region.
- Sound is off until it is asked for.
