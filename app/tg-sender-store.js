// CC151-B: 텔레그램 소식 화면이 들고 있는 보낸 사람 이름표(이 탭 메모리만). 전에는 화면을 열 때마다 방·날·라벨 줄 수천 개를 모두 읽었다.
// 사람 줄은 목록과 함께 한 번 읽고, 방·날 줄은 원문을 펼친 그 방·그 날 것만 읽는다. 전부(whole)는 [보낸 사람 이름] 관리 화면에서만(방 수·최근 날을 센다).
// 이름을 입히는 규칙은 tg-sender-model.mjs 그대로, 그리기는 telegram-feed.js 하나다. 못 읽은 날은 A·B 그대로 보이고 [이름 붙이기]를 내지 않는다.
import {readSenderPeople, readSenderLinks, readRecentLinks} from './tg-sender-data.js';
import {buildIndex, peopleRows, chipsOf, senderShown} from './tg-sender-model.mjs';

const CHIPS = 12;
const keyOf = (room, day) => `${room}|${day}`;
export function createSenderStore({rt}) {
  let people = null, whole = null, wholeWait = null, wholeFailed = false, recent = null, recentWait = null, turn = 0, index = null;
  let days = new Map(), waits = new Map(); // days: '방|날' → {room_key, day, links}(읽은 날만)
  const links = () => whole || [...days.values()].flatMap(d => d.links);
  const remake = () => { index = people ? buildIndex(people, links()) : null; };
  const put = (room, day, rows) => days.set(keyOf(room, day), {room_key:room, day, links:rows.filter(l => l.room_key === room && l.day === day)});
  function reset() { people = whole = wholeWait = recent = recentWait = index = null; wholeFailed = false; days = new Map(); waits = new Map(); turn++; }
  // 사람 줄과 지금 쓰고 있는 만큼의 방·날 줄을 다시 읽어 한 번에 바꾼다. 못 읽으면 keep이면 지금 것 그대로, 아니면 이름표 없음(A·B). 늦게 온 옛 답은 버린다.
  async function refresh(r = rt, {all = false, keep = false} = {}) {
    const me = ++turn, pairs = [...days.values()].map(({room_key, day}) => ({room_key, day}));
    try {
      const [list, rows] = await Promise.all([readSenderPeople(r), readSenderLinks(all ? {} : {pairs}, r)]);
      if (me !== turn) return true;
      const later = [...days.values()].filter(d => !pairs.some(p => p.room_key === d.room_key && p.day === d.day)); // 읽는 사이 새로 펼친 날
      people = list; recent = recentWait = null; whole = all ? rows : null; wholeFailed = false;
      days = new Map(); for (const p of pairs) put(p.room_key, p.day, rows); for (const d of later) days.set(keyOf(d.room_key, d.day), d);
      remake(); return true;
    } catch { if (me === turn && !keep) { people = whole = index = null; wholeFailed = all; } return false; }
  }
  // 펼친 원문의 방·날. 같은 날의 소식을 여럿 펼쳐도 한 번만 읽는다.
  function ensureDay(room, day) {
    const key = keyOf(room, day);
    if (!room || !day || whole || days.has(key)) return Promise.resolve();
    if (!waits.has(key)) { const mine = waits; waits.set(key, readSenderLinks({pairs:[{room_key:room, day}]}, rt).then(rows => { if (mine === waits && !days.has(key)) { put(room, day, rows); remake(); } }, () => {}).finally(() => mine.delete(key))); }
    return waits.get(key);
  }
  // [보낸 사람 이름] 관리 화면: 전부. {ok} — 이미 읽었으면 바로.
  function ensureWhole() {
    if (whole && people) return Promise.resolve(true);
    return wholeWait ||= refresh(rt, {all:true}).finally(() => { wholeWait = null; });
  }
  // 이름 상자의 칩 재료(최근에 나온 이름 있는 사람들).
  function ensureRecent() {
    if (whole || recent || !people) return Promise.resolve();
    if (!recentWait) {
      const list = people, me = turn, ids = list.filter(s => ['name', 'auto'].includes(senderShown(s).kind)).map(s => s.id);
      const p = recentWait = readRecentLinks({ids, enough:rows => chipsOf(peopleRows(list, rows).filter(x => x.last), '', CHIPS + 1).length > CHIPS}, rt)
        .then(rows => { if (me === turn) recent = rows; }, () => { if (recentWait === p) recentWait = null; });
    }
    return recentWait;
  }
  return {reset, refresh, ensureDay, ensureWhole, ensureRecent,
    people:() => people, whole:() => !!(whole && people), wholeFailed:() => wholeFailed, index:() => index,
    canName:(room, day) => !!people && !!room && !!day && (!!whole || days.has(keyOf(room, day))),
    // 그 방·그 날의 사람 id → 라벨(A·B). 수집함 원문에 이름을 입히고 [이름 붙이기]를 걸 때 쓴다.
    labels:(room, day) => new Map((whole ? whole.filter(l => l.room_key === room && l.day === day) : days.get(keyOf(room, day))?.links || []).map(l => [l.sender_id, l.label])),
    rows:roomLabelOf => people && whole ? peopleRows(people, whole, roomLabelOf) : [],
    chips:excludeId => { const rows = whole || recent; return people && rows ? chipsOf(peopleRows(people, rows), excludeId, CHIPS) : []; }};
}
