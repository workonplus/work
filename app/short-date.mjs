// 목록 줄 짧은 날짜 공용 표기(서울 시간): 올해면 '11.20', 다른 해면 '25.11.20'. 화면·저장소·네트워크 없음(node --test로 시험).
// 노트 목록 날짜 칸(note-tree.mjs noteLineDate)과 (옛 브리핑 룸 다 된 줄도 썼다, S68-44).
// 'M/D'(예: '11/20')는 진행 칸 수('만드는 중 17/22')와 같은 모양이라 목록 날짜로 쓰지 않는다.
const PARTS = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'});
const part = date => Object.fromEntries(PARTS.formatToParts(date).map(p => [p.type, p.value]));
// 같은 시각 글은 한 번만 풀어 둔다(줄이 많은 목록을 다시 그릴 때 — 메모리만, 5,000개를 넘으면 비움).
const known = new Map();
function partOf(value) {
  if (typeof value !== 'string') { const d = new Date(value); return Number.isNaN(d.getTime()) ? null : part(d); }
  if (!known.has(value)) { if (known.size > 5000) known.clear(); const d = new Date(value); known.set(value, Number.isNaN(d.getTime()) ? null : part(d)); }
  return known.get(value);
}
let lastNow = NaN, lastParts = null;
export function shortListDate(value, now = new Date()) {
  const a = partOf(value); if (!a) return '';
  if (+now !== lastNow) { lastNow = +now; lastParts = part(now); }
  const b = lastParts;
  return a.year === b.year ? `${a.month}.${a.day}` : `${a.year.slice(2)}.${a.month}.${a.day}`;
}
