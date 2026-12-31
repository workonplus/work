// TG-방날짜묶기 4-가: 방·날 한 줄 목록과 방 상세의 순수 규칙(app/tg-day-model.mjs)과 화면 파일의 정적 규칙. 방·아이디·내용은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lineOf, rdKey, splitRdKey, mergeParts, daySummary, openTarget, COPY_NOTE} from '../app/tg-day-model.mjs';

const L = (room, day, o = {}) => lineOf({room_key:room, room_label:`가상 ${room}`, day, last_at:`${day}T05:00:00Z`, item_count:2, raw_count:5, headline:'', ...o});

test('방·날 열쇠와 줄 정리: 틀린 줄은 버리고 숫자·종류를 다듬는다', () => {
  assert.equal(rdKey('room-a', '2026-10-06'), 'room-a|2026-10-06');
  assert.deepEqual(splitRdKey('room-a|2026-10-06'), {room:'room-a', day:'2026-10-06'});
  assert.equal(splitRdKey('room-a'), null); assert.equal(splitRdKey('|2026-10-06'), null);
  assert.equal(lineOf(null), null); assert.equal(lineOf({room_key:'r', day:'10/06'}), null); assert.equal(lineOf({room_key:'', day:'2026-10-06'}), null);
  const l = lineOf({room_key:'r1', day:'2026-10-06', item_count:'3', raw_count:-4, chat_kind:'x', headline:' 한\n줄 '});
  assert.equal(l.item_count, 3); assert.equal(l.raw_count, 0); assert.equal(l.chat_kind, null); assert.equal(l.headline, '한 줄'); assert.equal(l.room_label, 'r1');
});

test('묶음 요약 합치기: 첫 메시지 시각 순으로 이어 붙이고 headline은 가장 이른 것, 4줄까지 보이고 나머지는 접는다', () => {
  const parts = [
    {batch:'b2', first_at:'2026-10-06T08:00:00Z', headline:'', lines:['넷째', '다섯째']},
    {batch:'b1', first_at:'2026-10-06T01:00:00Z', headline:'이른 한 줄', lines:['첫째', '둘째', '셋째'], open_ref:'123'},
    'x', null, {first_at:'z', lines:[1, 2]},
  ];
  const m = mergeParts(parts);
  assert.equal(m.headline, '이른 한 줄'); assert.deepEqual(m.lines, ['첫째', '둘째', '셋째', '넷째', '다섯째']); assert.equal(m.openRef, '123');
  const s = daySummary(parts, []);
  assert.equal(s.kind, 'ai'); assert.deepEqual(s.shown, ['첫째', '둘째', '셋째', '넷째']); assert.deepEqual(s.rest, ['다섯째']);
  assert.deepEqual(mergeParts(null), {headline:'', lines:[], openRef:''});
});

test('TG-1시간수집: 그때까지 모인 소식으로 다시 쓴 요약(c- 묶음)이 있으면 가장 나중의 것 하나와 그 뒤 보통 묶음만 쓴다', () => {
  const parts = [
    {batch:'b1', first_at:'2026-10-28T00:10:00Z', headline:'옛 묶음', lines:['옛 줄'], open_ref:'111'},
    {batch:'c-b2', first_at:'2026-10-28T01:10:00Z', headline:'첫 누적', lines:['누적 1']},
    {batch:'c-b3', first_at:'2026-10-28T02:10:00Z', headline:'둘째 누적', lines:['누적 1', '누적 2', '누적 3']},
    {batch:'b4', first_at:'2026-10-28T03:10:00Z', headline:'', lines:['읽기 실패 뒤 묶음']},
  ];
  const m = mergeParts(parts);
  assert.equal(m.headline, '둘째 누적');
  assert.deepEqual(m.lines, ['누적 1', '누적 2', '누적 3', '읽기 실패 뒤 묶음']);
  assert.equal(m.openRef, '111', '열기 값은 누적 앞 묶음에 있어도 가장 이른 것');
  // 다음 날 아침 마무리 요약은 first_at이 전날 밤이어도 저장 순서가 마지막이면 그것을 쓴다.
  const fin = [...parts, {batch:'c-b5', first_at:'2026-10-28T14:50:00Z', headline:'마무리', lines:['전체 1', '전체 2', '전체 3']}];
  assert.deepEqual(mergeParts(fin).lines, ['전체 1', '전체 2', '전체 3']);
  assert.equal(daySummary(fin, []).shown.length, 3);
});

