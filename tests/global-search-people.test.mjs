// 전체 검색의 사람 목록(app/global-search-people.js): 글자마다 묻지 않고 한 번만 읽어 둔다. 못 읽은 것이 있으면 1분 뒤에 다시 읽는다. 이름은 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = Object.assign(new EventTarget(), {});
const {loadPeople} = await import('../app/global-search-people.js');
function server({fail = false} = {}) {
  const s = {fail, asked: [], context: {read: () => ({workspace: {id: 'w'}})}, session: {read: () => ({user: {id: 'u'}})}};
  s.api = async path => {
    s.asked.push(path);
    if (path.includes('/rpc/')) return [];
    if (s.fail) throw new Error('offline');
    if (path.includes('app_org_key_people')) return [{id: 'k', organization_id: 'o', name: '가온누리', match_names: []}];
    if (path.includes('app_suborganizations')) return [{id: 'o', name: '가상 지부'}];
    return [];
  };
  s.reads = () => s.asked.filter(p => p.includes('app_org_key_people')).length;
  return s;
}
test('사람 목록은 여러 글자를 쳐도 한 번만 읽고, 5분이 지나면 새로 읽는다', async () => {
  const s = server();
  const got = await Promise.all([1, 2, 3].map(n => loadPeople(s, 1000 + n)));
  assert.deepEqual(got.map(list => list.map(p => p.desc)), Array(3).fill(['주요 인물 · 가상 지부']));
  await loadPeople(s, 200000); assert.equal(s.reads(), 1);
  assert.ok(!s.asked.some(p => p.includes('app_tg_contacts')), '그 기능이 없는 작업공간은 주소록을 묻지 않는다');
  await loadPeople(s, 400000); assert.equal(s.reads(), 2);
});
test('못 읽었으면 5분 동안 비워 두지 않고 1분 뒤에 다시 읽는다', async () => {
  window.dispatchEvent(new Event('kptu:session-changed'));
  const s = server({fail: true});
  assert.deepEqual(await loadPeople(s, 1000), []);
  await loadPeople(s, 30000); assert.equal(s.reads(), 1, '1분 안에는 글자마다 다시 묻지 않는다');
  s.fail = false;
  assert.equal((await loadPeople(s, 62000)).length, 1);
});
