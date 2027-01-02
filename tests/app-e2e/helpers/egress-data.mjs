// 나가는 데이터 재기용 '운영만큼 무거운' 자료(요청 #4954, docs/design/egress-budget.md 4절). 모두 지어낸 글이다.
// 줄 수는 2026-12-29 운영에서 개수만 잰 값(자료 약 4,800 · 통화·텔레그램 소식 약 9,000 가운데 최근 120일)에 맞추고, 글 길이는 어림이다. 재지 못한 표는 budgetTables의 어림 그대로다.
import {budgetTables} from './speed-real-data.mjs';
import {orgReadTables} from './org-reads-data.mjs';
import {restRows} from './rest-table.mjs';
export const HEAVY = {documents: 4760};
const LOCK = {has_pin: false, features: [], relock: '5m', left: 5, blocked_until: null};
export const HEAVY_FEATURES = ['full_app', 'calls', 'telegram', 'ai_no_cap', 'ai_on', 'outside', 'files', 'life', 'weekly_report', 'photo_people'];
const say = (n, seed) => { const w = ['가상', '묶음', '시험', '자료', '정리', '확인', '모음', '예시']; let out = ''; for (let i = 0; out.length < n; i++) out += w[(seed * 7 + i * 3 + (i >> 2)) % w.length] + ' '; return out.slice(0, n); };
const uid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// 자료를 만든 날의 기준: 오늘이 아니라 '이번 주 화요일'(한국 날짜, 월요일 시작). 주간 업무 화면이 이번 주 자료를 모두 받아, 오늘을 기준으로 두면 같은 코드도 요일이 하루 지날 때마다 약 20KB씩 늘어
// 수요일부터 상한을 넘겼다(2026-12-31). 상한을 잰 날(12/29 화요일)과 같은 분량이 어느 요일에나 나오게 한다.
const DAY = 86400000;
// 시각도 화요일 낮 12시로 고정한다(2027-01-02): 가짜 자료는 한 시간에 하나씩 뒤로 가므로, 요일만 맞추면 저녁일수록 '이번 주 자료'가 늘어 19시쯤부터 상한을 넘겼다.
export const sinceTuesday = (now = Date.now()) => { const kst = now + 9 * 3600000; return ((new Date(kst).getUTCDay() + 6) % 7 - 1) * DAY + kst % DAY - DAY / 2; };
export function heavyTables(ws, user) {
  const back = sinceTuesday();
  const base = budgetTables(ws, user), today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), org = orgReadTables({ws, user, today});
  const {app_documents: _d, app_record_links: _r, app_meetings: _m, ...people} = org;
  const doc = i => ({...base.app_documents[i % base.app_documents.length], id: uid('d', i), title: `가상 자료 ${i + 1}`, file_name: `가상 자료 ${i + 1}.pdf`, file_id: `fake${i}`, category: i % 7 === 5 ? '회의자료' : '정책자료', created_at: new Date(Date.parse(base.app_documents[i % base.app_documents.length].created_at) - back).toISOString(), project_id: i % 5 ? null : uid('8', i % 14), meeting_id: i % 9 ? null : uid('7', i % 300)});
  return {...base, ...people,
    app_documents: Array.from({length: HEAVY.documents}, (_, i) => doc(i)),
    app_library_folder_items: Array.from({length: HEAVY.documents}, (_, i) => ({...base.app_library_folder_items[0], document_id: uid('d', i), folder_id: uid('e', i % 40)})),
    app_feed_items: org.app_feed_items.map((r, i) => ({...r, summary: say(160, i), points: r.source === 'call' ? [say(50, i), say(50, i + 1), say(50, i + 2)] : r.points})),
    app_call_personal: org.app_call_personal.map((r, i) => ({...r, summary: say(160, i), points: [say(50, i)]})),
  };
}
// 업무 자료 첫 몫(app/library-first.mjs firstPath)의 답: 자료마다 폴더 연결을 함께 준다. PostgREST처럼 묶어 읽은 표의 is.null은 '연결이 없는 줄만'이다. 그 물음이 아니면 undefined.
export const isFirst = url => url.pathname === '/rest/v1/app_documents' && /app_library_folder_items\(/.test(decodeURIComponent(url.search));
export function firstRows(url, tables) {
  if (!isFirst(url)) return undefined;
  const map = tables.linked ||= new Map(tables.app_library_folder_items.map(x => [x.document_id, x])), q = new URL(url.href), none = q.searchParams.get('app_library_folder_items') === 'is.null';
  q.searchParams.delete('app_library_folder_items');
  const cols = q.searchParams.get('select').split(',').filter(c => !c.includes('(')); q.searchParams.set('select', '*');
  return restRows({app_documents: none ? tables.app_documents.filter(d => !map.has(d.id)) : tables.app_documents}, q.href)
    .map(d => ({...Object.fromEntries(cols.map(c => [c, d[c] ?? null])), app_library_folder_items: map.has(d.id) ? {folder_id: map.get(d.id).folder_id} : null}));
}
// 업무 자료를 폴더로 묶어 보는 사람(나머지는 처음 값).
const PROFILE = {custom_words: null, view_prefs: null, library_view: {group_by: 'folder'}, document_categories: null, library_receive_folder: null, weekly_folder: null, weekly_team_folder: null};
// installSpeedServer에 넘길 것. 목록 판(…_mark)이 든 읽기와 여기 없는 표는 그 서버의 답을 쓰고, 나머지 표 읽기는 주소의 조건을 그대로 지켜 답한다.
export const heavyServer = {real: true, marks: true, realFor: heavyTables, features: HEAVY_FEATURES, answers: {'/rest/v1/rpc/app_lock_read': LOCK},
  answer: (url, body, method, tables) => {
    if (method === 'GET' && url.pathname === '/rest/v1/app_profiles') { const cols = (url.searchParams.get('select') || '').split(','); if (cols.every(c => c in PROFILE)) return [Object.fromEntries(cols.map(c => [c, PROFILE[c]]))]; }
    const first = method === 'GET' ? firstRows(url, tables) : undefined; if (first) return first;
    if (method !== 'GET' || !url.pathname.startsWith('/rest/v1/app_') || /_mark\b/.test(url.search) || /^\/rest\/v1\/app_(profiles|workspaces|workspace_members)$/.test(url.pathname)) return undefined;
    return restRows(tables, url.href);
  }};

// ── 앱 한 번 켜고 메뉴를 도는 재기(egress-bench.mjs 도구와 egress-budget.spec.mjs 시험이 같이 쓴다) ──
export const MENUS = ['note', 'basket', 'calendar', 'tasks', 'diary', 'habits', 'wardrobe', 'plants', 'library', 'files', 'photos', 'team', 'meetings', 'weekly', 'outside', 'reading', 'telegram', 'calls', 'recs', 'home'];
export const QUICK = {calendarEvents: 40, calendarStatus: 40, tasks: 40, edge: 30, rest: 30, auth: 20, photoUrls: 40, photoSync: 40, photoLibrary: 40, photoMonths: 40, cloudList: 40};
export const sum = map => Object.values(map).reduce((a, b) => a + b, 0);
/** 묶음별 {번호: [요청, 바이트]}로 모은다(큰 것부터). */
export function groupsOf(...spans) {
  const out = {};
  for (const got of spans) for (const g of Object.keys(got.bytes)) { const c = out[g] ||= [0, 0]; c[0] += got.counts[g]; c[1] += got.bytes[g]; }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1][1] - a[1][1]));
}

// ── 앱을 떠났다가 다시 돌아오기(이슈 #5560) ──
/** 앱을 열기 전에 부른다: 떠나 있던 시간을 기다리지 않고 화면의 날짜 시계만 앞으로 옮길 자리(잠든 폰이 깨어난 것과 같다 — 타이머·performance.now는 그대로). */
export const prepareAway = page => page.addInitScript(() => {
  const Real = Date; let ahead = 0;
  window.Date = class extends Real {
    constructor(...args) { if (args.length) super(...args); else super(Real.now() + ahead); }
    static now() { return Real.now() + ahead; }
  };
  const show = state => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => state}); Object.defineProperty(document, 'hidden', {configurable: true, get: () => state === 'hidden'}); document.dispatchEvent(new Event('visibilitychange')); };
  window.__egressAway = {leave() { show('hidden'); window.dispatchEvent(new Event('blur')); }, back(ms) { ahead += ms; show('visible'); window.dispatchEvent(new Event('focus')); }};
});
/** 다른 앱으로 갔다가 minutes분 뒤 돌아온다. */
export async function awayAndBack(page, minutes) {
  await page.evaluate(() => window.__egressAway.leave());
  await page.evaluate(ms => window.__egressAway.back(ms), minutes * 60000);
}
