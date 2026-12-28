// CC149: 본 것을 바로 다시 그리는 메모리 바구니(app/seen-cache.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSeen, isWrite} from '../app/seen-cache.mjs';

const setup = (max = 3) => {
  const on = new EventTarget(), who = {user: {id: 'u1'}, workspace: {id: 'w1'}};
  const seen = createSeen({max, rt: () => ({context: {read: () => who}}), on});
  return {seen, who, saved: path => on.dispatchEvent(Object.assign(new Event('kptu:api-saved'), {detail: {path}})), session: () => on.dispatchEvent(new Event('kptu:session-changed'))};
};
test('저장이 있으면 모두 버리고, 읽기만 하는 요청은 저장으로 치지 않는다', () => {
  const {seen, saved} = setup();
  seen.keep('a', 1); saved('/rest/v1/rpc/app_ties_read'); saved('/functions/v1/onedrive-photos'); saved('/rest/v1/rpc/app_trash_list'); saved('/functions/v1/phone-push?action=notices'); saved('/functions/v1/meeting-transcribe?action=join_list'); saved('/rest/v1/app_profiles?user_id=eq.1'); assert.equal(seen.get('a'), 1);
  saved('/rest/v1/app_meetings?id=eq.1'); assert.equal(seen.get('a'), null);
  for (const path of ['/rest/v1/app_notes', '/rest/v1/rpc/app_meeting_set_links', '/rest/v1/rpc/app_trash_restore', '/rest/v1/rpc/app_reading_keep', '/functions/v1/google-tasks', '/functions/v1/basket-files', '/functions/v1/meeting-transcribe?action=start', '/rest/v1/app_profile_workplaces', '']) assert.ok(isWrite(path), path);
});
test('읽는 사이 저장이 끝났으면 그 답은 두지 않는다', () => {
  const {seen, saved} = setup(), turn = seen.turn();
  saved('/rest/v1/app_notes'); assert.equal(seen.keep('a', 'old', turn), false); assert.equal(seen.get('a'), null);
  assert.equal(seen.keep('a', 'new', seen.turn()), true); assert.equal(seen.get('a'), 'new');
});
test('사람·작업공간이 다르면 꺼내지지 않고, 세션이 바뀌면 비우며, 정한 수까지만 둔다', () => {
  const {seen, who, session} = setup();
  seen.keep('a', 1); who.workspace.id = 'w2'; assert.equal(seen.get('a'), null); who.workspace.id = 'w1'; assert.equal(seen.get('a'), 1);
  session(); assert.equal(seen.get('a'), null);
  for (const id of ['a', 'b', 'c', 'd']) seen.keep(id, id); assert.equal(seen.get('a'), null); assert.equal(seen.get('d'), 'd');
});
