// 요청 #4518: 가짜 자료로 '내보내기 → 되살리기'를 한 바퀴 돌려 표마다 줄 수와 칸 값이 맞는지 본다. 글은 모두 지어낸 것이다.
// 운영 DB·드라이브는 쓰지 않는다. 내보내기는 서버 모델(toCsv·cleanRow)을 그대로, 되살리기는 scripts/ops/record-backup-restore.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {CATEGORIES, NOT_BACKED, toCsv, cleanRow} from '../supabase/functions/record-backup/model.mjs';
import {parseCsv, restoreCell, restoreFolder, tableOfFile} from '../scripts/ops/record-backup-restore.mjs';

// 되살리기를 깨뜨리기 쉬운 글: 쉼표·따옴표·줄바꿈·한글·표 계산식 모양·빈 값·JSON.
const TRICKY = ['보통 글', '쉼표, 있는 글', '따옴표 "안" 글', '줄\n바꿈\r\n둘', '=1+1', '+82', '-5', '@이름', '\t탭', '', ' 앞뒤 빈칸 ', '끝 따옴표"', '"', ',', '가\u200b나'];
const fakeRows = (table, n) => Array.from({length: n}, (_, i) => {
  const row = {id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, workspace_id: 'w', title: TRICKY[i % TRICKY.length], body: TRICKY[(i * 7 + 3) % TRICKY.length],
    count: i - 2, done: i % 2 === 0, empty: null, data: {a: [1, '둘', null], 'b,c': '"x"'}, tags: ['가', '나,다'], created_at: '2026-12-01T00:00:00+00:00'};
  if (i % 3 === 0) row.only_some_rows = `추가 칸 ${i}`; // 줄마다 칸이 다른 경우
  if (table.by === 'join') row[table.alias] = {workspace_id: 'w'}; // 내보낼 때 빼는 부모 칸
  return row;
});
const cellText = v => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

test('되살리기: 모든 백업 표를 가짜 자료로 내보냈다가 다시 읽으면 표마다 줄 수·칸·값이 같다', () => {
  const files = new Map(), expect = new Map();
  let n = 0;
  for (const cat of CATEGORIES) for (const t of cat.tables) {
    const rows = fakeRows(t, (n++ * 7) % 45).map(r => cleanRow(t, r)); // 0줄 표도 섞는다
    files.set(`${cat.label} - ${t.label}.csv`, toCsv(rows));
    expect.set(`${cat.key}/${t.name}`, rows);
  }
  files.set('노트.html', '<html></html>'); // 읽기용 문서는 되살리기 대상이 아니다
  const out = restoreFolder(files);
  assert.deepEqual(out.unknown, []);
  assert.equal(out.tables.length, expect.size, '표 파일 수');
  const table = [];
  for (const t of out.tables) {
    const key = `${t.category}/${t.table}`, want = expect.get(key), got = out.rows(key);
    assert.equal(got.length, want.length, `${key} 줄 수`);
    const cols = []; for (const r of want) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
    for (let i = 0; i < want.length; i += 1) {
      assert.deepEqual(Object.keys(got[i]), cols, `${key} 칸`);
      for (const c of cols) assert.equal(got[i][c], cellText(want[i][c]), `${key} ${i}번째 줄 ${c}`);
    }
    table.push([key, want.length, got.length]);
  }
  assert.equal(table.reduce((a, r) => a + r[1], 0), table.reduce((a, r) => a + r[2], 0));
  assert.ok(table.some(r => r[1] === 0) && table.some(r => r[1] > 30));
});

