// OCCASIONS: 생활 › 경조사 칸의 서버 길(표 app_occasion_people·app_occasions·app_occasion_money, migration 20261226160000).
// 전체 기능('full_app') 작업공간의 주인만 읽고 쓴다 — 서버(RLS)가 거절한다. 화면은 여기 한 곳으로만 표를 부른다(tests/security/occasions-isolation.test.mjs).
// 모든 저장은 서버. 기기 저장 없음. 다른 화면·보고·찾기·공유는 이 표를 읽지 않는다.
// 고치기는 '내가 본 판(rev)'을 조건으로 한다 — 다른 기기가 먼저 고쳤으면 0줄이 되어 덮어쓰지 않는다(STALE).
// 일정의 원본은 Google: 이미 있는 연결(Edge google-calendar)의 일정 만들기·고치기·지우기·읽기를 그대로 부르고, 여기에는 일정 번호만 둔다.
import {readPages} from './page-reads.mjs';

const T = {people: '/rest/v1/app_occasion_people', occasions: '/rest/v1/app_occasions', money: '/rest/v1/app_occasion_money'}, enc = encodeURIComponent;
// 표가 아직 없음(DB 적용 전) → 칸을 그리지 않는다.
export const occasionMissing = error => /\b(404|PGRST205|42P01)\b/.test(`${error?.status || ''} ${error?.code || ''} ${error?.message || ''}`);
export class StaleError extends Error { constructor() { super('다른 곳에서 먼저 수정했어요.'); this.name = 'StaleError'; } }
const wsId = rt => rt?.context?.read?.()?.workspace?.id || '';
const one = rows => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장하지 못했어요.'); return rows[0]; };
const write = (rt, path, method, body) => rt.api(path, {method, prefer: 'return=representation', body, singleFlight: false});
// 서버는 한 번에 1,000줄까지만 준다 — 고정된 차례로 끝까지 이어 읽는다(잘리면 합계가 틀린다).
const PAGE = 1000, all = (rt, path) => readPages(offset => rt.api(`${path}&limit=${PAGE}&offset=${offset}`), {size: PAGE});
const at = (rt, name, id) => `${T[name]}?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}`;

/** 모두 읽기(휴지통에 든 사람·경조사도 deleted_at과 함께 — 화면이 occasion-model visible·trashRows로 가른다). 표가 아직 없으면 null. 돌려줌 {people, occasions, money}. */
export async function readOccasions(rt = window.KPTURuntime) {
  const ws = wsId(rt);
  if (!ws) return null;
  const q = `workspace_id=eq.${enc(ws)}`;
  try {
    const [people, occasions, money] = await Promise.all([
      all(rt, `${T.people}?${q}&select=id,name,relation,rev,deleted_at&order=name.asc,id.asc`),
      all(rt, `${T.occasions}?${q}&select=id,person_id,whose,kind,on_date,at_time,yearly,lunar_month,lunar_day,place,memo,alerts,cal_id,event_id,rev,deleted_at&order=on_date.asc.nullslast,id.asc`),
      all(rt, `${T.money}?${q}&select=id,occasion_id,person_id,dir,amount,rev,created_at&order=id.asc`),
    ]);
    if (![people, occasions, money].every(Array.isArray)) throw new Error('불러오지 못했어요.');
    return {people, occasions, money};
  } catch (error) { if (occasionMissing(error)) return null; throw error; }
}
/** 넣기. name = 'people' | 'occasions' | 'money'. 돌려줌 서버가 저장한 줄(서버가 글자 칸의 숫자 묶음을 지운 뒤의 값). */
export const addRow = async (name, row, rt = window.KPTURuntime) => one(await write(rt, T[name], 'POST', {...row, workspace_id: wsId(rt)}));
/** 고치기: 내가 본 판(rev)이 그대로일 때만. 0줄이면 StaleError. 돌려줌 고친 줄. */
export async function editRow(name, row, patch, rt = window.KPTURuntime) {
  const got = await write(rt, `${at(rt, name, row.id)}&rev=eq.${enc(row.rev)}`, 'PATCH', {...patch, rev: row.rev + 1});
  if (Array.isArray(got) && got.length === 0) throw new StaleError();
  return one(got);
}
/** 휴지통으로(사람·경조사). 서버가 시각을 채운다. 돌려줌 휴지통에 든 줄(되돌릴 때 쓸 판 번호가 들어 있다). */
export const trashRow = (name, row, extra = {}, rt = window.KPTURuntime) => editRow(name, row, {...extra, deleted_at: new Date().toISOString()}, rt);
/** 휴지통에서 꺼내기. */
export const restoreRow = (name, row, rt = window.KPTURuntime) => editRow(name, row, {deleted_at: null}, rt);
/** 휴지통에서 영구 삭제(사람·경조사). 서버는 휴지통에 든 줄만 지운다 — 경조사의 돈 줄은 함께 사라지고, 사람은 이어진 줄이 남아 있으면 지워지지 않는다. */
export async function purgeRow(name, id, rt = window.KPTURuntime) { one(await write(rt, `${at(rt, name, id)}&deleted_at=not.is.null`, 'DELETE')); }
/** 돈 줄 지우기(값 하나를 비우는 것 — 되돌리기는 같은 줄을 다시 넣는다). 다른 곳에서 이미 지웠으면 그대로 지운 것이다. */
export async function dropMoney(id, rt = window.KPTURuntime) { await write(rt, at(rt, 'money', id), 'DELETE'); }

