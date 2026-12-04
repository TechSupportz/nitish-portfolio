export type TRgb = [number, number, number]

// Brand gradient for lit LEDs: sky-100 to blue-500 (--color-grad-from / --color-grad-to)
export const SKY: TRgb = [224, 242, 254]
export const BLUE: TRgb = [59, 130, 246]

// Discrete brightness levels so ripples read as LEDs switching on a panel,
// plus a smooth melt over the tail so they never blink out abruptly.
export const TAP_LEVELS = 4
export const TAP_TAIL_FROM = 0.55

export const clamp = (value: number) => Math.min(1, Math.max(0, value))

export const tapTail = (age: number, life: number) => {
    const t = clamp((age / life - TAP_TAIL_FROM) / (1 - TAP_TAIL_FROM))
    return 1 - t * t * (3 - 2 * t)
}

export type TMatrixGrid = {
    dot: number
    pitch: number
    offset: number
    dotRadius: number
    dotRadiusMobile: number
    baseAlpha: number
    iconRadius: number
}

// Reads the grid size from global.css (--matrix-*), shared across the home
// matrix, the mobile drawer, and every .dot-grid banner.
export const readMatrixGrid = (): TMatrixGrid => {
    const css = getComputedStyle(document.documentElement)
    const read = (name: string, fallback: number) => {
        const value = parseFloat(css.getPropertyValue(name))
        return Number.isFinite(value) && value > 0 ? value : fallback
    }
    // Same ratios as global.css: dot:gap 3:4, lit dots at 2/3 of the pitch
    const dot = read("--matrix-dot", 4)
    const pitch = (dot * 7) / 3
    const dotRadius = dot / 2
    return {
        dot,
        pitch,
        offset: pitch / 2,
        dotRadius,
        // Phone pixels are physically smaller, so dots get a touch bigger to read as bright
        dotRadiusMobile: dotRadius * 1.08,
        baseAlpha: read("--matrix-alpha", 0.2),
        iconRadius: pitch / 3,
    }
}
