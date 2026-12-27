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
