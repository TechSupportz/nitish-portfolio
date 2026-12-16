// @ts-check
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { defineConfig } from "astro/config"

import sitemap from "@astrojs/sitemap"
import tailwindcss from "@tailwindcss/vite"

// Each face ships as a preloaded "core" (the characters the site uses) and an
// "ext" file behind unicode-range for everything else in the latin subset.
// Regenerate with `uv run scripts/subset-fonts.py`.
const FONTS_DIR = new URL("./src/assets/fonts/", import.meta.url)
/** @type {{ family: string, subset: "core" | "ext", weight: string, file: string, unicodeRange: [string, ...string[]] }[]} */
const subsetFonts = JSON.parse(
    readFileSync(new URL("fonts.json", FONTS_DIR), "utf8"),
)

/** @type {import("astro").FontProvider} */
const subsetProvider = {
    name: "subset",
    resolveFont: ({ familyName }) => ({
        fonts: subsetFonts
            .filter(face => face.family === familyName)
            .map(face => ({
                src: [
                    {
                        url: fileURLToPath(new URL(face.file, FONTS_DIR)),
                        format: "woff2",
                    },
                ],
                weight: face.weight,
                style: "normal",
                unicodeRange: face.unicodeRange,
                meta: { subset: face.subset },
            })),
    }),
}

// https://astro.build/config
export default defineConfig({
    site: "https://tnitish.com",
    integrations: [
        sitemap({
            filter: page => !/\/404(\.html)?\/?$/.test(page),
            serialize: item => {
                const url = new URL(item.url)
                url.pathname =
                    url.pathname.replace(/(\/index)?\.html$|\/$/, "") || "/"
                return { ...item, url: url.href }
            },
        }),
    ],
    build: {
        // Emit /projects.html rather than /projects/index.html so links to
        // /projects are served directly instead of redirecting to /projects/
        format: "file",
    },
    prefetch: {
        prefetchAll: true,
        defaultStrategy: "viewport",
    },
    fonts: [
        {
            provider: subsetProvider,
            name: "DM Sans",
            cssVariable: "--font-dm-sans",
            weights: ["100 1000"],
            styles: ["normal"],
            fallbacks: ["ui-sans-serif", "system-ui", "sans-serif"],
        },
        {
            provider: subsetProvider,
            name: "Poppins",
            cssVariable: "--font-poppins",
            weights: [400, 600, 700, 800],
            styles: ["normal"],
            fallbacks: ["sans-serif"],
        },
        {
            provider: subsetProvider,
            name: "Fira Code",
            cssVariable: "--font-fira-code",
            weights: [400],
            styles: ["normal"],
            fallbacks: ["ui-monospace", "monospace"],
        },
    ],
    vite: {
        plugins: [tailwindcss()],
    },
    devToolbar: {
        enabled: false,
    },
})
