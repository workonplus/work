import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restRows, splitTop} from './app-e2e/helpers/rest-table.mjs';
import {orgReadTables, person, room} from './app-e2e/helpers/org-reads-data.mjs';
import {collectRecords, recordPairs, onlyPerson, RECORD_LIMIT} from '../app/org-key-people-model.mjs';
import {quietWhole} from './app-e2e/helpers/org-quiet-whole.mjs';
import {kstDay, addDays} from '../app/feed-model.mjs';
import {readFeed, readCallEdits, TELEGRAM_FIELDS} from '../app/feed-data.js';
import {readTelegramAbout, mergeFeed, nameFilters, filterChunks, roomDayFilters} from '../app/feed-about.js';
import {readSenderLinks, readSenders, readRecentLinks} from '../app/tg-sender-data.js';
import {chipsOf, peopleRows} from '../app/tg-sender-model.mjs';

// CC151-B: 조직 화면은 텔레그램 이름표·소식을 다 받지 않고 필요한 방·날·이름만 읽는다. 그래도 보이는 내용이 '다 받아 거르기'와 한 줄도 다르지 않아야 한다.
// 서버 흉내(rest-table.mjs)는 주소의 조건을 그대로 지키고 한 번에 1000줄까지만 준다 — 조건을 잘못 걸거나 1000줄에서 멈추면 여기서 달라진다.
globalThis.window ||= Object.assign(new EventTarget(), {});
const WS = 'w-same', USER = 'u-same', today = kstDay();
function world(change = () => {}) {
  const tables = orgReadTables({ws: WS, user: USER, today}), asks = [];
  change(tables);
  const rt = {context: {read: () => ({user: {id: USER}, workspace: {id: WS}})}, session: {read: () => ({user: {id: USER}})}, api: async (path, options = {}) => {
    asks.push(path);
    if (path.endsWith('/rpc/app_my_features')) return ['calls', 'telegram'];
    assert.equal(options.method || 'GET', 'GET', '읽기만 한다');
    const rows = restRows(tables, path); assert.ok(rows, path); return structuredClone(rows);
  }};
  return {tables, asks, rt, of: name => asks.filter(p => p.includes('/' + name + '?'))};
}
const seen = (rows, sel) => rows.filter(r => r.source === 'telegram' && r.hidden_at == null && r.day >= addDays(today, -120)).map(r => Object.fromEntries(sel.split(',').map(c => [c, r[c]])));