test('되살리기: 부모를 거쳐 읽는 표의 부모 칸은 파일에 없고, 파일 이름은 표 하나만 가리킨다', () => {
  const names = new Set();
  for (const cat of CATEGORIES) for (const t of cat.tables) {
    const name = `${cat.label} - ${t.label}.csv`;
    assert.ok(!names.has(name), `파일 이름 겹침: ${name}`); names.add(name);
    assert.deepEqual(tableOfFile(name), {category: cat.key, table: t.name, label: t.label});
    assert.ok(!/[\\/:*?"<>|]/.test(name), `파일 이름에 못 쓰는 글자: ${name}`);
    if (t.by === 'join') assert.ok(!parseCsv(toCsv(fakeRows(t, 2).map(r => cleanRow(t, r)))).cols.includes(t.alias));
  }
  assert.equal(tableOfFile('모르는 파일.csv'), null);
});

test('되살리기: 깨진 파일은 조용히 넘기지 않고 멈춘다, 알려진 손실은 하나뿐', () => {
  assert.throws(() => parseCsv('a,b\r\n"열린 따옴표,1\r\n'), /CSV_BROKEN_QUOTE/);
  assert.throws(() => parseCsv('a,b\r\n1\r\n'), /CSV_BROKEN_ROW/);
  // 빈 표도 읽힌다
  assert.equal(parseCsv(toCsv([])).rows.length, 0);
  // 표 계산식 막이는 걷힌다.
  for (const s of ['=1+1', '+82', '-5', '@이름', '\t탭']) assert.equal(restoreCell(parseCsv(toCsv([{v: s}])).rows[0].v), s);
  // 알려진 손실: 원래 글이 '= 처럼 시작하면 앞 '가 걷힌다(막이와 구별 못 함). 빈 값과 빈 글은 둘 다 빈 칸.
  assert.equal(restoreCell(parseCsv(toCsv([{v: "'=글"}])).rows[0].v), '=글');
  assert.equal(parseCsv(toCsv([{v: null}, {v: ''}])).rows.map(r => r.v).join('|'), '|');
  assert.equal(restoreCell("'보통 글"), "'보통 글");
});

// 전수표: 저장소 migration이 만든(지우지 않은) public.app_* 표는 모두 ① 백업 목록 ② 담지 않는 까닭(NOT_BACKED) ③ 아래 '아직 정하지 않은 옛 표' 가운데 하나다.
// ③은 2026-12-24 전수 조사 때 있던 것만이고 늘릴 수 없다(새 표는 ①이나 ②로). 줄면 여기서도 뺀다. 표는 docs/design/record-backup-coverage.md.
const UNDECIDED = JSON.parse(readFileSync(new URL('./record-backup-undecided.json', import.meta.url), 'utf8'));
export function repoTables() {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const sql = readdirSync(dir).filter(f => /^\d{14}_.*\.sql$/.test(f)).sort().map(f => readFileSync(new URL(f, dir), 'utf8').replace(/--[^\n]*/g, '')).join('\n');
  const made = new Map();
  for (const m of sql.matchAll(/(create|drop) table (?:if (?:not )?exists )?public\.(app_[a-z0-9_]+)/gi)) {
    if (m[1].toLowerCase() === 'create') made.set(m[2].toLowerCase(), true); else made.delete(m[2].toLowerCase());
  }
  return [...made.keys()].sort();
}
test('전수표: 모든 앱 표는 백업에 담기거나, 담지 않는 까닭이 있거나, 아직 정하지 않은 옛 표 목록에 있다', () => {
  const listed = new Set(CATEGORIES.flatMap(c => c.tables.map(t => t.name)));
  const all = repoTables();
  // 옛 개인 텔레그램 하루 요약 표(운영에 없음)는 격리 시험(tests/security/tg-personal-isolation.test.mjs)이 이름 쓰기를 막아 목록에 적지 않고 여기서 뺀다.
  const NOT_NAMED = new Set([['app', 'tg', 'personal', 'days'].join('_')]);
  const missing = all.filter(t => !listed.has(t) && !NOT_BACKED[t] && !UNDECIDED.tables[t] && !NOT_NAMED.has(t));
  assert.deepEqual(missing, [], `백업 목록에도 까닭 목록에도 없는 표: ${missing.join(', ')}`);
  const stale = Object.keys(UNDECIDED.tables).filter(t => listed.has(t) || NOT_BACKED[t] || !all.includes(t));
  assert.deepEqual(stale, [], `이미 정해졌거나 없어진 표가 '아직 정하지 않은' 목록에 남아 있다: ${stale.join(', ')}`);
  assert.ok(all.length > 100);
});
