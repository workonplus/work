// HOME-점잊지말기만(2026-11-29 사용자 결정 "이제 잊지 말기 밖에 없어"): '잊지 말기' 처리 전 줄 수를 세는 곳은 여기 한 곳이다.
// 홈 점·PC 메뉴 '홈' 숫자(home-summary.js)와 잊지 말기 목록(forget-list.js openCount)이 같은 함수 forgetOpenCount를 부른다.
// 세는 것 = 잊지 말기 목록(forget-list.js items())이 처리 전 줄로 그리는 출처뿐:
//   다가오는 것(일정 준비 + 곧 기한 할 일, FW111-4a) · 가족 제안(가족 기능이 있을 때) · 미분류 업데이트 줄(보류한 것은 빼고 — 목록의 업데이트 줄과 같은 visibleNotes 'unclassified').
// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 쪽 잊지 말기 제안(챙길 것·텔레그램 요청 후보, 통화·텔레그램 소식)은 목록에서 뺐으므로
//   여기서도 세지 않는다(서버 표의 쌓인 줄은 그대로). 목록에 없는 출처는 여기서도 세지 않는다 — 목록에서 출처를 빼면 이 함수에서도 같이 뺀다.
import {readBasket, visibleNotes} from './basket-data.js';
import {freshCount} from './forget-seen-model.mjs';

// 미분류 업데이트 줄 수: 잊지 말기 목록 업데이트 줄(basket.js updateItems)과 같은 판정.
export const unsortedUpdates = (notes, links, docs = []) => visibleNotes(notes || [], links || [], 'unclassified', docs || []).length;
// 같은 줄들의 만든 때(created_at) 목록 — '안 본 줄'만 셀 때 쓴다(forget-seen-model.mjs).
export const unsortedUpdateStamps = (notes, links, docs = []) => visibleNotes(notes || [], links || [], 'unclassified', docs || []).map(n => String(n?.created_at || ''));
// 순수: 목록 재료 → 숫자. 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): seen(view_prefs.forget_seen)이 있으면 처리 전 줄 가운데 안 본 줄만 센다
//   (본 줄은 목록에 남고 숫자에서만 빠진다, 계산은 forget-seen-model.mjs freshCount 한 곳). seen이 없으면 처리 전 줄 모두.
// updates = 미분류 업데이트의 만든 때 목록(모르면 null → 숫자도 null, 표시를 내린다). family = 가족 제안 줄(기능이 없거나 못 읽으면 null → 0줄).
// FW111-4a: upcoming = '다가오는 것' 줄(forget-upcoming-model.mjs upcomingItems, 모르면 null → 0줄).
// FORGETWORK ①-c: waiting = '기다리는 것' 중 기다림이 끝난(지난) 줄(forget-waiting-model.mjs isLate, 모르면 null → 0줄). 아직인 줄은 세지 않는다.
// 지난 약속(FORGETPROMISE)은 받지 않는다 — 숫자에 세지 않는다.
export function forgetOpenCount({family = null, updates, upcoming = null, waiting = null, seen = null} = {}) {
  return freshCount({family, updates, upcoming, waiting}, seen);
}
// 홈이 세는 재료 중 잊지 말기 업데이트 줄 읽기. PERF-첫로딩 요청 합치기(S48-59): 홈이 업무일지의 같은 읽기와 함께 시작하므로
// runtime single flight가 같은 주소를 한 번만 보낸다.
export const readInboxParts = (rt = window.KPTURuntime) => readBasket(rt);
// 업데이트 읽기(parts) + 가족 줄 + 다가오는 것 + 지난 기다리는 것 + 본 기록으로 forgetOpenCount. 읽기가 실패하면 null.
// parts: readInboxParts로 미리 시작한 읽기.
export async function readForgetCount(rt = window.KPTURuntime, {parts = null, family = null, upcoming = null, waiting = null, seen = null} = {}) {
  try {
    const basket = await (parts || readInboxParts(rt));
    return forgetOpenCount({family, updates: unsortedUpdateStamps(basket.notes, basket.links, basket.docs), upcoming, waiting, seen});
  } catch { return null; }
}
