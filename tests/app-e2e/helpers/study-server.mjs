// STUDY-TAB: 생활 › 공부가 쓰는 서버 길(표 app_study, ai-assist study_*)을 흉내 내는 가짜 서버와 가짜 마이크. 지어낸 값만.
// 서버 규칙(migration 20270131000000)과 같게: 판(rev)이 같을 때만 고치고 하나씩만 오른다, 지우기는 없다, 전체 기능 허용이 없으면 빈 목록·거절.
import { OPERATOR_MENU_FEATURES } from './home-entry.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const STUDY_NOW = '2027-01-04T01:00:00Z'; // 10:00 KST
export const STUDY_FEATURES = Object.freeze([...OPERATOR_MENU_FEATURES, 'full_app']);
export function studyServer(page, { rows = [], full = true, ai = {} } = {}) {
  const s = { rows: rows.map(r => ({ rev: 1, created_at: '2027-01-01T00:00:00Z', ...r })), writes: [], asks: [], fail: false, hold: null };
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
      const body = req.postDataJSON(); const fail = s.fail; s.writes.push({ method: m, topic: body.topic || q('topic'), item: body.item || q('item'), body });
      if (fail) { await s.hold; return json(route, { message: 'fake failure' }, 500); } // hold: 저장 답을 그 약속이 풀릴 때까지 늦게 준다
      if (!full) return json(route, { code: '42501', message: 'denied' }, 403);
      if (m === 'POST') {
        if (s.rows.some(r => r.topic === body.topic && r.item === body.item)) return json(route, { code: '23505', message: 'duplicate' }, 409);
        const row = { topic: body.topic, item: body.item, body: body.body, rev: 1, created_at: STUDY_NOW }; s.rows.push(row); await s.hold; return json(route, [row], 201);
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
export const fakeMic = (page, { on = true } = {}) => page.addInitScript(({ on }) => {
  window.__micStops = 0; window.__micOpens = 0;
  const media = { getUserMedia: async () => {
    if (!on) throw new DOMException('denied', 'NotAllowedError');
    window.__micOpens++; const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), d = c.createMediaStreamDestination(); g.gain.value = .4; o.connect(g).connect(d); o.start();
    for (const t of d.stream.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { window.__micStops++; stop(); }; }
    return d.stream;
  } };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { cancel() {}, speak(u) { setTimeout(() => { u.onstart?.(); u.onend?.(); }, 30); } } });
}, { on });
/** 말하기를 no번 문제가 나올 때까지(없으면 끝까지) 넘긴다. 시계는 보통 빠르기 그대로 두고, 화면 안에서 단계 신호를 보며 준비·답변 시계만 건너뛴다:
 *  컴퓨터가 느려도 앞에서 기다리다 떨어지거나, no번을 지나쳐 버리지 않는다. 돌아오면 그 문제가 보통 빠르기로 흐른다. */
export async function speakTo(page, no = 0) {
  await page.locator('#studyView .st-run-head').waitFor();
  await page.evaluate(async no => {
    // 이 안에서만: 준비·답변 시계를 건너뛰고(extra), 0.5초까지의 짧은 쉼을 10분의 1로 줄인다. 소리를 잰 횟수(heard)를 보아 녹음은 두 번 잰 뒤에 끝낸다.
    const root = document.querySelector('#studyView .st'), now = performance.now.bind(performance), { setTimeout: later, setInterval: every } = window, ear = AnalyserNode.prototype, hear = ear.getFloatTimeDomainData, short = ms => (ms <= 500 ? ms / 10 : ms);
    let extra = 0, heard = 0, at = '', from = 0; performance.now = () => now() + extra;
    window.setTimeout = (f, ms, ...rest) => later(f, short(ms), ...rest); window.setInterval = (f, ms, ...rest) => every(f, short(ms), ...rest); ear.getFloatTimeDomainData = function (a) { heard++; return hear.call(this, a); };
    for (let head; (head = root.querySelector('.st-run-head')) && !(no && head.textContent.startsWith(`${no}번`)); await new Promise(r => later(r, 10))) {
      const phase = root.querySelector('.st-phase').textContent, key = head.textContent + phase; if (key !== at) { at = key; from = heard; }
      if (phase === '준비' || phase === '표 읽기' || (phase === '녹음 중' && heard >= from + 2)) extra += 6e4;
    }
    window.setTimeout = later; window.setInterval = every; ear.getFloatTimeDomainData = hear;
  }, no);
}
