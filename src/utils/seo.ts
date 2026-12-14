import profilePic from "@assets/profile-pic-circle.webp"
import type { TProjectGroup } from "@src/types/ProjectContentType"

export type JsonLd = Record<string, unknown>

export const SITE_URL = "https://tnitish.com"
export const SITE_NAME = "Nitish Thiyagarajan"
export const DEFAULT_DESCRIPTION =
    "Nitish Thiyagarajan. Computer Science student at NUS and software developer in Singapore building useful apps, tools, and side quests."
export const OG_IMAGE_URL = `${SITE_URL}/og-image-v2.png`
export const OG_IMAGE_ALT = "Nitish Thiyagarajan"

const PERSON_ID = `${SITE_URL}/#person`
const WEBSITE_ID = `${SITE_URL}/#website`

export const SAME_AS = [
    "https://github.com/TechSupportz",
    "https://www.linkedin.com/in/tnitish654/",
]

export const canonicalFor = (pathname: string, site: URL | string = SITE_URL) => {
    const normalizedPath = pathname.replace(/(\/index)?\.html$|\/$/, "") || "/"
    return new URL(normalizedPath, site).href
}

export const personSchema: JsonLd = {
    "@type": "Person",
    "@id": PERSON_ID,
    name: SITE_NAME,
    givenName: "Nitish",
    familyName: "Thiyagarajan",
    alternateName: ["Nitish", "TechSupportz", "techsupportz", "tnitish"],
    jobTitle: "Software Developer",
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_URL}/`,
    image: new URL(profilePic.src, SITE_URL).href,
    email: "mailto:contact@tnitish.com",
    homeLocation: {
        "@type": "Place",
        name: "Singapore",
    },
    affiliation: {
        "@type": "CollegeOrUniversity",
        name: "National University of Singapore",
        sameAs: "https://www.nus.edu.sg/",
    },
    alumniOf: [
        {
            "@type": "CollegeOrUniversity",
            name: "National University of Singapore",
            sameAs: "https://www.nus.edu.sg/",
        },
        {
            "@type": "CollegeOrUniversity",
            name: "Temasek Polytechnic",
            sameAs: "https://www.tp.edu.sg/",
        },
    ],
    knowsAbout: [
        "Software Engineering",
        "Flutter",
        "Swift",
        "iOS Development",
        "TypeScript",
        "React",
        "Astro",
        "Web Development",
    ],
    sameAs: SAME_AS,
}

export const websiteSchema: JsonLd = {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE_NAME,
    alternateName: ["tnitish", "Nitish"],
    url: `${SITE_URL}/`,
    author: { "@id": PERSON_ID },
}

const buildGraph = (...nodes: JsonLd[]): JsonLd => ({
    "@context": "https://schema.org",
    "@graph": nodes,
})

export const homeJsonLd = (): JsonLd =>
    buildGraph(websiteSchema, personSchema, {
        "@type": "ProfilePage",
        "@id": `${SITE_URL}/#webpage`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        description: DEFAULT_DESCRIPTION,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
    })

export const soFarJsonLd = (description: string): JsonLd =>
    buildGraph(websiteSchema, personSchema, {
        "@type": "ProfilePage",
        "@id": `${SITE_URL}/so-far#webpage`,
        url: `${SITE_URL}/so-far`,
        name: "so far. Nitish Thiyagarajan",
        description,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
    })

export const projectsJsonLd = (
    groups: TProjectGroup[],
    description: string,
): JsonLd => {
    const items = groups.flatMap(group => group.items)
    return buildGraph(websiteSchema, personSchema, {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/projects#webpage`,
        url: `${SITE_URL}/projects`,
        name: "projects. Nitish Thiyagarajan",
        description,
        isPartOf: { "@id": WEBSITE_ID },
        author: { "@id": PERSON_ID },
        mainEntity: {
            "@type": "ItemList",
            itemListElement: items.map((project, index) => ({
                "@type": "ListItem",
                position: index + 1,
                item: {
                    "@type": "CreativeWork",
                    name: project.title,
                    description: project.additionalDescription
                        ? `${project.description} ${project.additionalDescription}`
                        : project.description,
                    url: project.url,
                    author: { "@id": PERSON_ID },
                },
            })),
        },
    })
}

export const contactJsonLd = (description: string): JsonLd =>
    buildGraph(websiteSchema, personSchema, {
        "@type": "ContactPage",
        "@id": `${SITE_URL}/contact#webpage`,
        url: `${SITE_URL}/contact`,
        name: "contact. Nitish Thiyagarajan",
        description,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
    })

export const resumeJsonLd = (description: string): JsonLd =>
    buildGraph(websiteSchema, personSchema, {
        "@type": "WebPage",
        "@id": `${SITE_URL}/resume#webpage`,
        url: `${SITE_URL}/resume`,
        name: "resume. Nitish Thiyagarajan",
        description,
        isPartOf: { "@id": WEBSITE_ID },
        about: { "@id": PERSON_ID },
        mainEntity: {
            "@type": "DigitalDocument",
            name: "Nitish Thiyagarajan Resume",
            url: `${SITE_URL}/resume.pdf`,
            encodingFormat: "application/pdf",
            author: { "@id": PERSON_ID },
        },
    })
