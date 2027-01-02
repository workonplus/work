// PHOTO-찾는말 ② PV1(설계 docs/design/photo-clip-words.md): 낱말 사전(app/photo-labels/ko-dict.tsv) 모양,
// 평가표(scripts/photo-clip/eval-map.json), 준비물 만드는 수동 workflow(.github/workflows/photo-clip-build.yml) 정적 검사.
// 결과에는 낱말 원문을 찍지 않고 줄 번호만 찍는다(공개 금지 낱말 검사와 같은 원칙).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {findWords, parseList} from '../scripts/check-public-words.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

export const CATS = ['food', 'plant', 'animal', 'nature', 'object', 'tech', 'clothing', 'vehicle', 'place', 'scene',
  'sport', 'event', 'weather', 'color', 'person', 'text', 'art'];
const KO = /^[가-힣]+( [가-힣]+)*$/u;
const EN = /^[a-z][a-z -]*[a-z]$/;
const ID = /^([a-z]+)-(\d{4})$/;

export function parseDict(text) {
  let version = null;
  const rows = [];
  const errors = [];
  text.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    if (line.startsWith('#')) {
      const m = line.match(/^# version (\d+)$/);
      if (m) version = Number(m[1]);
      return;
    }
    const p = line.split('\t');
    if (p.length !== 5) return errors.push(`${i + 1}: 칸 수`);
    const [id, cat, ko, en, also] = p;
    rows.push({line: i + 1, id, cat, ko, en, also: also ? also.split(';') : []});
  });
  return {version, rows, errors};
}

const dictText = read('app/photo-labels/ko-dict.tsv');
const dict = parseDict(dictText);

test('사전: 판 번호와 칸 모양', () => {
  assert.ok(Number.isInteger(dict.version) && dict.version >= 1, 'version 줄');
  assert.deepEqual(dict.errors, []);
  assert.ok(dict.rows.length >= 4000 && dict.rows.length <= 6000, `낱말 수 ${dict.rows.length}`);
});

test('사전: id·분류·낱말 모양, 겹침 없음', () => {
  const bad = [];
  const ids = new Set();
  const kos = new Set();
  for (const r of dict.rows) {
    const m = r.id.match(ID);
    if (!m || m[1] !== r.cat) bad.push(`${r.line}: id`);
    if (!CATS.includes(r.cat)) bad.push(`${r.line}: 분류`);
    if (!KO.test(r.ko) || [...r.ko].length > 15) bad.push(`${r.line}: ko`);
    if (!EN.test(r.en)) bad.push(`${r.line}: en`);
    if (ids.has(r.id)) bad.push(`${r.line}: id 겹침`);
    if (kos.has(r.ko)) bad.push(`${r.line}: ko 겹침`);
    ids.add(r.id);
    kos.add(r.ko);
  }
  assert.deepEqual(bad, []);
});

test('사전: 분류마다 낱말이 있고 번호는 1부터 빈틈없이', () => {
  for (const c of CATS) {
    const nums = dict.rows.filter(r => r.cat === c).map(r => Number(r.id.slice(-4))).sort((a, b) => a - b);
    assert.ok(nums.length >= 20, `${c}: ${nums.length}개`);
    // 지금 판은 빈틈이 없다. 낱말을 지우게 되면 번호는 다시 쓰지 않으므로 이 검사를 '겹침 없음'으로만 바꾼다.
    assert.deepEqual(nums, nums.map((_, i) => i + 1), `${c} 번호`);
  }
});

test('사전: 같은 뜻 다른 말(also)은 3개까지, 대표 낱말·다른 줄과 겹치지 않음', () => {
  const kos = new Set(dict.rows.map(r => r.ko));
  const seen = new Set();
  const bad = [];
  for (const r of dict.rows) {
    if (r.also.length > 3) bad.push(`${r.line}: also 수`);
    for (const a of r.also) {
      if (!KO.test(a) || [...a].length > 15) bad.push(`${r.line}: also 모양`);
      if (kos.has(a)) bad.push(`${r.line}: also = 다른 대표 낱말`);
      if (seen.has(a)) bad.push(`${r.line}: also 겹침`);
      seen.add(a);
    }
  }
  assert.deepEqual(bad, []);
});

test('사전: 지금 자동 찾는 말(ML Kit 낱말표)의 한국어 낱말을 모두 같은 글자로 담는다(옮길 때 같은 말 유지)', () => {
  const kos = new Set(dict.rows.map(r => r.ko));
  const table = JSON.parse(read('app/photo-labels/words.json'));
  const missing = table.labels.map(l => l.ko).filter(k => !kos.has(k));
  assert.equal(missing.length, 0, `빠진 낱말 ${missing.length}개`);
});

