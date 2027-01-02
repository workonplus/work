#!/usr/bin/env python3
"""얼굴 자리를 잘라 안경·모자 같은 낱말을 붙일 때의 정확도 재기(설계 docs/design/photo-clip-words.md 17절).

앱에 넣은 것과 같은 모델로 공개 사진의 얼굴 자리를 본다. 정답: LVIS v1(COCO 사진)과 Open Images 검증·시험 묶음(사람이 그린 네모·확인한 표시).
두 길을 견준다: ① 사전 낱말 점수에 낱말마다 문턱 ② 얼굴 자리 숫자 묶음에 낱말마다 직선 판정(로지스틱 회귀 768칸).
문턱을 고른 사진과 재는 사진을 나누고(사진 번호 해시로 다섯 묶음), 한쪽 묶음으로 배워 다른 쪽에서도 잰다.
나이·성별·인종·감정·건강을 짐작하는 낱말은 재지도 넣지도 않는다. 사용자 사진·작업공간 자료는 쓰지 않는다.
"""
import argparse
import base64
import csv
import hashlib
import io
import json
import sys
import time
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import fetch, load_dict, log, prep  # noqa: E402
from measure import get, load_model  # noqa: E402

OI = 'https://storage.googleapis.com/openimages/v5/'
OI_IMG = 'https://open-images-dataset.s3.amazonaws.com'
LVIS = 'https://dl.fbaipublicfiles.com/LVIS/lvis_v1_{}.json.zip'
COCO_ANN = 'http://images.cocodataset.org/annotations/annotations_trainval2017.zip'
# 자르기: 한 변 = 얼굴 네모 긴 변 × K, 가운데는 얼굴 네모 긴 변 × UP만큼 위로(모자). 폰 PhotoFaceWordsRules.cut과 같은 셈.
KS = (1.6, 2.4)
UP = 0.15
MIN_SIDE = 30
MIN_RATIO = 0.05
# 낱말: where = eye(얼굴 안)·head(얼굴과 그 위)·chin(얼굴과 턱 아래). main = '없음'이 확인돼야 하는 분류, also = 같은 것으로 치는 분류.
TARGETS = {
    '안경': dict(where='eye', words=('안경', '안경 쓴 사람'), lvis=('spectacles',), oi=('Glasses',)),
    '선글라스': dict(where='eye', words=('선글라스',), lvis=('sunglasses',), oi=('Sunglasses',)),
    '고글': dict(where='head', words=('고글', '물안경'), lvis=('goggles',), oi=('Goggles',)),
    '모자': dict(where='head', words=('모자', '모자 쓴 사람'), lvis=('hat', 'baseball_cap', 'beanie', 'beret', 'bonnet', 'cowboy_hat', 'sombrero', 'straw_hat', 'sunhat', 'cap_(headwear)'), oi=('Hat', 'Cowboy hat', 'Fedora', 'Sun hat', 'Sombrero')),
    '야구모자': dict(where='head', words=('야구모자',), lvis=('baseball_cap',), oi=()),
    '비니': dict(where='head', words=('비니', '털모자'), lvis=('beanie',), oi=()),
    '챙모자': dict(where='head', words=('챙모자', '밀짚모자', '벙거지'), lvis=('cowboy_hat', 'sombrero', 'straw_hat', 'sunhat'), oi=('Sun hat', 'Cowboy hat', 'Sombrero')),
    '헬멧': dict(where='head', words=('헬멧',), lvis=('helmet', 'football_helmet', 'crash_helmet'), oi=('Helmet', 'Bicycle helmet', 'Football helmet')),
    '마스크': dict(where='eye', words=('마스크', '마스크 쓴 사람'), lvis=('mask',), oi=()),
    '수염': dict(where='chin', words=('수염',), lvis=(), oi=('Human beard',)),
    '두건': dict(where='head', words=('두건',), lvis=('bandanna', 'headscarf', 'turban'), oi=()),
    '왕관': dict(where='head', words=('왕관',), lvis=('crown', 'tiara'), oi=('Crown', 'Tiara')),
    '헤드폰': dict(where='head', words=('헤드폰', '헤드셋'), lvis=('headset', 'earphone'), oi=('Headphones',)),
    '머리띠': dict(where='head', words=('머리띠',), lvis=('headband',), oi=()),
    '수영 모자': dict(where='head', words=('수영 모자',), lvis=(), oi=('Swim cap',)),
    '면사포': dict(where='head', words=('면사포',), lvis=('veil',), oi=()),
}


def order(key):
    return hashlib.md5(str(key).encode()).hexdigest()


