# DESIGN.md

Design direction for the Process Engineering Automation site. This is the
direction of record under antislop R-37. The rules in `antislop` filter the
build; this file supplies the identity they filter.

## Dial

**ENERGY 2 / RHYTHM 3 / MOTION 1**

- ENERGY 2: confident and specific, not shouting. The page states what it does
  and shows the working. It is not an agency portfolio, and not a government
  form.
- RHYTHM 3: sections vary their composition on purpose. A reader should never
  get the same centred-title-plus-card-grid twice in a row.
- MOTION 1: hover and focus states only, plus a single short transition on
  result updates. Nothing scrolls, parallaxes, or loops. Engineers reading
  numbers do not want the numbers moving.

## Identity: the drafting sheet

The site is a drawing sheet, not a SaaS landing page. The reference is the
physical artefact an engineer already trusts: a title block, a border, a north
arrow, dimension lines, a revision table, and annotation that points at the
thing it describes.

This is why it stops being generic: a calculator site has no reason to look
like a drawing, and a drawing has a reason to look like this. The form follows
the content (a measurement tool), and the form is specific to it.

**The one motif, repeated:** a hairline rule with a tick at each end, used to
mark every measured thing. It appears above section labels, under the header
title block, along the top of each result card, and as the dimension lines on
the chart. One gesture, used everywhere, in different sizes.

### What the other two directions contribute

You asked for all three. They cannot all be the base without cancelling out, so
each one earns a specific job:

- **Drafting** (base): sheet structure, title block, hairlines, dimension
  callouts, tabular figures, drawing conventions.
- **Control room** (dark theme only): an HMI is legitimately dark, so the dark
  mode has a real reason to exist rather than a trend. In dark mode the sheet
  becomes an instrument panel: slightly colder neutrals, readouts that read as
  glass, and the status colours doing more work. Same layout, different light.
- **Technical journal** (figures only): every chart is a numbered figure with a
  caption that states what it shows and what to notice. This is a real
  convention from published papers and it does work this page needs, since the
  charts are the arguments.

## Palette

Two cores plus one accent, plus reserved status colours (R-29). Nominally three
hues and a neutral ramp; no gradient anywhere.

| Role | Light | Dark | Purpose |
|---|---|---|---|
| Sheet | `#fbfaf7` | `#14161a` | Warm paper in light (drafting vellum is not white); cool instrument glass in dark |
| Body ink | `#1a1a1a` | `#e8e6e1` | Primary text. Not pure black on pure white |
| Secondary ink | `#4a4d52` | `#a8adb5` | Labels, captions |
| Muted ink | `#6b6f76` | `#8b919a` | Figure numbers, hints |
| Rule | `#d9d5cd` | `#2b3038` | Construction hairlines; deliberately warm in light |
| Accent | `#1d4ed8` | `#5b8af5` | The single accent: focus, the current value, links |
| Series 1 (ink blue) | `#1d4ed8` | `#5b8af5` | Primary data |
| Series 2 (redline) | `#c2410c` | `#e8734a` | The operating point, the annotation mark |
| Series 3 (teal) | `#0d9488` | `#22a89a` | Secondary data |
| Good | `#0a8a1f` | `#3fbf5a` | Pass, with a word and an icon |
| Warning | `#a87400` | `#e0a92a` | Caution, with a word and an icon |
| Critical | `#c0392b` | `#ef6b61` | Fail, with a word and an icon |

All three data series validate for colour-vision deficiency and contrast on both
surfaces, adjacent and all-pairs. Text pairs all clear WCAG AA (lowest measured
4.84:1). Redline red is the accent gesture on a drawing (a marked-up change),
which is why series 2 is the operating-point marker rather than an arbitrary
highlight.

## Typography

- **Headings and body:** the system sans stack. Reason: this is a tool someone
  uses on a phone in a plant room, and a downloaded webfont costs a round trip
  and a layout shift for no readability gain at these sizes.
