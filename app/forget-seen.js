// 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21)의 본 기록 읽기·쓰기 — 계산은 forget-seen-model.mjs 한 곳.
// 저장은 서버 화면 기억 view_prefs.forget_seen(내 프로필 행, 기존 owner RLS 길 그대로 — 새 표·새 함수·권한 변경 없음). 기기 저장 없음.
// - 쓰기: 잊지 말기 목록이 화면에 다 그려졌을 때 forget-list.js가 markForgetSeen을 부른다(안 본 줄이 있을 때만 — 쓸데없이 매번 쓰지 않는다).
//   서버가 이 칸을 아직 모르면(DB 적용 전) 쓰기가 거절되고, 이번 접속은 이 파일의 메모리(mem)로 본 것으로 둔다(다시 열면 숫자가 다시 보인다).
// - 읽기: 이 기기의 화면 기억 값과 메모리 중 나중 것. 홈 숫자를 셀 때는 서버 값을 한 번 더 읽어(readSeenFresh) 다른 기기에서 본 것도 맞춘다.
import {viewPrefs} from './view-prefs.js';
import {markSeen, newerSeen} from './forget-seen-model.mjs';

let mem = null, memUser = '';
const userOf = rt => { try { return rt?.context?.read?.()?.user?.id || ''; } catch { return ''; } };
const memFor = rt => (memUser && memUser === userOf(rt) ? mem : null);
export const seenValue = (rt = window.KPTURuntime) => newerSeen(viewPrefs.get('forget_seen'), memFor(rt));

// 서버에서 내 행의 forget_seen만 다시 읽는다(다른 기기에서 본 것). 못 읽으면 이 기기 값 그대로.
export async function readSeenFresh(rt = window.KPTURuntime) {
  const user = userOf(rt), local = seenValue(rt);
  if (!user) return local;
  try {
    const rows = await rt.api(`/rest/v1/app_profiles?user_id=eq.${encodeURIComponent(user)}&select=seen:view_prefs->forget_seen&limit=1`, {singleFlight: false});
    const server = Array.isArray(rows) ? rows[0]?.seen ?? null : null;
    const next = newerSeen(local, server);
    if (next && next !== local && user === userOf(rt)) { mem = next; memUser = user; }
    return next;
  } catch { return local; }
}
// 목록을 본 것으로 저장한다. rows = 지금 보이는 줄 {upcoming, family, updates, waiting}(forget-seen-model.mjs markSeen).
export function markForgetSeen(rt = window.KPTURuntime, rows = {}, now = new Date()) {
  const next = markSeen(seenValue(rt), {...rows, now});
  mem = next; memUser = userOf(rt);
  void viewPrefs.set('forget_seen', next, {rejectable: true});
  return next;
}
