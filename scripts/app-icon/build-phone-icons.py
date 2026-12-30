#!/usr/bin/env python3
"""폰 앱 아이콘(BRAND-복둥닷컴, 2026-12-29 사용자 결정: 강아지 그림 일곱 × 바탕색)을 저장소 안에서 만든다. 외부 서비스를 쓰지 않는다.

    python3 scripts/app-icon/build-phone-icons.py      # 아래 파일을 모두 다시 만듦(손으로 고치지 않는다)

원본: app/icons/faces/00~06.png(432×432. 02만 크림 바탕이 그려져 있어 선만 떠낸다).
만드는 것(android-app/app/src/main/):
  res/drawable-xxxhdpi/icon_face_NN.webp   앞 그림(색마다 복사하지 않고 그림 하나를 모든 바탕색이 함께 쓴다)
  res/drawable-xxxhdpi/icon_mono_NN.webp   테마 아이콘(안드로이드 13+)용 한 색 그림: 얼굴은 채우고 눈·코·어두운 선은 비움
  res/drawable-anydpi/icon_NN_색.xml       적응형 아이콘(바탕색 + 앞 그림 + 한 색)
  res/drawable-anydpi/app_icon.xml         기본 아이콘(그림 00 · 먹색)
  res/values/icon_colors.xml               바탕색
  AndroidManifest.xml의 '아이콘 별칭' 사이  조합마다 activity-alias 하나(기본 하나만 켬)
조합 표는 app/src/main/java/kr/or/kptu/work/AppIconRules.kt와 같다(AppIconRulesTest가 매니페스트와 맞춰 본다).

앞 그림은 108dp 판의 가운데 66dp 원(안전 영역) 안에 든다: 어느 폰이 어떤 모양으로 깎아도 잘리지 않는다.
"""
import math
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
FACES = REPO / 'app' / 'icons' / 'faces'
MAIN = REPO / 'android-app' / 'app' / 'src' / 'main'
RES = MAIN / 'res'

COLORS = {'ink': '#2B2F36', 'green': '#6D8D66', 'khaki': '#5E6240', 'ochre': '#A07C45', 'chestnut': '#5B4030'}
# 그림마다 제 바탕(own). 00의 제 바탕은 green과 같은 색이라 따로 만들지 않는다. 02는 크림 하나뿐이다.
OWN = {'01': '#1E3B2A', '02': '#FEF2E0', '03': '#101D37', '04': '#4F6F96', '05': '#2A2B31', '06': '#AF5F50'}
DEFAULT = ('00', 'ink')
CREAM = '02'

SIZE = 432           # 108dp × 4(xxxhdpi)
SAFE = 33 * 4 - 1    # 안전 영역 반지름(66dp 원)에서 1px 안쪽
START, END = '<!-- 아이콘 별칭 시작', '<!-- 아이콘 별칭 끝 -->'


def combos():
    for face in ('00', '01', '02', '03', '04', '05', '06'):
        if face == CREAM:
            yield face, 'own'
            continue
        if face in OWN:
            yield face, 'own'
        for bg in COLORS:
            yield face, bg


def lum(r, g, b):
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ramp(v, lo, hi):
    return max(0.0, min(1.0, (v - lo) / (hi - lo)))


def lines_only(img):
    """크림 바탕에 그린 선 그림(02)에서 선만: 바탕보다 어두운 만큼을 비치는 정도로 바꾼다(크림 위에 다시 놓으면 원래와 같다)."""
    ink = (28, 26, 24)
    base, dark = lum(253, 241, 224) - 6, lum(*ink)
    out = Image.new('RGBA', img.size)
    out.putdata([ink + (round(255 * ramp(base - lum(*p[:3]), 0, base - dark)),) for p in img.get_flattened_data()])
    return out


def reach(img):
    """가운데에서 가장 먼 보이는 점까지의 거리."""
    a, c = img.getchannel('A').load(), (img.width - 1) / 2
    return max(math.hypot(x - c, y - c) for y in range(img.height) for x in range(img.width) if a[x, y] > 16)


