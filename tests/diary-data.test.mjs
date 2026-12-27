import { test } from 'node:test';
import assert from 'node:assert/strict';
// JOURNAL-일기 1차: diary rows (kind=diary) through the owner-RLS REST paths and basket-files uploads, one photo at a time.
const mod = import('../app/diary-data.js');
function runtime(reply = () => []) {
  const calls = [];
  return {calls, context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})}, api:async (path, options = {}) => { calls.push({path, ...options}); return reply(path, options); }};
}
const row = (extra = {}) => ({id:'d1', journal_day:'2026-10-03', raw_text:'글', attachments:[], updated_at:'2026-10-03T01:00:00Z', ...extra});
const photo = id => ({drive_file_id:id, file_name:id + '.jpg', mime_type:'image/jpeg', size_bytes:10});

test('month and day reads are kind=diary in the signed-in workspace only', async () => {
  const m = await mod, rt = runtime();
  await m.readDiaryMonth(2026, 9, rt); await m.readDiaryDay('2026-10-03', rt);
  const [month, day] = rt.calls.map(c => new URL(c.path, 'https://x.invalid').searchParams);
  assert.equal(month.get('workspace_id'), 'eq.w'); assert.equal(month.get('kind'), 'eq.diary');
  assert.deepEqual(month.getAll('journal_day'), ['gte.2026-10-01', 'lte.2026-10-31']);
  assert.equal(day.get('kind'), 'eq.diary'); assert.equal(day.get('journal_day'), 'eq.2026-10-03');
  await assert.rejects(m.readDiaryDay('2026-02-30', rt), /날짜/);
});

test('S67-69 day photos read: only photo columns (no raw_text/doc/title/comments), body photos still left out', async () => {
  const m = await mod;
  const rt = runtime(() => [{id:'d1', journal_day:'2026-10-03', attachments:[photo('a'), photo('b')], body_photos:['b']}]);
  const out = await m.readDiaryDayPhotos('2026-10-03', rt);
  const q = new URL(rt.calls[0].path, 'https://x.invalid').searchParams;
  assert.equal(q.get('workspace_id'), 'eq.w'); assert.equal(q.get('kind'), 'eq.diary'); assert.equal(q.get('journal_day'), 'eq.2026-10-03');
  const cols = q.get('select').split(',');
  assert.deepEqual(cols, ['id', 'journal_day', 'attachments', 'body_photos:metadata->body_photos']);
  for (const c of cols) assert.doesNotMatch(c.split(':').pop(), /^(raw_text|doc|title|metadata)$/);
  assert.deepEqual(m.diaryPhotos(out).map(f => f.drive_file_id), ['a']);
  assert.equal(out.raw_text, undefined);
  assert.equal(await m.readDiaryDayPhotos('2026-10-03', runtime(() => [])), null);
  await assert.rejects(m.readDiaryDayPhotos('2026-02-30', rt), /날짜/);
});

// DAY-합치기(2026-12-12 사용자 결정): 하루 기록도 AI 재료(ai_export_allowed=true).
test('create sends kind diary, the day and ai_export_allowed=true; a photo-only day holds one space; 409 means the day exists', async () => {
  const m = await mod;
  let rt = runtime((path, o) => [{id:'d1', ...o.body}]);
  await m.createDiary({day:'2026-10-06', text:'오늘'}, rt);
  assert.deepEqual(rt.calls[0].body, {workspace_id:'w', kind:'diary', journal_day:'2026-10-06', raw_text:'오늘', ai_export_allowed:true});
  await m.createDiary({day:'2026-10-07'}, rt);
  assert.equal(rt.calls[1].body.raw_text, ' ');
  rt = runtime(() => { throw Object.assign(new Error('dup'), {status:409}); });
  await assert.rejects(m.createDiary({day:'2026-10-06', text:'x'}, rt), error => error.code === 'diary_exists');
  await assert.rejects(m.createDiary({day:'2026-10-06', text:'가'.repeat(20001)}, runtime()), /20,000/);
});

