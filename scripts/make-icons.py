#!/usr/bin/env python3
"""Generate the Telegram Media Saver toolbar icons."""

from pathlib import Path

from PIL import Image, ImageDraw


SIZE = 512
SCALE = 4
W = SIZE * SCALE
OUT_DIR = Path(__file__).resolve().parent.parent / "icons"
SIZES = (16, 32, 48, 128)


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def make_master() -> Image.Image:
    # Blue-to-teal vertical gradient background.
    gradient = Image.new("RGBA", (W, W))
    draw = ImageDraw.Draw(gradient)
    top = (37, 99, 235)
    bottom = (14, 165, 233)
    for y in range(W):
        t = y / (W - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
        draw.line(((0, y), (W, y)), fill=color)

    # Soft highlight in the upper-left corner for depth.
    highlight = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    hdraw = ImageDraw.Draw(highlight)
    hdraw.ellipse((-W * 0.35, -W * 0.55, W * 0.95, W * 0.75), fill=(255, 255, 255, 34))
    gradient = Image.alpha_composite(gradient, highlight)

    icon = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    icon.paste(gradient, (0, 0), rounded_mask(W, 112 * SCALE))
    draw = ImageDraw.Draw(icon)
    white = (255, 255, 255, 255)

    def s(value: float) -> int:
        return round(value * SCALE)

    # Download arrow shaft with rounded caps.
    shaft_width = s(40)
    shaft_top = s(128)
    shaft_bottom = s(276)
    cx = s(256)
    draw.line(((cx, shaft_top), (cx, shaft_bottom)), fill=white, width=shaft_width)
    radius = shaft_width // 2
    draw.ellipse((cx - radius, shaft_top - radius, cx + radius, shaft_top + radius), fill=white)

    # Arrow head.
    head = [(s(164), s(246)), (s(348), s(246)), (s(256), s(350))]
    draw.polygon(head, fill=white)
    # Round off the two upper arrow-head corners.
    corner_r = s(19)
    for px in (s(164) + corner_r, s(348) - corner_r):
        draw.ellipse((px - corner_r, s(246) - corner_r, px + corner_r, s(246) + corner_r), fill=white)

    # Download tray.
    tray_width = s(38)
    tray_left = s(140)
    tray_right = s(372)
    tray_top = s(344)
    tray_bottom = s(398)
    draw.line(
        ((tray_left, tray_top), (tray_left, tray_bottom), (tray_right, tray_bottom), (tray_right, tray_top)),
        fill=white,
        width=tray_width,
        joint="curve",
    )
    cap = tray_width // 2
    for px, py in ((tray_left, tray_top), (tray_right, tray_top)):
        draw.ellipse((px - cap, py - cap, px + cap, py + cap), fill=white)

    return icon


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    master = make_master()
    for size in SIZES:
        resized = master.resize((size, size), Image.Resampling.LANCZOS)
        target = OUT_DIR / f"icon{size}.png"
        resized.save(target, format="PNG", optimize=True)
        print(f"wrote {target.relative_to(OUT_DIR.parent)} ({size}x{size})")


if __name__ == "__main__":
    main()
