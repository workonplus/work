// FORGETWORK ③-b(요청 #4411): 잊지 말기 '교섭 건에 넣을까요?' 줄의 글자·거르기(app/forget-bargain-model.mjs). 지어낸 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanHints, hintLine, hintRefusal, HINT_ACTS, HINT_TEXT} from '../app/forget-bargain-model.mjs';

const C1 = '11111111-1111-4111-8111-111111111111', O1 = '22222222-2222-4222-8222-222222222222';
const H = (n, o = {}) => ({id: `00000000-0000-4000-8000-00000000000${n}`, case_id: C1, field: 'tentative_on', value_day: '2026-12-12', basis: '가상지부 어제 잠정합의', origin: 'telegram', status: 'open', created_at: `2026-12-13T0${n}:00:00Z`, ...o});
const cases = [{id: C1, title: '2026 임금교섭', organization_id: O1}], orgs = [{id: O1, name: '가상지부'}];

test('줄: 조직 · 건 — 칸 이름 날짜, 근거 한 줄. 새 것이 위, 모양이 다르거나 건을 못 찾은 줄은 뺀다', () => {
  const list = cleanHints([H(1), H(2, {field: 'signed_on', value_day: '2026-12-20', origin: 'call', basis: '조인식\u202e 했습니다\n끝'}), H(3, {status: 'applied'}), H(4, {field: 'status'}), H(5, {value_day: '12/12'}),
    H(6, {case_id: '99999999-9999-4999-8999-999999999999'}), {...H(7), id: 'x'}, null], cases, orgs);
  assert.deepEqual(list.map(h => h.id.slice(-1)), ['2', '1']);
  assert.deepEqual(hintLine(list[1]), {body: '가상지부 · 2026 임금교섭 — 잠정합의 12/12', meta: '근거: "가상지부 어제 잠정합의" (텔레그램)'});
  assert.deepEqual(hintLine(list[0]), {body: '가상지부 · 2026 임금교섭 — 조인 12/20', meta: '근거: "조인식 했습니다 끝" (통화)'});
  assert.equal(hintLine(cleanHints([H(1)], cases, [])[0]).body, '2026 임금교섭 — 잠정합의 12/12');
  assert.deepEqual(cleanHints(null), []); assert.deepEqual(cleanHints([H(1)], [], orgs), []);
});
test('버튼은 [넣기][아님] 둘, 안 된 까닭은 한 줄로', () => {
  assert.deepEqual(HINT_ACTS.map(a => a[1]), ['넣기', '아님']); assert.equal(HINT_TEXT.group, '교섭 건에 넣을까요?');
  assert.match(hintRefusal('FILLED'), /이미 날짜가 있어요/); assert.match(hintRefusal('DECIDED'), /이미 처리한/); assert.match(hintRefusal(''), /넣지 못했어요/);
});
