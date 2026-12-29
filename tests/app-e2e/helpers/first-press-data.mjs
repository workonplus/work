// CC151-I('1초 안'): 조직·사진·업무 자료·사업을 '내용이 있는 계정'으로 여는 가짜 자료와 서버. 모두 지어낸 값이다.
import { installSpeedServer, SPEED_WS, SPEED_USER } from './speed-server.mjs';
import { REAL_DELAYS, realTables } from './speed-real-data.mjs';
import { orgReadTables } from './org-reads-data.mjs';
import { restRows } from './rest-table.mjs';
export const FEATURES = ['outside', 'files', 'life', 'calls', 'telegram', 'full_app', 'weekly_report'];
// 읽기 0.3초 · 원드라이브 0.6초(지시서). 준비(앱 켜기·미리 열기)는 짧게 하고 누르기 직전에 이 값으로 늦춘다.
export const SLOW = {rest: 300, edge: 300, drive: 600}, QUICK = {rest: 20, edge: 20, drive: 30};
const setDelays = (d, {rest, edge, drive}) => Object.assign(d, {rest, edge, tasks: edge, calendarEvents: edge, calendarStatus: edge, cloudList: rest, photoLibrary: drive, photoMonths: drive, photoSync: drive, photoUrls: drive});
// 목록 판(지문)을 아는 표는 speed-server가 답한다. 그 밖과 묶어 읽기는 rest-table이 주소 조건을 그대로 지켜 답한다.
const STAMPED = new Set(['app_note_folders', 'app_library_folders', 'app_library_folder_items', 'app_documents', 'app_meetings', 'app_notes', 'app_spaces', 'app_record_links', 'app_suborganizations']);
export const GROUP = '가상 묶음';
export function pressTables(ws = SPEED_WS.id, user = SPEED_USER.id) {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), now = new Date().toISOString();
  const real = realTables(ws, user), org = orgReadTables({ws, user, today}), w = {workspace_id: ws};
  const monday = new Date(today + 'T00:00:00Z'); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const week = monday.toISOString().slice(0, 10);
  const spaces = real.app_spaces.slice(0, 6).map(s => ({...s, metadata: {project_system: 'v2', management_version: 2}}));
  const meetings = org.app_meetings.slice(0, 40).map((m, i) => ({...m, meeting_at: new Date(Date.now() - i * 6 * 3600000).toISOString(), business_area_id: spaces[i % 6].id, business_area_none: false, project_id: null}));
  const base = {...real.app_documents[0], id: 'd9000000-0000-4000-8000-000000000001', title: '가상 주간보고', file_name: '가상 주간보고.hwpx', category: '주간보고›팀 확정본', document_date: '2026-01-05', created_at: new Date(Date.now() - 9 * 86400000).toISOString()};
  return {...real, ...org, app_notes: real.app_notes, app_spaces: spaces, app_meetings: meetings, app_documents: [base, ...real.app_documents],
    // 그 주 첫 초안 칸이 지금 바탕에서 만든 것 — 바탕 파일을 열지 않고 양식 자리(첫 칸)를 안다.
    app_weekly_exec_requests: [{...w, id: 'w1', week_start: week, items: [], draft_saved_at: now, draft: {v: 1, rows: [], titles: [], proposed: {at: now, base: {from: 'confirmed', document_id: base.id}, cells: spaces.map(s => ({section: 'summary', key: `${GROUP}›${s.name}`, n: 0, lines: ['가']}))}}}],
    app_weekly_forms: [], app_business_records: [], app_report_line_marks: [], app_diary_stars: [],
    app_business_now: spaces.map((s, i) => ({...w, id: `bn${i}`, space_id: s.id, week_start: week, body: `지금 글 ${i}`, owner_text: '', updated_at: now, auto_lines: meetings.map(m => ({k: 'm:' + m.id, t: ''}))})),
  };
}
// server.slow(): 지금부터 지시서의 늦은 답. reply(주소, 몸, 방법): 시험이 먼저 답할 때(undefined면 기본 답).
export async function installPressServer(page, {reply = null} = {}) {
  const delays = setDelays({...REAL_DELAYS}, QUICK), tables = pressTables();
  const server = await installSpeedServer(page, {real: true, marks: true, realFor: () => tables, features: FEATURES, delays,
    answer: async (url, body, method) => {
      const own = await reply?.(url, body, method, delays); if (own !== undefined) return own;
      // 뒤에서 도는 달별 사진 미리 받기(od-warm.js)는 끈다: 끝없이 이어져 조용해지지 않고, 사진 화면이 스스로 미리 묻는 것과 섞인다.
      if (body?.action === 'photo-months') return {months: {}};
      if (body?.action === 'photos') return {month: body.month, days: {}, indexing: false};
      if (method !== 'GET' || STAMPED.has(url.pathname.slice(9)) && !/\(/.test(url.searchParams.get('select') || '')) return undefined;
      const rows = restRows(tables, url.href); if (rows === undefined) return undefined;
      await new Promise(done => setTimeout(done, delays.rest));
      return rows;
    }});
  return Object.assign(server, {tables, slow: () => setDelays(delays, SLOW)});
}