test('text save refuses a day with neither text nor photo; an empty text with photos is stored as empty', async () => {
  const m = await mod, rt = runtime((path, o) => [{...row(), ...o.body}]);
  await assert.rejects(m.saveDiaryText(row(), '  ', rt), /사진이나 글/);
  assert.equal(rt.calls.length, 0);
  await m.saveDiaryText(row({attachments:[photo('a')]}), '  ', rt);
  assert.equal(rt.calls[0].body.raw_text, ''); assert.match(rt.calls[0].path, /kind=eq\.diary&id=eq\.d1$/);
});

test('removing one photo is a compare-and-set PATCH; the last photo of a text-less day is refused', async () => {
  const m = await mod, rt = runtime((path, o) => [{...row(), ...o.body}]);
  await m.removeDiaryPhoto(row({attachments:[photo('a'), photo('b')]}), 'a', rt);
  assert.deepEqual(rt.calls[0].body.attachments, [photo('b')]);
  assert.match(rt.calls[0].path, /&updated_at=eq\.2026-10-03T01%3A00%3A00Z$/);
  await assert.rejects(m.removeDiaryPhoto(row({raw_text:'', attachments:[photo('a')]}), 'a', rt), error => error.code === 'last_photo');
  await assert.rejects(m.removeDiaryPhoto(row({raw_text:' ', attachments:[photo('a')]}), 'a', rt), error => error.code === 'last_photo');
  await m.removeDiaryPhoto(row({attachments:[photo('a')]}), 'a', rt);
  assert.equal(rt.calls.length, 2);
  const changed = runtime(() => []);
  await assert.rejects(m.removeDiaryPhoto(row({attachments:[photo('a'), photo('b')]}), 'a', changed), error => error.code === 'note_changed');
});

test('uploads go one at a time onto the day row; a failure stops the rest and keeps what is up', async () => {
  const m = await mod, sent = [];
  const file = name => new File(['x'], name, {type:'image/jpeg'});
  const request = async fd => {
    sent.push({id:fd.get('note_id'), name:fd.get('file').name, count:fd.getAll('file').length, raw:fd.get('raw_text')});
    if (sent.length === 2) throw Object.assign(new Error('x'), {status:503, code:'drive_folder_failed'});
    return {ok:true, note_id:'d1', attachments:sent.map(s => photo(s.name))};
  };
  const result = await m.uploadDiaryPhotos(row(), [file('1.jpg'), file('2.jpg'), file('3.jpg')], {rt:runtime(), shrink:async f => f, request});
  assert.deepEqual(sent.map(s => [s.id, s.count, s.raw]), [['d1', 1, null], ['d1', 1, null]]);
  assert.equal(result.done, 1); assert.equal(result.failed, '2.jpg'); assert.equal(result.attachments.length, 1);
  assert.match(result.message, /저장 결과를 확인하지 못했어요/);
  await assert.rejects(m.uploadDiaryPhotos(row({attachments:Array.from({length:19}, (_, i) => photo('p' + i))}), [file('a'), file('b')], {rt:runtime(), shrink:async f => f, request}), /20장/);
  const wrong = await m.uploadDiaryPhotos(row(), [file('a')], {rt:runtime(), shrink:async f => f, request:async () => ({ok:true, note_id:'other', attachments:[]})});
  assert.equal(wrong.done, 0); assert.ok(wrong.failed);
});

test('a non-photo file is refused before any upload', async () => {
  const m = await mod;
  await assert.rejects(m.shrinkPhoto(new File(['x'], 'a.pdf', {type:'application/pdf'})), /사진이 아니에요/);
  await assert.rejects(m.shrinkPhoto(new File([], 'empty.jpg', {type:'image/jpeg'})), /빈 파일/);
});

