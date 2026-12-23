// LINK-서로연결 둘째 묶음(요청 4325): 밑줄·메모의 '연결 N' 개수 한 곳. 화면 메모리만(기기 저장 없음).
// countOf를 부른 열쇠들을 모아 한 번에(app_ties_read 200개씩) 읽고, 값이 바뀌면 onCounts 구독자가 자기 칸을 다시 그린다.
// 밑줄·메모는 app_record_ties에만 있다. 읽기가 실패하면 표시만 없다(본문·밑줄은 그대로).
import {readTieRows} from './link-ties.js';

const BATCH = 200;
const counts = new Map(), queued = new Set(), asked = new Set(), listeners = new Set();
let run = 0, scheduled = false;
const keyOf = (type, ref) => `${type}:${String(ref || '').toLowerCase()}`;

export const onCounts = fn => { listeners.add(fn); return () => listeners.delete(fn); };
// 지금 아는 개수(모르면 undefined — 읽기를 예약한다).
export function countOf(type, ref) {
  if (!ref) return 0;
  const key = keyOf(type, ref);
  if (!asked.has(key)) { asked.add(key); queued.add(key); schedule(); }
  return counts.get(key);
}
function schedule() {
  if (scheduled || !queued.size) return;
  scheduled = true;
  queueMicrotask(() => { scheduled = false; void flush([...queued]); queued.clear(); });
}
async function flush(keys) {
  const mine = run;
  let changed = false;
  for (let i = 0; i < keys.length; i += BATCH) {
    const part = keys.slice(i, i + BATCH);
    let rows;
    try { rows = await readTieRows(part.map(k => { const [type, ref] = k.split(':'); return {type, ref}; })); }
    catch { continue; }
    if (mine !== run) return;
    const got = new Map(part.map(k => [k, 0]));
    for (const r of rows) { const k = keyOf(r.for?.type, r.for?.ref); if (got.has(k)) got.set(k, got.get(k) + 1); }
    for (const [k, n] of got) { if ((counts.get(k) || 0) !== n) changed = true; counts.set(k, n); }
  }
  if (changed) emit();
}
const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch { /* 한 칸 오류가 다른 칸에 번지지 않게 */ } } };
// 연결이 바뀌면 아는 열쇠를 다시 읽는다(옛 값은 새 값이 올 때까지 그대로 보인다).
// 노트를 휴지통에 넣거나 되살린 때도(휴지통 노트의 줄은 개수에서 빠진다 — 3-5).
for (const type of ['kptu:ties-changed', 'kptu:basket-links-changed', 'kptu:basket-notes-restored']) window.addEventListener(type, () => { for (const k of asked) queued.add(k); schedule(); });
window.addEventListener('kptu:session-changed', () => { run++; counts.clear(); queued.clear(); asked.clear(); emit(); });
