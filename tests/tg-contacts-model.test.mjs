// TGSEND2 PR4 ②(요청 #4636): 텔레그램 주소록 줄의 글자·입력 다듬기(app/tg-contacts-model.mjs). 지어낸 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {contactDesc, contactPatch, waitUntil} from '../app/tg-contacts-model.mjs';

test('줄 글자: 지금·지난 직책, 별칭, 다른 텔레그램 이름(숨은 글자는 지움)', () => {
  const orgs = new Map([['o1', 'A노조']]);
  assert.equal(contactDesc({name: '홍길동', tg_name: '길\u202e동', aliases: ['길동 선배'], roles: [{org_id: 'o1', title: '위원장'}, {org_id: 'o1', title: '고문', until: '2026-01-01'}]}, orgs),
    'A노조 위원장 · 전 A노조 고문 · 별칭 길동 선배 · 텔레그램 길동');
  assert.equal(contactDesc({name: '홍길동', tg_name: '홍길동', aliases: [], roles: []}), '');
});
test('새 줄은 서버가 정한 시각까지 대화로 못 보냄', () => {
  const now = Date.parse('2026-12-18T00:00:00Z');
  assert.equal(waitUntil({trusted_at: '2026-12-19T00:00:00Z'}, now), '2026-12-19T00:00:00Z');
  assert.equal(waitUntil({trusted_at: '2026-12-17T00:00:00Z'}, now), '');
});
test('저장 값: 별칭 나누기·겹침 빼기, 빈 직책 빼기, 지난 직책·시작일 그대로, 틀리면 까닭', () => {
  assert.deepEqual(contactPatch({name: ' 홍  길동 ', aliases: '길동 선배, 홍 위원장,길동 선배, ', roles: [{org_id: '', title: ' '}, {org_id: 'o1', title: '위원장', since: '2026-01-01'}, {org_id: null, title: '고문', until: '2025-01-01'}]}),
    {body: {name: '홍 길동', aliases: ['길동 선배', '홍 위원장'], roles: [{org_id: 'o1', title: '위원장', since: '2026-01-01'}, {org_id: null, title: '고문', until: '2025-01-01'}]}});
  for (const bad of [{name: ' '}, {name: '가'.repeat(65)}, {aliases: '가'}, {aliases: '가'.repeat(41)}, {roles: [{title: '가'.repeat(41)}]}, {roles: Array(11).fill({title: '가'})}])
    assert.ok(contactPatch({name: '홍길동', aliases: '', roles: [], ...bad}).error);
});

// TGSEND2 PR5: 단체방 줄.
test('단체방 줄: 단체방·인원수·별칭, 24시간 표시는 사람에게만, 찾은 방은 인원수로 가려 고름', async () => {
  const {isGroup, foundGroupDesc, bookSum} = await import('../app/tg-contacts-model.mjs');
  const room = {kind: 'group', name: '가상지부 간부방', tg_name: '가상지부 간부방', aliases: ['간부방'], roles: [], member_count: 12, trusted_at: '2999-01-01T00:00:00Z'};
  assert.equal(contactDesc(room), '단체방 · 12명 · 별칭 간부방');
  assert.equal(contactDesc({...room, member_count: null, aliases: [], tg_name: '새 이름'}), '단체방 · 텔레그램 새 이름');
  assert.equal(waitUntil(room, 0), '');
  assert.deepEqual([isGroup(room), isGroup({kind: 'person'}), isGroup(null)], [true, false, false]);
  assert.deepEqual([foundGroupDesc({kind: 'channel', member_count: 40}), foundGroupDesc({kind: 'chat', member_count: null})], ['40명', '인원 모름 · 작은 방']);
  assert.deepEqual([bookSum([{kind: 'person'}, {kind: 'person'}]), bookSum([{kind: 'person'}, room])], ['2명', '1명 · 방 1']);
  assert.deepEqual(contactPatch({name: ' 가상지부 간부방 ', aliases: '간부방', roles: []}).body, {name: '가상지부 간부방', aliases: ['간부방'], roles: []});
});

// 12/28: [텔레그램 연락처 모두 가져오기] 숫자·안내.
test('모두 가져오기: 숫자 줄, 넣을 수 있을 때만 넣을 수, 0명·없음·자리 모자람 안내, 거절·끊김 가르기', async () => {
  const {importView, countError, importError, importedSay} = await import('../app/tg-contacts-model.mjs');
  const c = {import_id: 'x', total: 1320, already: 0, trashed: 0, unnamed: 0, fresh: 1320, room: 1998, max: 2000};
  assert.deepEqual(importView(c), {rows: [{label: '텔레그램 연락처', sum: '1,320명'}, {label: '이미 있음', sum: '0명'}, {label: '새로 넣을 사람', sum: '1,320명'}], text: '', add: 1320});
  assert.equal(importView({...c, trashed: 2, unnamed: 3}).rows.length, 5);
  for (const [over, add] of [[{fresh: 1998}, 1998], [{fresh: 1999}, 0], [{fresh: 0}, 0], [{import_id: null}, 0], [{total: 0}, 0]]) assert.equal(importView({...c, ...over}).add, add, JSON.stringify(over));
  assert.equal(importView(null).text, '텔레그램 연락처에 사람이 없어요.'); assert.match(importView({...c, fresh: 1999}).text, /한 명도 넣지 않아요/);
  assert.match(countError('TG_BLOCKED', 90), /2분 뒤/); assert.match(countError('TG_BLOCKED', 5), /조금 뒤/);
  assert.equal(new Set(['TG_NOT_CONNECTED', 'TG_BLOCKED', 'RATE_LIMITED', 'TG_NO_LIST', 'LIST_TOO_BIG', ''].map(x => countError(x))).size, 6);
  assert.deepEqual([importError('TOO_MANY').again, importError('NOT_FOUND').again, importError('timeout').again], [true, true, false]);
  assert.equal(importedSay({added: 1200, skipped: 0}), '1,200명을 넣었어요.'); assert.match(importedSay({added: 1, skipped: 2}), /2명은 건너뛰었어요/);
});

// 12/28: 저절로 넣기 한 줄(설계 3.7절).
test('저절로 넣기 줄: 마지막 때와 새로 들어온 수, 자리 모자람은 알림, 모르는 답이면 줄 없음', async () => {
  const {autoLine} = await import('../app/tg-contacts-model.mjs'), at = v => (v === '2026-12-27T20:10:00Z' ? '때' : '?');
  const s = {last_at: '2026-12-27T20:10:00Z', added: 1200, no_room: 0, max: 2000};
  assert.deepEqual(autoLine(s, at), {error: false, text: '새 연락처는 하루 한 번 저절로 · 마지막 때 · 새로 1,200명'});
  assert.deepEqual(autoLine({...s, added: 0, no_room: 4}, at), {error: true, text: '텔레그램 연락처의 새 사람 4명을 넣지 못했어요. 주소록은 2,000줄까지예요 · 마지막 때'});
  for (const bad of [null, undefined, [], {}, {...s, last_at: null}, {...s, last_at: 'x'}, {...s, added: '3'}]) assert.equal(autoLine(bad, at), null);
});
