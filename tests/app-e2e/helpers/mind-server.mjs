// MIND-TAB: 생활 › 휴식 칸 화면 시험의 가짜 서버(표 app_mind_pauses·controls·moods·texts). 가짜 글만.
// 운영과 같은 규칙만 흉내 낸다: 읽기·넣기·고치기(id 또는 날짜로)·지우기는 돌려줌 있는 한 줄, 표가 없으면 404(PGRST205), 허용이 없으면 빈 목록·넣기 거절.
import { openHome, OPERATOR_MENU_FEATURES } from './home-entry.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const FULL = Object.freeze([...OPERATOR_MENU_FEATURES, 'full_app']);
export const WS = '11111111-1111-4111-8111-111111111111';
let n = 0;
export const U = k => `77000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
// 화면 시계(openHome 기본 2026-10-06 10:00 KST)에서 분만큼 떨어진 때.
export const ago = min => new Date(Date.parse('2026-10-06T01:00:00Z') - min * 60000).toISOString();
export const pause = (k, o = {}) => ({ id: U(k), workspace_id: WS, said: `가짜 받은 말 ${k}`, place: 'messenger', first: ['breath'], fact: '', took: '', other: '', unfair: false, reply: `가짜 답 ${k}`, final: '', review_at: ago(-10), outcome: null, helped: [], created_at: ago(5), updated_at: ago(5), ...o });

// 운영 표의 하나뿐인 칸(기본 열쇠·unique index)과 같다: 오늘 마음은 날짜, 나머지는 id, 낱말·예시는 자리, 담은 말은 글감 번호.
const sameKey = (name, a, b) => name === 'prefs' ? false : name === 'moods' ? a.day === b.day : (!!b.id && a.id === b.id)
  || (name === 'texts' && a.kind === b.kind && (b.kind === 'line' ? a.line_id === b.line_id : b.slot != null && a.slot === b.slot && (a.tag || null) === (b.tag || null)));
export function mindServer(page, { pauses = [], controls = [], moods = [], texts = [], prefs = [], noTable = false, denied = false } = {}) {
  const state = { pauses: [...pauses], controls: [...controls], moods: [...moods], texts: [...texts], prefs: [...prefs], calls: [], fail: new Set(), hold: null, late: null, reading: 0 }; // late: 읽기 답을 그때 줄로 만들어 둔 채 늦게 돌려준다(그사이 저장은 답에 없다). reading: 답을 기다리는 읽기 수
  const json = (r, data, status = 200) => r.fulfill({ status, json: data });
  const install = async () => {
    await page.route(u => u.origin === SB && /^\/rest\/v1\/app_mind_(pauses|controls|moods|texts|prefs)$/.test(u.pathname), async r => {
      const req = r.request(), url = new URL(req.url()), name = url.pathname.split('app_mind_')[1], p = url.searchParams, method = req.method();
      state.calls.push({ method, name, query: url.search, body: method === 'GET' || method === 'DELETE' ? null : req.postDataJSON() });
      if (noTable) return json(r, { code: 'PGRST205', message: `Could not find the table 'public.app_mind_${name}'` }, 404);
      if (state.hold) await state.hold;
      if (state.fail.delete(`${method} ${name}`)) return json(r, { message: 'x' }, 500);
      const eq = k => (p.get(k) || '').replace(/^eq\./, ''), rows = state[name];
      // 그날 것만 읽기(일기 '이날 마음'): 날짜·때로 거르고, 고른 칸만 돌려준다 — 화면이 부르지 않은 받은 말·답이 새지 않는지 본다.
      if (method === 'GET' && !denied && (p.has('day') || p.has('created_at'))) {
        const cols = p.get('select').split(','), [from, to] = ['gte.', 'lt.'].map(k => Date.parse((p.getAll('created_at').find(v => v.startsWith(k)) || '').slice(k.length)));
        return json(r, rows.filter(x => (p.has('day') ? x.day === eq('day') : Date.parse(x.created_at) >= from && Date.parse(x.created_at) < to)).map(x => Object.fromEntries(cols.map(c => [c, x[c] ?? null]))));
      }
      if (method === 'GET') {
        const data = structuredClone(denied ? [] : name === 'pauses' && p.get('outcome') === 'is.null' ? rows.filter(x => !x.outcome).map(({ id, review_at }) => ({ id, review_at })) : rows);
        state.reading++;
        try { if (state.late) await state.late; return await json(r, data); } finally { state.reading--; }
      }
      if (denied) return json(r, { code: '42501', message: 'new row violates row-level security policy' }, 403);
      if (method === 'POST') { const body = req.postDataJSON(); if (rows.some(x => sameKey(name, x, body))) return json(r, { code: '23505', message: 'duplicate key value violates unique constraint' }, 409); const row = { id: body.id || U(9000 + ++n), created_at: ago(0), ...body }; state[name] = [row, ...rows]; return json(r, [row], 201); }
      const hit = x => (p.get('body') !== 'is.null' || x.body == null) && (p.has('id') ? x.id === eq('id') : p.has('day') ? x.day === eq('day') : true);
      if (method === 'PATCH') { const i = rows.findIndex(hit); if (i < 0) return json(r, []); rows[i] = { ...rows[i], ...req.postDataJSON() }; return json(r, [rows[i]]); }
      if (method === 'DELETE') { const i = rows.findIndex(hit); if (i < 0) return json(r, []); const [gone] = rows.splice(i, 1); return json(r, [gone]); }
      return json(r, { message: 'x' }, 405);
    });
  };
  return { state, install, writes: () => state.calls.filter(c => c.method !== 'GET') };
}
// 휴식 칸을 연다. features 기본 = 전체 기능 작업공간(생활 + full_app).
export async function openMind(page, { width = 412, height = 860, query = '?view=mind', features = FULL, gotRecords = false, ...data } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  const srv = mindServer(page, data);
  await openHome(page, { menuLayout: null, query, features, gotRecords, beforeLoad: srv.install });
  return { srv, errors };
}
