import { BLUE, SKY, clamp, readMatrixGrid } from "./dotGrid"

// The phone menu's dot grid, drawn on a canvas so it can play one moment:
// a ring of lit, swollen dots centred on the pill. Opening, it grows out of
// the pill and switches the grid on behind it; closing, it contracts back
// and lands in the pill, switching the grid off. Nothing else moves.

// Resting dot opacity, even across the whole frost.
const BASE_ALPHA = 0.12

// A CSS-style cubic-bezier: `at` maps time (0..1) to progress, `inverse`
// maps progress back to time. Both solve by bisection; the curves below
// are monotonic in x and y.
const bezier = (x1: number, y1: number, x2: number, y2: number) => {
    const axis = (a: number, b: number) => (s: number) =>
        3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
    const x = axis(x1, x2)
    const y = axis(y1, y2)
    const solve = (fn: (s: number) => number, target: number) => {
        let lo = 0
        let hi = 1
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2
            if (fn(mid) < target) lo = mid
            else hi = mid
        }
        return (lo + hi) / 2
    }
    return {
        at: (t: number) => y(solve(x, clamp(t))),
        inverse: (f: number) => x(solve(y, clamp(f))),
    }
}

type Points = readonly [number, number, number, number]

// Curves are solved once per set of points, not once per play.
const curves = new Map<string, ReturnType<typeof bezier>>()
const curve = (points: Points) => {
    const key = points.join()
    let solved = curves.get(key)
    if (!solved) curves.set(key, (solved = bezier(...points)))
    return solved
}

// A curve from global.css's easing tokens, so the canvas moves on the same
// curves as the CSS. Falls back to the token's value if it can't be read.
const tokenCurve = (name: string, fallback: Points): Points => {
    const value = getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .match(/cubic-bezier\(([^)]+)\)/)?.[1]
        .split(",")
        .map(Number)
    return value?.length === 4 && value.every(Number.isFinite)
        ? (value as unknown as Points)
        : fallback
}

// Opening (--ease-drawer): leaves the pill fast and spends the rest
// settling. The menu's text is in within ~200ms (see arrival(), a beat
// after the front passes); the long tail is only the far corner filling
// in, so the open feels quick while the grid lands softly.
const OPEN_MS = 850
const TEXT_LAG_MS = 70
// Closing (--ease-out-cubic): an exit, so it moves the moment you tap and
// settles as it lands in the pill. Half the open: exits get out of the
// way. Text fades a beat before the ring reaches it.
const CLOSE_MS = 420
const TEXT_LEAD_MS = 30

// Overrides for one close, for prototyping: duration and bezier points.
export type CloseStyle = {
    ms?: number
    ease?: Points
}

// Ring shape, in rows: a short fade-in ahead of the front, a longer tail
// behind it. Brightness and size are continuous, so dots glide between
// rows instead of stepping.
const LEAD_ROWS = 1.5
const TAIL_ROWS = 6
const TAIL_FALLOFF = 2.2
const FRONT_ALPHA = 0.9
// Lit dots swell by up to this much of their radius.
const GROW = 1
// The ring is brightest at the pill and fades to this at its widest.
const FAR_FADE = 0.5

// Batched dot colours: RGB to 6 bits a channel, alpha to 1/ALPHA_STEPS.
const COLOR_SHIFT = 2
const ALPHA_STEPS = 128
// A key is the colour (key >> 8) plus its alpha step (key & 255). Fills set
// the colour once per run of keys sharing it and the alpha through
// globalAlpha: setting fillStyle parses its string every time.
const batchColors = new Map<number, string>()
const batchColor = (color: number) => {
    let css = batchColors.get(color)
    if (css) return css
    const q = (shift: number) =>
        (((color >> shift) & 63) << COLOR_SHIFT) + (1 << (COLOR_SHIFT - 1))
    css = `rgb(${q(12)},${q(6)},${q(0)})`
    batchColors.set(color, css)
    return css
}

