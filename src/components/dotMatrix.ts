import { $activeRole, $homeBootStart, HOME_BOOT_WAVE_MS } from "@store/uiStore"
import {
    BLUE,
    SKY,
    TAP_LEVELS,
    clamp,
    readMatrixGrid,
    tapTail,
} from "./dotGrid"

type TRect = { x0: number; y0: number; x1: number; y1: number }

// The grid's size lives in global.css (--matrix-*), shared with the .dot-grid
// banners, and is read on every layout. These are only fallbacks
let PITCH = 12
let OFFSET = 6
let DOT_RADIUS = 2.5
let DOT_RADIUS_MOBILE = 2.7
let BASE_ALPHA = 0.3
let ICON_RADIUS = 4.45
const readGrid = () => {
    const grid = readMatrixGrid()
    PITCH = grid.pitch
    OFFSET = grid.offset
    DOT_RADIUS = grid.dotRadius
    DOT_RADIUS_MOBILE = grid.dotRadiusMobile
    BASE_ALPHA = grid.baseAlpha
    ICON_RADIUS = grid.iconRadius
}

const ICON_ALPHA = 0.9
// Icon stroke in Lucide's 24-unit space (Lucide itself draws at 2)
const ICON_STROKE = 2.7
const ICON_STROKE_MOBILE = 3.2
// Largest the icon gets, in px; its size in dots follows the pitch
const ICON_MAX_PX = 576
// Share of the area the icon may take. On desktop the area is the whole hero,
// so the icon sits top-right and only overlaps the copy slightly
const ICON_SLOT_FILL_X = 0.48
const ICON_SLOT_FILL_Y = 0.76
// The mobile matrix is tall, so height gets a smaller share to keep the icon in the top part
const ICON_MATRIX_FILL_X = 0.63
const ICON_MATRIX_FILL_Y = 0.455
// Switching icons: the old icon's dots turn off and the new one's turn on,
// each dot on its own in a random order, like an LED panel redrawing
const PIXEL_OUT_SPREAD_MS = 280
const PIXEL_IN_DELAY_MS = 120
const PIXEL_IN_SPREAD_MS = 420
const PIXEL_STEP_MS = 70
const SWITCH_MS = PIXEL_IN_DELAY_MS + PIXEL_IN_SPREAD_MS + PIXEL_STEP_MS
// First icon: a ripple leaves the corner logo's blue dot (after it flickers on
// during the initial boot, or right away on revisit) and grows each icon dot in
const REVEAL_DELAY_MS = 80
const REVEAL_GROW_MS = 420
// HDR displays: the lit icon dots are also drawn as an HDR image masked to the
// dots, so HDR screens show them glowing. The image is the brand gradient at
// ~4x SDR white (public/hdr-glow-icon.avif), running bottom-left to top-right
// like the canvas icon and reaching HDR_GLOW_ICON_PAD of the icon past each edge
// (clamped), so edge dots stay inside it.
// During an icon switch the mask is rebuilt each frame from the canvas's dot
// levels, so the glow does the same pixel switch; this is only its fade in
const HDR_GLOW_FADE_MS = SWITCH_MS
const HDR_GLOW_ICON_PAD = 0.25
// Ripples get the same HDR glow, as a CSS-masked ring over the grid dots:
// a thin, dim band for the reveal (more read as too glowy), and the front
// plus its lit trail for taps, at their own strength (`hdr`)
const RIPPLE_HDR_ALPHA = 0.45
// Only the newest taps glow: every glowing ring is a masked HDR layer
// repainted each step, and rapid taps stacked enough of them to bog down
// a big HDR screen. Older ones fade their glow out over GLOW_DROP_MS and
// carry on as plain rings. Each ring's layer box grows in GLOW_BOX_STEP
// chunks so CoreAnimation isn't reallocating an HDR surface every step
const MAX_GLOWING_TAPS = 2
const GLOW_DROP_MS = 120
const GLOW_BOX_STEP = 64
// During the 610ms icon switch the full dotsMask runs on a sibling live layer
// at ~22Hz with 4 brightness steps (skipping dim dots < 0.2 that sit under SDR
// white anyway) while the 120fps canvas underneath moves every frame; taps use
// a small differential mask against the settled PNG at full rate
const GLOW_SWITCH_INTERVAL_MS = 45
const GLOW_LEVEL_STEPS = 4

// Desktop only: dots behind text are dimmed where the icon overlaps the copy
const TEXT_DIM = 0.6
const TEXT_PAD = 4
const TEXT_SOFTNESS = 11
const DIM_EASE_MS = 250

const SPOT_RADIUS = 115
const RIPPLE_WIDTH = 22
// A tap is the intro's ring on the LED panel: a front that jumps out a
// whole dot at a time at a steady speed, a lit wake of dots trailing
// behind it (like the reveal's) that steps down through a few hard
// brightness levels, the whole thing stepping down as it fades. Lit icon dots react as it passes, like an icon
// switch: each in its own random window, from somewhere in the first span
// behind the front (in dots) to somewhere in the next. This doesn't fade
// with the ring: once a ring reaches the icon while still visible, the
// whole icon reacts (half an icon looked broken).
// A normal tap switches icon dots off for their window. Tapping a lit icon
// dot is a surge instead: a faster, brighter ring in the icon's own
// colours at full strength, and icon dots that swell and go full brightness
const RIPPLE_LIFE_MS = 1500
// `trail`: how quickly the wake behind the front falls off, in dots
const TAP_SOFT = {
    speed: 0.38,
    trail: 2.2,
    ring: 0.7,
    grow: 0.65,
    blue: false,
    surge: false,
    hdr: 0.45,
    swell: 0,
}
const TAP_HARD = {
    speed: 0.62,
    trail: 3.2,
    ring: 1,
    grow: 0.95,
    blue: true,
    surge: true,
    hdr: 0.85,
    swell: 0.7,
}
const TAP_POP_FROM_CELLS = 2.5
const TAP_POP_SPAN_CELLS = 4

// The first icon's ring crosses the whole grid, like the profile picture's
// reveal: dots light up just behind it and fade as it moves on
const REVEAL_WAKE_PX = 140
const REVEAL_WAKE_ALPHA = 0.5
// Past this far behind the ring the wake is under 0.01, which draws nothing
const REVEAL_WAKE_CUTOFF = REVEAL_WAKE_PX * Math.log(100)
// Like the pfp's ring: the radius follows 1 - (1 - t)^4 over this time, out
// to 1.4x the farthest corner, so it crosses the grid quickly (~1.2s) and does
// most of its slowing down past the edge, off screen
const REVEAL_RING_MS = 4400
const REVEAL_EASE = 4
const REVEAL_OVERSHOOT = 1.4
// The ring also uncovers the grid itself, behind a soft edge this wide
const REVEAL_EDGE_PX = 48
const revealRadius = (age: number, reach: number) =>
    reach *
    (1 -
        Math.pow(
            1 - Math.min(1, Math.max(0, age / REVEAL_RING_MS)),
            REVEAL_EASE,
        ))
// When the eased ring reaches a point `distance` away
const revealArrival = (distance: number, reach: number) =>
    REVEAL_RING_MS *
    (1 - Math.pow(1 - Math.min(1, distance / reach), 1 / REVEAL_EASE))

// Most dots share a pre-built CanvasGradient (white, diagonal icon gradient,
// or horizontal wave gradient at one of GRAD_STEPS tint levels) and batch
// only by alpha, keeping a frame to a couple dozen ctx.fill() calls instead
// of hundreds of per-RGB Path2D fills. Only dots with both icon lit AND
// ripple/pointer tint fall back to the quantized RGB batcher below
const GRAD_STEPS = 8
const GRAD_ALPHA_STEPS = 32
const gradBatches = new Map<number, Path2D>()

// Fallback RGB batcher: 5 bits a channel, alpha to 1/ALPHA_STEPS
const COLOR_SHIFT = 3
const ALPHA_STEPS = 32
const batches = new Map<number, Path2D>()
// A batch key is its colour (key >> 8) plus its alpha step (key & 255).
// Cached: the same few dozen colours come up every frame
const batchColors = new Map<number, string>()
const batchColor = (color: number) => {
    let css = batchColors.get(color)
    if (css) return css
    const q = (shift: number) =>
        (((color >> shift) & 31) << COLOR_SHIFT) + (1 << (COLOR_SHIFT - 1))
    css = `rgb(${q(10)},${q(5)},${q(0)})`
    batchColors.set(color, css)
    return css
}
const addArc = (
    map: Map<number, Path2D>,
    key: number,
    x: number,
    y: number,
    radius: number,
) => {
    let path = map.get(key)
    if (!path) {
        path = new Path2D()
        map.set(key, path)
    }
    path.moveTo(x + radius, y)
    path.arc(x, y, radius, 0, Math.PI * 2)
}
// Fills each batch, sorted so batches sharing a colour run together: the
// colour is set once per run and the alpha goes through globalAlpha.
// Setting fillStyle parses the colour string every time, and with a few
// hundred rgba() strings a frame that parsing was a large part of a frame
let batchKeys = new Float64Array(256)
const fillBatches = (
    ctx: CanvasRenderingContext2D,
    paths: Map<number, Path2D>,
) => {
    if (paths.size === 0) return
    if (paths.size > batchKeys.length) {
        batchKeys = new Float64Array(paths.size * 2)
    }
    let n = 0
    for (const key of paths.keys()) batchKeys[n++] = key
    const keys = batchKeys.subarray(0, n).sort()
    let color = -1
    for (let i = 0; i < n; i++) {
        const key = keys[i]
        if (key >> 8 !== color) {
            color = key >> 8
            ctx.fillStyle = batchColor(color)
        }
        ctx.globalAlpha = (key & 255) / ALPHA_STEPS
        ctx.fill(paths.get(key)!)
    }
    ctx.globalAlpha = 1
}
const fillGradBatches = (
    ctx: CanvasRenderingContext2D,
    paths: Map<number, Path2D>,
    styles: (string | CanvasGradient)[],
) => {
    if (paths.size === 0) return
    if (paths.size > batchKeys.length) {
        batchKeys = new Float64Array(paths.size * 2)
    }
    let n = 0
    for (const key of paths.keys()) batchKeys[n++] = key
    const keys = batchKeys.subarray(0, n).sort()
    let styleId = -1
    for (let i = 0; i < n; i++) {
        const key = keys[i]
        const nextStyle = key >> 6
        if (nextStyle !== styleId) {
            styleId = nextStyle
            ctx.fillStyle = styles[styleId]
        }
        ctx.globalAlpha = (key & 63) / GRAD_ALPHA_STEPS
        ctx.fill(paths.get(key)!)
    }
    ctx.globalAlpha = 1
}

