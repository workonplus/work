// TG-원문화면(요청 5420): 텔레그램 소식 화면이 들고 있는 수집함 자료(이 탭 메모리만, 기기 저장 없음). 규칙은 tg-archive-model.mjs, 그리기는 telegram-feed.js 하나다.
// 읽기는 모두 로그인 토큰(주인 RLS + 운영자 기능 telegram). 쓰기 없음.
// - 방·날 한 줄(메시지 수·마지막 글): DB 함수 app_tg_archive_day_lines. 지난 날은 한 번 받으면 다시 받지 않고 오늘·어제만 새로 읽는다.
// - 원문: 연 방·날만 MSG_PAGE개씩(app_tg_archive_messages). 전체를 미리 받지 않는다. 약속이 나온 메시지로 열면 그 앞뒤부터 받는다(around).
// - 원문을 읽었는지는 state(방, 날) 한 곳이 말한다: unread(아직·새 글이 왔을 수 있음) · reading · failed · more(더 있음) · all(다 읽음, 비었어도 all).
//   '아직 안 읽음'과 '읽었는데 비었음'을 줄 수로 짐작하지 않는다.
// 읽지 못해도 던지지 않는다. 함수가 아직 없으면(적용 전, off) 이미 만든 요약만 보이고, 그 밖의 실패는 못 읽은 날을 기억해(failed) 화면이 실패 줄과 [다시]를 보인다.
import {workspaceOf} from './feed-data.js';
import {kstDay, missingTable} from './feed-model.mjs';
import {archLine, needRanges, MSG_PAGE, AROUND, CALL_MAX} from './tg-archive-model.mjs';

