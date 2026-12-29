// 요청 #5420(docs/design/tg-ai-off.md): AI 정리가 없는 새 날을 수집함 원문으로 보이는 규칙과 읽기(필요한 날만, 한 쪽씩). 네트워크 없음. 방·사람·내용은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {archLine, archRows, archToday, withoutFeedDays, needRanges, mergeFound, CALL_MAX, MSG_PAGE} from '../app/tg-archive-model.mjs';
import {buildIndex} from '../app/tg-sender-model.mjs';
import {isUnseen, seenIndex} from '../app/tg-mark-model.mjs';
import {roomFindFilter, ARCH_FIND_COLS} from '../app/tg-room-view-model.mjs';

const raw = (o = {}) => ({room_key:'-1', room_label:'가상 방', day:'2026-12-29', last_at:'2026-12-29T01:00:00Z', message_count:7, first_id:31, last_text:'마지막  가상 글', last_file:null, chat_kind:'group', chat_username:null, ...o});
test('방·날 한 줄: 메시지 수와 마지막 글, 글 없이 첨부만이면 첨부 종류', () => {
  const l = archLine(raw());
  assert.deepEqual([l.arch, l.msg_count, l.headline, l.first_id, l.item_count], [true, 7, '마지막 가상 글', '31', 0]);
  assert.equal(archLine(raw({last_text:'', last_file:'photo'})).headline, '사진');
  assert.equal(archLine(raw({day:'x'})), null);
  assert.equal(archToday([l, archLine(raw({room_key:'-2', message_count:3})), archLine(raw({day:'2026-12-28'}))], '2026-12-29'), '오늘 메시지 10개 · 방 2곳');
  assert.equal(archToday([], '2026-12-29'), '');
});
test('같은 방·날에 이미 만든 요약이 있으면 그 줄만 남고, 새 날 줄은 안 본 것으로 세지 않는다', () => {
  const l = archLine(raw());
  assert.deepEqual(withoutFeedDays([l], [{room_key:'-1', day:'2026-12-29'}]), []);
  assert.equal(withoutFeedDays([l], [{room_key:'-1', day:'2026-12-28'}]).length, 1);
  assert.equal(isUnseen(l, seenIndex([])), false);
});
test('다시 읽는 날: 오늘·어제와 아직 안 받은 날만, 7일씩', () => {
  assert.deepEqual(needRanges('2026-12-16', '2026-12-29', '2026-12-29', () => false), [['2026-12-23', '2026-12-29'], ['2026-12-16', '2026-12-22']]);
  assert.deepEqual(needRanges('2026-12-16', '2026-12-29', '2026-12-29', () => true), [['2026-12-28', '2026-12-29']]);
  assert.deepEqual(needRanges('2026-12-24', '2026-12-26', '2026-12-29', d => d === '2026-12-25'), [['2026-12-26', '2026-12-26'], ['2026-12-24', '2026-12-24']]);
});
test('원문 줄: 이름표 순서(붙인 이름 → 나 → 수집기 이름 → A), 모르는 사람은 차례 번호, 첨부는 고정 주소만', () => {
  const index = buildIndex([{id:'s1', name:null, auto_name:null, is_self:false}, {id:'s2', name:null, auto_name:null, is_self:true}, {id:'s3', name:'가상 이름', auto_name:'수집', is_self:false}], []);
  const m = (message_id, sender_key, o = {}) => ({message_id, sent_at:'2026-12-29T00:05:00Z', sender_key, body:'글', ...o});
  const out = archRows([m(1, 'k1'), m(2, 'k1'), m(3, 'k2'), m(4, 'k3'), m(5, 'k3'), m(6, 'k9'), m(7, 'k8'), m(8, 'k9', {body:null, file_name:'가상.hwp', file_kind:'doc', drive_file_id:'FAKE_DRIVE_1'}), m(9, null, {file_name:'x', file_kind:'photo', drive_file_id:'a"onload'})],
    {ids:new Map([['k1', 's1'], ['k2', 's2'], ['k3', 's3'], ['k9', '']]), labels:new Map([['s1', 'A'], ['s2', 'B']]), index, canName:true});
  assert.deepEqual(out.map(r => r.shown.text), ['A', 'A', '나', '가상 이름', '가상 이름', '보낸 이 1', '보낸 이 2', '보낸 이 1', '보낸 이']);
  assert.deepEqual(out.map(r => r.tag), [true, false, false, false, false, false, false, false, false]);
  assert.equal(out[4].same, true); assert.equal(out[0].at, '09:05');
  assert.deepEqual(out[7].file, {text:'문서 · 가상.hwp', url:'https://drive.google.com/file/d/FAKE_DRIVE_1/view'});
  assert.deepEqual(out[8].file, {text:'사진', url:''});
});
test('방 안 찾기: 소식과 원문을 시각 순으로, 소식 원문에 이미 든 글은 한 번만', () => {
  const got = mergeFound([{id:'f', day:'2026-12-20', occurred_at:'2026-12-20T01:00:00Z', raw_text:'10:00 A: 가상 모임 시각'}],
    [{message_id:9, day:'2026-12-29', sent_at:'2026-12-29T01:00:00Z', body:'가상 모임'}, {message_id:3, day:'2026-12-20', sent_at:'2026-12-20T01:00:00Z', body:'가상 모임 시각'}], 20);
  assert.deepEqual(got.map(r => r.id), ['m:9', 'f']);
  assert.equal(roomFindFilter('두 시', ARCH_FIND_COLS), '(body.ilike."*두 시*",file_name.ilike."*두 시*")');
});

