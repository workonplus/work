import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createDescStore, photoSig, savedText, descErrorText} from '../app/photo-desc-store.js';
import {appendDesc, mergeDescs, commonWords, matchRows, tidyDesc} from '../app/photo-desc-model.mjs';
import {cleanDesc, joinDesc, descWords} from '../supabase/functions/gdrive-photos/handler.ts';
import {mergeFound} from '../app/photo-find-query.mjs';

// 이슈 5643번: 모든 사진의 설명 — 저장 자리 고르기, 같은 사진은 글 하나, 바뀐 글 덮지 않기, 되돌리기. 지어낸 서버(메모리)만.
const WS = '21000000-0000-4000-8000-000000000001';
const od = (id, o = {}) => ({kind: 'od', source: 'onedrive', id, key: id, name: 'IMG_1.JPG', size_bytes: 1000, day: '2026-10-03', ...o});
const ph = (n, o = {}) => ({kind: 'phone', source: 'phone', id: `ph:${n}`, key: `ms:${n}`, name: 'img_1.jpg', size_bytes: 1000, day: '2026-10-03', ...o});
const gdr = (id, o = {}) => ({kind: 'gdrive', source: 'gdrive', id: `gd:${id}`, key: `gd:${id}`, gdId: id, name: 'img_1.jpg', size_bytes: 1000, day: '2026-10-03', ...o});
const sig = name => createHash('sha256').update(`${WS}|${name}|1000`).digest('hex').slice(0, 32);
function server({rows = [], missing = false, drive = {}} = {}) {
  let tick = 0;
  const at = () => `2027-01-02T00:00:00.${String(++tick).padStart(6, '0')}+00:00`;
  const s = {rows: rows.map(r => ({photo_sigs: [], taken_day: '2026-10-03', updated_at: at(), ...r})), calls: [], drive, down: false};
  s.touch = (key, body) => Object.assign(s.rows.find(r => r.item_key === key), {body, updated_at: at()});
  s.rt = {context: {read: () => ({workspace: {id: WS}})}, api: async (url, o = {}) => {
    s.calls.push([url.split('?')[0].split('/').at(-1), o.body]);
    if (s.down) throw Object.assign(new Error('net'), {status: 503});
    if (url.startsWith('/rest/v1/app_photo_descs')) { if (missing) throw Object.assign(new Error('no'), {status: 404, code: 'PGRST205'}); return structuredClone(s.rows); }
    if (url.endsWith('app_photo_desc_save')) {
      const hit = x => matchRows(s.rows, {keys: x.keys, sigs: x.sigs, day: x.d});
      for (const x of o.body.p_items) { const m = hit(x); if (m.length !== x.n || (m.at(-1)?.updated_at ?? null) !== x.at) return {changed: true}; }
      return {items: o.body.p_items.map(x => {
        const m = hit(x), sigs = [...new Set([...x.sigs, ...m.flatMap(r => r.photo_sigs)])];
        s.rows = s.rows.filter(r => !m.includes(r));
        if (!x.t) return {at: null, sigs};
        const [source, item_key] = x.keys[0].split('|'), row = {source, item_key, body: x.t, photo_sigs: sigs, taken_day: x.d, updated_at: at()};
        s.rows.push(row); return {at: row.updated_at, sigs};
      })};
    }
    const b = o.body;
    if (b.action === 'desc-get') return {description: s.drive[b.id] || ''};
    if (b.action === 'desc-words') return {words: ['드라이브말']};
    if (b.action === 'desc-set') return {done: b.ids.map(id => ({id, description: s.drive[id] = b.mode === 'add' ? joinDesc(s.drive[id], b.text) : b.text})), failed: []};
    throw new Error('unknown');
  }};
  return s;
}

