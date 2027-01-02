#!/usr/bin/env python3
"""폰이 붙이는 자동 찾는 말의 정확도 재기(설계 docs/design/photo-clip-words.md 15절).

앱에 넣은 것과 같은 파일(공개 릴리스, lock.json 지문 확인)·같은 고르기 규칙(상위 8개·같은 뜻 건너뛰기)으로
공개 사진(COCO val2017)에 낱말을 붙여 보고, 점수 문턱마다 맞은 비율·찾아낸 비율을 낸다.
LVIS v1(같은 사진의 작은 물건 정답)으로 얼굴에 걸친 물건(안경·선글라스·모자)을 사진 전체와 얼굴 자리로 나눠 잰다.
사용자 사진·작업공간 자료는 쓰지 않는다. 결과는 measure.json과 요약 글뿐이다.
"""
import argparse
import io
import json
import sys
import time
import urllib.request
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build import DICT_PATH, EVAL_MAP, ROOT, fetch, load_dict, log, prep, sha256  # noqa: E402

LOCK = ROOT / 'android-app/app/src/github/assets/photo-clip/lock.json'
OFF = ROOT / 'app/photo-labels/ko-dict-off.tsv'
RELEASE = 'https://github.com/workonplus/work/releases/download'
GRID = (0.001, 0.003, 0.005, 0.01, 0.02, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.4, 0.6)
FACE = {'spectacles': ('안경', '안경 쓴 사람'), 'sunglasses': ('선글라스',), 'hat': ('모자', '모자 쓴 사람'), 'baseball_cap': ('야구모자', '모자')}


def get(url, path):
    with urllib.request.urlopen(url, timeout=300) as r, open(path, 'wb') as f:
        while b := r.read(1 << 20):
            f.write(b)
    return path


def load_model(work):
    import numpy as np
    import onnxruntime as ort
    lock = json.loads(LOCK.read_text())
    for name, want in lock['files'].items():
        p = get(f"{RELEASE}/{lock['release']}/{name}", work / name)
        if sha256(p) != want['sha256']:
            raise SystemExit(f'지문이 다름: {name}')
    if sha256(DICT_PATH) != lock['dict_sha256']:
        raise SystemExit('사전 지문이 다름')
    man = json.loads((work / 'manifest.json').read_text())
    T = np.fromfile(work / f"words-{lock['method']}.f16", '<f2').astype(np.float32).reshape(lock['dict_count'], man['dim'])
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    model = next(n for n in lock['files'] if n.endswith('.onnx'))
    return lock, man, T, ort.InferenceSession(str(work / model), so, providers=['CPUExecutionProvider'])


def scorer(man, T, sess):
    import numpy as np
    sc = man['score']

    def run(im):
        e = sess.run(None, {'pixel_values': prep(im, man['preprocess'])})[0][0]
        return 1 / (1 + np.exp(-(T @ (e / np.linalg.norm(e)) * sc['scale'] + sc['bias'])))
    return run


def pick(s, T, p, skip=frozenset()):
    """폰 PhotoClipRules.pick과 같은 규칙. skip = 고르기 전에 빼는 낱말."""
    import numpy as np
    out = []
    for i in np.argsort(-s)[:400].tolist():
        if s[i] < p['threshold'] or len(out) >= p['top']:
            break
        if i in skip or any(float(T[i] @ T[j]) > p['near'] for j in out):
            continue
        out.append(i)
    return out


def table(picks, golds, index, people):
    """정답을 아는 낱말(COCO 80종)만: 붙은 것 중 맞은 비율(precision), 사진에 있는 종류 중 찾은 비율(recall)."""
    w2c = defaultdict(set)
    for c, ws in index.items():
        if people or c != 'person':
            for w in ws:
                w2c[w].add(c)
    rows = []
    for t in GRID:
        kept = some = tp = fp = hit = n = 0
        for ps, g in zip(picks, golds):
            live = [i for i, v in ps if v >= t]
            kept += len(live)
            some += bool(live)
            for i in live:
                if i in w2c:
                    ok = bool(w2c[i] & g)
                    tp += ok
                    fp += not ok
            have = {c for i in live if i in w2c for c in w2c[i]}
            want = {c for c in g if people or c != 'person'}
            hit += len(have & want)
            n += len(want)
        rows.append([t, round(kept / len(picks), 2), round(some / len(picks), 3), round(tp / max(1, tp + fp), 3), tp + fp, round(hit / max(1, n), 4)])
    return rows


