// 돌아보기 확정·모음(요청 4878): 확정 칸, 표지에 쓰는 것, 모음의 차례·앞뒤, 바뀐 줄만 받는 목록 읽기, 확정이 다른 저장 길에서 지워지지 않는가.
import test from 'node:test';
import assert from 'node:assert/strict';
import {KEPT, cleanKept, coverText, issueName, issueSpan, keepGroups, keepItems, keptBeside, keptItems, keptOf, keptWith, periodName, waitingItems} from '../app/review-keep-model.mjs';
import {reviewMonth, reviewWeek} from '../app/my-review-model.mjs';

const ref = n => `att:d4000000-0000-4000-8000-00000000000${n}:pic_${n}`;
const note = (kind, from, extra = {}, id = `${kind}-${from}`) => ({id, updated_at:'2026-12-20T00:00:00.000Z', metadata:{folder:'12월', review:{v:1, kind, from, to:'', runs:{day:'2026-12-19', n:2}, report:report(), ...extra}}});
const report = (edits = {}) => ({v:1, made_at:'2026-12-13T01:00:00.000Z', today:'2026-12-12', reason:'', message:'', titles:['AI 제목'], title:'', lead:'', weeks:[], days:{'2026-12-09':{w:'산책', t:'걸었다', m:''}}, cover:{'2026-12-09':ref(1)}, hero:{day:'2026-12-09', ref:ref(1), cap:''},
  themes:[{id:'a', title:'첫 테마', body:[{t:'text', text:'본문이다'}]}, {id:'b', title:'둘째 테마', body:[{t:'text', text:'본문이다'}]}, {id:'c', title:'셋째 테마', body:[{t:'text', text:'본문이다'}]}], quotes:[], asks:[], lanes:null, edits, low:[], foods:[], games:[]});
const row = (kind, start, kept = null, o = {}) => ({id:`${kind}-${start}`, updated_at:'2026-12-20T00:00:00Z', kind, start, kept, ...o});
const kept = (head = '제목') => ({at:'2026-12-20T00:00:00.000Z', head, sub:'', hero:null, themes:[]});

test('표지에 쓰는 것은 고친 곳까지 얹은 것이고, 본문은 들어가지 않는다', () => {
  const p = reviewWeek('2026-12-06'), n = note('week', p.from); n.metadata[KEPT] = kept('옛 제목');
  const got = keptWith(n, report({title:'손으로 쓴\n제목', 'p:hero':{ref:ref(1), pos:{x:.2, y:.3, s:1.5}}, 't:b':{title:'고친 둘째', body:[]}, 't-order':{order:['c', 'b'], drop:['a']}}), p)[KEPT];
  assert.deepEqual(got, {at:'2026-12-20T00:00:00.000Z', head:'손으로 쓴\n제목', sub:'', hero:{ref:ref(1), day:'2026-12-09', pos:{x:.2, y:.3, s:1.5}}, themes:['셋째 테마', '고친 둘째']});
  assert.ok(!JSON.stringify(got).includes('본문이다'));
  assert.deepEqual(keptWith(note('week', p.from), report(), p), {}, '확정하지 않은 노트에는 칸을 만들지 않는다');
});
test('망가진 칸은 확정이 아니고, 폰 사진첩 사진은 표지에 쓰지 않는다', () => {
  assert.equal(cleanKept({at:'어제'}), null); assert.equal(cleanKept('x'), null); assert.equal(keptOf({metadata:{}}), null);
  assert.equal(cleanKept({...kept(), hero:{ref:'ph:12', day:'2026-12-09'}}).hero, null);
  assert.equal(cleanKept({...kept(), hero:{ref:'javascript:x', day:'2026-12-09'}}).hero, null);
});
test('표지 글: 제목이 없으면 첫 테마, 그것도 없으면 호 이름. 제목으로 쓴 것은 아래에 되풀이하지 않는다', () => {
  const w = reviewWeek('2026-12-06'), m = reviewMonth('2026-12-06'), cover = {head:'', sub:'', hero:null, themes:['가', '나', '다', '라']};
  assert.deepEqual(coverText(cover, w), {title:'가', sub:'', lines:['나', '다']});
  assert.deepEqual(coverText(cover, m).lines, ['나', '다', '라']); assert.deepEqual(coverText({...cover, head:'제목'}, w, {big:true}).lines, ['가', '나', '다']);
  assert.equal(coverText({...cover, themes:[]}, w).title, '12월 둘째 주');
  assert.deepEqual([issueName(m), issueSpan(m), periodName(m), issueSpan(w), periodName(w)], ['12월호', '2026', '2026년 12월', '12/6–12/12', '12월 2주']);
});
test('모음 차례: 새것부터, 달은 그 달 주들보다 먼저, 해·달로 묶고, 같은 기간은 나중 것 하나', () => {
  const items = keepItems([row('week', '2026-11-29', kept()), row('month', '2026-12-01', kept()), row('week', '2025-12-21', kept()), row('week', '2026-12-06', kept('나중'), {id:'new', updated_at:'2026-12-21T00:00:00Z'}), row('week', '2026-12-06'), row('month', '2026-11-01'),
    row('week', '2026-12-07', kept()) /* 주의 시작이 아님 */, row('day', '2026-12-06', kept()), row('week', 'x', kept()), row('week', '2026-12-20')]);
  assert.deepEqual(keptItems(items).map(x => x.key), ['month.2026-12-01', 'week.2026-12-06', 'week.2026-11-29', 'week.2025-12-21']);
  assert.equal(items.find(x => x.key === 'week.2026-12-06').id, 'new');
  assert.deepEqual(waitingItems(items, '2026-12-24').map(x => x.key), ['month.2026-11-01'], '끝나지 않은 주는 기다리는 것이 아니다');
  assert.deepEqual(keepGroups(keptItems(items)).map(g => [g.year, g.month, g.items.length]), [[2026, 12, 3], [2025, 12, 1]]);
  assert.deepEqual(keepGroups(keptItems(items, 'month'), 'month').map(g => [g.year, g.month]), [[2026, 0]]);
  const weeks = keptItems(items, 'week');
  assert.equal(keptBeside(weeks, 'week', '2026-11-29', 1).from, '2026-12-06'); assert.equal(keptBeside(weeks, 'week', '2026-11-29', -1).from, '2025-12-21');
  assert.equal(keptBeside(weeks, 'week', '2026-12-06', 1), null); assert.equal(keptBeside(weeks, 'week', '2026-01-04', 1), null);
});

