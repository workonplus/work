#!/usr/bin/env python3
"""PHOTO-찾는말 ② PV2: 빌드한 APK 안의 사진 뜻 모델 파일을 본다.

- github 판: assets/photo-clip/ 아래 lock.json의 파일이 모두 있고, 압축 없이(STORED — 앱이 메모리 지도로 바로 연다) lock.json 크기·지문과 같다.
  라이선스 글(LICENSE-*.txt)과 낱말 사전(ko-dict.tsv)도 들어 있다.
- play 판: 폰 사진 보기가 없는 판이라 assets/photo-clip/이 하나도 없다(앱 크기).
쓰는 법: python3 -I android-app/scripts/check-photo-clip-apk.py --github <github apk> --play <play apk>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCK = ROOT / 'android-app' / 'app' / 'src' / 'github' / 'assets' / 'photo-clip' / 'lock.json'
FACE_LOCK = ROOT / 'android-app' / 'app' / 'src' / 'github' / 'assets' / 'photo-face' / 'lock.json'


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--github', required=True)
    ap.add_argument('--play', required=True)
    a = ap.parse_args(argv)
    lock = json.loads(LOCK.read_text(encoding='utf-8'))
    bad = []
    with zipfile.ZipFile(a.github) as z:
        names = set(z.namelist())
        for n, spec in lock['files'].items():
            key = f'assets/photo-clip/{n}'
            if key not in names:
                bad.append(f'github 판에 {key} 없음')
                continue
            info = z.getinfo(key)
            if n.endswith(('.onnx', '.f16')) and info.compress_type != zipfile.ZIP_STORED:
                bad.append(f'{key} 압축됨(압축 없이 넣어야 함)')
            h = hashlib.sha256()
            with z.open(key) as f:
                for b in iter(lambda: f.read(1 << 20), b''):
                    h.update(b)
            if info.file_size != spec['bytes'] or h.hexdigest() != spec['sha256']:
                bad.append(f'{key} 크기·지문이 lock.json과 다름')
        for key in ('assets/photo-clip/lock.json', 'assets/photo-clip/LICENSE-siglip2.txt',
                    'assets/photo-clip/LICENSE-onnxruntime.txt', 'assets/ko-dict.tsv', 'assets/ko-dict-off.tsv', 'assets/photo-clip/face-words.json'):
            if key not in names:
                bad.append(f'github 판에 {key} 없음')
        # PHOTO-사람 ① 시험판: 얼굴 숫자값 모델도 lock.json 파일이 압축 없이 같은 지문으로(files가 비면 lock.json만).
        face = json.loads(FACE_LOCK.read_text(encoding='utf-8'))
        if 'assets/photo-face/lock.json' not in names:
            bad.append('github 판에 assets/photo-face/lock.json 없음')
        for n, spec in face['files'].items():
            key = f'assets/photo-face/{n}'
            if key not in names:
                bad.append(f'github 판에 {key} 없음')
                continue
            info = z.getinfo(key)
            if n.endswith('.onnx') and info.compress_type != zipfile.ZIP_STORED:
                bad.append(f'{key} 압축됨(압축 없이 넣어야 함)')
            h = hashlib.sha256(z.read(key)).hexdigest()
            if info.file_size != spec['bytes'] or h != spec['sha256']:
                bad.append(f'{key} 크기·지문이 lock.json과 다름')
        print(f'github 판 APK {Path(a.github).stat().st_size // 2**20}MB (bytes {Path(a.github).stat().st_size})')
    with zipfile.ZipFile(a.play) as z:
        extra = [n for n in z.namelist() if n.startswith(('assets/photo-clip/', 'assets/photo-face/'))]
        if extra:
            bad.append(f'play 판에 사진 뜻 모델 파일이 있음: {extra[:3]}')
        print(f'play 판 APK {Path(a.play).stat().st_size // 2**20}MB (bytes {Path(a.play).stat().st_size})')
    for b in bad:
        print(b)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
