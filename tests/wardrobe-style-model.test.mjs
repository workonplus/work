// 옷장 [스타일]의 계산(app/wardrobe-style-model.mjs)과 서버 길(app/wardrobe-style-data.js) — 화면 없는 시험. 가짜 옷·가짜 글만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buyShape, buysShown, cleanStyle, goneMark, HAVE, linkOf, NO, swapsFor, tipsShown, weekOf, weeksOf, WEEKS_MAX} from '../app/wardrobe-style-model.mjs';

const tip = (n, wear, extra = {}) => ({n, about: 'layer', say: `가상 조언 ${n}`, how: [{part: '소매', text: '한 번 접는다.'}, {part: '', text: 'x'}], wear, from: 'r1', ...extra});
const buy = (key, extra = {}) => ({key, kind: '로퍼', color: '갈색', material: '가죽', fit: '보통', low: 10, high: 18, why: '가상 이유', wear: ['a', 'b'], ...extra});
const read = (id, extra = {}) => ({id, title: `가상 글 ${id}`, publisher: '가상잡지', url: 'https://example.com/x', day: '2026-10-05', line: '한 줄', ...extra});

test('weekOf: 어느 날이든 그 주 월요일, 틀린 날은 빈칸', () => {
  assert.deepEqual(['2026-10-05', '2026-10-06', '2026-10-11', '2026-10-12', '2027-01-01'].map(weekOf), ['2026-10-05', '2026-10-05', '2026-10-05', '2026-10-12', '2026-12-28']);
  assert.deepEqual(['', null, '2026-13-40', '10-05'].map(weekOf), ['', '', '', '']);
});
test('cleanStyle: 모양이 틀린 줄만 버리고, 볼 것이 없으면 null', () => {
  const got = cleanStyle({v: 1, tips: [tip(1, ['a', 'b']), tip(1, ['a', 'c']), tip(2, ['a']), tip(3, ['a', 'a']), tip(0, ['a', 'b']), tip(4, ['a', 'b'], {say: ' '}), null], buys: [buy('loafer:9'), buy('loafer:9'), buy('나쁜 열쇠'), buy('belt:1', {low: 3, high: 3, material: ''}), buy('cap:2', {low: null})], reads: [read('r1'), read('r2', {url: 'javascript:alert(1)'}), read('r3', {title: ''})]});
  assert.deepEqual(got.tips.map(t => [t.n, t.how]), [[1, [{part: '소매', text: '한 번 접는다.'}]]]);
  assert.deepEqual(got.buys.map(b => [b.key, b.name, b.price]), [['loafer:9', '갈색 가죽 로퍼', '10만~18만 원'], ['belt:1', '갈색 로퍼', '3만 원'], ['cap:2', '갈색 가죽 로퍼', '']]);
  assert.deepEqual(got.reads.map(r => r.id), ['r1']);
  for (const bad of [null, 'x', {}, {tips: 'x', buys: {}, reads: [1]}]) assert.equal(cleanStyle(bad), null);
});
test('linkOf: http(s)만', () => { assert.equal(linkOf('https://example.com/a?b=1'), 'https://example.com/a?b=1'); for (const v of ['javascript:alert(1)', 'data:text/html,x', '/a', '', null]) assert.equal(linkOf(v), ''); });
test('weeksOf: 새 주부터, 월요일 줄만, 빈 묶음은 빼고 정해진 수까지', () => {
  const style = {tips: [tip(1, ['a', 'b'])]}, days = Array.from({length: 15}, (_, i) => new Date(Date.UTC(2026, 6, 6 + i * 7)).toISOString().slice(0, 10));
  const got = weeksOf([...days.map(day => ({day, style})), {day: '2026-10-06', style}, {day: '2026-12-07', style: {}}, null]);
  assert.equal(got.length, WEEKS_MAX); assert.equal(got[0].week, days.at(-1)); assert.deepEqual([...got].sort((a, b) => b.week.localeCompare(a.week)), got);
});
test('보일 것: 한 벌이라도 없으면 조언을 숨기고, 살 것은 없는 옷만 뺀다', () => {
  const w = cleanStyle({tips: [tip(1, ['a', 'b']), tip(2, ['a', 'gone'])], buys: [buy('loafer:9', {wear: ['a', 'gone']})]}), can = id => id !== 'gone';
  assert.deepEqual(tipsShown(w, can).map(t => t.n), [1]); assert.deepEqual(buysShown(w, new Map(), can)[0].wear, ['a']); assert.deepEqual(tipsShown(null, can), []);
});
test('[이미 있음]은 그 종류·색만, [필요 없음]은 그 종류 모두 다시 보이지 않는다', () => {
  const w = cleanStyle({buys: [buy('loafer:9'), buy('loafer:1'), buy('belt:9')]}), left = (...g) => buysShown(w, new Map(g.map(x => [x.key, x.value])), () => true).map(b => b.key);
  assert.deepEqual(goneMark(HAVE, 'loafer:9'), {key: 'have:loafer:9', value: 1}); assert.deepEqual(goneMark(NO, 'loafer:9'), {key: 'skip:loafer', value: -1});
  assert.deepEqual(left(goneMark(HAVE, 'loafer:9')), ['loafer:1', 'belt:9']); assert.deepEqual(left(goneMark(NO, 'loafer:9')), ['belt:9']);
});
// 서버가 내는 종류 이름 모두(supabase/functions/ai-assist/wardrobe-style.ts BUY_KINDS).
test('buyShape: 서버가 내는 살 것 종류마다 맞는 아이콘 모양', () => {
  const want = {outer: '코트 패딩 블레이저 재킷 바람막이', top: '터틀넥 가디건 니트 맨투맨 후드 셔츠 카라티 티셔츠', bottom: '청바지 슬랙스 코듀로이_바지 면바지 반바지', shoes: '운동화 로퍼 구두 부츠 샌들', hat: '볼캡 비니', acc: '목도리 장갑 벨트 가방 양말'};
  for (const [shape, names] of Object.entries(want)) for (const name of names.split(' ')) assert.equal(buyShape(name.replace('_', ' ')), shape, name);
});

