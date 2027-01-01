// 폰 앱 다리 흉내(SHARE-저장하나, 요청 4992): 진짜 앱(MainActivity·ShareIntake)처럼 든 공유를 물을 때마다 주고, share:done이면 버리고, 없으면 share:none.
import {openHome} from './home-entry.mjs';
import {serveBuiltShell} from './built-shell.mjs';
import {testOrigin} from './test-origin.mjs';
export const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.62';
export const ID = 'ShareSaveId_0123456789abcd', ID2 = 'ShareSaveId_0123456789abce';
const uuid = n => 'a9920000-0000-4000-8000-' + String(n).padStart(12, '0');
export const OLD = uuid(1), NEW = uuid(2), NOTE = uuid(3), ART = uuid(4);
export const listOf = (target, {id = ID, subject = '합성 기사 제목', text = 'https://news.example.org/a/9?utm_source=share'} = {}) => ({id, subject, text, target, items: []});

/** 앱을 연다. pending: 처음부터 든 공유(새로 열림). query: 앱이 여는 주소 물음표 뒤. holdAnswers: 앱의 답을 window.__letAnswers()까지 붙잡아 둔다(차례는 그대로). */
export async function openShareApp(page, {pending = null, query = '', failAdd = 0, importState = 'ok', features, before = null, link = false, holdAnswers = false} = {}) {
  const errors = [], s = {adds: [], imports: [], notes: [], edge: [], links: [], failAdd, news: [], bodies: {}, folders: [], noteFolders: [],
    rows: [{id: OLD, url: 'https://news.example.org/old', title: '예전에 저장한 글', site: 'news.example.org', saved_at: '2026-10-01T00:00:00Z', read_at: null, body_state: 'ok', body_at: '2026-10-01T00:00:00Z', business_area_id: null, updated_at: '2026-10-01T00:00:00Z', origin: 'direct', news_article_id: null, outside_article_id: null, folder_id: null, body: '예전 본문'}]};
  page.on('pageerror', e => errors.push(e.message));
  let held = null;
  await page.exposeFunction('__heldGet', () => held);
  await page.exposeFunction('__heldSet', p => { held = p; });
  await page.addInitScript(([first, holdAnswers]) => {
    const listeners = new Set();
    let held = holdAnswers ? [] : null;
    const answer = data => { if (held) held.push(data); else setTimeout(() => [...listeners].forEach(fn => fn({data})), 0); };
    window.__letAnswers = () => { const all = held || []; held = null; all.forEach(answer); return all.map(d => d.slice(0, 10)); };
    // 진짜 앱처럼 화면을 새로 열어도 들고 있다(끝났다고 할 때까지) — 든 것은 화면이 아니라 시험 쪽(held)에 있다.
    window.__hold = p => { window.__pending = p; void window.__heldSet(p); };
    window.__sent = []; window.__pending = first;
    const ready = window.__heldGet().then(p => { if (p) window.__pending = p; });
    window.__seen = [];
    window.KPTUAppShell = {
      postMessage(m) {
        m = String(m); window.__sent.push(m);
        const p = window.__pending;
        if (m.startsWith('share:get:')) {
          void ready.then(() => {
            const p = window.__pending, id = m.slice(10), data = p && (!id || id === p.id) ? 'share:list:' + JSON.stringify(p) : 'share:none';
            answer(data);
          });
        } else if (m === 'share:failed') setTimeout(() => [...listeners].forEach(fn => fn({data: 'share:failed:' + JSON.stringify(window.__failed || [])})), 0);
        else if (m.startsWith('share:failed:done:')) window.__failed = (window.__failed || []).filter(r => r.key !== m.slice(18));
        else if (p && m === 'share:done:' + p.id) window.__hold(null);
      },
      addEventListener(type, fn) { if (type === 'message') listeners.add(fn); },
      removeEventListener(type, fn) { listeners.delete(fn); },
    };
    // 화면에 한 번이라도 보인 화면 이름을 모은다(깜박임 확인).
    const look = () => { const v = document.querySelector('#appView.kptu-shell-ready .view-panel:not(.hidden)'); if (v && v.getClientRects().length && getComputedStyle(v).visibility !== 'hidden' && window.__seen.at(-1) !== v.id) window.__seen.push(v.id); requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, [pending, holdAnswers]);
  const home = await openHome(page, {query, ...(features ? {features} : {}), beforeLoad: async () => {
    // 배포된 화면처럼 판 번호를 붙인다 — 쓰던 글 판정(version-notice.js)은 판 번호가 있을 때만 붙는다.
    await serveBuiltShell(page, testOrigin);
    const json = (route, data, status = 200) => route.fulfill({status, json: data});
    await page.route(SB + '/functions/v1/news-feed**', route => {
      const action = new URL(route.request().url()).searchParams.get('action');
      s.edge.push(action);
      if (action === 'save_url') { s.links.push(route.request().postDataJSON()); if (link) { s.rows[0].news_article_id = ART; return json(route, {ok: true, status: 'saved', id: ART, linked: true}); } return json(route, {ok: false, error: 'DAILY_LIMIT'}, 429); }
      return json(route, {ok: true, sources: [], limits: {}, ai: {month_capped: false}}); });
    await page.route(SB + '/functions/v1/note-import**', route => {
      s.imports.push(route.request().postDataJSON().url);
      const bad = s.importState || importState;
      return json(route, bad === 'ok' ? {ok: true, state: 'ok', reason: null, title: '원문 제목', site: '예시 신문', lang: 'ko', blocks: [{t: 'p', text: '받아 온 본문이에요.'}], chars: 10, truncated: false}
        : {ok: true, state: 'failed', reason: bad, title: null, site: null, lang: null, blocks: [], chars: 0, truncated: false});
    });
    await page.route(SB + '/rest/v1/app_news_articles**', route => new URL(route.request().url()).searchParams.has('url') ? json(route, s.news) : route.fallback());
    await page.route(SB + '/rest/v1/app_news_article_bodies**', route => json(route, Object.values(s.bodies)));
    await page.route(SB + '/rest/v1/app_reading_folders**', route => json(route, s.folders));
    await page.route(SB + '/rest/v1/app_reading_items**', route => {
      const req = route.request(), u = new URL(req.url()), eq = k => u.searchParams.get(k)?.replace(/^eq\./, ''), method = req.method();
      if (method === 'POST') {
        const b = req.postDataJSON(); s.adds.push(b);
        if (s.failAdd-- > 0) return json(route, {message: 'boom'}, 500);
        if (s.rows.some(r => r.url === b.url)) return json(route, {code: '23505', message: 'duplicate key'}, 409);
        const row = {...s.rows[0], id: s.adds.length > 1 && s.rows.length > 1 ? uuid(20 + s.adds.length) : NEW, ...b, saved_at: '2026-10-06T01:00:0' + s.adds.length + 'Z', read_at: null, body_state: 'pending', body_at: null, body: null, folder_id: null};
        s.rows.unshift(row); return json(route, [row], 201);
      }
      if (method === 'PATCH') { const r = s.rows.find(x => x.id === eq('id')); if (r) Object.assign(r, req.postDataJSON()); return json(route, r ? [r] : []); }
      return json(route, s.rows.filter(r => (!eq('id') || r.id === eq('id')) && (!eq('url') || r.url === eq('url'))));
    });
    await page.route(SB + '/rest/v1/app_note_folders**', route => {
      if (route.request().method() === 'POST') { const f = {created_at: '2026-10-06T01:00:00Z', ...route.request().postDataJSON()}; s.noteFolders.push(f); return json(route, [f], 201); }
      return json(route, s.noteFolders);
    });
    await page.route(SB + '/rest/v1/app_notes**', route => {
      const req = route.request(), u = new URL(req.url()), id = u.searchParams.get('id')?.slice(3), kind = u.searchParams.get('kind');
      if (req.method() === 'POST') {
        const b = req.postDataJSON();
        const row = {id: NOTE, kind: b.kind, workspace_id: b.workspace_id, title: b.title, raw_text: b.raw_text, doc: b.doc || null, metadata: b.metadata || {}, attachments: [], occurred_at: '2026-10-06T01:00:00Z', created_at: '2026-10-06T01:00:00Z', updated_at: '2026-10-06T01:00:00Z', ai_export_allowed: true, archived_at: null};
        s.notes.push(row); return json(route, [row], 201);
      }
      if (req.method() === 'GET' && (kind === 'eq.note' || id === NOTE)) return json(route, s.notes);
      return route.fallback();
    });
    await before?.(page, s);
  }});
  return {s, errors, home};
}
/** 다른 앱에서 [공유]: 앱(MainActivity.deliverShare)이 하는 그대로 — 든 것을 바꾸고 떠 있는 화면에 번호만 알린다. */
export const shareIn = (page, list) => page.evaluate(l => { window.__hold(l); window.__sent.length = 0; window.__seen.length = 0; return window.KPTUShareIntake.arrive(l.id); }, list);
export const pressBack = page => page.evaluate(() => { const n = window.__sent.length; const took = window.KPTUNativeBack.handle(); return {took, left: window.__sent.slice(n).includes('share:back')}; });
export const viewNow = page => page.evaluate(() => window.KPTURouter.current + (window.KPTURouter.sub ? ':' + window.KPTURouter.sub : ''));
export const notice = page => page.locator('#kptuNotice:not([hidden])');
