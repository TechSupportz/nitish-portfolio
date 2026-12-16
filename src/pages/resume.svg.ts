import { svg } from "@utils/resumePage"

export const GET = () =>
    new Response(svg, { headers: { "Content-Type": "image/svg+xml" } })