def cut(face, k, w, h):
    """얼굴 네모(왼쪽, 위, 폭, 높이) → 자를 정사각형(사진 안으로 밀어 넣는다)."""
    long = max(face[2], face[3])
    side = min(round(long * k), w, h)
    cx, cy = face[0] + face[2] / 2, face[1] + face[3] / 2 - long * UP
    left = min(max(round(cx - side / 2), 0), w - side)
    top = min(max(round(cy - side / 2), 0), h - side)
    return left, top, left + side, top + side


def worn(face, item, where):
    """물건 네모가 이 얼굴에 걸렸나. True / False / None(닿지만 모름)."""
    x, y, w, h = face
    ix, iy, iw, ih = item
    cx, cy = ix + iw / 2, iy + ih / 2
    up, down = {'eye': (0.1, 0.1), 'head': (0.9, 0.1), 'chin': (0.0, 0.35)}[where]
    if x - 0.1 * w <= cx <= x + 1.1 * w and y - up * h <= cy <= y + (1 + down) * h and 0.25 * w <= iw <= 3 * w:
        return True
    touch = ix < x + 1.2 * w and ix + iw > x - 0.2 * w and iy < y + 1.2 * h and iy + ih > y - 0.9 * h
    return None if touch else False


def label(face, items, known, where):
    """items = 이 낱말로 치는 물건 네모, known = 없으면 정말 없다고 확인된 사진인가."""
    got = [worn(face, b, where) for b in items]
    if True in got:
        return 1
    return 0 if known and None not in got else None


def lvis_photos(work):
    """COCO 사진의 얼굴(눈·귀 자리로 어림한 네모)과 LVIS 정답."""
    import numpy as np
    z = zipfile.ZipFile(get(COCO_ANN, work / 'coco.zip'))
    faces = defaultdict(list)
    for part in ('val2017', 'train2017'):
        for a in json.loads(z.read(f'annotations/person_keypoints_{part}.json'))['annotations']:
            k = np.array(a['keypoints']).reshape(-1, 3)
            if a['iscrowd'] or not (k[0, 2] and k[1, 2] and k[2, 2]):
                continue
            eye = float(np.linalg.norm(k[1, :2] - k[2, :2]))
            ears = float(np.linalg.norm(k[3, :2] - k[4, :2])) if k[3, 2] and k[4, 2] else 0
            w = max(2.3 * eye, 0.95 * ears)
            if w < MIN_SIDE or eye < 0.25 * w:
                continue
            cx = float(k[:3, 0].mean())
            cy = float(k[1:3, 1].mean()) + 0.28 * w
            faces[a['image_id']].append((cx - w / 2, cy - w / 2, w, w))
    del z
    out = {}
    for part in ('val', 'train'):
        zz = zipfile.ZipFile(get(LVIS.format(part), work / f'lvis-{part}.zip'))
        d = json.loads(zz.read(next(n for n in zz.namelist() if n.endswith('.json'))))
        cid = {c['name']: c['id'] for c in d['categories']}
        for t, s in TARGETS.items():
            lost = [n for n in s['lvis'] if n not in cid]
            if lost and part == 'val':
                log(f'LVIS에 없는 분류 {t}: {lost}')
        want = {cid[n] for s in TARGETS.values() for n in s['lvis'] if n in cid}
        boxes = defaultdict(lambda: defaultdict(list))
        for a in d['annotations']:
            if a['category_id'] in want and a['image_id'] in faces:
                boxes[a['image_id']][a['category_id']].append(a['bbox'])
        for i in d['images']:
            if i['id'] not in faces:
                continue
            neg, bad, have = set(i['neg_category_ids']), set(i['not_exhaustive_category_ids']), boxes[i['id']]
            fs = [f for f in faces[i['id']] if f[2] >= MIN_RATIO * i['width']]
            marks = []
            for f in fs:
                m = {}
                for t, s in TARGETS.items():
                    ids = [cid[n] for n in s['lvis'] if n in cid]
                    if not ids:
                        continue
                    items = [b for c in ids for b in have.get(c, ())]
                    known = ids[0] in neg or (ids[0] in have and ids[0] not in bad)
                    v = label(f, items, known, s['where'])
                    if v is not None:
                        m[t] = v
                marks.append(m)
            if any(marks):
                out[f"c{i['id']}"] = (i['coco_url'], fs, marks, i['width'])
        del d
    return out


