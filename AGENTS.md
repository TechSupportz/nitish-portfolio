# nitish-portfolio

## Design direction

The site is **minimal**: dark, dotted, lots of space, one blue accent. Each
change adds one idea and leaves the rest alone.

- **One moving idea at a time.** A page has one interactive moment; hovers get
  one response. When riffing on feedback, change only what was asked.
- **Brand guide is a direction, not a spec.** The NM3217 guide's motifs (dots,
  lit vs unlit LEDs, blue full stop, dotted rules) are raw material to
  reinterpret for the web. Print layouts (business card, resume, terminal
  cover) stay in print.
- **Copy sounds like Nitish**: casual, a little self-deprecating. Plain words
  over developer in-jokes.

### Cross-page system

What ties the pages together:

- the blue full stop on headings and the active item
- dotted rules as every divider
- one signature moment per page (Home: the LED matrix, So Far: the LED year
  readout, Projects: the terminal sidebar)
- one dim level, 35%, for whatever isn't in focus
- small DM Sans eyebrows at 50% white

The **• / •• / ••• dot counts belong to Home only.** Other pages carry meaning
in their labels.

### Home dot matrix (`src/components/dotMatrix.ts`)

- Lucide icons light dots on the background grid itself. Grid size is set in
  one place: `--matrix-dot` in `src/styles/global.css`; pitch and icon-dot
  size derive from the guide's ratios (dot:gap 3:4, icon dot ⅔ of pitch), so
  change size there, not in the TS constants.
- Icon switching, tap ripples, or HDR glow: see
  [docs/adr/0001-home-dot-matrix.md](docs/adr/0001-home-dot-matrix.md) before
  changing.

### Logo boot (`Logo.astro`, `Navbar.astro`)

- Plays once per session (~1.7s). Timing is split across `Logo.astro` (CSS
  delays), `BOOT_MS` in `Navbar.astro`, `--home-boot` in `global.css`, and
  `HOME_BOOT_*` in `uiStore.ts`; retime them together.
- Home sets `noSelect` on `Layout` so a long press never starts a text
  selection.
- Desktop shutdown/OSD easter egg or phone power menus: see
  [docs/adr/0002-logo-boot-and-power-menu.md](docs/adr/0002-logo-boot-and-power-menu.md)
  before changing.

### Web fonts (`scripts/subset-fonts.py`, `src/assets/fonts/`)

- Each face is cut to what the site renders: a preloaded `core` file and an
  `ext` file behind `unicode-range` for the rest of latin. The core character
  lists live in the script; when you add copy in a new character, a Poppins
  weight, or a DM Sans weight outside 300–1000, update them and rerun
  `uv run scripts/subset-fonts.py`. Missing characters still render, but from
  the lazy ext file after a swap.

### Resume (`public/resume.pdf`)

- Built from the `general` variant in `~/Documents/Resume` (Typst); edit it
  there, never here. `.githooks/pre-commit` copies in a new PDF when that repo's
  committed version changes. Fresh clones need
  `git config core.hooksPath .githooks`.

### Favicon (`public/favicon.svg`)

- The bare mark, no background tile. An inline `prefers-color-scheme` rule
  swaps the letters between charcoal and white.

### Projects page

- Fixed terminal sidebar on desktop (`ProjectsSidebar.astro`), single-line
  prompt bar below `lg` (`ProjectsPromptBar.astro`), and unornamented cards
  with corner viewfinder brackets on hover (`ProjectCard.astro`). Easter-egg
  copy is Nitish's own; keep it verbatim.
- Terminal sidebar, phone prompt bar, bottom-scroll easter egg, or project
  cards: see [docs/adr/0003-projects-page.md](docs/adr/0003-projects-page.md)
  before changing.

## ADRs (`docs/adr/`)

- Code is the source of truth for **what** the site does; ADRs only record **why** and **considered/dropped options**.
- If code diverges from an ADR, write a new ADR (moving the abandoned approach under `Considered Options`) and delete the old one.
