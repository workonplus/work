#!/usr/bin/env node
// 요청 #4518: '내 기록 백업'(드라이브의 날짜 폴더, 종류 - 표.csv)을 다시 읽어 표별 줄 수를 세는 되살리기 읽개.
// 운영 DB·드라이브에 접속하지 않는다. 내려받은 날짜 폴더를 주면 표마다 줄 수(숫자)만 낸다 — 내용·칸 값은 출력하지 않는다.
//   node scripts/ops/record-backup-restore.mjs <날짜 폴더 경로>
// 되살릴 때 알아 둘 것(자동 시험 tests/record-backup-restore.test.mjs가 지킨다):
//  - 파일 이름 '<종류 이름> - <표 이름표>.csv' → 표 이름은 model.mjs CATEGORIES에서 찾는다.
//  - CSV에는 칸 종류가 없다: 빈 값(null)과 빈 글은 둘 다 빈 칸, 숫자·참거짓·JSON은 글자로 온다. DB에 다시 넣을 때는 표의 칸 종류로 바꾼다
//    (빈 칸 → null, JSON 글자 → jsonb). restoreCell이 표 계산식 막이(= + - @ 탭 앞의 ')만 걷는다.
//  - 한 가지 잃는 것: 원래 글이 정말 "'="처럼 '로 시작하고 바로 뒤가 = + - @ 탭이면 그 '가 걷힌다(막이와 구별할 수 없음).
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CATEGORIES} from '../../supabase/functions/record-backup/model.mjs';

// RFC 4180 읽기(따옴표 안 쉼표·줄바꿈·"" 처리, 맨 앞 BOM 걷기). 돌려주는 것: {cols, rows(객체 배열)}
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [], cell = '', quoted = false, i = 0, any = false;
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i += 2; continue; } quoted = false; i += 1; continue; }
      cell += ch; i += 1; continue;
    }
    if (ch === '"') { quoted = true; any = true; i += 1; continue; }
    if (ch === ',') { row.push(cell); cell = ''; any = true; i += 1; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); records.push(row); row = []; cell = ''; any = false; i += 1; continue;
    }
    cell += ch; any = true; i += 1;
  }
  if (quoted) throw new Error('CSV_BROKEN_QUOTE');
  if (any || cell || row.length) { row.push(cell); records.push(row); }
  const [cols = [], ...body] = records;
  for (const r of body) if (r.length !== cols.length) throw new Error('CSV_BROKEN_ROW');
  return {cols, rows: body.map(r => Object.fromEntries(cols.map((c, n) => [c, r[n]])))};
}

// 내보낼 때 붙인 표 계산식 막이(')를 걷는다.
export const restoreCell = s => (/^'[=+\-@\t]/.test(s) ? s.slice(1) : s);

// 파일 이름 → 표. 모르는 파일은 null.
export function tableOfFile(name) {
  for (const cat of CATEGORIES) for (const t of cat.tables) if (name === `${cat.label} - ${t.label}.csv`) return {category: cat.key, table: t.name, label: t.label};
  return null;
}

// files: Map<파일 이름, CSV 글>. 돌려주는 것: {tables: [{category, table, file, count, cols}], unknown: [모르는 파일 이름], rows(table) }
export function restoreFolder(files) {
  const tables = [], unknown = [], data = new Map();
  for (const [name, text] of files) {
    if (!name.endsWith('.csv')) continue;
    const hit = tableOfFile(name);
    if (!hit) { unknown.push(name); continue; }
    const {cols, rows} = parseCsv(text);
    const restored = rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [restoreCell(k), restoreCell(v)])));
    // 같은 표를 종류별로 나눠 담은 파일(예: 소식 표)은 합쳐 센다.
    data.set(`${hit.category}/${hit.table}`, restored);
    tables.push({...hit, file: name, count: restored.length, cols: cols.length});
  }
  return {tables, unknown, rows: key => data.get(key) || []};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const dir = process.argv[2];
  if (!dir) { console.error('날짜 폴더 경로를 준다'); process.exit(2); }
  const files = new Map(readdirSync(dir).filter(n => n.endsWith('.csv')).map(n => [n, readFileSync(join(dir, n), 'utf8')]));
  const out = restoreFolder(files);
  console.log('| 종류 | 표 | 줄 수 | 칸 수 |\n| --- | --- | --- | --- |');
  for (const t of out.tables) console.log(`| ${t.category} | ${t.table} | ${t.count} | ${t.cols} |`);
  console.log(`\n표 파일 ${out.tables.length}개, 줄 합계 ${out.tables.reduce((n, t) => n + t.count, 0)}, 모르는 파일 ${out.unknown.length}개`);
  if (out.unknown.length) process.exit(1);
}
