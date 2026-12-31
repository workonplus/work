// STUDY-TAB: 생활 › 공부가 쓰는 서버 길(표 app_study, ai-assist study_*)을 흉내 내는 가짜 서버와 가짜 마이크. 지어낸 값만.
// 서버 규칙(migration 20270131000000)과 같게: 판(rev)이 같을 때만 고치고 하나씩만 오른다, 지우기는 없다, 전체 기능 허용이 없으면 빈 목록·거절.
import { OPERATOR_MENU_FEATURES } from './home-entry.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const STUDY_NOW = '2027-01-04T01:00:00Z'; // 10:00 KST
export const STUDY_FEATURES = Object.freeze([...OPERATOR_MENU_FEATURES, 'full_app']);
export function studyServer(page, { rows = [], full = true, ai = {} } = {}) {
  const s = { rows: rows.map(r => ({ rev: 1, created_at: '2027-01-01T00:00:00Z', ...r })), writes: [], asks: [], fail: false };
  const json = (route, data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const answers = {
    study_hear: b => ({ texts: b.clips.map((_, i) => `This is my sample answer number ${i + 1}.`) }),
    study_grade: b => ({ items: b.items.map(i => ({ score: 2, max: i.type === 'op' ? 5 : 3, good: '구조가 또렷해요.', cut: ['끝맺는 문장이 없어요.'], fix: [['is my', 'was my']], better: 'This was my sample answer.' })), level: 'IM2', why: '시간 안에 끝냈어요.', next: '이유를 하나 더 붙이세요.' }),
    study_ask: () => ({ answer: '쉽게 말하면 이런 뜻이에요.' }),
    study_new: () => ({ made: { text: 'Do you prefer studying alone or with others?' } }), ...ai,
  };
  const install = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_study', async route => {
      const req = route.request(), u = new URL(req.url()), m = req.method(), q = k => (u.searchParams.get(k) || '').replace(/^eq\./, '');
      if (m === 'GET') {
        const item = u.searchParams.get('item') || '';
        return json(route, !full ? [] : s.rows.filter(r => r.topic === q('topic') && (item.startsWith('neq.') ? r.item !== item.slice(4) : r.item === q('item'))).reverse());
      }
      const body = req.postDataJSON(); s.writes.push({ method: m, topic: body.topic || q('topic'), item: body.item || q('item'), body });
      if (s.fail) return json(route, { message: 'fake failure' }, 500);
      if (!full) return json(route, { code: '42501', message: 'denied' }, 403);
      if (m === 'POST') {
        if (s.rows.some(r => r.topic === body.topic && r.item === body.item)) return json(route, { code: '23505', message: 'duplicate' }, 409);
        const row = { topic: body.topic, item: body.item, body: body.body, rev: 1, created_at: STUDY_NOW }; s.rows.push(row); return json(route, [row], 201);
      }
      const row = s.rows.find(r => r.topic === q('topic') && r.item === q('item'));
      if (!row || row.rev !== Number(q('rev'))) return json(route, []);
      row.body = body.body; row.rev = body.rev; return json(route, [row]);
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async route => {
      const b = route.request().postDataJSON(); if (!/^study_/.test(b?.kind || '')) return route.fallback();
      s.asks.push(b); const data = await answers[b.kind](b); return data?.code ? json(route, { error: data.code }, 503) : json(route, { ok: true, kind: b.kind, ...data });
    });
  };
  return { s, install, row: (topic, item) => s.rows.find(r => r.topic === topic && r.item === item) };
}
/** 가짜 마이크: 440Hz 소리를 내는 흐름. 놓은 횟수는 window.__micStops. on=false면 거절. 말소리(speechSynthesis)는 바로 끝난다. */
// 폰 앱 다리 흉내: 받은 'mic:' 글을 모으고, 'mic:state'에는 정한 답을 준다. 앱이 보내는 글은 window.__app(글).
export const fakeShell = (page, state = 'ask') => page.addInitScript(state => {
  const subs = new Set(); window.__toApp = []; window.__app = data => { for (const fn of [...subs]) fn({ data }); };
  window.KPTUAppShell = { postMessage(t) { if (!String(t).startsWith('mic:')) return; window.__toApp.push(t); if (t === 'mic:state') queueMicrotask(() => window.__app(`mic:state:${state}`)); },
    addEventListener: (_, fn) => subs.add(fn), removeEventListener: (_, fn) => subs.delete(fn) };
}, state);
export const fakeMic = (page, { on = true, fast = 1 } = {}) => page.addInitScript(({ on, fast }) => {
  if (fast > 1) { const now = performance.now.bind(performance); performance.now = () => now() * fast; } // 준비·답변 시계만 빨리
  window.__micStops = 0; window.__micOpens = 0;
  const media = { getUserMedia: async () => {
    if (!on) throw new DOMException('denied', 'NotAllowedError');
    window.__micOpens++; const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination(); g.gain.value = .4; o.connect(g).connect(d); o.start();
    for (const t of d.stream.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { window.__micStops++; stop(); }; }
    return d.stream;
  } };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(u) { setTimeout(() => { u.onstart?.(); u.onend?.(); }, 30); } } });
}, { on, fast });
