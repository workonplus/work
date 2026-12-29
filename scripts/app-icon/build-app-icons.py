#!/usr/bin/env python3
"""복둥닷컴 앱 아이콘(2026-12-29 사용자 결정 BRAND-복둥닷컴: 강아지 그림 00 + 먹색 바탕)을 저장소 안에서 만든다. 외부 서비스를 쓰지 않는다.

모양:
  바탕 먹색 #2b2f36 둥근 네모(64칸 기준 모서리 14, 앞 아이콘과 같은 비율) + 가운데 강아지 얼굴(칸 폭의 86%).
  32px 이하(탭 아이콘 16·32, 머리줄 20px)에서는 얼굴만 칸 폭의 96%로 키워 또렷하게 한다.
원본 그림: app/icons/faces/00~06.png(432×432 투명, 02만 크림 바탕이 그려져 있음). SVG 아이콘은 00을 색 면으로 옮긴 scripts/app-icon/face-00.svg를 쓴다
(PNG를 품으면 첫 화면이 무거워진다. 00을 바꾸면 trace-face-00.py를 먼저 돌린다).

    python3 scripts/app-icon/build-app-icons.py      # 아래 파일을 모두 다시 만듦
      app/app-icon.svg, favicon.svg(저장소 맨 위, 공유·블로그 페이지), app/icons/app-icon-*.png,
      app/icons/faces/<번호>-128.png(고르는 칸·탭 아이콘에 쓰는 작은 그림: 바탕 없이 얼굴 자리·크기까지 맞춘 것. 바탕색은 app/app-icon.js가 깐다)

둥근 바탕은 16·32·48·192·512(any)에만 쓴다. 180(apple-touch-icon)과 maskable은 모서리까지 꽉 찬 네모다(폰이 직접 모양을 깎는다).
maskable은 얼굴 전체가 안전 영역(가운데 80% 원) 안에 들게 줄인다.
폰 앱(android-app)·PC 파일 올리기 도우미(basket-pc) 아이콘은 여기서 만들지 않는다(그 폴더에서 따로).
옛 노동조합+ 아이콘(J10)은 나중 노조 공간 앱(노조+)을 위해 nojoplus-j10.svg에 남겨 둔다. 옛 W 표장 그리기는 git 기록에 있다.
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw

INK = '#2b2f36'
RADIUS = 14 / 64
FACE = 0.86         # 얼굴 폭 ÷ 칸 폭
FACE_SMALL = 0.96   # 32px 이하
SAFE = 0.395        # maskable: 가운데에서 얼굴 끝까지 ÷ 칸 폭(안전 영역 0.4 안)
PICKED = 0.95       # 고르는 그림 01·03~06의 얼굴 폭(00은 FACE, 02는 그림 그대로 꽉 참)
SMALL = 128
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
FACES = REPO / 'app' / 'icons' / 'faces'
FACES_FILE = REPO / 'app' / 'brand' / 'faces.mjs'


def app_name():
    """앱 이름은 app/brand/faces.mjs NAME 한 줄에서만 읽는다."""
    return re.search(r"^export const NAME = '([^']+)';", FACES_FILE.read_text(encoding='utf-8'), re.M)[1]


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def face(n):
    return Image.open(FACES / f'{n}.png').convert('RGBA')


def solid(img):
    """얼굴이 차지하는 네모(반투명 가장자리 제외)와 그 가운데에서 가장 먼 거리."""
    mask = img.getchannel('A').point(lambda v: 255 if v > 127 else 0)
    x0, y0, x1, y1 = mask.getbbox()
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    px = mask.load()
    far = max(((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2) ** .5 for y in range(y0, y1) for x in range(x0, x1) if px[x, y])
    return (x0, y0, x1, y1), (cx, cy), far


def placed(img, size, scale, centre):
    """img를 scale배 해서 그 centre가 size 칸 한가운데에 오게 놓은 투명 그림."""
    k = 4
    big = Image.new('RGBA', (size * k, size * k), (0, 0, 0, 0))
    s = scale * k
    small = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    big.paste(small, (round(size * k / 2 - centre[0] * s), round(size * k / 2 - centre[1] * s)))
    return big.resize((size, size), Image.LANCZOS)


def tile(size, square):
    k = 8
    img = Image.new('RGBA', (size * k, size * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if square:
        d.rectangle([0, 0, size * k, size * k], fill=rgb(INK))
    else:
        d.rounded_rectangle([0, 0, size * k - 1, size * k - 1], radius=RADIUS * size * k, fill=rgb(INK))
    return img.resize((size, size), Image.LANCZOS)


def draw(size, square=False, maskable=False):
    img = face('00')
    (x0, _, x1, _), centre, far = solid(img)
    scale = SAFE * size / far if maskable else (FACE_SMALL if size <= 32 else FACE) * size / (x1 - x0)
    out = tile(size, square or maskable)
    out.alpha_composite(placed(img, size, scale, centre))
    return out.convert('RGB') if square or maskable else out


def picked(n):
    """고르는 그림(바탕 없음). 02는 크림 바탕까지 그림이라 그대로 줄인다."""
    img = face(n)
    if n == '02':
        return img.convert('RGB').resize((SMALL, SMALL), Image.LANCZOS)
    (x0, _, x1, _), centre, _ = solid(img)
    return placed(img, SMALL, (FACE if n == '00' else PICKED) * SMALL / (x1 - x0), centre)


def svg():
    """한 파일: 32px 이하로 그려질 때 SVG 안의 미디어 조건이 얼굴만 키운다. 미디어 조건을 모르는 그리기(rsvg 등)는 보통 크기."""
    body = re.search(r'<svg[^>]*>(.*)</svg>', (HERE / 'face-00.svg').read_text(encoding='utf-8'), re.S)[1]
    (x0, _, x1, _), (cx, cy), _ = solid(face('00'))
    s = FACE * 64 / (x1 - x0)
    grow = FACE_SMALL / FACE
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="{app_name()}">'
            f'<style>@media (max-width:32px){{.face{{transform:translate(32px,32px) scale({grow:.3f}) translate(-32px,-32px)}}}}</style>'
            f'<rect width="64" height="64" rx="14" fill="{INK}"/>'
            f'<g class="face"><g transform="translate({32 - cx * s:.3f} {32 - cy * s:.3f}) scale({s:.5f})">{body}</g></g></svg>\n')


def save(img, path):
    if img.width == SMALL and path.parent == FACES:
        method = Image.Quantize.FASTOCTREE if img.mode == 'RGBA' else Image.Quantize.MEDIANCUT
        img = img.quantize(128 if img.mode == 'RGBA' else 32, method=method, dither=Image.Dither.NONE)
    img.save(path, optimize=True)


def main():
    app = REPO / 'app'
    for target in (app / 'app-icon.svg', REPO / 'favicon.svg'):
        target.write_text(svg(), encoding='utf-8')
    for size in (16, 32, 48, 192, 512):
        save(draw(size), app / 'icons' / f'app-icon-{size}.png')
    save(draw(180, square=True), app / 'icons' / 'app-icon-180.png')
    for size in (192, 512):
        save(draw(size, maskable=True), app / 'icons' / f'app-icon-maskable-{size}.png')
    for n in ('00', '01', '02', '03', '04', '05', '06'):
        save(picked(n), FACES / f'{n}-{SMALL}.png')


if __name__ == '__main__':
    main()
