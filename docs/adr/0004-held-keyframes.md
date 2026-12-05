# Held keyframes for slow infinite animations

The contact LED's pulse uses held keyframes (`steps(1, end)` over eased stops from `scripts/held-keyframes.mjs`), not a smooth easing curve. The logo's halo and the contact LED's halo are lit at a steady level instead of breathing.

## Why

- **Idle GPU cost:** A smooth infinite animation, even a compositor-only opacity fade, makes Chrome draw a new frame at the display's full refresh rate for as long as the page is open. On a 120Hz Mac the logo's breathing halo alone kept the GPU process at ~10% with every page sitting idle, and the contact page's LED halo and pulse took it to ~15%. With held keyframes Chrome only draws when a value changes, and idle GPU fell to 2–5%.
- **Equal steps, not equal times:** The pulse moves in equal steps (under 1px of ring growth each), each switched in where `--ease-out-strong` crosses halfway to it, so every moment shows the nearest step and the ring ends cleanly. Sampling at equal times made it jump most where it moves fastest; switching at each step instead of halfway left a faint ring hanging. Steps closer than a 60Hz frame are dropped.
- **On brand:** LEDs dim in steps, and the dot matrix's taps already step through hard levels.

## Considered Options

- **Breathing halos as held keyframes:** Worked (the logo's took idle GPU from ~10% to ~2%), but the contact halo read as too much glow, and a steady halo is calmer and free. Dropped for both.
- **Pausing when the window loses focus:** Doesn't help a dev window left visible on a second screen.
- **`steps(n)` over the original two keyframes:** Cheap, but linear, so it loses the ease.
