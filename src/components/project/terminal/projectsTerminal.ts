import { track } from "@utils/analytics"
import type { ActiveProject } from "../navigation/projectNavigation"
import { createSidebarFollow } from "./listing/sidebarFollow"
import { pause, typeCommand } from "./terminalTyping"

const PRINT_PAUSE_MS = 90
const NEXT_COMMAND_PAUSE_MS = 260
const INITIAL_TYPE_DELAY_MS = 120
const EGG_HINT_DELAY_MS = 900
const EGG_PUSH = 240
const EGG_PULL = 90
const EGG_COOLDOWN_MS = 1000

type Navigation = {
    atBottom: () => boolean
    jumpTo: (id: string) => void
    behavior: () => ScrollBehavior
}

export function createProjectsTerminal(
    page: HTMLElement,
    signal: AbortSignal,
    reduced: MediaQueryList,
    navigation: Navigation,
) {
    const desktop = matchMedia("(min-width: 64rem)")
    const sidebar = page.querySelector<HTMLElement>("[data-ls]")!
    const bar = page.querySelector<HTMLElement>("[data-pb]")!
    const toggle = bar.querySelector<HTMLButtonElement>("[data-pb-toggle]")!
    const barCommand = bar.querySelector<HTMLElement>("[data-pb-cmd]")!
    const barCount = bar.querySelector<HTMLElement>("[data-pb-count]")!
    const desktopPrompt =
        sidebar.querySelector<HTMLElement>("[data-egg-prompt]")!
    const desktopGhost =
        desktopPrompt.querySelector<HTMLElement>("[data-egg-ghost]")
    const mobilePrompt = page.querySelector<HTMLElement>(
        "[data-egg-slot] [data-egg-prompt]",
    )!
    const exchanges = [
        ...page.querySelectorAll<HTMLTemplateElement>("[data-egg-exchange]"),
    ]
    const listings = [
        ...sidebar.querySelectorAll<HTMLElement>("[data-ls-block]"),
    ]
    const sections = new Map(
        [...page.querySelectorAll<HTMLElement>("[data-project-section]")].map(
            section => [section.dataset.projectSection!, section],
        ),
    )
    const { follow, stop } = createSidebarFollow(sidebar, reduced)

    let view = new AbortController()
    let retype: AbortController | undefined
    let active: ActiveProject | undefined
    let nextListing = 0
    let furthestListing = 1
    let busy = false
    let initialPause = desktop.matches && !reduced.matches
    let initialMobileType = !desktop.matches && !reduced.matches
    let desktopUnlocked = false
    let hintTimer: ReturnType<typeof setTimeout> | undefined
    let cooldownUntil = 0
    const transcript: HTMLElement[] = []
    let previousOverflow: string | undefined

    const isOpen = () => bar.hasAttribute("data-open")
    const setOpen = (open: boolean) => {
        if (isOpen() === open) return
        bar.toggleAttribute("data-open", open)
        toggle.setAttribute("aria-expanded", String(open))
        const style = document.documentElement.style
        if (open) {
            previousOverflow = style.overflow
            style.overflow = "hidden"
        } else if (previousOverflow !== undefined) {
            style.overflow = previousOverflow
            previousOverflow = undefined
        }
    }

    const updatePrompts = () => {
        const done = transcript.length >= exchanges.length
        for (const prompt of [desktopPrompt, mobilePrompt]) {
            const locked = prompt === desktopPrompt && !desktopUnlocked
            prompt.toggleAttribute("data-locked", locked)
            prompt.toggleAttribute("data-done", done)
            if (locked || done) {
                prompt.removeAttribute("role")
                prompt.removeAttribute("tabindex")
                prompt.removeAttribute("aria-label")
            } else {
                prompt.setAttribute("role", "button")
                prompt.tabIndex = 0
                prompt.setAttribute("aria-label", "Run the next command")
            }
        }
    }

    const nextEggCommand = () =>
        exchanges[transcript.length]?.content.querySelector<HTMLElement>(
            "[data-ls-cmd]",
        )?.dataset.text ?? ""

    const clearHint = () => {
        clearTimeout(hintTimer)
        hintTimer = undefined
        desktopPrompt.removeAttribute("data-hint")
    }

    const scheduleHint = () => {
        clearHint()
        if (!desktopUnlocked || transcript.length >= exchanges.length) return
        if (desktopGhost) desktopGhost.textContent = nextEggCommand()
        hintTimer = setTimeout(() => {
            hintTimer = undefined
            if (
                desktopUnlocked &&
                !busy &&
                transcript.length < exchanges.length
            ) {
                desktopPrompt.setAttribute("data-hint", "")
            }
        }, EGG_HINT_DELAY_MS)
    }

    const unlockDesktop = () => {
        if (desktopUnlocked) return
        desktopUnlocked = true
        updatePrompts()
        scheduleHint()
    }

    const waitForOutput = async (output: Element, run: AbortSignal) => {
        // The final row's visibility transition includes its stagger delay.
        const printing = output.lastElementChild?.getAnimations() ?? []
        await Promise.race([
            Promise.allSettled(printing.map(animation => animation.finished)),
            new Promise<void>(resolve =>
                run.addEventListener("abort", () => resolve(), { once: true }),
            ),
        ])
    }

    const unlockAfterOutput = async (output: Element, run: AbortSignal) => {
        await waitForOutput(output, run)
        if (!run.aborted) unlockDesktop()
    }

    const revealSection = (category?: string) => {
        if (!category) return
        sections.get(category)?.setAttribute("data-section-ready", "")
    }

    const revealAllSections = () => {
        sections.forEach(section =>
            section.setAttribute("data-section-ready", ""),
        )
    }

    // Desktop only: observe upcoming sections eagerly so scrolling toward
    // `side-quests` or `hackathons` starts typing its terminal command before
    // the section enters view and cards rise in right as you reach them.
    let sectionObserver: IntersectionObserver | undefined
    const observeSections = () => {
        if (sectionObserver || !desktop.matches || reduced.matches) return
        const targets = [...sections.entries()].filter(
            ([, section]) => !section.hasAttribute("data-section-ready"),
        )
        if (targets.length === 0) return
        sectionObserver = new IntersectionObserver(
            entries => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue
                    const section = entry.target as HTMLElement
                    const category = section.dataset.projectSection!
                    sectionObserver?.unobserve(section)
                    const requested = listings.findIndex(
                        block => block.dataset.lsBlock === category,
                    )
                    if (requested > furthestListing) {
                        furthestListing = requested
                    }
                    void printListings()
                }
            },
            { rootMargin: "0px 0px 7% 0px" },
        )
        for (const [, section] of targets) {
            sectionObserver.observe(section)
        }
    }

    const printImmediately = (block: HTMLElement) => {
        const command = block.querySelector<HTMLElement>("[data-ls-cmd]")!
        block.hidden = false
        command.textContent = command.dataset.text!
        command.removeAttribute("data-typing")
        block.querySelector("[data-ls-out]")!.setAttribute("data-in", "")
        revealSection(block.dataset.lsBlock)
        if (block === listings[1]) observeSections()
    }

    async function printBlock(
        block: HTMLElement,
        isEgg = false,
        restorePromptFocus = false,
    ) {
        const run = view.signal
        const isDesktop = desktop.matches
        const prompt = isDesktop ? desktopPrompt : mobilePrompt
        const command = block.querySelector<HTMLElement>("[data-ls-cmd]")!
        const output = block.querySelector<HTMLElement>("[data-ls-out]")!
        // On initial load (furthestListing === 1), type both `ls projects` and
        // `ls -l featured` in sequence instead of snapping the first block in.
        // Once the user scrolls ahead, fast-forward skipped blocks.
        const finishNow = () =>
            reduced.matches ||
            (!isEgg && nextListing <= furthestListing && furthestListing > 1)
        const ensureVisible = (element: HTMLElement) => {
            if (isDesktop) {
                follow(isEgg)
            } else {
                const over =
                    element.getBoundingClientRect().bottom - (innerHeight - 24)
                if (over > 0)
                    scrollBy({ top: over, behavior: navigation.behavior() })
            }
        }

        block.hidden = false
        ensureVisible(block)
        const restoreFocus =
            restorePromptFocus || document.activeElement === prompt
        if (finishNow()) {
            printImmediately(block)
        } else {
            if (isDesktop) prompt.hidden = true
            else prompt.style.visibility = "hidden"
            command.textContent = ""
            command.toggleAttribute("data-typing", true)
            if (
                !(await typeCommand(
                    command,
                    command.dataset.text!,
                    run,
                    finishNow,
                )) ||
                run.aborted
            )
                return
            command.removeAttribute("data-typing")
            if (!(await pause(PRINT_PAUSE_MS, run)) || run.aborted) return
            output.setAttribute("data-in", "")
            // Subsequent sections reveal as their terminal list streams in;
            // the initial `featured` section reveals right after it finishes.
            if (!isEgg && block !== listings[0] && block !== listings[1]) {
                revealSection(block.dataset.lsBlock)
            }
            await waitForOutput(output, run)
            if (run.aborted) return
            if (block === listings[1]) {
                revealSection(block.dataset.lsBlock)
                observeSections()
            }
            if (
                !isEgg &&
                nextListing <= furthestListing &&
                !finishNow() &&
                !(await pause(NEXT_COMMAND_PAUSE_MS, run))
            )
                return
        }

        prompt.hidden = false
        prompt.style.visibility = ""
        const focusLost =
            !document.activeElement ||
            document.activeElement === document.body ||
            document.activeElement === document.documentElement
        if (restoreFocus && focusLost) {
            if (prompt.tabIndex >= 0) {
                prompt.focus({ preventScroll: true })
            } else {
                // Final exchange removed the prompt's tab stop: move focus to
                // the contact link inside it so keyboard users stay oriented.
                block
                    .querySelector<HTMLElement>("a[href]")
                    ?.focus({ preventScroll: true })
            }
        }
        ensureVisible(isDesktop ? block : prompt)

        if (block === listings.at(-1)) {
            await unlockAfterOutput(output, run)
        }
    }

    const printListings = async () => {
        if (busy) return
        const run = view.signal
        busy = true
        if (initialPause) {
            initialPause = false
            // Brief beat so the prompt is visible before `ls projects` types.
            if (!(await pause(INITIAL_TYPE_DELAY_MS, run))) return
        }
        while (!run.aborted && nextListing <= furthestListing) {
            await printBlock(listings[nextListing++])
        }
        if (!run.aborted) busy = false
    }

    const markCurrent = (
        terminal: HTMLElement,
        project: ActiveProject,
        categoryChanged: boolean,
    ) => {
        terminal
            .querySelector("[data-ls-row][data-active]")
            ?.removeAttribute("data-active")
        terminal
            .querySelector(`[data-ls-row="${project.id}"]`)
            ?.setAttribute("data-active", "")
        if (!categoryChanged) return
        terminal
            .querySelector("[data-ls-dir][data-active]")
            ?.removeAttribute("data-active")
        terminal
            .querySelector(`[data-ls-dir="${project.category}"]`)
            ?.setAttribute("data-active", "")
        terminal
            .querySelector("[data-ls-block][data-on]")
            ?.removeAttribute("data-on")
        terminal
            .querySelector(`[data-ls-block="${project.category}"]`)
            ?.setAttribute("data-on", "")
    }

    const markSidebar = (project: ActiveProject, categoryChanged: boolean) => {
        markCurrent(sidebar, project, categoryChanged)
        const requested = listings.findIndex(
            block => block.dataset.lsBlock === project.category,
        )
        furthestListing = Math.max(furthestListing, requested)
    }

    const markBar = (
        project: ActiveProject,
        categoryChanged: boolean,
        instant = false,
    ) => {
        markCurrent(bar, project, categoryChanged)
        barCount.textContent = `${project.position}/${project.total}`
        if (!categoryChanged) return
        retype?.abort()
        retype = new AbortController()
        const next = bar.querySelector<HTMLElement>(
            `[data-ls-block="${project.category}"] [data-ls-cmd]`,
        )!
        const run = AbortSignal.any([view.signal, retype.signal])
        const waitInitial = initialMobileType && !instant && !reduced.matches
        initialMobileType = false
        void (async () => {
            if (waitInitial && !(await pause(INITIAL_TYPE_DELAY_MS, run)))
                return
            await typeCommand(
                barCommand,
                next.dataset.text!,
                run,
                () => instant || reduced.matches,
            )
        })()
    }

    const setActive = (project: ActiveProject) => {
        const categoryChanged = active?.category !== project.category
        active = project
        if (desktop.matches) {
            markSidebar(project, categoryChanged)
            if (!busy) follow()
            void printListings()
        } else {
            markBar(project, categoryChanged)
        }
    }

    function placeExchange(block: HTMLElement, index: number) {
        if (desktop.matches) {
            block.className = index === 0 ? "mt-10 mb-4" : "mb-4"
            desktopPrompt.before(block)
        } else {
            block.className = "mb-6"
            mobilePrompt.before(block)
        }
    }

    desktop.addEventListener(
        "change",
        () => {
            clearHint()
            sectionObserver?.disconnect()
            sectionObserver = undefined
            view.abort()
            view = new AbortController()
            stop()
            setOpen(false)
            busy = false
            initialPause = false
            initialMobileType = false

            // Finish interrupted output in the newly visible terminal.
            const prompt = desktop.matches ? desktopPrompt : mobilePrompt
            prompt.hidden = false
            prompt.style.visibility = ""
            transcript.forEach((block, index) => {
                placeExchange(block, index)
                printImmediately(block)
            })
            if (!active) return
            if (desktop.matches) {
                if (!reduced.matches) page.setAttribute("data-ls-gated", "")
                markSidebar(active, true)
                listings.slice(0, furthestListing + 1).forEach(printImmediately)
                nextListing = furthestListing + 1
                const last = listings[furthestListing]
                if (last === listings.at(-1)) {
                    void unlockAfterOutput(
                        last.querySelector("[data-ls-out]")!,
                        view.signal,
                    )
                }
                if (desktopUnlocked) scheduleHint()
                observeSections()
                follow()
            } else {
                page.removeAttribute("data-ls-gated")
                revealAllSections()
                markBar(active, true, true)
            }
        },
        { signal },
    )

    if (reduced.matches) {
        if (desktop.matches) nextListing = 2
        revealAllSections()
    } else if (desktop.matches) {
        page.setAttribute("data-ls-gated", "")
        listings.slice(0, 2).forEach(block => {
            block.hidden = true
            block.querySelector("[data-ls-out]")!.removeAttribute("data-in")
        })
    } else {
        barCommand.textContent = ""
        revealAllSections()
    }

    // If a keyboard user tabs into a project card, mark it focused permanently
    // so it appears immediately without waiting on stagger and never replays
    // its entrance when tabbing away. Also reveal its section if still gated.
    page.addEventListener(
        "focusin",
        event => {
            const target = event.target as Element | null
            const card = target?.closest<HTMLElement>("[data-project-card]")
            const section = target?.closest<HTMLElement>(
                "[data-project-section]",
            )
            if (card) {
                card.setAttribute("data-focused", "")
                // Only clear a precomputed delay before the section reveals;
                // never mutate a dissolve that is already running.
                if (section && !section.hasAttribute("data-section-ready")) {
                    card.querySelector<HTMLElement>(
                        "[data-img-frame]",
                    )?.style.removeProperty("--img-delay")
                }
            }
            if (!section || section.hasAttribute("data-section-ready")) return
            const category = section.dataset.projectSection!
            revealSection(category)
            sectionObserver?.unobserve(section)
            if (desktop.matches && !reduced.matches) {
                const requested = listings.findIndex(
                    block => block.dataset.lsBlock === category,
                )
                if (requested > furthestListing) furthestListing = requested
                void printListings()
            }
        },
        { signal },
    )

    const canHatch = () =>
        (!desktop.matches || desktopUnlocked) &&
        !isOpen() &&
        !busy &&
        transcript.length < exchanges.length

    const hatch = async () => {
        if (!canHatch()) return
        const run = view.signal
        const activePrompt = desktop.matches ? desktopPrompt : mobilePrompt
        // Capture before updatePrompts(), which removes tabindex on the final
        // exchange and drops focus immediately in Chromium.
        const promptFocused = document.activeElement === activePrompt
        const index = transcript.length
        const block = exchanges[index].content.firstElementChild!.cloneNode(
            true,
        ) as HTMLElement
        clearHint()
        track("easter_egg_found", {
            egg: "projects_terminal",
            step: index + 1,
            of: exchanges.length,
        })
        transcript.push(block)
        placeExchange(block, index)
        updatePrompts()
        busy = true
        await printBlock(block, true, promptFocused)
        if (!run.aborted) {
            busy = false
            cooldownUntil = performance.now() + EGG_COOLDOWN_MS
            scheduleHint()
        }
    }

    toggle.addEventListener("click", () => setOpen(!isOpen()), { signal })
    bar.querySelector("[data-pb-dim]")!.addEventListener(
        "click",
        () => setOpen(false),
        { signal },
    )
    addEventListener(
        "keydown",
        event => {
            if (event.key === "Escape") {
                setOpen(false)
                return
            }
            if (
                event.key !== "Tab" ||
                event.shiftKey ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                !desktop.matches ||
                !canHatch()
            )
                return
            // While the ghost autocomplete is showing, Tab belongs to it from
            // anywhere on the page: focus jumps to the prompt and completes.
            const onFocusedPrompt = document.activeElement === desktopPrompt
            if (!onFocusedPrompt && !desktopPrompt.hasAttribute("data-hint"))
                return
            event.preventDefault()
            if (!onFocusedPrompt) desktopPrompt.focus({ preventScroll: true })
            void hatch()
        },
        { signal },
    )

    for (const prompt of [desktopPrompt, mobilePrompt]) {
        prompt.addEventListener("click", () => void hatch(), { signal })
        prompt.addEventListener(
            "keydown",
            event => {
                if ((event.key !== "Enter" && event.key !== " ") || !canHatch())
                    return
                event.preventDefault()
                void hatch()
            },
            { signal },
        )
    }

    for (const terminal of [sidebar, bar]) {
        terminal.addEventListener(
            "click",
            event => {
                const button = (event.target as Element).closest<HTMLElement>(
                    "[data-ls-jump]",
                )
                if (!button) return
                if (terminal === bar) setOpen(false)
                navigation.jumpTo(button.dataset.lsJump!)
            },
            { signal },
        )
    }

    let push = 0
    addEventListener(
        "wheel",
        event => {
            if (
                !canHatch() ||
                event.deltaY <= 0 ||
                performance.now() < cooldownUntil ||
                !navigation.atBottom()
            ) {
                push = 0
                return
            }
            push += event.deltaY
            if (push < EGG_PUSH) return
            push = 0
            void hatch()
        },
        { signal, passive: true },
    )

    let pull: { touchId: number; from?: number } | undefined
    const resetPull = () => {
        pull = undefined
    }
    addEventListener(
        "touchstart",
        event => {
            resetPull()
            if (
                event.touches.length !== 1 ||
                !canHatch() ||
                performance.now() < cooldownUntil
            )
                return
            const touch = event.touches[0]
            pull = {
                touchId: touch.identifier,
                from: navigation.atBottom() ? touch.clientY : undefined,
            }
        },
        { signal, passive: true },
    )
    addEventListener(
        "touchmove",
        event => {
            const touch = event.touches[0]
            if (!pull || touch?.identifier !== pull.touchId) return
            if (
                !canHatch() ||
                performance.now() < cooldownUntil ||
                !navigation.atBottom()
            ) {
                pull.from = undefined
                return
            }
            // Scrolling to the bottom does not count toward the extra pull.
            pull.from ??= touch.clientY
            if (pull.from - touch.clientY <= EGG_PULL) return
            resetPull()
            void hatch()
        },
        { signal, passive: true },
    )
    addEventListener("touchend", resetPull, { signal, passive: true })
    addEventListener("touchcancel", resetPull, { signal, passive: true })
    addEventListener(
        "resize",
        () => {
            if (desktop.matches && !busy) follow()
        },
        { signal, passive: true },
    )

    signal.addEventListener(
        "abort",
        () => {
            clearHint()
            sectionObserver?.disconnect()
            view.abort()
            stop()
            setOpen(false)
        },
        { once: true },
    )

    return { isOpen, setActive }
}