export const mountDrawerMatrix = (
    frost: HTMLElement,
    canvas: HTMLCanvasElement,
) => {
    const ctx = canvas.getContext("2d")
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    // Read when played, so they follow the tokens.
    const openEase = () =>
        curve(tokenCurve("--ease-drawer", [0.32, 0.72, 0, 1]))
    const closeCurve = () => tokenCurve("--ease-out-cubic", [0.33, 1, 0.68, 1])

    let grid = readMatrixGrid()
    let width = 0
    let height = 0
    let dpr = 1
    let cols = 0
    let rows = 0
    let laidOut = false
    // What the canvases were last sized and drawn for; a matching layout
    // skips reallocating them and redrawing the resting grid.
    let sizedFor = ""
    const base = document.createElement("canvas")
    const baseCtx = base.getContext("2d")
    // Per-column brand tint, and the lit dots of one frame, reused across
    // frames so drawing allocates nothing. Each lit dot is packed as
    // key * DOT_SLOTS + index, so a plain numeric sort groups it by colour.
    const DOT_SLOTS = 2 ** 20
    let tintR = new Float64Array(0)
    let tintG = new Float64Array(0)
    let tintB = new Float64Array(0)
    let litX = new Float64Array(0)
    let litY = new Float64Array(0)
    let litSize = new Float64Array(0)
    let lit = new Float64Array(0)

    let frame = 0
    // The running ring: its centre (the pill), how far it travels, which
    // way, when it started, and how long it runs on which curve.
    let ring: {
        x: number
        y: number
        reach: number
        closing: boolean
        start: number
        ms: number
        ease: ReturnType<typeof bezier>
    } | null = null

    const stop = () => {
        cancelAnimationFrame(frame)
        frame = 0
        ring = null
    }

    // Size the canvas to the frost and prerender the resting grid once.
    const layout = () => {
        const box = frost.getBoundingClientRect()
        if (!ctx || !baseCtx || box.width === 0 || box.height === 0) {
            return false
        }
        grid = readMatrixGrid()
        const nextDpr = Math.min(2, window.devicePixelRatio || 1)
        const key = `${box.width}x${box.height}@${nextDpr}:${grid.dot}`
        if (key === sizedFor) return (laidOut = true)
        width = box.width
        height = box.height
        dpr = nextDpr
        canvas.width = base.width = Math.round(width * dpr)
        canvas.height = base.height = Math.round(height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0)

        const { pitch, offset, dotRadius } = grid
        cols = Math.floor((width - offset) / pitch) + 1
        rows = Math.floor((height - offset) / pitch) + 1
        tintR = new Float64Array(cols)
        tintG = new Float64Array(cols)
        tintB = new Float64Array(cols)
        for (let c = 0; c < cols; c++) {
            const across = cols > 1 ? c / (cols - 1) : 0.5
            tintR[c] = SKY[0] + (BLUE[0] - SKY[0]) * across
            tintG[c] = SKY[1] + (BLUE[1] - SKY[1]) * across
            tintB[c] = SKY[2] + (BLUE[2] - SKY[2]) * across
        }
        const dots = cols * rows
        litX = new Float64Array(dots)
        litY = new Float64Array(dots)
        litSize = new Float64Array(dots)
        lit = new Float64Array(dots)
        const path = new Path2D()
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const x = offset + c * pitch
                const y = offset + r * pitch
                path.moveTo(x + dotRadius, y)
                path.arc(x, y, dotRadius, 0, Math.PI * 2)
            }
        }
        baseCtx.clearRect(0, 0, width, height)
        baseCtx.fillStyle = `rgb(255 255 255 / ${BASE_ALPHA})`
        baseCtx.fill(path)
        sizedFor = key
        laidOut = true
        return true
    }

    const drawResting = () => {
        if (!ctx) return
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(base, 0, 0, width, height)
    }

    // Far enough for the whole ring, tail and all, to clear every corner.
    const reachFrom = (x: number, y: number) =>
        Math.max(
            Math.hypot(x, y),
            Math.hypot(width - x, y),
            Math.hypot(x, height - y),
            Math.hypot(width - x, height - y),
        ) +
        TAIL_ROWS * grid.pitch

    const radiusAt = (now: number) => {
        if (!ring) return 0
        if (ring.closing) {
            return ring.reach * (1 - ring.ease.at((now - ring.start) / ring.ms))
        }
        return ring.reach * ring.ease.at((now - ring.start) / ring.ms)
    }

    const draw = (now: number) => {
        frame = 0
        if (!ctx || !ring) return
        const { pitch, offset, dotRadius } = grid
        const { x: cx, y: cy, reach, closing } = ring
        const done = now - ring.start >= ring.ms
        if (done) {
            stop()
            if (closing) ctx.clearRect(0, 0, width, height)
            else drawResting()
            return
        }

        const radius = radiusAt(now)
        const fade = 1 - (1 - FAR_FADE) * clamp(radius / reach)
        // The grid is on inside the ring either way. Opening, inside is
        // behind the front; closing, it's ahead of it.
        const inside = (closing ? LEAD_ROWS : TAIL_ROWS) * pitch
        const outside = (closing ? TAIL_ROWS : LEAD_ROWS) * pitch

        ctx.clearRect(0, 0, width, height)
        if (radius - inside >= reach - TAIL_ROWS * pitch) {
            // The grid is on in every corner: no clip needed.
            ctx.drawImage(base, 0, 0, width, height)
        } else if (radius - inside > 0) {
            ctx.save()
            ctx.beginPath()
            ctx.arc(cx, cy, radius - inside, 0, Math.PI * 2)
            ctx.clip()
            ctx.drawImage(base, 0, 0, width, height)
            ctx.restore()
        }

        const outer = radius + outside
        const hole = radius - inside
        const r0 = Math.max(0, Math.ceil((cy - outer - offset) / pitch))
        const r1 = Math.min(rows - 1, Math.floor((cy + outer - offset) / pitch))
        let n = 0
        for (let r = r0; r <= r1; r++) {
            const y = offset + r * pitch
            const dy = y - cy
            // Only the columns this row's slice of the ring can touch: the
            // outer circle's chord, less the inner one's. A column of slack
            // each side; the distance test below still decides.
            const span = Math.sqrt(Math.max(0, outer * outer - dy * dy))
            const gap =
                hole > Math.abs(dy) ? Math.sqrt(hole * hole - dy * dy) : 0
            const c0 = Math.max(0, Math.floor((cx - span - offset) / pitch) - 1)
            const c1 = Math.min(
                cols - 1,
                Math.ceil((cx + span - offset) / pitch) + 1,
            )
            const g0 = Math.ceil((cx - gap - offset) / pitch) + 1
            const g1 = Math.floor((cx + gap - offset) / pitch) - 1
            for (let c = c0; c <= c1; c++) {
                if (c === g0 && g0 <= g1) c = g1 + 1
                const x = offset + c * pitch
                const dx = x - cx
                const dist = Math.sqrt(dx * dx + dy * dy)
                if (dist < hole || dist > outer) continue
                // < 0 ahead of the front, > 0 behind it, in rows.
                const d = (closing ? dist - radius : radius - dist) / pitch
                const shape =
                    d < 0
                        ? 1 - (-d / LEAD_ROWS) ** 2
                        : Math.exp(-d / TAIL_FALLOFF)
                const level = clamp(shape) * fade
                // Inside the ring, never dimmer than the resting grid.
                const alpha =
                    dist < radius
                        ? Math.max(BASE_ALPHA, level * FRONT_ALPHA)
                        : level * FRONT_ALPHA
                if (alpha < 0.01) continue

                // White at rest, tinted along the brand gradient as it lights.
                const red = 255 + (tintR[c] - 255) * level
                const green = 255 + (tintG[c] - 255) * level
                const blue = 255 + (tintB[c] - 255) * level
                const key =
                    (((red >> COLOR_SHIFT) << 20) |
                        ((green >> COLOR_SHIFT) << 14) |
                        ((blue >> COLOR_SHIFT) << 8)) +
                    Math.round(alpha * ALPHA_STEPS)
                litX[n] = x
                litY[n] = y
                litSize[n] = dotRadius * (1 + GROW * level)
                lit[n] = key * DOT_SLOTS + n
                n++
            }
        }
        // One fill per colour. Lit dots never overlap, so order is free.
        const sorted = lit.subarray(0, n).sort()
        let color = -1
        for (let i = 0; i < n;) {
            const key = Math.floor(sorted[i] / DOT_SLOTS)
            ctx.beginPath()
            for (; i < n && Math.floor(sorted[i] / DOT_SLOTS) === key; i++) {
                const j = sorted[i] - key * DOT_SLOTS
                const x = litX[j]
                const y = litY[j]
                const size = litSize[j]
                ctx.moveTo(x + size, y)
                ctx.arc(x, y, size, 0, Math.PI * 2)
            }
            if (key >> 8 !== color) {
                color = key >> 8
                ctx.fillStyle = batchColor(color)
            }
            ctx.globalAlpha = (key & 255) / ALPHA_STEPS
            ctx.fill()
        }
        ctx.globalAlpha = 1

        frame = requestAnimationFrame(draw)
    }

    // Start a ring at (x, y), the pill's centre in frost coordinates.
    // Start a ring at (x, y), the pill's centre. `from` is the radius it
    // starts at: when one direction interrupts the other, the new ring picks
    // up where the old one was instead of jumping back to its start.
    const play = (
        x: number,
        y: number,
        closing: boolean,
        ms: number,
        ease: ReturnType<typeof bezier>,
        from: number | null,
    ) => {
        const reach = reachFrom(x, y)
        const at =
            from === null
                ? 0
                : ease.inverse(closing ? 1 - from / reach : from / reach)
        ring = {
            x,
            y,
            reach,
            closing,
            start: performance.now() - at * ms,
            ms,
            ease,
        }
        frame = requestAnimationFrame(draw)
    }

    // The running ring's radius, or null with none.
    const current = () => (ring ? radiusAt(performance.now()) : null)
    // ms from now until the ring's progress reaches `f`.
    const until = (f: number) =>
        ring
            ? ring.ms * ring.ease.inverse(f) - (performance.now() - ring.start)
            : 0

    return {
        open(x: number, y: number) {
            const from = current()
            stop()
            if (!layout()) return
            if (reduced.matches) {
                drawResting()
                return
            }
            // Blank until the first frame, so the grid never flashes in whole.
            ctx?.clearRect(0, 0, width, height)
            play(x, y, false, OPEN_MS, openEase(), from)
        },
        close(x: number, y: number, style: CloseStyle = {}) {
            const from = current()
            stop()
            if (!ctx || !laidOut || reduced.matches) return
            play(
                x,
                y,
                true,
                style.ms ?? CLOSE_MS,
                curve(style.ease ?? closeCurve()),
                from,
            )
        },
        // ms from now until the opening ring reaches (x, y), plus a beat so
        // text rises out of its tail. 0 with no ring.
        arrival(x: number, y: number) {
            if (!ring || ring.closing) return 0
            const f = clamp(Math.hypot(x - ring.x, y - ring.y) / ring.reach)
            return Math.max(0, until(f) + TEXT_LAG_MS)
        },
        // ms from now until the closing ring reaches (x, y), less a beat so
        // text is gone just before it. 0 with no ring.
        departure(x: number, y: number) {
            if (!ring || !ring.closing) return 0
            const f = clamp(1 - Math.hypot(x - ring.x, y - ring.y) / ring.reach)
            return Math.max(0, until(f) - TEXT_LEAD_MS)
        },
        // ms from now until the closing ring lands. 0 with none.
        closeMs: () => (ring?.closing ? Math.max(0, until(1)) : 0),
        // Lay out ahead of the first open. No-op on desktop, where the
        // frost has no box.
        prepare() {
            if (!ring) layout()
        },
        resize(isOpen: boolean) {
            if (!isOpen) {
                laidOut = false
                return
            }
            stop()
            if (layout()) drawResting()
        },
        pitch() {
            if (!laidOut) grid = readMatrixGrid()
            return grid.pitch
        },
    }
}
