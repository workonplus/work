// ORGNOW ④(요청 #4511): app/org-now-model.mjs 시험. 가짜 id·가짜 글만.
// 재료 지문은 서버 supabase/functions/ai-assist/org-now.ts와 같은 자료(tests/fixtures/org-now-key-cases.json)로 맞춘다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orgNowKey, passedCount, countToday, readSaved, fromServer, askPlan, hasOldSummary, numberer, recordsSig, isPast, md, mdRange, groupNext, madeLabel, keyInput, keepUpdates, keepLinks, keepDispute} from '../app/org-now-model.mjs';

const cases = JSON.parse(readFileSync(new URL('./fixtures/org-now-key-cases.json', import.meta.url), 'utf8'));
for (const c of cases.cases) test(`지문(서버와 같은 자료): ${c.name}`, () => assert.equal(orgNowKey(c.input), c.key));

const U = 'c0000000-0000-4000-8000-000000000001', N = 'c0000000-0000-4000-8000-000000000002';
const row = (over = {}) => ({
  now_text: '가상 조정 단계임\n다음 일정: 12.19 조정 회의',
  now_parts: {v: 1, state: {text: '가상 조정 단계임', ev: [0]}, next: [{day: '2026-12-19', text: '조정 회의', ev: [0, 1]}], promises: [{text: '자료 보내기', due: '2026-12-17', ev: [2]}]},
  now_evidence: [{kind: 'org_update', id: U}, {kind: 'note', id: N}, {kind: 'ledger', id: 'c0000000-0000-4000-8000-000000000003'}],
  now_key: 'k', now_at: '2026-12-15T01:00:00Z', now_day: '2026-12-15', now_count: 2, ...over,
});

test('저장된 문단 읽기: 모양이 맞으면 문장·다음 일정·약속·근거', () => {
  const s = readSaved(row());
  assert.equal(s.state.text, '가상 조정 단계임');
  assert.deepEqual(s.next, [{day: '2026-12-19', end: '2026-12-19', text: '조정 회의', ev: [0, 1]}]);
  assert.deepEqual(s.promises, [{text: '자료 보내기', due: '2026-12-17', ev: [2]}]);
  assert.equal(s.evidence.length, 3);
});
test('저장된 문단 읽기: 글이 없거나 모양이 틀리면 없는 것·이상한 줄은 버림', () => {
  assert.equal(readSaved(null), null);
  assert.equal(readSaved(row({now_text: '  '})), null);
  const s = readSaved(row({now_parts: {state: {text: '문장', ev: [9]}, next: [{day: '아님', text: 'x', ev: []}, {day: '2026-12-20', text: '', ev: []}], promises: [{text: '약속', due: 'bad', ev: [-1, 0]}]}}));
  assert.deepEqual(s.state.ev, []);
  assert.deepEqual(s.next, []);
  assert.deepEqual(s.promises, [{text: '약속', due: '', ev: [0]}]);
  const only = readSaved(row({now_parts: null}));
  assert.equal(only.state.text, '가상 조정 단계임', 'parts가 없으면 글 첫 줄');
  assert.equal(readSaved(row({now_evidence: [{kind: 'x', id: U}, {kind: 'note', id: 'bad'}]})).evidence.length, 0);
});
test('서버 답 → 문단', () => {
  assert.equal(fromServer({text: ''}), null);
  assert.equal(fromServer({text: 't', parts: row().now_parts, evidence: row().now_evidence, key: 'k2', at: 'a'}).key, 'k2');
});

const today = '2026-12-16';
test('부탁 판단: 지문이 같으면 안 부름', () => {
  const saved = readSaved(row({now_key: 'same'}));
  assert.equal(askPlan({saved, key: 'same', complete: true, materials: 3, today, row: row()}), 'none');
});
test('부탁 판단: 지문이 다르고 오늘 6번 안쪽이면 한 번 부름', () => {
  const saved = readSaved(row());
  assert.equal(askPlan({saved, key: 'other', complete: true, materials: 3, today, row: row({now_day: '2026-12-15', now_count: 6})}), 'ask', '어제 6번은 오늘 횟수 아님');
  assert.equal(askPlan({saved, key: 'other', complete: true, materials: 3, today, row: row({now_day: today, now_count: 5})}), 'ask');
  assert.equal(askPlan({saved: null, key: 'k', complete: true, materials: 1, today, row: null}), 'ask');
});
test('부탁 판단: 하루 6번 넘으면 안 부름', () => {
  assert.equal(askPlan({saved: readSaved(row()), key: 'other', complete: true, materials: 3, today, row: row({now_day: today, now_count: 6})}), 'none');
  assert.equal(countToday(row({now_day: today, now_count: 6}), today), 6);
});
test('부탁 판단: 덜 읽었으면 안 부름, 기록이 없으면 AI 아님(저장된 것이 있으면 비우기만)', () => {
  assert.equal(askPlan({saved: readSaved(row()), key: 'x', complete: false, materials: 3, today, row: row()}), 'none');
  assert.equal(askPlan({saved: null, key: 'x', complete: true, materials: 0, today, row: null}), 'none');
  assert.equal(askPlan({saved: readSaved(row()), key: 'x', complete: true, materials: 0, today, row: row()}), 'clear');
});

