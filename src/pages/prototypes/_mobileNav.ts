// Delegated, so it works whichever variant the picker mounts and
// whether or not the first proto:mount beat this script.
const rootOf = (el: Element | null) =>
    el?.closest<HTMLElement>("[data-nav-root]") ?? null

const setOpen = (root: HTMLElement, open: boolean) => {
    if (open) {
        // Light the dots outward from the button's centre.
        const button = root.querySelector("[data-menu-toggle]")
        const rect = button?.getBoundingClientRect()
        if (rect) {
            root.style.setProperty("--ox", `${rect.x + rect.width / 2}px`)
            root.style.setProperty("--oy", `${rect.y + rect.height / 2}px`)
        }
    }
    root.toggleAttribute("data-open", open)
    root.querySelectorAll("[data-menu-toggle]").forEach(button =>
        button.setAttribute("aria-expanded", String(open)),
    )
}

document.addEventListener("click", event => {
    const target = event.target as Element

    const link = target.closest<HTMLElement>("[data-nav-link]")
    if (link) {
        event.preventDefault()
        const root = rootOf(link)
        if (!root) return
        const label = link.dataset.navLink!
        root.querySelectorAll<HTMLElement>("[data-nav-link]").forEach(a =>
            a.toggleAttribute("data-active", a.dataset.navLink === label),
        )
        root.querySelectorAll("[data-page-title], [data-crumb]").forEach(
            el => (el.textContent = label),
        )
        setOpen(root, false)
        scrollTo({ top: 0 })
        return
    }

    const toggle = target.closest("[data-menu-toggle]")
    if (toggle) {
        const root = rootOf(toggle)
        if (root) setOpen(root, !root.hasAttribute("data-open"))
        return
    }

    // Tapping empty frost closes; taps on the menu's own content don't.
    const close = target.closest("[data-menu-close]")
    if (close && (target === close || !target.closest("a, nav"))) {
        const root = rootOf(close)
        if (root) setOpen(root, false)
    }
})

document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return
    document
        .querySelectorAll<HTMLElement>("[data-nav-root][data-open]")
        .forEach(root => setOpen(root, false))
})
