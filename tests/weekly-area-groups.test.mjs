// WEEKLY-요약표사업관리마감: 사업 관리 요약표가 양식 묶음을 묻는 공용 읽기(app/weekly-area-groups.js).
// 묻는 순간 읽기 시작 · 읽는 동안 pending · 끝나면 한 번 알림 · 바탕 없음은 기다리지 않음 · 읽기 실패는 failed(더 기다리지 않음). 합성 값만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeekGroupSource} from '../app/weekly-area-groups.js';

const draft = {startDraft: (team, o) => ({team, o}), areaGroups: (base, me, names) => new Map(names.map(n => [n, `묶음-${me}`]))};
const ready = {status: 'ready', team: {}, me: '가상 담당', date: 'd', draft, places: null};
const later = () => { let go; const p = new Promise(r => { go = r; }); return {p, go}; };

test('묻는 순간 읽기를 시작하고, 읽는 동안 pending, 끝나면 한 번만 알린다', async () => {
  const gate = later(), calls = [], told = [];
  const src = createWeekGroupSource({load: week => { calls.push(week); return gate.p; }, onChange: w => told.push(w)});
  assert.equal(src.pending('2026-11-30'), true);
  assert.equal(src.pending('2026-11-30'), true);
  assert.deepEqual(calls, ['2026-11-30']); // 여러 번 물어도 한 번만 읽음
  assert.equal(src.groups('2026-11-30', ['사업영역 가']), null); // 오기 전엔 묶음 없음
  gate.go(ready); await src.ensure('2026-11-30');
  assert.deepEqual(told, ['2026-11-30']);
  assert.equal(src.pending('2026-11-30'), false);
  assert.equal(src.failed('2026-11-30'), false);
  assert.deepEqual([...src.groups('2026-11-30', ['사업영역 가', '사업영역 나'])], [['사업영역 가', '묶음-가상 담당'], ['사업영역 나', '묶음-가상 담당']]);
  assert.equal(src.groups('2026-11-30', []), null);
});

test('바탕(양식)이 없는 주는 기다리지 않고 묶음 없음', async () => {
  const src = createWeekGroupSource({load: async () => ({status: 'none'})});
  assert.equal(src.pending('2026-11-30'), true);
  await src.ensure('2026-11-30');
  assert.equal(src.pending('2026-11-30'), false);
  assert.equal(src.failed('2026-11-30'), false);
  assert.equal(src.groups('2026-11-30', ['사업영역 가']), null);
});

test('읽기가 실패하면 failed — 더 기다리지 않고 한 번만 알린다(되풀이 읽기 없음)', async () => {
  let n = 0, told = 0;
  const src = createWeekGroupSource({load: async () => { n++; throw new Error('x'); }, onChange: () => { told++; }});
  assert.equal(src.pending('2026-11-30'), true);
  await src.ensure('2026-11-30');
  assert.equal(src.pending('2026-11-30'), false);
  assert.equal(src.failed('2026-11-30'), true);
  assert.equal(src.groups('2026-11-30', ['사업영역 가']), null);
  src.pending('2026-11-30'); src.failed('2026-11-30');
  assert.equal(n, 1); assert.equal(told, 1);
});

test('화면을 떠나면(forget) 옛 읽기는 알리지 않고, 다시 들어오면 새로 읽는다', async () => {
  const gate = later(); let n = 0, told = 0;
  const src = createWeekGroupSource({load: () => { n++; return n === 1 ? gate.p : Promise.resolve(ready); }, onChange: () => { told++; }});
  src.pending('2026-11-30');
  src.forget();
  gate.go(ready); await new Promise(r => setTimeout(r, 0));
  assert.equal(told, 0);
  assert.equal(src.pending('2026-11-30'), true);
  await src.ensure('2026-11-30');
  assert.equal(n, 2); assert.equal(told, 1);
});

test('화면을 다시 들어와도 이미 읽은 묶음은 기다림 없이 바로 쓰고, 뒤에서 새로 읽어 바뀐 때만 알린다', async () => {
  const gate = later(); let n = 0; const told = [];
  const src = createWeekGroupSource({load: () => { n++; return n === 1 ? Promise.resolve(ready) : gate.p; }, onChange: w => told.push(w)});
  await src.ensure('2026-11-30');
  assert.deepEqual(told, ['2026-11-30']);
  src.forget();
  assert.equal(src.pending('2026-11-30'), false); // 묵은 묶음이 있으니 기다리지 않음
  assert.notEqual(src.groups('2026-11-30', ['사업영역 가']), null); // 바로 그릴 묶음이 있다
  assert.equal(n, 2); // 뒤에서 새로 읽는 중
  src.pending('2026-11-30'); src.pending('2026-11-30');
  assert.equal(n, 2); // 되풀이해 묻어도 한 번만
  gate.go({...ready, me: '다른 담당'}); await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(told, ['2026-11-30', '2026-11-30']); // 달라졌으니 한 번 더 알림
  assert.equal([...src.groups('2026-11-30', ['사업영역 가'])][0][1], '묶음-다른 담당');
});