test('사전: 개인 정보처럼 보이는 글이 없다(숫자·메일·주소·영문 대문자 이름)', () => {
  const body = dict.rows.map(r => [r.ko, r.en, ...r.also].join(' ')).join('\n');
  assert.doesNotMatch(body, /\d/);
  assert.doesNotMatch(body, /@|https?:|www\./i);
  assert.doesNotMatch(body, /[A-Z]/);
});

test('사전: 공개 금지 낱말 없음(비밀 목록이 있는 곳에서만 — CI는 public-words-check가 새 줄 전부를 본다)', t => {
  const list = parseList(process.env.PUBLIC_WORDS_LIST || '');
  if (!list.length) return t.skip('목록 없음');
  const hits = findWords(dictText, list);
  assert.equal(hits.length, 0, `걸린 줄: ${hits.map(h => h.line).join(',')}`);
});

test('평가표: 모든 정답 낱말이 사전에 있다', () => {
  const kos = new Set(dict.rows.map(r => r.ko));
  const map = JSON.parse(read('scripts/photo-clip/eval-map.json'));
  assert.equal(Object.keys(map.coco).length, 80);
  assert.ok(Object.keys(map.food101).length >= 40);
  for (const part of ['coco', 'food101']) {
    for (const [k, ws] of Object.entries(map[part])) {
      assert.ok(Array.isArray(ws) && ws.length >= 1, `${part}/${k}`);
      for (const w of ws) assert.ok(kos.has(w), `${part}/${k}: 사전에 없음`);
    }
  }
});

// 이슈 5626번(설계 15절): 사진으로 알 수 없는 낱말 목록. 사전은 모델 준비물과 줄 순서로 묶여 있어 고치지 않고 이 목록으로만 뺀다.
const offLines = read('app/photo-labels/ko-dict-off.tsv').split('\n').filter(l => l);
const off = offLines.filter(l => !l.startsWith('#')).map(l => l.split('\t'));