type TCellRect = { c0: number; r0: number; c1: number; r1: number }
// Merges any overlapping or touching cell rects so disjoint areas (e.g.
// pointer on the left, icon on the right) repaint separately instead of
// clearing and redrawing the entire matrix between them
const mergeCellRects = (rects: TCellRect[]) => {
    let merged = true
    while (merged) {
        merged = false
        for (let i = 0; i < rects.length; i++) {
            const a = rects[i]
            for (let j = i + 1; j < rects.length; j++) {
                const b = rects[j]
                if (
                    a.c0 <= b.c1 + 1 &&
                    a.c1 >= b.c0 - 1 &&
                    a.r0 <= b.r1 + 1 &&
                    a.r1 >= b.r0 - 1
                ) {
                    a.c0 = Math.min(a.c0, b.c0)
                    a.r0 = Math.min(a.r0, b.r0)
                    a.c1 = Math.max(a.c1, b.c1)
                    a.r1 = Math.max(a.r1, b.r1)
                    rects.splice(j, 1)
                    merged = true
                    break
                }
            }
            if (merged) break
        }
    }
    return rects
}
// Shrinks a hollow interior box so it stays strictly outside `avoid`,
// keeping whichever of the four axis-aligned trims leaves the largest area
const trimAway = (hole: TCellRect, avoid: TCellRect): TCellRect | null => {
    if (
        hole.c1 < avoid.c0 ||
        hole.c0 > avoid.c1 ||
        hole.r1 < avoid.r0 ||
        hole.r0 > avoid.r1
    ) {
        return hole
    }
    const candidates: TCellRect[] = [
        { c0: hole.c0, r0: hole.r0, c1: avoid.c0 - 1, r1: hole.r1 },
        { c0: avoid.c1 + 1, r0: hole.r0, c1: hole.c1, r1: hole.r1 },
        { c0: hole.c0, r0: hole.r0, c1: hole.c1, r1: avoid.r0 - 1 },
        { c0: hole.c0, r0: avoid.r1 + 1, c1: hole.c1, r1: hole.r1 },
    ]
    let best: TCellRect | null = null
    let bestArea = 0
    for (const c of candidates) {
        if (c.c1 < c.c0 || c.r1 < c.r0) continue
        const area = (c.c1 - c.c0 + 1) * (c.r1 - c.r0 + 1)
        if (area > bestArea) {
            bestArea = area
            best = c
        }
    }
    return best
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

// How bright the grid is at the very top, behind the navbar
const TOP_DIM = 0.35

// Same falloff as the old CSS mask:
// linear-gradient(to bottom, transparent, 15%, white, 80%, transparent)
const fadeMask = (progress: number) =>
    progress <= 0.5
        ? Math.pow(progress / 0.5, Math.log(0.5) / Math.log(0.3))
        : 1 - Math.pow((progress - 0.5) / 0.5, Math.log(0.5) / Math.log(0.6))

declare global {
    interface Window {
        // Set once the first icon's reveal ring has left the grid
        __matrixRevealed?: boolean
    }
}

// Tells anything holding off until the reveal is over (PostHog's loader in
// Posthog.astro) that it's done
const announceRevealed = () => {
    if (window.__matrixRevealed) return
    window.__matrixRevealed = true
    window.dispatchEvent(new Event("matrix:revealed"))
}

// Mounts the matrix inside `root` (see DotMatrix.astro), lighting one icon per
// role (SVG path data on a 24x24 grid) for $activeRole. Returns the teardown.
export const mountDotMatrix = (root: HTMLElement, icons: string[][]) => {
    const canvas = root.querySelector<HTMLCanvasElement>("canvas")
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return () => {}
    // Surge dots (its ring and popped icon dots) are drawn apart from the
    // batches, in the icon's own gradient: a charcoal disc hides the white
    // base dot under each, so a dim dot keeps its colour rather than
    // washing toward white
    const accentCovers = new Map<number, Path2D>()
    const COVER_STEPS = 8
    const accentBatches = new Map<number, Path2D>()

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    let reduceMotion = motionQuery.matches
    const finePointer = window.matchMedia(
        "(hover: hover) and (pointer: fine)",
    ).matches

    let box = canvas.getBoundingClientRect()
    let cols = 0
    let rows = 0
    let mask = new Float32Array(0)
    let lit = new Float32Array(0)
    let from = new Float32Array(0)
    // Per-dot random order for the pixel switch, rolled once per layout
    let outOrder = new Float32Array(0)
    let inOrder = new Float32Array(0)
    // First-icon reveal: t < 0 while the full stop is still flickering,
    // then the ring's start time and origin, until every icon dot is in
    // The grid itself, uncovered by the same ring; null once fully shown
    let unveil: {
        t: number
        x: number
        y: number
        reach: number
        clear: number
    } | null = null
    let reveal: {
        t: number
        x: number
        y: number
        reach: number
        end: number
    } | null = null
    let dim = new Float32Array(0)
    let dimTarget = new Float32Array(0)
    // Each icon dot's level as last drawn on the canvas, taps included (a
    // surge pop is above 1, a switched-off dot 0). The HDR glow's mask and
    // the tap's lit test both read it, so they always agree with the canvas
    let shown = new Float32Array(0)
    let shownChanged = false
    // Rasterised on first use: only the active icon is needed to start, the
    // rest are filled in when the page is idle (see layout)
    let iconSets: (Uint8Array | undefined)[] = []
    // Icon footprint on the grid; `fill` spans the whole matrix (mobile)
    let icon = { c0: 0, r0: 0, size: 0, fill: false }
    let dotRadius = DOT_RADIUS

    let active = $activeRole.get()
    let changedAt = performance.now()
    let frame = 0
    let lastFrame = 0
    const pointer = { x: -1e4, y: -1e4 }
    const ripples: {
        x: number
        y: number
        t: number
        life: number
        // The reveal ring eases out to this radius (0 for a plain tap
        // ripple), lighting the grid behind it as it goes
        reach: number
        wake: boolean
        // Dropped once its radius passes this (the reveal, past the grid)
        clear: number
        glow?: HTMLDivElement
        // Taps only: soft or hard (tapped a lit dot), whether this ring
        // pops the icon, and how long it's kept (past `life` while it
        // finishes crossing the icon)
        tap?: typeof TAP_SOFT
        pops?: boolean
        keep?: number
        // Last mask written to its HDR glow, to skip repeats
        glowMask?: string
        // Last box its HDR glow was sized to (see draw)
        glowBox?: string
        // Whether the icon hole layer / repeat-x strip was attached on the last mask write
        glowHasHole?: boolean
        glowUsesStrip?: boolean
        // When a newer tap took its glow (see onPointerDown)
        glowDrop?: number
        // Previous frame's ring inner/outer bounds for dirty-rect & hollow skipping
        prevNear: number
        lastReach: number
        ringCleared?: boolean
    }[] = []
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const later = (callback: () => void, ms: number) => {
        const id = setTimeout(() => {
            timers.delete(id)
            callback()
        }, ms)
        timers.add(id)
    }

    // Only the regions that changed are repainted each frame; expired or
    // evicted ripples drop their last box into `staleRegions` for one clear
    let fullRedraw = true
    const staleRegions: TRect[] = []
    const lastPointer = { x: -1e4, y: -1e4 }
    // True while icon dots are mid-sweep or their text dimming is easing
    let iconUnsettled = true
    // Pre-built CanvasGradients (index 0 = #fff, 1..GRAD_STEPS = diagonal icon
    // gradient mixed with white, GRAD_STEPS+1..2*GRAD_STEPS = horizontal wave
    // gradient mixed with white)
    let gradStyles: (string | CanvasGradient)[] = ["#fff"]
    let fullIconGradient: string | CanvasGradient = "#fff"
    // Static grid, drawn once per layout; frames only repaint changing dots
    const baseLayer = document.createElement("canvas")
    const baseCtx = baseLayer.getContext("2d")

    // Anchors the icon to the top-right of the slot, or of the grid area
    // below the navbar when there's no visible slot (mobile)
    const placeIcon = (gridTop: number) => {
        const slot = document
            .querySelector<HTMLElement>("[data-matrix-icon-slot]")
            ?.getBoundingClientRect()
        const fill = !slot || slot.width === 0 || slot.height === 0
        const area = fill
            ? {
                  left: 0,
                  top: gridTop,
                  width: box.width,
                  height: Math.max(0, box.height - gridTop),
              }
            : {
                  left: slot.left - box.left,
                  top: slot.top - box.top,
                  width: slot.width,
                  height: slot.height,
              }

        const size = Math.min(
            Math.floor(ICON_MAX_PX / PITCH),
            Math.floor(
                Math.min(
                    area.width * (fill ? ICON_MATRIX_FILL_X : ICON_SLOT_FILL_X),
                    area.height *
                        (fill ? ICON_MATRIX_FILL_Y : ICON_SLOT_FILL_Y),
                ) / PITCH,
            ),
        )
        const lastCol = Math.floor((area.left + area.width - OFFSET) / PITCH)
        const firstRow = Math.ceil((area.top - OFFSET) / PITCH)
        // Margin (in dots) keeping the icon in from the top-right corner
        const insetCols = fill ? 2 : 4
        // Low on desktop: the grid now runs behind the navbar, so the icon
        // can sit higher and read as centred with the text
        const insetRows = fill ? 2 : 1
        icon = {
            c0: Math.min(lastCol, cols - 1) - insetCols - size + 1,
            r0: Math.max(firstRow, 0) + insetRows,
            size,
            fill,
        }
    }

    // Draw the icon at the icon's footprint size and keep the grid dots it covers
    const rasterize = (paths: string[]) => {
        const set = new Uint8Array(cols * rows)
        if (icon.size <= 0) return set

        // Whole pixels: the pitch can be fractional (it follows the dot
        // size), and a canvas rounds its width down, so indexing pixels
        // with a fractional span would read the wrong ones
        const span = Math.ceil((icon.size + 2) * PITCH)
        const unit = (icon.size * PITCH) / 24
        // Not a <canvas>: the first CPU-backed one on a page stalls Chrome
        // ~45ms (~180ms on a slow phone), right as the logo boots
        const off = new OffscreenCanvas(span, span).getContext("2d", {
            willReadFrequently: true,
        })
        if (!off) return set

        off.translate(PITCH, PITCH)
        off.scale(unit, unit)
        off.lineWidth = icon.fill ? ICON_STROKE_MOBILE : ICON_STROKE
        off.lineCap = "round"
        off.lineJoin = "round"
        paths.forEach(path => off.stroke(new Path2D(path)))

        const pixels = off.getImageData(0, 0, span, span).data
        for (let r = 0; r < icon.size + 2; r++) {
            for (let c = 0; c < icon.size + 2; c++) {
                const sx = Math.round(c * PITCH + PITCH / 2)
                const sy = Math.round(r * PITCH + PITCH / 2)
                if (pixels[(sy * span + sx) * 4 + 3] <= 70) continue

                const col = icon.c0 + c - 1
                const row = icon.r0 + r - 1
                if (col >= 0 && col < cols && row >= 0 && row < rows) {
                    set[row * cols + col] = 1
                }
            }
        }
        return set
    }

    const iconSet = (index: number) => {
        if (!iconSets[index] && icons[index]) {
            iconSets[index] = rasterize(icons[index])
        }
        return iconSets[index]
    }
    let idleRaster = 0

    const measureText = (): boolean => {
        let changed = false
        const rMin = Math.max(0, icon.r0 - 1)
        const rMax = Math.min(rows - 1, icon.r0 + icon.size)
        const cMin = Math.max(0, icon.c0 - 1)
        const cMax = Math.min(cols - 1, icon.c0 + icon.size)
        // The full-matrix icon on mobile sits behind the copy undimmed
        if (icon.fill) {
            for (let r = rMin; r <= rMax; r++) {
                for (let c = cMin; c <= cMax; c++) {
                    const id = r * cols + c
                    if (Math.abs(dimTarget[id] - 1) > 0.004) {
                        dimTarget[id] = 1
                        changed = true
                    }
                }
            }
            return changed
        }
        const rects: DOMRect[] = []
        const range = document.createRange()

        document
            .querySelectorAll<HTMLElement>("[data-matrix-dim]")
            .forEach(el => {
                const clip = el
                    .closest("[data-matrix-dim-clip]")
                    ?.getBoundingClientRect()
                range.selectNodeContents(el)
                for (const rect of range.getClientRects()) {
                    const left = Math.max(rect.left, clip?.left ?? -1e4)
                    const right = Math.min(rect.right, clip?.right ?? 1e4)
                    const top = Math.max(rect.top, clip?.top ?? -1e4)
                    const bottom = Math.min(rect.bottom, clip?.bottom ?? 1e4)
                    if (right - left > 2 && bottom - top > 2) {
                        rects.push(
                            new DOMRect(
                                left - box.left,
                                top - box.top,
                                right - left,
                                bottom - top,
                            ),
                        )
                    }
                }
            })

        // Dimming only scales lit dots, so only the icon's footprint (and the
        // ring of dots around it that the switch can light) needs it
        const reach = TEXT_PAD + TEXT_SOFTNESS
        for (let r = rMin; r <= rMax; r++) {
            const y = OFFSET + r * PITCH
            const near = rects.filter(
                rect => y > rect.top - reach && y < rect.bottom + reach,
            )
            for (let c = cMin; c <= cMax; c++) {
                const id = r * cols + c
                let factor = 1
                if (near.length > 0) {
                    const x = OFFSET + c * PITCH
                    for (const rect of near) {
                        const dx = Math.max(
                            rect.left - TEXT_PAD - x,
                            0,
                            x - rect.right - TEXT_PAD,
                        )
                        const dy = Math.max(
                            rect.top - TEXT_PAD - y,
                            0,
                            y - rect.bottom - TEXT_PAD,
                        )
                        const distance = Math.hypot(dx, dy)
                        factor = Math.min(
                            factor,
                            TEXT_DIM +
                                (1 - TEXT_DIM) *
                                    clamp(distance / TEXT_SOFTNESS),
                        )
                    }
                }
                if (Math.abs(dimTarget[id] - factor) > 0.004) {
                    dimTarget[id] = factor
                    changed = true
                }
            }
        }
        return changed
    }

    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(draw)
    }

    const glowLayer = root.querySelector<HTMLDivElement>("[data-matrix-glow]")
    // Sibling layer shown only during icon switches (or reveals with a tap):
    // it draws the synchronous radial-gradient switch while `glowLayer` warms
    // the next icon's settled PNG mask underneath at 0.001 opacity, so the
    // handoff at switch end never drops a frame while Safari uploads the PNG
    let liveGlowLayer: HTMLDivElement | null = null
    if (glowLayer) {
        liveGlowLayer = document.createElement("div")
        liveGlowLayer.className = glowLayer.className
        Object.assign(liveGlowLayer.style, {
            display: "none",
            opacity: "1",
            transition: "none",
        })
        glowLayer.after(liveGlowLayer)
    }
    let liveGlowShown = false
    let lastLiveGlowMask = ""
    const setLiveGlowMask = (value: string) => {
        if (!liveGlowLayer || value === lastLiveGlowMask) return
        lastLiveGlowMask = value
        liveGlowLayer.style.setProperty(MASK_PROP, value)
    }
    const showLiveGlow = (maskValue: string) => {
        if (!liveGlowLayer) return
        setLiveGlowMask(maskValue)
        if (!liveGlowShown) {
            liveGlowShown = true
            liveGlowLayer.style.display = "block"
        }
    }
    const hideLiveGlow = () => {
        if (!liveGlowLayer || !liveGlowShown) return
        liveGlowShown = false
        liveGlowLayer.style.display = "none"
    }
    // Whether this layout gets the HDR icon glow at all
    let glowOn = false
    let glowLive = false
    // A tap is driving the glow's mask (see draw)
    // The glow's mask is following the canvas (a switch or a tap is moving
    // the icon); once neither is, it settles back on the clean icon
    let glowTracking = false
    let dimWasMoving = false
    // SDR screens would clip the glow to flat white, losing the icon's gradient
    const hdrQuery = window.matchMedia("(dynamic-range: high)")
    let hdrEnabled = true

    // Half the tile each glow dot's gradient gets, with room for a surge's
    // swollen dots
    const glowDotHalf = () => Math.ceil(ICON_RADIUS * (1 + TAP_HARD.swell)) + 1
    // Bounds of the glow layer, in canvas coordinates
    let glowBox = { x: 0, y: 0, width: 0, height: 0 }
    // Last timestamp a full dotsMask() ran during a switch/reveal
    let lastFullGlowAt = 0

    // Mask images are encoded with toBlob off the main thread, rather than
    // synchronous toDataURL. Each layout bumps `maskBuild` so stale encodes
    // finishing late are dropped
    let maskBuild = 0
    const objectUrls = new Set<string>()
    const encode = (source: HTMLCanvasElement, done: (url: string) => void) => {
        const build = maskBuild
        source.toBlob(blob => {
            source.width = 0
            source.height = 0
            if (!blob || build !== maskBuild) return
            const url = URL.createObjectURL(blob)
            objectUrls.add(url)
            done(url)
        })
    }
    const releaseMasks = () => {
        maskBuild++
        objectUrls.forEach(url => URL.revokeObjectURL(url))
        objectUrls.clear()
    }

    // One mask property each, whichever this browser takes
    const MASK_PROP = CSS.supports("mask", "none") ? "mask" : "-webkit-mask"
    const MASK_IMAGE = CSS.supports("mask-image", "none")
        ? "mask-image"
        : "-webkit-mask-image"
    const standardComposite = CSS.supports("mask-composite", "intersect")
    const MASK_COMPOSITE = standardComposite
        ? "mask-composite"
        : "-webkit-mask-composite"

    const buildGlowMasks = () => {
        glowOn = false
        if (icon.size <= 0 || !hdrQuery.matches) return
        if (!hdrEnabled) return
        glowOn = true

        // The layer covers just the icon (its raster reaches a dot past the
        // box each side, plus room for swollen surge dots), not the whole
        // hero: its mask is rebuilt and repainted while the icon moves, and
        // that cost scales with the layer's area
        const half = glowDotHalf()
        const x0 = Math.max(0, OFFSET + (icon.c0 - 1) * PITCH - half)
        const y0 = Math.max(0, OFFSET + (icon.r0 - 1) * PITCH - half)
        const x1 = Math.min(
            box.width,
            OFFSET + (icon.c0 + icon.size) * PITCH + half,
        )
        const y1 = Math.min(
            box.height,
            OFFSET + (icon.r0 + icon.size) * PITCH + half,
        )
        const width = Math.max(0, x1 - x0)
        const height = Math.max(0, y1 - y0)
        glowBox = { x: x0, y: y0, width, height }

        // Line the gradient image up with the canvas icon's gradient
        const iconSpan = icon.size * PITCH
        const imageSize = iconSpan * (1 + 2 * HDR_GLOW_ICON_PAD)
        const imageLeft =
            OFFSET + icon.c0 * PITCH - HDR_GLOW_ICON_PAD * iconSpan - x0
        const imageTop =
            OFFSET + icon.r0 * PITCH - HDR_GLOW_ICON_PAD * iconSpan - y0
        const glowStyle = {
            inset: "auto",
            left: `${x0}px`,
            top: `${y0}px`,
            width: `${width}px`,
            height: `${height}px`,
            backgroundPosition: `${imageLeft}px ${imageTop}px`,
            backgroundSize: `${imageSize}px ${imageSize}px`,
        }
        if (glowLayer) Object.assign(glowLayer.style, glowStyle)
        if (liveGlowLayer) Object.assign(liveGlowLayer.style, glowStyle)
    }

    // Pre-rendered settled icon glow masks keyed by `(iconIndex, dimSignature)`,
    // with each Image retained so WebKit's MemoryCache keeps the bitmap decoded.
    // Keying by dimSignature means cycling across the 3 roles encodes each role's
    // settled PNG once per layout instead of wiping and re-encoding every 4s
    type TSettledMask = {
        url: string
        img: HTMLImageElement
        w: number
        h: number
    }
    const settledMaskStr = (entry: TSettledMask) =>
        `url(${entry.url}) 0 0 / ${entry.w}px ${entry.h}px no-repeat`
    let settledMaskGen = 0
    const settledGlowMasks = new Map<string, TSettledMask>()
    const settledGlowPending = new Set<string>()
    const invalidateSettledGlow = () => {
        settledMaskGen++
        settledGlowMasks.clear()
        settledGlowPending.clear()
    }
    const dimSignature = (index: number) => {
        const settled = iconSet(index)
        if (!settled) return "0"
        let hash = 2166136261
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols) continue
                const id = r * cols + c
                if (!settled[id]) continue
                const q = Math.round((dimTarget[id] ?? 1) * 32)
                if (q === 32) continue
                hash = Math.imul(hash ^ ((id << 6) | q), 16777619)
            }
        }
        return (hash >>> 0).toString(36)
    }
    const settledKey = (index: number) => `${index}:${dimSignature(index)}`
    const getSettledGlow = (index: number) =>
        settledGlowMasks.get(settledKey(index))
    const ensureSettledGlow = (index: number) => {
        if (!glowOn || glowBox.width <= 0 || glowBox.height <= 0) return
        const key = settledKey(index)
        if (settledGlowMasks.has(key) || settledGlowPending.has(key)) return
        const settled = iconSet(index)
        if (!settled) return
        settledGlowPending.add(key)
        const gen = settledMaskGen
        const scale = Math.min(2, window.devicePixelRatio || 1)
        const maskCanvas = document.createElement("canvas")
        maskCanvas.width = Math.ceil(glowBox.width * scale)
        maskCanvas.height = Math.ceil(glowBox.height * scale)
        const w = maskCanvas.width / scale
        const h = maskCanvas.height / scale
        const maskCtx = maskCanvas.getContext("2d", {
            willReadFrequently: true,
        })
        if (!maskCtx) return
        maskCtx.setTransform(
            scale,
            0,
            0,
            scale,
            -glowBox.x * scale,
            -glowBox.y * scale,
        )
        const byAlpha = new Map<number, Path2D>()
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            const cy = OFFSET + r * PITCH
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols) continue
                const id = r * cols + c
                if (!settled[id]) continue
                const level = dimTarget[id] ?? 1
                if (level <= 0) continue
                // +0.3 matches dotsMask's radial-gradient 50%-alpha edge (radius .. radius + 0.6)
                const radius =
                    dotRadius + (ICON_RADIUS - dotRadius) * level + 0.3
                const alphaKey = Math.round(
                    Math.min(1, ICON_ALPHA * level) * 32,
                )
                if (alphaKey <= 0) continue
                addArc(byAlpha, alphaKey, OFFSET + c * PITCH, cy, radius)
            }
        }
        maskCtx.fillStyle = "#000"
        for (const [alphaKey, path] of byAlpha) {
            maskCtx.globalAlpha = alphaKey / 32
            maskCtx.fill(path)
        }
        encode(maskCanvas, url => {
            if (gen !== settledMaskGen) return
            const img = new Image()
            img.src = url
            img.decode()
                .catch(() => {})
                .then(() => {
                    if (gen !== settledMaskGen) return
                    const entry: TSettledMask = { url, img, w, h }
                    settledGlowMasks.set(key, entry)
                    settledGlowPending.delete(key)
                    if (
                        !glowOn ||
                        index !== active ||
                        key !== settledKey(active)
                    )
                        return
                    if (glowLive && liveGlowShown) {
                        // Pre-bind on glowLayer at 0.001 opacity behind liveGlowLayer
                        setGlowMask(settledMaskStr(entry))
                    } else if (!glowTracking && !reveal) {
                        setGlowMask(settledMaskStr(entry))
                    }
                })
        })
    }

    // Fallback/switch mask: one small radial gradient per lit dot. Gradients
    // draw synchronously, so swapping during an icon switch never flashes
    const dotsMask = (levelOf: (id: number) => number) => {
        const half = glowDotHalf()
        const tile = `${2 * half}px ${2 * half}px no-repeat`
        const layers: string[] = []
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            const y = (OFFSET + r * PITCH - half - glowBox.y).toFixed(1)
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols) continue
                const raw = levelOf(r * cols + c)
                // Dim mid-transition dots sit below SDR white; the 120fps
                // canvas dot carries them without adding hundreds of HDR layers
                if (raw < 0.2) continue
                const level =
                    Math.round(raw * GLOW_LEVEL_STEPS) / GLOW_LEVEL_STEPS
                if (level <= 0) continue
                const radius = dotRadius + (ICON_RADIUS - dotRadius) * level
                const alpha = Math.min(1, ICON_ALPHA * level).toFixed(2)
                // In the layer's own coordinates (see buildGlowMasks)
                const x = (OFFSET + c * PITCH - half - glowBox.x).toFixed(1)
                layers.push(
                    `radial-gradient(circle, rgb(0 0 0 / ${alpha}) ${radius.toFixed(1)}px, transparent ${(radius + 0.6).toFixed(1)}px) ${x}px ${y}px / ${tile}`,
                )
            }
        }
        // "none" would unmask the whole gradient, so an empty icon is a
        // mask that hides everything
        return layers.length > 0
            ? layers.join(",")
            : "linear-gradient(transparent, transparent)"
    }

    // Differential tap mask: composes the cached settled PNG with only the
    // ~20-60 dots currently switched off or swollen by a tap ring, instead of
    // re-parsing ~900 unchanged gradients every frame
    const diffDotsMask = (
        settledEntry: TSettledMask,
    ): [string, string] | null => {
        const settled = iconSet(active)
        if (!settled) return null
        const half = glowDotHalf()
        const tile = `${2 * half}px ${2 * half}px no-repeat`
        const offRadius = (ICON_RADIUS + 0.8).toFixed(1)
        const offFade = (ICON_RADIUS + 1.4).toFixed(1)
        const addLayers: string[] = []
        const offLayers: string[] = []
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            const y = (OFFSET + r * PITCH - half - glowBox.y).toFixed(1)
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols) continue
                const id = r * cols + c
                if (!settled[id]) continue
                const base = dimTarget[id] ?? 1
                const live = shown[id]
                if (Math.abs(live - base) < 0.02) continue
                const x = (OFFSET + c * PITCH - half - glowBox.x).toFixed(1)
                if (live <= 0.01) {
                    offLayers.push(
                        `radial-gradient(circle, #000 ${offRadius}px, transparent ${offFade}px) ${x}px ${y}px / ${tile}`,
                    )
                } else if (live > base + 0.02) {
                    const radius = dotRadius + (ICON_RADIUS - dotRadius) * live
                    const alpha = Math.min(1, ICON_ALPHA * live).toFixed(2)
                    addLayers.push(
                        `radial-gradient(circle, rgb(0 0 0 / ${alpha}) ${radius.toFixed(1)}px, transparent ${(radius + 0.6).toFixed(1)}px) ${x}px ${y}px / ${tile}`,
                    )
                } else {
                    return null
                }
            }
        }
        const baseLayerStr = settledMaskStr(settledEntry)
        if (addLayers.length === 0 && offLayers.length === 0) {
            return [baseLayerStr, ""]
        }
        if (offLayers.length === 0) {
            return [[...addLayers, baseLayerStr].join(","), ""]
        }
        const addOp = standardComposite ? "add" : "source-over"
        const subOp = standardComposite ? "subtract" : "source-out"
        const layers = [...addLayers, baseLayerStr, ...offLayers]
        const ops = [
            ...Array(addLayers.length).fill(addOp),
            subOp,
            ...Array(offLayers.length).fill(addOp),
        ]
        return [layers.join(","), ops.join(",")]
    }

    // Rewriting the mask restyles and repaints the layer, so skip repeats
    let lastGlowMask = ""
    let lastGlowComposite = ""
    const setGlowMask = (value: string, composite = "") => {
        if (!glowLayer) return
        if (value === lastGlowMask && composite === lastGlowComposite) return
        lastGlowMask = value
        lastGlowComposite = composite
        glowLayer.style.setProperty(MASK_PROP, value)
        if (composite) {
            glowLayer.style.setProperty(MASK_COMPOSITE, composite)
        } else {
            glowLayer.style.removeProperty(MASK_COMPOSITE)
        }
    }

    // The settled icon, at full size and the copy's dimming
    const showGlow = () => {
        const entry = getSettledGlow(active)
        if (entry) {
            setGlowMask(settledMaskStr(entry))
            return
        }
        ensureSettledGlow(active)
        setGlowMask(
            dotsMask(id => (iconSet(active)?.[id] ?? 0) * (dimTarget[id] ?? 1)),
        )
    }

    const glowTransition = () =>
        reduceMotion
            ? "none"
            : `opacity ${HDR_GLOW_FADE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)`

    // Sets a layer's opacity immediately with transition off (no forced reflow)
    const setOpacity = (layer: HTMLDivElement, opacity: string) => {
        if (layer.style.transition !== "none") layer.style.transition = "none"
        if (layer.style.opacity !== opacity) layer.style.opacity = opacity
    }

    // Snaps to a clean state: the layer shows the current icon
    const resetGlow = () => {
        if (!glowLayer) return
        glowLive = false
        glowTracking = false
        shownChanged = false
        hideLiveGlow()
        glowLayer.style.display = glowOn ? "block" : "none"
        if (glowOn) showGlow()
        setOpacity(glowLayer, glowOn ? "1" : "0")
    }

    const fadeInGlow = () => {
        if (!glowLayer || !glowOn) return
        hideLiveGlow()
        setOpacity(glowLayer, "0")
        // Flush opacity: 0 before enabling the fade-in transition
        void glowLayer.offsetWidth
        glowLayer.style.transition = glowTransition()
        glowLayer.style.opacity = "1"
    }

    // On an icon switch, defer building the live gradient mask until the first
    // draw frame where dots actually step (glowLayer is already showing the old
    // settled PNG at t = 0, so doing it here would waste a synchronous parse)
    const startLiveGlow = () => {
        if (!glowLayer || !glowOn) return
        if (reduceMotion) {
            hideLiveGlow()
            showGlow()
            return
        }
        lastFullGlowAt = 0
        ensureSettledGlow(active)
        glowLive = true
        // Even if no frame lands inside the switch, its end still settles
        // the mask on the new icon
        glowTracking = true
    }

    const glowAllowed = () => hdrEnabled && hdrQuery.matches && !reduceMotion
    // Large high-res viewports (4K/5K) cap at 1 active glowing tap (plus 1 fast
    // eviction fade) so rapid clicking never stacks multi-megapixel HDR layers
    const maxGlowingTaps = () =>
        box.width * box.height > 1_800_000 ? 1 : MAX_GLOWING_TAPS

    // Holds the ripple glows (each masked to its own ring, see draw). Hidden
    // whenever no glowing ripple is active so it costs no compositor layer
    const rippleHost = root.querySelector<HTMLDivElement>(
        "[data-matrix-ripples]",
    )
    let rippleHostShown = false
    const syncRippleHost = () => {
        if (!rippleHost) return
        const show = glowAllowed() && ripples.some(wave => wave.glow)
        if (show === rippleHostShown) return
        rippleHostShown = show
        rippleHost.style.display = show ? "block" : "none"
    }

    // Each ripple's glow is masked to a tiny 3-column-wide (`3 * PITCH` = exact
    // integer px) PNG strip of grid dots with each row's fade baked in, tiled
    // horizontally with `repeat-x`. That collapses the old repeating
    // radial-gradient + linear-gradient pair into 1 bitmap layer (1 fewer
    // offscreen mask-composite pass per ring) while matching every row's fade
    type TColumnStrip = {
        url: string
        img: HTMLImageElement
        w: number
        h: number
    }
    let columnDotsStrip: TColumnStrip | null = null
    let gridDotsMask = ""
    const buildRippleDotsMask = () => {
        columnDotsStrip = null
        syncRippleHost()
        if (!rippleHost || !glowAllowed()) return
        const radius = dotRadius * 1.3
        const mid = (PITCH / 2).toFixed(2)
        gridDotsMask = `radial-gradient(circle at ${mid}px ${mid}px, #000 ${radius.toFixed(2)}px, transparent ${(radius + 0.6).toFixed(2)}px)`
        if (rows <= 0 || box.height <= 0) return
        const build = maskBuild
        const scale = Math.min(2, window.devicePixelRatio || 1)
        // 3 * PITCH = 7 * dot (exact integer), avoiding fractional tile drift
        const tileCols = 3
        const tileW = tileCols * PITCH
        const stripCanvas = document.createElement("canvas")
        stripCanvas.width = Math.max(1, Math.round(tileW * scale))
        stripCanvas.height = Math.max(1, Math.ceil(box.height * scale))
        const stripCtx = stripCanvas.getContext("2d", {
            willReadFrequently: true,
        })
        if (!stripCtx) return
        stripCtx.setTransform(scale, 0, 0, scale, 0, 0)
        stripCtx.fillStyle = "#000"
        for (let r = 0; r < rows; r++) {
            if (mask[r] < 0.02) continue
            stripCtx.globalAlpha = mask[r]
            stripCtx.beginPath()
            const cy = OFFSET + r * PITCH
            for (let c = 0; c < tileCols; c++) {
                const cx = OFFSET + c * PITCH
                stripCtx.moveTo(cx + radius, cy)
                stripCtx.arc(cx, cy, radius, 0, Math.PI * 2)
            }
            stripCtx.fill()
        }
        const cssW = tileW
        const cssH = stripCanvas.height / scale
        encode(stripCanvas, url => {
            if (build !== maskBuild) return
            const img = new Image()
            img.src = url
            img.decode()
                .catch(() => {})
                .then(() => {
                    if (build !== maskBuild) return
                    columnDotsStrip = { url, img, w: cssW, h: cssH }
                })
        })
    }

    // The icon's lit dots as a small mask image, cut out of a normal tap's
    // glow (cutting its whole box left a hard square edge in the ring).
    // Encoded ahead for every icon once the page is idle (see layout); a
    // tap that beats that builds its icon's hole on the spot
    type THole = { url: string; x: number; y: number; size: number }
    let iconHoles = new Map<number, THole>()
    const drawIconHole = (index: number) => {
        const settled = iconSet(index)
        const x = OFFSET + (icon.c0 - 1.5) * PITCH
        const y = OFFSET + (icon.r0 - 1.5) * PITCH
        const size = (icon.size + 2) * PITCH
        const scale = 2
        const holeCanvas = document.createElement("canvas")
        holeCanvas.width = holeCanvas.height = Math.ceil(size * scale)
        // CPU-backed: encoding a GPU canvas reads its pixels back from the
        // GPU synchronously, a stall that toBlob alone doesn't avoid
        const holeCtx = holeCanvas.getContext("2d", {
            willReadFrequently: true,
        })
        if (!holeCtx || !settled) return null
        holeCtx.setTransform(scale, 0, 0, scale, -x * scale, -y * scale)
        holeCtx.beginPath()
        // A touch past a lit dot's radius, so no glow rims it
        const radius = ICON_RADIUS + 1
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols || !settled[r * cols + c]) continue
                const cx = OFFSET + c * PITCH
                const cy = OFFSET + r * PITCH
                holeCtx.moveTo(cx + radius, cy)
                holeCtx.arc(cx, cy, radius, 0, Math.PI * 2)
            }
        }
        holeCtx.fill()
        return { canvas: holeCanvas, x, y, size }
    }
    // One icon per idle callback, so no single one holds up a frame
    let idleHoles = 0
    const prepareIconAssets = (from = 0) => {
        if (!glowAllowed() || !("requestIdleCallback" in window)) return
        cancelIdleCallback(idleHoles)
        idleHoles = requestIdleCallback(() => {
            const index = icons.findIndex(
                (_, i) =>
                    i >= from && (!iconHoles.has(i) || !getSettledGlow(i)),
            )
            if (index < 0) return
            if (!iconHoles.has(index)) {
                const hole = drawIconHole(index)
                if (hole) {
                    encode(hole.canvas, url => {
                        if (iconHoles.has(index)) return
                        iconHoles.set(index, {
                            url,
                            x: hole.x,
                            y: hole.y,
                            size: hole.size,
                        })
                    })
                }
            }
            ensureSettledGlow(index)
            prepareIconAssets(index + 1)
        })
    }
    const getIconHole = () => {
        let hole = iconHoles.get(active)
        if (hole) return hole
        const drawn = drawIconHole(active)
        if (!drawn) return null
        const { x, y, size } = drawn
        const url = drawn.canvas.toDataURL()
        drawn.canvas.width = 0
        drawn.canvas.height = 0
        hole = { url, x, y, size }
        iconHoles.set(active, hole)
        return hole
    }
    // The glow over a ring: full at the front, falling off over its lit
    // trail (`trail` px, roughly the canvas's exponential wake), and a
    // short soft edge ahead of it
    const ringMask = (
        x: number,
        y: number,
        radius: number,
        trail: number,
        edge: number,
    ) => {
        const at = (px: number) => `${Math.max(0, px).toFixed(1)}px`
        return `radial-gradient(circle at ${x}px ${y}px, transparent ${at(radius - 3 * trail)}, rgb(0 0 0 / 0.14) ${at(radius - 2 * trail)}, rgb(0 0 0 / 0.37) ${at(radius - trail)}, #000 ${at(radius)}, transparent ${at(radius + edge)})`
    }

    // How strong a ring still is: taps fade quickly, the reveal holds on
    // until it has crossed the grid
    const waveFade = (wave: (typeof ripples)[number], age: number) =>
        Math.pow(Math.max(0, 1 - age / wave.life), 1.5)
    const waveRadius = (wave: (typeof ripples)[number], age: number) =>
        wave.wake
            ? revealRadius(age, wave.reach)
            : age * (wave.tap ?? TAP_SOFT).speed

    const addRippleGlow = (wave: (typeof ripples)[number]) => {
        if (!glowAllowed() || !rippleHost) return
        const glow = document.createElement("div")
        Object.assign(glow.style, {
            position: "absolute",
            // Sized to its ring in coarse chunks (see draw)
            left: "0",
            top: "0",
            width: "0",
            height: "0",
            // Rings are tinted with the gradient across the matrix
            backgroundImage: "url('/hdr-glow-ripple.avif')",
            opacity: "0",
        })
        rippleHost.append(glow)
        wave.glow = glow
        wave.glowMask = undefined
        wave.glowBox = undefined
        wave.glowHasHole = undefined
        syncRippleHost()
    }

    const retireRippleRegion = (wave: (typeof ripples)[number]) => {
        if (!wave.ringCleared && wave.lastReach > 0) {
            staleRegions.push({
                x0: wave.x - wave.lastReach,
                y0: wave.y - wave.lastReach,
                x1: wave.x + wave.lastReach,
                y1: wave.y + wave.lastReach,
            })
        } else if (wave.pops) {
            staleRegions.push(iconRegion())
        }
    }

    const addRipple = (
        x: number,
        y: number,
        life = RIPPLE_LIFE_MS,
        reach = 0,
        clear = Infinity,
        tap?: typeof TAP_SOFT,
    ) => {
        const wake = reach > 0
        const wave: (typeof ripples)[number] = {
            x,
            y,
            t: performance.now(),
            life,
            reach,
            wake,
            clear,
            tap,
            prevNear: 0,
            lastReach: 0,
        }
        ripples.push(wave)
        addRippleGlow(wave)
        schedule()
        return wave
    }

    const clearRipples = () => {
        if (ripples.some(wave => wave.wake)) announceRevealed()
        ripples.forEach(wave => {
            retireRippleRegion(wave)
            wave.glow?.remove()
        })
        ripples.length = 0
        syncRippleHost()
    }

    const layout = () => {
        readGrid()
        box = canvas.getBoundingClientRect()
        // Capped like the ripple mask: past 2x a 4px dot looks no different,
        // and every frame's clear, copy and fills cost per pixel
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        canvas.width = Math.round(box.width * dpr)
        canvas.height = Math.round(box.height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

        cols = Math.max(0, Math.floor((box.width - OFFSET) / PITCH) + 1)
        rows = Math.max(0, Math.floor((box.height - OFFSET) / PITCH) + 1)
        // The grid runs from the top of the screen, behind the navbar: dim
        // there (the site's 35%), easing up to full by the middle and fading
        // out lower down, like every page's dotted header. The icon still
        // sits below the navbar.
        const navBottom =
            document.querySelector(".navbar")?.getBoundingClientRect().bottom ??
            0
        const gridTop = Math.max(0, navBottom - box.top)
        mask = new Float32Array(rows).map((_, r) => {
            const progress = clamp((OFFSET + r * PITCH) / box.height)
            return progress <= 0.5
                ? TOP_DIM + (1 - TOP_DIM) * fadeMask(progress)
                : fadeMask(progress)
        })

        placeIcon(gridTop)
        dotRadius = icon.fill ? DOT_RADIUS_MOBILE : DOT_RADIUS
        releaseMasks()
        invalidateSettledGlow()
        iconHoles = new Map()
        staleRegions.length = 0
        // Taps in flight were aimed at the old grid and icon; drop them
        for (let i = ripples.length - 1; i >= 0; i--) {
            if (!ripples[i].tap) continue
            ripples[i].glow?.remove()
            ripples.splice(i, 1)
        }
        syncRippleHost()

        // Pre-build diagonal (icon) and horizontal (wave/spotlight) CanvasGradients
        // mixed with white across GRAD_STEPS tint levels, so most dots batch by
        // alpha alone instead of hundreds of per-RGB Path2D fills
        const ix0 = OFFSET + icon.c0 * PITCH
        const iy0 = OFFSET + icon.r0 * PITCH
        const iconSpan = Math.max(1, icon.size) * PITCH
        const gridSpan = Math.max(1, cols) * PITCH
        const mixRgb = (target: [number, number, number], t: number) =>
            `rgb(${Math.round(255 + (target[0] - 255) * t)},${Math.round(255 + (target[1] - 255) * t)},${Math.round(255 + (target[2] - 255) * t)})`
        gradStyles = ["#fff"]
        for (let step = 1; step <= GRAD_STEPS; step++) {
            const t = step / GRAD_STEPS
            const g = ctx.createLinearGradient(
                ix0,
                iy0 + iconSpan,
                ix0 + iconSpan,
                iy0,
            )
            g.addColorStop(0, mixRgb(SKY, t))
            g.addColorStop(1, mixRgb(BLUE, t))
            gradStyles.push(g)
        }
        for (let step = 1; step <= GRAD_STEPS; step++) {
            const t = step / GRAD_STEPS
            const g = ctx.createLinearGradient(OFFSET, 0, OFFSET + gridSpan, 0)
            g.addColorStop(0, mixRgb(SKY, t))
            g.addColorStop(1, mixRgb(BLUE, t))
            gradStyles.push(g)
        }
        fullIconGradient = gradStyles[GRAD_STEPS]

        baseLayer.width = canvas.width
        baseLayer.height = canvas.height
        if (baseCtx) {
            baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
            baseCtx.fillStyle = "#fff"
            for (let r = 0; r < rows; r++) {
                if (mask[r] * BASE_ALPHA < 0.012) continue
                baseCtx.globalAlpha = mask[r] * BASE_ALPHA
                baseCtx.beginPath()
                for (let c = 0; c < cols; c++) {
                    const x = OFFSET + c * PITCH
                    const y = OFFSET + r * PITCH
                    baseCtx.moveTo(x + dotRadius, y)
                    baseCtx.arc(x, y, dotRadius, 0, Math.PI * 2)
                }
                baseCtx.fill()
            }
        }

        iconSets = []
        if ("requestIdleCallback" in window) {
            cancelIdleCallback(idleRaster)
            idleRaster = requestIdleCallback(() => {
                icons.forEach((_, index) => iconSet(index))
                prepareIconAssets()
            })
        }
        outOrder = Float32Array.from({ length: cols * rows }, Math.random)
        inOrder = Float32Array.from({ length: cols * rows }, Math.random)
        dimTarget = new Float32Array(cols * rows).fill(1)
        measureText()
        dim = Float32Array.from(dimTarget)
        shown = new Float32Array(cols * rows)
        buildGlowMasks()
        resetGlow()
        buildRippleDotsMask()
        // Snap straight to the current icon so resizing never replays the
        // switch; a resize mid-reveal just shows the icon
        lit = Float32Array.from(iconSet(active) ?? [])
        from = Float32Array.from(lit)
        reveal = null
        unveil = null
        fullRedraw = true
        iconUnsettled = true
        schedule()
    }

    const iconRegion = (): TRect => ({
        x0: OFFSET + (icon.c0 - 2) * PITCH,
        y0: OFFSET + (icon.r0 - 2) * PITCH,
        x1: OFFSET + (icon.c0 + icon.size + 2) * PITCH,
        y1: OFFSET + (icon.r0 + icon.size + 2) * PITCH,
    })

    const draw = (now: number) => {
        frame = 0
        const dt = lastFrame ? Math.min(48, now - lastFrame) : 16
        lastFrame = now

        for (let i = ripples.length - 1; i >= 0; i--) {
            const age = now - ripples[i].t
            if (
                age > (ripples[i].keep ?? ripples[i].life) ||
                waveRadius(ripples[i], age) > ripples[i].clear
            ) {
                retireRippleRegion(ripples[i])
                if (ripples[i].wake) announceRevealed()
                ripples[i].glow?.remove()
                ripples.splice(i, 1)
            }
        }

        // Clamp ripple glow boxes to the last actual grid dot so the repeating
        // dot tile never lights a phantom sliver past the canvas grid
        const maxRight = Math.min(
            box.width,
            OFFSET + Math.max(0, cols - 1) * PITCH + PITCH / 2,
        )
        const maxBottom = Math.min(
            box.height,
            OFFSET + Math.max(0, rows - 1) * PITCH + PITCH / 2,
        )
        const iconHoleX = OFFSET + (icon.c0 - 1.5) * PITCH
        const iconHoleY = OFFSET + (icon.r0 - 1.5) * PITCH
        const iconHoleSize = (icon.size + 2) * PITCH

        for (const wave of ripples) {
            if (!wave.glow) continue
            const age = Math.max(0, now - wave.t)
            // A tap's glow ends with its life (past it the tap is only
            // finishing the icon), or sooner once a newer tap evicts it (see
            // onPointerDown): a quick fade rather than a pop
            let dropFade = 1
            if (wave.tap) {
                if (wave.glowDrop !== undefined) {
                    dropFade = Math.min(
                        1,
                        1 - (now - wave.glowDrop) / GLOW_DROP_MS,
                    )
                }
                if (age > wave.life || dropFade <= 0) {
                    wave.glow.remove()
                    wave.glow = undefined
                    continue
                }
            }
            const radius = waveRadius(wave, age)
            // Follows the canvas's stepped front (the outer edge of the
            // front dot), not the smooth radius, so it never lights a dot
            // the canvas hasn't reached
            const front = (Math.floor(radius / PITCH) + 0.5) * PITCH
            // Quantise the layer box outward in GLOW_BOX_STEP chunks so
            // CoreAnimation only reallocates an HDR surface a few times over
            // the ripple's life instead of on every step
            const outer = (wave.tap ? front + 0.5 : radius + RIPPLE_WIDTH) + 1
            const left = Math.max(
                0,
                Math.floor((wave.x - outer) / GLOW_BOX_STEP) * GLOW_BOX_STEP,
            )
            const top = Math.max(
                0,
                Math.floor((wave.y - outer) / GLOW_BOX_STEP) * GLOW_BOX_STEP,
            )
            const right = Math.min(
                maxRight,
                Math.ceil((wave.x + outer) / GLOW_BOX_STEP) * GLOW_BOX_STEP,
            )
            const bottom = Math.min(
                maxBottom,
                Math.ceil((wave.y + outer) / GLOW_BOX_STEP) * GLOW_BOX_STEP,
            )
            const glowBoxKey = `${left},${top},${right},${bottom}`
            const boxMoved = glowBoxKey !== wave.glowBox
            if (boxMoved) {
                wave.glowBox = glowBoxKey
                Object.assign(wave.glow.style, {
                    left: `${left}px`,
                    top: `${top}px`,
                    width: `${Math.max(0, right - left)}px`,
                    height: `${Math.max(0, bottom - top)}px`,
                    backgroundSize: `${box.width}px ${box.height}px`,
                    backgroundPosition: `${-left}px ${-top}px`,
                })
            }
            // The ring's centre in the layer's own coordinates
            const cx = wave.x - left
            const cy = wave.y - top
            let ring: string
            let opacity: number
            let hole: THole | null = null
            if (wave.tap) {
                ring = ringMask(cx, cy, front, wave.tap.trail * PITCH, 0.5)
                // Only composite the icon hole mask when this ring's box
                // actually overlaps the icon (also avoids a sync toDataURL on
                // a tap nowhere near the icon)
                const overlapsIcon =
                    icon.size > 0 &&
                    right > iconHoleX &&
                    left < iconHoleX + iconHoleSize &&
                    bottom > iconHoleY &&
                    top < iconHoleY + iconHoleSize
                hole = wave.tap.surge || !overlapsIcon ? null : getIconHole()
                opacity =
                    wave.tap.hdr *
                    Math.sqrt(waveFade(wave, age)) *
                    tapTail(age, wave.life) *
                    dropFade
            } else {
                // Step reveal ring mask in 2px increments to avoid sub-pixel reparsing
                const rStep = Math.round(radius / 2) * 2
                const inner = Math.max(0, rStep - RIPPLE_WIDTH)
                ring = `radial-gradient(circle at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent ${inner}px, #000 ${rStep}px, transparent ${rStep + RIPPLE_WIDTH}px)`
                opacity = RIPPLE_HDR_ALPHA * waveFade(wave, age)
            }
            const strip = columnDotsStrip
            const usesStrip = strip !== null
            const hasHole = hole !== null
            const layoutChanged =
                boxMoved ||
                hasHole !== wave.glowHasHole ||
                usesStrip !== wave.glowUsesStrip ||
                wave.glowMask === undefined
            // The ring is intersected with the 3-column repeat-x dot+fade strip
            // (2 mask layers total, or 3 when overlapping the icon hole)
            if (layoutChanged) {
                wave.glowHasHole = hasHole
                wave.glowUsesStrip = usesStrip
                const prefix = MASK_IMAGE.startsWith("-webkit")
                    ? "-webkit-"
                    : ""
                const dotsAt = OFFSET - PITCH / 2
                const set = (prop: string, values: string[]) =>
                    wave.glow!.style.setProperty(
                        `${prefix}mask-${prop}`,
                        values.join(", "),
                    )
                if (strip) {
                    set("position", [
                        "0 0",
                        `${-left}px ${-top}px`,
                        ...(hole
                            ? [
                                  `${(hole.x - left).toFixed(2)}px ${(hole.y - top).toFixed(2)}px`,
                              ]
                            : []),
                    ])
                    set("size", [
                        "100% 100%",
                        `${strip.w}px ${strip.h}px`,
                        ...(hole ? [`${hole.size}px ${hole.size}px`] : []),
                    ])
                    set("repeat", [
                        "no-repeat",
                        "repeat-x",
                        ...(hole ? ["no-repeat"] : []),
                    ])
                } else {
                    set("position", [
                        "0 0",
                        `${(dotsAt - left).toFixed(2)}px ${(dotsAt - top).toFixed(2)}px`,
                        ...(hole
                            ? [
                                  `${(hole.x - left).toFixed(2)}px ${(hole.y - top).toFixed(2)}px`,
                              ]
                            : []),
                    ])
                    set("size", [
                        "100% 100%",
                        `${PITCH}px ${PITCH}px`,
                        ...(hole ? [`${hole.size}px ${hole.size}px`] : []),
                    ])
                    set("repeat", [
                        "no-repeat",
                        "repeat",
                        ...(hole ? ["no-repeat"] : []),
                    ])
                }
                wave.glow.style.setProperty(
                    MASK_COMPOSITE,
                    (standardComposite
                        ? ["intersect", hole ? "subtract" : "add", "add"]
                        : [
                              "source-in",
                              hole ? "source-out" : "source-over",
                              "source-over",
                          ]
                    )
                        .slice(0, hole ? 3 : 2)
                        .join(", "),
                )
            }
            const dotsLayer = strip ? `url(${strip.url})` : gridDotsMask
            const maskKey = `${ring}|${dotsLayer}|${hole?.url ?? ""}`
            if (maskKey !== wave.glowMask) {
                wave.glowMask = maskKey
                wave.glow.style.setProperty(
                    MASK_IMAGE,
                    [ring, dotsLayer]
                        .concat(hole ? [`url(${hole.url})`] : [])
                        .join(", "),
                )
            }
            const opStr = opacity.toFixed(3)
            if (wave.glow.style.opacity !== opStr)
                wave.glow.style.opacity = opStr
        }
        syncRippleHost()

        const since = now - changedAt
        if (reveal && reveal.t >= 0 && now > reveal.end) {
            from = Float32Array.from(iconSet(active) ?? [])
            lit = Float32Array.from(from)
            reveal = null
            changedAt = -Infinity
        }
        const iconSweeping =
            !reduceMotion &&
            (reveal !== null || unveil !== null || since < SWITCH_MS)
        // How much of the grid the reveal ring has uncovered so far
        let unveilRadius = !unveil
            ? Infinity
            : unveil.t < 0
              ? 0
              : revealRadius(now - unveil.t, unveil.reach)
        if (unveil && unveilRadius >= unveil.clear) {
            unveil = null
            unveilRadius = Infinity
            fullRedraw = true
        }

        // Per-wave values are the same for every dot, so work them out
        // once per frame before dirty-rect bounds and dot loops
        const waves = ripples.map(wave => {
            // rAF's timestamp can trail a tap's performance.now() by a few ms
            const age = Math.max(0, now - wave.t)
            const radius = waveRadius(wave, age)
            const fade = waveFade(wave, age)
            const tap = wave.tap ?? TAP_SOFT
            let near: number
            let far: number
            if (wave.wake) {
                near = radius - REVEAL_WAKE_CUTOFF - PITCH
                far = radius + RIPPLE_WIDTH + PITCH
            } else {
                const trail =
                    fade * 2 * TAP_LEVELS > 1
                        ? Math.ceil(tap.trail * Math.log(fade * 2 * TAP_LEVELS))
                        : 0
                const front = Math.floor(radius / PITCH)
                near = (front - trail - 1) * PITCH
                far = (front + 1) * PITCH
            }
            return {
                x: wave.x,
                y: wave.y,
                age,
                wake: wave.wake,
                radius,
                fade,
                tap,
                pops: wave.pops ?? false,
                tail: tapTail(age, wave.life),
                near,
                far,
                nearSq: near > 0 ? near * near : -1,
                farSq: far * far,
            }
        })

        // Everything that changes this frame, kept as disjoint cell rects
        const changed: TRect[] = []
        // A resting pointer's spotlight is already painted, so only a move counts
        const pointerMoved =
            pointer.x !== lastPointer.x || pointer.y !== lastPointer.y
        const pointerSpots: TRect[] = []
        for (const spot of pointerMoved ? [pointer, lastPointer] : []) {
            if (isNearGrid(spot.x, spot.y)) {
                const rect = {
                    x0: spot.x - SPOT_RADIUS,
                    y0: spot.y - SPOT_RADIUS,
                    x1: spot.x + SPOT_RADIUS,
                    y1: spot.y + SPOT_RADIUS,
                }
                changed.push(rect)
                pointerSpots.push(rect)
            }
        }
        for (let i = 0; i < ripples.length; i++) {
            const wave = ripples[i]
            const w = waves[i]
            // Past its life a tap ring is invisible and only finishing the
            // icon: clear its last ring box once, then only repaint the icon
            if (wave.tap && w.age > wave.life) {
                if (!wave.ringCleared) {
                    retireRippleRegion(wave)
                    wave.ringCleared = true
                }
                if (wave.pops) changed.push(iconRegion())
                continue
            }
            const reach = w.far + PITCH
            if (reach > wave.lastReach) wave.lastReach = reach
            changed.push({
                x0: wave.x - reach,
                y0: wave.y - reach,
                x1: wave.x + reach,
                y1: wave.y + reach,
            })
        }
        if (iconUnsettled || iconSweeping) changed.push(iconRegion())

        const snapRect = (rect: TRect): TCellRect | null => {
            const c0 = Math.max(0, Math.floor((rect.x0 - OFFSET) / PITCH))
            const c1 = Math.min(cols - 1, Math.ceil((rect.x1 - OFFSET) / PITCH))
            const r0 = Math.max(0, Math.floor((rect.y0 - OFFSET) / PITCH))
            const r1 = Math.min(rows - 1, Math.ceil((rect.y1 - OFFSET) / PITCH))
            return c0 <= c1 && r0 <= r1 ? { c0, r0, c1, r1 } : null
        }

        const hadStale = staleRegions.length > 0
        let paintRects: TCellRect[] = []
        if (fullRedraw) {
            if (cols > 0 && rows > 0) {
                paintRects.push({ c0: 0, r0: 0, c1: cols - 1, r1: rows - 1 })
            }
        } else {
            for (const rect of changed) {
                const snapped = snapRect(rect)
                if (snapped) paintRects.push(snapped)
            }
            for (const rect of staleRegions) {
                const snapped = snapRect(rect)
                if (snapped) paintRects.push(snapped)
            }
            mergeCellRects(paintRects)
        }
        staleRegions.length = 0

        if (paintRects.length === 0) {
            lastPointer.x = pointer.x
            lastPointer.y = pointer.y
            lastFrame = 0
            return
        }

        // Single expanding ring: skip clearing, blitting and scanning the
        // hollow interior square untouched on both the previous and current
        // frame (trimmed strictly away from active icon / moving pointer)
        if (
            !fullRedraw &&
            !unveil &&
            !hadStale &&
            waves.length === 1 &&
            !ripples[0].ringCleared
        ) {
            const w0 = waves[0]
            const minNear = Math.min(ripples[0].prevNear, w0.near) - 2 * PITCH
            if (minNear > 5 * PITCH) {
                const h = minNear * Math.SQRT1_2
                let hollow: TCellRect | null = {
                    c0: Math.ceil((w0.x - h - OFFSET) / PITCH),
                    r0: Math.ceil((w0.y - h - OFFSET) / PITCH),
                    c1: Math.floor((w0.x + h - OFFSET) / PITCH),
                    r1: Math.floor((w0.y + h - OFFSET) / PITCH),
                }
                if (iconUnsettled || iconSweeping || w0.pops) {
                    const iconCells = snapRect(iconRegion())
                    if (iconCells && hollow) {
                        hollow = trimAway(hollow, iconCells)
                    }
                }
                for (const spot of pointerSpots) {
                    if (!hollow) break
                    const spotCells = snapRect(spot)
                    if (spotCells) hollow = trimAway(hollow, spotCells)
                }
                if (
                    hollow &&
                    hollow.c1 - hollow.c0 >= 5 &&
                    hollow.r1 - hollow.r0 >= 5
                ) {
                    const split: TCellRect[] = []
                    for (const rect of paintRects) {
                        const ic0 = Math.max(rect.c0, hollow.c0)
                        const ir0 = Math.max(rect.r0, hollow.r0)
                        const ic1 = Math.min(rect.c1, hollow.c1)
                        const ir1 = Math.min(rect.r1, hollow.r1)
                        if (ic0 > ic1 || ir0 > ir1) {
                            split.push(rect)
                            continue
                        }
                        if (rect.r0 < ir0) {
                            split.push({
                                c0: rect.c0,
                                r0: rect.r0,
                                c1: rect.c1,
                                r1: ir0 - 1,
                            })
                        }
                        if (ir1 < rect.r1) {
                            split.push({
                                c0: rect.c0,
                                r0: ir1 + 1,
                                c1: rect.c1,
                                r1: rect.r1,
                            })
                        }
                        if (rect.c0 < ic0) {
                            split.push({
                                c0: rect.c0,
                                r0: ir0,
                                c1: ic0 - 1,
                                r1: ir1,
                            })
                        }
                        if (ic1 < rect.c1) {
                            split.push({
                                c0: ic1 + 1,
                                r0: ir0,
                                c1: rect.c1,
                                r1: ir1,
                            })
                        }
                    }
                    paintRects = split
                }
            }
        }
        for (let i = 0; i < ripples.length; i++) {
            ripples[i].prevNear = waves[i].near
        }

        const dpr = canvas.width / Math.max(1, box.width)
        const target = iconSet(active)
        const dimStep = 1 - Math.exp(-dt / DIM_EASE_MS)
        let dimMoving = false
        const unveilSq =
            unveilRadius === Infinity ? Infinity : unveilRadius ** 2
        const spotSq = SPOT_RADIUS ** 2
        const hasPointer = isNearGrid(pointer.x, pointer.y)

        // The icon's footprint (its raster reaches a dot past its box): the
        // only dots an icon can light, so the only ones that need the
        // switch and dimming worked out
        const iconC0 = icon.c0 - 1
        const iconC1 = icon.c0 + icon.size
        const iconR0 = icon.r0 - 1
        const iconR1 = icon.r0 + icon.size
        const halfHeight = box.height * 0.5
        const iconSpanInv = 1 / Math.max(1, icon.size)
        const rowWaves: { wave: (typeof waves)[number]; dySq: number }[] = []

        for (const rect of paintRects) {
            const { c0, r0, c1, r1 } = rect
            // At the grid's edges, out to the canvas's edge: a swollen dot on
            // the last row or column reaches past its half cell
            const left = c0 === 0 ? 0 : OFFSET + c0 * PITCH - PITCH / 2
            const top = r0 === 0 ? 0 : OFFSET + r0 * PITCH - PITCH / 2
            const right =
                fullRedraw || c1 === cols - 1
                    ? box.width
                    : Math.min(box.width, OFFSET + c1 * PITCH + PITCH / 2)
            const bottom =
                fullRedraw || r1 === rows - 1
                    ? box.height
                    : Math.min(box.height, OFFSET + r1 * PITCH + PITCH / 2)

            ctx.clearRect(left, top, right - left, bottom - top)
            if (right > left && bottom > top) {
                ctx.drawImage(
                    baseLayer,
                    left * dpr,
                    top * dpr,
                    (right - left) * dpr,
                    (bottom - top) * dpr,
                    left,
                    top,
                    right - left,
                    bottom - top,
                )
                // Hide the grid the reveal ring hasn't reached yet
                if (unveil) {
                    ctx.save()
                    ctx.beginPath()
                    ctx.rect(left, top, right - left, bottom - top)
                    ctx.clip()
                    if (unveilRadius > 0) {
                        const edge = ctx.createRadialGradient(
                            unveil.x,
                            unveil.y,
                            Math.max(0, unveilRadius - REVEAL_EDGE_PX),
                            unveil.x,
                            unveil.y,
                            unveilRadius,
                        )
                        edge.addColorStop(0, "#000")
                        edge.addColorStop(1, "rgba(0,0,0,0)")
                        ctx.globalCompositeOperation = "destination-in"
                        ctx.fillStyle = edge
                        ctx.fillRect(left, top, right - left, bottom - top)
                    } else {
                        ctx.clearRect(left, top, right - left, bottom - top)
                    }
                    ctx.restore()
                }
            }

            for (let r = r0; r <= r1; r++) {
                const m = mask[r]
                const y = OFFSET + r * PITCH
                const iconRow = !!target && r >= iconR0 && r <= iconR1
                const pySq = hasPointer ? (y - pointer.y) ** 2 : Infinity
                const pointerRow = pySq < spotSq

                rowWaves.length = 0
                for (let w = 0; w < waves.length; w++) {
                    const wave = waves[w]
                    const dy = y - wave.y
                    const dySq = dy * dy
                    if (
                        dySq <= wave.farSq ||
                        (iconRow && wave.pops && !wave.wake)
                    ) {
                        rowWaves.push({ wave, dySq })
                    }
                }

                // Skip rows with no active icon, pointer spotlight, or wave band
                if (!iconRow && !pointerRow && rowWaves.length === 0) continue

                let colStart = c0
                let colEnd = c1
                let skipStart = 1
                let skipEnd = 0
                // On non-icon, non-pointer rows, tighten columns to the waves' band
                // and jump straight across a single wave's hollow middle
                if (!iconRow && !pointerRow) {
                    let minX = Infinity
                    let maxX = -Infinity
                    for (let w = 0; w < rowWaves.length; w++) {
                        const { wave, dySq } = rowWaves[w]
                        const dxMax = Math.sqrt(Math.max(0, wave.farSq - dySq))
                        if (wave.x - dxMax < minX) minX = wave.x - dxMax
                        if (wave.x + dxMax > maxX) maxX = wave.x + dxMax
                    }
                    colStart = Math.max(c0, Math.floor((minX - OFFSET) / PITCH))
                    colEnd = Math.min(c1, Math.ceil((maxX - OFFSET) / PITCH))
                    if (colStart > colEnd) continue
                    if (rowWaves.length === 1) {
                        const { wave, dySq } = rowWaves[0]
                        if (wave.nearSq > 0 && dySq < wave.nearSq) {
                            const dxMin = Math.sqrt(wave.nearSq - dySq)
                            skipStart = Math.ceil(
                                (wave.x - dxMin - OFFSET) / PITCH,
                            )
                            skipEnd = Math.floor(
                                (wave.x + dxMin - OFFSET) / PITCH,
                            )
                        }
                    }
                }

                const waveMask = y < halfHeight ? 1 : m
                const base = m * BASE_ALPHA
                const rowOffset = r * cols
                const unveilDySq = unveil ? (y - unveil.y) ** 2 : 0

                for (let c = colStart; c <= colEnd; c++) {
                    if (c === skipStart && skipEnd >= skipStart) {
                        c = skipEnd
                        continue
                    }
                    const x = OFFSET + c * PITCH

                    // Nothing shows ahead of the reveal ring
                    if (unveil && (x - unveil.x) ** 2 + unveilDySq > unveilSq)
                        continue

                    const inIcon = iconRow && c >= iconC0 && c <= iconC1
                    const id = inIcon ? rowOffset + c : 0
                    let level = 0
                    let iconDot = false

                    if (inIcon) {
                        if (reveal) {
                            // First icon: grow in as the full stop's ring passes
                            const grow =
                                reveal.t < 0 || !target![id]
                                    ? 0
                                    : easeOut(
                                          clamp(
                                              (now -
                                                  reveal.t -
                                                  revealArrival(
                                                      Math.sqrt(
                                                          (x - reveal.x) ** 2 +
                                                              (y - reveal.y) **
                                                                  2,
                                                      ),
                                                      reveal.reach,
                                                  )) /
                                                  REVEAL_GROW_MS,
                                          ),
                                      )
                            lit[id] = target![id] * grow
                        } else if (reduceMotion) {
                            lit[id] = target![id]
                        } else if (target![id] && from[id] > 0.999) {
                            // Lit in both icons, so it just stays on
                            lit[id] = 1
                        } else {
                            const off = clamp(
                                (since - outOrder[id] * PIXEL_OUT_SPREAD_MS) /
                                    PIXEL_STEP_MS,
                            )
                            const on = clamp(
                                (since -
                                    PIXEL_IN_DELAY_MS -
                                    inOrder[id] * PIXEL_IN_SPREAD_MS) /
                                    PIXEL_STEP_MS,
                            )
                            lit[id] = Math.max(
                                from[id] * (1 - off),
                                target![id] * on,
                            )
                        }

                        // Only ease dimming on lit dots; unlit dots snap immediately
                        // so they never keep the 120fps loop spinning while idle
                        if (lit[id] > 0.001 || target![id] > 0) {
                            const delta = dimTarget[id] - dim[id]
                            if (Math.abs(delta) > 0.005) {
                                dim[id] += delta * dimStep
                                dimMoving = true
                            } else {
                                dim[id] = dimTarget[id]
                            }
                        } else {
                            dim[id] = dimTarget[id]
                        }

                        level = lit[id] * dim[id]
                        // Icon dots react to a tap; everything else takes the ring.
                        // Decided from the icons, not the live level, so a dot
                        // mid-switch doesn't flip between the two as it crosses a
                        // threshold (that blinked it twice)
                        iconDot =
                            (target![id] > 0.5 ||
                                (since < SWITCH_MS && from[id] > 0.5)) &&
                            level > 0.05
                    }

                    let spot = 0
                    if (pointerRow) {
                        const pointerSq = (x - pointer.x) ** 2 + pySq
                        if (pointerSq < spotSq) {
                            spot = Math.pow(
                                1 - Math.sqrt(pointerSq) / SPOT_RADIUS,
                                1.5,
                            )
                        }
                    }

                    let tapRipple = 0
                    let tapPop = 0
                    let tapEdge = false
                    let tail = 1
                    let tapOff = 0
                    // Strongest tap ring/pop on this dot
                    let tap = TAP_SOFT
                    let revealRipple = 0
                    let wake = 0
                    for (let w = 0; w < rowWaves.length; w++) {
                        const { wave, dySq } = rowWaves[w]
                        const dx = x - wave.x
                        const distanceSq = dx * dx + dySq
                        // Icon dots only react to rings that pop them; any
                        // other dot only to a ring whose band covers it
                        if (
                            iconDot && !wave.wake
                                ? !wave.pops
                                : distanceSq > wave.farSq ||
                                  distanceSq < wave.nearSq
                        )
                            continue
                        const distance = Math.sqrt(distanceSq)
                        if (!wave.wake) {
                            if (!iconDot) {
                                // Whole dots behind the front: the front dot is
                                // full, the wake behind it falls off
                                const behind =
                                    Math.floor(wave.radius / PITCH) -
                                    Math.round(distance / PITCH)
                                if (behind < 0) continue
                                // A surge's front edge stays fully lit until
                                // the ring is nearly gone
                                const raw =
                                    wave.tap.blue && behind === 0
                                        ? Math.sqrt(wave.fade)
                                        : Math.exp(-behind / wave.tap.trail) *
                                          wave.fade
                                const strength =
                                    Math.round(raw * TAP_LEVELS) / TAP_LEVELS
                                if (strength === 0) continue
                                if (
                                    strength > tapRipple ||
                                    (strength === tapRipple &&
                                        wave.tap === TAP_HARD)
                                ) {
                                    tapRipple = strength
                                    tap = wave.tap
                                    tapEdge = behind === 0
                                    tail = wave.tail
                                }
                            } else if (wave.pops) {
                                // Whole dots behind the front, and this dot's
                                // own random window in it
                                const behind =
                                    Math.round(wave.radius / PITCH) -
                                    Math.round(distance / PITCH)
                                if (
                                    behind >=
                                        outOrder[id] * TAP_POP_FROM_CELLS &&
                                    behind <
                                        TAP_POP_FROM_CELLS +
                                            inOrder[id] * TAP_POP_SPAN_CELLS &&
                                    (tapPop === 0 || wave.tap === TAP_HARD)
                                ) {
                                    if (wave.tap.surge) {
                                        tapPop = 1
                                        tap = wave.tap
                                    } else {
                                        tapOff = 1
                                    }
                                }
                            }
                            continue
                        }
                        const behind = wave.radius - distance
                        const offRing = Math.abs(behind)
                        if (offRing < RIPPLE_WIDTH) {
                            const strength =
                                (1 - offRing / RIPPLE_WIDTH) * wave.fade
                            revealRipple = Math.max(revealRipple, strength)
                        }
                        if (behind > 0 && behind < REVEAL_WAKE_CUTOFF) {
                            wake = Math.max(
                                wake,
                                Math.exp(-behind / REVEAL_WAKE_PX) * wave.fade,
                            )
                        }
                    }

                    // Only a surge pops a dot, and it wins over switching off
                    if (!tapPop) level *= 1 - tapOff
                    if (inIcon) {
                        const value = tapPop
                            ? (ICON_RADIUS * (1 + tap.swell) - dotRadius) /
                              (ICON_RADIUS - dotRadius)
                            : level
                        if (Math.abs(value - shown[id]) > 0.004) {
                            shown[id] = value
                            shownChanged = true
                        }
                    }

                    // Untouched dots are already on the base layer
                    if (
                        level < 0.001 &&
                        tapPop === 0 &&
                        spot === 0 &&
                        tapRipple < 0.005 &&
                        revealRipple === 0 &&
                        wake < 0.01
                    )
                        continue

                    // Surge dots: full-strength icon colour (the icon's diagonal
                    // sky-to-blue gradient, held at its end colours past the
                    // icon), sized as lit pixels at the edge
                    const surgeShows = Math.min(1, m * 3) * tail
                    if (
                        tapPop > 0 ||
                        (tap.blue && tapRipple > 0 && surgeShows > 0.005)
                    ) {
                        const a =
                            tapPop > 0
                                ? 1
                                : (tapEdge ? 1 : 0.55 + 0.45 * tapRipple) *
                                  surgeShows
                        const full =
                            tapPop > 0
                                ? ICON_RADIUS * (1 + tap.swell)
                                : tapEdge
                                  ? ICON_RADIUS
                                  : dotRadius * (1 + tap.grow * tapRipple)
                        // Shrinks back to a grid dot as it fades out
                        const radius =
                            tapPop > 0
                                ? full
                                : dotRadius + (full - dotRadius) * tail
                        // The cover fades with the ring's tail, so the base dot
                        // comes back gradually instead of in one step
                        const coverKey =
                            tapPop > 0
                                ? COVER_STEPS
                                : Math.round(
                                      Math.min(1, tail * 2, m * 3) *
                                          COVER_STEPS,
                                  )
                        if (coverKey > 0) {
                            addArc(
                                accentCovers,
                                coverKey,
                                x,
                                y,
                                dotRadius + 0.5,
                            )
                        }
                        const alphaKey = Math.round(a * GRAD_ALPHA_STEPS)
                        if (alphaKey > 0) {
                            addArc(accentBatches, alphaKey, x, y, radius)
                        }
                        continue
                    }

                    // Spotlight and tap ripples only brighten dots that exist;
                    // the logo reveal wave also lights dots through the top
                    // fade around the logo dot, while still fading at the bottom.
                    const alpha = Math.min(
                        1,
                        Math.max(base, level * ICON_ALPHA) +
                            spot * 0.3 * Math.max(m, level) +
                            tapRipple * tap.ring * m * tail +
                            (revealRipple * 0.6 + wake * REVEAL_WAKE_ALPHA) *
                                Math.max(waveMask, level),
                    )
                    // Painted over the base dot, so only add what's missing
                    const overlay = (alpha - base) / (1 - base)
                    if (overlay < 0.005) continue

                    const tint = Math.max(
                        Math.max(spot * 0.5, tap.blue ? 0 : tapRipple * 0.85) *
                            m,
                        Math.max(revealRipple * 0.85, wake * 0.85) * waveMask,
                    )
                    const radius =
                        dotRadius +
                        (ICON_RADIUS - dotRadius) * level +
                        dotRadius * tap.grow * tapRipple * m * tail +
                        dotRadius *
                            ((revealRipple * 0.55 + wake * 0.3) * waveMask)

                    const litLevel = inIcon ? lit[id] : 0
                    const litStep =
                        litLevel > 0 ? Math.round(litLevel * GRAD_STEPS) : 0
                    const tintStep =
                        tint > 0 ? Math.round(tint * GRAD_STEPS) : 0

                    if (litStep > 0 && tintStep > 0) {
                        // Rare dot with both icon lit AND spotlight/reveal tint
                        const along = clamp(
                            ((c - icon.c0) * iconSpanInv +
                                (1 - (r - icon.r0) * iconSpanInv)) *
                                0.5,
                        )
                        let red =
                            255 +
                            (SKY[0] + (BLUE[0] - SKY[0]) * along - 255) *
                                litLevel
                        let green =
                            255 +
                            (SKY[1] + (BLUE[1] - SKY[1]) * along - 255) *
                                litLevel
                        let blue =
                            255 +
                            (SKY[2] + (BLUE[2] - SKY[2]) * along - 255) *
                                litLevel
                        const across = c / cols
                        red +=
                            (SKY[0] + (BLUE[0] - SKY[0]) * across - red) * tint
                        green +=
                            (SKY[1] + (BLUE[1] - SKY[1]) * across - green) *
                            tint
                        blue +=
                            (SKY[2] + (BLUE[2] - SKY[2]) * across - blue) * tint
                        const key =
                            (((red >> COLOR_SHIFT) << 18) |
                                ((green >> COLOR_SHIFT) << 13) |
                                ((blue >> COLOR_SHIFT) << 8)) +
                            Math.round(overlay * ALPHA_STEPS)
                        addArc(batches, key, x, y, radius)
                    } else {
                        const alphaStep = Math.round(overlay * GRAD_ALPHA_STEPS)
                        if (alphaStep > 0) {
                            const styleId =
                                litStep > 0
                                    ? litStep
                                    : tintStep > 0
                                      ? GRAD_STEPS + tintStep
                                      : 0
                            addArc(
                                gradBatches,
                                (styleId << 6) | alphaStep,
                                x,
                                y,
                                radius,
                            )
                        }
                    }
                }
            }
        }

        fillGradBatches(ctx, gradBatches, gradStyles)
        gradBatches.clear()
        fillBatches(ctx, batches)
        batches.clear()
        if (accentBatches.size > 0) {
            ctx.fillStyle = "#121212"
            for (const [key, cover] of accentCovers) {
                ctx.globalAlpha = key / COVER_STEPS
                ctx.fill(cover)
            }
            ctx.fillStyle = fullIconGradient
            for (const [alphaKey, path] of accentBatches) {
                ctx.globalAlpha = alphaKey / GRAD_ALPHA_STEPS
                ctx.fill(path)
            }
            ctx.globalAlpha = 1
            accentBatches.clear()
            accentCovers.clear()
        }

        // HDR screens: settled icons use a single cached PNG on `glowLayer`;
        // taps crossing a settled icon composite only the ~20-60 changed dots
        // against that PNG; icon switches animate on `liveGlowLayer` while the
        // next icon's PNG warms underneath at 0.001 opacity so settling never flashes
        if (glowLive && (reveal || since >= SWITCH_MS)) glowLive = false
        // A tap during the reveal tracks too, and keeps tracking until the
        // reveal is done (the settled mask would show the whole icon early)
        if (glowLayer && glowOn) {
            const popping = ripples.some(wave => wave.pops)
            if (glowLive || popping || (reveal && glowTracking)) {
                const settledEntry =
                    popping && !glowLive && !reveal && !dimMoving
                        ? getSettledGlow(active)
                        : undefined
                if (settledEntry) {
                    if (shownChanged || !glowTracking || liveGlowShown) {
                        const diff = diffDotsMask(settledEntry)
                        if (diff) {
                            setGlowMask(diff[0], diff[1])
                            setOpacity(glowLayer, "1")
                            hideLiveGlow()
                        } else {
                            showLiveGlow(dotsMask(id => shown[id]))
                            setOpacity(glowLayer, "0.001")
                        }
                    }
                } else {
                    if (popping && !glowLive && !reveal && !dimMoving) {
                        ensureSettledGlow(active)
                    }
                    if (
                        (shownChanged || !glowTracking) &&
                        (!glowTracking ||
                            now - lastFullGlowAt >= GLOW_SWITCH_INTERVAL_MS)
                    ) {
                        const firstLiveFrame = !liveGlowShown
                        lastFullGlowAt = now
                        showLiveGlow(dotsMask(id => shown[id]))
                        if (firstLiveFrame && glowLive) {
                            const nextSettled = getSettledGlow(active)
                            if (nextSettled) {
                                setGlowMask(settledMaskStr(nextSettled))
                            } else {
                                ensureSettledGlow(active)
                            }
                        }
                        setOpacity(glowLayer, "0.001")
                    }
                }
                glowTracking = true
            } else if (glowTracking) {
                glowTracking = false
                showGlow()
                setOpacity(glowLayer, "1")
                hideLiveGlow()
            }
        }
        shownChanged = false
        // Text dimming eases after a switch has settled; reuse cached PNG
        // for this `(active, dimSignature)` or encode it once in the background
        if (dimWasMoving && !dimMoving && glowLayer && glowOn && !reveal) {
            const entry = getSettledGlow(active)
            if (entry && !glowTracking) setGlowMask(settledMaskStr(entry))
            else ensureSettledGlow(active)
        }
        dimWasMoving = dimMoving

        fullRedraw = false
        iconUnsettled = iconSweeping || dimMoving
        lastPointer.x = pointer.x
        lastPointer.y = pointer.y

        if (canvas.style.opacity !== "1") canvas.style.opacity = "1"
        if (ripples.length > 0 || iconUnsettled || staleRegions.length > 0) {
            schedule()
        } else {
            lastFrame = 0
        }
    }

    const toLocal = (event: PointerEvent) => ({
        x: event.clientX - box.left,
        y: event.clientY - box.top,
    })

    const isNearGrid = (x: number, y: number) =>
        x > -SPOT_RADIUS &&
        x < box.width + SPOT_RADIUS &&
        y > -SPOT_RADIUS &&
        y < box.height + SPOT_RADIUS

    const onPointerMove = (event: PointerEvent) => {
        if (!finePointer || event.pointerType !== "mouse") return
        const wasNear = isNearGrid(pointer.x, pointer.y)
        const { x, y } = toLocal(event)
        pointer.x = x
        pointer.y = y
        // Only redraw while the spotlight is (or just was) over the grid
        if (wasNear || isNearGrid(x, y)) schedule()
    }

    const onPointerLeave = () => {
        pointer.x = -1e4
        pointer.y = -1e4
        schedule()
    }

    // Rapid taps beyond this evict the oldest, to bound per-frame work
    const MAX_TAPS = 5
    const onPointerDown = (event: PointerEvent) => {
        // Nothing to ripple through until the reveal has uncovered the grid
        if (reduceMotion || unveil) return
        // Ignore clicks on navbar items and on overlays (the phone menu and
        // the logo's power menus cover the grid in a blurred backdrop, where a
        // ring can't be seen and forces the blur to redraw every frame), and
        // on anything marked data-matrix-no-tap (the hero's link buttons).
        if (
            (event.target as Element | null)?.closest?.(
                "#drawer, .power-sheet, .logo-menu, .navbar a, .navbar button, [data-matrix-no-tap]",
            )
        )
            return
        const { x, y } = toLocal(event)
        const row = Math.round((y - OFFSET) / PITCH)
        if (x < 0 || x > box.width || row < 0 || row >= rows) return
        if (mask[row] < 0.05) return

        const col = Math.round((x - OFFSET) / PITCH)
        const tappedLit =
            col >= 0 && col < cols && (shown[row * cols + col] ?? 0) > 0.5
        const taps = ripples.filter(wave => wave.tap)
        for (const old of taps.slice(
            0,
            Math.max(0, taps.length - MAX_TAPS + 1),
        )) {
            retireRippleRegion(old)
            old.glow?.remove()
            ripples.splice(ripples.indexOf(old), 1)
        }
        // At most one fading glow at a time: a burst of taps would
        // otherwise stack several, undoing the cap
        for (const old of ripples) {
            if (old.glowDrop === undefined || !old.glow) continue
            old.glow.remove()
            old.glow = undefined
        }
        const glowing = ripples.filter(
            wave => wave.tap && wave.glow && wave.glowDrop === undefined,
        )
        const dropAt = performance.now()
        const maxGlows = maxGlowingTaps()
        for (const old of glowing.slice(
            0,
            Math.max(0, glowing.length - maxGlows + 1),
        ))
            old.glowDrop = dropAt
        const tapConfig = tappedLit ? TAP_HARD : TAP_SOFT
        const wave = addRipple(x, y, RIPPLE_LIFE_MS, 0, Infinity, tapConfig)
        const speed = tapConfig.speed

        // React only if the ring reaches a lit icon dot while the canvas
        // still draws it (its front rounds away past ~70% of its life),
        // and keep the ring until it has crossed every lit dot
        const settled = iconSet(active)
        let nearest = Infinity
        let farthest = 0
        if (settled) {
            for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
                if (r < 0 || r >= rows) continue
                for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                    if (c < 0 || c >= cols || !settled[r * cols + c]) continue
                    const d = Math.hypot(
                        OFFSET + c * PITCH - x,
                        OFFSET + r * PITCH - y,
                    )
                    if (d < nearest) nearest = d
                    if (d > farthest) farthest = d
                }
            }
        }
        if (nearest / speed < wave.life * 0.7) {
            wave.pops = true
            wave.keep = Math.max(
                wave.life,
                (farthest +
                    (TAP_POP_FROM_CELLS + TAP_POP_SPAN_CELLS + 1) * PITCH) /
                    speed,
            )
        }
    }

    const unsubscribe = $activeRole.subscribe(index => {
        if (index === active) return
        from = Float32Array.from(lit)
        // Cancels a reveal still in flight, grid uncovering included, or
        // the grid would stay hidden behind an unveil that never starts
        if (reveal || unveil) fullRedraw = true
        reveal = null
        unveil = null
        active = index
        changedAt = performance.now()
        startLiveGlow()
        // Text widths change with the scroller, so re-measure once it settles
        iconUnsettled = true
        later(() => {
            if (!measureText()) return
            iconUnsettled = true
            schedule()
        }, 750)
        schedule()
    })

    let laidOutSize = ""
    const resizeObserver = new ResizeObserver(() => {
        const { width, height } = canvas.getBoundingClientRect()
        const size = `${width}x${height}`
        if (size === laidOutSize) return
        laidOutSize = size
        layout()
    })
    resizeObserver.observe(canvas)
    // Dev only: editing the --matrix-* values hot-swaps the CSS, so lay the
    // grid out again to pick them up without a reload
    const relayout = () => layout()
    import.meta.hot?.on("vite:afterUpdate", relayout)
    document.fonts?.ready.then(() => {
        if (!measureText()) return
        iconUnsettled = true
        schedule()
    })

    const onMotionChange = (event: MediaQueryListEvent) => {
        reduceMotion = event.matches
        if (reduceMotion) {
            clearRipples()
            // Skip any reveal in flight (or still waiting on the boot)
            // straight to the settled icon; nothing would finish it
            if (reveal || unveil) {
                reveal = null
                unveil = null
                lit = Float32Array.from(iconSet(active) ?? [])
                from = Float32Array.from(lit)
                changedAt = -Infinity
                fullRedraw = true
            }
        }
        resetGlow()
        buildRippleDotsMask()
        iconUnsettled = true
        schedule()
    }
    motionQuery.addEventListener("change", onMotionChange)

    // e.g. the window moves between an HDR and an SDR display
    const onHdrChange = () => {
        ripples.forEach(wave => {
            wave.glow?.remove()
            wave.glow = undefined
        })
        const wasLive = glowLive
        buildGlowMasks()
        resetGlow()
        buildRippleDotsMask()
        prepareIconAssets()
        // Mid-reveal the reveal fades the glow in itself, when it gets there
        if (reveal && glowLayer) setOpacity(glowLayer, "0")
        else fadeInGlow()
        // Waves still on screen get their glow back (taps only the newest
        // that could still glow, as in onPointerDown), and a switch or
        // reveal in flight keeps driving the icon mask
        const now = performance.now()
        const newestTaps = new Set(
            ripples
                .filter(wave => wave.tap && now - wave.t <= wave.life)
                .slice(-maxGlowingTaps()),
        )
        for (const wave of ripples) {
            if (wave.tap && !newestTaps.has(wave)) continue
            wave.glowDrop = undefined
            addRippleGlow(wave)
        }
        syncRippleHost()
        if (glowOn && wasLive) {
            startLiveGlow()
        } else if (glowOn && reveal) {
            glowTracking = true
            shownChanged = true
        }
        schedule()
    }
    hdrQuery.addEventListener("change", onHdrChange)

    // Testing aid: add ?hdr-debug to the URL for an on-screen HDR toggle.
    // Dev server only; production builds strip this block
    let debugToggle: HTMLButtonElement | null = null
    if (
        import.meta.env.DEV &&
        new URLSearchParams(window.location.search).has("hdr-debug")
    ) {
        debugToggle = document.createElement("button")
        const label = () => {
            debugToggle!.textContent = `HDR glow: ${hdrEnabled ? "on" : "off"} · screen: ${hdrQuery.matches ? "HDR" : "SDR"}`
        }
        Object.assign(debugToggle.style, {
            position: "fixed",
            right: "12px",
            bottom: "calc(env(safe-area-inset-bottom) + 12px)",
            zIndex: "60",
            padding: "8px 12px",
            borderRadius: "999px",
            border: "1px solid rgba(255,255,255,0.25)",
            background: "rgba(18,18,18,0.85)",
            color: "#fff",
            font: "12px system-ui, sans-serif",
        })
        debugToggle.addEventListener("click", () => {
            hdrEnabled = !hdrEnabled
            onHdrChange()
            label()
        })
        label()
        document.body.append(debugToggle)
    }

    layout()
    laidOutSize = `${box.width}x${box.height}`
    // First icon: radiate out from the corner logo's blue dot (right as it
    // locks on during the initial boot, or shortly after mount on revisit).
    // The navbar's logo: the phone menu holds a copy of it too, hidden on
    // desktop, where it would start the ring from the corner
    const origin = document.querySelector(".navbar [data-matrix-origin]")
    let unsubscribeBoot: (() => void) | undefined
    if (origin && !reduceMotion) {
        const pending = { t: -1, x: 0, y: 0, reach: 1, end: Infinity }
        reveal = pending
        unveil = { t: -1, x: 0, y: 0, reach: 1, clear: Infinity }
        // The ring is the fade in, so skip the canvas's own
        canvas.style.transition = "none"
        if (glowLayer) setOpacity(glowLayer, "0")
        lit = new Float32Array(cols * rows)
        from = new Float32Array(cols * rows)

        const triggerReveal = () => {
            if (reveal !== pending) return
            measureText()
            dim = Float32Array.from(dimTarget)
            const dot = origin.getBoundingClientRect()
            const x = dot.left + dot.width / 2 - box.left
            const y = dot.top + dot.height / 2 - box.top
            const corners = [
                [icon.c0 - 1, icon.r0 - 1],
                [icon.c0 + icon.size + 1, icon.r0 + icon.size + 1],
                [icon.c0 - 1, icon.r0 + icon.size + 1],
                [icon.c0 + icon.size + 1, icon.r0 - 1],
            ].map(([c, r]) =>
                Math.hypot(OFFSET + c * PITCH - x, OFFSET + r * PITCH - y),
            )
            const farthest = Math.max(
                ...[
                    [0, 0],
                    [box.width, 0],
                    [0, box.height],
                    [box.width, box.height],
                ].map(([cx, cy]) => Math.hypot(cx - x, cy - y)),
            )
            const reach = REVEAL_OVERSHOOT * farthest
            const t = performance.now()
            const activeReveal = {
                t,
                x,
                y,
                reach,
                end:
                    t +
                    revealArrival(Math.max(...corners), reach) +
                    REVEAL_GROW_MS,
            }
            reveal = activeReveal
            unveil = {
                t,
                x,
                y,
                reach,
                clear: farthest + REVEAL_EDGE_PX,
            }
            // Kept until its lit wake has left the grid too
            addRipple(
                x,
                y,
                REVEAL_RING_MS,
                reach,
                farthest + 4 * REVEAL_WAKE_PX,
            )
            later(
                () => {
                    if (reveal === activeReveal) fadeInGlow()
                },
                revealArrival(Math.min(...corners), reach),
            )
            // Re-measure once the staggered hero text finishes translating in
            later(() => {
                if (!measureText()) return
                iconUnsettled = true
                schedule()
            }, 1150)
        }

        if (document.documentElement.dataset.homeBoot === "true") {
            const scheduleFromBoot = (startedAt: number) => {
                const elapsed = performance.now() - startedAt
                later(triggerReveal, Math.max(0, HOME_BOOT_WAVE_MS - elapsed))
            }
            const startedAt = $homeBootStart.get()
            if (startedAt !== null) {
                scheduleFromBoot(startedAt)
            } else {
                unsubscribeBoot = $homeBootStart.subscribe(at => {
                    if (at === null) return
                    unsubscribeBoot?.()
                    unsubscribeBoot = undefined
                    scheduleFromBoot(at)
                })
            }
        } else {
            later(triggerReveal, REVEAL_DELAY_MS)
        }
    } else {
        from = new Float32Array(cols * rows)
        changedAt = performance.now()
        fadeInGlow()
        // No reveal to wait for
        announceRevealed()
    }

    const onVisibilityChange = () => {
        if (!document.hidden) return
        let dropped = false
        for (let i = ripples.length - 1; i >= 0; i--) {
            if (!ripples[i].tap) continue
            retireRippleRegion(ripples[i])
            ripples[i].glow?.remove()
            ripples.splice(i, 1)
            dropped = true
        }
        syncRippleHost()
        if (glowLive) {
            glowLive = false
            glowTracking = false
            hideLiveGlow()
            if (glowOn && glowLayer) {
                showGlow()
                setOpacity(glowLayer, "1")
            }
        }
        if (dropped) {
            iconUnsettled = true
            schedule()
        }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)

    window.addEventListener("pointermove", onPointerMove)
    document.documentElement.addEventListener("pointerleave", onPointerLeave)
    window.addEventListener("pointerdown", onPointerDown)

    return () => {
        cancelAnimationFrame(frame)
        if ("cancelIdleCallback" in window) cancelIdleCallback(idleRaster)
        clearRipples()
        releaseMasks()
        if ("cancelIdleCallback" in window) cancelIdleCallback(idleHoles)
        timers.forEach(clearTimeout)
        motionQuery.removeEventListener("change", onMotionChange)
        hdrQuery.removeEventListener("change", onHdrChange)
        document.removeEventListener("visibilitychange", onVisibilityChange)
        debugToggle?.remove()
        liveGlowLayer?.remove()
        unsubscribe()
        unsubscribeBoot?.()
        resizeObserver.disconnect()
        import.meta.hot?.off("vite:afterUpdate", relayout)
        window.removeEventListener("pointermove", onPointerMove)
        document.documentElement.removeEventListener(
            "pointerleave",
            onPointerLeave,
        )
        window.removeEventListener("pointerdown", onPointerDown)
    }
}
