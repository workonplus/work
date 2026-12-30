// 노트 화면의 보고 종류 표(요청 #4954): 보고가 바뀌지 않았으면 판만 묻고 줄은 다시 받지 않는다. 바뀌었거나, 주인이 바뀌었거나, 판을 모르는 서버면 다시 받는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readReportGroups} from '../app/report-group-data.js';
import {listsChanged} from '../app/list-sync.mjs';

let people = 0;
function server({stamps = true} = {}) {
  const s = {user: 'u' + ++people, ws: 'w1', x: '1', rows: [{id: 'A1', report_group: 'meeting'}], reads: 0, during: null, answer: null};
  s.rt = {context: {read: () => ({user: {id: s.user}, workspace: {id: s.ws}})}, api: async path => {
    if (path.includes('/rpc/app_list_stamp')) { if (!stamps) throw Object.assign(new Error('PGRST202'), {status: 404}); return {meetings: {n: s.rows.length, x: s.x, b: {}}}; }
    s.reads++; const out = s.answer ? s.answer() : structuredClone(s.rows); s.during?.(); return out;
  }};
  return s;
}
const groups = got => [...got.meetings.values()].map(m => m.report_group);
const later = () => listsChanged(); // 2초 안에 물은 판을 그대로 믿지 않게(이 탭의 저장 신호와 같다)

test('바뀌지 않았으면 다시 받지 않고, 돌려준 표를 고쳐도 가진 것은 그대로다', async () => {
  const s = server(), first = await readReportGroups(s.rt); first.meetings.clear(); later();
  assert.deepEqual(groups(await readReportGroups(s.rt)), ['meeting']);
  assert.equal(s.reads, 1);
});
test('보고가 바뀌면 다시 받는다', async () => {
  const s = server(); await readReportGroups(s.rt); s.x = '2'; s.rows[0].report_group = 'event'; later();
  assert.deepEqual(groups(await readReportGroups(s.rt)), ['event']); assert.equal(s.reads, 2);
});
test('받는 사이에 바뀐 것은 다음에 다시 받는다', async () => {
  const s = server(); s.during = () => { s.x = '2'; s.rows[0].report_group = 'event'; s.during = null; };
  await readReportGroups(s.rt); later();
  assert.deepEqual(groups(await readReportGroups(s.rt)), ['event']);
});
test('작업공간이 바뀌면 앞 사람 것을 쓰지 않는다', async () => {
  const s = server(); await readReportGroups(s.rt); s.user = 'other'; s.ws = 'w2'; s.rows = [{id: 'B1', report_group: 'other'}];
  assert.deepEqual(groups(await readReportGroups(s.rt)), ['other']); assert.equal(s.reads, 2);
});
test('판을 모르는 서버와 다 받지 못한 답은 들고 있지 않는다', async () => {
  const old = server({stamps: false}); await readReportGroups(old.rt); await readReportGroups(old.rt); assert.equal(old.reads, 2);
  const s = server(); s.answer = () => null; await readReportGroups(s.rt); s.answer = null; later();
  assert.deepEqual(groups(await readReportGroups(s.rt)), ['meeting']);
});
