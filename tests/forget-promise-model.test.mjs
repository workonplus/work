// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 잊지 말기 안 '지난 약속' 묶음 계산(app/forget-promise-model.mjs).
// 가짜 자료만(가상지부·가상회사).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readPromises, promiseGroup, PROMISE_CAP, PROMISE_ROWS, PROMISE_ACTS, promiseCloseTo, promisePatchPath, movePromise, withoutPromise, withPromise, PROMISE_DONE_TEXT} from '../app/forget-promise-model.mjs';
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

test('잊지 말기 숫자에는 세지 않는다([지킴]·[됐어]가 생겨도 그대로) — forgetOpenCount는 약속을 받지 않는다', () => {
  assert.equal(forgetOpenCount({family: null, updates: [''], upcoming: [{kind: 'event', id: 'a', day: '2026-12-21'}, {kind: 'task', id: 'b', day: '2026-12-21'}], waiting: [{id: 'w', said: '2026-12-01'}], promises: [{}, {}, {}]}), 4);
  const src = readFileSync(new URL('../app/inbox-count.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /promise/i);
});

test('모델은 순수: DOM·기기 저장을 쓰지 않는다', () => {
  const src = readFileSync(new URL('../app/forget-promise-model.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /document\.|window\.|Storage\b/);
});

// 요청 4905번(2026-12-21 사용자 결정 "지난 약속을 개발툴 통해서만 없앨 수 있는게 좀 불편"): 줄 버튼 [지킴]·[됐어].
test('[지킴]·[됐어] 두 버튼, 상태 값은 지킴=fulfilled·됐어=cancelled, 그 밖의 동작은 없음', () => {
  assert.deepEqual(PROMISE_ACTS.map(([, label]) => label), ['지킴', '됐어']);
  assert.equal(promiseCloseTo('promise-kept'), 'fulfilled');
  assert.equal(promiseCloseTo('promise-dropped'), 'cancelled');
  assert.equal(promiseCloseTo('promise-broken'), '');
  assert.equal(promiseCloseTo('delete'), '');
  assert.equal(PROMISE_DONE_TEXT.fulfilled, '지킨 약속으로 옮겼어요.');
  assert.equal(PROMISE_DONE_TEXT.cancelled, '기다리지 않기로 했어요.');
});

test('고치는 길: 주인 작업공간·그 약속 하나·지금 상태가 맞을 때만(덮어쓰기 막기), 바꾸는 칸은 상태 하나', async () => {
  assert.equal(promisePatchPath('ws-1', 'r-1', 'waiting'), '/rest/v1/app_ledger_records?id=eq.r-1&workspace_id=eq.ws-1&kind=eq.commitment&commitment_status=eq.waiting&select=id');
  assert.equal(promisePatchPath('', 'r-1', 'waiting'), '');
  assert.equal(promisePatchPath('ws-1', '', 'waiting'), '');
  assert.equal(promisePatchPath('ws-1', 'r-1', 'broken'), '');
  assert.equal(promisePatchPath('ws-1', 'r-1', 'waiting&x=1'), '');
  const asked = [];
  const rt = {api: async (p, opts) => { asked.push([p, opts]); return [{id: 'r-1'}]; }};
  await movePromise({rt, workspaceId: 'ws-1', id: 'r-1', from: 'waiting', to: 'fulfilled'});
  assert.equal(asked[0][0], promisePatchPath('ws-1', 'r-1', 'waiting'));
  assert.equal(asked[0][1].method, 'PATCH');
  assert.equal(asked[0][1].prefer, 'return=representation');
  assert.deepEqual(asked[0][1].body, {commitment_status: 'fulfilled'});
  // 되돌리기: 내가 바꾼 그 상태인 것만 기다림으로.
  await movePromise({rt, workspaceId: 'ws-1', id: 'r-1', from: 'fulfilled', to: 'waiting'});
  assert.match(asked[1][0], /commitment_status=eq\.fulfilled/);
  assert.deepEqual(asked[1][1].body, {commitment_status: 'waiting'});
  await movePromise({rt, workspaceId: 'ws-1', id: 'r-1', from: 'waiting', to: 'cancelled'});
  await movePromise({rt, workspaceId: 'ws-1', id: 'r-1', from: 'cancelled', to: 'waiting'});
  assert.equal(asked.length, 4);
});

test('허용 밖 움직임·0줄(그사이 바뀜·남의 것)·서버 거절은 실패로 던진다', async () => {
  const rt = rows => ({api: async () => rows});
  for (const [from, to] of [['waiting', 'broken'], ['fulfilled', 'cancelled'], ['broken', 'waiting'], ['waiting', 'waiting'], ['', 'fulfilled']])
    await assert.rejects(movePromise({rt: rt([{id: 'r'}]), workspaceId: 'ws', id: 'r', from, to}), new RegExp('bad'));
  await assert.rejects(movePromise({rt: rt([]), workspaceId: 'ws', id: 'r', from: 'waiting', to: 'fulfilled'}), /not saved/);
  await assert.rejects(movePromise({rt: rt([{id: 'r'}, {id: 's'}]), workspaceId: 'ws', id: 'r', from: 'waiting', to: 'fulfilled'}), /not saved/);
  await assert.rejects(movePromise({rt: {api: async () => { throw new Error('403'); }}, workspaceId: 'ws', id: 'r', from: 'waiting', to: 'fulfilled'}), /403/);
  await assert.rejects(movePromise({rt: rt([{id: 'r'}]), workspaceId: '', id: 'r', from: 'waiting', to: 'fulfilled'}), /bad target/);
});

test('줄 빼기·제자리 넣기: 숫자도 함께, 원래 재료는 그대로, 같은 줄은 두 번 넣지 않음', () => {
  const items = Array.from({length: 7}, (_, i) => row(`p${i}`, `약속 ${i}`, '상대', '2026-12-10'));
  const base = {status: 'ok', count: 7, items};
  const cut = withoutPromise(base, 'p2');
  assert.equal(cut.index, 2);
  assert.equal(cut.item.id, 'p2');
  assert.equal(cut.promises.count, 6);
  assert.deepEqual(cut.promises.items.map(x => x.id), ['p0', 'p1', 'p3', 'p4', 'p5', 'p6']);
  assert.equal(base.items.length, 7);
  // 빠진 자리를 다음 줄이 채운다(5줄 + 그 밖 1건).
  const g = promiseGroup(cut.promises, TODAY);
  assert.deepEqual(g.rows.map(r => r.id), ['p0', 'p1', 'p3', 'p4', 'p5']);
  assert.equal(g.more, '그 밖 1건');
  const back = withPromise(cut.promises, cut.item, cut.index);
  assert.deepEqual(back.items.map(x => x.id), items.map(x => x.id));
  assert.equal(back.count, 7);
  assert.equal(withPromise(back, cut.item, 0), back);
  assert.equal(withoutPromise(base, 'none').item, null);
  assert.equal(withoutPromise({status: 'failed'}, 'p1').item, null);
  // 마지막 한 줄을 빼면 묶음이 없어지고, 되돌리면 다시 생긴다.
  const one = withoutPromise({status: 'ok', count: 1, items: [items[0]]}, 'p0');
  assert.equal(promiseGroup(one.promises, TODAY), null);
  assert.equal(promiseGroup(withPromise(one.promises, one.item, 0), TODAY).count, 1);
});