test('photo comments: kept in metadata.photo_comments only (other metadata stays), 200 chars, one line, only for photos still on the day', async () => {
  const m = await mod, rt = runtime((path, o) => [{...row(), ...o.body}]);
  const base = row({attachments:[photo('a'), photo('b')], metadata:{tasks:[1], photo_comments:{a:'하나', gone:'없는 사진', b:'  '}}});
  assert.deepEqual(m.photoComments(base), {a:'하나'});
  assert.deepEqual(m.photoComments(row()), {}); assert.deepEqual(m.photoComments(null), {});
  assert.deepEqual(m.photoComments(row({attachments:[photo('a')], metadata:{photo_comments:['x']}})), {});
  assert.equal(m.cleanComment('  두 줄\n로  쓴  글 '), '두 줄 로 쓴 글');
  assert.equal(m.cleanComment('가'.repeat(200)).length, 200);
  assert.throws(() => m.cleanComment('가'.repeat(201)), /200자/);
  assert.equal(m.cleanComment('😀'.repeat(200)).length, 400);
  await m.saveDiaryComments(base, {a:'하나', b:' 둘 '}, rt);
  assert.deepEqual(Object.keys(rt.calls[0].body).sort(), ['metadata', 'updated_at']);
  assert.deepEqual(rt.calls[0].body.metadata, {tasks:[1], photo_comments:{a:'하나', b:'둘'}});
  // Nothing changed: no write. The last comment removed drops the key.
  const same = await m.saveDiaryComments(row({attachments:[photo('a')], metadata:{photo_comments:{a:'하나'}}}), {a:'하나'}, rt);
  assert.equal(rt.calls.length, 1); assert.equal(same.id, 'd1');
  await m.saveDiaryComments(row({attachments:[photo('a')], metadata:{x:1, photo_comments:{a:'하나'}}}), {a:''}, rt);
  assert.deepEqual(rt.calls[1].body.metadata, {x:1});
  await m.saveDiaryComments(row({attachments:[photo('a')]}), {a:'가'.repeat(201)}, rt).then(() => assert.fail('over 200'), error => assert.match(error.message, /200자/));
  assert.equal(rt.calls.length, 2);
});

test('removing a photo takes its comment in the same write; a day without comments sends no metadata', async () => {
  const m = await mod, rt = runtime((path, o) => [{...row(), ...o.body}]);
  await m.removeDiaryPhoto(row({attachments:[photo('a'), photo('b')], metadata:{tasks:[1], photo_comments:{a:'하나', b:'둘'}}}), 'a', rt);
  assert.deepEqual(rt.calls[0].body.attachments, [photo('b')]);
  assert.deepEqual(rt.calls[0].body.metadata, {tasks:[1], photo_comments:{b:'둘'}});
  await m.removeDiaryPhoto(row({attachments:[photo('a'), photo('b')], metadata:{photo_comments:{a:'하나'}}}), 'a', rt);
  assert.deepEqual(rt.calls[1].body.metadata, {});
  await m.removeDiaryPhoto(row({attachments:[photo('a'), photo('b')], metadata:{}}), 'a', rt);
  assert.equal('metadata' in rt.calls[2].body, false);
});

// UI-PC일기 ①: the same owner's sign-in refresh (new token) keeps the photo object URLs; a real owner change or a
// sign-out drops and revokes them. A photo the browser could not draw is forgotten only if it is still that copy.
test('photo cache: same-owner token refresh keeps object URLs, owner change or sign-out revokes them', async () => {
  const m = await mod, revoked = [], realRevoke = URL.revokeObjectURL;
  URL.revokeObjectURL = url => { revoked.push(url); };
  try {
    const rt = {context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})}, config:{url:'https://x.invalid', key:'k'},
      session:{ensure:async () => true, read:() => ({access_token:'t', user:{id:'u'}})}};
    let reads = 0;
    const fetcher = async () => { reads++; return new Response(new Blob(['x'], {type:'image/png'}), {headers:{'content-type':'image/png'}}); };
    m.photoSessionChanged({user:{id:'u'}});
    const first = await m.diaryPhotoUrl('d1', 'a', 'small', {rt, fetcher});
    assert.equal(m.photoSessionChanged({access_token:'t2', user:{id:'u'}}), false);
    assert.equal(await m.diaryPhotoUrl('d1', 'a', 'small', {rt, fetcher}), first);
    assert.equal(reads, 1); assert.deepEqual(revoked, []);
    // A failed draw of an older copy does not drop a newer one; the failed copy itself is dropped and revoked.
    await m.forgetDiaryPhoto('d1', 'a', 'small', 'blob:other');
    assert.equal(await m.diaryPhotoUrl('d1', 'a', 'small', {rt, fetcher}), first); assert.equal(reads, 1);
    await m.forgetDiaryPhoto('d1', 'a', 'small', first);
    assert.deepEqual(revoked, [first]);
    const second = await m.diaryPhotoUrl('d1', 'a', 'small', {rt, fetcher});
    assert.equal(reads, 2); assert.notEqual(second, first);
    assert.equal(m.photoSessionChanged({user:{id:'other'}}), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(revoked, [first, second]);
    await m.diaryPhotoUrl('d1', 'a', 'small', {rt, fetcher});
    assert.equal(m.photoSessionChanged(null), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(revoked.length, 3);
  } finally { URL.revokeObjectURL = realRevoke; }
});

