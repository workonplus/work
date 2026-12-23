// MIND-TAB: 생활 › 마음챙김 칸 화면 시험의 가짜 서버(표 app_mind_pauses·controls·moods·texts와 통째 지우기 함수). 가짜 글만.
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

export function mindServer(page, { pauses = [], controls = [], moods = [], texts = [], prefs = [], noTable = false, denied = false } = {}) {
  const state = { pauses: [...pauses], controls: [...controls], moods: [...moods], texts: [...texts], prefs: [...prefs], calls: [], fail: new Set(), wiped: 0, hold: null };
  const json = (r, data, status = 200) => r.fulfill({ status, json: data });
  const install = async () => {
    await page.route(u => u.origin === SB && /^\/rest\/v1\/app_mind_(pauses|controls|moods|texts|prefs)$/.test(u.pathname), async r => {
      const req = r.request(), url = new URL(req.url()), name = url.pathname.split('app_mind_')[1], p = url.searchParams, method = req.method();
      state.calls.push({ method, name, query: url.search, body: method === 'GET' || method === 'DELETE' ? null : req.postDataJSON() });
      if (noTable) return json(r, { code: 'PGRST205', message: `Could not find the table 'public.app_mind_${name}'` }, 404);
      if (state.hold) await state.hold;
      if (state.fail.delete(`${method} ${name}`)) return json(r, { message: 'x' }, 500);
      const eq = k => (p.get(k) || '').replace(/^eq\./, ''), rows = state[name];
      if (method === 'GET') return json(r, denied ? [] : name === 'pauses' && p.get('outcome') === 'is.null' ? rows.filter(x => !x.outcome).map(({ id, review_at }) => ({ id, review_at })) : rows);
      if (denied) return json(r, { code: '42501', message: 'new row violates row-level security policy' }, 403);
      if (method === 'POST') { const body = req.postDataJSON(), row = { id: body.id || U(9000 + ++n), created_at: ago(0), ...body }; state[name] = [row, ...rows]; return json(r, [row], 201); }
      const hit = x => (p.has('id') ? x.id === eq('id') : p.has('day') ? x.day === eq('day') : true);
      if (method === 'PATCH') { const i = rows.findIndex(hit); if (i < 0) return json(r, []); rows[i] = { ...rows[i], ...req.postDataJSON() }; return json(r, [rows[i]]); }
      if (method === 'DELETE') { const i = rows.findIndex(hit); if (i < 0) return json(r, []); const [gone] = rows.splice(i, 1); return json(r, [gone]); }
      return json(r, { message: 'x' }, 405);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_mind_delete_all', r => {
      state.calls.push({ method: 'RPC', name: 'delete_all' });
      if (noTable) return json(r, { code: 'PGRST202', message: 'Could not find the function' }, 404);
      if (denied) return json(r, { code: '42501', message: 'MIND_REFUSED' }, 403);
      const count = state.pauses.length + state.controls.length + state.moods.length + state.texts.length + state.prefs.length;
      state.pauses = []; state.controls = []; state.moods = []; state.texts = []; state.prefs = []; state.wiped++;
      return json(r, count);
    });
  };
  return { state, install, writes: () => state.calls.filter(c => c.method !== 'GET') };
}
// 마음챙김 칸을 연다. features 기본 = 전체 기능 작업공간(생활 + full_app).
export async function openMind(page, { width = 412, height = 860, query = '?view=mind', features = FULL, ...data } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  const srv = mindServer(page, data);
  await openHome(page, { menuLayout: null, query, features, beforeLoad: srv.install });
  return { srv, errors };
}
