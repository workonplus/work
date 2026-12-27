// FOLDER147: 이 폰 폴더째·많은 파일을 폰 앱에 나눠 맡긴 한 무리. 원본을 잃는 길이 없는지(옮기기)와 빠짐·겹침이 없는지를 본다.
// 흉내 앱은 android-app BackPut.kt의 규칙을 그대로 따른다(아래 '앱 규칙 그대로' 시험이 원본 줄을 확인). 자료는 모두 지어낸 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPutGroups} from '../app/files-put-groups.mjs';
import {putChunks, putDoneText, putStrip, putMerge, PUT_MAX, PUT_LIVE} from '../app/back-put-model.mjs';

const KT = readFileSync(new URL('../android-app/app/src/main/java/kr/or/kptu/work/BackPut.kt', import.meta.url), 'utf8');
const rows = n => Array.from({length: n}, (_, i) => ({source: 'ph', item_id: `Documents/가짜 폴더/가짜${i}.txt`, name: `가짜${i}.txt`, size_bytes: 10 + (i % 7), _at: 'x'}));
const chunksOf = n => putChunks(rows(n), {source: 'od', parent: null}, () => 'OD!NEW');

// 흉내 앱: 묶음 기록은 앱에 남는다(화면이 새로 열려도). moved는 '다 끝난 옮기기 묶음, whole이면 실패 0'일 때만. 상태는 새 묶음부터 20개만 알려 준다.
function app({refuseAt = 0, refuse = 'permission', loseAckAt = 0} = {}) {
  const jobs = [];
  let n = 0;
  const view = j => ({id: j.id, mode: j.mode, whole: j.whole, total: j.items.length, done: j.done, failed: j.failed, left: j.items.length - j.done - j.failed, state: j.state, reason: j.state === 'stopped' ? 'network' : '',
    first: j.failed ? 'missing' : '', sent: j.done, size: j.items.reduce((a, x) => a + x.size, 0), sids: [], dirs: [],
    moved: j.mode === 'move' && j.state === 'done' && !(j.whole && j.failed) ? j.items.slice(0, j.done).map(x => x.path) : []});
  const a = {jobs, sent: [], maxLive: 0,
    async put({mode, whole, items}) {
      n++;
      a.sent.push({mode, whole, items});
      if (refuseAt && n === refuseAt) { return {ok: false, error: refuse}; }
      const j = {id: `gajja-batch-id-${String(n).padStart(6, '0')}`, mode, whole, items, done: 0, failed: 0, state: 'run'};
      jobs.unshift(j);
      a.maxLive = Math.max(a.maxLive, jobs.filter(x => x.state !== 'done').length);
      return loseAckAt === n ? {ok: false, error: 'timeout'} : {ok: true, id: j.id};
    },
    puts: () => jobs.slice(0, 20).map(view),
    seen: id => { const i = jobs.findIndex(j => j.id === id); if (i >= 0) jobs.splice(i, 1); },
    // 묶음 하나를 끝낸다(bad = 못 올린 수).
    end(j, bad = 0) { j.failed = bad; j.done = j.items.length - bad; j.state = 'done'; return view(j); },
    view};
  return a;
}
const groupsOn = a => createPutGroups({put: a.put, puts: a.puts, seen: a.seen, wait: () => Promise.resolve()});
async function runAll(gs, a, badAt = () => 0) {
  for (let i = 0; i < 100; i++) {
    const j = a.jobs.filter(x => x.state === 'run').at(-1);
    if (!j) return;
    await gs.note(a.end(j, badAt(j)));
  }
}

for (const n of [1, 200, 201, 2500]) {
  test(`폴더째 복사 ${n}개: 모두 한 번씩 맡기고(빠짐·겹침 없음) 앱에는 한꺼번에 ${PUT_LIVE}묶음까지, 끝은 한 번`, async () => {
    const a = app(), gs = groupsOn(a), r = await gs.start({mode: 'copy', tree: true, chunks: chunksOf(n)});
    assert.equal(r.ok, true);
    assert.equal(gs.view(r.group).total, n);
    if (n > PUT_LIVE * PUT_MAX) {
      assert.equal(gs.rest(r.group), n - PUT_LIVE * PUT_MAX);
      assert.match(putStrip([gs.view(r.group)]).text, new RegExp(`^파일 1/${n} `));
    }
    await runAll(gs, a);
    assert.ok(a.maxLive <= PUT_LIVE);
    const paths = a.sent.flatMap(x => x.items.map(y => y.path));
    assert.equal(paths.length, n);
    assert.equal(new Set(paths).size, n);
    assert.ok(a.sent.every(x => x.mode === 'copy' && x.whole === false && x.items.length <= PUT_MAX));
    assert.equal(gs.state(r.group), 'done');
    assert.equal(putDoneText(gs.view(r.group)).text, `클라우드로 파일 ${n}개를 올렸어요`);
    assert.deepEqual(gs.take(r.group), []);
    gs.finish(r.group);
    assert.equal(a.jobs.length, 0, '앱 기록도 남지 않는다');
  });
}

