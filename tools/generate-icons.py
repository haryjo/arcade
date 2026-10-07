"""Generates the extension icons from a 16x16 pixel-art sprite.

Usage: python tools/generate-icons.py  (requires Pillow: pip install pillow)
"""

from pathlib import Path

from PIL import Image

SPRITE = [
    "..bbbbbbbbbbbb..",
    ".bbbbbbbbbbbbbb.",
    "bbbbbbbbbbbbbbbb",
    "bbbbbbbbbbbbbbbb",
    "bbbyyyyyyyyyybbb",
    "bbyyyyyyyyyyyybb",
    "byydyyyyyyyyryyb",
    "bydddyyyyyycygyb",
    "byydyyyyyyyypyyb",
    "byyyyyyyyyyyyyyb",
    "byyyybbbbbbyyyyb",
    "bbyybbbbbbbbyybb",
    "bbbbbbbbbbbbbbbb",
    "bbbbbbbbbbbbbbbb",
    ".bbbbbbbbbbbbbb.",
    "..bbbbbbbbbbbb..",
]

COLORS = {
    ".": (0, 0, 0, 0),
    "b": (13, 16, 33, 255),
    "y": (255, 210, 63, 255),
    "d": (58, 63, 88, 255),
    "r": (255, 93, 115, 255),
    "c": (63, 193, 255, 255),
    "g": (74, 222, 128, 255),
    "p": (179, 136, 255, 255),
}

SIZES = (16, 32, 48, 128)
OUTPUT_DIR = Path(__file__).resolve().parent.parent / "icons"


def build_sprite() -> Image.Image:
    image = Image.new("RGBA", (16, 16))
    for y, row in enumerate(SPRITE):
        for x, char in enumerate(row):
            image.putpixel((x, y), COLORS[char])
    return image


def main() -> None:
    OUTPUT_DIR.mkdir(exist_ok=True)
    sprite = build_sprite()
    for size in SIZES:
        sprite.resize((size, size), Image.NEAREST).save(OUTPUT_DIR / f"icon-{size}.png")
        print(f"icons/icon-{size}.png")


if __name__ == "__main__":
    main()