globalThis.window ??= globalThis;
const {createTgArchive} = await import('../app/tg-archive-store.js');
const ctx = {read:() => ({workspace:{id:'w'}, user:{id:'u'}})};
test('읽기: 지난 날은 한 번만, 원문은 연 방·날만 한 쪽씩, 함수가 없으면 조용히 끔', async () => {
  const calls = [], all = Array.from({length:MSG_PAGE + 5}, (_, i) => ({message_id:i + 1, sent_at:'2026-12-01T00:00:00Z', sender_key:'a1b2c3d4e5f60718', body:'글'}));
  const api = async (path, o) => {
    calls.push(path.split('?')[0].split('/').pop() + (o?.body ? ` ${o.body.p_from}~${o.body.p_to}` : ''));
    if (o?.body) return [raw({day:o.body.p_from})];
    if (path.includes('app_tg_senders')) return [{id:'s1', sender_key:'a1b2c3d4e5f60718'}];
    const q = new URL('http://x' + path).searchParams; assert.equal(q.get('workspace_id'), 'eq.w'); assert.equal(q.get('order'), 'message_id.asc');
    return all.filter(m => m.message_id > Number(q.get('message_id').slice(3))).slice(0, Number(q.get('limit')));
  };
  const a = createTgArchive({rt:{api, context:ctx}});
  assert.equal((await a.lines('2026-11-01', '2026-11-07')).length, 1);
  await a.lines('2026-11-01', '2026-11-07');
  assert.deepEqual(calls, ['app_tg_archive_day_lines 2026-11-01~2026-11-07'], '받아 둔 지난 날은 다시 묻지 않는다');
  await a.open('-1', '2026-11-01'); await a.open('-1', '2026-11-01');
  assert.equal(a.box('-1', '2026-11-01').rows.length, MSG_PAGE); assert.equal(a.box('-1', '2026-11-01').end, false);
  assert.equal(calls.filter(c => c.startsWith('app_tg_archive_messages')).length, 1);
  await a.more('-1', '2026-11-01');
  assert.equal(a.box('-1', '2026-11-01').rows.length, MSG_PAGE + 5); assert.equal(a.box('-1', '2026-11-01').end, true);
  assert.equal(calls.filter(c => c.startsWith('app_tg_senders')).length, 1, '아는 열쇠는 다시 묻지 않는다'); assert.equal(a.ids().get('a1b2c3d4e5f60718'), 's1');
  let n = 0; const b = createTgArchive({rt:{context:ctx, api:async () => { n++; throw Object.assign(Error('Could not find the function'), {status:404}); }}});
  assert.deepEqual(await b.lines('2026-11-01', '2026-11-07'), []); await b.lines('2026-11-01', '2026-11-07');
  assert.equal(n, 1); assert.equal(b.off(), true);
});
test('읽기: 한 번 한도를 채우면 기간을 나눠 다시 물어 옛 날이 잘리지 않는다', async () => {
  const asked = [], a = createTgArchive({rt:{context:ctx, api:async (path, o) => {
    asked.push([o.body.p_from, o.body.p_to]);
    return o.body.p_from === '2026-11-01' && o.body.p_to === '2026-11-07' ? Array.from({length:CALL_MAX}, (_, i) => raw({room_key:`-${i}`, day:'2026-11-07'})) : [raw({day:o.body.p_from}), raw({day:o.body.p_to, room_key:'-2'})];
  }}});
  const got = await a.lines('2026-11-01', '2026-11-07');
  assert.deepEqual(asked, [['2026-11-01', '2026-11-07'], ['2026-11-05', '2026-11-07'], ['2026-11-01', '2026-11-04']]);
  assert.equal(got.length, 4);
});
