// 잊지 말기 '기다리는 것' 줄을 누를 때만 쓰는 것(첫 화면 사슬 밖): [다시 알림]의 고를 날, 옛 줄(지난 요약의 소식) 열기. 읽기만 한다.
// 새 줄은 이 앱에 원문이 없어 텔레그램의 그 메시지를 바로 연다(forget-waiting-model.mjs waitingSource — 줄이 주소를 직접 갖는다).
import {openTelegramSource} from './source-open.js';
import {seoulDateKey} from './meeting-time.js';
import {keyDays, waitingSource} from './forget-waiting-model.mjs';

export const REMIND_HOUR = 8; // 다시 알림은 그날 아침 8시(서울)
// [다시 알림 ▾]: 내일 · 3일 뒤 · 다음 주 월요일(그날 아침 8시 서울).
export function remindChoices(now = new Date()) {
  const today = seoulDateKey(now), dow = new Date(`${today}T00:00:00Z`).getUTCDay(), toMon = ((8 - dow) % 7) || 7;
  const at = key => new Date(`${key}T${String(REMIND_HOUR).padStart(2, '0')}:00:00+09:00`).toISOString();
  return [['tomorrow', '내일', at(keyDays(today, 1))], ['3d', '3일 뒤', at(keyDays(today, 3))], ['monday', '다음 주 월요일', at(keyDays(today, toMon))]];
}

// 옛 줄만: 지난 요약의 그 소식을 연다. 화면 이동은 source-open.js 한 길(뒤로가기 한 번 = 이 목록). 못 찾으면 false.
export async function openWaitingSource(rt, item) {
  const at = waitingSource(item?.ref), ws = rt.context?.read?.()?.workspace?.id || '', enc = encodeURIComponent;
  if (!at?.feedRef || !ws) return false;
  const rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${enc(ws)}&source=eq.telegram&source_ref=eq.${enc(at.feedRef)}&select=id,room_key,day&limit=1`, {singleFlight: false});
  const hit = Array.isArray(rows) ? rows[0] : null;
  return !!hit?.room_key && !!hit.day && (await openTelegramSource(hit.room_key, hit.day, hit.id)) !== false;
}
