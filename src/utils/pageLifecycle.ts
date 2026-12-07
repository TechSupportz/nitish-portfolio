// Bundled Astro scripts run once; bind page behavior after each router swap
// and release observers, subscriptions and timers before its DOM is removed.
export function onPageLoad(
    setup: (signal: AbortSignal) => void | (() => void),
) {
    let cleanup: (() => void) | undefined

    const dispose = () => {
        cleanup?.()
        cleanup = undefined
    }

    document.addEventListener("astro:before-swap", dispose)
    document.addEventListener("astro:page-load", () => {
        dispose()
        const controller = new AbortController()
        let release: void | (() => void)
        // Set before setup runs: if setup throws partway, the listeners it
        // already bound still come off on the next page load or swap.
        cleanup = () => {
            controller.abort()
            release?.()
        }
        release = setup(controller.signal)
    })
}