// ---- 서버와의 약속: 주소를 기억하는 가짜 서버 ----
function server(notes, owner = 'u') {
  const calls = [], state = {notes, onRead:null};
  const rt = {context:{read:() => ({user:{id:owner}, workspace:{id:'w'}})}, api:async (path, o = {}) => {
    const q = new URL(path, 'http://x').searchParams, method = o.method || 'GET'; calls.push({method, path, q, body:o.body});
    if (method === 'PATCH') { const n = state.notes.find(x => `eq.${x.id}` === q.get('id')); if (!n || `eq.${n.updated_at}` !== q.get('updated_at')) return []; Object.assign(n, structuredClone(o.body), {updated_at:new Date(Date.parse(n.updated_at) + 1000).toISOString()}); return [structuredClone(n)]; }
    const ids = q.get('id')?.slice(4, -1).split(','), select = q.get('select');
    let list = state.notes.filter(n => (ids ? ids.includes(n.id) : true));
    if (q.get('metadata->review->>from')) list = list.filter(n => `eq.${n.metadata.review.from}` === q.get('metadata->review->>from') && `eq.${n.metadata.review.kind}` === q.get('metadata->review->>kind'));
    const out = list.map(n => (select === 'id,updated_at' ? {id:n.id, updated_at:n.updated_at} : select.includes('start:') ? {id:n.id, updated_at:n.updated_at, kind:n.metadata.review.kind, start:n.metadata.review.from, kept:n.metadata[KEPT] ?? null} : n));
    await state.onRead?.(q); return structuredClone(out);
  }};
  return {rt, calls, state};
}
const {readKeeps, heldKeeps, noteSaved} = await import('../app/review-keep-data.js');
test('목록 읽기: 본문을 받지 않고, 두 번째부터는 번호와 고친 때만 묻고 달라진 줄만 받는다. 휴지통에 간 것은 빠진다', async () => {
  const a = note('week', '2026-12-06'), b = note('week', '2026-11-29'), {rt, calls, state} = server([a, b], 'list');
  a.metadata[KEPT] = kept('가'); b.metadata[KEPT] = kept('나');
  assert.equal(heldKeeps(rt), null);
  assert.equal((await readKeeps(rt)).length, 2);
  assert.equal(calls.length, 1);
  for (const c of calls) { const s = c.q.get('select'); assert.ok(!/raw_text|doc|\*|report|(^|,)metadata(,|$)/.test(s), s); }
  await readKeeps(rt);
  assert.deepEqual(calls.slice(1).map(c => c.q.get('select')), ['id,updated_at'], '바뀐 것이 없으면 요청 하나');
  b.metadata[KEPT].head = '다른 기기'; b.updated_at = '2026-12-22T00:00:00.000Z';
  assert.equal((await readKeeps(rt)).find(x => x.from === '2026-11-29').kept.head, '다른 기기');
  assert.equal(calls.at(-1).q.get('id'), `in.(${b.id})`);
  state.notes = [a]; assert.deepEqual((await readKeeps(rt)).map(x => x.from), ['2026-12-06']);
  assert.equal(heldKeeps(server([], 'other').rt), null, '다른 사람의 목록은 보이지 않는다');
});
test('읽는 사이 이 탭이 저장하면 저장 전 답으로 덮지 않는다', async () => {
  const a = note('week', '2026-12-06'), {rt, state} = server([a], 'race');
  a.metadata[KEPT] = kept('옛'); await readKeeps(rt);
  let once = true; state.onRead = async () => { if (!once) return; once = false; a.metadata[KEPT] = kept('새'); a.updated_at = '2026-12-23T00:00:00.000Z'; noteSaved(structuredClone(a), rt); };
  assert.equal((await readKeeps(rt))[0].kept.head, '새'); assert.equal(heldKeeps(rt)[0].kept.head, '새');
});
