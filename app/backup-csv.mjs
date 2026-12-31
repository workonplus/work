// 기록 표 → CSV(엑셀용) 한 곳. 서버(record-backup)와 화면([파일로 받기], 이슈 5561번)이 같이 쓴다.
// 이 글은 supabase/functions/_shared/backup-csv.mjs와 app/backup-csv.mjs에 똑같이 있다(Edge 묶음은 app/을 못 부름). tests/record-file.test.mjs가 바이트까지 같은지 본다.
export const cellText = v => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
export function toCsv(rows) {
  const cols = [];
  for (const r of rows) for (const k of Object.keys(r || {})) if (!cols.includes(k)) cols.push(k);
  const esc = s => /[",\r\n]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s;
  const lines = [cols.map(esc).join(',')];
  for (const r of rows) lines.push(cols.map(c => esc(cellText(r?.[c]))).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n'; // 엑셀에서 한글이 깨지지 않게 BOM
}
