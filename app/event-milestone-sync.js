// CAL-일정사본맞추기(S86-06): 사업영역 '주요 일정' 행(app_project_milestones, 같은 google_event_id)은 구글 일정의 사본이다.
// 일정이 진짜이고 사본은 따라간다: (1) 일정을 Web2에서 고치면 사본의 제목·시작을 같이 고치고(syncEventMilestones),
// (2) 홈 '다가오는 일'처럼 사본을 읽는 화면은 살아 있는 일정과 맞춰 본 뒤 그리며(resolveLiveMilestones),
// 구글 쪽에서 직접 고친 사본도 읽을 때 저절로 맞춘다(patchMilestoneCopies). 계산은 event-milestone-model.mjs.
import {liveMilestones, milestoneCopyPatch} from './event-milestone-model.mjs';
import {goneEventError, goneEvent} from './calendar-gone.mjs';
const enc = encodeURIComponent;
const DAY = 86400000;
const rtOf = () => window.KPTURuntime;

// 일정 하나를 저장한 직후: 그 일정에 이어진 사본 행(사업영역마다 한 행)의 제목·시작을 일정과 같게. 이어진 행이 없으면 아무 일도 없다(돌려주는 것 없음).
export async function syncEventMilestones(event, rt = rtOf()) {
  const id = String(event?.id ?? '');
  if (!id) return false;
  const patch = milestoneCopyPatch({google_event_id: id, title: null, start_at: null}, event);
  if (!Object.keys(patch).length) return false;
  await rt.api(`/rest/v1/app_project_milestones?google_event_id=eq.${enc(id)}`, {method: 'PATCH', body: patch, prefer: 'return=minimal', singleFlight: false, expectedSessionEpoch: rt.session?.epoch?.()});
  return true;
}

// 읽을 때 맞춘 사본을 저절로 고쳐 쓴다(실패해도 화면은 그대로 — 일정 쪽 값으로 이미 그렸다).
export async function patchMilestoneCopies(patches, rt = rtOf()) {
  for (const {id, patch} of patches || []) {
    if (!id || !Object.keys(patch || {}).length) continue;
    try { await rt.api(`/rest/v1/app_project_milestones?id=eq.${enc(id)}`, {method: 'PATCH', body: patch, prefer: 'return=minimal', singleFlight: false}); } catch { /* 다음에 읽을 때 다시 */ }
  }
}

// 사본 행들을 살아 있는 일정으로 맞춘 행과 고칠 것을 돌려준다. 일정 읽기 한 번(오늘부터 가장 먼 행의 날까지) + 거기 없는 것만 하나씩.
// 못 읽은 일정(구글이 답하지 않음)은 사본 그대로 둔다 — 빈 화면보다 마지막으로 안 값이 낫다. 지워진 일정의 행만 뺀다.
export async function resolveLiveMilestones(rows, {from, rt = rtOf()} = {}) {
  const linked = (rows || []).filter((r) => r?.google_event_id);
  if (!linked.length) return {rows: rows || [], patches: []};
  const live = new Map(), goneIds = new Set();
  const last = Math.max(...linked.map((r) => Date.parse(r.start_at)).filter(Number.isFinite), from);
  try {
    const data = await rt.api(`/functions/v1/google-calendar?action=events&timeMin=${enc(new Date(from).toISOString())}&timeMax=${enc(new Date(last + 2 * DAY).toISOString())}`);
    if (Array.isArray(data?.events) && data?.connected !== false && !data?.needs_reconnect && data?.authorized !== false) for (const e of data.events) if (e?.id) live.set(String(e.id), e);
  } catch { /* 하나씩 읽어 본다 */ }
  await Promise.all([...new Map(linked.map((r) => [String(r.google_event_id), r])).values()].filter((r) => !live.has(String(r.google_event_id))).map(async (r) => {
    try {
      const data = await rt.api(`/functions/v1/google-calendar?action=event&eventId=${enc(r.google_event_id)}&calendarId=${enc(r.google_calendar_id || 'primary')}`);
      // 반복 일정의 본 일정은 첫 회 날짜를 주므로 사본(이 회차)을 덮지 않는다 — 사본 그대로.
      if (goneEvent(data?.event)) goneIds.add(String(r.google_event_id));
      else if (data?.event?.id && !data.event.recurring) live.set(String(r.google_event_id), data.event);
    } catch (e) { if (goneEventError(e)) goneIds.add(String(r.google_event_id)); }
  }));
  return liveMilestones(rows, live, goneIds);
}