// JOURNAL-일기사진정리: the Drive original of a photo taken out of a day goes to the Drive trash through basket-files photo-prune.
function pruneRuntime() { return {session:{ensure:async () => true, read:() => ({access_token:'tok'})}, config:{url:'https://x.invalid', key:'anon'}}; }
test('pruneDiaryPhotos asks photo-prune with the plain ids and returns the counts', async () => {
  const m = await mod, calls = [];
  const fetcher = async (url, init) => { calls.push({url, init}); return new Response(JSON.stringify({ok:true, action:'photo-prune', requested:1, trashed:1, kept:0, failed:0, unknown:0, results:[]}), {status:200}); };
  assert.deepEqual(await m.pruneDiaryPhotos(['a', 'a'], {rt:pruneRuntime(), fetcher}), {trashed:1, kept:0, failed:0, unknown:0});
  assert.equal(calls[0].url, 'https://x.invalid/functions/v1/basket-files?action=photo-prune');
  assert.equal(calls[0].init.method, 'POST'); assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(calls[0].init.body), {action:'photo-prune', file_ids:['a']});
});
test('pruneDiaryPhotos never throws and never sends bad input; an old server or an error means null', async () => {
  const m = await mod, rt = pruneRuntime();
  const never = async () => { throw new Error('must not be called'); };
  assert.equal(await m.pruneDiaryPhotos([], {rt, fetcher:never}), null);
  assert.equal(await m.pruneDiaryPhotos(['a/b'], {rt, fetcher:never}), null);
  assert.equal(await m.pruneDiaryPhotos(Array.from({length:21}, (_, i) => 'f' + i), {rt, fetcher:never}), null);
  assert.equal(await m.pruneDiaryPhotos(['a'], {rt:{...rt, session:{ensure:async () => false, read:() => null}}, fetcher:never}), null);
  for (const reply of [() => new Response('{"code":"OCR_REQUEST_INVALID"}', {status:400}), () => new Response('x', {status:200}), () => { throw new Error('offline'); },
    () => new Response(JSON.stringify({ok:true, action:'note-delete'}), {status:200})]) assert.equal(await m.pruneDiaryPhotos(['a'], {rt, fetcher:async () => reply()}), null);
});

