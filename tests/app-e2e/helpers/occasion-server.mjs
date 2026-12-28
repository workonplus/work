// OCCASIONS: 생활 › 경조사 칸 화면 시험의 가짜 서버(표 app_occasion_people·app_occasions·app_occasion_money와 구글 일정 연결). 가짜 이름·가짜 장소만.
// 운영과 같은 규칙만 흉내 낸다: 읽기는 부른 조건대로(휴지통 줄 포함 여부), 휴지통 줄은 꺼내기만·영구 삭제는 휴지통 줄만·이어진 줄이 있는 사람은 못 지움, 고칠 수 없는 칸은 거절, 넣기·고치기·지우기는 돌려줌 있는 한 줄, 고치기는 판 번호(rev)가 맞을 때만(아니면 0줄),
// 글자 칸의 계좌·전화 모양 숫자는 서버가 지움, 표가 없으면 404(PGRST205), 허용이 없으면 빈 목록·넣기 거절.
import { openHome, OPERATOR_MENU_FEATURES } from './home-entry.mjs';
import { cleanField } from '../../../app/occasion-paste.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const FULL = Object.freeze([...OPERATOR_MENU_FEATURES, 'full_app']);
export const WS = '11111111-1111-4111-8111-111111111111';
export const U = k => `78000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
const clean = s => cleanField(s).text; // 서버 함수와 같은 규칙(tests/occasion-clean-cases.json으로 둘을 견준다)
export const man = (k, name, relation = '') => ({ id: U(k), workspace_id: WS, name, relation, rev: 1, deleted_at: null });
export const occ = (k, o = {}) => ({ id: U(k), workspace_id: WS, person_id: null, whose: o.person_id === null ? 'mine' : 'theirs', kind: 'wedding', on_date: null, at_time: null, yearly: false, lunar_month: null, lunar_day: null, place: '', memo: '', alerts: [], cal_id: null, event_id: null, rev: 1, deleted_at: null, ...o });
export const pay = (k, occasion_id, person_id, dir, amount) => ({ id: U(k), workspace_id: WS, occasion_id, person_id, dir, amount, rev: 1 });
// 화면 시계는 2026-10-06(화) 10:00 KST(openHome 기본).
export const SEED = () => {
  const p = [man(1, '한가람', '대학 동기'), man(2, '서다온', '직장'), man(3, '윤새벽', '직장'), man(4, '민들레', '가족'), man(5, '강하늘', '동네')];
  const o = [
    occ(11, { person_id: U(3), kind: 'funeral', on_date: '2026-10-07', at_time: '07:00:00', place: '가상병원 장례식장 3호실', memo: '부친상 · 발인 10/7' }),
    occ(12, { person_id: U(1), kind: 'wedding', on_date: '2026-10-09', at_time: '12:30:00', place: '가상웨딩홀 2층 가람홀', cal_id: 'primary', event_id: 'ev12' }),
    occ(13, { person_id: U(4), kind: 'birthday', yearly: true, lunar_month: 9, lunar_day: 15, memo: '가짜 메모' }),
    occ(14, { person_id: U(5), kind: 'opening', on_date: '2026-11-21', at_time: '11:00:00', place: '가상동 12번길 빵집' }),
    occ(15, { person_id: U(2), kind: 'wedding', on_date: '2026-06-13', at_time: '13:00:00', place: '가상컨벤션' }),
    occ(16, { person_id: null, kind: 'wedding', on_date: '2025-05-24', at_time: '12:00:00', place: '가상웨딩홀', memo: '내 결혼식' }),
    occ(17, { person_id: U(1), kind: 'first_birthday', on_date: '2025-11-08' }),
  ];
  const m = [pay(21, U(15), U(2), 'out', 100000), pay(22, U(16), U(1), 'in', 100000), pay(23, U(16), U(2), 'in', 50000), pay(24, U(17), U(1), 'out', 50000)];
  return { people: p, occasions: o, money: m };
};

// 표 모양(누름 재기 도구 helpers/speed-taps-data.mjs가 쓴다). w = {workspace_id}
export const occasionTables = w => { const s = SEED(), own = list => list.map(x => ({...x, ...w})); return {app_occasion_people: own(s.people), app_occasions: own(s.occasions), app_occasion_money: own(s.money)}; };
export function occasionServer(page, { people = [], occasions = [], money = [], noTable = false, denied = false, calendar = true, events = {} } = {}) {
  const state = { people: [...people], occasions: [...occasions], money: [...money], calls: [], cal: [], events: { ...events }, fail: new Set(), hold: null, n: 0 };
  const json = (r, data, status = 200) => r.fulfill({ status, json: data });
  const TEXT = { people: ['name', 'relation'], occasions: ['place', 'memo'], money: [] };
  const install = async () => {
    await page.route(u => u.origin === SB && /^\/rest\/v1\/app_occasion(s|_people|_money)$/.test(u.pathname), async r => {
      const req = r.request(), url = new URL(req.url()), tail = url.pathname.split('/rest/v1/app_occasion')[1], name = tail === 's' ? 'occasions' : tail.slice(1), p = url.searchParams, method = req.method();
      const body = method === 'GET' || method === 'DELETE' ? null : req.postDataJSON();
      state.calls.push({ method, name, query: url.search, body });
      if (noTable) return json(r, { code: 'PGRST205', message: `Could not find the table 'public.${url.pathname.split('/').pop()}'` }, 404);
      if (state.hold) await state.hold;
      if (state.fail.delete(`${method} ${name}`)) return json(r, { message: 'x' }, 500);
      const eq = k => (p.get(k) || '').replace(/^eq\./, ''), rows = state[name];
      if (method === 'GET') return json(r, denied ? [] : p.get('deleted_at') === 'is.null' ? rows.filter(x => !x.deleted_at) : rows);
      if (denied) return json(r, { code: '42501', message: 'new row violates row-level security policy' }, 403);
      const tidy = row => { for (const k of TEXT[name]) if (k in row) row[k] = clean(row[k]); return row; };
      // 서버 검사(20261226160000 + 20261229100000): 음력은 생일만, 한 번만이면 날짜가 있어야 한다.
      const wrong = row => name === 'occasions' && ((row.whose === 'theirs') !== !!row.person_id || (!row.on_date && !row.lunar_month) || (row.lunar_month && (row.kind !== 'birthday' || !(row.yearly || row.on_date))));
      if (method === 'POST' && wrong(body)) return json(r, { code: '23514', message: 'app_occasions_date_check' }, 400);
      if (method === 'POST' && name === 'money' && rows.some(m => m.occasion_id === body.occasion_id && m.person_id === body.person_id && m.dir === body.dir)) return json(r, { code: '23505', message: 'app_occasion_money_one_key' }, 409);
      if (method === 'POST') { const row = tidy({ ...(name === 'money' ? {} : { deleted_at: null }), ...(name === 'people' ? { relation: '' } : {}), ...body, id: body.id || U(9000 + ++state.n), rev: 1, created_at: '2026-10-06T01:00:00Z' }); state[name] = [...rows, row]; return json(r, [row], 201); }
      const i = rows.findIndex(x => x.id === eq('id') && (!p.has('rev') || String(x.rev) === eq('rev')) && (p.get('deleted_at') !== 'not.is.null' || x.deleted_at));
      if (i < 0) return json(r, []);
      if (method === 'PATCH') {
        if (body.rev !== rows[i].rev + 1) return json(r, { code: '40001', message: 'OCCASION_STALE' }, 409);
        const LOCK = { people: ['id', 'workspace_id'], occasions: ['id', 'workspace_id', 'person_id', 'whose'], money: ['id', 'workspace_id', 'person_id', 'occasion_id', 'dir'] };
        if (LOCK[name].some(k => k in body)) return json(r, { code: '42501', message: 'permission denied' }, 403);
        if (rows[i].deleted_at && body.deleted_at !== null) return json(r, { code: '55000', message: 'OCCASION_IN_TRASH' }, 400);
        if (wrong({ ...rows[i], ...body })) return json(r, { code: '23514', message: 'app_occasions_date_check' }, 400);
        rows[i] = tidy({ ...rows[i], ...body }); return json(r, [rows[i]]);
      }
      if (method === 'DELETE' && name !== 'money' && !rows[i].deleted_at) return json(r, []);
      if (method === 'DELETE' && name === 'people' && [...state.occasions, ...state.money].some(x => x.person_id === rows[i].id)) return json(r, { code: '23503', message: 'app_occasions_person_fkey' }, 409);
      if (method === 'DELETE' && name === 'occasions') state.money = state.money.filter(m => m.occasion_id !== rows[i].id);
      if (method === 'DELETE') { const [gone] = rows.splice(i, 1); return json(r, [gone]); }
      return json(r, { message: 'x' }, 405);
    });
    // 구글 일정(이미 있는 연결): 상태·일정 하나 읽기·만들기·고치기·지우기만 받는다. 그 밖은 기본 가짜 서버로 넘긴다.
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/google-calendar', async r => {
      const req = r.request(), url = new URL(req.url()), a = url.searchParams.get('action');
      if (req.method() === 'GET' && a === 'status') return json(r, { connected: calendar, calendars: calendar ? [{ id: 'primary', summary: '가짜 캘린더', primary: true, accessRole: 'owner' }] : [] });
      if (req.method() === 'GET' && a === 'event') {
        const id = url.searchParams.get('eventId'), ev = state.events[id];
        state.cal.push({ action: 'event', id });
        return ev ? json(r, { event: { id, calendarId: 'primary', htmlLink: `https://calendar.example/${id}`, ...ev } }) : json(r, { error: 'Not Found' }, 404);
      }
      if (req.method() !== 'POST') return r.fallback();
      const body = req.postDataJSON();
      if (!['create-event', 'update-event', 'delete-event'].includes(body?.action)) return r.fallback();
      state.cal.push(body);
      if (state.fail.delete(`CAL ${body.action}`)) return json(r, { error: 'x' }, 500);
      if (body.action === 'create-event') { const id = `made${++state.n}`; state.events[id] = { start: body.all_day ? body.start_date : body.start_iso, allDay: !!body.all_day, location: body.location || '', title: body.title }; return json(r, { ok: true, event: { id, calendarId: 'primary', htmlLink: `https://calendar.example/${id}` } }); }
      if (body.action === 'update-event') { state.events[body.event_id] = { ...(state.events[body.event_id] || {}), start: body.all_day ? body.start_date : body.start_iso, allDay: !!body.all_day, location: body.location || '', title: body.title }; return json(r, { ok: true, event: { id: body.event_id, calendarId: 'primary' } }); }
      delete state.events[body.event_id]; return json(r, { ok: true });
    });
  };
  return { state, install, writes: () => state.calls.filter(c => c.method !== 'GET') };
}
// 경조사 칸을 연다. features 기본 = 전체 기능 작업공간(생활 + full_app).
export async function openOccasions(page, { width = 412, height = 860, query = '?view=occasions', features = FULL, ...data } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  const srv = occasionServer(page, data);
  await openHome(page, { menuLayout: null, query, features, beforeLoad: srv.install });
  return { srv, errors };
}