test('글 다듬기·잇기: 화면과 서버(Edge)가 같은 셈, 줄바꿈은 남는다', () => {
  for (const t of [' 가 \r\n\n\n\n 나\t 다  \n', '한 줄', 'ㄱ\n\nㄴ', '  ', 'a  b\tc']) assert.equal(tidyDesc(t), cleanDesc(t), JSON.stringify(t));
  for (const [a, b] of [['', '나'], ['가', ''], ['가 나', '나'], ['가', '나'], ['나', '나']]) assert.equal(appendDesc(a, b), joinDesc(a, b));
  assert.equal(mergeDescs(['하나', '둘', '하나', '둘\n셋', '']), '하나\n둘\n셋');
  const texts = ['가상바다 2026 가상바다', '가상산,가상바다'];
  assert.deepEqual(commonWords(texts), descWords(texts));
});
test('지문은 이름(대소문자·앞뒤 빈칸 무시)과 크기로, 모르면 빈 값', async () => {
  assert.equal(await photoSig(WS, od('A')), sig('img_1.jpg'));
  assert.equal(await photoSig(WS, {name: ' IMG_1.jpg ', size_bytes: 1000}), sig('img_1.jpg'));
  assert.equal(await photoSig(WS, {name: 'a.jpg', size_bytes: null}), '');
});
test('폰에서 쓴 글이 원드라이브 사진에도 보이고, 거기서 고치면 폰에서도 같은 글이다(번호가 바뀐 폰 사진도)', async () => {
  const s = server(), phone = createDescStore({rt: s.rt, gdUsable: () => false});
  assert.equal(await phone.read(ph(1)), '');
  const r = await phone.save([ph(1)], '가상 둘레길\n저녁', 'set');
  assert.equal(r.done, 1); assert.equal(savedText(r, 'set', '가상'), '설명을 저장했어요');
  assert.deepEqual(s.rows.map(x => [x.source, x.item_key, x.photo_sigs]), [['phone', 'ms:1', [sig('img_1.jpg')]]]);
  const pc = createDescStore({rt: s.rt, gdUsable: () => false});
  assert.equal(await pc.read(od('OD1')), '가상 둘레길\n저녁');
  assert.equal(await pc.read(od('OD2', {size_bytes: 999})), '', '크기가 다르면 다른 사진');
  assert.equal(await pc.read(od('OD3', {day: '2026-10-04'})), '', '찍은 날이 다르면 다른 사진');
  await pc.save([od('OD1')], '고친 글', 'set');
  assert.equal(s.rows.length, 1);
  const moved = createDescStore({rt: s.rt, gdUsable: () => false});
  assert.equal(await moved.read(ph(77)), '고친 글');
  assert.ok(!JSON.stringify(s.calls).includes('IMG_1'), '사진 이름은 보내지 않는다');
});
test('이름·크기가 달라도 화면이 한 장으로 합친 사진이면 글 하나. 따로 쓴 두 글은 이어 보이고 저장하면 한 줄이 된다', async () => {
  const twin = ph(5, {name: 'other.jpg', size_bytes: 7});
  const s = server({rows: [{source: 'phone', item_key: 'ms:5', body: '폰 글'}, {source: 'onedrive', item_key: 'OD1', body: '원드라이브 글'}]});
  const st = createDescStore({rt: s.rt, gdUsable: () => false, copies: it => (it.id === 'OD1' ? [twin] : [])});
  assert.equal(await st.read(od('OD1')), '폰 글\n원드라이브 글');
  const r = await st.save([od('OD1')], '폰 글\n원드라이브 글\n끝', 'set');
  assert.deepEqual(s.rows.map(x => [x.item_key, x.body]), [['OD1', '폰 글\n원드라이브 글\n끝']]);
  assert.equal(s.rows[0].photo_sigs.length, 2, '폰 사진의 지문도 남아 폰만 볼 때도 찾는다');
  await r.undo(); assert.equal(st.peek(od('OD1')), '폰 글\n원드라이브 글');
});
test('다른 기기에서 바뀐 글은 덮지 않는다: 바꾸기는 멈추고 다시 읽고, 붙이기는 새 글 뒤에 붙인다', async () => {
  const s = server({rows: [{source: 'onedrive', item_key: 'OD1', body: '처음'}]}), st = createDescStore({rt: s.rt, gdUsable: () => false});
  await st.read(od('OD1')); s.touch('OD1', '딴 곳에서');
  await assert.rejects(st.save([od('OD1')], '내 글', 'set'), e => /다른 곳에서 바뀌었어요/.test(descErrorText(e)));
  assert.equal(s.rows[0].body, '딴 곳에서'); assert.equal(st.peek(od('OD1')), '딴 곳에서');
  s.touch('OD1', '또 바뀜');
  await st.save([od('OD1')], '내 글', 'add'); assert.equal(s.rows[0].body, '또 바뀜 내 글');
});
test('여러 장 붙이기: 출처를 섞어도 저마다의 자리에, 500자를 넘는 사진만 빼고 알린다', async () => {
  const s = server({rows: [{source: 'phone', item_key: 'ms:9', body: '가'.repeat(499)}], drive: {G1: '앞'}}), st = createDescStore({rt: s.rt});
  const other = (x, n) => ({...x, name: `f${n}.jpg`});
  const r = await st.save([other(od('OD1'), 1), other(ph(9), 2), other(gdr('G1'), 3)], '가상', 'add');
  assert.equal(r.done, 2); assert.deepEqual(r.failed, ['too_long']); assert.equal(s.drive.G1, '앞 가상');
  assert.equal(r.undo, null, '드라이브에 붙인 것이 섞이면 되돌리기를 약속하지 않는다');
  assert.match(savedText(r, 'add', '가상'), /2장에 저장했어요\(1장은 설명이 500자를 넘어/);
  assert.deepEqual(await st.words(), ['가상', '드라이브말', '가'.repeat(499)].filter(w => w.length < 20));
  const many = Array.from({length: 120}, (_, i) => other(od('M' + i), 'm' + i));
  const all = await st.save(many, '묶음', 'add'); assert.equal(all.done, 120);
  await all.undo(); assert.equal(s.rows.filter(x => x.body === '묶음').length, 0);
});
test('구글 드라이브: 글이 있는 자리를 고친다(합쳐진 사본의 설명, 드라이브가 비면 표)', async () => {
  const s = server({drive: {G1: '드라이브 글'}, rows: [{source: 'phone', item_key: 'ms:3', body: '폰 글'}]});
  const st = createDescStore({rt: s.rt, copies: it => (it.id === 'OD1' ? [gdr('G1')] : it.id === 'gd:G2' ? [ph(3, {name: 'z'})] : [])});
  assert.equal(await st.read(od('OD1')), '드라이브 글');
  await st.save([od('OD1')], '고침', 'set'); assert.equal(s.drive.G1, '고침'); assert.equal(s.rows.length, 1);
  const g2 = gdr('G2', {name: 'y'});
  assert.equal(await st.read(g2), '폰 글');
  const r = await st.save([g2], '', 'set'); assert.equal(s.rows.length, 0); assert.equal(s.drive.G2, undefined); assert.equal(savedText(r, 'set', ''), '설명을 삭제했어요');
  await r.undo(); assert.equal(s.rows[0].body, '폰 글');
});
test('표가 아직 없는 서버: 원드라이브·폰 사진은 전처럼 적을 곳이 없고, 구글 드라이브만 된다. 못 읽은 것은 다시 읽을 수 있다', async () => {
  const s = server({missing: true, drive: {G1: '글'}}), st = createDescStore({rt: s.rt});
  assert.equal(await st.read(od('OD1')), null); assert.equal(st.can(od('OD1')), false); assert.equal(st.waiting(od('OD1')), false);
  assert.equal(await st.read(gdr('G1')), '글'); assert.equal(st.can(gdr('G1')), true);
  const t = server({rows: [{source: 'onedrive', item_key: 'OD1', body: '글'}]}), st2 = createDescStore({rt: t.rt, gdUsable: () => false});
  t.down = true; await st2.read(od('OD1')); assert.equal(st2.state(), 'failed'); t.down = false;
  assert.equal(await st2.read(od('OD1')), '글');
});
test('찾기 답의 why desc는 그대로 온다(찾는 말이 아니라 설명 표시), 설명 글은 innerHTML에 넣지 않는다', () => {
  assert.equal(mergeFound([{items: [{s: 'phone', k: 'ms:1', d: '2026-10-03', w: 'desc'}]}]).list[0].why, 'desc');
  assert.doesNotMatch(readFileSync(new URL('../app/photos-desc-link.js', import.meta.url), 'utf8'), /innerHTML/);
});