test('지난 다음 일정 수가 지문에 들어가 일정이 지나면 지문이 달라진다', () => {
  const parts = row().now_parts;
  assert.equal(passedCount(parts, '2026-12-19'), 0);
  assert.equal(passedCount(parts, '2026-12-20'), 1);
  const base = {updates: [], links: [], promises: [], dispute: null};
  assert.notEqual(orgNowKey({...base, passed: 0}), orgNowKey({...base, passed: 1}));
  assert.equal(isPast('2026-12-15', today), true);
  assert.equal(isPast(today, today), false);
});

test('읽은 줄 거르기와 지문 입력: 다른 조직·id 아닌 줄은 세지 않는다', () => {
  assert.equal(keepUpdates([{id: U, organization_id: 'O1'}, {id: 'bad', organization_id: 'o1'}, {id: N, organization_id: 'o2'}], 'o1').length, 1);
  assert.equal(keepLinks([{id: U, workspace_id: 'W', organization_id: 'o', note_id: N, note: {id: N, workspace_id: 'w'}}, {id: U, workspace_id: 'w', organization_id: 'o', note_id: N, note: {id: U, workspace_id: 'w'}}], 'w', 'o').length, 1);
  assert.equal(keepDispute([{id: 'bad'}, {id: U, organization_id: 'o', stage_name: '조정', stage_date: '2026-12-03'}], 'o').id, U);
  const k = keyInput({updates: [], links: [], promises: [], dispute: null, saved: {now_parts: row().now_parts}, today: '2026-12-20'});
  assert.equal(k.passed, 1);
});

test('이전 요약: 두 칸이 모두 비면 그리지 않음', () => {
  assert.equal(hasOldSummary({recent_month_summary: null, year_summary: '  '}), false);
  assert.equal(hasOldSummary({recent_month_summary: '', year_summary: '올해 글'}), true);
  assert.equal(hasOldSummary(null), false);
});
test('번호 ①②: 처음 나온 순서, 같은 근거는 같은 번호', () => {
  const n = numberer();
  assert.deepEqual([n(5), n(2), n(5), n(7)], ['①', '②', '①', '③']);
});
test('기록 서명: 고침·새 기록·지움이면 달라지고 같으면 같다', () => {
  const a = [{id: 'a', updated_at: 't1', raw_text: 'abc'}], l = [{note_id: 'n', summary: 's'}];
  assert.equal(recordsSig(a, l), recordsSig([...a], [...l]));
  assert.notEqual(recordsSig(a, l), recordsSig([{...a[0], updated_at: 't2'}], l));
  assert.notEqual(recordsSig(a, l), recordsSig([...a, {id: 'b'}], l));
  assert.notEqual(recordsSig(a, l), recordsSig([], l));
  assert.equal(md('2026-12-05'), '12.5.');
  assert.equal(madeLabel('2026-12-15'), '12.15. 정리');
  assert.equal(madeLabel(''), '');
});

test('저장된 문단을 읽어도 원래 parts가 남아 지난 일정 수가 서버와 같게 센다', () => {
  const s = readSaved(row());
  assert.equal(passedCount(s.parts, '2026-12-20'), 1);
  assert.equal(keyInput({updates: [], links: [], promises: [], dispute: null, saved: {now_parts: s.parts}, today: '2026-12-20'}).passed, 1);
});

test('다음 일정 기간 묶기(ORGNOWDAYS)', () => {
  const r = (day, text = '가 투표 진행', ev = [0]) => ({day, text, ev});
  const g = groupNext([r('2026-12-21'), r('2026-12-22'), r('2026-12-23')]);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].day, g[0].end], ['2026-12-21', '2026-12-23']);
  assert.equal(mdRange(g[0].day, g[0].end), '12.21~12.23');
  assert.equal(groupNext([r('2026-12-21'), r('2026-12-23')]).length, 2);              // 끊긴 날짜
  assert.equal(groupNext([r('2026-12-21'), r('2026-12-22', '다른 글')]).length, 2);   // 글 다름
  assert.equal(groupNext([r('2026-12-21'), r('2026-12-22', '가 투표 진행', [1])]).length, 2); // 근거 다름
  assert.equal(groupNext([r('2026-12-31'), r('2027-01-01')]).length, 1);              // 해 넘김
  assert.equal(mdRange('2026-12-21', '2026-12-21'), '12.21.');
  const saved = readSaved({now_text: 'x', now_parts: {state: {text: 's'}, next: [r('2026-12-23'), r('2026-12-21'), r('2026-12-22')]}, now_evidence: [{kind: 'ledger', id: '11111111-1111-4111-8111-111111111111'}]});
  assert.equal(saved.next.length, 1);
});