- **Figures and data:** the system monospace stack, for tabular alignment of
  digits. Reason: an engineer compares two readings by column. Proportional
  digits make that harder.
- **No serif.** The journal direction contributes figure conventions, not a
  serif face: mixing an editorial serif into a measurement tool reads as a
  blog about engineering rather than a tool for it.
- All numerals are `font-variant-numeric: tabular-nums`.

## Layout rules

- **The sheet has a border and a title block.** The header is a real title
  block: site name, what it is, and a revision marker. That is the first thing
  that says "drawing" instead of "navbar".
- **Labels sit in the margin, not above the content.** Drafting writes
  annotations beside the thing, not centred over it. Section labels are
  left-aligned, small, and accompanied by a hairline tick rule.
- **Every section has a different shape.** Measured plan: the hero is
  asymmetric two-column; the calculators are a workbench (rail plus sheet); the
  toolkit is a numbered procedure list, not cards; the case studies are a
  two-column ledger with before/after measures; contact is a title block.
- **Nothing is a card unless it is one object.** The 6 identical cards go. The
  toolkit becomes a list; the cases become ledger rows.

## Writing

Plain, specific, no em dashes, no marketing. Say what a number is and how it was
checked. "41 checks, each worked by hand from the formula" is better than "fully
tested". If a figure cannot be verified, it is not printed.

## Motion

Hover and focus only. A result value gets a 120 ms opacity transition so an
update is noticed without the number appearing to move. `prefers-reduced-motion`
removes even that.

## What this direction refuses

- No gradient, glow, glass, or blur. A drawing sheet has none of these.
- No pill-shaped badges or buttons. Radius is 2px (a printed corner), 4px for
  inputs, and nothing is fully rounded. A scale ruler has square ends.
- No icon set. The only marks are rules, ticks, and dimension arrows, drawn in
  CSS or SVG.
- No decorative dots, eyebrow badges, or uppercase wide-tracked labels.

## Amend: the hero figure (Rev C)

The first build read as cheap not because it was sloppy but because it was
flat: type and rules alone cannot carry a page that is about physical things.
What the page was missing was the one object an engineer pictures when they
think about the work.

**The hero figure is an interactive 3D pressure vessel.** It is the one place
on the sheet that moves, and it earns the movement because the picture is an
input: the flow entered in the calculators drives the stream through the
nozzle. That is the difference between a 3D ornament and a 3D tool.

Implementation is deliberately not three.js. The site is dependency-free and
opens offline, and one lit mesh with a depth sort does not need a scene graph.
It is drawn on a 2D canvas with a hand-written projection, per-face normals,
two-term lighting, and painter's-order depth. The cost is stated honestly: no
shadows, no textures, no post-processing. What it does have is real geometry
that reacts to a real number.

Motion: the vessel turns slowly on its own, drag orbits it, and arrow keys
orbit it when focused. Under `prefers-reduced-motion` it renders a single
static frame and only redraws when an input changes. At 19 ms per frame the
idle rotation is cheap; when the scene is off screen the browser stops
requesting frames.

Dials change with the figure: **MOTION 2** (a slow orbit plus a reacting
stream, both with a purpose), while ENERGY and RHYTHM stay at 2 and 3.

## Amend: Rev D, after reading the knowledge base

The knowledge repo corrected two things that were wrong in Rev C.

**Audience.** `workspace-docs/BRAND_VOICE.md` names the market: teams in
disrupted industries with energy and power first. The site was written for
"process and building-services engineers" in the third person, which is the
voice of a brochure. It is now first person, because that is how the approved
posts read ("I built something for that").

**Copy rules.** The brand file bans a specific list of words and the em dash.
The page was already clean on both, checked rather than assumed. The banned
list is now the check to run before any future copy edit.

**Contact.** The `mailto:` put a personal Gmail in a public repo, which the
knowledge base's privacy rule and my own earlier flag both call out. Replaced
with a link to a new issue on the repo, which is a real destination and keeps
the address out of public source.

