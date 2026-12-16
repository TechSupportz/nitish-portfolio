# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.69.1", "brotli"]
# ///
"""Cut the site's web fonts down to what it uses, as core + extended pairs.

Run after changing copy, weights or font CSS:

    uv run scripts/subset-fonts.py

It downloads the same fontsource files the site used to load (checked by
SHA-256), then for each face writes two WOFF2s into src/assets/fonts/:

- core: the characters the site renders in that face. Preloaded.
- ext: every other character of the original latin subset, behind
  unicode-range, so text outside the core still renders identically; the
  browser only fetches it when a page needs one of those characters.

Together the two cover exactly the original unicode-range. A manifest
(fonts.json) feeds the custom provider in astro.config.mjs.
"""

import hashlib
import io
import json
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/assets/fonts"
CDN = "https://cdn.jsdelivr.net/fontsource/fonts"

# Fontsource's "latin" unicode-range, which the site served before.
LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,"
    "U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,"
    "U+FEFF,U+FFFD"
)

ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
# Whitespace that sits in any text node (source newlines, &nbsp;). Every core
# claims it, so a stray newline or nbsp never pulls in an ext file.
WHITESPACE = "\t\n\r \u00a0"
# Astro sizes each family's fallback from its first file, by measuring these
# characters (capsize's latin sample). The first core of each family keeps
# them so the fallback metrics stay what they were.
METRICS_SAMPLE = (
    "0123456789, theofPpl'sRubicCnadywBrzGjT.Lkm]JFvgAN-HDMIE\"S()xWQYqVáKU=[Oé$:|/%Z;X"
)

# DM Sans is the body face: any copy can land in it, so it keeps all of ASCII
# plus the non-ASCII punctuation the site uses.
DM_SANS_CORE = ASCII + METRICS_SAMPLE + " °·×–—’…−"

# Poppins sets headings, the nav and the drawer: only these characters.
POPPINS_CORE = {
    # Drawer links, desktop "No signal." OSD title
    400: " .acefjnoprst" + "No signal." + METRICS_SAMPLE,
    # Drawer social links
    600: "GHILRbdeikmnstu",
    # Headings, home roles, 404, resume buttons
    700: " ,.04?ABCDEGIMNPSTUWabcdefghijklmnoprstuvwy"
    + "software developer. techie. student.",
    # Drawer links
    800: " .acefjnoprst",
}

# Fira Code sets the terminal, LED labels, clock and zoom readouts.
FIRA_CODE_CORE = (
    " '-./0123456789:?%Pabcdefghijklmnopqrstuvwy·—"
    + "Singapore am pm"  # contact clock
    + METRICS_SAMPLE
)

# Default-on shaping features stay; numr/dnom/frac (unused) and locl (the
# page is lang="en", which has no locl lookups) go.
FEATURES = ["kern", "liga", "calt", "ccmp", "mark", "mkmk"]

FONTS = [
    {
        "family": "DM Sans",
        "slug": "dm-sans",
        "url": f"{CDN}/dm-sans:vf@latest/latin-standard-normal.woff2",
        "sha256": "ca72d2bcea8f4daa783dbdfa2d9b46068c3ce38168e05918fb867aa453b4f890",
        # The site sets DM Sans at 300-500. The range is cut at 300 and kept
        # to 1000 because both are masters: ending at 500 would interpolate a
        # new master and round glyphs by up to 1 unit, which shows in a pixel
        # diff. opsz stays whole: it tracks the rendered px size, which moves
        # with the reader's default font size, and trimming it saves < 2 KB.
        "limits": {"wght": (300, 1000)},
        "weight": "100 1000",
        "core": DM_SANS_CORE,
    },
    *[
        {
            "family": "Poppins",
            "slug": f"poppins-{w}",
            "url": f"{CDN}/poppins@latest/latin-{w}-normal.woff2",
            "sha256": sha,
            "weight": str(w),
            "core": POPPINS_CORE[w],
        }
        for w, sha in [
            (400, "7d93459d86585bfcdbb7e0376056226adb25821ee54b96236fe2123e9560929f"),
            (600, "f4e80d9dfd374d02989b87a27b5ed4cb78fbb177c27f1478e9a8b0afb7513149"),
            (700, "9338e65fc077355c7a87ae0d64cc101e23b9bf8ad78ae65f0f319c857311b526"),
            (800, "60bf0aba6526436f3930c58c12047687fbb6bff4dd180cce4613458ed3439ea2"),
        ]
    ],
    {
        "family": "Fira Code",
        "slug": "fira-code",
        "url": f"{CDN}/fira-code@latest/latin-400-normal.woff2",
        "sha256": "6dc9da171ccea71d525379ee1cbf51d143e31acac330a251bb71b3d6060e687c",
        "weight": "400",
        "core": FIRA_CODE_CORE,
    },
]


def parse_range(spec: str) -> set[int]:
    cps = set()
    for part in spec.split(","):
        lo, _, hi = part.strip().removeprefix("U+").partition("-")
        cps.update(range(int(lo, 16), int(hi or lo, 16) + 1))
    return cps


def format_range(cps: set[int]) -> list[str]:
    out, run = [], []
    for cp in sorted(cps):
        if run and cp == run[-1] + 1:
            run.append(cp)
            continue
        if run:
            out.append(run)
        run = [cp]
    out.append(run)
    return [
        f"U+{r[0]:04X}" if len(r) == 1 else f"U+{r[0]:04X}-{r[-1]:04X}" for r in out
    ]


def fetch(url: str, sha256: str) -> bytes:
    data = urllib.request.urlopen(url).read()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise SystemExit(f"{url} changed upstream; check it, then update its sha256")
    return data


def cut(source: bytes, limits: dict | None, cps: set[int]) -> bytes:
    font = TTFont(io.BytesIO(source), lazy=False)
    if limits:
        # Round-trip the instance so the subsetter sees complete tables
        # (it trips over glyphs without gvar entries, like CR, otherwise).
        buf = io.BytesIO()
        instancer.instantiateVariableFont(font, limits).save(buf)
        font = TTFont(io.BytesIO(buf.getvalue()))
    options = subset.Options()
    options.layout_features = FEATURES
    options.name_IDs = ["*"]
    options.notdef_outline = True
    options.flavor = "woff2"
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=cps)
    subsetter.subset(font)
    buf = io.BytesIO()
    font.save(buf)
    return buf.getvalue()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.woff2"):
        old.unlink()
    latin = parse_range(LATIN)
    manifest = []
    for spec in FONTS:
        source = fetch(spec["url"], spec["sha256"])
        cmap = set(TTFont(io.BytesIO(source)).getBestCmap())
        core = {ord(c) for c in spec["core"] + WHITESPACE} & latin
        ext = latin - core
        for part, cps in [("core", core), ("ext", ext)]:
            file = f"{spec['slug']}-{part}.woff2"
            data = cut(source, spec.get("limits"), cps & cmap)
            (OUT / file).write_bytes(data)
            manifest.append(
                {
                    "family": spec["family"],
                    "subset": part,
                    "weight": spec["weight"],
                    "file": file,
                    "unicodeRange": format_range(cps),
                }
            )
            print(f"{file:28} {len(data):>6} B  {len(cps & cmap):>3} chars")
    (OUT / "fonts.json").write_text(json.dumps(manifest, indent=4) + "\n")


if __name__ == "__main__":
    main()