// ── 구글 일정(이미 있는 연결) ──
const CAL = '/functions/v1/google-calendar';
/** 캘린더가 이어져 있는지. 다른 화면이 이미 받은 답이 있으면 그것을 쓴다. 모르면 false. */
export async function calendarConnected(rt = window.KPTURuntime) {
  const cached = window.__KPTU_GOOGLE_STATE__;
  if (cached && typeof cached.connected === 'boolean') return cached.connected;
  try { return (await rt.api(`${CAL}?action=status`))?.connected === true; } catch { return false; }
}
const calPost = async (rt, body) => { const d = await rt.api(CAL, {method: 'POST', body, singleFlight: false}); if (d?.error) throw new Error('일정 요청 실패'); return d; };
/** 내 기본 캘린더에 일정을 만든다. 돌려줌 {cal_id, event_id, link}. */
export async function calendarAdd(body, rt = window.KPTURuntime) {
  const d = await calPost(rt, {action: 'create-event', calendar_id: 'primary', ...body});
  if (!d?.event?.id) throw new Error('일정 요청 실패');
  return {cal_id: d.event.calendarId || 'primary', event_id: d.event.id, link: d.event.htmlLink || ''};
}
export const calendarMove = (o, body, rt = window.KPTURuntime) => calPost(rt, {action: 'update-event', calendar_id: o.cal_id, event_id: o.event_id, ...body});
export const calendarRemove = (o, rt = window.KPTURuntime) => calPost(rt, {action: 'delete-event', calendar_id: o.cal_id, event_id: o.event_id});
/** 일정이 이미 없다는 답인지(404·410). */
export const calendarGone = error => /\b(404|410)\b|not ?found|deleted/i.test(`${error?.status || ''} ${error?.message || ''}`);
/** 이어 둔 일정 하나 읽기. 돌려줌 일정({start, allDay, location, htmlLink}) | null(일정이 지워짐) | undefined(지금은 알 수 없음). */
export async function calendarRead(o, rt = window.KPTURuntime) {
  try {
    const d = await rt.api(`${CAL}?action=event&calendarId=${enc(o.cal_id)}&eventId=${enc(o.event_id)}`);
    return d?.event && d.event.id ? d.event : undefined;
  } catch (error) {
    return calendarGone(error) ? null : undefined;
  }
}
