# Logo boot easter egg and phone power menus

The logo restart easter egg (`Logo.astro`, `Navbar.astro`) reloads the page on purpose instead of replaying the animation in place, so the full first-visit boot runs from a clean state.

## Why

- **OSD middle ground:** Desktop's "No signal." panel mixes monitor OSD structure with the site's typography so it reads as hardware without breaking the site's visual language.
- **Platform-native touch menus:** Phones get familiar power-menu patterns rather than a desktop context menu (Android uses a lighter blur than iOS so the page still reads through). Android's long-press `contextmenu` is suppressed so the desktop menu never shows.

## Considered Options

- **OSD styling:** Literal monitor OSD with gradients (read as too 3D); bare dotted box (didn't read as a monitor).
- **Shutdown effects:** CRT collapse, dither-away, LED board row scan, e-ink refresh, backlight fade — tried and dropped in favour of a hard cut to black.