// 화면이 쓰는 순서 그대로: 이름표 사람 → 그 사람들이 나온 방·날 → 그 방·날의 소식 + 이름이 든 소식.
async function narrow(rt, people) {
  const {senderIdsOf, needlesOf} = await import('../app/org-key-people-model.mjs');
  const {readSenderPeople} = await import('../app/tg-sender-data.js');
  const senders = await readSenderPeople(rt), links = await readSenderLinks({senderIds: senderIdsOf(senders, people), from: addDays(today, -120)}, rt);
  const [a, b] = await Promise.all([readTelegramAbout({needles: people.flatMap(needlesOf)}, rt, today), readTelegramAbout({pairs: recordPairs(links)}, rt, today)]);
  return {senders: {senders, links}, telegram: mergeFeed([a, b], WS)};
}
test('[주요 인물] 지난 기록: 필요한 방·날과 이름만 읽어도 다 읽은 것과 줄·차례·글이 같다(조직마다, 칩으로 한 사람씩도)', async () => {
  const {tables, rt, of} = world();
  const all = seen(tables.app_feed_items, TELEGRAM_FIELDS).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : a.id < b.id ? 1 : -1));
  assert.ok(all.length > 4000 && tables.app_tg_day_senders.length > 6000, '전부 읽으면 여러 쪽인 양이다');
  const whole = {senders: tables.app_tg_senders, links: tables.app_tg_day_senders}, rooms = new Map(tables.app_feed_rooms.map(r => [r.room_key, r]));
  let telegram = 0;
  for (const org of tables.app_suborganizations.slice(0, 10)) {
    const people = tables.app_org_key_people.filter(p => p.organization_id === org.id), since = addDays(today, -120);
    const got = await narrow(rt, people);
    const now = collectRecords({people, telegram: got.telegram, senders: got.senders, rooms, since}), was = collectRecords({people, telegram: all, senders: whole, rooms, since});
    assert.deepEqual(now, was);
    for (const p of people) assert.deepEqual(onlyPerson(now, p.id), onlyPerson(was, p.id)); // 칩으로 한 사람만
    telegram += now.length;
  }
  assert.ok(telegram > 500);
  assert.ok(of('app_tg_day_senders').length <= 20 && of('app_feed_items').length <= 20, '조직 하나에 이름표 1~2번, 소식 2번');
});
test('띄어쓰기·대소문자가 다른 이름, 한도 80줄 끝의 같은 날, 1000줄이 넘는 결과도 빠지지 않는다', async () => {
  const {tables, rt} = world(t => {
    t.app_org_key_people[0].match_names = ['Kim Ga', person(1)];
    const items = t.app_feed_items.filter(r => r.source === 'telegram');
    items[300].title = 'KIMGA 만남'; items[301].summary = 'kim  ga 전화'; items[302].title = person(1).replace(' ', '·');
    for (let i = 1000; i < 2300; i++) items[i].title = `${person(1)} 소식 ${i}`; // 이름이 든 소식만 1,300개
  });
  const people = tables.app_org_key_people.slice(0, 2), got = await narrow(rt, people), since = addDays(today, -120);
  const all = seen(tables.app_feed_items, TELEGRAM_FIELDS), whole = {senders: tables.app_tg_senders, links: tables.app_tg_day_senders};
  for (const limit of [RECORD_LIMIT, 40]) assert.deepEqual(collectRecords({people, telegram: got.telegram, senders: got.senders, since}, limit), collectRecords({people, telegram: mergeFeed([all], WS), senders: whole, since}, limit));
  assert.ok(got.telegram.length > 1200, String(got.telegram.length));
  const titles = got.telegram.map(r => r.title + r.summary).join('\n');
  for (const t of ['KIMGA', 'kim  ga', '합성인물·001']) assert.ok(titles.includes(t), t);
  const links = Array.from({length: 300}, (_, i) => ({room_key: 'r' + i, day: addDays(today, -Math.floor(i / 7)), label: 'A', sender_id: 's'})), pairs = recordPairs(links, 80);
  assert.equal(pairs.length, 84); // 80번째와 같은 날은 모두
});

// 통화를 줄이고 답 없는 방을 늘려 여러 모양을 만든다: 텔레그램으로만 연락한 조직, 오래된 조직, 확인 상한을 넘는 조직.
const SHAPES = {
  '그대로': () => {},
  '통화 없음': t => { t.app_feed_items = t.app_feed_items.filter(r => r.source !== 'call'); },
  '묻지 않음(1:1만 연락)': t => { t.app_feed_items = t.app_feed_items.filter(r => r.source !== 'call'); for (const r of t.app_feed_items) r.raw_text = '09:00 B: 알림입니다\n09:10 A: 네'; },
  '오래된 답만': t => { t.app_feed_items = t.app_feed_items.filter(r => r.source !== 'call' || r.day < addDays(today, -60)); for (const r of t.app_feed_items) if (r.source === 'telegram') r.raw_text = r.day > addDays(today, -40) ? '09:10 A: 공지' : '09:00 B: 어때요?\n09:10 A: 좋아요'; t.app_feed_rooms = []; },
  '이름표가 적음': t => { t.app_tg_day_senders = t.app_tg_day_senders.filter((l, i) => l.room_key < room(6) && i % 5 === 0); t.app_feed_items = t.app_feed_items.filter(r => r.source !== 'call'); },
};
test("'연락 없는 조직': 주요 인물과 내 이름표만 읽어도 전부 읽은 셈과 같다(통화 없음·1:1만·확인 상한 넘음 포함)", async () => {
  const {computeQuiet} = await import('../app/org-quiet.js'), {dropContactReads} = await import('../app/contact-reads.js');
  const shown = new Set();
  for (const [name, change] of Object.entries(SHAPES)) for (const weeks of [2, 4]) for (const given of [false, true]) {
    const {tables, rt, asks, of} = world(change); dropContactReads();
    const mine = given ? {organizations: tables.app_suborganizations, assignments: tables.app_suborganization_assignees} : null;
    const got = await computeQuiet(rt, weeks, {mine}), want = quietWhole(tables, weeks, today);
    assert.deepEqual(got, want, `${name} ${weeks}주`);
    shown.add(want === null ? 'hidden' : want.rows.some(r => r.unsure) ? 'unsure' : want.rows.length ? 'rows' : 'none');
    assert.equal(of('app_suborganizations').length, given ? 0 : 1);
    assert.ok(of('app_tg_day_senders').length <= 4, `${name}: 이름표 ${of('app_tg_day_senders').length}번`);
    if (name === '그대로') assert.ok(asks.length <= 12, `${asks.length}번`);
  }
  assert.ok(shown.size >= 2, [...shown].join()); // 한 가지 모양만 견주지 않았다
});

