"""Builds every BasketDrop icon from the dog picture app/icons/faces/00.png (BRAND-복둥닷컴, 사용자 결정 2026-12-29).

Run from anywhere:  python3 basket-pc/tools/make-icon.py      (needs only Pillow)

The picture is the default app icon: face 00 on ink #2B2F36 in a rounded square (corner 14/64, like the web app icon).
At 32 px and below the face is drawn a little larger so the eyes stay visible in the notification area.
Only two looks are added, because the tray needs them:
  badge  a small orange dot at the lower right: something is waiting to be sent
  dim    the whole picture turns dim grey: login needed (the orange dot keeps its colour)
When the picture changes, bump IconRefresh.Revision and run this script.

Writes (commit all of them):
  src/BasketDrop/app.ico                     program: exe, installer, Start menu, title bars, tray when all is well
  src/BasketDrop/tray-pending.ico            tray: signed in, something waiting (orange dot)
  src/BasketDrop/tray-signedout.ico          tray: login needed (dim grey)
  src/BasketDrop/tray-signedout-pending.ico  tray: login needed and something waiting (dim grey + orange dot)
  icon/png/basket-<size>.png                 every program size as PNG
  ../docs/design/basket-pc-icon-preview.png  preview sheet (1x and enlarged) for reviews
"""
import io
import pathlib
import struct

from PIL import Image, ImageDraw

BASE = pathlib.Path(__file__).resolve().parent.parent  # basket-pc/
FACE = BASE.parent / "app" / "icons" / "faces" / "00.png"
APP_SIZES = [16, 20, 24, 32, 40, 48, 64, 256]
TRAY_SIZES = [16, 20, 24, 32, 40, 48]  # notification area: 100% .. 300% scaling
SMALL_MAX = 32
SS = 8  # supersampling factor

INK = (0x2B, 0x2F, 0x36, 255)
DOT = (0xC9, 0x67, 0x3D, 255)
CORNER = 14 / 64
FACE_WIDTH, FACE_WIDTH_SMALL = 0.86, 0.96  # share of the square the face spans


def face():
    im = Image.open(FACE).convert("RGBA")
    return im.crop(im.getchannel("A").point(lambda a: 255 if a > 16 else 0).getbbox())


def draw(px, badge=False, dim=False):
    n = px * SS
    im = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle([0, 0, n - 1, n - 1], radius=CORNER * n, fill=INK)
    dog = face()
    w = round(n * (FACE_WIDTH_SMALL if px <= SMALL_MAX else FACE_WIDTH))
    dog = dog.resize((w, round(w * dog.height / dog.width)), Image.LANCZOS)
    im.alpha_composite(dog, ((n - dog.width) // 2, (n - dog.height) // 2))
    if dim:  # grey, and pulled toward the middle so it reads as "off"
        alpha = im.getchannel("A")
        grey = im.convert("L").point(lambda v: round(118 + v * 0.42))
        im = Image.merge("RGBA", (grey, grey, grey, alpha))
    if badge:
        d, k = ImageDraw.Draw(im), n / 64
        for r, fill in ((11.5, INK), (8.5, DOT)):
            d.ellipse([(52.5 - r) * k, (52.5 - r) * k, (52.5 + r) * k, (52.5 + r) * k], fill=fill)
    return im.resize((px, px), Image.LANCZOS)


def dib(im):  # 32-bit BMP entry (no file header), bottom-up BGRA + empty AND mask
    w, h = im.size
    p = im.load()
    rows = bytearray()
    for y in range(h - 1, -1, -1):
        for x in range(w):
            r, g, b, a = p[x, y]
            rows += bytes((b, g, r, a))
    mask_row = ((w + 31) // 32) * 4
    return struct.pack("<IiiHHIIiiII", 40, w, h * 2, 1, 32, 0, len(rows), 0, 0, 0, 0) + bytes(rows) + bytes(mask_row * h)


def write_ico(dest, sizes, **look):
    entries = []
    for s in sizes:
        im = draw(s, **look)
        if s >= 256:
            buf = io.BytesIO()
            im.save(buf, "PNG")
            entries.append((s, buf.getvalue()))
        else:
            entries.append((s, dib(im)))
    out = struct.pack("<HHH", 0, 1, len(entries))
    off = 6 + 16 * len(entries)
    for s, data in entries:
        out += struct.pack("<BBBBHHII", 0 if s >= 256 else s, 0 if s >= 256 else s, 0, 0, 1, 32, len(data), off)
        off += len(data)
    for _, data in entries:
        out += data
    dest.write_bytes(out)
    print(dest.relative_to(BASE.parent), len(out), "bytes")


def preview(dest):
    looks = [("기본", {}), ("대기 있음", {"badge": True}), ("로그인 필요", {"dim": True}), ("둘 다", {"badge": True, "dim": True})]
    sizes = [16, 20, 24, 32, 48]
    zoom = 4
    cell = 48 * zoom + 16
    sheet = Image.new("RGBA", (16 + len(sizes) * cell + 256 + 16, 16 + len(looks) * (cell + 72)), (104, 112, 126, 255))
    y = 16
    for _, look in looks:
        x = 16
        for s in sizes:
            im = draw(s, **look)
            sheet.alpha_composite(im, (x, y))  # real size
            big = im.resize((s * zoom, s * zoom), Image.NEAREST)  # enlarged, pixels visible
            sheet.alpha_composite(big, (x, y + 56))
            x += cell
        big = draw(256, **look) if look == {} else None
        if big is not None:
            sheet.alpha_composite(big, (x, y))
        y += cell + 72
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest)
    print(dest.relative_to(BASE.parent))


if __name__ == "__main__":
    src = BASE / "src" / "BasketDrop"
    write_ico(src / "app.ico", APP_SIZES)
    write_ico(src / "tray-pending.ico", TRAY_SIZES, badge=True)
    write_ico(src / "tray-signedout.ico", TRAY_SIZES, dim=True)
    write_ico(src / "tray-signedout-pending.ico", TRAY_SIZES, badge=True, dim=True)
    png = BASE / "icon" / "png"
    png.mkdir(parents=True, exist_ok=True)
    for s in APP_SIZES:
        draw(s).save(png / f"basket-{s}.png")
    preview(BASE.parent / "docs" / "design" / "basket-pc-icon-preview.png")
