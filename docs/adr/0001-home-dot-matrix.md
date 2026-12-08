# Home dot matrix and tap ripple

Icons and tap ripples live directly on the background dot grid (`src/components/dotMatrix.ts`) rather than on a separate layer or as smooth graphics, so every interaction reads as discrete LEDs on one panel.

## Why

- **Smooth melt at the tail:** Hard brightness steps alone made ripples blink out, so they melt out smoothly at the end.
- **Full-icon coverage:** Any ring reaching the icon covers all of it even while fading, because half an icon looked broken.
- **Surge trail:** Draws over a charcoal disc to hide the white base dot, and steps down in size more than brightness because dimmed colour went murky.
- **No taps through overlays:** Taps on the phone menu, power menu or logo menu don't ripple the grid: the ring can't be seen through their blurred backdrop, and each frame of it made that blur redraw.
- **HDR glow bounds & mask:** Icon switch and tap share one mask rebuild sized to the icon's box (not the hero) so per-frame repaints stay small and overlapping effects don't fight. Normal tap glow cuts out the icon's lit dots rather than its whole box to avoid a hard square edge in the ring.
- **HDR warm-up pixel:** The first HDR content on a page switches a Mac display into HDR mode, which stutters. On a first load that landed on the reveal ring's first glowing frame, so a 1px HDR element at 2% opacity sits in the corner from first paint and the switch happens before anything moves.

## Considered Options

- **Icon grid:** Separate denser icon grid, halftone sizing, Phosphor icons, pulse on role change — dropped and not to bring back.
- **Ripple look:** Smooth rings (read as "fluid dynamics"), single solid blue surge (`blue-400`, then `blue-500` — clashed with the icon's colours), trail glow on the intro ring (too glowy), fading the whole HDR icon glow on tap (clumsy), sparkling grid dots (too busy).
- **Other tap effects tried and dropped:** White flare on lit dots, eased (slower) rings, blue-tinted pops on normal taps, inverting, a "refracted" flare, icon shadow, echo ring.
- **First-load stutter fixes tried before the warm-up pixel:** Redrawing only the ring's band (its wake is ~645px deep, so it barely shrank), holding the role columns until the reveal finished; neither helped. Dropping the reveal ring's HDR glow was the fallback, at the cost of the glow.