test('이름표: 전부 읽기는 1000줄을 넘겨 끝까지, 고른 것이 비면 묻지 않고, 최근 줄은 충분하면 멈춘다', async () => {
  const {tables, rt, asks} = world();
  assert.equal((await readSenders(rt)).links.length, tables.app_tg_day_senders.length);
  asks.length = 0;
  assert.deepEqual(await readSenderLinks({senderIds: []}, rt), []); assert.deepEqual(await readSenderLinks({pairs: []}, rt), []); assert.equal(asks.length, 0);
  const day = addDays(today, -3), one = await readSenderLinks({pairs: [{room_key: room(2), day}, {room_key: room(3), day}]}, rt);
  assert.deepEqual(one, tables.app_tg_day_senders.filter(l => l.day === day && [room(2), room(3)].includes(l.room_key)).map(({workspace_id, ...l}) => l)); assert.equal(asks.length, 1);
  // 이름 상자의 칩(최근에 나온 이름 있는 사람 12명): 한 쪽만 읽어도, 후보가 모자라 더 읽어도 전부 읽은 것과 같다.
  const people = tables.app_tg_senders, whole = chipsOf(peopleRows(people, tables.app_tg_day_senders), '', 12);
  for (const count of [90, 12, 3]) {
    const list = people.map((s, i) => i < count ? s : {...s, name: null, auto_name: null}), ids = list.filter(s => (s.name || s.auto_name) && !s.is_self).map(s => s.id);
    asks.length = 0;
    const rows = await readRecentLinks({ids, enough: got => chipsOf(peopleRows(list, got).filter(x => x.last), '', 13).length > 12}, rt);
    assert.deepEqual(chipsOf(peopleRows(list, rows), ids[1], 12), chipsOf(peopleRows(list, tables.app_tg_day_senders), ids[1], 12), String(count));
    if (count === 90) assert.equal(asks.length, 1);
  }
  assert.equal(whole.length, 12);
});
test('서버 조건: 이름 낱자 사이를 비워 넓게 묻고, 긴 조건은 나누고, 고를 수 없는 이름이면 null(다 읽는 길)', async () => {
  assert.deepEqual(nameFilters(['가나']), ['title.ilike."*가*나*"', 'summary.ilike."*가*나*"']);
  assert.equal(nameFilters(['%%']), null);
  const pairs = Array.from({length: 900}, (_, i) => ({room_key: 'r' + i % 9, day: addDays(today, -i % 100)})), chunks = filterChunks(roomDayFilters(pairs));
  assert.ok(chunks.length > 1 && chunks.every(c => encodeURIComponent(c.join(',')).length <= 4100));
  assert.equal(chunks.flat().flatMap(c => splitTop(c)).length, 9);
  const {rt} = world();
  assert.equal(await readTelegramAbout({needles: Array.from({length: 400}, (_, i) => '아주긴가상이름' + i)}, rt, today), null);
  assert.ok((await readFeed('telegram', rt, today, {fields: TELEGRAM_FIELDS, max: 4000, size: 1000})).length >= 4000);
  assert.equal((await readCallEdits(rt)).size, 160);
});
test('못 읽으면 던지고(빈 목록으로 바꾸지 않음), 실패한 답은 남겨 두지 않는다', async () => {
  const {contactSenders, dropContactReads} = await import('../app/contact-reads.js'), {rt} = world(); dropContactReads();
  let cut = true; const flaky = {...rt, api: (path, o) => cut ? Promise.reject(Object.assign(Error('끊김'), {status: 500})) : rt.api(path, o)};
  await assert.rejects(contactSenders(flaky)); await assert.rejects(readSenderLinks({senderIds: ['x']}, flaky)); await assert.rejects(readTelegramAbout({needles: ['가나']}, flaky, today));
  cut = false; assert.equal((await contactSenders(flaky)).length, 90);
});
