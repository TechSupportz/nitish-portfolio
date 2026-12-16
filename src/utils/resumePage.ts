// Draws public/resume.pdf as an SVG at build time, so /resume ships a small
// sharp-at-any-zoom image instead of a PDF engine.
import { readFile } from "node:fs/promises"
import { createCanvas, SvgExportFlag } from "@napi-rs/canvas"
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs"

// pdf.js never draws a line thinner than one pixel; at 4x the rules stay thin.
const SCALE = 4

const data = new Uint8Array(await readFile("public/resume.pdf"))
const doc = await getDocument({ data }).promise
if (doc.numPages !== 1) {
    throw new Error(`/resume draws one page, resume.pdf has ${doc.numPages}`)
}
const page = await doc.getPage(1)
const viewport = page.getViewport({ scale: SCALE })
const { width, height } = viewport

const canvas = createCanvas(width, height, SvgExportFlag.ConvertTextToPaths)
await page.render({
    canvas: canvas as unknown as HTMLCanvasElement,
    viewport,
}).promise

// The export repeats a letter's outline every time it appears. Keep each
// outline once and point to it: 3 MB down to 0.5 MB.
const ids = new Map<string, number>()
const body = canvas
    .getContent()
    .toString()
    .replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "")
    .replace(/<path([^>]*?) d="([^"]+)"/g, (_, attrs, d) => {
        if (!ids.has(d)) ids.set(d, ids.size)
        return `<use${attrs} href="#g${ids.get(d)}"`
    })
const outlines = [...ids].map(([d, id]) => `<path id="g${id}" d="${d}"/>`)

export const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${outlines.join("")}</defs>${body}</svg>`

export const aspectRatio = `${width} / ${height}`

// PDF link annotations become real anchors over the image.
export const links = (await page.getAnnotations())
    .filter(a => a.subtype === "Link" && a.url)
    .map(({ url, rect }) => {
        const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1])
        const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3])
        const pct = (n: number, of: number) => `${(n / of) * 100}%`
        return {
            url: url as string,
            style: {
                left: pct(Math.min(x1, x2), width),
                top: pct(Math.min(y1, y2), height),
                width: pct(Math.abs(x2 - x1), width),
                height: pct(Math.abs(y2 - y1), height),
            },
        }
    })
