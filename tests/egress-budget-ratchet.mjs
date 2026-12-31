// 받는 양 기준 파일(tests/fixtures/egress-budget.json)은 줄이기만 한다(이슈 #5560, docs/design/egress-budget.md 1-2절).
// 합치려는 쪽(base)의 기준과 견주어, 늘어난 숫자·새로 넣은 '묻는 곳'·지운 칸마다 이 PR이 새로 적은 까닭 한 줄(raised)이 있어야 한다.
// 사용: node tests/egress-budget-ratchet.mjs <base 커밋>
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const FILE = 'tests/fixtures/egress-budget.json';
/** 기준이 느슨해진 곳 [{key, to}]. to = 새 숫자, 새로 넣은 이름, 지운 칸이면 null. 새 칸을 더하는 것은 느슨해지는 것이 아니다. */
export function loosened(before, after, at = '') {
  return Object.entries(before).filter(([name]) => at || name !== 'raised').flatMap(([name, was]) => {
    const now = after?.[name], key = at + name;
    if (Array.isArray(was)) return Array.isArray(now) ? now.filter(one => !was.includes(one)).map(to => ({key, to})) : [{key, to: null}];
    if (was && typeof was === 'object') return now && typeof now === 'object' && !Array.isArray(now) ? loosened(was, now, `${key}.`) : [{key, to: null}];
    return typeof now !== 'number' ? [{key, to: null}] : now > was ? [{key, to: now}] : [];
  });
}
const line = r => JSON.stringify([r?.date, r?.key, r?.to ?? null, r?.why]);
/** 까닭 없이 느슨해진 곳. 까닭 = {date:'YYYY-MM-DD', key, to, why}(to가 배열이면 이름 여럿). 전부터 있던 까닭은 다시 쓰지 못하고, 적은 까닭을 지우지 못한다. */
export function unexplained(before, after) {
  const old = new Set((before.raised || []).map(line)), mine = (after.raised || []).filter(r => !old.has(line(r)));
  const good = r => /^\d{4}-\d{2}-\d{2}$/.test(r?.date || '') && typeof r.why === 'string' && r.why.trim().length >= 10;
  const kept = new Set((after.raised || []).map(line));
  return [
    ...loosened(before, after).filter(({key, to}) => !mine.some(r => good(r) && r.key === key && [r.to ?? null].flat().includes(to))).map(({key, to}) => `${key} → ${to === null ? '지움' : to}`),
    ...[...old].filter(r => !kept.has(r)).map(r => `적어 둔 까닭을 지움: ${r}`),
  ];
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2] || '';
  if (!/^[0-9a-f]{40}$/.test(base)) { console.error('견줄 커밋(40자)이 없습니다'); process.exit(1); }
  const bad = unexplained(JSON.parse(execFileSync('git', ['show', `${base}:${FILE}`], {encoding: 'utf8'})), JSON.parse(readFileSync(FILE, 'utf8')));
  for (const one of bad) console.error(`::error file=${FILE}::받는 양 기준이 까닭 없이 늘었습니다: ${one}`);
  if (bad.length) { console.error('줄이는 길을 먼저 찾고, 꼭 늘려야 하면 raised에 한 줄을 더하세요(docs/design/egress-budget.md 1-2절).'); process.exit(1); }
  console.log('받는 양 기준: 까닭 없이 늘어난 곳 없음');
}
