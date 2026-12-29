// TG-발언자이름 4단계: 보낸 사람 이름 입히기 순수 규칙(app/tg-sender-model.mjs). 이름·방은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildIndex, senderShown, rawRows} from '../app/tg-sender-model.mjs';
import {telegramLines} from '../app/feed-model.mjs';

const S = (id, o = {}) => ({id, name:null, auto_name:null, is_self:false, keyed:false, ...o});
const raw = ['16:31 A: 하나', '16:33 B: 둘', '16:34 A: 셋', '16:35 A: 넷', '16:36 C: 다섯', '16:37 D: 여섯'].join('\n');

test('표시 순서: 손 이름 → 나 → 수집기 이름 → A 그대로', () => {
  assert.deepEqual(senderShown(S('1', {name:'홍길동', auto_name:'자동', is_self:true}), 'A'), {text:'홍길동', kind:'name'});
  assert.deepEqual(senderShown(S('1', {auto_name:'자동', is_self:true}), 'A'), {text:'나', kind:'self'});
  assert.deepEqual(senderShown(S('1', {auto_name:' 자동 '}), 'A'), {text:'자동', kind:'auto'});
  assert.deepEqual(senderShown(S('1'), 'A'), {text:'A', kind:'label'});
  assert.deepEqual(senderShown(null, 'B'), {text:'B', kind:'label'});
  assert.deepEqual(senderShown(S('1', {name:'  '}), 'A'), {text:'A', kind:'label'});
});

test('원문 줄: 이름 입히기, 같은 이름 이어서 말하면 두 번째부터 줄임', () => {
  const idx = buildIndex([S('p1', {name:'가상갑'}), S('p2', {is_self:true}), S('p3', {auto_name:'가상병'})],
    [{room_key:'room-a', day:'2026-10-23', label:'A', sender_id:'p1'}, {room_key:'room-a', day:'2026-10-23', label:'C', sender_id:'p2'}, {room_key:'room-a', day:'2026-10-23', label:'D', sender_id:'p3'},
     {room_key:'room-b', day:'2026-10-23', label:'B', sender_id:'p1'}]);
  const rows = rawRows(telegramLines(raw), idx, 'room-a', '2026-10-23');
  assert.deepEqual(rows.map(r => r.shown.text), ['가상갑', 'B', '가상갑', '가상갑', '나', '가상병']);
  assert.deepEqual(rows.map(r => r.same), [false, false, false, true, false, false]);
  // 다른 방·다른 날의 연결은 쓰지 않는다.
  assert.equal(rawRows(telegramLines('09:00 A: x'), idx, 'room-a', '2026-10-24')[0].shown.text, 'A');
  assert.equal(rawRows(telegramLines('09:00 B: x'), idx, 'room-b', '2026-10-23')[0].shown.text, '가상갑');
});

test('이름 없는 A·B는 줄마다 그대로', () => {
  const rows = rawRows(telegramLines('09:00 A: 1\n09:01 B: 2\n09:02 A: 3\n09:03 B: 4'), buildIndex([], []), 'r', '2026-10-20');
  assert.deepEqual(rows.map(r => r.shown.text), ['A', 'B', 'A', 'B']);
  assert.deepEqual(rows.map(r => r.same), [false, false, false, false]);
});

test('표를 읽지 못했으면(null) A·B만', () => {
  assert.equal(buildIndex(null, []), null);
  assert.equal(buildIndex([], null), null);
  const rows = rawRows(telegramLines(raw), null, 'room-a', '2026-10-23');
  assert.deepEqual(rows.map(r => r.shown.text), ['A', 'B', 'A', 'A', 'C', 'D']);
  assert.ok(rows.every(r => !r.same));
  // 머리말 같은 이름 없는 줄은 건드리지 않는다.
  const head = rawRows(telegramLines('머리말\n09:00 A: x'), null, 'r', '2026-10-20');
  assert.equal(head[0].shown.text, '');
});

test('화면 코드: 이름표는 읽기만 한다(붙이고 합치던 관리 화면은 없음), 번호·열쇠 값을 화면 상태에 두지 않음', () => {
  const data = readFileSync(new URL('../app/tg-sender-data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(data, new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB'].join('|')));
  assert.doesNotMatch(data, /method:|\/rpc\//);
  assert.doesNotMatch(data, /sender_key\s*:/);
});

// TG-불러오기속도(S70-31): 방·날짜·라벨 줄은 1000줄씩, 첫 쪽 뒤 두 쪽씩 함께 부르고, 짧은 쪽에서 멈춘다(빠짐·겹침 없음). 쪽마다 DB가 전체를 다시 확인하므로 쪽 수를 늘리지 않는다.
test('readLinkPages: first page alone, then two pages at once, few big pages, stops at the short page with rows in order', async () => {
  const {readLinkPages} = await import('../app/tg-sender-data.js');
  const total = 5925, calls = [];
  let inFlight = 0, most = 0;
  const rt = {context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})}, api:async path => {
    const offset = Number(/offset=(\d+)/.exec(path)[1]), limit = Number(/limit=(\d+)/.exec(path)[1]);
    calls.push(offset); inFlight++; most = Math.max(most, inFlight); await new Promise(r => setTimeout(r, 2)); inFlight--;
    return Array.from({length:Math.max(0, Math.min(limit, total - offset))}, (_, i) => ({n:offset + i}));
  }};
  const rows = await readLinkPages('/rest/v1/app_tg_day_senders?workspace_id=eq.w&order=day.desc', rt);
  assert.deepEqual(rows.map(r => r.n), Array.from({length:total}, (_, i) => i));
  assert.deepEqual(calls.slice(0, 1), [0]);
  assert.equal(most, 2, '두 쪽을 함께 부른다');
  assert.ok(calls.length <= 7, `6천 줄에 ${calls.length}번`);
  const small = {context:rt.context, api:async () => [{n:1}]};
  assert.equal((await readLinkPages('/x?a=1', small)).length, 1);
});
