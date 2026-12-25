// 약속 이력 한 장(요청 #4696) 글 계산: 모르는 칸은 비우고, 안 지킴은 말한 기한이 지난 것만, 복사 글에는 통화·내부 줄이 없다. 모두 지어낸 자료.
import test from 'node:test';
import assert from 'node:assert/strict';
import {historyView} from '../app/promise-history-model.mjs';
import {PROMISE_MENU, closePromise, promiseCloseTo} from '../app/forget-promise-model.mjs';
const T = '2026-12-17';
const line = o => ({day: null, by: null, place: null, quotes: [], source: '가상 원문', location: '', closed: false, skip: null, ...o});
const raw = o => ({id: 'a', title: '점검표 공개', counterparty: '가상회사', status: 'waiting', due: '2026-12-10', check: null, count: 2, delays: 1,
  lines: [line({day: '2026-12-03', place: '3차 협의'}), line({day: '2026-11-12', place: '2차 협의', by: '본부장'})], others: {kept: 0, late: 0, waiting: 0, rows: []}, copy: {title: '점검표 공개', due: '2026-12-10'}, ...o});

test('숫자 줄과 머리: 약속·미룸·안 지킴, 0이면 쓰지 않음', () => {
  const v = historyView(raw(), T);
  assert.deepEqual([v.meta, v.times, v.moved, v.state], ['가상회사 · 기한 12/10', '약속 2번', '기한 1번 미룸', '안 지킴 · 7일 지남']);
  const z = historyView(raw({count: 0, delays: 0, lines: [], due: null, check: '2026-12-01'}), T);
  assert.deepEqual([z.meta, z.times, z.moved, z.state, z.copy.text], ['가상회사 · 확인할 때 12/1', '', '', '', '']);
  assert.equal(historyView(raw({due: T}), T).state, '', '기한 날은 지난 것이 아님');
  assert.equal(historyView(raw({status: 'fulfilled'}), T).state, '지킴');
  // 내가 2주 미룬 약속: 말한 기한과 확인할 때를 함께.
  assert.equal(historyView(raw({check: '2026-12-31'}), T).meta, '가상회사 · 기한 12/10 · 확인할 때 12/31');
});
test('줄: 모르는 칸은 비우고, 자리를 모르면 원문 이름, 지킴을 알린 줄은 꼬리표', () => {
  const v = historyView(raw({status: 'fulfilled', lines: [line({closed: true, day: '2025-12-09', location: 'web2:work:11111111-1111-4111-8111-111111111111', source: '업무일지 한 줄'}), line({source: '가상 공문'}), line({location: 'https://example.org/a'})]}), T);
  assert.deepEqual(v.lines.map(l => [l.meta, l.tag, !!l.src, l.href]), [['25/12/9 · 업무일지 한 줄', '지킴', true, ''], ['가상 공문', '', false, ''], ['가상 원문', '', false, 'https://example.org/a']]);
});
test('글로 복사: 정해진 틀, 통화·내부 줄을 빼고 건수를 적음, 받침에 맞는 조사', () => {
  assert.equal(historyView(raw(), T).copy.text, "가상회사는 11월 12일 2차 협의 등 2차례에 걸쳐 '점검표 공개'를 약속함. 약속한 날은 11월 12일, 12월 3일임. 기한은 12월 10일이며, 12월 17일 현재 지킨 기록이 없음.");
  const v = historyView(raw({counterparty: '가상기관', copy: {title: '일정 확인', due: null}, lines: [line({day: '2026-12-05', skip: 'call', place: '비밀 통화'}), line({day: '2026-12-04', skip: 'internal', place: '비밀 회의'}), line({day: '2025-12-01'}), line({day: '2026-12-09', closed: true, skip: 'call'})]}), T);
  assert.equal(v.copy.text, "가상기관은 2025년 12월 1일에 '일정 확인'을 약속함."); assert.equal(v.copy.skipped, '2건 뺌(통화·내부)');
  assert.doesNotMatch(v.copy.text, /비밀/);
  // 남는 줄이 없거나 제목이 통화·내부에서만 나왔으면 복사할 글이 없다.
  assert.equal(historyView(raw({copy: {title: null, due: null}}), T).copy.text, '');
  assert.equal(historyView(raw({lines: [line({skip: 'call'})]}), T).copy.text, '');
});
test('다른 약속: 있는 것만 세어 적고, 모양이 틀린 답은 null(없음으로 말하지 않게)', () => {
  const v = historyView(raw({others: {kept: 4, late: 1, waiting: 0, rows: [{id: 'b', title: '가', state: 'late', due: '2026-12-01'}, {id: 'c', title: '나', state: 'kept'}, {id: 'd', title: '다', state: 'x'}]}}), T);
  assert.equal(v.others.text, '지킴 4 · 안 지킴 1'); assert.deepEqual(v.others.rows.map(r => [r.id, r.stateText, r.when]), [['b', '안 지킴', '기한 12/1'], ['c', '지킴', '']]);
  for (const bad of [null, {}, [], raw({lines: null}), raw({others: null}), raw({title: ''})]) assert.equal(historyView(bad, T), null);
});
test('2주 뒤에 다시: 있는 닫기 함수에 later 하나, 다른 값은 보내지 않는다', async () => {
  assert.deepEqual(PROMISE_MENU.map(m => m.label), ['열기', '2주 뒤에 다시']); assert.equal(promiseCloseTo('promise-later'), 'later');
  const sent = [], rt = {api: async (path, o) => { sent.push([path, o.body]); return {ok: true, id: 'n'}; }};
  assert.equal(await closePromise({rt, id: 'a', to: 'later'}), 'n'); await assert.rejects(closePromise({rt, id: 'a', to: 'waiting'}));
  assert.deepEqual(sent, [['/rest/v1/rpc/app_ledger_commitment_close', {p_record_id: 'a', p_to: 'later'}]]);
});
