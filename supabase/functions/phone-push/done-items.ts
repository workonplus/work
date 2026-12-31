// phone-push '보낼 일' 목록 — 뒤에서 끝난 일(UI-앱안알림 4·5단계, 설계 docs/design/in-app-notices.md 4절 3·6절 A6).
// 폰 알림(예약 입구, N5·N6)과 맨 위 알림 줄(사용자 입구 `notices`)이 이 한 파일의 목록·열쇠·여는 주소를 함께 쓴다(중복 구현 금지).
// 기록은 app_push_log(migration 20261101210000_push_log_notices) 한 곳: 같은 (종류·기록 열쇠·날) 한 줄에 폰으로 보냄(status)·
// 알림 줄에 뜸(shown_at)·눌러 엶(opened_at)을 함께 적는다. 한 번 열면(opened_at) 폰 알림·알림 줄 어느 쪽에서도 다시 뜨지 않는다.
// 제목·본문·업무 내용은 기록하지 않는다. 화면에 보일 말은 종류에서 화면이 정한다(phone-push-model.mjs NOTICE_TEXT).
//
// 지금 목록에 있는 것:
// (S62-27: 'next_week' 다음 주 준비 한 장은 기능과 함께 지웠다. 'commitment' 원장 약속 종류도 뺐다 — 옛 기록 줄은 목록에서 건너뛴다.)
// - meeting_done(S48-19): 회의 녹음 전사 작업(app_meeting_transcribe_jobs, MTG-녹음초안·노트북·폰 녹음 공용)이 '끝'(done)이 됐는데
//   아직 어느 회의 기록에도 붙지 않은 것(meeting_id 없음·휴지통 아님)이 지난 하루 안에 있으면 '회의 요약' 한 줄. 화면은 전사가 끝나면
//   같은 흐름으로 회의 기록 초안(요약)을 채우므로, 녹음을 기다리다 다른 화면·앱으로 갔다가 돌아왔을 때 알림 줄로 알려 준다.
//   기록 열쇠는 끝난 서울 날짜 하나(d + 날짜): 같은 날 여러 구간·여러 회의가 끝나도 한 줄이고, 한 번 열면(✕ 포함) 그날은 다시 안 뜬다.
//   회의에 붙이면(저장 뒤 녹음 붙이기) 그 작업은 빠진다. 전사 글·파일 이름·회의 제목은 읽지 않는다(끝난 시각만).
//   읽기는 사용자 로그인(owner RLS 읽기 정책 meeting_transcribe_jobs_owner_read)으로만 한다.

export const NOTICE_LOG_KINDS = [
  "task_due", "meeting_done", "collect_stall", "morning", "evening", "quiet_digest", "test", "signup",
] as const; // app_push_log_kind_check가 받는 종류 중 지금 쓰는 것(family는 알림 줄·최근 알림에 올리지 않음 — 그대로). signup: OPS-새가입알림(운영자만)
// S62-27: DB 검사는 commitment·next_week를 그대로 받는다(옛 기록 보존). 여기서 빼서 최근 알림·'열었음'에서는 더 다루지 않는다.
export const REF_KEY = /^[A-Za-z0-9_.:-]{1,80}$/;
export const RECENT_DAYS = 7;
export const RECENT_LIMIT = 50;
const DAY_MS = 86400000;
export const MEETING_DONE_HOURS = 24;
const APP = "/work/app/";

// text: 보일 말을 서버가 주는 종류만(signup — 가입자 이름은 기록에 남기지 않으므로 그때 읽어 붙인다). 나머지는 화면이 종류로 정한다.
export type DoneItem = { kind: string; ref_key: string; day: string; open: string; text?: string };
export type RecentRow = { kind: string; ref_key: string; at: string; opened: boolean; pushed: boolean; open: string };

// 서울 시각의 날짜·요일·시.
export function kstParts(ms: number) {
  const d = new Date(ms + 9 * 3600000);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), hour: d.getUTCHours() };
}