def bands(picks, golds, index):
    """점수 구간마다 맞은 비율(이미 붙은 줄에 어느 문턱을 쓸지 정하는 숫자)."""
    w2c = defaultdict(set)
    for c, ws in index.items():
        if c != 'person':
            for w in ws:
                w2c[w].add(c)
    edge = list(GRID) + [1.01]
    res = [[0, 0] for _ in GRID]
    for ps, g in zip(picks, golds):
        for i, v in ps:
            if i in w2c:
                k = next(j for j in range(len(GRID)) if v < edge[j + 1])
                res[k][0] += bool(w2c[i] & g)
                res[k][1] += 1
    return [[GRID[k], round(a / max(1, b), 3), b] for k, (a, b) in enumerate(res)]


def faces(sess_run, imgs, lvis, keys, ko):
    """안경·모자: 사진 전체 점수와 얼굴 자리(눈·귀 자리로 어림한 네모) 점수의 맞고 틀림."""
    import numpy as np
    names = {c['name']: c['id'] for c in lvis['categories']}
    info = {i['id']: i for i in lvis['images']}
    ann = defaultdict(list)
    for a in lvis['annotations']:
        ann[(a['image_id'], a['category_id'])].append(a['bbox'])
    people = defaultdict(list)
    for a in keys['annotations']:
        k = np.array(a['keypoints']).reshape(-1, 3)
        xy = k[:5][k[:5, 2] > 0][:, :2]
        if k[1, 2] and k[2, 2]:
            people[a['image_id']].append((xy, a['bbox']))
    whole, crop = defaultdict(list), defaultdict(list)
    sizes, n, t0 = [], 0, time.time()
    for iid, im in imgs.items():
        if iid not in info:
            continue
        neg = set(info[iid]['neg_category_ids'])
        bad = set(info[iid]['not_exhaustive_category_ids'])
        truth = {}
        for name in FACE:
            cid = names[name]
            if ann.get((iid, cid)):
                truth[name] = (ann[(iid, cid)], cid not in bad)
            elif cid in neg:
                truth[name] = ([], True)
        if not truth:
            continue
        s = sess_run(im)
        for name, (boxes, full) in truth.items():
            for w in FACE[name]:
                whole[f'{name}/{w}'].append((bool(boxes), float(s[ko[w]])))
        for xy, body in people.get(iid, []):
            eye = float(np.linalg.norm(xy[1] - xy[2])) if len(xy) > 2 else 0
            side = max(float(np.ptp(xy[:, 0])), eye) * 2.4
            if side < 40:
                continue
            cx, cy = xy[:, 0].mean(), xy[:, 1].mean() - side * 0.08
            box = (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
            s = sess_run(im.convert('RGB').crop(tuple(int(v) for v in box)))
            n += 1
            sizes.append(side)
            for name, (boxes, full) in truth.items():
                near = any(box[0] < b[0] + b[2] / 2 < box[2] and box[1] < b[1] + b[3] / 2 < box[3] for b in boxes)
                if near or full:
                    for w in FACE[name]:
                        crop[f'{name}/{w}'].append((near, float(s[ko[w]])))

    def rate(d):
        out = {}
        for k, v in d.items():
            pos = [x for y, x in v if y]
            negv = [x for y, x in v if not y]
            out[k] = {'pos': len(pos), 'neg': len(negv), 'at': [[t, round(sum(x >= t for x in pos) / max(1, len(pos)), 3), round(sum(x >= t for x in negv) / max(1, len(negv)), 3)] for t in GRID]}
        return out
    return {'whole': rate(whole), 'crop': rate(crop), 'crops': n, 'side_median': round(float(np.median(sizes)), 0) if sizes else 0, 'seconds': round(time.time() - t0)}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('--coco', type=int, default=2000)
    ap.add_argument('--out', default='dist/photo-clip')
    a = ap.parse_args(argv)
    from PIL import Image
    out = Path(a.out)
    work = out.parent / 'measure-work'
    for p in (out, work):
        p.mkdir(parents=True, exist_ok=True)
    _, rows = load_dict()
    ko = {r['ko']: i for i, r in enumerate(rows)}
    off = {ko[l.split('\t')[1]] for l in OFF.read_text(encoding='utf-8').splitlines() if l and not l.startswith('#')}
    index = {c: [ko[w] for w in ws] for c, ws in json.loads(EVAL_MAP.read_text(encoding='utf-8'))['coco'].items()}
    lock, man, T, sess = load_model(work)
    run = scorer(man, T, sess)

    z = zipfile.ZipFile(get('http://images.cocodataset.org/annotations/annotations_trainval2017.zip', work / 'coco.zip'))
    inst = json.loads(z.read('annotations/instances_val2017.json'))
    keys = json.loads(z.read('annotations/person_keypoints_val2017.json'))
    cats = {c['id']: c['name'] for c in inst['categories']}
    per, files = defaultdict(set), {i['id']: i['file_name'] for i in inst['images']}
    for x in inst['annotations']:
        per[x['image_id']].add(cats[x['category_id']])
    ids = sorted(files)[:a.coco]
    with ThreadPoolExecutor(8) as ex:
        raw = list(ex.map(lambda i: fetch(f'http://images.cocodataset.org/val2017/{files[i]}'), ids))
    log(f'사진 {len(raw)}장')
    golds = [per[i] for i in ids]
    S, t0 = [], time.time()
    for b in raw:
        S.append(run(Image.open(io.BytesIO(b))))
    ms = (time.time() - t0) * 1000 / len(raw)
    pk = [[(i, float(s[i])) for i in pick(s, T, lock['pick'])] for s in S]
    pk2 = [[(i, float(s[i])) for i in pick(s, T, lock['pick'], off)] for s in S]
    pk1 = [[x for x in ps if x[0] not in off] for ps in pk]
    seen = [Counter(), Counter(), Counter()]
    with_cat = defaultdict(Counter)
    for ps, g in zip(pk, golds):
        for i, v in ps:
            for k, t in enumerate((0.001, 0.01, 0.05)):
                if v >= t:
                    seen[k][i] += 1
            if v >= 0.01:
                with_cat[i].update(g)
    res = {'photos': len(raw), 'ms_per_photo': round(ms), 'off': len(off), 'columns': ['문턱', '사진당', '말이 있는 사진', '맞은 비율', '정답을 아는 줄', '찾은 비율'],
           'now': table(pk, golds, index, False), 'now_people': table(pk, golds, index, True),
           'off_after': table(pk1, golds, index, False), 'off_before': table(pk2, golds, index, False), 'bands': bands(pk, golds, index)}
    top = [[rows[i]['ko'], *(c[i] for c in seen), int(i in off), ' '.join(f'{k}:{v}' for k, v in with_cat[i].most_common(3))] for i, _ in seen[0].most_common(500)]
    lv = zipfile.ZipFile(get('https://dl.fbaipublicfiles.com/LVIS/lvis_v1_val.json.zip', work / 'lvis.zip'))
    lvis = json.loads(lv.read('lvis_v1_val.json'))
    res['faces'] = faces(run, {i: Image.open(io.BytesIO(b)) for i, b in zip(ids, raw)}, lvis, keys, ko)
    (out / 'measure.json').write_text(json.dumps({**res, 'top': top}, ensure_ascii=False), encoding='utf-8')
    line = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    print(f'::notice title=measure::{line({k: v for k, v in res.items() if k != "faces"})}')
    print(f'::notice title=faces::{line(res["faces"])}')
    for k in range(0, len(top), 250):
        print(f'::notice title=top{k}::{line(top[k:k + 250])}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
