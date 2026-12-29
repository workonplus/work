// SPEED117(요청 #4488): 속도 재기용 가짜 서버. Supabase 주소로 가는 요청을 시험 안에서 받아, 실제와 비슷한 지연 뒤 답한다.
// 운영 서버에 가지 않는다. 자료는 모두 가짜(오늘 일정 3개·오늘 할 일 4개, 나머지 목록은 비어 있음).
// 지연(ms): 구글 일정 읽기 1200·일정 상태 800·구글 할 일 1000(구글 600~1500 구간), 다른 서버 함수 300, REST·RPC 250, 로그인 100.
export const SPEED_SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const SPEED_USER = {id: 'speed-user', email: 'qa@example.org', user_metadata: {display_name: '속도'}};
export const SPEED_WS = {id: 'speed-ws', slug: 'speed', name: '웹2'};
export const SPEED_DELAYS = {calendarEvents: 1200, calendarStatus: 800, tasks: 1000, edge: 300, rest: 250, auth: 100};
import { fakePage } from './cloud-page-fake.mjs';
import { realTables, selectRows, stampLists, photoAnswer, cloudAnswer, cloudRows } from './speed-real-data.mjs';
const EVENTS = [['e1', '아침 회의', 9], ['e2', '점심 약속', 12], ['e3', '오후 협의', 15]];
const TASKS = [['t1', '자료 보내기'], ['t2', '전화 돌리기'], ['t3', '보고서 고치기'], ['t4', '사진 정리']];
export const SPEED_EVENT_COUNT = EVENTS.length, SPEED_TASK_COUNT = TASKS.length;
// 시험 하나의 '오늘'(한국 날짜)과 그날 자료를 정한다. 모듈을 읽을 때 정하면 실행이 자정을 넘은 뒤의 시험이 모두 '오늘 일정 0개'가 된다 — 시험마다 부른다.
// 시험 도중에 자정을 넘지 않게, 자정까지 30분이 안 남았으면 그 화면의 시계(Date)만 한 시간 이르게 둔다(날짜는 그대로, 흐르는 빠르기·performance.now는 그대로).
// 앱을 열기 전에 부른다. installSpeedServer는 스스로 부른다.
const HOUR = 3600000, DAY = 24 * HOUR, EDGE = HOUR / 2;
export async function holdSpeedDay(page) {
  const kst = Date.now() + 9 * HOUR, day = new Date(kst).toISOString().slice(0, 10);
  if (DAY - kst % DAY <= EDGE) await page.addInitScript(back => {
    const Real = Date;
    window.Date = class extends Real {
      constructor(...args) { if (args.length) super(...args); else super(Real.now() - back); }
      static now() { return Real.now() - back; }
    };
  }, HOUR);
  const at = hour => new Date(Date.parse(day + 'T00:00:00+09:00') + hour * HOUR).toISOString();
  return {day,
    events: EVENTS.map(([id, title, hour]) => ({id, title, start: at(hour), end: at(hour + 1), allDay: false, calendarId: 'primary', source: 'google', location: '', recurring: false, organizationIds: []})),
    tasks: TASKS.map(([id, title]) => ({id, title, taskListId: 'l1', taskListTitle: '업무', due: day + 'T00:00:00.000Z', notes: '', status: 'needsAction', source: 'google-task'}))};
}
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// 가로채기는 Playwright page.route가 아니라 CDP Fetch로 한다: page.route를 하나라도 걸면 Playwright가 브라우저 파일 캐시를 끈다.
// 그러면 '평소 다시 켜기'(앱 파일이 캐시에 있음)를 잴 수 없다. Fetch는 Supabase 주소만 잡고 앱 파일 캐시는 그대로 둔다.
// 나가는 데이터 재기(요청 #4954, docs/design/egress-budget.md): 답 본문 바이트를 묶음별로 더한다.
// 묶음 = 표 이름·함수 이름(rpc/…, functions/…). 노트 표는 종류별로 나눈다(app_notes:note·app_notes:basket, 종류 없이 id로 읽으면 app_notes:id).
export function egressGroup(address) {
  const url = new URL(address), path = url.pathname.replace(/^\/(rest|auth)\/v1\//, (_, kind) => kind === 'auth' ? 'auth/' : '').replace(/^\/functions\/v1\//, 'functions/');
  if (path === 'app_meetings') return /^id,workspace_id,/.test(url.searchParams.get('select') || '') ? 'app_meetings:list' : path;
  if (path !== 'app_notes') return path;
  const kind = /^eq\.(\w+)$/.exec(url.searchParams.get('kind') || '')?.[1];
  return 'app_notes:' + (kind || 'id');
}
// marks: 목록 판(app_list_stamp·<표>_mark)을 아는 서버로 답한다(끄면 그 전 서버).
// realFor: 자료를 바꿔 끼울 때 (작업공간 id, 사람 id) → 표들(기본 realTables, 바이트 예산은 budgetTables).
// crowd: 표 읽기·RPC(같은 DB 줄)를 한꺼번에 slots개까지만 처리하고 하나에 ms[0]~ms[1]이 걸리는 서버를 흉내 낸다(요청 속도 재기 12/28 — 실제 서버는
//   한 요청은 가볍지만 한꺼번에 많이 오면 줄이 밀려 끝이 몇 초씩 늦는다). net은 오가는 시간(줄과 상관없음). 주면 delays.rest 대신 쓴다. 걸린 시간은 요청 차례로 정해져 실행마다 같다.
// answers: {'/rest/v1/rpc/이름': 답} — 그 주소만 이 답으로 바꾼다(예: 잠금 설정 app_lock_read).
//   state.crowd = {waiting, peak(줄에 가장 많이 섰던 수), slow(받아서 답하기까지 가장 오래 걸린 ms)}.
export function crowdLine({slots = 6, ms = [60, 120], net = 40} = {}) {
  const line = {waiting: 0, peak: 0, slow: 0, busy: 0, seq: 0, queue: []};
  const next = () => { while (line.busy < slots && line.queue.length) { line.busy++; line.waiting--; line.queue.shift()(); } };
  line.serve = async () => {
    const came = Date.now(), cost = ms[0] + (line.seq++ * 37) % (ms[1] - ms[0] + 1);
    await wait(net / 2);
    line.waiting++; line.peak = Math.max(line.peak, line.waiting);
    await new Promise(go => { line.queue.push(go); next(); });
    await wait(cost);
    line.busy--; next();
    await wait(net / 2);
    line.slow = Math.max(line.slow, Date.now() - came);
  };
  return line;
}
export async function installSpeedServer(page, {delays = SPEED_DELAYS, features = ['outside'], real = false, realFor = realTables, marks = false, crowd = null, answers = null, answer = null} = {}) {
  // real: '운영과 비슷한' 자료 양과 사진·드라이브 연결까지(speed-real-data.mjs). 끄면 예전처럼 거의 빈 계정이다.
  // counts: 주소별 요청 수(처음부터 끝까지). take(): 지난번 뒤로 나간 묶음별 {counts, bytes}와 하나하나의 [주소, 바이트, 답한 시각](asks)를 돌려주고 비운다. pending: 답을 기다리는 요청 수. last: 마지막 답 시각.
  const today = await holdSpeedDay(page);
  let span = {counts: {}, bytes: {}, asks: []};
  const state = {counts: {}, pending: 0, last: Date.now(), take() { const got = span; span = {counts: {}, bytes: {}, asks: []}; return got; }};
  const line = state.crowd = crowd ? crowdLine(crowd) : null, dbWait = ms => line ? line.serve() : wait(ms);
  // tables: 다른 기기에서 바뀐 것을 흉내 낼 때 시험이 직접 고친다. gate(요청 주소, 몸): 답하기 직전에 기다리게 하거나(약속) 'cut'을 주면 망이 끊긴 것처럼 끝낸다.
  const tables = state.tables = real ? realFor(SPEED_WS.id, SPEED_USER.id) : null;
  const bodyOf = request => { try { return JSON.parse(request.postData || 'null'); } catch { return null; } };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Fetch.enable', {patterns: [{urlPattern: `${SPEED_SB}/*`, requestStage: 'Request'}, ...(real ? [{urlPattern: 'https://od-thumb.example.test/*', requestStage: 'Request'}] : [])]});
  const CORS = [{name: 'access-control-allow-origin', value: '*'}, {name: 'access-control-allow-headers', value: '*'}, {name: 'access-control-allow-methods', value: 'GET,POST,PATCH,DELETE,OPTIONS'}];
  const reply = (requestId, address, data, status = 200) => {
    const body = Buffer.from(JSON.stringify(data ?? null)), group = egressGroup(address);
    span.counts[group] = (span.counts[group] || 0) + 1; span.bytes[group] = (span.bytes[group] || 0) + body.byteLength; span.asks.push([address, body.byteLength, state.last = Date.now()]);
    state.pending--; state.last = Date.now();
    return cdp.send('Fetch.fulfillRequest', {requestId, responseCode: status, responseHeaders: [{name: 'content-type', value: 'application/json'}, ...CORS], body: body.toString('base64')}).catch(() => {});
  };
  cdp.on('Fetch.requestPaused', async ({requestId, request}) => {
    // 작은 그림 자리(원드라이브가 주는 주소 흉내): 1×1 그림.
    if (request.url.startsWith('https://od-thumb.example.test/')) return cdp.send('Fetch.fulfillRequest', {requestId, responseCode: 200, responseHeaders: [{name: 'content-type', value: 'image/png'}, ...CORS], body: PIXEL}).catch(() => {});
    const url = new URL(request.url), path = url.pathname, method = request.method;
    const action = url.searchParams.get('action') || '';
    if (method === 'OPTIONS') return cdp.send('Fetch.fulfillRequest', {requestId, responseCode: 204, responseHeaders: CORS}).catch(() => {});
    const ok = data => reply(requestId, request.url, data);
    state.pending++;
    state.counts[path] = (state.counts[path] || 0) + 1;
    if (state.gate && await state.gate(url, bodyOf(request)) === 'cut') { state.pending--; return cdp.send('Fetch.failRequest', {requestId, errorReason: 'InternetDisconnected'}).catch(() => {}); }
    if (path.startsWith('/auth/v1/')) {
      await wait(delays.auth);
      if (path === '/auth/v1/token') return ok({access_token: 'speed-access', refresh_token: 'speed-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: SPEED_USER});
      if (path === '/auth/v1/user') return ok(SPEED_USER);
      return ok({});
    }
    // answer(주소, 몸, 방법): 재는 도구가 자기 자료로 답할 때(늦게 답하려면 약속을 준다). undefined면 아래 기본 답.
    if (answer) { const got = await answer(url, bodyOf(request), method, tables); if (got !== undefined) return ok(got); }
    if (path === '/functions/v1/google-calendar') {
      if (action === 'events') {
        await wait(delays.calendarEvents);
        const min = Date.parse(url.searchParams.get('timeMin')), max = Date.parse(url.searchParams.get('timeMax'));
        return ok({connected: true, events: today.events.filter(e => Date.parse(e.start) < max && Date.parse(e.end) > min), eventColors: {}});
      }
      await wait(delays.calendarStatus);
      return ok({connected: true, enabled: true, selected: ['primary'], colors: {}, eventColors: {}, calendars: [{id: 'primary', summary: '내 캘린더', primary: true, backgroundColor: '#4285f4', accessRole: 'owner'}]});
    }
    if (path === '/functions/v1/google-tasks') {
      await wait(delays.tasks);
      if (action === 'links') return ok({links: [], meeting_links: []});
      return ok({connected: true, authorized: true, needs_reconnect: false, pending_scope: 'all', completed_days: 8, tasks: today.tasks, lists: [{id: 'l1', title: '업무'}]});
    }
    if (real && (path === '/functions/v1/onedrive-photos' || path === '/functions/v1/cloud-files')) {
      const got = (path.endsWith('cloud-files') ? cloudAnswer : photoAnswer)(bodyOf(request), delays);
      if (got) { await wait(got[0]); return ok(got[1]); }
    }
    if (path.startsWith('/functions/v1/')) { await wait(delays.edge); return ok({}); }
    if (real && path === '/rest/v1/rpc/app_cloud_list') { await wait(line ? 0 : delays.cloudList); if (line) await line.serve(); return ok(cloudRows(bodyOf(request))); }
    if (real && path === '/rest/v1/rpc/app_cloud_list_page') { await wait(line ? 0 : delays.cloudList); if (line) await line.serve(); return ok(fakePage(cloudRows(bodyOf(request)), bodyOf(request))); }
    await dbWait(delays.rest);
    if (answers && Object.hasOwn(answers, path)) return ok(answers[path]);
    if (path === '/rest/v1/app_workspace_members') return ok([{workspace_id: SPEED_WS.id, user_id: SPEED_USER.id, role: 'owner', workspace: SPEED_WS}]);
    if (path === '/rest/v1/app_workspaces') return ok([SPEED_WS]);
    // 실제 서버처럼 고른 칸을 준다(시작 때 custom_words·view_prefs를 함께 읽는 한 번 읽기를 잴 수 있게). 고른 칸이 없으면 예전 줄 그대로.
    if (path === '/rest/v1/app_profiles') { const cols = (url.searchParams.get('select') || '').split(',').filter(c => /^(custom_words|view_prefs)$/.test(c)); return ok([cols.length ? Object.fromEntries(cols.map(c => [c, null])) : {user_id: SPEED_USER.id, display_name: '속도'}]); }
    if (path === '/rest/v1/rpc/app_my_features') return ok(features);
    if (real && marks && path === '/rest/v1/rpc/app_list_stamp') return ok(stampLists(tables, bodyOf(request)?.p_lists));
    if (path.startsWith('/rest/v1/rpc/')) return ok(null);
    if (real && path.startsWith('/rest/v1/') && method === 'GET') { const rows = selectRows(tables, path.slice(9), url.searchParams, {marks}); if (rows) return ok(rows); }
    if (path.startsWith('/rest/v1/')) return ok([]);
    return ok({});
  });
  return state;
}