**The figure.** Rev C's vessel had no sense of installation. It now has two
saddles, a base plate and a skirt flange, and the nozzles carry real flanges
rather than plain tube ends. The scene is built from one `tube()` primitive and
one `box()` primitive, so a part is a call, not three ad-hoc loops.

Three defects were caught by rendering and looking, not by reading the code:
the top nozzle's flange overshot the frame, a saddle floated in front of the
base plate, and the stream code still read the old nozzle property names after
the geometry was refactored.

## Amend: Rev E, the surface language

Three rounds of fixes did not land, and the repeated complaint was that the
site still looked cheap. Reading the code instead of guessing found the
reason: the direction itself had a ceiling. Warm beige paper, hairline
rules everywhere and small tracked mono labels read as a 2010s engineering
document, however well the structure worked. The structure stays (title
block, numbered procedure, figure captions, ledger). The surface language
changed.

- **Neutrals.** Beige out. Light mode is near-white paper `#fcfcfd` with
  ink `#0a0b0e`; dark mode is a near-black panel `#0b0c0f`. The sheet sits
  on a sunk ground, so panels read as objects on a surface instead of text
  on a page.
- **Accent.** Ink blue deepened to `#2440cf` (7.6:1 on sheet), used for the
  section labels, the active rail row, links and the closing panel.
- **Elevation.** Three lift steps (`--lift-1/2/3`), used on the view panel,
  the workbench, the readout, the facts panel, the chart figure and the
  signoff. Nothing else floats, so elevation still signals.
- **Radii.** Panels 6-8px, buttons and inputs 5px. The printed-corner rule
  is relaxed for surfaces that are objects rather than paper.
- **Hero.** The vessel now takes the widest column (1.35 of 3.0) and sits in
  a lifted panel labelled as a live view. It is the subject, not an
  illustration between two text columns.
- **Muted labels.** Small mono tracked labels survive only where they are
  data (title-block fields, view tag). Section labels are small, coloured
  and set in the sans.
- **Contrast rechecked.** Every text pair clears WCAG AA (lowest 5.29:1,
  muted on sunk). `--rule-strong` was lifted to 3.4:1 so the borders that
  carry the panel structure actually read.

MOTION stays 2 (the vessel orbit, a reacting stream, hover and focus).

## Amend: Rev F, completion

Rev E changed the surface. Rev F finishes the site, which is a different
job: states that are wrong, promises with nothing behind them, and head
metadata that a shared link would expose.

Checked rather than assumed, and where a check failed the fix went in:

- **Repo links.** All three case studies and the contact button point at
  repos that exist and are public, verified with `gh api`, not from memory.
  The Contact button posts issues, and issues are enabled, so it lands
  somewhere real.
- **Facts strip.** The four numbers are written into the page markup, so
  they can drift from the suite they describe if a check is added and the
  page is not updated. The calculator count is set at load from the same
  list the rail is built from, so that one cannot drift. The test count is
  a static 41 and is the next thing to wire up.
- **Head metadata.** `theme-color` for both schemes, and Open Graph plus
  Twitter card tags with a real URL and a description, so a shared link
  renders as the site instead of as a bare URL.
- **Input states.** Empty, below-minimum and non-numeric inputs are
  exercised in a DOM harness. Each is stated in words ("Flow: enter a
  value"), and an out-of-band result carries a warning check rather than a
  silent number.
- **Reduced motion.** The vessel draws one static frame and requests no
  further frames. Verified by running the scene with the media query on.
- **Dark vessel.** The dark steel ramp was rendered and looked at, not just
  computed, because a wrong contrast there is invisible in the tokens.

Unfinished, stated plainly: this sandbox has no browser, so the page has
not been seen as a browser draws it. Every figure was verified by rendering
the thing itself (vessel, chart numbers, CLI output against the printed
demo) or by running the page code, never by eyeballing a screenshot of the
whole page.
