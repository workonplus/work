import { OPERATOR_ORG_ORDER, OPERATOR_REPORT_CALENDAR, OPERATOR_MENU_LAYOUT } from '../../org-order-fixture.mjs';
import { expect } from '@playwright/test';
import {EXISTING_STAGES} from '../../dispute-stage-fixture.mjs';
import {testOrigin} from './test-origin.mjs';
import { readFileSync } from 'node:fs';
// WEEKLY-내양식자유변형 ⑤-3b: 바탕이 있는 기본 계정은 '내 양식'도 저장돼 있다(운영자처럼 — ⑤-2 자동 저장). 지어낸 고정 양식(⑤-3 전 기본 양식 글자 그대로).
const OWN_FORM = JSON.parse(readFileSync(new URL('../../fixtures/weekly-own-form-legacy-shape.json', import.meta.url), 'utf8'));
export const DEFAULT_OWN_FORM_ROW = Object.freeze({ id: 'home-own-form', name: '가상 주간 보고', source_name: null, source_file_id: null, updated_at: '2026-10-01T00:00:00Z', form: OWN_FORM });
import { openSignedIn } from './session-login.mjs';
import { installViewPrefsServer } from './view-prefs-server.mjs';
const app=testOrigin+'/app/',SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// Normalized Google Tasks create representation, matching the existing Edge contract.
export function createdTaskReply(body,{id='new',linkError=null}={}){return{ok:true,task:{id,taskListId:'@default',taskListTitle:'내 할 일',title:body.title,notes:body.notes||'',due:body.due||null,status:'needsAction',source:'google-task'},links:linkError?[]:(body.links||[]).map(link=>({...link,status:'confirmed'})),meeting_links:[],...(linkError?{link_error:linkError}:{})}}
// S67-51: 이미 단계를 쓰는 작업공간(예전 기본 11개 모양, 합성 값). 새 기본값은 app DEFAULT_STAGES(업종 없는 5개).
export const defaultStageRows=()=>EXISTING_STAGES.map((row,i)=>({id:'stage-'+(i+1),...row,sort_order:i+1,created_at:'2026-10-01T00:00:00Z'}));
// 폰 화면 준비를 기다린다(옛 이름: 폰 홈 빠른 입력 펼치기 — QUICK-입력정리 2026-11-28로 홈 빠른 입력은 없다). PC에서는 아무것도 안 한다.
// 다시 불러온 뒤(page.reload)나 폭을 폰으로 바꾼 뒤에도 같은 뜻으로 부른다.
export async function openQuickBox(page){
  if((page.viewportSize()?.width||0)>760)return;
  await expect(page.locator("#appView")).toHaveClass(/kptu-ui-ready/,{timeout:20000});
}
// 운영자 계정(사용자)의 메뉴 기능: 통화·텔레그램·파일·아스날·News(MULTI-처음쓰는사람 ④ — 서버 허용 표의 키).
export const OPERATOR_MENU_FEATURES = Object.freeze(['arsenal', 'calls', 'files', 'life', 'outside', 'telegram', 'weekly_report']); // OPS-생활주간운영자만(요청 4882번): 생활·주간 보고도 운영자 키
// LIFE-일기(요청 5219번): [생활]이 없는 작업공간 — 일기·돌아보기가 [일정] 아래에 선다.
export const NO_LIFE_FEATURES = Object.freeze(OPERATOR_MENU_FEATURES.filter(f => f !== 'life'));
export async function openHome(
  page,
  { delay = 0, delays = {}, holds = {}, fail = "", connected = true, calendarWarning = "", query = "", milestones = true, beforeLoad = null, now = "2026-10-06T01:00:00Z", quickRest = false, features = OPERATOR_MENU_FEATURES, menuLayout = OPERATOR_MENU_LAYOUT, weeklyBase = true, repeatLine = false, resurfaceLine = false, gotRecords = false } = {},
) {
  await page.clock.setFixedTime(new Date(now)); // now: HOME-하루채우기 ③처럼 저녁 시각이 필요한 시험만 바꾼다(기본 10:00 KST 그대로)
  // SET-보기선택서버저장: 화면 선택(빠른 입력 모드·메뉴 접기·달력 보기 등)은 서버 프로필에 저장되므로 시험도 흉내 낸 서버를 쓴다(새로고침 뒤에도 이어짐).
  // MULTI ②-3: 담당조직 묶음·순서와 보고 캘린더 이름(view_prefs)은 기본으로 운영자 값을 가진 사람(tests/org-order-fixture.mjs). 시험이 보는 prefs.value에는 섞이지 않는다.
  // MULTI-하단바기본노트: 메뉴 순서도 운영자가 저장해 둔 값(OPERATOR_MENU_LAYOUT). menuLayout: null이면 저장값 없는 새 계정(기본 하단바)이다.
  // 메뉴 순서를 옮기는 시험은 menuLayout: null로 열어 저장·처음대로가 이 기본 칸에 섞이지 않게 한다.
  // HAB-홈(요청 4184): 홈 맨 위 '꾸준히' 줄은 기본으로 끈 계정(view_prefs.home_off ['repeat'])이다 — 홈 배치·사진을 보는 다른 시험은 지금 모양 그대로.
  // 꾸준히 줄을 보는 시험(home-repeat.spec.mjs)만 repeatLine: true로 연다.
  // READ-밑줄다시보기(요청 4214): 홈 맨 아래 '다시 볼 밑줄' 줄도 기본으로 끈 계정(home_off 'resurface') — 그 줄을 보는 시험(home-resurface.spec.mjs)만 resurfaceLine: true.
  // 이슈 5561: gotRecords = 전체 기능이 없는 계정에서 '기록 받기' 안내를 이미 끝낸 사람(안내가 없는 화면 모양을 보는 시험).
  const prefs = await installViewPrefsServer(page, null, { base: { ...(gotRecords ? { record_backup: { auto: false, intro: true, got: '2026-10-01' } } : {}), org_order: OPERATOR_ORG_ORDER, report_calendar: OPERATOR_REPORT_CALENDAR, ...(menuLayout ? { menu_layout: menuLayout } : {}), ...((repeatLine && resurfaceLine) ? {} : { home_off: [...(repeatLine ? [] : ['repeat']), ...(resurfaceLine ? [] : ['resurface'])] }) } });
  const requests = [],
    user = { id: "home-test", email: "home@example.org" },
    tasks = [
      {
        id: "overdue",
        title: "지연 항목",
        due: "2026-10-03",
        status: "needsAction",
        taskListId: "default",
      },
      {
        id: "today",
        title: "오늘 항목",
        due: "2026-10-06",
        status: "needsAction",
        taskListId: "default",
      },
      {
        id: "meeting",
        title: "기한 없는 후속",
        status: "needsAction",
        taskListId: "default",
      },
      {
        id: "completed",
        title: "완료 후속",
        status: "completed",
        taskListId: "default",
      },
      {
        id: "future",
        title: "미래 항목",
        due: "2026-10-10",
        status: "needsAction",
        taskListId: "default",
      },
    ];
  const projects = [
    {
      id: "p",
      name: "테스트 프로젝트",
      owner_id: user.id,
      status: "active",
      metadata: { project_system: "v2" },
    },
    {
      id: "child",
      name: "자식 프로젝트",
      parent_id: "p",
      owner_id: user.id,
      status: "active",
    },
  ];
  const links = [
    { google_task_id: "overdue", project_id: "p", status: "confirmed" },
    {
      google_task_id: "meeting",
      meeting_id: "m",
      status: "confirmed",
      task_completed: true,
    },
    {
      google_task_id: "completed",
      meeting_id: "m",
      status: "confirmed",
      task_completed: false,
    },
  ];
  await page.route(SB + "/**", async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      p = u.pathname,
      a = u.searchParams.get("action");
    requests.push({ path: p, action: a, query: u.search, at: Date.now() });
    const ok = (data) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    if (p === "/auth/v1/token")
      return ok({
        access_token: "home-access",
        refresh_token: "home-refresh",
        expires_at: 4102444800, // 시험이 정한 날짜(now)보다 늘 뒤: 지난 값이면 요청마다 로그인을 새로 받고 화면을 되풀이해 다시 읽는다
        user,
      });
    if (p === "/auth/v1/user") return ok(user);
    // MULTI-처음쓰는사람 ④: 운영자 기능 답(app_my_features). 기본은 운영자 계정의 메뉴 기능(OPERATOR_MENU_FEATURES — 통화·텔레그램·파일·
    // 아스날·News, 메뉴가 지금 그대로). 새 계정은 features: [] 로 연다. null이면 가로채지 않는다(아래 기본 []). 시험이 이 경로를 따로 가로채면 그쪽이 이긴다.
    if (features && p === "/rest/v1/rpc/app_my_features") return ok(features);
    if (p === "/rest/v1/app_workspace_members")
      return ok([
        {
          workspace_id: "w",
          role: "owner",
          workspace: { id: "w", name: "QA", slug: "kptu-work" },
        },
      ]);
    // ORG-쟁의단계: 기본 단계가 이미 채워진 빈 이력(조직 상세 줄이 처음 열 때 쓰기를 하지 않게). 단계 시험은 자기 경로로 다시 가로챈다.
    if (p === "/rest/v1/app_dispute_stages" && req.method() === "GET") return ok(defaultStageRows());
    if (p === "/rest/v1/app_suborganization_dispute_stages" && req.method() === "GET") return ok([]);
    // WEEKLY-내양식자유변형 핫픽스 ①(S62-23): 기본은 운영자처럼 자료실에 주간 보고 바탕(팀 확정본)이 있는 사람 — [주간 보고]가 지금 화면 그대로다.
    // 바탕이 없는 새 계정(백지 + [파일 올리기])은 weeklyBase: false. 바탕 파일을 실제로 여는 시험은 자기 경로로 다시 가로챈다(journal.spec hwpxFixture).
    if (p === "/rest/v1/app_documents" && req.method() === "GET" && /주간보고/.test(decodeURIComponent(u.searchParams.get("category") ?? ""))) {
      const team = /팀 확정본/.test(decodeURIComponent(u.searchParams.get("category") ?? ""));
      return ok(weeklyBase && team ? [{ id: "home-weekly-base", title: "가상 팀 확정본", file_name: "base.hwpx", document_date: "2026-10-05", created_at: "2026-10-05T00:00:00.000Z" }] : []);
    }
    // ⑤-3b: 화면 절 제목은 '내 양식' 제목이다. 바탕이 있는 기본 계정은 저장된 내 양식이 있다. 양식을 따로 다루는 시험은 자기 경로로 다시 가로챈다.
    if (p === "/rest/v1/app_weekly_forms" && req.method() === "GET") return ok(weeklyBase ? [DEFAULT_OWN_FORM_ROW] : []);
    // NOTE-보드폴더: 보드·보드 폴더 표는 기본으로 '표 없음'(DB 적용 전 서버) — 화면은 view_prefs의 옛 보드 목록을 읽기만 한다. 새 표를 쓰는 시험(note-board-fixture.mjs·note-boards.spec.mjs)은 자기 경로로 다시 가로챈다.
    if (p === "/rest/v1/app_note_boards" || p === "/rest/v1/app_note_board_folders")
      return route.fulfill({ status: 404, contentType: "application/json", body: '{"code":"PGRST205","message":"Could not find the table in the schema cache"}' });
    const latency=delays[a] ?? delays[p.split('/').pop()] ?? (p.includes('/functions/')?delay:0);
    const holdKey=p.endsWith('app_record_links')&&u.searchParams.get('note_id')==='not.is.null'?'basket-record-links':p.split('/').pop();
    await (holds[a] ?? holds[holdKey]);
    if (latency) await new Promise((r) => setTimeout(r, latency));
    if (fail && p.endsWith(fail))
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: '{"message":"QA failure"}',
      });
    // JOURNAL-챙길것: by default nothing is found (no candidate; the server already looked today), so the home 챙길 것 card
    // folds away and the other home tests see the home as before. tests/app-e2e/todo-radar.spec.mjs routes these itself.
    // JOURNAL-오늘한일업무개인: 오늘 한 일 업무·개인 가르기(work_scope)는 기본으로 뺄 줄 없음(모두 업무) — [주간 정리]의 '한 줄'이 전과 같다.
    // 개인 줄 빼기는 tests/app-e2e/work-day-done.spec.mjs 가 자기 경로로 다시 가로챈다.
    if (p.endsWith("/functions/v1/ai-assist")) {
      let body = null; try { body = req.postDataJSON(); } catch { body = null; }
      if (body?.kind === "work_scope") return ok({ ok: true, kind: "work_scope", week_start: body.week_start, drop: [], personal: 0, skipped: 0 });
      return ok({ ok: true, kind: "todo_radar", skipped: true, checked_at: null, partial: false });
    }
    // 드라이브 연결 상태: 아직 아무 저장소도 연결하지 않은 계정(서버가 실제로 주는 모양). 빈 답은 '읽을 수 없는 상태'라 실패 줄이 된다.
    if (p.endsWith("/functions/v1/cloud-files") && req.postDataJSON()?.action === "status") return ok({ ok: true, od: { connected: false }, gd: { connected: false } });
    if (p.endsWith("google-tasks")) {
      if(a==='create'){const body=req.postDataJSON(),d=createdTaskReply(body,{id:'home-created-'+tasks.length});tasks.push(d.task);links.push(...d.links.map(link=>({...link,google_task_id:d.task.id})));return ok(d)}
      if(a==='tasks')return ok({tasks:connected?tasks:[],needs_reconnect:!connected,pending_scope:'all'});
      if(a==='links')return ok({links:links.filter(link=>link.google_task_id===u.searchParams.get('task_id')),meeting_links:[]});
      if (a === "toggle") {
        const b = req.postDataJSON(),
          t = tasks.find((t) => t.id === b.task_id);
        t.status = b.completed ? "completed" : "needsAction";
        return ok({ task: t });
      }
      return ok({
        connected,
        authorized: connected,
        pending_scope: "all",
        tasks: connected ? tasks : [],
      });
    }
    if (p.endsWith("google-calendar"))
      return ok(
        a === "events"
          ? {
              warning: calendarWarning,
              events: [
                {
                  id: "multi",
                  title: "여러 날 일정",
                  allDay: true,
                  start: "2026-10-05",
                  end: "2026-10-08",
                  calendarId: "c",
                },
                {
                  id: "event",
                  title: "오전 일정",
                  start: "2026-10-06T10:00:00+09:00",
                  end: "2026-10-06T11:00:00+09:00",
                  calendarId: "c",
                },
              ],
            }
          : {
              connected,
              selected: ["c"],
              calendars: [{ id: "c", backgroundColor: "#336699" }],
              colors: {},
            },
      );
    if (p.endsWith("app_spaces")) return ok(projects);
    if (p.endsWith("app_project_milestones"))
      return ok(milestones ? [
        {
          id: "ms",
          project_id: "child",
          title: "주요 일정",
          start_at: "2026-10-07",
          status: "planned",
        },
      ] : []);
    if (p.endsWith("app_record_links")) return ok(links);
    if (p.endsWith("app_suborganizations"))
      return ok([{ id: "o", name: "테스트 조직", active: true }]);
    if (p.endsWith("app_suborganization_assignees"))
      return ok([{ organization_id: "o", user_id: user.id }]);
    if (p.endsWith("app_suborganization_updates"))
      return ok([
        {
          id: "u",
          organization_id: "o",
          raw_text: "이번 주 테스트 기록",
          occurred_at: "2026-10-05T16:00:00Z",
        },
      ]);
    if (p.endsWith("app_meetings"))
      return ok([{ id: "m", series_name: "테스트 회의", title: "회차" }]);
    return ok(p.startsWith("/rest/") ? [] : {});
  });
  await beforeLoad?.(); // routes added here take priority over the ones above
  await openSignedIn(page, app+query, user.email);
  await expect(page.locator("#appView")).toHaveClass(/kptu-ui-ready/, {
    timeout: 20000,
  });
  // HOME-입력칸두모양: 폰 홈 빠른 입력은 접힘이 없다. quickRest는 옛 시험 호환용 이름만 남는다(뜻 없음).
  if (!quickRest) await openQuickBox(page);
  return {
    prefs,
    requests,
    tasks,
    links,
    setUserId: value => { user.id=value; },
    setConnected: value => { connected=value; },
    setDelay: (key,value) => { delays[key]=value; },
    setFailure: (value) => {
      fail = value;
    },
    setCalendarWarning: (value) => {
      calendarWarning = value;
    },
  };
}