test('DIARY-넣은사진원본: 붙은 사진의 번호→첨부 id를 돌려주고, 원본 식별값은 metadata.photo_origins에 읽은 그대로일 때만 더한다', async () => {
  const m = await mod, sent = [];
  const file = name => new File(['x'], name, {type:'image/jpeg'});
  const request = async fd => { sent.push(fd.get('file').name); return {ok:true, note_id:'d1', attachments:sent.map(n => photo('id-' + n))}; };
  const up = await m.uploadDiaryPhotos(row(), [file('1.jpg'), file('2.jpg')], {rt:runtime(), shrink:async f => f, request});
  assert.deepEqual(up.addedIds, {0:'id-1.jpg', 1:'id-2.jpg'});
  const base = row({attachments:[photo('id-1.jpg'), photo('id-2.jpg')], metadata:{starred_at:'t', photo_comments:{'id-1.jpg':'c'}}});
  const rt = runtime((path, o) => [{...base, ...o.body}]);
  const saved = await m.saveDiaryOrigins(base, {'id-1.jpg':'onedrive:OD1', 'id-2.jpg':'phone:ms:7', other:'onedrive:zz'}, rt);
  assert.deepEqual(saved.metadata, {starred_at:'t', photo_comments:{'id-1.jpg':'c'}, photo_origins:{'id-1.jpg':'onedrive:OD1', 'id-2.jpg':'phone:ms:7'}});
  assert.match(rt.calls[0].path, /&updated_at=eq\.2026-10-03T01%3A00%3A00Z$/);
  assert.equal(rt.calls[0].body.attachments, undefined);
  // 그사이 바뀌었으면(0행) 다시 읽어 한 번 더, 그래도 안 되면 던지지 않고 원래 행을 돌려준다
  let calls = 0;
  const busy = runtime(() => { calls++; return []; });
  assert.equal((await m.saveDiaryOrigins(base, {'id-1.jpg':'onedrive:OD1'}, busy)).id, 'd1');
  assert.ok(calls >= 2);
  const none = runtime(); assert.equal(await m.saveDiaryOrigins(base, {}, none), base); assert.equal(none.calls.length, 0);
  // 사진을 뺄 때 그 사진의 원본 식별값도 같은 저장에서 빠진다
  const withO = row({attachments:[photo('a'), photo('b')], metadata:{photo_origins:{a:'onedrive:1', b:'phone:ms:2'}, starred_at:'t'}});
  const rt2 = runtime((path, o) => [{...withO, ...o.body}]);
  await m.removeDiaryPhoto(withO, 'a', rt2);
  assert.deepEqual(rt2.calls[0].body.metadata, {photo_origins:{b:'phone:ms:2'}, starred_at:'t'});
  const rt3 = runtime((path, o) => [{...withO, ...o.body}]);
  await m.removeDiaryPhotos(row({attachments:[photo('a')], raw_text:'글', metadata:{photo_origins:{a:'onedrive:1'}}}), ['a'], rt3);
  assert.deepEqual(rt3.calls[0].body.metadata, {});
});

// S67-20 본문 사진: a photo put in the text is a copy on the same row but not one of the day's photos (grid, calendar, preview, count).
test('S67-20: text photos (doc drive:<id> or metadata.body_photos) are not day photos; saving the text writes body_photos in the same PATCH', async () => {
  const m = await mod;
  const image = id => ({type:'image', attrs:{src:'drive:' + id, alt:''}});
  const form = {v:'ed1', doc:{type:'doc', content:[{type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'글'}]}, {type:'photo_row', content:[image('b')]}]}};
  const r = row({attachments:[photo('a'), photo('b'), photo('c')], doc:form, metadata:{body_photos:['c']}});
  assert.deepEqual(m.diaryPhotos(r).map(f => f.drive_file_id), ['a']);
  assert.deepEqual(m.diaryBodyPhotos(r).map(f => f.drive_file_id), ['b', 'c']);
  assert.deepEqual(m.photoComments({...r, metadata:{photo_comments:{a:'하나', b:'둘'}}}), {a:'하나'});
  // The month list reads no doc: metadata alone is enough.
  assert.deepEqual(m.diaryPhotos({attachments:[photo('a'), photo('c')], metadata:{body_photos:['c']}}).map(f => f.drive_file_id), ['a']);
  const rt = runtime((path, o) => [{...r, ...o.body}]);
  await m.saveDiaryText(row({attachments:[photo('a'), photo('b')], metadata:{photo_comments:{a:'x'}}}), '글\n\n[사진]', rt, {doc:form});
  assert.deepEqual(rt.calls[0].body.metadata, {photo_comments:{a:'x'}, body_photos:['b']});
  // A photo no longer in the text leaves body_photos; nothing changed → metadata not sent.
  const rt2 = runtime((path, o) => [{...r, ...o.body}]);
  await m.saveDiaryText(row({attachments:[photo('a'), photo('b')], metadata:{body_photos:['b']}}), '글', rt2, {doc:{v:'ed1', doc:{type:'doc', content:[{type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:'글'}]}]}}});
  assert.deepEqual(rt2.calls[0].body.metadata, {});
  const rt3 = runtime((path, o) => [{...r, ...o.body}]);
  await m.saveDiaryText(row({attachments:[photo('a'), photo('b')], metadata:{body_photos:['b']}}), '글\n\n[사진]', rt3, {doc:form});
  assert.equal(rt3.calls[0].body.metadata, undefined);
  // Taking a text photo off the row drops it from body_photos in the same write.
  const rt4 = runtime((path, o) => [{...r, ...o.body}]);
  await m.removeDiaryPhotos(row({attachments:[photo('a'), photo('b')], metadata:{body_photos:['b']}}), ['b'], rt4);
  assert.deepEqual(rt4.calls[0].body.metadata, {});
});

