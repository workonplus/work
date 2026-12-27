// S87-05: 사진을 여러 장 잇달아 올릴 때 다음 장이 앞 사진의 글자 읽기(OCR)를 기다리지 않는다. 합성 데이터만.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const mod = import('../app/basket-upload.js');
const session = {ensure: async () => true, read: () => ({access_token: 't', user: {id: 'u'}})};
const context = {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})};
const png = id => ({drive_file_id: id, file_name: id + '.png', mime_type: 'image/png', size_bytes: 1});
const batchOf = async (n, names) => { const m = await mod; const b = m.createUploadBatch(n, []); b.entries = names.map(name => ({file: new File(['x'], name, {type: 'image/png'}), kind: 'pending', label: '대기'})); return b; };

test("'hold'로 올린 사진은 글자 읽기를 하지 않고, 마지막 사진('later')을 올린 뒤 모아서 한 번에 읽는다", async () => {
  const m = await mod, read = [];
  const ocr = {enabled: true, capabilities: async () => ({ok: true}), read: async (noteId, fileId) => { read.push(fileId); return {ok: false, code: 'X'}; }};
  const rt = {copyUploadFile: async f => f, session, context};
  let sent = 0, attachments = [];
  const request = async () => { sent++; attachments = [...attachments, png('f' + sent)]; return {ok: true, note_id: 'n-hold', attachments}; };
  for (const [i, more] of [[0, true], [1, true], [2, false]]) {
    const b = await batchOf('n-hold', ['p' + i + '.png']); b.attachments = attachments.slice(0, i);
    await m.uploadNoteFiles('n-hold', b, {rt, request, ocr, photoText: more ? 'hold' : 'later'});
    if (more) assert.deepEqual(read, [], `${i + 1}번째 사진 뒤에는 읽지 않는다`);
  }
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(read.sort(), ['f1', 'f2', 'f3']);
});
test("'hold' 사진은 노트 줄을 잡지 않아 다음 사진 올리기가 바로 시작한다(읽기가 느려도)", async () => {
  const m = await mod; const starts = [];
  const ocr = {enabled: true, capabilities: async () => { await new Promise(r => setTimeout(r, 300)); return {ok: true}; }, read: async () => ({ok: false})};
  const rt = {copyUploadFile: async f => f, session, context};
  let sent = 0, attachments = [];
  const request = async () => { sent++; starts.push(Date.now()); attachments = [...attachments, png('g' + sent)]; return {ok: true, note_id: 'n-fast', attachments}; };
  const t0 = Date.now();
  for (const i of [0, 1, 2]) { const b = await batchOf('n-fast', ['q' + i + '.png']); b.attachments = attachments.slice(0, i); await m.uploadNoteFiles('n-fast', b, {rt, request, ocr, photoText: 'hold'}); }
  assert.equal(sent, 3);
  assert.ok(Date.now() - t0 < 250, `세 장이 읽기(300ms)를 기다리지 않고 올라간다: ${Date.now() - t0}ms`);
});

// 요청 3669 2단계: 같은 노트의 올리기는 3개까지 함께 간다. 글자 읽기는 앞 올리기가 다 끝난 뒤 혼자 가고, 늦게 저장된 앞 사진도 함께 읽는다.
test('같은 노트 올리기 3개가 함께 출발하고 넷째는 기다리며, 서버 added로 제 사진만 새 사진으로 센다', async () => {
  const m = await mod, read = [];
  const ocr = {enabled: true, capabilities: async () => ({ok: true}), read: async (noteId, fileId) => { read.push(fileId); return {ok: false, code: 'X'}; }};
  const rt = {copyUploadFile: async f => f, session, context};
  let attachments = [], n = 0; const open = [];
  const request = async () => { const id = 'p' + (++n); await new Promise(r => open.push(r)); attachments = [...attachments, png(id)]; return {ok: true, note_id: 'n-par', attachments, added: [id]}; };
  const runs = [];
  for (const i of [0, 1, 2, 3]) { const b = await batchOf('n-par', ['r' + i + '.png']); runs.push(m.uploadNoteFiles('n-par', b, {rt, request, ocr, photoText: i < 3 ? 'hold' : 'later'})); }
  await new Promise(r => setTimeout(r, 10));
  assert.equal(open.length, 3, '세 장이 함께 출발');
  // 둘째·셋째가 먼저 끝나고(넷째 출발), 넷째('later')가 첫째보다 먼저 끝난다 — 첫째는 늦게 저장된다.
  open[1](); open[2](); await new Promise(r => setTimeout(r, 10));
  assert.equal(open.length, 4);
  open[3](); await runs[3];
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(read, [], '앞 올리기(첫째)가 끝나기 전에는 읽지 않는다');
  open[0](); await Promise.all(runs);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(read.sort(), ['p1', 'p2', 'p3', 'p4'], '늦게 저장된 첫째까지 네 장 모두 한 번씩 읽는다');
});

// 요청 3669(남은 것): 넷째 사진은 차례를 기다리는 동안에도 올리기 표시에 '대기'로 있다 — 4장을 넣으면 합계가 4(전에는 3).
test('함께 가는 자리가 찬 뒤에 넣은 사진은 처음부터 대기 표시가 있고, 차례가 오면 그 표시로 올라가 끝난다', async () => {
  const m = await mod, up = await import('../app/upload-progress.js');
  const rt = {copyUploadFile: async f => f, session, context, config: {url: 'https://example.test', key: 'k'}};
  let attachments = [], n = 0; const open = [], realFetch = globalThis.fetch, realXhr = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = undefined;
  globalThis.fetch = async () => { const id = 'w' + (++n); await new Promise(r => open.push(r)); attachments = [...attachments, png(id)]; return new Response(JSON.stringify({ok: true, note_id: 'n-wait', attachments, added: [id]}), {status: 200, headers: {'content-type': 'application/json'}}); };
  try {
    const live = () => up.uploadJobs().filter(j => ['waiting', 'sending', 'finishing'].includes(j.phase)), runs = [];
    for (const i of [0, 1, 2, 3]) { const b = await batchOf('n-wait', ['s' + i + '.png']); runs.push(m.uploadNoteFiles('n-wait', b, {rt, photoText: 'off'})); }
    await new Promise(r => setTimeout(r, 20));
    assert.equal(open.length, 3, '세 장이 함께 출발');
    assert.equal(live().length, 4, '기다리는 넷째도 표시에 있다');
    assert.deepEqual(live().map(j => j.phase).sort(), ['sending', 'sending', 'sending', 'waiting']);
    assert.equal(live().find(j => j.phase === 'waiting').name, 's3.png');
    open[0](); await runs[0]; await new Promise(r => setTimeout(r, 20));
    assert.equal(open.length, 4, '자리가 나면 넷째가 출발'); assert.equal(live().filter(j => j.phase === 'waiting').length, 0);
    assert.equal(live().length, 3, '넷째는 같은 표시 하나로 올라간다(표시가 둘로 늘지 않음)');
    for (const go of open.slice(1)) go(); await Promise.all(runs);
    assert.equal(live().length, 0);
    // 기다리던 사진의 차례가 오기 전에 앞에서 실패해 보내지 못하면 대기 표시가 남지 않는다
    const b = await batchOf('n-wait2', ['t0.png']); b.blocked = Object.assign(new Error('막힘'), {code: 'x'});
    await assert.rejects(m.uploadNoteFiles('n-wait2', b, {rt})); assert.equal(live().length, 0);
  } finally { globalThis.fetch = realFetch; globalThis.XMLHttpRequest = realXhr; }
});