test('요약이 없는 날(결정 4): 소식 제목 4개까지 모아 보여 주고 "AI 요약 이전 날" 표시, 표를 못 읽으면 표시 없음', () => {
  const items = ['일', '이', '삼', '사', '오', '일'].map(t => ({title:`제목 ${t}`}));
  const s = daySummary([], items);
  assert.equal(s.kind, 'titles'); assert.equal(s.lines.length, 4); assert.equal(s.old, true); assert.deepEqual(s.rest, []);
  assert.equal(daySummary(null, items, {partsKnown:false}).old, false);
  assert.equal(daySummary([], []).kind, 'none');
});

test('[텔레그램에서 열기]: 방 주소 → 번호 링크 → 앱 첫 화면 + 방 이름 복사 순서', () => {
  assert.deepEqual(openTarget({room_key:'-1001', chat_username:'fake_room_a'}), {kind:'link', url:'https://t.me/fake_room_a', how:'name'});
  assert.equal(openTarget({room_key:'55', chat_username:'@fake_user_1'}).url, 'https://t.me/fake_user_1', '1:1도 @아이디가 먼저');
  assert.equal(openTarget({room_key:'-1001234567', open_ref:'42'}).url, 'https://t.me/c/1234567/42');
  assert.equal(openTarget({room_key:'-1001234567'}).url, 'tg://openmessage?chat_id=1234567');
  assert.equal(openTarget({room_key:'-1001234567', open_ref:'4 2/..'}).url, 'tg://openmessage?chat_id=1234567', '모양이 틀린 번호는 쓰지 않는다');
  assert.equal(openTarget({room_key:'-5551'}).url, 'tg://openmessage?chat_id=5551');
  assert.equal(openTarget({room_key:'987654'}).url, 'tg://openmessage?user_id=987654');
  for (const bad of ['ab', 'a_bc', '1abcde', 'abc def', 'abcd"><x', 'a'.repeat(33)]) assert.equal(openTarget({room_key:'room-a', chat_username:bad}).kind, 'copy', bad);
  assert.deepEqual(openTarget({room_key:'room-a'}), {kind:'copy', url:'tg://'});
  assert.deepEqual(openTarget({room_key:'1; drop', chat_username:'bad id'}), {kind:'copy', url:'tg://'});
  assert.match(COPY_NOTE, /방 이름을 복사했어요/);
});

test('화면 코드: 브라우저 저장소·옛 덮어쓰기 없음, 요약 읽기는 DB 함수와 읽기 표만', () => {
  const view = readFileSync(new URL('../app/telegram-feed.js', import.meta.url), 'utf8'), data = readFileSync(new URL('../app/feed-data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(view, new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'Mutation' + 'Observer'].join('|')));
  assert.match(data, /app_feed_room_day_lines/);
  assert.doesNotMatch(data, /method:\s*'(PATCH|DELETE|PUT)'[^}]*app_feed_(rooms|folders|room_days)/);
  assert.doesNotMatch(view, /data-tg-room\b|roomsOfLines|state\.room\b/, '옛 모든 방 고르기는 없다');
  assert.match(data, /app_feed_room_news_set/); assert.doesNotMatch(data, /app_feed_(folder_|room_(set|pin|day_set|day_seen)|set_state)/, '목록과 함께 없앤 쓰기');
});