const enc = encodeURIComponent, COLS = 'message_id,sent_at,sender_key,body,forwarded,file_name,file_kind,drive_file_id';
const boxKey = (room, day) => `${room}|${day}`, nextDay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// named(방, 날): 원문과 함께 기다릴 이름표 읽기(A로 보였다가 이름으로 바뀌지 않게, 부르는 화면이 준다).
export function createTgArchive({rt, named = () => null}) {
  let days = new Map(), boxes = new Map(), ids = new Map(), turn = 0, off = false, lost = new Set(); // lost: 아직 읽지 못한 날
  const reset = () => { days = new Map(); boxes = new Map(); ids = new Map(); turn++; off = false; lost = new Set(); };
  const table = room => `/rest/v1/app_tg_archive_messages?workspace_id=eq.${enc(workspaceOf(rt))}&room_key=eq.${enc(room)}`;
  async function call(from, to, api) {
    const rows = await api.api('/rest/v1/rpc/app_tg_archive_day_lines', {method:'POST', body:{p_from:from, p_to:to}, singleFlight:false, readOnly:true});
    if (!Array.isArray(rows)) throw Error('목록을 확인하지 못했어요.');
    if (rows.length < CALL_MAX || from === to) return rows;
    const mid = nextDay(from, Math.floor((Date.parse(to) - Date.parse(from)) / 86400000 / 2)); // 한 번 한도를 채웠으면 둘로 나눠 다시(옛 날이 잘리지 않게)
    return (await Promise.all([call(nextDay(mid, 1), to, api), call(from, mid, api)])).flat();
  }
  const daysOf = (a, b) => { const out = []; for (let d = a; d <= b; d = nextDay(d, 1)) out.push(d); return out; };
  async function lines(from, to, api = rt) {
    const me = turn, today = kstDay();
    if (!off) {
      const got = await Promise.all(needRanges(from, to, today, d => days.has(d)).map(async ([a, b]) => {
        try { return [a, b, await call(a, b, api)]; }
        catch (error) { if (me === turn) { if (missingTable(error) || Number(error?.status) === 404) off = true; else daysOf(a, b).forEach(d => lost.add(d)); } return null; }
      }));
      if (me !== turn) return [];
      for (const g of got) if (g) {
        for (const d of daysOf(g[0], g[1])) { days.set(d, []); lost.delete(d); }
        for (const r of g[2]) { const l = archLine(r); if (l) days.get(l.day)?.push(l); }
      }
    }
    // 목록을 새로 읽으면(오늘이 든 기간) 못 읽은 원문은 다시, 오늘·어제 원문은 뒤에 온 것만 이어 받게 '안 읽음'으로 돌린다.
    if (to >= today) for (const [k, b] of boxes) if (b.error || k.slice(-10) >= nextDay(today, -1) && (b.end || b.wait)) Object.assign(b, {error:false, end:false, stale:true});
    return [...days].filter(([d]) => d >= from && d <= to).flatMap(([, list]) => list);
  }
  // 보낸 이 열쇠 → 이름표의 사람(처음 보는 열쇠만 묻는다). 못 읽으면 이름 없이 보인다.
  async function people(rows) {
    const need = [...new Set(rows.map(r => r.sender_key).filter(k => /^[0-9a-f]{16,32}$/.test(k || '') && !ids.has(k)))], me = turn;
    for (let i = 0; i < need.length; i += 80) {
      const part = need.slice(i, i + 80);
      const got = await rt.api(`/rest/v1/app_tg_senders?workspace_id=eq.${enc(workspaceOf(rt))}&sender_key=in.(${part.join(',')})&select=id,sender_key`, {singleFlight:false}).catch(() => null);
      if (me !== turn || !Array.isArray(got)) return;
      for (const k of part) ids.set(k, ''); for (const s of got) if (s?.id) ids.set(s.sender_key, s.id);
    }
  }
  const box = (room, day) => boxes.get(boxKey(room, day)) || null;
  // start·end: 그날 처음·끝까지 받았나. at: 마지막으로 읽은 쪽(head = 앞, tail = 뒤). again: 못 읽은 그 읽기를 다시.
  const blank = () => ({rows:[], start:true, end:false, stale:false, error:false, at:'tail', wait:null, again:null});
  const state = (room, day) => { const b = box(room, day); return !b ? 'unread' : b.wait ? 'reading' : b.error ? 'failed' : b.stale ? 'unread' : b.end ? 'all' : 'more'; };
  const page = async (room, day, cond, order, limit) => {
    const got = await rt.api(`${table(room)}&day=eq.${enc(day)}&message_id=${cond}&select=${COLS}&order=message_id.${order}&limit=${limit}`, {singleFlight:false});
    if (!Array.isArray(got)) throw Error('대화를 확인하지 못했어요.');
    return got;
  };
  // 원문 읽기는 모두 이 길: 읽는 중이면 같은 약속, 실패는 던지지 않고 failed로 남긴다. job은 바뀔 칸을 돌려준다.
  function read(room, day, at, job) {
    const key = boxKey(room, day), b = boxes.get(key) || blank(), me = turn;
    boxes.set(key, b); if (b.wait) return b.wait;
    Object.assign(b, {error:false, stale:false, at, again:() => read(room, day, at, job)});
    const names = Promise.resolve(named(room, day)).catch(() => {});
    return b.wait = (async () => {
      try {
        const next = await job(b); await Promise.all([people(next.rows), names]);
        if (me === turn) Object.assign(b, next, {again:null});
      } catch { b.error = true; } finally { b.wait = null; }
    })();
  }
  const firstPage = async (room, day) => { const got = await page(room, day, 'gt.0', 'asc', MSG_PAGE); return {rows:got, start:true, end:got.length < MSG_PAGE}; };
  // 뒤로·앞으로 한 쪽 더.
  function more(room, day) {
    if (state(room, day) === 'all') return Promise.resolve();
    return read(room, day, 'tail', async b => { const got = await page(room, day, `gt.${b.rows.at(-1)?.message_id || 0}`, 'asc', MSG_PAGE); return {rows:[...b.rows, ...got], end:got.length < MSG_PAGE}; });
  }
  function before(room, day) {
    if (box(room, day)?.start !== false) return Promise.resolve();
    return read(room, day, 'head', async b => { const got = await page(room, day, `lt.${b.rows[0].message_id}`, 'desc', MSG_PAGE); return {rows:[...got.reverse(), ...b.rows], start:got.length < MSG_PAGE}; });
  }
  // 열 때: 안 읽었거나 못 읽었으면 읽고, 이미 읽었으면 이름표만 확인한다.
  function open(room, day) {
    const s = state(room, day), b = box(room, day);
    if (s === 'reading') return b.wait;
    return s === 'failed' || s === 'unread' ? (b?.again || (() => more(room, day)))() : Promise.resolve(named(room, day)).catch(() => {});
  }
  const has = (room, day, id) => !!box(room, day)?.rows.some(r => String(r.message_id) === String(id));
  // 그 메시지가 보이게: 아직 없으면 그 앞 AROUND개와 그 뒤 한 쪽을 받아 바꾼다. 그날 그런 메시지가 없으면 그날 처음부터.
  async function around(room, day, id) {
    if (!/^\d{1,18}$/.test(String(id))) return open(room, day);
    if (box(room, day)?.wait) await box(room, day).wait;
    if (has(room, day, id)) return open(room, day);
    const s = state(room, day), b = box(room, day);
    if (s === 'all' && b.start) return;
    return read(room, day, 'tail', async () => {
      const [head, tail] = await Promise.all([page(room, day, `lt.${id}`, 'desc', AROUND), page(room, day, `gte.${id}`, 'asc', MSG_PAGE)]);
      return String(tail[0]?.message_id) === String(id) ? {rows:[...head.reverse(), ...tail], start:head.length < AROUND, end:tail.length < MSG_PAGE} : firstPage(room, day);
    });
  }
  // 이 방의 원문·첨부 이름에서 찾기(최근 먼저). filter는 tg-room-view-model.mjs roomFindFilter.
  async function find(room, filter, from, limit) {
    if (off) return [];
    const got = await rt.api(`${table(room)}&day=gte.${enc(from)}&or=${enc(filter)}&select=message_id,day,sent_at,body,file_name&order=sent_at.desc,message_id.desc&limit=${limit}`, {singleFlight:false});
    if (!Array.isArray(got)) throw Error('찾지 못했어요.');
    return got;
  }
  // 이름을 붙이거나 사람을 합친 뒤: 열쇠와 사람을 다시 맞춘다.
  async function renew() { ids = new Map(); await people([...boxes.values()].flatMap(b => b.rows)); }
  return {reset, lines, box, state, has, more, before, open, around, find, renew, ids:() => ids, off:() => off, failed:() => !off && lost.size > 0};
}
