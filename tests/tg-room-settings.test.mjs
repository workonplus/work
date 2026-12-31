import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 요청 5420(2026-12-31 사용자 결정): 뉴스방·AI 방 정하기와 보낸 사람 이름은 내 프로필 › 텔레그램 방·이름(app/tg-room-settings.js). 방·내용은 모두 지어낸 것이다.
const feed = await import('../app/feed-data.js');
const {messageUrl} = await import('../app/forget-waiting-model.mjs');
const read = f => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
const rtWith = api => ({context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}, api: async (path, opts) => api(path, opts)});
const refuse = (message, status = 400) => rtWith(async () => { throw Object.assign(new Error(message), {status}); });

test('방 표: 필요한 칸만 한 번에 읽는다', async () => {
  const paths = [];
  const {rooms} = await feed.readFeedRooms(rtWith(async path => { paths.push(path); return [{room_key: 'room-a', room_label: '방', chat_kind: 'group', news_at: '2026-12-30T01:00:00Z', ai_at: null}]; }));
  assert.equal(paths.length, 1);
  assert.match(paths[0], /^\/rest\/v1\/app_feed_rooms\?workspace_id=eq\.w&select=room_key,room_label,chat_kind,news_at,ai_at&order=room_key\.asc&/);
  assert.deepEqual(rooms.get('room-a'), {room_label: '방', chat_kind: 'group', news_at: '2026-12-30T01:00:00Z', ai_at: null});
});

test('뉴스방·AI 방: DB 함수 하나씩, 거절 까닭은 그대로, 올린 글까지(posts)는 보내지 않는다', async () => {
  const calls = [], rt = rtWith(async (path, opts) => { calls.push([path, opts?.body]); return {ok: true, ai_at: '2026-12-31T00:00:00Z', moved: 2}; });
  await feed.setRoomNews('room-a', true, rt); await feed.setRoomNews('room-a', false, rt);
  assert.equal((await feed.setRoomAi('room-a', true, rt)).moved, 2);
  assert.deepEqual(calls, [['/rest/v1/rpc/app_feed_room_news_set', {p_room_key: 'room-a', p_mode: 'links'}], ['/rest/v1/rpc/app_feed_room_news_set', {p_room_key: 'room-a', p_mode: 'off'}],
    ['/rest/v1/rpc/app_feed_room_ai', {p_room_key: 'room-a', p_on: true}]]);
  for (const [text, code] of [['TGNEWS_KIND', 'NEWS_KIND'], ['TGNEWS_FAMILY', 'NEWS_FAMILY'], ['OPERATOR_FEATURE_REQUIRED', 'REFUSED'], ['TGDG_NOT_FOUND', 'GONE']])
    assert.deepEqual(await feed.setRoomNews('room-a', true, refuse(text)), {ok: false, error: code});
  assert.equal((await feed.setRoomAi('room-a', true, refuse('Could not find the function', 404))).error, 'UNAVAILABLE');
  assert.doesNotMatch(read('tg-room-settings.js') + read('feed-data.js'), /'posts'|글까지 모으기/);
});

test('앞뒤 날: 그 방의 지우지 않은 소식이 있는 날, 휴지통에 넣은 날은 건너뛴다', async () => {
  const paths = [];
  const got = await feed.readSideDays('room-a', '2026-10-10', rtWith(async path => { paths.push(path); return path.includes('app_feed_room_days') ? [{day: '2026-10-09'}] : path.includes('day=lt.') ? [{day: '2026-10-08'}] : []; }));
  assert.deepEqual(got, {prev: '2026-10-08', next: ''});
  assert.ok(paths.slice(1).every(p => p.includes('hidden_at=is.null') && p.includes('day=not.in.(2026-10-09)')));
});

test('텔레그램 메시지 주소: 슈퍼그룹·채널 번호와 숫자 메시지 번호일 때만', () => {
  assert.equal(messageUrl('-1001234567', '89'), 'https://t.me/c/1234567/89');
  for (const [room, id] of [['-1234567', '89'], ['1234567', '89'], ['-1001234567', 'x9'], ['-1001234567', ''], ['-1001234567', '0'], ['-100123/../x', '1'], [null, null]]) assert.equal(messageUrl(room, id), '');
});

test('앱은 대화 사본(수집함 표·함수)을 부르지 않는다', () => {
  for (const f of ['telegram-feed.js', 'tg-room-settings.js', 'news-rooms.js', 'feed-data.js', 'source-open.js', 'forget-waiting.js', 'forget-waiting-open.js']) assert.doesNotMatch(read(f), /app_tg_archive/, f);
});
