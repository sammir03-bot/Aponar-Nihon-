"""RUN 53 (2026-11-29): build-time favicon set generation.

Generates the site's favicon set from the real ``logo.png`` at build time
using ONLY the Python standard library (no Pillow in the deploy image):
``favicon.ico`` (16/32/48, PNG-compressed entries), ``favicon-48x48.png``,
``apple-touch-icon.png`` (180x180, flattened onto the PWA background
``#fffdf8`` because iOS renders transparency as black), ``icon-192.png``
and ``icon-512.png`` (both referenced by ``manifest.json``).

Why build-time: the GitHub connector's snapshot push is UTF-8-only, so
binary icon files cannot be committed to the repository; deriving them
from the committed ``logo.png`` on every build keeps the live outcome
identical and self-updating if the logo ever changes.

The decoder handles the committed logo's format (8-bit RGBA, colour
type 6, non-interlaced) plus the other common non-interlaced 8-bit
colour types (0/2/3/4/6). Resampling is alpha-premultiplied area
averaging, the correct anti-aliased downscale for RGBA artwork.
"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

APPLE_BG = (255, 253, 248)  # manifest.json background_color #fffdf8


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def decode_png_rgba(data: bytes) -> tuple[int, int, bytes]:
    """Decode a non-interlaced 8-bit PNG to (width, height, RGBA bytes)."""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG file")
    pos = 8
    idat = bytearray()
    palette: bytes = b""
    trns: bytes = b""
    width = height = bit_depth = colour_type = interlace = None
    while pos < len(data):
        length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + length]
        if ctype == b"IHDR":
            width, height, bit_depth, colour_type, _comp, _filt, interlace = struct.unpack(
                ">IIBBBBB", chunk)
        elif ctype == b"PLTE":
            palette = chunk
        elif ctype == b"tRNS":
            trns = chunk
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
        pos += 12 + length
    if bit_depth != 8 or interlace != 0:
        raise ValueError(f"unsupported PNG: bit_depth={bit_depth} interlace={interlace}")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[colour_type]
    raw = zlib.decompress(bytes(idat))
    stride = width * channels
    out = bytearray(height * stride)
    prev = bytearray(stride)
    src = 0
    for y in range(height):
        ftype = raw[src]
        src += 1
        line = bytearray(raw[src:src + stride])
        src += stride
        if ftype == 1:  # Sub
            for i in range(channels, stride):
                line[i] = (line[i] + line[i - channels]) & 0xFF
        elif ftype == 2:  # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif ftype == 3:  # Average
            for i in range(stride):
                left = line[i - channels] if i >= channels else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:  # Paeth
            for i in range(stride):
                a = line[i - channels] if i >= channels else 0
                b = prev[i]
                c = prev[i - channels] if i >= channels else 0
                line[i] = (line[i] + _paeth(a, b, c)) & 0xFF
        elif ftype != 0:
            raise ValueError(f"unknown PNG filter {ftype}")
        out[y * stride:(y + 1) * stride] = line
        prev = line
    if colour_type == 6:
        return width, height, bytes(out)
    rgba = bytearray(width * height * 4)
    for i in range(width * height):
        s = i * channels
        d = i * 4
        if colour_type == 2:
            rgba[d:d + 4] = out[s:s + 3] + b"\xff"
        elif colour_type == 0:
            g = out[s]
            rgba[d:d + 4] = bytes((g, g, g, 255))
        elif colour_type == 4:
            g, a = out[s], out[s + 1]
            rgba[d:d + 4] = bytes((g, g, g, a))
        elif colour_type == 3:
            idx = out[s]
            rgba[d:d + 3] = palette[idx * 3:idx * 3 + 3]
            rgba[d + 3] = trns[idx] if idx < len(trns) else 255
    return width, height, bytes(rgba)


def resize_area(rgba: bytes, w: int, h: int, tw: int, th: int) -> bytes:
    """Alpha-premultiplied area-average downscale of an RGBA buffer."""
    if (w, h) == (tw, th):
        return rgba
    out = bytearray(tw * th * 4)
    x_ratio = w / tw
    y_ratio = h / th
    for ty in range(th):
        y0 = ty * y_ratio
        y1 = (ty + 1) * y_ratio
        sy0 = int(y0)
        sy1 = min(h, int(y1) if y1 == int(y1) else int(y1) + 1)
        for tx in range(tw):
            x0 = tx * x_ratio
            x1 = (tx + 1) * x_ratio
            sx0 = int(x0)
            sx1 = min(w, int(x1) if x1 == int(x1) else int(x1) + 1)
            r = g = b = a = total = 0.0
            for sy in range(sy0, sy1):
                wy = min(y1, sy + 1) - max(y0, sy)
                if wy <= 0:
                    continue
                row = sy * w * 4
                for sx in range(sx0, sx1):
                    wx = min(x1, sx + 1) - max(x0, sx)
                    if wx <= 0:
                        continue
                    weight = wx * wy
                    i = row + sx * 4
                    alpha = rgba[i + 3]
                    r += rgba[i] * alpha * weight
                    g += rgba[i + 1] * alpha * weight
                    b += rgba[i + 2] * alpha * weight
                    a += alpha * weight
                    total += weight
            d = (ty * tw + tx) * 4
            if a > 0:
                out[d] = round(r / a)
                out[d + 1] = round(g / a)
                out[d + 2] = round(b / a)
                out[d + 3] = round(a / total)
    return bytes(out)


def flatten_on(rgba: bytes, rgb: tuple[int, int, int]) -> bytes:
    """Composite an RGBA buffer onto a solid RGB background; returns RGB."""
    out = bytearray(len(rgba) // 4 * 3)
    for i in range(0, len(rgba), 4):
        alpha = rgba[i + 3] / 255.0
        d = i // 4 * 3
        for c in range(3):
            out[d + c] = round(rgba[i + c] * alpha + rgb[c] * (1 - alpha))
    return bytes(out)


def _chunk(ctype: bytes, payload: bytes) -> bytes:
    return (struct.pack(">I", len(payload)) + ctype + payload
            + struct.pack(">I", zlib.crc32(ctype + payload) & 0xFFFFFFFF))


def encode_png(pixels: bytes, w: int, h: int, channels: int) -> bytes:
    """Encode 8-bit RGB/RGBA pixels as a PNG with per-row filter choice."""
    stride = w * channels
    raw = bytearray()
    prev = bytes(stride)
    for y in range(h):
        line = pixels[y * stride:(y + 1) * stride]
        candidates = []
        sub = bytearray(stride)
        up = bytearray(stride)
        pae = bytearray(stride)
        for i in range(stride):
            left = line[i - channels] if i >= channels else 0
            above = prev[i]
            upper_left = prev[i - channels] if i >= channels else 0
            sub[i] = (line[i] - left) & 0xFF
            up[i] = (line[i] - above) & 0xFF
            pae[i] = (line[i] - _paeth(left, above, upper_left)) & 0xFF
        for ftype, cand in ((0, line), (1, bytes(sub)), (2, bytes(up)), (4, bytes(pae))):
            score = sum(b if b < 128 else 256 - b for b in cand)
            candidates.append((score, ftype, cand))
        candidates.sort(key=lambda t: t[0])
        _score, ftype, cand = candidates[0]
        raw.append(ftype)
        raw.extend(cand)
        prev = line
    colour_type = 6 if channels == 4 else 2
    ihdr = struct.pack(">IIBBBBB", w, h, 8, colour_type, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr)
            + _chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + _chunk(b"IEND", b""))


def build_ico(png_by_size: dict[int, bytes]) -> bytes:
    """Assemble a .ico whose entries are PNG-compressed images."""
    sizes = sorted(png_by_size)
    header = struct.pack("<HHH", 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    entries = bytearray()
    blobs = bytearray()
    for size in sizes:
        blob = png_by_size[size]
        entries.extend(struct.pack(
            "<BBBBHHII",
            0 if size >= 256 else size, 0 if size >= 256 else size,
            0, 0, 1, 32, len(blob), offset))
        blobs.extend(blob)
        offset += len(blob)
    return header + bytes(entries) + bytes(blobs)


def generate_favicons(root: Path, destination: Path) -> list[str]:
    """Write the favicon set derived from root/logo.png into destination."""
    width, height, rgba = decode_png_rgba((root / "logo.png").read_bytes())

    def png(size: int) -> bytes:
        return encode_png(resize_area(rgba, width, height, size, size), size, size, 4)

    apple = encode_png(
        flatten_on(resize_area(rgba, width, height, 180, 180), APPLE_BG),
        180, 180, 3)
    files = {
        "favicon.ico": build_ico({16: png(16), 32: png(32), 48: png(48)}),
        "favicon-48x48.png": png(48),
        "apple-touch-icon.png": apple,
        "icon-192.png": png(192),
        "icon-512.png": png(512),
    }
    for name, blob in files.items():
        (destination / name).write_bytes(blob)
    return sorted(files)