for (const n of [200, 201, 2500]) {
  test(`폴더째 옮기기 ${n}개: 마지막 묶음까지 다 올라간 뒤에만 원본 전부, 그 전에는 하나도 없음`, async () => {
    const a = app(), gs = groupsOn(a), {group} = await gs.start({mode: 'move', tree: true, chunks: chunksOf(n)});
    while (a.jobs.some(j => j.state === 'run')) {
      assert.deepEqual(gs.take(group), [], '끝나기 전에는 원본을 내어 주지 않는다');
      await gs.note(a.end(a.jobs.filter(x => x.state === 'run').at(-1)));
    }
    const gone = gs.take(group);
    assert.equal(gone.length, n);
    assert.equal(new Set(gone).size, n);
    assert.deepEqual(gs.take(group), [], '두 번 주지 않는다');
    assert.equal(putDoneText(gs.view(group)).text, `클라우드로 파일 ${n}개를 옮겼어요`);
  });
}

test('폴더째 옮기기: 어느 묶음이든 하나라도 못 올리면 원본은 모두 그대로 · 알림 한 번에 까닭', async () => {
  for (const bad of [1, 2, 3]) {
    const a = app(), gs = groupsOn(a), {group} = await gs.start({mode: 'move', tree: true, chunks: chunksOf(450)});
    let k = 0;
    await runAll(gs, a, () => (++k === bad ? 1 : 0));
    assert.equal(gs.state(group), 'done');
    assert.deepEqual(gs.take(group), []);
    const t = putDoneText(gs.view(group));
    assert.equal(t.text, '클라우드로 파일 450개 중 1개를 올리지 못했어요');
    assert.match(t.note, /폰 원본은 모두 그대로 두었어요/);
  }
});

test('폴더째 옮기기: 앱을 닫았다 열어 화면이 무리를 잊어도, 어느 때에 닫혀도 앱이 원본 목록을 주는 묶음이 하나도 없다', async () => {
  for (const n of [201, 450, 2500]) for (const endBefore of [0, 1, 2]) {
    const a = app(), gs = groupsOn(a);
    await gs.start({mode: 'move', tree: true, chunks: chunksOf(n)});
    for (let i = 0; i < endBefore; i++) { const j = a.jobs.filter(x => x.state === 'run').at(-1); if (j) await gs.note(a.end(j)); }
    // 화면이 닫힘 → 새 화면은 무리를 모른다. 앱은 맡은 것을 끝까지 올린다.
    const again = groupsOn(a);
    for (const j of a.jobs) if (j.state === 'run') a.end(j);
    const left = a.puts();
    assert.ok(left.length > 0);
    for (const j of left) {
      assert.equal(await again.note(j), null);
      assert.deepEqual(j.moved, [], `${n}개 · ${endBefore}묶음 뒤: 원본 목록이 없어야 한다`);
      assert.ok(j.mode === 'copy' && j.whole, '나눠 맡긴 옮기기라는 표시가 앱에 남는다');
    }
    const t = putDoneText(putMerge(left));
    assert.match(t.note, /폰 원본은 모두 그대로 두었어요/);
    assert.doesNotMatch(t.text, /옮겼어요/);
  }
});