test('고른 이유: 문장만 셋까지 읽고, 옛 주(이유 없음)는 빈 목록으로 그대로 열린다', () => {
  const why = got => cleanStyle({tips: [tip(1, ['a', 'b'], got)]}).tips[0].why;
  assert.deepEqual(why({}), []); assert.deepEqual(why({why: 'x'}), []); assert.deepEqual(why({why: [{by: 'color', text: ' 회색 니트라  차분해요. '}, {text: 1}, null, {text: '둘.'}, {text: '셋.'}, {text: '넷.'}]}), ['회색 니트라 차분해요.', '둘.', '셋.']);
});
test('swapsFor: 같은 자리의 옷만, 나머지 옷과 함께 입을 수 있는 것만, 같은 줄 먼저', () => {
  const c = (id, slot, part = slot) => ({id, slot, part}), all = [c('니트1', 'knit'), c('니트2', 'knit'), c('플리스', 'knit', 'mid'), c('셔츠1', 'shirt'), c('셔츠2', 'shirt'), c('티1', 'tee'), c('유니폼', 'tee', 'kit'), c('맨투맨', 'tee', 'sweat'), c('바지1', 'bottom'), c('바지2', 'bottom'), c('코트', 'outer'), c('부츠', 'shoes'), c('벨트', 'acc'), c('목도리', 'acc')], of = id => all.find(x => x.id === id), run = (wear, from) => swapsFor(wear.map(of), from, all).map(x => x.id);
  assert.deepEqual(run(['니트1', '셔츠1', '바지1'], '니트1'), ['니트1', '니트2', '플리스', '티1', '유니폼', '맨투맨'], '셔츠 줄은 이미 입어서 빠짐');
  assert.deepEqual(run(['니트1', '셔츠1', '바지1'], '셔츠1'), ['셔츠1', '셔츠2', '플리스', '티1', '유니폼', '맨투맨'], '니트 두 벌은 안 되고 플리스는 됨');
  assert.deepEqual(run(['맨투맨', '티1', '바지1'], '맨투맨'), ['맨투맨', '니트1', '니트2', '플리스', '셔츠1', '셔츠2']); assert.deepEqual(run(['니트1', '바지1'], '바지1'), ['바지1', '바지2']);
  assert.deepEqual(run(['니트1', '코트'], '코트'), ['코트']); assert.deepEqual(run(['니트1', '벨트'], '벨트'), ['벨트', '목도리']); assert.deepEqual(run(['니트1'], '없음'), []);
});