test('빼는 낱말: 사전의 id·낱말과 같고, 까닭과 대신 찾을 수 있는 말(빠지지 않은 사전 낱말)이 낱말마다 있다', () => {
  const byId = new Map(dict.rows.map(r => [r.id, r.ko])), gone = new Set(off.map(r => r[1]));
  const why = new Set(offLines.flatMap(l => l.match(/^# 까닭 ([a-z]+) = /)?.[1] ?? []));
  const kos = new Set(dict.rows.map(r => r.ko)), bad = [];
  off.forEach(([id, ko, reason, instead, ...more], i) => {
    if (byId.get(id) !== ko) bad.push(`${i}: id`);
    if (!why.has(reason) || more.length) bad.push(`${i}: 까닭`);
    if (!instead?.split(';').every(w => kos.has(w) && !gone.has(w))) bad.push(`${i}: 대신 찾을 말`);
  });
  assert.deepEqual(bad, []);
  assert.equal(new Set(off.map(r => r[0])).size, off.length, '겹침');
});

test('빼는 낱말: 서버 규칙 함수의 목록과 같고, 사전 지문은 모델을 만든 때 그대로다', () => {
  const sql = read('supabase/migrations/20270222000000_photo_words_keep.sql');
  const body = sql.slice(sql.indexOf('create or replace function public.app_photo_word_shown('), sql.indexOf('revoke all on function public.app_photo_word_shown('));
  assert.deepEqual([...body.matchAll(/'([a-z]+-\d{4})'/g)].map(m => m[1]), off.map(r => r[0]));
  // 쓰는 옛 인식기 낱말(keep)과 판 1의 얼굴 낱말(face)은 words-shown.tsv가 기준이다.
  const shown = read('app/photo-labels/words-shown.tsv').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split('\t'));
  const of = kind => shown.filter(r => r[0] === kind), ids = new Map(dict.rows.map(r => [r.id, r.ko])), old = new Set(JSON.parse(read('app/photo-labels/words.json')).labels.map(l => l.ko));
  for (const [kind, id, ko] of shown) { assert.ok(['keep', 'face'].includes(kind)); assert.equal(ids.get(id), ko); }
  assert.ok(of('keep').every(r => old.has(r[2])), '살릴 낱말은 옛 인식기 낱말표에 있다');
  assert.deepEqual([...body.slice(0, body.indexOf('w.label = any')).matchAll(/'([가-힣][가-힣 ]*)'/g)].map(m => m[1]), of('keep').map(r => r[2]));
  assert.deepEqual([...body.matchAll(/'clip:1:([a-z]+-\d{4})'/g)].map(m => m[1]), of('face').map(r => r[1]));
  const face = 'android-app/app/src/github/assets/photo-clip/face-words.json';
  if (existsSync(new URL(`../${face}`, import.meta.url))) assert.deepEqual(JSON.parse(read(face)).owns.map(o => o.id).sort(), of('face').map(r => r[1]).sort(), '폰의 얼굴 자리 낱말과 같다');
  const lock = JSON.parse(read('android-app/app/src/github/assets/photo-clip/lock.json'));
  assert.equal(Number(/w\.score < ([0-9.]+) /.exec(body)[1]), lock.pick.threshold, '서버 규칙과 폰의 문턱');
  assert.equal(createHash('sha256').update(dictText).digest('hex'), lock.dict_sha256);
});

const wf = read('.github/workflows/photo-clip-build.yml');

test('workflow: 수동 실행만', () => {
  const on = wf.match(/^on:\n([\s\S]*?)^\S/m)[1];
  const events = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map(m => m[1]);
  assert.deepEqual(events, ['workflow_dispatch']);
  assert.doesNotMatch(wf, /^\s*(schedule|push|pull_request|pull_request_target|workflow_run|repository_dispatch):/m);
});

test('workflow: 비밀값·토큰·쓰기 권한을 쓰지 않는다', () => {
  assert.doesNotMatch(wf, /secrets\./);
  assert.doesNotMatch(wf, /GITHUB_TOKEN|github\.token|GH_TOKEN/);
  assert.doesNotMatch(wf, /:\s*write\b/);
  assert.match(wf, /^permissions:\n {2}contents: read\n\n/m);
  assert.match(wf, /persist-credentials: false/);
  // 릴리스·배포·저장소 쓰기를 하지 않는다(결과는 artifact뿐).
  assert.doesNotMatch(wf, /gh release|git push|softprops|action-gh-release|supabase/i);
});

test('workflow: 바깥 action은 커밋 번호로 고정, 입력값은 env로만 run에 넘긴다', () => {
  for (const m of wf.matchAll(/uses:\s*(\S+)/g)) assert.match(m[1], /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, m[1]);
  for (const line of wf.split('\n').filter(l => l.includes('${{'))) {
    assert.match(line, /^\s+([A-Z_]+|name):\s/, `run 안 직접 끼워 넣기 금지: ${line.trim()}`);
  }
});

test('build.py: 허용 라이선스는 apache-2.0·mit뿐, 파이썬 문법 통과', () => {
  const py = read('scripts/photo-clip/build.py');
  assert.match(py, /ALLOWED_LICENSES = \{'apache-2.0', 'mit'\}/);
  assert.match(py, /raise SystemExit\(f'라이선스 허용 밖/);
  const r = spawnSync('python3', ['-I', 'scripts/photo-clip/build.py', '--check-only'],
    {cwd: new URL('..', import.meta.url), encoding: 'utf8'});
  if (r.error) return; // 파이썬 없는 곳
  assert.equal(r.status, 0, r.stderr);
});

test('얼굴 자리 낱말 표: 사전에 있는 말, 측정과 같은 자르기, 서버가 쓰는 점수, 문서에 잰 값', () => {
  const t = JSON.parse(read('android-app/app/src/github/assets/photo-clip/face-words.json'));
  const py = read('scripts/photo-clip/faces.py');
  assert.equal(Number(/^KS = \(([0-9.]+),/m.exec(py)[1]), t.scale);
  assert.equal(Number(/^UP = ([0-9.]+)/m.exec(py)[1]), t.up);
  const line = new Map(dictText.split('\n').map(l => l.split('\t')).map(c => [c[0], c[2]]));
  const doc = read('docs/design/photo-clip-words.md').split('\n## 17.')[1];
  for (const w of [...t.words, ...t.owns]) assert.equal(line.get(w.id), w.ko);
  for (const w of t.words) {
    assert.ok(w.cut >= 0.9 && w.cut < 1, w.ko);
    assert.equal(Buffer.from(w.w, 'base64').length, 768, w.ko);
    assert.match(doc, new RegExp(`^\\| ${w.ko} \\|.*\\*\\*넣음\\*\\*, ${w.cut.toFixed(4)} \\|$`, 'm'));
    assert.ok(!off.some(r => r[0] === w.id), w.ko);
  }
});
