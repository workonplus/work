#!/usr/bin/env python3
"""WORK ON+ 아이콘(2026-11-21 07:35 사용자 확정: 표장 A 'W를 품은 원'에 + 를 단 판)을 저장소 안에서 만든다. 외부 서비스를 쓰지 않는다.
(그 전 판: 2026-11-20 22:25 표장 A, 이름 WORK ON. + 가 없고 W가 2칸 위에 있었다.)

모양(64칸 기준, 시안 원본 수치 그대로):
  어두운 앱 아이콘: 바탕 #22262B 둥근 네모(모서리 14) + 가운데 밝은 원(#F3F1EA, 반지름 22)
                    + 원 안 W 선(#22262B, 굵기 5, 끝·꺾임 둥글게) M19 27 l6 15 7-12 7 12 6-15
                    + 오른쪽 위 + (가운데가 원 테두리 위 (47.6,16.4), 팔 길이 5.3씩, 굵기 3.1, 끝 둥글게)
                      M47.6 11.1v10.6M42.3 16.4h10.6. 원 밖에 나온 부분은 밝은 색, 원 안에 겹친 부분은 어두운 색
                      (같은 + 를 밝은 색으로 그리고, 원으로 잘라(clipPath) 어두운 색으로 한 번 더 그린다).
  밝은 판(로고용):   색을 뒤집는다. 바탕 #F3F1EA, 원 #22262B, W #F3F1EA, + 원 밖 #22262B / 원 안 #F3F1EA
32px 이하(탭 아이콘 16·32, 사이드바 22px)에서는 같은 자리·같은 모양에서 선만 조금 굵게 한다(W 6, + 3.7).
원 크기는 그대로 둔다(+ 가운데가 원 테두리 위에 있어야 하므로). 글자가 없어 글꼴이 필요 없다.

    python3 scripts/app-icon/build-app-icons.py      # 아래 파일을 모두 다시 만듦
      app/app-icon.svg, favicon.svg(저장소 맨 위, 공유 페이지), app/brand/mark-light.svg(밝은 판), app/icons/*.png,
(폰 앱 아이콘은 2026-12-29부터 강아지 그림이라 build-phone-icons.py가 따로 만든다)

둥근 바탕은 16·32·48·192·512(any)에만 쓴다. 180(apple-touch-icon)과 maskable은 모서리까지 꽉 찬 네모다
(iOS·안드로이드가 직접 모양을 깎는다). maskable은 그림 전체를 가운데 쪽으로 0.9배 줄여 안전 영역(가운데 80% 원) 안에 둔다
(+ 끝까지 포함해 가운데에서 64칸의 약 38%).
PC 파일 올리기 도우미(WORK ON+ 파일 올리기) 아이콘 basket-pc/icon/basket-icon.svg도 같은 그림·같은 수치다(S69, 0.8.1부터). 이 표장을 바꾸면 그 SVG도 고치고 basket-pc/tools/make-icon.py를 돌린다.
옛 노동조합+ 아이콘(J10)은 나중 노조 공간 앱(노조+)을 위해 scripts/app-icon/nojoplus-j10.svg에 남겨 둔다.
"""
from pathlib import Path

from PIL import Image, ImageDraw

DARK = '#22262B'
LIGHT = '#F3F1EA'
RADIUS = 14
MASKABLE_SCALE = 0.9
W_POINTS = [(19, 27), (25, 42), (32, 30), (39, 42), (45, 27)]
W_D = 'M19 27l6 15 7-12 7 12 6-15'
R = 22  # 원 반지름(두 판 같음)
PLUS_C = (47.6, 16.4)  # + 가운데(원 테두리 위: 가운데에서 22.06)
PLUS_ARM = 5.3
PLUS_D = 'M47.6 11.1v10.6M42.3 16.4h10.6'
SIZES = {'full': (5, 3.1), 'tab': (6, 3.7)}  # (W 선 굵기, + 선 굵기)
CLIP_ID = 'workon-ring'
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
NAME = 'WORK ON+'


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def mark(cls, bg_circle, w_color):
    sw, pw = SIZES[cls]
    line = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
    return (f'<g class="{cls}"><circle cx="32" cy="32" r="{R}" fill="{bg_circle}"/>'
            f'<path d="{W_D}" {line} stroke="{w_color}" stroke-width="{sw}"/>'
            f'<path d="{PLUS_D}" {line} stroke="{bg_circle}" stroke-width="{pw:g}"/>'
            f'<path d="{PLUS_D}" {line} stroke="{w_color}" stroke-width="{pw:g}" clip-path="url(#{CLIP_ID})"/></g>')


