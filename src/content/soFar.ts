// Months are counted from apr 2021 (0). The so far. page's clock and lighting
// work in these units.
export const monthIndex = (year: number, month: number) =>
    (year - 2021) * 12 + (month - 4)

export type TSoFarIcon = "study" | "work" | "ns" | "av"
export type TSoFarSpec = { label: string; value: string | string[] }

export type TSoFarEntry = {
    kind: "study" | "work" | "life"
    icon: TSoFarIcon
    start?: number
    end?: number
    /** Descending [top, bottom] year range for the LED readout when overriding month indices so the countdown stays monotonic across overlapping entries. */
    years?: [number, number]
    dates: string
    title: string
    subtitle?: string
    paragraphs?: string[]
    specs?: TSoFarSpec[]
}

// Newest first. Work entries sit on a branch beside the study line.
export const soFar: TSoFarEntry[] = [
    {
        kind: "study",
        icon: "study",
        start: monthIndex(2026, 8),
        end: monthIndex(2029, 12),
        dates: "aug 2026 — present",
        title: "National University of Singapore",
        subtitle: "Bachelor of Computing (Honours) in Computer Science",
        paragraphs: [
            "Back to being a student after two years away from school. Still figuring things out as I go, trying random things, seeing what sticks and inevitably building a bunch of stuff along the way.",
            "Half the time it starts as something to make uni life a bit easier, and the other half it's just a random rabbit hole I fell into instead of finishing an assignment.",
        ],
        specs: [
            {
                label: "scholarship",
                value: "Stephen Riady Young Entrepreneur Scholars (SRYES)",
            },
            {
                label: "second major",
                value: "Side Questing",
            },
        ],
    },
    {
        kind: "life",
        icon: "ns",
        start: monthIndex(2024, 6),
        end: monthIndex(2026, 7),
        // Hold 2025 across this short entry so 2024 opens cleanly on GovTech.
        years: [2025, 2025],
        dates: "2024 — 2026",
        title: "National Service",
        subtitle: "A mandatory two-year detour.",
    },
    {
        kind: "work",
        icon: "work",
        start: monthIndex(2023, 4),
        end: monthIndex(2024, 4),
        dates: "apr 2023 — apr 2024",
        title: "GovTech Singapore",
        subtitle: "Software Engineer Intern",
        paragraphs: [
            'My first proper experience building software in the "real world". Spent a year working on the Whole-of-Government Resource Booking System (RBS 2.0) and building an internal dev tool to make configuring services across government agencies a little easier.',
            "Probably my biggest takeaway was working with the UX team and sitting in on usability tests, which was mildly humbling. Turns out even when you're building for other developers, what's obvious to you isn't always obvious to them. Seeing how much of a difference the little things made got me obsessing over those details in pretty much everything I've built since.",
        ],
        specs: [
            {
                label: "team",
                value: "Government Digital Services · CCUBE",
            },
            {
                label: "projects",
                value: "RBS\u00a02.0 · Listing Layer · CCUBE Admin Portal",
            },
        ],
    },
    {
        kind: "study",
        icon: "study",
        start: monthIndex(2021, 4),
        end: monthIndex(2024, 5),
        // GovTech already covers 2024 -> 2023; continue TP monotonically through 2022 -> 2021.
        years: [2022, 2021],
        dates: "apr 2021 — may 2024",
        title: "Temasek Polytechnic",
        subtitle: "Diploma in Information Technology with Merit",
        paragraphs: [
            "Despite being pretty obsessed with tech, I'd never really thought about learning to code before poly. I think it clicked when I got an app we'd made in class running on my own phone. Like, hold up, I could just... build whatever I wanted? (Slightly ambitious, I know.)",
            "There was something pretty cool about being able to build stuff for devices we use every day and make some tiny part of someone's day a little better. So yeah, that's how every minor inconvenience in my life started turning into a side project. Still haven't quite grown out of that one.",
        ],
        specs: [
            {
                label: "awards",
                value: [
                    "Lee Kuan Yew Award for Mathematics and Science",
                    "AWS Singapore Course Gold Medal",
                    "IMDA Excellence Award",
                    "Accenture Prize",
                    "Cisco Systems Special Industry Prize",
                ],
            },
            {
                label: "activities",
                value: "IT Student Interest Group · Engineering Good",
            },
        ],
    },
    {
        kind: "life",
        icon: "av",
        years: [2020, 2017],
        dates: "before 2021",
        title: "Before poly",
        paragraphs: [
            "Probably got into tech somewhere between messing with my dad's old computers, downloading very questionable APKs to get Minecraft for free, and watching way too much tech YouTube.",
            "Ended up in AV CCA in secondary school, where I realised that, huh, troubleshooting stuff was actually kinda fun. Live events taught me quite a bit about figuring things out under pressure, working with a team and, of course, that anything that can go wrong, will go wrong (tfw the control room loses power 5mins before an event).",
        ],
    },
]
