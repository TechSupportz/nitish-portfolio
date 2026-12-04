import { BLUE, SKY, clamp, readMatrixGrid } from "./dotGrid"

// The phone menu's dot grid, drawn on a canvas so it can play one moment:
// a ring of lit, swollen dots centred on the pill. Opening, it grows out of
// the pill and switches the grid on behind it; closing, it contracts back
// and lands in the pill, switching the grid off. Nothing else moves.

// Resting dot opacity, even across the whole frost.
const BASE_ALPHA = 0.12

// Opening: one smooth quadratic ease-out, so it doesn't race away from the
// pill. The menu's text rises in as the ring reaches it (see arrival()),
// a beat after the front has passed.
const OPEN_MS = 850
const easeOut = (t: number) => 1 - (1 - t) ** 2
const easeOutInverse = (f: number) => 1 - Math.sqrt(1 - f)
const TEXT_LAG_MS = 70
// Closing: quick and snappy. A cubic ease-out, so the ring moves the moment
// you tap and settles as it lands in the pill. Text fades a beat before the
// ring reaches it.
const CLOSE_MS = 420
const snap = (t: number) => 1 - (1 - t) ** 3
const snapInverse = (f: number) => 1 - Math.cbrt(1 - f)
const TEXT_LEAD_MS = 30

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
const batchColors = new Map<number, string>()
const batchColor = (key: number) => {
    let color = batchColors.get(key)
    if (color) return color
    const q = (shift: number) =>
        (((key >> shift) & 63) << COLOR_SHIFT) + (1 << (COLOR_SHIFT - 1))
    color = `rgba(${q(20)},${q(14)},${q(8)},${(key & 255) / ALPHA_STEPS})`
    batchColors.set(key, color)
    return color
}

export const mountDrawerMatrix = (
    frost: HTMLElement,
    canvas: HTMLCanvasElement,
) => {
    const ctx = canvas.getContext("2d")
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")

    let grid = readMatrixGrid()
    let width = 0
    let height = 0
    let dpr = 1
    let cols = 0
    let rows = 0
    let laidOut = false
    const base = document.createElement("canvas")
    const baseCtx = base.getContext("2d")
    const batches = new Map<number, Path2D>()

    let frame = 0
    // The running ring: its centre (the pill), how far it travels, which
    // way, and when it started.
    let ring: {
        x: number
        y: number
        reach: number
        closing: boolean
        start: number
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
        width = box.width
        height = box.height
        dpr = Math.min(2, window.devicePixelRatio || 1)
        canvas.width = base.width = Math.round(width * dpr)
        canvas.height = base.height = Math.round(height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0)

        const { pitch, offset, dotRadius } = grid
        cols = Math.floor((width - offset) / pitch) + 1
        rows = Math.floor((height - offset) / pitch) + 1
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
            return ring.reach * (1 - snap(clamp((now - ring.start) / CLOSE_MS)))
        }
        return ring.reach * easeOut(clamp((now - ring.start) / OPEN_MS))
    }

    const draw = (now: number) => {
        frame = 0
        if (!ctx || !ring) return
        const { pitch, offset, dotRadius } = grid
        const { x: cx, y: cy, reach, closing } = ring
        const done =
            now - ring.start >= (closing ? CLOSE_MS : OPEN_MS)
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
        if (radius - inside > 0) {
            ctx.save()
            ctx.beginPath()
            ctx.arc(cx, cy, radius - inside, 0, Math.PI * 2)
            ctx.clip()
            ctx.drawImage(base, 0, 0, width, height)
            ctx.restore()
        }

        const outer = radius + outside
        const r0 = Math.max(0, Math.ceil((cy - outer - offset) / pitch))
        const r1 = Math.min(rows - 1, Math.floor((cy + outer - offset) / pitch))
        for (let r = r0; r <= r1; r++) {
            const y = offset + r * pitch
            for (let c = 0; c < cols; c++) {
                const x = offset + c * pitch
                const dist = Math.hypot(x - cx, y - cy)
                if (dist < radius - inside || dist > outer) continue
                // < 0 ahead of the front, > 0 behind it, in rows.
                const d = ((closing ? dist - radius : radius - dist) / pitch)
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
                const across = cols > 1 ? c / (cols - 1) : 0.5
                const tint = (i: number) =>
                    255 + (SKY[i] + (BLUE[i] - SKY[i]) * across - 255) * level
                const key =
                    (((tint(0) >> COLOR_SHIFT) << 20) |
                        ((tint(1) >> COLOR_SHIFT) << 14) |
                        ((tint(2) >> COLOR_SHIFT) << 8)) +
                    Math.round(alpha * ALPHA_STEPS)
                let path = batches.get(key)
                if (!path) batches.set(key, (path = new Path2D()))
                const size = dotRadius * (1 + GROW * level)
                path.moveTo(x + size, y)
                path.arc(x, y, size, 0, Math.PI * 2)
            }
        }
        for (const [key, path] of batches) {
            ctx.fillStyle = batchColor(key)
            ctx.fill(path)
        }
        batches.clear()

        frame = requestAnimationFrame(draw)
    }

    // Start a ring at (x, y), the pill's centre in frost coordinates.
    const play = (x: number, y: number, closing: boolean) => {
        ring = { x, y, reach: reachFrom(x, y), closing, start: performance.now() }
        frame = requestAnimationFrame(draw)
    }

    return {
        open(x: number, y: number) {
            stop()
            if (!layout()) return
            if (reduced.matches) {
                drawResting()
                return
            }
            // Blank until the first frame, so the grid never flashes in whole.
            ctx?.clearRect(0, 0, width, height)
            play(x, y, false)
        },
        close(x: number, y: number) {
            stop()
            if (!ctx || !laidOut || reduced.matches) return
            play(x, y, true)
        },
        // When the opening ring reaches (x, y), in ms after open(), plus a
        // beat so text rises out of its tail. 0 with no ring.
        arrival(x: number, y: number) {
            if (!ring || ring.closing) return 0
            const f = clamp(Math.hypot(x - ring.x, y - ring.y) / ring.reach)
            return OPEN_MS * easeOutInverse(f) + TEXT_LAG_MS
        },
        // When the closing ring reaches (x, y), in ms after close(), less a
        // beat so text is gone just before it. 0 with no ring.
        departure(x: number, y: number) {
            if (!ring || !ring.closing) return 0
            const f = clamp(1 - Math.hypot(x - ring.x, y - ring.y) / ring.reach)
            return Math.max(0, CLOSE_MS * snapInverse(f) - TEXT_LEAD_MS)
        },
        closeMs: () => (ring?.closing ? CLOSE_MS : 0),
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