// ---------- 서버 길 ----------
globalThis.window ??= new EventTarget();
const {makeStyle, readStyle, saveMark} = await import('../app/wardrobe-style-data.js');
const rtOf = api => ({context: {read: () => ({workspace: {id: 'w1'}})}, api});
test('readStyle: 내 작업공간의 저장된 주와 누른 것만 읽고, 적용 전 서버는 고장이 아니다', async () => {
  const seen = [], rt = rtOf(async url => { seen.push(url); return url.includes('feedback') ? [{target_key: 'have:loafer:9', rating: 1}, {target_key: 'x', rating: 5}] : [{day: '2026-10-05', style: {tips: [tip(1, ['a', 'b'])]}}]; });
  const got = await readStyle(rt); assert.equal(got.able, true); assert.equal(got.weeks[0].week, '2026-10-05'); assert.deepEqual([...got.marks], [['have:loafer:9', 1]]); assert.ok(seen.every(u => u.includes('workspace_id=eq.w1'))); assert.ok(seen.some(u => u.includes('place=eq.wardrobe')));
  for (const status of [400, 404]) assert.equal((await readStyle(rtOf(async () => { throw Object.assign(new Error('x'), {status}); }))).able, false);
  await assert.rejects(readStyle(rtOf(async () => { throw Object.assign(new Error('x'), {status: 500}); })));
});
test('makeStyle: 날짜만 보내고, 묶음이 아니면 까닭만 돌려준다', async () => {
  const sent = [], call = data => async body => { sent.push(body); return data; };
  assert.equal((await makeStyle('2026-10-06', {rt: {}, call: call({ok: true, data: {made: '2026-10-05', style: {tips: [tip(1, ['a', 'b'])]}}})})).week.week, '2026-10-05');
  assert.deepEqual(await makeStyle('2026-10-06', {rt: {}, call: call({ok: true, data: {made: '2026-09-28', skipped: 'wait', style: {tips: [tip(1, ['a', 'b'])]}}})}), {code: 'wait'}, '앞 주를 대신 주면 이번 주로 적지 않는다'); assert.deepEqual(sent[0], {kind: 'wardrobe_style', day: '2026-10-06'});
  assert.deepEqual(await makeStyle('2026-10-06', {rt: {}, call: call({ok: false, code: 'daily_limit'})}), {code: 'daily_limit'}); assert.deepEqual(await makeStyle('2026-10-06', {rt: {}, call: async () => { throw new Error('x'); }}), {code: 'none'});
});
test('saveMark: 지우고 다시 넣는다(0이면 지우기만)', async () => {
  const calls = [], rt = rtOf(async (url, o) => { calls.push([o.method, url.includes('target_key=eq.buy%3Aloafer%3A9'), o.body?.rating]); return null; });
  await saveMark('buy:loafer:9', -1, rt); await saveMark('buy:loafer:9', 0, rt); assert.deepEqual(calls, [['DELETE', true, undefined], ['POST', false, -1], ['DELETE', true, undefined]]);
});