test('폴더째 옮기기: 일부 묶음을 앱이 거절·그만두기·앱이 묶음을 잊음 → 원본 그대로, 버리지 않고 [다시]로 이어 맡김', async () => {
  const a = app({refuseAt: 2}), gs = groupsOn(a), {ok, group} = await gs.start({mode: 'move', tree: true, chunks: chunksOf(450)});
  assert.equal(ok, true);
  assert.equal(group.blocked, 'permission');
  assert.equal(gs.rest(group), 250);
  await runAll(gs, a);
  assert.equal(gs.state(group), 'blocked');
  assert.deepEqual(gs.take(group), []);
  await gs.retry(group);
  await runAll(gs, a);
  assert.equal(gs.state(group), 'done');
  assert.equal(gs.take(group).length, 450);
  // 사람이 남은 것을 그만둠.
  const b = app({refuseAt: 2}), hs = groupsOn(b), h = (await hs.start({mode: 'move', tree: true, chunks: chunksOf(450)})).group;
  await runAll(hs, b);
  hs.drop(h);
  assert.equal(hs.state(h), 'done');
  assert.deepEqual(hs.take(h), []);
  assert.match(putDoneText(hs.view(h)).text, /450개 중 250개를 올리지 못했어요/);
  // 앱 자료가 지워져 맡긴 묶음을 모름.
  const c = app(), cs = groupsOn(c), g = (await cs.start({mode: 'move', tree: true, chunks: chunksOf(201)})).group;
  await cs.note(c.end(c.jobs.at(-1)));
  c.jobs.length = 0;
  cs.lost();
  assert.equal(cs.state(g), 'done');
  assert.deepEqual(cs.take(g), []);
});

test('앱이 올린 수를 적게 답하면(실패 0) 원본은 그대로이고, 옮겼다고 하지 않는다', async () => {
  for (const n of [200, 201]) {
    const a = app(), gs = groupsOn(a), {group} = await gs.start({mode: 'move', tree: true, chunks: chunksOf(n)});
    await runAll({note: j => gs.note({...j, done: j.done - (j.total === 200 ? 1 : 0)})}, {...a, end: a.end});
    assert.deepEqual(gs.take(group), []);
    const t = putDoneText(gs.view(group));
    assert.equal(t.text, `클라우드로 파일 ${n}개 중 1개를 올리지 못했어요`);
    assert.match(t.note, /폰 원본은 모두 그대로 두었어요/);
  }
});

test('멈춘 묶음이 있으면 더 맡기지 않고, 앱이 이어 올리면 다음을 맡긴다', async () => {
  const a = app(), gs = groupsOn(a), {group} = await gs.start({mode: 'copy', tree: true, chunks: chunksOf(2500)});
  const first = a.jobs.at(-1), second = a.jobs.at(-2);
  second.state = 'stopped';
  await gs.note(a.view(second));
  await gs.note(a.end(first));
  assert.equal(a.sent.length, PUT_LIVE);
  second.state = 'run';
  await gs.note(a.view(second));
  assert.equal(a.sent.length, PUT_LIVE + 1);
  await runAll(gs, a);
  assert.equal(gs.view(group).done, 2500);
});

test('맡긴 답을 잃어도(시간 초과) 같은 묶음을 두 번 맡기지 않는다', async () => {
  const a = app({loseAckAt: 2}), gs = groupsOn(a), {group} = await gs.start({mode: 'copy', tree: true, chunks: chunksOf(450)});
  assert.equal(group.blocked, '');
  assert.equal(a.sent.length, 3);
  assert.equal(group.ids.size, 3);
});

test('낱개 옮기기: 앱이 올렸다고 알려 준 파일의 원본만, 못 올린 것은 남는다', async () => {
  const a = app(), gs = groupsOn(a), {group} = await gs.start({mode: 'move', chunks: chunksOf(201)});
  assert.ok(a.sent.every(x => x.mode === 'move' && x.whole === false));
  await runAll(gs, a, j => (j.items.length === 1 ? 1 : 0));
  assert.equal(gs.take(group).length, 200);
});

test('앱 규칙 그대로: 앱은 복사 묶음에 whole을 받아 그대로 알려 주고, 원본 목록은 옮기기 묶음에만 싣는다(앱 코드를 바꾸지 않아도 되는 까닭)', () => {
  assert.match(KT, /val whole = when \(val w = o\["whole"\]\) \{\s*null -> false\s*is Boolean -> w/);
  assert.match(KT, /\\"whole\\":\$\{job\.whole\}/);
  assert.match(KT, /val moved = if \(job\.mode == "move" && state == "done" && !keepAll\)/);
  assert.match(KT, new RegExp(`const val MAX_ITEMS = ${PUT_MAX}\\b`));
});
