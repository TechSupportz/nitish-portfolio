// PostHog loads from an inline snippet in Posthog.astro, so it may be missing
// (blocked, localhost opt-out); every call is a safe no-op then.
// Plain clicks don't need this: tag the element with data-track instead.
type PostHog = {
    capture: (
        event: string,
        props?: object,
        options?: { send_instantly?: boolean },
    ) => void
}

export function track(
    event: string,
    props?: object,
    // For events right before a reload, which would drop a batched send.
    options?: { send_instantly?: boolean },
) {
    ;(window as unknown as { posthog?: PostHog }).posthog?.capture(
        event,
        props,
        options,
    )
}
