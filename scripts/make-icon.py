#!/usr/bin/env python3
"""Generate build/icon.ico (256x256) for the Electron app.

Pure stdlib: hand-rolled PNG encoder + ICO container (Vista+ supports
PNG-compressed 256x256 entries). Rounded-rect gradient badge with a
white play/"GO" triangle.
"""
import math
import os
import struct
import zlib

SIZE = 256
RADIUS = 56  # rounded corner radius


def inside_rounded_rect(x, y, w, h, r):
    cx = min(max(x, r), w - r)
    cy = min(max(y, r), h - r)
    dx = x - cx
    dy = y - cy
    return dx * dx + dy * dy <= r * r


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def triangle_sdf(px, py, a, b, c):
    """Signed distance from point p to triangle a,b,c (inside = negative)."""
    def seg(p, q, pt):
        ex, ey = q[0] - p[0], q[1] - p[1]
        fx, fy = pt[0] - p[0], pt[1] - p[1]
        len2 = ex * ex + ey * ey
        t = max(0.0, min(1.0, (fx * ex + fy * ey) / len2))
        dx = fx - t * ex
        dy = fy - t * ey
        return math.hypot(dx, dy)

    def cross(o, p, q):
        return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])

    d_edge = min(seg(a, b, (px, py)), seg(b, c, (px, py)), seg(c, a, (px, py)))
    s = 1.0 if cross(a, b, (px, py)) > 0 and cross(b, c, (px, py)) > 0 and cross(c, a, (px, py)) > 0 else -1.0
    return s * d_edge


def pixel(x, y):
    # vertical gradient badge
    t = y / SIZE
    base = lerp((79, 110, 247), (124, 58, 237), t)  # #4f6ef7 -> #7c3aed
    # subtle inner glow top-left
    dx = x - 64
    dy = y - 56
    glow = math.exp(-(dx * dx + dy * dy) / (2 * 90 * 90)) * 0.25
    bg = (
        int(min(255, base[0] + glow * 255)),
        int(min(255, base[1] + glow * 255)),
        int(min(255, base[2] + glow * 255)),
    )
    if not inside_rounded_rect(x + 0.5, y + 0.5, SIZE, SIZE, RADIUS):
        return (0, 0, 0, 0)

    # white play triangle (slightly smaller on the right for optical centering)
    tri = triangle_sdf(
        x + 0.5,
        y + 0.5,
        (86, 78),
        (86, 178),
        (186, 128),
    )
    aa = max(0.0, min(1.0, -tri + 0.5))  # 0.5px anti-alias
    if aa <= 0:
        return (*bg, 255)
    return (
        int(round(bg[0] + (255 - bg[0]) * aa)),
        int(round(bg[1] + (255 - bg[1]) * aa)),
        int(round(bg[2] + (255 - bg[2]) * aa)),
        255,
    )


def png_chunk(tag, data):
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def make_png(w, h, pixels):
    raw = b"".join(b"\x00" + bytes(p) for p in pixels)
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)  # 8-bit RGBA
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(raw, 9))
        + png_chunk(b"IEND", b"")
    )


def make_ico(png_bytes):
    # ICONDIR + one ICONDIRENTRY (256x256, PNG data)
    header = struct.pack("<HHH", 0, 1, 1)
    entry = struct.pack("<BBBBHHII", 0, 0, 0, 0, 1, 32, len(png_bytes), 22)
    return header + entry + png_bytes


def main():
    pixels = [pixel(x, y) for y in range(SIZE) for x in range(SIZE)]
    png = make_png(SIZE, SIZE, pixels)
    ico = make_ico(png)
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build")
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "icon.ico")
    with open(out, "wb") as f:
        f.write(ico)
    print(f"wrote {out} ({len(ico)} bytes)")


if __name__ == "__main__":
    main()
