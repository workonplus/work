// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 잊지 말기 안 '지난 약속' 묶음 계산(app/forget-promise-model.mjs).
// 가짜 자료만(가상지부·가상회사).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readPromises, promiseGroup, PROMISE_CAP, PROMISE_ROWS} from '../app/forget-promise-model.mjs';
import {overdueRecordsPath} from '../app/ledger-browse-model.mjs';
import {forgetOpenCount} from '../app/inbox-count.js';

const TODAY = '2026-12-16';
const row = (id, title, who, day) => ({id, title, counterparty: who, followUpOn: day});

test('묶음: 제목 + 아래 작은 줄 `확인일(n일 지남) · 상대`, 상대가 없으면 확인일만', () => {
  const g = promiseGroup({status: 'ok', count: 2, items: [row('p1', '가상회사 견적 회신', '가상회사 담당', '2026-12-13'), row('p2', '시안 전달', '', '2026-12-15')]}, TODAY);
  assert.equal(g.countText, '2');
  assert.deepEqual(g.rows.map(r => [r.title, r.meta]), [['가상회사 견적 회신', '12-13(3일 지남) · 가상회사 담당'], ['시안 전달', '12-15(1일 지남)']]);
  assert.equal(g.more, '');
});

test('5줄까지, 나머지는 그 밖 n건(5건이면 없음)', () => {
  const items = Array.from({length: 7}, (_, i) => row(`p${i}`, `약속 ${i}`, '상대', '2026-12-10'));
  const g = promiseGroup({status: 'ok', count: 7, items}, TODAY);
  assert.equal(g.rows.length, PROMISE_ROWS);
  assert.equal(g.more, '그 밖 2건');
  assert.equal(promiseGroup({status: 'ok', count: 5, items: items.slice(0, 5)}, TODAY).more, '');
});

test('숫자는 상한까지만 세고 넘으면 99+, 약속이 없거나 못 받았으면 묶음 없음', () => {
  const items = Array.from({length: 5}, (_, i) => row(`p${i}`, `약속 ${i}`, '', '2026-12-10'));
  const g = promiseGroup({status: 'ok', count: PROMISE_CAP, items}, TODAY);
  assert.equal(g.countText, '99+');
  assert.equal(g.more, '그 밖 95건');
  assert.equal(promiseGroup({status: 'ok', count: 0, items: []}, TODAY), null);
  assert.equal(promiseGroup({status: 'failed'}, TODAY), null);
  assert.equal(promiseGroup({status: 'loading'}, TODAY), null);
  assert.equal(promiseGroup(null, TODAY), null);
});

test('읽기: 원장 안 지킨 약속과 같은 경로(제목·상대·확인일), 주인 작업공간 하나, 못 받으면 failed', async () => {
  const path = overdueRecordsPath('ws-1', TODAY, PROMISE_CAP);
  assert.match(path, /select=[^&]*title[^&]*counterparty[^&]*follow_up_on/);
  assert.match(path, /workspace_id=eq\.ws-1&kind=eq\.commitment&commitment_status=eq\.waiting&validity=in\.\(current,needs_check\)&follow_up_on=lt\.2026-12-16/);
  const asked = [];
  const rt = {api: async (p, opts) => { asked.push([p, opts]); return [{id: 'a', title: '약속 가', counterparty: '상대 가', follow_up_on: '2026-12-10'}, {id: 'b', title: '약속 나', follow_up_on: '2026-12-11'}]; }};
  const got = await readPromises({rt, workspaceId: 'ws-1', today: TODAY});
  assert.equal(got.status, 'ok');
  assert.equal(got.count, 2);
  assert.deepEqual(got.items[0], {id: 'a', title: '약속 가', counterparty: '상대 가', followUpOn: '2026-12-10'});
  assert.equal(asked[0][0], path);
  assert.deepEqual(await readPromises({rt: {api: async () => { throw new Error('401'); }}, workspaceId: 'ws-1', today: TODAY}), {status: 'failed'});
  assert.deepEqual(await readPromises({rt: {api: async () => ({})}, workspaceId: 'ws-1', today: TODAY}), {status: 'failed'});
  assert.deepEqual(await readPromises({rt, workspaceId: '', today: TODAY}), {status: 'failed'});
});

test('잊지 말기 숫자에는 세지 않는다(보기만 하는 줄) — forgetOpenCount는 약속을 받지 않는다', () => {
  assert.equal(forgetOpenCount({family: null, updates: 1, upcoming: 2, waiting: 1, promises: 9}), 4);
  const src = readFileSync(new URL('../app/inbox-count.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /promise/i);
});

test('모델은 순수: DOM·기기 저장을 쓰지 않는다', () => {
  const src = readFileSync(new URL('../app/forget-promise-model.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /document\.|window\.|Storage\b/);
});
