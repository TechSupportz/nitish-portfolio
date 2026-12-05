// Prints the held keyframes for the contact LED's pulse. Paste the output
// over the matching @keyframes in contact.astro. Why they're held: docs/adr/0004-held-keyframes.md
//
//   node scripts/held-keyframes.mjs

const bezier = (x1, y1, x2, y2) => t => {
    const at = (s, a, b) =>
        3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
    let lo = 0
    let hi = 1
    for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2
        if (at(mid, x1, x2) < t) lo = mid
        else hi = mid
    }
    return at((lo + hi) / 2, y1, y2)
}
const inverse = ease => y => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2
        if (ease(mid) < y) lo = mid
        else hi = mid
    }
    return (lo + hi) / 2
}
const round = (n, digits = 3) => +n.toFixed(digits)

// --ease-out-strong in global.css
const easeOutStrong = bezier(0.23, 1, 0.32, 1)

// n + 1 equal levels, each held (steps(1, end)) from where the eased curve
// crosses halfway to it: the nearest level at every moment, in either
// direction, so the ends get a real hold. Dense where the curve is steep,
// sparse where it's flat
const stops = (ease, n) => [
    [0, 0],
    ...Array.from({ length: n }, (_, i) => [
        inverse(ease)((i + 0.5) / n),
        (i + 1) / n,
    ]),
    [1, 1],
]

// Drops steps that would land less than a 60Hz frame after the last kept
// one (the steep start of an ease-out); the next step catches up
const atMost60Hz = (list, ms) =>
    list.filter(function ([t], i) {
        if (i > 0 && i < list.length - 1 && (t - this.last) * ms < 1000 / 60)
            return false
        this.last = t
        return true
    }, { last: 0 })

// The pulse ring grows and fades over the first 55% of each 3s cycle
const pulse = (n, end = 0.55) =>
    "    @keyframes cp-pulse {\n" +
    atMost60Hz(stops(easeOutStrong, n), 3000 * end)
        .map(
            ([t, p]) =>
                `        ${round(t * end * 100, 2)}% { transform: scale(${round(1 + 0.65 * p)}); opacity: ${round(0.5 * (1 - p))}; }`,
        )
        .join("\n") +
    "\n        100% { transform: scale(1.65); opacity: 0; }\n    }"

console.log(pulse(20))