// 받은 돈·지난 기록 줄: 읽는 글자이고, 금액을 눌러야 그 줄이 칸(이름·금액)이 된다.
const giftLayer = page => page.locator('#occasionLayer');
export const giftNames = page => giftLayer(page).locator('.occ-read-name').allTextContents();
export const giftAmounts = page => giftLayer(page).locator('.occ-read-amt').evaluateAll(els => els.map(e => +e.textContent.replace(/[^\d]/g, '')));
export const readAmount = (page, id) => giftLayer(page).locator(`[data-occ="money-edit"][data-v="${id}"]`);
export async function openMoney(page, id, key = 'amount') {
  await readAmount(page, id).click();
  return giftLayer(page).locator(`[data-occ-edit="${key}"][data-id="${id}"]`);
}
export async function putMoney(page, id, key, value) { const el = await openMoney(page, id, key); await el.fill(value); await el.blur(); }
// 사람 210명(받은 돈 206줄, 돈 없는 사람 4명). 이름에 숫자·영문·괄호를 섞는다.
export const MANY = () => {
  const A = '가나다라마바사아자차카타파하', B = ['람', '온', '새', '별', '솔'], C = ['', '빛', '이(모임)'], names = [];
  for (const c of C) for (const b of B) for (const a of A) names.push(`${a}${b}${c}`);
  const list = ['Alpha', '2조 가짜', '10조 가짜', ...names].slice(0, 210).map((n, i) => man(1000 + (i * 97) % 210, n));
  const mine = occ(16, { person_id: null, whose: 'mine', on_date: '2025-05-17', memo: '내 결혼식' });
  return { people: list, occasions: [mine], money: list.slice(0, 206).map((p, i) => pay(3000 + i, U(16), p.id, 'in', [50000, 100000, 30000, 200000, 70000][(i * 7) % 5])) };
};