test('다시 읽은 양식이 그대로면 알리지 않고(표를 다시 그리지 않음), 읽지 못해도 보여 준 묶음을 지키며, 처음부터 읽지 못한 주는 다시 시도한다', async () => {
  let n = 0; const told = [];
  const src = createWeekGroupSource({load: () => { n++; return n === 2 ? Promise.reject(new Error('x')) : Promise.resolve(ready); }, onChange: w => told.push(w)});
  await src.ensure('2026-11-30');
  src.forget(); await src.ensure('2026-11-30'); // 같은 양식 → 알림 없음
  assert.equal(told.length, 1);
  src.forget(); src.pending('2026-11-30'); await new Promise(r => setTimeout(r, 0)); // 읽기 실패 → 보여 준 묶음 유지
  assert.equal(src.failed('2026-11-30'), false);
  assert.notEqual(src.groups('2026-11-30', ['사업영역 가']), null);
  assert.equal(told.length, 1);
});

test('저장된 첫 초안 칸이 있으면 파일을 다 열기 전에 그 묶음으로 기다림을 끝내고, 연 뒤 한 번 알린다(그동안 다시 읽지 않음)', async () => {
  const gate = later(), told = []; let n = 0;
  const guess = {status: 'ready', rows: [{area: '옛 묶음', task: '사업영역 가'}], places: null};
  const src = createWeekGroupSource({load: (week, {onGuess}) => { n++; return Promise.resolve().then(() => onGuess(guess)).then(() => gate.p); }, onChange: w => told.push(w)});
  assert.equal(src.pending('2026-11-30'), true);
  await src.ensure('2026-11-30'); // 파일은 아직 여는 중(gate)
  assert.equal(src.pending('2026-11-30'), false);
  assert.deepEqual([...src.groups('2026-11-30', ['사업영역 가'])], [['사업영역 가', '옛 묶음']]);
  assert.deepEqual(told, []);
  src.forget(); src.pending('2026-11-30');
  assert.equal(n, 1);
  gate.go(ready); await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(told, ['2026-11-30']);
  assert.deepEqual([...src.groups('2026-11-30', ['사업영역 가'])], [['사업영역 가', '묶음-가상 담당']]);
});

test('파일을 끝내 열지 못해도 먼저 보여 준 묶음은 남고 실패로 바뀌지 않는다', async () => {
  const src = createWeekGroupSource({load: async (week, {onGuess}) => { onGuess({status: 'ready', rows: [{area: '옛 묶음', task: '사업영역 가'}], places: null}); throw new Error('x'); }});
  await src.ensure('2026-11-30'); await new Promise(r => setTimeout(r, 0));
  assert.equal(src.failed('2026-11-30'), false);
  assert.deepEqual([...src.groups('2026-11-30', ['사업영역 가'])], [['사업영역 가', '옛 묶음']]);
});

// CC151-I('1초 안'): 미리 열기는 저장된 칸만 읽어(파일을 열지 않음) 묵은 묶음으로 두고, 들어오면 그것으로 바로 그린 뒤 새로 읽어 다를 때만 알린다.
test('peek: 저장된 칸으로 안 묶음은 기다림 없이 쓰고, 들어오면 뒤에서 새로 읽는다', async () => {
  const calls = [], told = [], rows = [{area: '가상 묶음', task: '가'}];
  const src = createWeekGroupSource({load: async (week, o) => { calls.push(!!o.savedOnly); return {status: 'ready', rows, places: null}; }, onChange: w => told.push(w)});
  await src.peek('2026-12-28');
  assert.deepEqual(calls, [true]); assert.deepEqual(told, [], '미리 읽은 것으로 화면을 부르지 않는다');
  assert.equal(src.pending('2026-12-28'), false);
  assert.deepEqual([...src.groups('2026-12-28', ['가'])], [['가', '가상 묶음']]);
  await src.ensure('2026-12-28');
  assert.deepEqual(calls, [true, false]); assert.deepEqual(told, [], '같으면 다시 그리지 않는다');
  await src.peek('2026-12-28'); assert.equal(calls.length, 2, '이미 아는 주는 다시 묻지 않는다');
});
test('peek: 저장된 칸으로 모르거나 읽지 못했으면 두지 않는다(들어올 때 전처럼 기다린다)', async () => {
  for (const load of [async () => ({status: 'unknown', guess: null}), async () => { throw new Error('x'); }]) {
    let first = true;
    const src = createWeekGroupSource({load: (w, o) => { if (first) { first = false; return load(); } return new Promise(() => {}); }});
    await src.peek('2026-12-28');
    assert.equal(src.failed('2026-12-28'), false); assert.equal(src.status('2026-12-28'), null);
    assert.equal(src.pending('2026-12-28'), true);
  }
});