def svg(label=NAME, tile=DARK, circle=LIGHT):
    """한 파일: 32px 이하로 그려질 때 SVG 안의 미디어 조건이 굵은 판(tab)으로 바꾼다. rsvg 등 미디어 조건을 모르는 그리기는 full.
    + 의 원 안 부분은 원 모양 clipPath로 잘라 W 색으로 다시 그린다."""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="{label}">'
            '<style>.tab{display:none}@media (max-width:32px){.full{display:none}.tab{display:inline}}</style>'
            f'<defs><clipPath id="{CLIP_ID}"><circle cx="32" cy="32" r="{R}"/></clipPath></defs>'
            f'<rect width="64" height="64" rx="{RADIUS}" fill="{tile}"/>'
            f'{mark("full", circle, tile)}{mark("tab", circle, tile)}</svg>\n')


def draw(size, maskable=False, square=False, tile=DARK, circle=LIGHT):
    cls = 'tab' if size <= 32 else 'full'
    sw, pw = SIZES[cls]
    s = MASKABLE_SCALE if maskable else 1.0
    k = 16
    big = size * k
    unit = big / 64

    def t(pt):  # 64칸 좌표 → 큰 그림 좌표(maskable은 한가운데 기준 축소)
        return ((32 + (pt[0] - 32) * s) * unit, (32 + (pt[1] - 32) * s) * unit)

    def stroke(d, pts, width, fill):
        d.line(pts, fill=fill, width=round(width), joint='curve')
        for x, y in pts:
            d.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=fill)

    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable or square:
        d.rectangle([0, 0, big, big], fill=hexrgb(tile))
    else:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=RADIUS * unit, fill=hexrgb(tile))
    cx, cy = t((32, 32))
    rr = R * s * unit
    d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=hexrgb(circle))
    stroke(d, [t(p) for p in W_POINTS], sw * s * unit, hexrgb(tile))
    px, py = PLUS_C
    arms = ([t((px, py - PLUS_ARM)), t((px, py + PLUS_ARM))], [t((px - PLUS_ARM, py)), t((px + PLUS_ARM, py))])
    pwid = pw * s * unit
    for arm in arms:  # + 전체를 원 색으로
        stroke(d, arm, pwid, hexrgb(circle))
    plus = Image.new('L', (big, big), 0)
    pd = ImageDraw.Draw(plus)
    for arm in arms:
        stroke(pd, arm, pwid, 255)
    ring = Image.new('L', (big, big), 0)
    ImageDraw.Draw(ring).ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=255)
    inside = Image.composite(plus, Image.new('L', (big, big), 0), ring)  # + 중 원 안 부분
    img.paste(Image.new('RGBA', (big, big), hexrgb(tile) + (255,)), (0, 0), inside)
    out = img.resize((size, size), Image.LANCZOS)
    if maskable or square:
        out = out.convert('RGB')
    return out


def main():
    app = REPO / 'app'
    (app / 'icons').mkdir(exist_ok=True)
    (app / 'app-icon.svg').write_text(svg(), encoding='utf-8')
    (REPO / 'favicon.svg').write_text(svg(), encoding='utf-8')
    (app / 'brand' / 'mark-light.svg').write_text(svg(tile=LIGHT, circle=DARK), encoding='utf-8')
    for size in (16, 32, 48, 192, 512):
        draw(size).save(app / 'icons' / f'app-icon-{size}.png', optimize=True)
    draw(180, square=True).save(app / 'icons' / 'app-icon-180.png', optimize=True)
    for size in (192, 512):
        draw(size, maskable=True).save(app / 'icons' / f'app-icon-maskable-{size}.png', optimize=True)


if __name__ == '__main__':
    main()