// 누르면 가는 자리. notice=종류.열쇠는 화면이 열자마자 `opened`로 알려 '열었음'을 남기고 주소에서 지운다(폰 알림·알림 줄 같은 길).
const PLACE: Record<string, string> = {
  meeting_done: "?view=reports",
  task_due: "?view=tasks",
  collect_stall: "?view=profile&pane=status",
  morning: "?view=basket&pane=todo",
  test: "?view=settings&pane=push",
  signup: "?view=signups", // 운영자 전용 '가입자' 목록(OPS-새가입알림 ③)
  evening: "?view=news", // 저녁 Now 한 줄(OUTSIDE-바깥성명 ⑥) → News 화면
};
// taskId: 할 일 하나짜리 기한 알림이 그 할 일 창까지 열 때만(할 일 화면이 처음 열 때 주소의 task=를 읽는다). 최근 알림 목록은 id를 남기지 않아 할 일 화면으로 간다.
export function openPath(kind: string, refKey: string, taskId: string | null = null) {
  // gl:<날짜> = 구글 연결 끊김·권한 빠짐 알림(upcoming.ts linkRef): 종류와 상관없이 [구글 할 일 다시 연결]이 있는 할 일 화면. 캘린더 권한만 빠졌으면(:cal) 일정 화면.
  const place = refKey.startsWith("gl:") ? (refKey.endsWith(":cal") ? "?view=calendar" : "?view=tasks") : PLACE[kind] ?? "";
  const notice = `notice=${kind}.${encodeURIComponent(refKey)}`;
  const task = kind === "task_due" && taskId ? `&task=${taskId}` : "";
  return `${APP}${place ? `${place}${task}&${notice}` : `?${notice}`}`;
}

type Read = (path: string) => Promise<Record<string, unknown>[]>;

// 회의 요약: 지난 하루 안에 끝났는데 아직 회의에 붙지 않은 전사 작업 중 가장 늦게 끝난 것의 서울 날짜.
export function meetingDoneItem(rows: Record<string, unknown>[] | null, nowMs: number): DoneItem | null {
  const at = rows?.[0]?.finished_at;
  if (typeof at !== "string") return null;
  const ms = Date.parse(at);
  if (!Number.isFinite(ms) || ms > nowMs + 5 * 60000 || ms < nowMs - MEETING_DONE_HOURS * 3600000) return null;
  const day = kstParts(ms).day, ref = `d${day}`;
  return { kind: "meeting_done", ref_key: ref, day, open: openPath("meeting_done", ref) };
}

// 이 작업공간의 뒤에서 끝난 일. asUser = 사용자 로그인으로 읽기(owner RLS). 읽기에 실패한 재료는 건너뛴다(알림 줄이 없을 뿐).
export async function doneItems(asUser: Read, workspaceId: string, nowMs: number): Promise<DoneItem[]> {
  const out: DoneItem[] = [];
  let jobs: Record<string, unknown>[] | null = null;
  try {
    const since = encodeURIComponent(new Date(nowMs - MEETING_DONE_HOURS * 3600000).toISOString());
    jobs = await asUser(`app_meeting_transcribe_jobs?workspace_id=eq.${workspaceId}&status=eq.done&meeting_id=is.null&trashed_at=is.null`
      + `&finished_at=gte.${since}&select=finished_at&order=finished_at.desc&limit=1`);
  } catch { jobs = null; }
  const meeting = meetingDoneItem(jobs, nowMs);
  if (meeting) out.push(meeting);
  return out;
}

// 최근 알림 7일: 폰으로 보낸 것(sent)과 알림 줄에 뜬 것(shown_at)만, 새것부터. 시각은 처음 알린 때(sent_at).
export function recentRows(rows: Record<string, unknown>[]): RecentRow[] {
  const out: RecentRow[] = [];
  for (const r of rows) {
    const kind = String(r.kind ?? ""), ref = String(r.ref_key ?? "");
    if (!(NOTICE_LOG_KINDS as readonly string[]).includes(kind) || !REF_KEY.test(ref) || typeof r.sent_at !== "string") continue;
    const pushed = r.status === "sent";
    if (!pushed && !r.shown_at) continue;
    out.push({ kind, ref_key: ref, at: r.sent_at, opened: Boolean(r.opened_at), pushed, open: openPath(kind, ref) });
  }
  return out;
}
export const recentSince = (nowMs: number) => new Date(nowMs - RECENT_DAYS * DAY_MS).toISOString();
