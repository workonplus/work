// FORGETWORK ①-c(요청 4411, 설계 docs/design/forget-work-repurpose.md 2절): 잊지 말기 '기다리는 것' 묶음의 순수 계산(DOM·네트워크 없음).
// 사용자 결정(2026-12-14 19:02): 기한 없는 약속은 말한 날 + 3일 뒤 '기다리는 것'. 기한이 있으면 기한 + 하루.
// 줄 = 상대가 나에게 한 약속 한 줄(app_waiting_items, 수집이 넣음). 지난 것만 숫자에 센다(홈 '잊지 말기 n'·묶음 머리), 아직이면 흐리게 'M/D까지 기다림'.
import {seoulDateKey, addSeoulDays} from './meeting-time.js';

export const NO_DUE_WAIT_DAYS = 3;
// 텔레그램의 메시지 하나를 바로 여는 주소(요청 5420, docs/design/tg-ai-off.md 7절). 지난 요약의 [텔레그램에서 열기](tg-day-model.mjs)도 이것을 쓴다.
// 슈퍼그룹·채널 번호(-100…)만 메시지 주소가 있다. 작은 그룹·1:1 방은 메시지를 가리키는 주소가 없어 ''.
export function messageUrl(room, message) {
  const at = /^-100(\d{1,15})$/.exec(String(room ?? '')), id = String(message ?? '');
  return at && /^[1-9]\d{0,11}$/.test(id) ? `https://t.me/c/${at[1]}/${id}` : '';
}
// 약속이 나온 텔레그램 자리. 새 줄 wait:tg:r:<방>:<날>:<메시지 번호> → {room, day, url: 텔레그램에서 그 메시지를 여는 주소('' = 그런 주소가 없는 방)},
// 옛 줄 wait:tg:<묶음>:<차례> → {feedRef}(지난 요약의 그 소식). 통화 줄·모양이 다른 것은 null.
export function waitingSource(ref) {
  const s = String(ref || ''), r = /^wait:tg:r:([A-Za-z0-9_.:-]{1,100}):(\d{4}-\d{2}-\d{2}):([A-Za-z0-9_.:-]{1,40})$/.exec(s);
  if (r) return {room: r[1], day: r[2], url: messageUrl(r[1], r[3])};
  const old = /^wait:(tg:[0-9a-f]{32}:\d{1,3})$/.exec(s);
  return old ? {feedRef: old[1]} : null;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const WAIT_SELECT = 'id,origin,who_name,what,due_day,said_day,source_ref,status,remind_at,created_at';
export const keyDays = (key, n) => seoulDateKey(addSeoulDays(key, n));
const md = key => `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const clean = (v, max) => [...String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()].slice(0, max).join('');

// 서버 줄 → 믿을 수 있는 줄(모양이 다른 것은 뺀다).
export function cleanWaiting(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && UUID.test(String(r.id)) && r.status === 'waiting' && DAY.test(String(r.said_day)) && clean(r.what, 100))
    .map(r => ({id: r.id, origin: r.origin === 'call' ? 'call' : 'telegram', who: clean(r.who_name, 40) || '상대', what: clean(r.what, 100),
      due: DAY.test(String(r.due_day || '')) ? r.due_day : null, said: r.said_day, ref: String(r.source_ref || ''), remindAt: r.remind_at || null, created: r.created_at || null}));
}
// 기다림이 끝나는 날(이날부터 '지남'): 기한 + 1일, 기한이 없으면 말한 날 + 3일.
export const lateFrom = item => item.due ? keyDays(item.due, 1) : keyDays(item.said, NO_DUE_WAIT_DAYS);
export const isLate = (item, now = new Date()) => seoulDateKey(now) >= lateFrom(item) && !(item.remindAt && Date.parse(item.remindAt) > now.getTime());
// 묶음: 지난 것(숫자에 셈, 오래된 것 위) + 아직인 것(흐리게, 끝나는 날 순). 다시 알림으로 미룬 것은 그때까지 아직 쪽.
export function waitingGroups(items, now = new Date()) {
  const late = [], wait = [];
  for (const it of items || []) (isLate(it, now) ? late : wait).push(it);
  late.sort((a, b) => lateFrom(a).localeCompare(lateFrom(b)) || a.said.localeCompare(b.said));
  wait.sort((a, b) => lateFrom(a).localeCompare(lateFrom(b)));
  return {late, wait};
}
export const waitingLateCount = (items, now = new Date()) => (items || []).filter(it => isLate(it, now)).length;
// 줄 글: '가상 위원장 · 요구안 초안 보내 주기', 아래 작은 줄: '기한 12/16 · 2일 지남' / '12/13에 말함 · 1일 지남' / '12/17까지 기다림'.
export function waitingLine(item, now = new Date()) {
  const today = seoulDateKey(now), from = lateFrom(item), over = daysBetween(from, today) + 1;
  const meta = !isLate(item, now) ? `${md(keyDays(from, -1))}까지 기다림` : `${item.due ? `기한 ${md(item.due)}` : `${md(item.said)}에 말함`} · ${over}일 지남`;
  // 텔레그램 새 줄은 어느 방·언제 말한 것인지 함께(누를 수 없는 줄도 이것으로 찾아간다). 날이 이미 앞에 있으면 방만.
  const at = item.room ? `${item.room}${meta.startsWith(md(item.said)) ? '' : ` ${md(item.said)}`}` : '';
  return {body: `${item.who} · ${item.what}`, meta: at ? `${meta} · ${at}` : meta};
}
// 상태 고치기 몸통(화면이 고칠 수 있는 칸만: status·remind_at·decided_at·updated_at).
export function waitingPatch(act, nowIso, remindAt = null) {
  if (act === 'received' || act === 'dropped') return {status: act, decided_at: nowIso, updated_at: nowIso};
  if (act === 'waiting') return {status: 'waiting', decided_at: null, remind_at: null, updated_at: nowIso};
  if (act === 'remind' && remindAt) return {remind_at: remindAt, updated_at: nowIso};
  return null;
}