// DAYTHUMB(요청 4376): 대표 사진은 diaryCover 한 곳 — 사진 칸 → 글 속 사진 → 원드라이브.
test('diaryCover picks the day photo, then a text photo, then the first OneDrive photo', async () => {
  const m = await mod, od = [{id:'O1'}, {id:'O2'}];
  const withBoth = row({attachments:[photo('a'), photo('b')], metadata:{body_photos:['a']}});
  assert.equal(m.diaryCover(withBoth, od).key, 'd1:b'); // 사진 칸 사진이 글 속 사진·원드라이브보다 먼저
  const bodyOnly = row({attachments:[photo('a')], metadata:{body_photos:['a']}});
  assert.equal(m.diaryCover(bodyOnly, od).key, 'd1:a'); // 글 속 사진이 원드라이브보다 먼저
  assert.equal(m.diaryCover(row(), od).key, 'od:O1');
  assert.equal(m.diaryCover(null, od).key, 'od:O1'); // 일기 없이 원드라이브만 있는 날
  assert.equal(m.diaryCover(row(), []), null);
  assert.equal(m.diaryCover(null), null);
});

// DIARY-날짜바꾸기(요청 5190)
test('저장한 하루 기록의 날짜: 글과 같은 한 번의 저장에 날짜만 더하고, 그 날에 있으면(409) 아무것도 쓰지 않는다', async () => {
  const m = await mod, row = {id:'d1', journal_day:'2026-10-03', raw_text:'글', doc:null, attachments:[], metadata:{starred_at:'x'}, updated_at:'v1'};
  let rt = runtime((path, o) => [{...row, ...o.body}]);
  assert.equal((await m.saveDiaryText(row, '새 글', rt, {doc:null, strict:true, day:'2026-10-01'})).journal_day, '2026-10-01');
  assert.equal(rt.calls.length, 1); assert.match(rt.calls[0].path, /id=eq\.d1&updated_at=eq\.v1/); assert.equal(rt.calls[0].body.journal_day, '2026-10-01'); assert.equal('metadata' in rt.calls[0].body, false);
  await m.saveDiaryText(row, '새 글', rt, {doc:null, strict:true}); assert.equal('journal_day' in rt.calls[1].body, false);
  const taken = runtime(() => { throw Object.assign(new Error('dup'), {status:409}); });
  await assert.rejects(m.saveDiaryText(row, '새 글', taken, {day:'2026-10-04'}), {code:'diary_exists'}); await assert.rejects(m.moveDiaryDay(row, '2026-10-04', taken), {code:'diary_exists'});
  await assert.rejects(m.saveDiaryText(row, '새 글', rt, {day:'2026-02-30'}), /날짜/);
});
test('날짜 되돌리기: 판만 바뀌었으면 다시 읽어 되돌리고, 다른 곳에서 또 옮겼거나 없어졌으면 그대로 둔다', async () => {
  const m = await mod; let reads = 0, writes = 0;
  const rt = runtime((path, o) => o?.method === 'PATCH' ? (++writes === 1 ? [] : [{id:'d1', ...o.body}]) : [{id:'d1', journal_day:'2026-10-01', updated_at:'v' + ++reads}]);
  assert.equal((await m.returnDiaryDay('d1', {from:'2026-10-03', to:'2026-10-01'}, rt)).journal_day, '2026-10-03'); assert.equal(writes, 2); assert.equal(reads, 2);
  assert.equal(await m.returnDiaryDay('d1', {from:'2026-10-03', to:'2026-10-02'}, rt), null); assert.equal(await m.returnDiaryDay('d1', {from:'2026-10-03', to:'2026-10-01'}, runtime(() => [])), null); assert.equal(writes, 2);
  assert.equal(await m.diaryDayOf('d1', '2026-10-03', rt), '2026-10-01'); assert.equal(await m.diaryDayOf(null, '2026-10-03', rt), '2026-10-03'); assert.equal(await m.diaryDayOf('d1', '2026-10-03', runtime(() => [])), '2026-10-03');
});