def oi_photos(work):
    """Open Images 검증·시험 묶음: 사람이 그린 얼굴 네모와 물건 네모(네모는 0~1이라 크기는 사진을 받은 뒤 곱한다)."""
    names = {r[1]: r[0] for r in csv.reader(get(OI + 'class-descriptions-boxable.csv', work / 'oi-names.csv').open(encoding='utf-8'))}
    for t, s in TARGETS.items():
        lost = [n for n in s['oi'] if n not in names]
        if lost:
            log(f'Open Images에 없는 분류 {t}: {lost}')
    want = {names[n] for s in TARGETS.values() for n in s['oi'] if n in names}
    face = names['Human face']
    out = {}
    for part in ('validation', 'test'):
        seen = defaultdict(dict)
        for r in csv.DictReader(get(f'{OI}{part}-annotations-human-imagelabels-boxable.csv', work / 'oi-l.csv').open()):
            if r['LabelName'] in want:
                seen[r['ImageID']][r['LabelName']] = float(r['Confidence']) > 0
        faces, items, group = defaultdict(list), defaultdict(lambda: defaultdict(list)), defaultdict(set)
        for r in csv.DictReader(get(f'{OI}{part}-annotations-bbox.csv', work / 'oi-b.csv').open()):
            n = r['LabelName']
            if n != face and n not in want:
                continue
            x0, x1, y0, y1 = (float(r[k]) for k in ('XMin', 'XMax', 'YMin', 'YMax'))
            if r['IsGroupOf'] == '1':
                group[r['ImageID']].add(n)
            elif n != face:
                items[r['ImageID']][n].append((x0, y0, x1 - x0, y1 - y0))
            elif r['IsDepiction'] != '1' and x1 - x0 >= MIN_RATIO:
                faces[r['ImageID']].append((x0, y0, x1 - x0, y1 - y0))
        for iid, fs in faces.items():
            marks = []
            for f in fs:
                m = {}
                for t, s in TARGETS.items():
                    ids = [names[n] for n in s['oi'] if n in names]
                    if not ids:
                        continue
                    boxes = [b for c in ids for b in items[iid].get(c, ())]
                    known = ids[0] in seen[iid] and not any(c in group[iid] for c in ids)
                    v = label(f, boxes, known, s['where'])
                    if v is not None:
                        m[t] = v
                marks.append(m)
            if any(marks):
                out[f'o{iid}'] = (f'{OI_IMG}/{part}/{iid}.jpg', fs, marks, 0)
    return out


def choose(photos, pos, neg, per_photo=3):
    """낱말마다 있는 얼굴 pos개·없다고 확인된 얼굴 neg개까지. 사진당 얼굴은 큰 것부터 3개."""
    have = {t: [0, 0] for t in TARGETS}
    take = {}
    keys = sorted(photos, key=order)
    faces = {k: sorted(range(len(photos[k][1])), key=lambda i: -photos[k][1][i][2])[:per_photo] for k in keys}
    for want in (1, 0):
        for t in sorted(TARGETS, key=lambda t: sum(photos[k][2][i].get(t) == 1 for k in keys for i in faces[k])):
            for k in keys:
                if have[t][1 - want] >= (pos if want else neg):
                    break
                for i in faces[k]:
                    if (k, i) not in take and photos[k][2][i].get(t) == want:
                        take[(k, i)] = True
                        for u, v in photos[k][2][i].items():
                            have[u][1 - v] += 1
    return sorted(take), have


def sig(x):
    import numpy as np
    return 1 / (1 + np.exp(-np.clip(x, -40, 40)))


def fit(X, y, l2=1.0):
    """직선 판정(치우침 포함, 뉴턴 방법). X는 길이 1 숫자 묶음 × 10."""
    import numpy as np
    A = np.hstack([X * 10, np.ones((len(X), 1))]).astype(np.float64)
    w = np.zeros(A.shape[1])
    R = np.eye(A.shape[1]) * l2
    R[-1, -1] = 1e-4
    for _ in range(12):
        p = sig(A @ w)
        step = np.linalg.solve((A * (p * (1 - p))[:, None]).T @ A + R, A.T @ (p - y) + R @ w)
        w -= step
        if np.abs(step).max() < 1e-4:
            break
    return w


def score(X, w):
    import numpy as np
    return np.hstack([X * 10, np.ones((len(X), 1))]) @ w


def at(s, y, budget):
    """틀림 비율이 budget 이하가 되는 가장 낮은 문턱."""
    import numpy as np
    n = np.sort(s[y == 0])[::-1]
    k = int(len(n) * budget)
    return float(n[k]) + 1e-6 if len(n) else 9.0


