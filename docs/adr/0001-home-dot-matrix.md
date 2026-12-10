# Home dot matrix and tap ripple

Icons and tap ripples live directly on the background dot grid (`src/components/dotMatrix.ts`) rather than on a separate layer or as smooth graphics, so every interaction reads as discrete LEDs on one panel.

## Why

- **Smooth melt at the tail:** Hard brightness steps alone made ripples blink out, so they melt out smoothly at the end.
- **Full-icon coverage:** Any ring reaching the icon covers all of it even while fading, because half an icon looked broken.
- **Surge trail:** Draws over a charcoal disc to hide the white base dot, and steps down in size more than brightness because dimmed colour went murky.
- **No taps through overlays:** Taps on the phone menu, power menu or logo menu don't ripple the grid: the ring can't be seen through their blurred backdrop, and each frame of it made that blur redraw.
- **HDR glow bounds & mask:** Icon switch and tap share one mask sized to the icon's box (not the hero) so per-frame repaints stay small and overlapping effects don't fight. Resting icons use a pre-decoded PNG mask and taps composite only the changed dots against it, because rebuilding ~1,000 CSS radial-gradients every frame cost ~23% CPU in Safari. Normal tap glow cuts out the icon's lit dots only when the ring overlaps the icon, avoiding a hard square edge without paying for the extra mask layer everywhere else.
- **Ripple glow masked per ring, few at once:** Each ripple's glow is masked to a 3-column `repeat-x` dot+fade PNG strip (exact integer pitch multiple, avoiding an extra gradient composite pass per ring) within a coarsely stepped box, so CoreAnimation isn't reallocating an HDR surface on every ring step. Because rapid taps still stack HDR layers on big screens, only the newest taps glow (1 on 4K/5K viewports, 2 on smaller screens) and older ones carry on as plain rings, and the host stays hidden whenever no glowing ring is alive.
- **HDR warm-up pixel:** The first HDR content on a page switches a Mac display into HDR mode, which stutters. On a first load that landed on the reveal ring's first glowing frame, so a 1px HDR element at 2% opacity sits in the corner from first paint and the switch happens before anything moves.

## Considered Options

- **Icon grid:** Separate denser icon grid, halftone sizing, Phosphor icons, pulse on role change — dropped and not to bring back.
- **Ripple look:** Smooth rings (read as "fluid dynamics"), single solid blue surge (`blue-400`, then `blue-500` — clashed with the icon's colours), trail glow on the intro ring (too glowy), fading the whole HDR icon glow on tap (clumsy), sparkling grid dots (too busy).
- **Other tap effects tried and dropped:** White flare on lit dots, eased (slower) rings, blue-tinted pops on normal taps, inverting, a "refracted" flare, icon shadow, echo ring.
- **One full-matrix dot mask on the ripple host:** Built once per layout, but Safari recomposited the whole matrix every frame any ring under it moved, which HDR's float buffers made expensive on big screens.
- **Disabling ripple HDR glow on desktop (`pointer: fine`):** Dropped desktop GPU load to SDR parity as a stopgap, at the cost of losing the glowing wave on desktop; replaced by keeping ripple glow everywhere while cutting the canvas, icon glow, and per-ring mask overhead.
- **First-load stutter fixes tried before the warm-up pixel:** Redrawing only the ring's band (its wake is ~645px deep, so it barely shrank), holding the role columns until the reveal finished; neither helped. Dropping the reveal ring's HDR glow was the fallback, at the cost of the glow.
