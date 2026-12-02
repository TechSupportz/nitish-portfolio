import { $activeRole, $homeBootStart, HOME_BOOT_WAVE_MS } from "@store/uiStore"

type TRgb = [number, number, number]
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
    const css = getComputedStyle(document.documentElement)
    const read = (name: string, fallback: number) => {
        const value = parseFloat(css.getPropertyValue(name))
        return Number.isFinite(value) && value > 0 ? value : fallback
    }
    // Same ratios as global.css: dot:gap 3:4, lit dots at 2/3 of the pitch
    const dot = read("--matrix-dot", 5)
    PITCH = (dot * 7) / 3
    OFFSET = PITCH / 2
    DOT_RADIUS = dot / 2
    // Phone pixels are physically smaller, so dots get a touch bigger to read as bright
    DOT_RADIUS_MOBILE = DOT_RADIUS * 1.08
    BASE_ALPHA = read("--matrix-alpha", 0.3)
    ICON_RADIUS = PITCH / 3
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
// Over the last part of its life the ring also fades smoothly, on top of
// its stepped levels, so it melts away instead of blinking out
const TAP_TAIL_FROM = 0.55
const tapTail = (age: number, life: number) => {
    const t = clamp((age / life - TAP_TAIL_FROM) / (1 - TAP_TAIL_FROM))
    return 1 - t * t * (3 - 2 * t)
}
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
// Brightness levels the ring is drawn in, so it reads as pixels switching
// on the panel rather than a smooth glow
const TAP_LEVELS = 4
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

// The brand gradient, sky-100 to blue-500 (--color-grad-from / --color-grad-to)
const SKY: TRgb = [224, 242, 254]
const BLUE: TRgb = [59, 130, 246]

// Batched dot colours: RGB to 6 bits a channel, alpha to 1/ALPHA_STEPS
const COLOR_SHIFT = 2
const ALPHA_STEPS = 128
const batches = new Map<number, Path2D>()
// Cached: the same few hundred keys come up every frame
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

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