def crossed(s, y, half, budget):
    """문턱은 한쪽 반에서 고르고 다른 반에서 잰다(두 번). [찾음 수, 있는 수, 틀림 수, 없는 수]."""
    import numpy as np
    r = [0, 0, 0, 0]
    for h in (0, 1):
        a, b = half == h, half != h
        if not (y[a] == 0).any():
            continue
        on = s[b] >= at(s[a], y[a], budget)
        r[0] += int((on & (y[b] == 1)).sum())
        r[1] += int((y[b] == 1).sum())
        r[2] += int((on & (y[b] == 0)).sum())
        r[3] += int((y[b] == 0).sum())
    return [int(v) for v in np.array(r)]


def study(E, rows, T, man, ko):
    """낱말마다: 낱말 점수 길·직선 판정 길의 맞고 틀림, 다른 묶음으로 배운 결과, 앱에 넣을 값."""
    import numpy as np
    sc = man['score']
    res, weights = {}, {}
    keys = [k for k, _ in rows]
    fold = np.array([int(order(k)[:6], 16) % 5 for k in keys])
    half = np.array([int(order(k)[6:10], 16) % 2 for k in keys])
    src = np.array([k[0] for k in keys])
    for t, spec in TARGETS.items():
        y = np.array([m.get(t, -1) for _, m in rows])
        use = y >= 0
        n1, n0 = int((y == 1).sum()), int((y == 0).sum())
        r = {'n': {s: [int(((y == 1) & (src == s)).sum()), int(((y == 0) & (src == s)).sum())] for s in 'co'}}
        res[t] = r
        if n1 < 20 or n0 < 50:
            continue
        Y, F, H, S = y[use].astype(float), fold[use], half[use], src[use]
        r['word'] = {}
        for w in spec['words']:
            r['word'][w] = []
            for v in range(len(KS)):
                z = E[v][use] @ T[ko[w]] * sc['scale'] + sc['bias']
                r['word'][w].append([*crossed(z, Y, H, 0.01), round(float(sig(at(z, Y, 0.01))), 5)])
        oof = [np.zeros(len(Y)) for _ in KS]
        for f in range(5):
            tr, te = F != f, F == f
            w = fit(np.vstack([e[use][tr] for e in E]), np.tile(Y[tr], len(KS)))
            for v in range(len(KS)):
                oof[v][te] = score(E[v][use][te], w)
        r['line'] = {str(b): [crossed(o, Y, H, b) for o in oof] for b in (0.003, 0.01, 0.02)}
        r['cut'] = [[round(at(o, Y, b), 3) for b in (0.003, 0.01, 0.02)] for o in oof]
        # 낮은 p에서의 맞고 틀림(문턱을 미리 못 박은 숫자): p 0.5 0.7 0.8 0.9 0.95.
        r['p'] = [[[int((o[Y == 1] >= c).sum()), int((o[Y == 0] >= c).sum())] for c in (0, 0.847, 1.386, 2.197, 2.944)] for o in oof]
        # 한 묶음으로 배워 다른 묶음에서 잰다(배운 사진과 결이 다른 사진에서도 되는가). 문턱은 p 0.8.
        r['other'] = {}
        for a, b in (('c', 'o'), ('o', 'c')):
            tr, te = S == a, S == b
            if min((Y[tr] == 1).sum(), (Y[tr] == 0).sum(), (Y[te] == 1).sum(), (Y[te] == 0).sum()) < 15:
                continue
            w = fit(np.vstack([e[use][tr] for e in E]), np.tile(Y[tr], len(KS)))
            z = score(E[0][use][te], w)
            r['other'][a + b] = [int(((z >= 1.386) & (Y[te] == 1)).sum()), int((Y[te] == 1).sum()), int(((z >= 1.386) & (Y[te] == 0)).sum()), int((Y[te] == 0).sum())]
        w = fit(np.vstack([e[use] for e in E]), np.tile(Y, len(KS)))
        step = float(np.abs(w[:-1]).max()) / 127
        q = np.round(w[:-1] / step).astype(np.int8)
        weights[t] = {'step': round(step * 10, 8), 'bias': round(float(w[-1]), 5), 'w': base64.b64encode(q.tobytes()).decode()}
    return res, weights


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--pos', type=int, default=300)
    ap.add_argument('--neg', type=int, default=500)
    ap.add_argument('--max-faces', type=int, default=6000)
    ap.add_argument('--whole', type=int, default=1200)
    ap.add_argument('--out', default='dist/photo-clip')
    a = ap.parse_args(argv)
    import numpy as np
    import onnxruntime as ort
    from PIL import Image
    out = Path(a.out)
    work = out.parent / 'faces-work'
    for p in (out, work):
        p.mkdir(parents=True, exist_ok=True)
    _, drows = load_dict()
    ko = {r['ko']: i for i, r in enumerate(drows)}
    for s in TARGETS.values():
        for w in s['words']:
            if w not in ko:
                raise SystemExit(f'사전에 없는 말: {w}')
    lock, man, T, _ = load_model(work)
    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    sess = ort.InferenceSession(str(work / next(n for n in lock['files'] if n.endswith('.onnx'))), so, providers=['CPUExecutionProvider'])

    def encode(im):
        e = sess.run(None, {'pixel_values': prep(im, man['preprocess'])})[0][0]
        return (e / np.linalg.norm(e)).astype(np.float32)

    take, have, photos = [], {}, {}
    for name, d in (('lvis', lvis_photos(work)), ('oi', oi_photos(work))):
        got, n = choose(d, a.pos, a.neg)
        log(f'{name}: 사진 {len(d)}장에서 얼굴 {len(got)}개 {n}')
        have[name] = n
        photos.update(d)
        take += sorted(got, key=order)[:a.max_faces // 2]
    by = defaultdict(list)
    for k, i in take:
        by[k].append(i)
    whole = set(sorted(by, key=lambda k: order('w' + k))[:a.whole])

    def one(k):
        url, fs, marks, width = photos[k]
        try:
            im = Image.open(io.BytesIO(fetch(url))).convert('RGB')
        except Exception as e:  # noqa: BLE001 - 사진 하나가 없으면 그 사진만 뺀다
            log(f'사진 못 받음 {type(e).__name__}')
            return k, [], None
        w, h = im.size
        vecs = []
        for i in by[k]:
            f = fs[i]
            if not width:
                f = (f[0] * w, f[1] * h, f[2] * w, f[3] * h)
            vecs.append((i, [encode(im.crop(cut(f, q, w, h))) for q in KS]))
        return k, vecs, encode(im) if k in whole else None

    rows, E, W = [], [[] for _ in KS], []
    t0, last = time.time(), 0
    with ThreadPoolExecutor(4) as ex:
        for n, (k, vecs, full) in enumerate(ex.map(one, sorted(by, key=order))):
            for i, v in vecs:
                rows.append((k, photos[k][2][i]))
                for q in range(len(KS)):
                    E[q].append(v[q])
            if full is not None:
                W.append((k, full))
            if time.time() - last > 60:
                last = time.time()
                log(f'사진 {n + 1}/{len(by)} 얼굴 {len(rows)} {round(last - t0)}초')
    E = [np.stack(e) for e in E]
    log(f'얼굴 {len(rows)}개 {round(time.time() - t0)}초')
    res, weights = study(E, rows, T, man, ko)
    # 사진 전체로 붙인 같은 낱말(문턱 0.01): 얼굴에 있는 사진 / 본 얼굴에 없고 있다고 적힌 얼굴도 없는 사진.
    sc = man['score']
    for t, s in TARGETS.items():
        r = [[w, 0, 0, 0, 0] for w in s['words']]
        for k, e in W:
            m = [x[t] for x in photos[k][2] if t in x]
            if not m:
                continue
            for c in r:
                on = bool(sig(float(e @ T[ko[c[0]]]) * sc['scale'] + sc['bias']) >= 0.01)
                c[1 if max(m) else 3] += on
                c[2 if max(m) else 4] += 1
        res[t]['whole'] = r
    line = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))  # noqa: E731
    (out / 'faces.json').write_text(line({'ks': KS, 'up': UP, 'faces': len(rows), 'picked': have, 'result': res, 'weights': weights}), encoding='utf-8')
    np.savez_compressed(out / 'faces.npz', keys=np.array([k for k, _ in rows]), marks=np.array([line(m) for _, m in rows]), **{f'e{i}': e.astype(np.float16) for i, e in enumerate(E)})
    # 실행 기록에 남기는 숫자(한 줄 4,000자 안쪽, 한 단계 10줄까지라 나눠 적는다).
    lines, buf = [], ''
    for t in TARGETS:
        for kind, o in (('r', res[t]), ('w', weights.get(t))):
            if o is None:
                continue
            x = line([kind, t, o])
            if buf and len(buf) + len(x) > 3700:
                lines.append(buf)
                buf = ''
            buf += (' ' if buf else '') + x
    lines.append(buf)
    (out / 'notices.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    for x in lines:
        print(x)
    return 0


if __name__ == '__main__':
    sys.exit(main())
