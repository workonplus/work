// 잊지 말기 '기다리는 것' 줄을 누를 때만 쓰는 것(첫 화면 사슬 밖): [다시 알림]의 고를 날, 약속이 나온 대화 열기(요청 5420, docs/design/tg-ai-off.md 2절). 읽기만 한다.
// 새 줄의 출처 wait:tg:r:<방>:<날>:<메시지 번호> = 그 방·그 날의 원문(그 메시지가 바로 보이게). 옛 줄 wait:tg:<묶음>:<차례> = 소식 줄(source_ref 'tg:…', 방·날은 누를 때 읽음). 통화 줄·모양이 다른 것은 null.
import {openTelegramSource} from './source-open.js';
import {seoulDateKey} from './meeting-time.js';
import {keyDays} from './forget-waiting-model.mjs';

export const REMIND_HOUR = 8; // 다시 알림은 그날 아침 8시(서울)
// [다시 알림 ▾]: 내일 · 3일 뒤 · 다음 주 월요일(그날 아침 8시 서울).
export function remindChoices(now = new Date()) {
  const today = seoulDateKey(now), dow = new Date(`${today}T00:00:00Z`).getUTCDay(), toMon = ((8 - dow) % 7) || 7;
  const at = key => new Date(`${key}T${String(REMIND_HOUR).padStart(2, '0')}:00:00+09:00`).toISOString();
  return [['tomorrow', '내일', at(keyDays(today, 1))], ['3d', '3일 뒤', at(keyDays(today, 3))], ['monday', '다음 주 월요일', at(keyDays(today, toMon))]];
}

export function waitingSource(ref) {
  const s = String(ref || ''), r = /^wait:tg:r:([A-Za-z0-9_.:-]{1,100}):(\d{4}-\d{2}-\d{2}):([A-Za-z0-9_.:-]{1,40})$/.exec(s);
  if (r) return {room: r[1], day: r[2], message: /^\d{1,18}$/.test(r[3]) ? r[3] : ''};
  const old = /^wait:(tg:[0-9a-f]{32}:\d{1,3})$/.exec(s);
  return old ? {feedRef: old[1]} : null;
}
// 화면 이동은 source-open.js 한 길(뒤로가기 한 번 = 이 목록). 못 찾으면 false.
export async function openWaitingSource(rt, item) {
  const at = waitingSource(item?.ref), ws = rt.context?.read?.()?.workspace?.id || '';
  if (!at || !ws) return false;
  let {room, day} = at, feed = '';
  if (at.feedRef) {
    const enc = encodeURIComponent;
    const rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${enc(ws)}&source=eq.telegram&source_ref=eq.${enc(at.feedRef)}&select=id,room_key,day&limit=1`, {singleFlight: false});
    const hit = Array.isArray(rows) ? rows[0] : null;
    if (!hit?.room_key || !hit.day) return false;
    room = hit.room_key; day = hit.day; feed = hit.id;
  }
  return (await openTelegramSource(room, day, feed, {message: at.message || ''})) !== false;
}