// Same falloff as the old CSS mask:
// linear-gradient(to bottom, transparent, 15%, white, 80%, transparent)
const fadeMask = (progress: number) =>
    progress <= 0.5
        ? Math.pow(progress / 0.5, Math.log(0.5) / Math.log(0.3))
        : 1 - Math.pow((progress - 0.5) / 0.5, Math.log(0.5) / Math.log(0.6))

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
    }[] = []
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const later = (callback: () => void, ms: number) => {
        const id = setTimeout(() => {
            timers.delete(id)
            callback()
        }, ms)
        timers.add(id)
    }

    // Only the region that changed is repainted each frame
    let fullRedraw = true
    let previousRegion: TRect | null = null
    const lastPointer = { x: -1e4, y: -1e4 }
    // True while icon dots are mid-sweep or their text dimming is easing
    let iconUnsettled = true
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
        const insetRows = fill ? 2 : 4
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
        const offscreen = document.createElement("canvas")
        offscreen.width = span
        offscreen.height = span
        const off = offscreen.getContext("2d", {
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

    const measureText = () => {
        dimTarget.fill(1)
        // The full-matrix icon on mobile sits behind the copy undimmed
        if (icon.fill) return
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
        for (
            let r = Math.max(0, icon.r0 - 1);
            r <= Math.min(rows - 1, icon.r0 + icon.size);
            r++
        ) {
            const y = OFFSET + r * PITCH
            const near = rects.filter(
                rect => y > rect.top - reach && y < rect.bottom + reach,
            )
            if (near.length === 0) continue
            for (
                let c = Math.max(0, icon.c0 - 1);
                c <= Math.min(cols - 1, icon.c0 + icon.size);
                c++
            ) {
                const x = OFFSET + c * PITCH
                let factor = 1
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
                            (1 - TEXT_DIM) * clamp(distance / TEXT_SOFTNESS),
                    )
                }
                dimTarget[r * cols + c] = factor
            }
        }
    }

    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(draw)
    }

    const glowLayer = root.querySelector<HTMLDivElement>("[data-matrix-glow]")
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
    // Top-left of the glow layer, in canvas coordinates
    let glowBox = { x: 0, y: 0 }

    const buildGlowMasks = () => {
        glowOn = false
        if (icon.size <= 0 || !hdrQuery.matches) return
        if (!hdrEnabled) return
        glowOn = true

        // The layer covers just the icon (its raster reaches a dot past the
        // box each side, plus room for swollen surge dots), not the whole
        // hero: its mask is rebuilt and repainted every frame while the
        // icon moves, and that cost scales with the layer's area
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
        glowBox = { x: x0, y: y0 }

        // Line the gradient image up with the canvas icon's gradient
        const iconSpan = icon.size * PITCH
        const imageSize = iconSpan * (1 + 2 * HDR_GLOW_ICON_PAD)
        const imageLeft =
            OFFSET + icon.c0 * PITCH - HDR_GLOW_ICON_PAD * iconSpan - x0
        const imageTop =
            OFFSET + icon.r0 * PITCH - HDR_GLOW_ICON_PAD * iconSpan - y0
        if (glowLayer) {
            Object.assign(glowLayer.style, {
                inset: "auto",
                left: `${x0}px`,
                top: `${y0}px`,
                width: `${Math.max(0, x1 - x0)}px`,
                height: `${Math.max(0, y1 - y0)}px`,
                backgroundPosition: `${imageLeft}px ${imageTop}px`,
                backgroundSize: `${imageSize}px ${imageSize}px`,
            })
        }
    }

    // The mask is one small radial gradient per lit dot. Gradients draw
    // straight away, unlike mask images, so swapping it every frame during
    // an icon switch never flashes the layer
    const dotsMask = (levelOf: (id: number) => number) => {
        const half = glowDotHalf()
        const layers: string[] = []
        for (let r = icon.r0 - 1; r <= icon.r0 + icon.size; r++) {
            if (r < 0 || r >= rows) continue
            for (let c = icon.c0 - 1; c <= icon.c0 + icon.size; c++) {
                if (c < 0 || c >= cols) continue
                // Quantised so frames whose dots barely moved produce the
                // same string, and setGlowMask can skip them
                const level = Math.round(levelOf(r * cols + c) * 32) / 32
                if (level <= 0) continue
                const radius = dotRadius + (ICON_RADIUS - dotRadius) * level
                const alpha = Math.min(1, ICON_ALPHA * level).toFixed(3)
                // In the layer's own coordinates (see buildGlowMasks)
                const x = OFFSET + c * PITCH - half - glowBox.x
                const y = OFFSET + r * PITCH - half - glowBox.y
                layers.push(
                    `radial-gradient(circle, rgb(0 0 0 / ${alpha}) ${radius.toFixed(2)}px, transparent ${(radius + 0.6).toFixed(2)}px) ${x}px ${y}px / ${2 * half}px ${2 * half}px no-repeat`,
                )
            }
        }
        // "none" would unmask the whole gradient, so an empty icon is a
        // mask that hides everything
        return layers.length > 0
            ? layers.join(",")
            : "linear-gradient(transparent, transparent)"
    }

    // The mask is a long string of gradients; rewriting it restyles and
    // repaints the layer, so skip frames where it hasn't changed (tap
    // windows move a whole dot at a time, so many frames repeat)
    let lastGlowMask = ""
    // One mask property, not both: each write re-parses the whole string
    const MASK_PROP = CSS.supports("mask", "none") ? "mask" : "-webkit-mask"
    const setGlowMask = (value: string) => {
        if (!glowLayer || value === lastGlowMask) return
        lastGlowMask = value
        glowLayer.style.setProperty(MASK_PROP, value)
    }

    // The settled icon, at full size and the copy's dimming
    const showGlow = () =>
        setGlowMask(
            dotsMask(id => (iconSet(active)?.[id] ?? 0) * (dimTarget[id] ?? 1)),
        )

    const glowTransition = () =>
        reduceMotion
            ? "none"
            : `opacity ${HDR_GLOW_FADE_MS}ms cubic-bezier(0.65, 0, 0.35, 1)`

    // Sets a layer's opacity instantly, skipping its transition
    const snapOpacity = (layer: HTMLDivElement, opacity: string) => {
        // Already there: skip the forced reflow below
        if (layer.style.opacity === opacity) return
        layer.style.transition = "none"
        layer.style.opacity = opacity
        void layer.offsetWidth
        layer.style.transition = glowTransition()
    }

    // Snaps to a clean state: the layer shows the current icon
    const resetGlow = () => {
        if (!glowLayer) return
        glowLive = false
        glowTracking = false
        shownChanged = false
        glowLayer.style.display = glowOn ? "block" : "none"
        if (glowOn) showGlow()
        snapOpacity(glowLayer, glowOn ? "1" : "0")
    }

    const fadeInGlow = () => {
        if (!glowLayer || !glowOn) return
        snapOpacity(glowLayer, "0")
        glowLayer.style.opacity = "1"
    }

    // On an icon switch the mask follows the canvas dot by dot (see draw)
    const startLiveGlow = () => {
        if (!glowLayer || !glowOn) return
        if (reduceMotion) {
            showGlow()
            return
        }
        // Dots already on show through `from`, so it can sit at full
        // opacity; mask to what the canvas shows first, so showing the layer
        // never flashes a stale mask
        setGlowMask(dotsMask(id => shown[id]))
        snapOpacity(glowLayer, "1")
        glowLive = true
        // Even if no frame lands inside the switch, its end still settles
        // the mask on the new icon
        glowTracking = true
    }

    const glowAllowed = () => hdrEnabled && hdrQuery.matches && !reduceMotion

    // Ripple glow is two nested masks, which multiply: the host is masked
    // once per layout to every grid dot (with the grid's fade), and each
    // ripple inside it is masked to its expanding ring
    const rippleHost = root.querySelector<HTMLDivElement>(
        "[data-matrix-ripples]",
    )
    const buildRippleDotsMask = () => {
        if (!rippleHost) return
        // Skip the full-matrix mask entirely when ripples can't glow
        if (!glowAllowed()) {
            rippleHost.style.display = "none"
            return
        }
        const scale = Math.min(2, window.devicePixelRatio || 1)
        const dotsCanvas = document.createElement("canvas")
        dotsCanvas.width = Math.ceil(box.width * scale)
        dotsCanvas.height = Math.ceil(box.height * scale)
        const dotsCtx = dotsCanvas.getContext("2d")
        if (!dotsCtx) return

        dotsCtx.setTransform(scale, 0, 0, scale, 0, 0)
        for (let r = 0; r < rows; r++) {
            if (mask[r] < 0.02) continue
            dotsCtx.globalAlpha = mask[r]
            dotsCtx.beginPath()
            for (let c = 0; c < cols; c++) {
                const x = OFFSET + c * PITCH
                const y = OFFSET + r * PITCH
                dotsCtx.moveTo(x + dotRadius * 1.3, y)
                dotsCtx.arc(x, y, dotRadius * 1.3, 0, Math.PI * 2)
            }
            dotsCtx.fill()
        }
        const value = `url(${dotsCanvas.toDataURL()}) 0 0 / 100% 100% no-repeat`
        rippleHost.style.setProperty("mask", value)
        rippleHost.style.setProperty("-webkit-mask", value)
        rippleHost.style.display = "block"
    }

    // The icon's box, cut out of a normal tap's glow
    // The icon's lit dots as a small mask image, cut out of a normal tap's
    // glow (cutting its whole box left a hard square edge in the ring).
    // Built on first use per icon and layout
    let iconHole: {
        url: string
        x: number
        y: number
        size: number
        for: number
    } | null = null
    const getIconHole = () => {
        if (iconHole?.for === active) return iconHole
        const settled = iconSet(active)
        const x = OFFSET + (icon.c0 - 1.5) * PITCH
        const y = OFFSET + (icon.r0 - 1.5) * PITCH
        const size = (icon.size + 2) * PITCH
        const scale = 2
        const holeCanvas = document.createElement("canvas")
        holeCanvas.width = holeCanvas.height = Math.ceil(size * scale)
        const holeCtx = holeCanvas.getContext("2d")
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
        iconHole = { url: holeCanvas.toDataURL(), x, y, size, for: active }
        return iconHole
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

    // Ripple masks: one property each, whichever this browser takes
    const MASK_IMAGE = CSS.supports("mask-image", "none")
        ? "mask-image"
        : "-webkit-mask-image"
    const standardComposite = CSS.supports("mask-composite", "intersect")
    const addRippleGlow = (wave: (typeof ripples)[number]) => {
        if (!glowAllowed() || !rippleHost) return
        const glow = document.createElement("div")
        Object.assign(glow.style, {
            position: "absolute",
            inset: "0",
            // Rings are tinted with the gradient across the matrix
            backgroundImage: "url('/hdr-glow-ripple.avif')",
            backgroundSize: "100% 100%",
            opacity: "0",
        })
        rippleHost.append(glow)
        wave.glow = glow
        wave.glowMask = undefined
    }

    const addRipple = (
        x: number,
        y: number,
        life = RIPPLE_LIFE_MS,
        reach = 0,
        clear = Infinity,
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
        }
        addRippleGlow(wave)
        ripples.push(wave)
        schedule()
        return wave
    }

    const clearRipples = () => {
        ripples.forEach(wave => wave.glow?.remove())
        ripples.length = 0
    }

    const layout = () => {
        readGrid()
        box = canvas.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        canvas.width = Math.round(box.width * dpr)
        canvas.height = Math.round(box.height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

        cols = Math.max(0, Math.floor((box.width - OFFSET) / PITCH) + 1)
        rows = Math.max(0, Math.floor((box.height - OFFSET) / PITCH) + 1)
        // Keep the resting grid faded below the navbar so the logo area
        // stays clean at rest, while still letting the reveal wave emerge
        // directly from the logo dot behind the transparent navbar.
        const navBottom =
            document.querySelector(".navbar")?.getBoundingClientRect().bottom ??
            0
        const gridTop = Math.max(0, navBottom - box.top)
        const gridHeight = Math.max(1, box.height - gridTop)
        mask = new Float32Array(rows).map((_, r) => {
            const y = OFFSET + r * PITCH
            if (y < gridTop) return 0
            return fadeMask(clamp((y - gridTop) / gridHeight))
        })

        placeIcon(gridTop)
        dotRadius = icon.fill ? DOT_RADIUS_MOBILE : DOT_RADIUS
        iconHole = null
        // Taps in flight were aimed at the old grid and icon; drop them
        for (let i = ripples.length - 1; i >= 0; i--) {
            if (!ripples[i].tap) continue
            ripples[i].glow?.remove()
            ripples.splice(i, 1)
        }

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
            idleRaster = requestIdleCallback(() =>
                icons.forEach((_, index) => iconSet(index)),
            )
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
                ripples[i].glow?.remove()
                ripples.splice(i, 1)
            }
        }
        for (const wave of ripples) {
            if (!wave.glow) continue
            const age = Math.max(0, now - wave.t)
            const radius = waveRadius(wave, age)
            let ring: string
            let opacity: number
            if (wave.tap) {
                // Past its life a tap is only finishing the icon: no glow
                if (age > wave.life) {
                    wave.glow.remove()
                    wave.glow = undefined
                    continue
                }
                // Follows the canvas's stepped front (the outer edge of the
                // front dot), not the smooth radius, so it never lights a
                // dot the canvas hasn't reached
                const front = (Math.floor(radius / PITCH) + 0.5) * PITCH
                // (The host's dot mask already fades it with the grid.) A
                // normal tap leaves the icon's box to the icon glow, whose
                // dots it switches off
                const layers = [
                    ringMask(
                        wave.x,
                        wave.y,
                        front,
                        wave.tap.trail * PITCH,
                        0.5,
                    ),
                ]
                const hole = wave.tap.surge ? null : getIconHole()
                if (hole) layers.push(`url(${hole.url})`)
                ring = layers.join(", ")
                if (wave.glowMask === undefined) {
                    // mask-image takes no position or size, so the hole's
                    // goes in the matching mask-position/size lists
                    const prefix = MASK_IMAGE.startsWith("-webkit")
                        ? "-webkit-"
                        : ""
                    wave.glow.style.setProperty(
                        `${prefix}mask-position`,
                        hole ? `0 0, ${hole.x}px ${hole.y}px` : "0 0",
                    )
                    wave.glow.style.setProperty(
                        `${prefix}mask-size`,
                        hole
                            ? `100% 100%, ${hole.size}px ${hole.size}px`
                            : "100% 100%",
                    )
                    wave.glow.style.setProperty(
                        `${prefix}mask-repeat`,
                        "no-repeat",
                    )
                    // Ring minus the hole
                    if (hole) {
                        wave.glow.style.setProperty(
                            standardComposite
                                ? "mask-composite"
                                : "-webkit-mask-composite",
                            standardComposite
                                ? "subtract, add"
                                : "source-out, source-over",
                        )
                    }
                }
                opacity =
                    wave.tap.hdr *
                    Math.sqrt(waveFade(wave, age)) *
                    tapTail(age, wave.life)
            } else {
                const inner = Math.max(0, radius - RIPPLE_WIDTH)
                ring = `radial-gradient(circle at ${wave.x}px ${wave.y}px, transparent ${inner}px, #000 ${radius}px, transparent ${radius + RIPPLE_WIDTH}px)`
                opacity = RIPPLE_HDR_ALPHA * waveFade(wave, age)
            }
            if (ring !== wave.glowMask) {
                wave.glowMask = ring
                wave.glow.style.setProperty(MASK_IMAGE, ring)
            }
            wave.glow.style.opacity = opacity.toFixed(3)
        }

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

        // Everything that changes this frame, plus what last frame drew
        const changed: TRect[] = []
        // A resting pointer's spotlight is already painted, so only a move counts
        const pointerMoved =
            pointer.x !== lastPointer.x || pointer.y !== lastPointer.y
        for (const spot of pointerMoved ? [pointer, lastPointer] : []) {
            if (isNearGrid(spot.x, spot.y)) {
                changed.push({
                    x0: spot.x - SPOT_RADIUS,
                    y0: spot.y - SPOT_RADIUS,
                    x1: spot.x + SPOT_RADIUS,
                    y1: spot.y + SPOT_RADIUS,
                })
            }
        }
        for (const wave of ripples) {
            // Past its life a tap ring is invisible and only finishing the
            // icon, so only the icon needs repainting (one frame late, so
            // the last visible ring is still cleared)
            if (wave.tap && now - wave.t > wave.life + 50) {
                changed.push(iconRegion())
                continue
            }
            const reach =
                waveRadius(wave, Math.max(0, now - wave.t)) +
                RIPPLE_WIDTH +
                PITCH
            changed.push({
                x0: wave.x - reach,
                y0: wave.y - reach,
                x1: wave.x + reach,
                y1: wave.y + reach,
            })
        }
        if (iconUnsettled || iconSweeping) changed.push(iconRegion())

        const regions = [...changed]
        if (previousRegion) regions.push(previousRegion)
        if (fullRedraw) {
            regions.push({ x0: 0, y0: 0, x1: box.width, y1: box.height })
        }
        if (regions.length === 0) {
            lastFrame = 0
            return
        }

        // Snap the union to whole grid cells so no dot is ever half cleared
        const c0 = Math.max(
            0,
            Math.floor((Math.min(...regions.map(r => r.x0)) - OFFSET) / PITCH),
        )
        const c1 = Math.min(
            cols - 1,
            Math.ceil((Math.max(...regions.map(r => r.x1)) - OFFSET) / PITCH),
        )
        const r0 = Math.max(
            0,
            Math.floor((Math.min(...regions.map(r => r.y0)) - OFFSET) / PITCH),
        )
        const r1 = Math.min(
            rows - 1,
            Math.ceil((Math.max(...regions.map(r => r.y1)) - OFFSET) / PITCH),
        )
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
        const dpr = canvas.width / Math.max(1, box.width)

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

        const target = iconSet(active)
        const dimStep = 1 - Math.exp(-dt / DIM_EASE_MS)
        let dimMoving = false

        // Per-wave values are the same for every dot, so work them out
        // once per frame rather than once per dot
        const waves = ripples.map(wave => {
            // rAF's timestamp can trail a tap's performance.now() by a few ms
            const age = Math.max(0, now - wave.t)
            return {
                x: wave.x,
                y: wave.y,
                wake: wave.wake,
                radius: waveRadius(wave, age),
                fade: waveFade(wave, age),
                tap: wave.tap ?? TAP_SOFT,
                pops: wave.pops ?? false,
                tail: tapTail(age, wave.life),
            }
        })
        const unveilSq =
            unveilRadius === Infinity ? Infinity : unveilRadius ** 2
        const spotSq = SPOT_RADIUS ** 2

        for (let r = r0; r <= r1; r++) {
            const m = mask[r]
            for (let c = c0; c <= c1; c++) {
                const id = r * cols + c
                const x = OFFSET + c * PITCH
                const y = OFFSET + r * PITCH

                // Nothing shows ahead of the reveal ring
                if (
                    unveil &&
                    (x - unveil.x) ** 2 + (y - unveil.y) ** 2 > unveilSq
                )
                    continue

                if (target) {
                    if (reveal) {
                        // First icon: grow in as the full stop's ring passes
                        const grow =
                            reveal.t < 0 || !target[id]
                                ? 0
                                : easeOut(
                                      clamp(
                                          (now -
                                              reveal.t -
                                              revealArrival(
                                                  Math.hypot(
                                                      x - reveal.x,
                                                      y - reveal.y,
                                                  ),
                                                  reveal.reach,
                                              )) /
                                              REVEAL_GROW_MS,
                                      ),
                                  )
                        lit[id] = target[id] * grow
                    } else if (reduceMotion) {
                        lit[id] = target[id]
                    } else if (target[id] && from[id] > 0.999) {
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
                            target[id] * on,
                        )
                    }

                    dim[id] += (dimTarget[id] - dim[id]) * dimStep
                    if (Math.abs(dimTarget[id] - dim[id]) > 0.005) {
                        dimMoving = true
                    }
                }

                let level = (lit[id] ?? 0) * (dim[id] ?? 1)

                let spot = 0
                const pointerSq = (x - pointer.x) ** 2 + (y - pointer.y) ** 2
                if (pointerSq < spotSq) {
                    spot = Math.pow(1 - Math.sqrt(pointerSq) / SPOT_RADIUS, 1.5)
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
                // Icon dots react to a tap; everything else takes the ring.
                // Decided from the icons, not the live level, so a dot
                // mid-switch doesn't flip between the two as it crosses a
                // threshold (that blinked it twice)
                const iconDot =
                    !!target &&
                    (target[id] > 0.5 ||
                        (since < SWITCH_MS && from[id] > 0.5)) &&
                    level > 0.05
                for (const wave of waves) {
                    const distance = Math.hypot(x - wave.x, y - wave.y)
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
                                behind >= outOrder[id] * TAP_POP_FROM_CELLS &&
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
                if (
                    c >= icon.c0 - 1 &&
                    c <= icon.c0 + icon.size &&
                    r >= icon.r0 - 1 &&
                    r <= icon.r0 + icon.size
                ) {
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
                // (Not where the grid itself is faded out, like under the
                // navbar: a cover disc there would paint charcoal over it)
                const surgeShows = Math.min(1, m * 3) * tail
                if (
                    tapPop > 0 ||
                    (tap.blue && tapRipple > 0 && surgeShows > 0.005)
                ) {
                    // Dim blue over charcoal goes a murky navy, so the
                    // trail keeps most of its strength and steps down in
                    // size instead; the grid's soft top fade barely
                    // touches it, so the edge stays fully lit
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
                                  Math.min(1, tail * 2, m * 3) * COVER_STEPS,
                              )
                    if (coverKey > 0) {
                        let cover = accentCovers.get(coverKey)
                        if (!cover) {
                            cover = new Path2D()
                            accentCovers.set(coverKey, cover)
                        }
                        cover.moveTo(x + dotRadius + 0.5, y)
                        cover.arc(x, y, dotRadius + 0.5, 0, Math.PI * 2)
                    }
                    const along = clamp(
                        ((c - icon.c0) / Math.max(1, icon.size) +
                            (1 - (r - icon.r0) / Math.max(1, icon.size))) /
                            2,
                    )
                    const key =
                        ((((SKY[0] + (BLUE[0] - SKY[0]) * along) >>
                            COLOR_SHIFT) <<
                            20) |
                            (((SKY[1] + (BLUE[1] - SKY[1]) * along) >>
                                COLOR_SHIFT) <<
                                14) |
                            (((SKY[2] + (BLUE[2] - SKY[2]) * along) >>
                                COLOR_SHIFT) <<
                                8)) +
                        Math.round(a * ALPHA_STEPS)
                    let path = accentBatches.get(key)
                    if (!path) {
                        path = new Path2D()
                        accentBatches.set(key, path)
                    }
                    path.moveTo(x + radius, y)
                    path.arc(x, y, radius, 0, Math.PI * 2)
                    continue
                }

                // Spotlight and tap ripples only brighten dots that exist;
                // the logo reveal wave also lights dots through the top
                // fade around the logo dot, while still fading at the bottom.
                const waveMask = y < box.height * 0.5 ? 1 : m
                const base = m * BASE_ALPHA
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

                // Scalar channels rather than mix(): this runs for thousands
                // of dots a frame, and a tuple each would feed the GC
                let red = 255
                let green = 255
                let blue = 255
                if (lit[id] > 0) {
                    const along = clamp(
                        ((c - icon.c0) / Math.max(1, icon.size) +
                            (1 - (r - icon.r0) / Math.max(1, icon.size))) /
                            2,
                    )
                    const t = lit[id]
                    red += (SKY[0] + (BLUE[0] - SKY[0]) * along - red) * t
                    green += (SKY[1] + (BLUE[1] - SKY[1]) * along - green) * t
                    blue += (SKY[2] + (BLUE[2] - SKY[2]) * along - blue) * t
                }
                const tint = Math.max(
                    Math.max(spot * 0.5, tap.blue ? 0 : tapRipple * 0.85) * m,
                    Math.max(revealRipple * 0.85, wake * 0.85) * waveMask,
                )
                if (tint > 0) {
                    const across = c / cols
                    red += (SKY[0] + (BLUE[0] - SKY[0]) * across - red) * tint
                    green +=
                        (SKY[1] + (BLUE[1] - SKY[1]) * across - green) * tint
                    blue += (SKY[2] + (BLUE[2] - SKY[2]) * across - blue) * tint
                }

                // Dots sharing a (quantised) colour go in one path, so a
                // frame is a few hundred fills instead of thousands
                const key =
                    (((red >> COLOR_SHIFT) << 20) |
                        ((green >> COLOR_SHIFT) << 14) |
                        ((blue >> COLOR_SHIFT) << 8)) +
                    Math.round(overlay * ALPHA_STEPS)
                let path = batches.get(key)
                if (!path) {
                    path = new Path2D()
                    batches.set(key, path)
                }
                const radius =
                    dotRadius +
                    (ICON_RADIUS - dotRadius) * level +
                    dotRadius * tap.grow * tapRipple * m * tail +
                    dotRadius * ((revealRipple * 0.55 + wake * 0.3) * waveMask)
                path.moveTo(x + radius, y)
                path.arc(x, y, radius, 0, Math.PI * 2)
            }
        }

        for (const [key, path] of batches) {
            ctx.fillStyle = batchColor(key)
            ctx.fill(path)
        }
        batches.clear()
        if (accentBatches.size > 0) {
            ctx.fillStyle = "#121212"
            for (const [key, cover] of accentCovers) {
                ctx.globalAlpha = key / COVER_STEPS
                ctx.fill(cover)
            }
            ctx.globalAlpha = 1
            for (const [key, path] of accentBatches) {
                ctx.fillStyle = batchColor(key)
                ctx.fill(path)
            }
            accentBatches.clear()
            accentCovers.clear()
        }

        // HDR screens: the icon glow is its own layer over the lit dots, so
        // while the icon is moving its mask follows the canvas frame by
        // frame, from the levels the canvas just drew. That's one mask for
        // both an icon switch and a tap crossing the icon, so the two can
        // overlap: dots a normal tap switches off drop out of the glow and
        // surge pops glow at their swollen size, on top of the switch
        if (glowLive && (reveal || since >= SWITCH_MS)) glowLive = false
        // A tap during the reveal tracks too, and keeps tracking until the
        // reveal is done (the settled mask would show the whole icon early)
        if (glowLayer && glowOn) {
            const popping = ripples.some(wave => wave.pops)
            if (glowLive || popping || (reveal && glowTracking)) {
                if (shownChanged || !glowTracking) {
                    setGlowMask(dotsMask(id => shown[id]))
                }
                glowTracking = true
            } else if (glowTracking) {
                glowTracking = false
                showGlow()
            }
        }
        shownChanged = false
        // Text dimming eases after a switch has settled; catch the glow up
        // once it stops, rather than leave it on the old dimming
        if (
            glowLayer &&
            glowOn &&
            !glowTracking &&
            !reveal &&
            dimWasMoving &&
            !dimMoving
        )
            showGlow()
        dimWasMoving = dimMoving

        fullRedraw = false
        iconUnsettled = iconSweeping || dimMoving
        // Remember the raw changed area (not the snapped one) so the region
        // doesn't creep outward by a cell every frame
        previousRegion =
            changed.length > 0
                ? {
                      x0: Math.min(...changed.map(r => r.x0)),
                      y0: Math.min(...changed.map(r => r.y0)),
                      x1: Math.max(...changed.map(r => r.x1)),
                      y1: Math.max(...changed.map(r => r.y1)),
                  }
                : null
        lastPointer.x = pointer.x
        lastPointer.y = pointer.y

        if (canvas.style.opacity !== "1") canvas.style.opacity = "1"
        if (ripples.length > 0 || iconUnsettled || previousRegion) {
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
            old.glow?.remove()
            ripples.splice(ripples.indexOf(old), 1)
        }
        const wave = addRipple(x, y)
        wave.tap = tappedLit ? TAP_HARD : TAP_SOFT
        const speed = wave.tap.speed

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
        later(measureText, 0)
        later(() => {
            measureText()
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
        measureText()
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
        // Mid-reveal the reveal fades the glow in itself, when it gets there
        if (reveal && glowLayer) snapOpacity(glowLayer, "0")
        else fadeInGlow()
        // Waves still on screen get their glow back, and a switch or
        // reveal in flight keeps driving the icon mask
        ripples.forEach(addRippleGlow)
        if (glowOn && (wasLive || reveal)) {
            glowLive = wasLive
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
    const origin = document.querySelector("[data-matrix-origin]")
    let unsubscribeBoot: (() => void) | undefined
    if (origin && !reduceMotion) {
        const pending = { t: -1, x: 0, y: 0, reach: 1, end: Infinity }
        reveal = pending
        unveil = { t: -1, x: 0, y: 0, reach: 1, clear: Infinity }
        // The ring is the fade in, so skip the canvas's own
        canvas.style.transition = "none"
        if (glowLayer) snapOpacity(glowLayer, "0")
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
                measureText()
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
    }

    window.addEventListener("pointermove", onPointerMove)
    document.documentElement.addEventListener("pointerleave", onPointerLeave)
    window.addEventListener("pointerdown", onPointerDown)

    return () => {
        cancelAnimationFrame(frame)
        if ("cancelIdleCallback" in window) cancelIdleCallback(idleRaster)
        clearRipples()
        timers.forEach(clearTimeout)
        motionQuery.removeEventListener("change", onMotionChange)
        hdrQuery.removeEventListener("change", onHdrChange)
        debugToggle?.remove()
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
