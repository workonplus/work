// 습관 기록(app_repeat_entries)을 보기만 하는 화면의 읽기(look): 습관 화면이 '마지막으로 본 줄'을 바꾸지 않는다.
// 바꾸면 옛 값을 띄워 둔 습관 칸에서 고칠 때, 다른 기기에서 고친 식사를 묻지 않고 덮는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {readEntries, updateEntry} from '../app/repeat-data.js';
import {readMeals} from '../app/review-report-data.js';

const item = kcal => ({name:'가상 국수', kcal}), meal = kcal => ({slot:'lunch', items:[item(kcal)]});
// 줄 하나짜리 가짜 서버: 읽은 판(updated_at)이 다르면 0줄(PostgREST와 같음).
function server() {
  const row = {id:`e-${Math.random()}`, track_id:'m', day:'2026-12-19', kind:'meal', data:meal(480), photo:[{src:'ph', id:'7'}], updated_at:'2026-12-19T01:00:00Z'};
  let n = 0;
  const api = async (path, {method = 'GET', body} = {}) => {
    if (method === 'GET') return [structuredClone(row)];
    const at = new URL(path, 'https://x.test').searchParams.get('updated_at');
    if (at && at !== `eq.${row.updated_at}`) return [];
    Object.assign(row, structuredClone(body), {updated_at:`2026-12-19T03:00:0${n++}Z`});
    return [structuredClone(row)];
  };
  const elsewhere = kcal => Object.assign(row, {data:meal(kcal), updated_at:'2026-12-19T02:00:00Z'});
  return {row, elsewhere, rt:{api, context:{read:() => ({workspace:{id:'ws'}})}}};
}
const PERIOD = {from:'2026-12-01', to:'2026-12-31'}, HABIT = {...PERIOD, kinds:['meal']};

test('돌아보기가 식사를 읽은 뒤에도, 옛 값에서 고친 저장은 다른 기기의 고침을 덮지 않고 알린다', async () => {
  const s = server();
  await readEntries(HABIT, s.rt); // 습관 화면이 480을 띄움
  s.elsewhere(700);
  assert.deepEqual(await readMeals(PERIOD, s.rt), [{day:'2026-12-19', ref:'ph:7', name:'가상 국수'}]);
  await assert.rejects(updateEntry(s.row.id, {data:meal(520)}, s.rt), e => e.code === 'note_changed' && e.fresh.data.items[0].kcal === 700);
  assert.equal(s.row.data.items[0].kcal, 700);
});
test('그사이 바뀐 것이 없으면 돌아보기를 열었어도 묻지 않고 저장된다', async () => {
  const s = server();
  await readEntries(HABIT, s.rt); await readMeals(PERIOD, s.rt);
  await updateEntry(s.row.id, {data:meal(520)}, s.rt);
  assert.equal(s.row.data.items[0].kcal, 520);
});
test('습관 화면이 다시 읽어 새 값을 띄웠으면 그 값에서 고친 저장은 그대로 된다', async () => {
  const s = server();
  await readEntries(HABIT, s.rt); s.elsewhere(700); await readEntries(HABIT, s.rt);
  await updateEntry(s.row.id, {data:meal(520)}, s.rt);
  assert.equal(s.row.data.items[0].kcal, 520);
});
// 전수: 읽은 줄을 화면에 띄우고 고치는 습관 화면(걷기는 그 저장 부분 repeat-steps-pull.js까지)만 편집용 읽기를 쓴다. 나머지(보기만)는 look:true.
test('보기만 하는 화면은 모두 look:true로 읽는다', () => {
  const EDITS = new Set(['home-repeat.js', 'repeat-steps.js', 'repeat-steps-pull.js', 'repeat-data.js']), bad = [];
  let looks = 0;
  for (const f of readdirSync(new URL('../app/', import.meta.url), {recursive:true}).filter(f => /\.m?js$/.test(f))) {
    if (EDITS.has(f)) continue;
    const src = readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
    for (const [call] of src.matchAll(/\breadEntries\(\{[^}]*\}/g)) { if (/look:\s*true/.test(call)) looks++; else bad.push(`${f}: ${call}`); }
  }
  assert.deepEqual(bad, []);
  assert.ok(looks >= 2, '하루 기록·돌아보기');
});