def layer(img):
    """안전 영역 안에 들게 줄여 432 판 가운데에 놓는다."""
    side = int(SIZE * SAFE / reach(img)) // 2 * 2
    small = img.resize((side, side), Image.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(small, ((SIZE - side) // 2, (SIZE - side) // 2))
    return out


def one_colour(img, face):
    """한 색 그림: 비치는 정도만 쓴다. 02는 선 그대로, 그 밖은 얼굴을 채우고 어두운 곳(눈·코·선)을 비운다."""
    out = Image.new('RGBA', img.size)
    out.putdata([(255, 255, 255, p[3] if face == CREAM else round(p[3] * ramp(lum(*p[:3]), 70, 130))) for p in img.get_flattened_data()])
    return out


def icon_name(face, bg):
    return f'icon_{face}_{bg}'


def alias_name(face, bg):
    return f'Icon{face}{bg.capitalize()}'


def icon_xml(face, bg):
    return ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- scripts/app-icon/build-phone-icons.py가 만든다. 손으로 고치지 않는다. -->\n'
            '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            f'    <background android:drawable="@color/{color_name(face, bg)}"/>\n'
            f'    <foreground android:drawable="@drawable/icon_face_{face}"/>\n'
            f'    <monochrome android:drawable="@drawable/icon_mono_{face}"/>\n'
            '</adaptive-icon>\n')


def color_name(face, bg):
    return f'icon_bg_{face}' if bg == 'own' else f'icon_bg_{bg}'


def colors_xml():
    rows = [(f'icon_bg_{k}', v) for k, v in COLORS.items()] + [(f'icon_bg_{k}', v) for k, v in OWN.items()]
    return ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- 폰 앱 아이콘 바탕색(밤 모드에도 같은 색). scripts/app-icon/build-phone-icons.py가 만든다. -->\n<resources>\n'
            + ''.join(f'    <color name="{n}">{v}</color>\n' for n, v in rows) + '</resources>\n')


def aliases_xml():
    out = [f'{START}(scripts/app-icon/build-phone-icons.py가 만든다. 손으로 고치지 않는다): 폰 첫 화면 아이콘. 조합마다 이름 하나, 하나만 켠다(AppIcon). 처음에는 그림 00 · 먹색. -->']
    for face, bg in combos():
        default = (face, bg) == DEFAULT
        icon = 'app_icon' if default else icon_name(face, bg)
        out.append('\n'.join([
            '        <activity-alias',
            f'            android:name=".{alias_name(face, bg)}"',
            '            android:targetActivity=".LaunchActivity"',
            '            android:exported="true"',
            f'            android:enabled="{"true" if default else "false"}"',
            f'            android:icon="@drawable/{icon}"',
            f'            android:roundIcon="@drawable/{icon}">',
            '            <intent-filter>',
            '                <action android:name="android.intent.action.MAIN" />',
            '                <category android:name="android.intent.category.LAUNCHER" />',
            '            </intent-filter>',
            '        </activity-alias>']))
    out.append('        ' + END)
    return '\n'.join(out)


def main():
    big, any_ = RES / 'drawable-xxxhdpi', RES / 'drawable-anydpi'
    big.mkdir(exist_ok=True)
    for face in sorted({f for f, _ in combos()}):
        img = Image.open(FACES / f'{face}.png').convert('RGBA')
        front = layer(lines_only(img) if face == CREAM else img)
        front.save(big / f'icon_face_{face}.webp', quality=92, method=6)
        one_colour(front, face).save(big / f'icon_mono_{face}.webp', quality=92, method=6)
    for face, bg in combos():
        name = 'app_icon' if (face, bg) == DEFAULT else icon_name(face, bg)
        (any_ / f'{name}.xml').write_text(icon_xml(face, bg), encoding='utf-8')
    (RES / 'values' / 'icon_colors.xml').write_text(colors_xml(), encoding='utf-8')
    path = MAIN / 'AndroidManifest.xml'
    text = path.read_text(encoding='utf-8')
    a, b = text.index(START), text.index(END) + len(END)
    path.write_text(text[:a] + aliases_xml() + text[b:], encoding='utf-8')


if __name__ == '__main__':
    main()
