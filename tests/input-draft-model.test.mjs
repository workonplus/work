// 요청 #5020 쓰던 글 임시 저장: 창 하나의 규칙(app/input-draft-model.mjs, 설계 docs/design/input-resume.md 3-2·3-3절). 가짜 서버는 DB 함수와 같은 답을 낸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftKeeper, createDropper, takeDraft, textMark, saveOutcome, writtenElsewhere, justWritten, KEEPALIVE_BYTES, DRAFT_MAX_MS, DROP_TRIES} from '../app/input-draft-model.mjs';

function server() {
  const rows = new Map(), log = [];
  let fail = 0, hold = null;
  const api = {
    save({p_id, p_seq, p_kind, p_target, p_base, p_body}) {
      const r = rows.get(p_id);
      if (r) { if (!r.body) return 'closed'; if (p_seq <= r.seq) return 'stale'; Object.assign(r, {seq: p_seq, base: p_base, body: p_body}); return 'saved'; }
      if (p_target && [...rows.values()].some(x => x.body && x.kind === p_kind && x.target === p_target)) return 'other';
      if ([...rows.values()].filter(x => x.body).length >= 50) return 'full';
      rows.set(p_id, {seq: p_seq, kind: p_kind, target: p_target, base: p_base, body: p_body}); return 'saved';
    },
    drop({p_id}) { rows.set(p_id, {body: null}); return 'dropped'; },
    take({p_id, p_new_id}) {
      const r = rows.get(p_id), n = rows.get(p_new_id);
      if (r?.body) { rows.set(p_new_id, {...r, seq: 0}); rows.set(p_id, {body: null}); return {result: 'taken', ...rows.get(p_new_id)}; }
      return r && n?.body ? {result: 'taken', ...n} : {result: 'gone'};
    },
  };
  const call = async (name, params, options = {}) => {
    log.push({name, params: structuredClone(params), keepalive: !!options.keepalive});
    if (hold) await hold;
    if (fail > 0) { fail--; if (call.lost) api[name](params); throw new Error('network'); }
    return api[name](params);
  };
  return {rows, log, call, failNext(n, lost = false) { fail = n; call.lost = lost; }, holdUntil(p) { hold = p; }, live: () => [...rows.entries()].filter(([, r]) => r.body).map(([id, r]) => [id, r.body])};
}
function bench(s, {at, ...options} = {}) {
  let n = 0, clock = 0, timers = new Map(), t = 0;
  const box = {at, told: []};
  const prefix = options.name || 'k';
  const keeper = createDraftKeeper({look: () => box.at, call: s.call, newId: () => `${prefix}${++n}`, now: () => clock,
    setTimer: (fn, ms) => { timers.set(++t, {fn, at: clock + ms}); return t; }, clearTimer: id => timers.delete(id),
    on: {other: () => box.told.push('other'), full: () => box.told.push('full'), tooBig: () => box.told.push('big')}, ...options});
  const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  return {keeper, box, settle, pass: async ms => { const end = clock + ms; for (;;) { const due = [...timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break; timers.delete(due[0]); clock = Math.max(clock, due[1].at); due[1].fn(); await settle(); } clock = end; await settle(); }};
}
const note = (t, more = {}) => ({kind: 'note', body: {t}, ...more});
const saves = s => s.log.filter(x => x.name === 'save');

test('쉬면 저장, 계속 써도 늦어도 max마다 저장, 안 바뀐 글은 다시 보내지 않음, 번호는 보낼 때마다 올림', async () => {
  const s = server(), b = bench(s, {at: note('가')});
  b.keeper.touch(); await b.pass(1000); assert.equal(saves(s).length, 0);
  await b.pass(2000); assert.deepEqual(saves(s).map(x => [x.params.p_seq, x.params.p_body.t, x.params.p_target, x.params.p_base]), [[1, '가', null, null]]);
  b.keeper.touch(); await b.pass(5000); assert.equal(saves(s).length, 1, '그대로인 글');
  for (let i = 0; i < 12; i++) { b.box.at = note('가' + i); b.keeper.touch(); await b.pass(1000); }
  assert.equal(saves(s).length, 2, `계속 써도 ${DRAFT_MAX_MS}ms마다`); assert.equal(saves(s)[1].params.p_seq, 2);
});
test('숨겨질 때 바로 보냄: keepalive, 64KB를 넘으면 보통 요청, 앞 요청이 안 끝났어도 새 번호로', async () => {
  const s = server(), b = bench(s, {at: note('하나')});
  let open; s.holdUntil(new Promise(r => { open = r; }));
  const first = b.keeper.push(); b.box.at = note('둘'); const second = b.keeper.push({hide: true});
  assert.deepEqual(saves(s).map(x => [x.params.p_seq, x.keepalive]), [[1, false], [2, true]]);
  open(); s.holdUntil(null); await Promise.all([first, second]); assert.deepEqual(s.live(), [['k1', {t: '둘'}]]);
  b.box.at = note('가'.repeat(KEEPALIVE_BYTES / 3 + 1)); await b.keeper.push({hide: true}); assert.equal(saves(s).at(-1).keepalive, false);
});
test('한 번도 보내지 않은 창은 지우기를 부르지 않고, 보낸 창은 닫을 때 지우며 늦은 저장이 되살리지 못함', async () => {
  const s = server(), b = bench(s, {at: null});
  b.keeper.touch(); await b.pass(3000); await b.keeper.end(); assert.equal(s.log.length, 0);
  const c = bench(s, {at: note('글'), name: 'c'}); await c.keeper.push(); await c.keeper.end();
  c.keeper.touch(); await c.pass(60000); assert.deepEqual(s.log.map(x => x.name), ['save', 'drop']); assert.equal(s.live().length, 0);
});
test('closed를 받으면 글이 또 바뀌기를 기다리지 않고 바로 새 열쇠로 다시 저장', async () => {
  const s = server(), b = bench(s, {at: note('PC 글')});
  await b.keeper.push(); assert.ok(await takeDraft(s.call, 'k1', 'phone'));
  b.box.at = note('PC 글 더'); await b.keeper.push(); await b.settle();
  assert.deepEqual(s.live(), [['phone', {t: 'PC 글'}], ['k2', {t: 'PC 글 더'}]], '두 글이 다 남음');
  assert.equal(saves(s).at(-1).params.p_seq, 1);
});
test('other면 멈추고 묻는다: 버리면 다시 저장, 이어 쓰면 내 열쇠로 옮긴 뒤 내 번호 그대로 저장', async () => {
  for (const pick of ['drop', 'take']) {
    const s = server(); s.rows.set('old', {seq: 3, kind: 'note', target: 'r1', base: 'v1', body: {t: '먼저 글'}});
    const b = bench(s, {at: note('새 글', {target: 'r1', base: 'v2'})});
    await b.keeper.push(); assert.deepEqual(b.box.told, ['other']); assert.equal(b.keeper.held, true);
    b.keeper.touch(); await b.pass(20000); assert.equal(saves(s).length, 1, '고를 때까지 되풀이하지 않음'); assert.deepEqual(s.rows.get('old').body, {t: '먼저 글'});
    if (pick === 'drop') { await s.call('drop', {p_id: 'old'}); b.keeper.release(); }
    else { const got = await takeDraft(s.call, 'old', b.keeper.id); assert.deepEqual(got.body, {t: '먼저 글'}); b.box.at = note('합친 글', {target: 'r1', base: 'v2'}); b.keeper.adopt(); }
    await b.settle(); assert.deepEqual(s.live(), [['k1', {t: pick === 'drop' ? '새 글' : '합친 글'}]]); assert.equal(saves(s).at(-1).params.p_seq, 2);
  }
});
test('이어받기: 답을 못 받으면 같은 짝으로 다시, 글 없는 taken은 gone, 끝내 못 받으면 던짐', async () => {
  const s = server(), wait = async () => {}; s.rows.set('a', {seq: 1, kind: 'note', target: null, base: null, body: {t: 1}});
  s.failNext(1, true); const got = await takeDraft(s.call, 'a', 'b', {wait}); assert.deepEqual([got.id, got.body], ['b', {t: 1}]);
  assert.deepEqual(s.log.map(x => x.params), [{p_id: 'a', p_new_id: 'b'}, {p_id: 'a', p_new_id: 'b'}]);
  assert.equal(await takeDraft(async () => ({result: 'taken', body: null}), 'a', 'b'), null); assert.equal(await takeDraft(s.call, 'zz', 'c'), null);
  s.failNext(3); await assert.rejects(takeDraft(s.call, 'b', 'd', {wait}), /network/);
});
test('이어 쓰는 창: 같은 글은 다시 보내지 않고, 대상이 달라졌으면 새 열쇠에 저장된 뒤 옛 열쇠를 지움', async () => {
  const s = server(); s.rows.set('t', {seq: 0, kind: 'diary', target: null, base: null, body: {t: 1}});
  const b = bench(s, {resume: {id: 't', kind: 'diary', target: null, base: null, body: {t: 1}}, at: {kind: 'diary', body: {t: 1}}});
  await b.keeper.push(); assert.equal(s.log.length, 0);
  b.box.at = {kind: 'diary', target: 'row', base: 'v', body: {t: 1}}; s.failNext(1); await b.keeper.push(); assert.deepEqual(s.live(), [['t', {t: 1}]], '못 닿았으면 옛것이 남아 있음');
  await b.pass(6000); assert.deepEqual(s.live(), [['k1', {t: 1}]]);
  await b.keeper.end(); assert.equal(s.live().length, 0);
});
test('닿지 못하면 조금 뒤 다시, 거절이면 되풀이하지 않음, 가득 차면 알리고 비운 뒤 다시', async () => {
  const s = server(), b = bench(s, {at: note('글')}); s.failNext(2); b.keeper.touch(); await b.pass(30000); assert.equal(s.live().length, 1); assert.equal(saves(s).length, 3);
  let calls = 0; const c = bench({call: async () => { calls++; throw Object.assign(new Error('x'), {refused: true}); }}, {at: note('글')}); c.keeper.touch(); await c.pass(60000); assert.equal(calls, 1);
  const f = server(); for (let i = 0; i < 50; i++) f.rows.set('x' + i, {seq: 1, kind: 'note', target: null, body: {i}});
  const d = bench(f, {at: note('글')}); await d.keeper.push(); assert.deepEqual(d.box.told, ['full']); await f.call('drop', {p_id: 'x0'}); d.keeper.again(); await d.settle(); assert.ok(f.rows.get('k1').body);
});
test('다 지운 글은 맡긴 것도 지우고, 다시 쓰면 새 열쇠', async () => {
  const s = server(), b = bench(s, {at: note('글')}); await b.keeper.push(); b.box.at = null; await b.keeper.push(); assert.equal(s.live().length, 0);
  b.box.at = note('다시'); await b.keeper.push(); assert.deepEqual(s.live(), [['k2', {t: '다시'}]]);
});
test('글의 지문은 200자 안이고 글이 다르면 다르다', () => {
  assert.equal(textMark('가', null), textMark('가', null)); assert.notEqual(textMark('가', null), textMark('나', null)); assert.ok(textMark('가'.repeat(1e5)).length <= 200);
});

// ── 검증에서 나온 네 가지(2026-12-23): 못 보인 글은 지우지 않기 · 지우기 다시 보내기 · 묻지 않고 닫히면 남기기 · 다른 곳에서 쓰는 중 ──
const taken = (s, t) => { s.rows.set('t', {seq: 0, kind: 'note', target: null, base: null, body: {t}}); return {id: 't', kind: 'note', target: null, base: null, body: {t}}; };
test('이어받은 글을 창이 한 번도 보이지 못했으면(편집기 못 받음) 덮지도 지우지도 않고, 보인 뒤에는 닫을 때 지움', async () => {
  for (const at of [undefined, null]) {
    const s = server(), b = bench(s, {resume: taken(s, '하나뿐인 글'), at});
    b.keeper.touch(); await b.pass(20000); await b.keeper.push({hide: true}); await b.keeper.end();
    assert.equal(s.log.length, 0); assert.deepEqual(s.live(), [['t', {t: '하나뿐인 글'}]]);
  }
  const s = server(), b = bench(s, {resume: taken(s, '글')}); b.box.at = note('글'); await b.keeper.end(); assert.equal(s.live().length, 0, '보였으면 바로 닫아도 지움');
  const d = server(), c = bench(d, {resume: taken(d, '이미 저장된 글'), at: null}); c.keeper.shown(); await c.keeper.end(); assert.equal(d.live().length, 0, '창이 보였다고 말하면 지움');
});
test('지우기가 닿지 못하면 정해진 횟수만 다시 보내고, 거절은 되풀이하지 않음', async () => {
  const s = server(), b = bench(s, {at: note('저장한 글')}); await b.keeper.push();
  s.failNext(2); await b.keeper.end(); assert.equal(s.live().length, 1); await b.pass(3000); await b.pass(6000);
  assert.equal(s.live().length, 0); assert.equal(s.log.filter(x => x.name === 'drop').length, 3);
  let calls = 0, refused = false; const timers = [];
  const lost = createDropper({call: async () => { calls++; throw Object.assign(new Error('x'), {refused}); }, setTimer: fn => timers.push(fn), clearTimer: () => {}});
  await lost.drop('a'); while (timers.length) { timers.shift()(); await b.settle(); }
  assert.equal(calls, DROP_TRIES); assert.equal(lost.has('a'), true, '이 화면에서는 다시 알리지 않음');
  for (let i = 0; i < 20; i++) { lost.again(); await b.settle(); } assert.equal(calls, DROP_TRIES * 2, '돌아올 때마다 한 번, 끝이 있음');
  calls = 0; refused = true; await lost.drop('b'); assert.equal(calls, 1); assert.equal(timers.length, 0); assert.equal(lost.has('b'), false);
});
test('묻지 않고 닫힌 창(leave): 마지막 글까지 보내고 멈춤, 못 닿으면 다시, 같은 열쇠로 이어 쓰며 번호도 이어짐', async () => {
  const s = server(), got = [], b = bench(s, {at: note('처음')}); await b.keeper.push();
  const on = {left: at => got.push([at.id, at.body.t])}, c = bench(s, {at: note('첫 글'), name: 'c', on}); await c.keeper.push();
  c.box.at = note('첫 글 끝까지'); s.failNext(1); const done = c.keeper.leave(); c.box.at = undefined; await done; assert.deepEqual(got, []);
  await c.pass(6000); assert.deepEqual(got, [['c1', '첫 글 끝까지']]); assert.equal(c.keeper.ended, true); await c.pass(60000); assert.equal(s.log.filter(x => x.name === 'drop').length, 0);
  const again = bench(s, {resume: c.keeper.hand(), at: note('첫 글 끝까지 더'), name: 'n'}); await again.keeper.push();
  assert.deepEqual(s.live(), [['k1', {t: '처음'}], ['c1', {t: '첫 글 끝까지 더'}]]); await again.keeper.end(); assert.equal(s.live().length, 1);
  b.box.at = null; await b.keeper.leave(); assert.equal(s.live().length, 0, '남길 글이 없으면 맡긴 것도 지움');
});
test('앞 저장의 답이 늦게 와도 마지막 글이 닿기 전에는 끝나지 않음', async () => {
  const s = server(), got = [], b = bench(s, {at: note('앞'), on: {left: at => got.push(at.body.t)}}); let open; s.holdUntil(new Promise(r => { open = r; }));
  const first = b.keeper.push(); b.box.at = note('뒤'); const last = b.keeper.leave(); open(); await Promise.all([first, last]); await b.settle();
  assert.deepEqual(got, ['뒤']); assert.deepEqual(s.live(), [['k1', {t: '뒤'}]]);
});
test('다른 곳에서 쓰는 중: 읽은 뒤 또 바뀐 방금 글만. 앱이 꺼지며 늦게 닿은 저장·오래전에 바뀐 글·처음 보는 글은 아님', () => {
  const at = sec => new Date(Date.UTC(2026, 0, 1) + sec * 1000).toISOString(), read = (now, rows) => ({now: at(now), rows: Object.entries(rows).map(([id, t]) => ({id, updated_at: at(t)}))});
  const before = read(100, {typing: 99, late: 98, same: 97, old: 60});
  assert.deepEqual([...writtenElsewhere(before, read(112, {typing: 110, late: 101, same: 97, old: 60, fresh: 111}))], ['typing']);
  assert.deepEqual([...writtenElsewhere(before, read(200, {typing: 150}))], []); assert.deepEqual([...writtenElsewhere(null, before)], []);
  assert.equal(justWritten(before), true); assert.equal(justWritten(read(200, {a: 100})), false);
});
test('저장 결과 가르기: 끊김·시간 초과·서버 오류는 모름, 거절과 보내기 전에 멈춘 것은 저장 안 됨', () => {
  for (const e of [{code: 'network_error', status: 0}, {code: 'timeout'}, {code: 'aborted'}, {status: 500}, {status: 503}, {status: 408}, {status: 429}, {code: 'create_unknown', unknown: true, status: 0}]) assert.equal(saveOutcome(e), 'unknown', JSON.stringify(e));
  for (const e of [new Error('글을 입력해 주세요.'), {status: 400}, {status: 403}, {status: 409}, {status: 401, code: 'session_required'}, {code: 'session_changed'}, null]) assert.equal(saveOutcome(e), 'refused', String(e?.status));
});