test('대표 사진: 정한 사진이 먼저, 그날에서 없어졌으면 원래 차례, 달 목록을 기다리는 동안은 id로 바로', async () => {
  const m = await mod, files = [photo('a'), photo('b')], od = [{id:'O1'}, {id:'O2'}];
  const at = cover_photo => row({attachments:files, metadata:{cover_photo}});
  assert.equal(m.diaryCover(row({attachments:files}), od).key, 'd1:a');
  assert.equal(m.diaryCover(at('file:b'), od).key, 'd1:b');
  assert.equal(m.diaryCover(at('od:O2'), od).key, 'od:O2');
  assert.equal(m.diaryCover(at('od:gone'), od).key, 'd1:a');
  assert.equal(m.diaryCover(at('file:gone'), od).key, 'd1:a');
  assert.equal(m.diaryCover({metadata:{cover_photo:'od:O2'}}, od).key, 'od:O2');
  assert.deepEqual(m.diaryCover(at('od:O2'), null, {wait:true}), {kind:'od', item:{id:'O2'}, key:'od:O2'});
  assert.equal(m.diaryCover(at({x:1}), od).key, 'd1:a');
  const {coverValue} = await import('../app/diary-cover-data.js');
  assert.equal(coverValue({source:'onedrive', key:'O1'}), 'od:O1'); assert.equal(coverValue({source:'upload', key:'a'}), 'file:a'); assert.equal(coverValue({source:'phone', key:'ms:1'}), '');
});

test('대표 사진 저장: 다른 metadata는 그대로·updated_at은 안 고침, 기록 없는 날은 만들고, 뺄 때 그것만 든 기록만 지운다', async () => {
  const m = await mod;
  const server = found => runtime((path, o) => (!o?.method || o.method === 'GET' ? found : [{...(found[0] || {}), id:'d1', ...(o.body || {})}]));
  let rt = server([row({metadata:{pinned_at:'2026-10-06T00:00:00Z', photo_comments:{a:'x'}}, attachments:[photo('a')]})]);
  await (await import('../app/diary-cover-data.js')).setDiaryCover(row(), '2026-10-06', 'file:a', rt);
  assert.deepEqual(rt.calls[1].body, {metadata:{pinned_at:'2026-10-06T00:00:00Z', photo_comments:{a:'x'}, cover_photo:'file:a'}});
  assert.match(rt.calls[1].path, /updated_at=eq\./); assert.match(rt.calls[1].path, /metadata->>cover_photo=is\.null/);
  rt = server([]);
  await (await import('../app/diary-cover-data.js')).setDiaryCover(null, '2026-10-06', 'od:O1', rt);
  assert.equal(rt.calls[1].method, 'POST'); assert.equal(rt.calls[1].body.raw_text, ' '); assert.deepEqual(rt.calls[1].body.metadata, {cover_photo:'od:O1'});
  rt = server([row({raw_text:' ', attachments:[], metadata:{cover_photo:'od:O1'}})]);
  assert.equal(await (await import('../app/diary-cover-data.js')).setDiaryCover(row(), '2026-10-06', '', rt), null); assert.equal(rt.calls[1].method, 'DELETE');
  for (const keep of [{raw_text:'글'}, {attachments:[photo('a')]}, {metadata:{cover_photo:'od:O1', starred_at:'2026-10-06T00:00:00Z'}}]) {
    rt = server([row({raw_text:' ', attachments:[], metadata:{cover_photo:'od:O1'}, ...keep})]);
    assert.ok(await (await import('../app/diary-cover-data.js')).setDiaryCover(row(), '2026-10-06', '', rt)); assert.equal(rt.calls[1].method, 'PATCH');
  }
});
