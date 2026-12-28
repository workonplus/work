// HOME-줄마다두칸(요청 #3949 재발): 폴드 펼침(600~1199px) 홈 [하루] 카드의 '줄마다 두 칸' 짝 짓기 — 칸 자리 계산 한 곳.
// 칸 목록(HOME_CELLS)을 보이는 순서(DOM 순서)대로 두 칸씩 줄에 짝지어 data-cell-col(1 | 2 | solo)을 달고,
// CSS(journal.css 폴드 규칙)는 그 값으로만 자리를 정한다. 칸이 더해지거나 빠져도(읽을 글·재료·소식이 없는 날, 새 칸 추가) 줄이 저절로 다시 짝지어지고
// 짝 없는 마지막 칸은 두 칸 폭 한 줄(solo)이 된다 — 칸마다 자리를 따로 정하는 땜질을 하지 않는다.
// 새 칸을 홈에 더할 때는 HOME_CELLS에 한 줄만 더한다(위에서 아래, 왼쪽에서 오른쪽 읽는 순서 = DOM 순서).
export const HOME_CELLS = Object.freeze([
  '.journal-schedule-body', '.journal-sheet', '.journal-tasks', '.journal-done-day', '.journal-photos', '.journal-reads', '.journal-suggests', '.journal-materials',
]);
// 보이는 칸 수 → 칸마다 자리. 홀수면 마지막은 solo.
export function pairCols(count) {
  return Array.from({length: count}, (_, i) => (i === count - 1 && count % 2 === 1 ? 'solo' : i % 2 === 0 ? '1' : '2'));
}
const shown = el => !el.closest('[hidden]') && !el.matches(':empty');
// day: .journal-day 요소. 바뀐 칸 자리만 속성을 고친다(같은 값이면 건드리지 않아 다시 그리기·깜박임이 없다).
export function applyHomeCells(day) {
  if (!day) return;
  const all = [...day.querySelectorAll(HOME_CELLS.join(','))];
  const cols = pairCols(all.filter(shown).length);
  let i = 0;
  for (const el of all) {
    const want = shown(el) ? cols[i++] : null;
    if (want === null) { if (el.hasAttribute('data-cell-col')) el.removeAttribute('data-cell-col'); }
    else if (el.getAttribute('data-cell-col') !== want) el.setAttribute('data-cell-col', want);
  }
}
// CC149-K 홈 열 때 안 밀림: 불러오는 중 뼈대가 잡을 줄 수. 지난번에 다 열렸을 때의 줄 '개수'만(제목·내용 없음) 주인별 캐시(KPTURuntime.ownerCache 앞말, 아래 homeRowsMemory)에 둔다 —
// 로그아웃하면 지워지고, 없으면 아래 기본값이다. e 일정, d 다가오는 일(0·1), s '오늘 한 장' 줄(기억할 것·못 한 것), t 오늘 할 일.
export const HOME_ROWS = Object.freeze({e: 2, d: 1, s: 1, t: 1});
const ROW_MAX = Object.freeze({e: 8, d: 1, s: 2, t: 8});
export function parseHomeRows(text) {
  const nums = String(text ?? '').split(',');
  return Object.fromEntries(Object.keys(HOME_ROWS).map((k, i) => [k, /^\d{1,2}$/.test(nums[i] ?? '') ? Math.min(ROW_MAX[k], Number(nums[i])) : HOME_ROWS[k]]));
}
export const homeRowsText = rows => Object.keys(HOME_ROWS).map(k => Math.min(ROW_MAX[k], Math.max(0, Number(rows?.[k]) || 0))).join(',');
export function homeRowsMemory(rt = globalThis.KPTURuntime) {
  let now = {key: null, text: '', rows: parseHomeRows('')};
  const keyOf = () => { const id = rt?.context?.read?.()?.user?.id, prefix = rt?.ownerCache?.prefix; return id && prefix ? `${prefix}home-rows-v1:${id}` : ''; };
  const read = () => {
    const key = keyOf();
    if (now.key !== key) { let text = ''; try { text = key && localStorage.getItem(key) || ''; } catch { /* 저장소가 막히면 기본값 */ } now = {key, text, rows: parseHomeRows(text)}; }
    return now.rows;
  };
  const keep = part => {
    const text = homeRowsText({...read(), ...part});
    if (text === now.text) return;
    Object.assign(now, {text, rows: parseHomeRows(text)});
    try { if (now.key) localStorage.setItem(now.key, text); } catch { /* 다음에 기본값 */ }
  };
  return {read, keep};
}
