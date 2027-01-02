// PHOTO-사람 ③-1(요청 3652번) 시험 서버: 사람·묶음·얼굴 표와 목록 함수(app_photo_people_list) 흉내. 사람 이름·얼굴은 모두 가짜(그림으로 그린 동그라미).
// 상태 규칙은 DB(20261224210000)와 같다: 묻는 중 = pending + cand_person_id, 아님 = 짝 표, 자리 없는 얼굴 = pending + 셋 다 빔.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
import {OPERATOR_MENU_FEATURES} from './home-entry.mjs';
export const uid = n => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const A = uid(1), B = uid(2), G = uid(50);
const COLORS = {[A]: '#c96f5f', [B]: '#3f5877', [G]: '#6f8f63'};
export function peopleServer({asksA = 5, asksB = 2, photosA = 4} = {}) {
  const day = n => { const back = Math.floor(n / 28), m = 9 - back; return `${2026 + Math.floor(m / 12)}-${String(((m % 12) + 12) % 12 + 1).padStart(2, '0')}-${String(28 - (n % 28)).padStart(2, '0')}`; }; // 얼굴이 많으면 지난해로
  const s = {people: [{id: A, name: '가온'}, {id: B, name: '나래'}], faces: [], nots: [], clusters: [{id: G, hidden_at: null}], calls: [], fail: '', urls: [], finds: [], words: {}, gone: new Set()};
  const add = (state, who, extra = {}) => { const n = s.faces.length + 1; s.faces.push({id: uid(1000 + n), source: 'phone', item_key: `ms:${100 + n}`, box: n % 2 ? [350, 200, 550, 470] : [600, 300, 720, 460], taken_day: day(n * 5), quality: 0.5, state, person_id: null, cluster_id: null, cand_person_id: null, color: COLORS[who] || '#999', ...extra}); };
  for (let i = 0; i < photosA; i++) add('auto', A, {person_id: A});
  for (let i = 0; i < 2; i++) add('me', B, {person_id: B});
  for (let i = 0; i < asksA; i++) add('pending', i === 1 ? B : A, {cand_person_id: A});
  for (let i = 0; i < asksB; i++) add('pending', B, {cand_person_id: B});
  for (let i = 0; i < 3; i++) add('cluster', G, {cluster_id: G});
  s.list = () => {
    const face = f => f && {id: f.id, s: f.source, k: f.item_key, b: f.box}, keys = l => new Set(l.map(f => f.item_key)).size, not = f => s.nots.some(x => x.face_id === f.id && x.person_id === f.cand_person_id);
    const groups = [...new Set(s.faces.filter(f => f.state === 'cluster' && s.clusters.some(c => c.id === f.cluster_id && !c.hidden_at)).map(f => f.cluster_id))].map(id => [id, s.faces.filter(f => f.cluster_id === id)]).filter(([, l]) => keys(l) >= 3);
    return {people: s.people.map(p => { const own = s.faces.filter(f => f.person_id === p.id); return {id: p.id, name: p.name, photos: keys(own), asks: s.faces.filter(f => f.cand_person_id === p.id && !not(f)).length, cover: face(own.find(f => f.id === p.cover_face_id) || own[0]) || null}; }).sort((a, b) => b.photos - a.photos),
      groups: groups.map(([id, l]) => ({id, photos: keys(l), faces: l.slice(0, 4).map(face)})), more: 0};
  };
  return s;
}
const eq = (q, k) => { const v = q.get(k); return v === null ? undefined : v; };
function match(f, q) {
  if (q.get('item_key') && !q.get('item_key').slice(4, -1).split(',').includes(`"${f.item_key}"`)) return false;
  for (const k of ['state', 'person_id', 'cluster_id', 'cand_person_id', 'id', 'face_id']) {
    const v = eq(q, k); if (v === undefined) continue;
    if (v.startsWith('neq.')) { if (f[k] === v.slice(4)) return false; } else if (v === 'is.null') { if (f[k] !== null) return false; } else if (v === 'not.is.null') { if (f[k] === null) return false; }
    else if (v.startsWith('eq.')) { if (f[k] !== v.slice(3)) return false; }  else if (v.startsWith('gt.')) { if (!(f[k] > v.slice(3))) return false; } else if (v.startsWith('in.(')) { if (!v.slice(4, -1).split(',').includes(f[k])) return false; } else throw new Error('filter ' + v);
  }
  return true;
}
// 가짜 사진: 400×300 바탕에 얼굴 자리마다 색 동그라미(눈 둘). 자르기가 맞으면 칸 가운데에 동그라미가 온다.
const dot = f => { const [x, y, x2, y2] = f.box, cx = (x + x2) / 2 * 0.4, cy = (y + y2) / 2 * 0.3, r = (x2 - x) * 0.2; return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f.color}"/><circle cx="${cx - r / 3}" cy="${cy - r / 6}" r="${r / 9}" fill="#fff"/><circle cx="${cx + r / 3}" cy="${cy - r / 6}" r="${r / 9}" fill="#fff"/>`; };
const picture = list => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#dcd8cd"/><rect y="210" width="400" height="90" fill="#a98663"/>${list.map(dot).join('')}</svg>`;
const isOd = key => !String(key).startsWith('ms:');
/** 원드라이브 사진의 얼굴 하나(가짜). id = 원드라이브 사진 번호. */
export function odFace(s, id, state, who, extra = {}) {
  const n = s.faces.length + 1; s.faces.push({id: uid(1000 + n), source: 'onedrive', item_key: id, box: [350, 200, 550, 470], taken_day: '2025-05-05', quality: 0.5, state, person_id: null, cluster_id: null, cand_person_id: null, color: COLORS[who] || '#999', ...extra});
}
// scan = 폰 앱이 답할 훑은 장수(없으면 답하지 않는 옛 앱).
export async function routePeople(page, s, {features = ['photo_people'], scan = null} = {}) {
  if (scan) await page.addInitScript(v => { const b = window.KPTUAppShell, to = []; window.KPTUAppShell = {postMessage(m) { if (m === 'people:state') setTimeout(() => to.forEach(fn => fn({data: `people:state:${JSON.stringify(v)}`})), 0); b?.postMessage?.(m); }, addEventListener(type, fn) { if (type === 'message') to.push(fn); b?.addEventListener?.(type, fn); }}; }, scan);
  // 원드라이브: 고른 번호의 사진 칸(지운 것 gone은 빠짐)과 작은 그림 주소·그림. 얼굴이 없는 번호와 다른 동작은 바탕 도우미가 답한다.
  s.odAsks = [];
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
    const b = r.request().postDataJSON(), ours = (b.star_ids || b.ids || []).filter(id => s.faces.some(f => f.item_key === id)); if (!ours.length) return r.fallback();
    s.odAsks.push(b); const live = ours.filter(id => !s.gone.has(id)), of = id => s.faces.find(f => f.item_key === id).taken_day;
    if (b.action === 'library') return r.fulfill({json: {items: live.map(id => ({id, name: `${id}.jpg`, day: of(id), taken_at: `${of(id)}T03:00:00.000Z`, approx: false, kind: 'photo', width: 400, height: 300, screenshot: false, size_bytes: 7, duration_ms: null, uploaded_at: `${of(id)}T03:00:00.000Z`})), next_cursor: null, indexing: false}});
    if (b.action === 'photo-urls') return r.fulfill({json: {urls: Object.fromEntries(live.map(id => [id, `https://od-face.example.test/${b.size}/${id}.svg`])), failed: Object.fromEntries(ours.filter(id => s.gone.has(id)).map(id => [id, 'missing']))}});
    return r.fallback();
  });
  await page.route(u => u.origin === 'https://od-face.example.test', r => r.fulfill({status: 200, contentType: 'image/svg+xml', headers: {'access-control-allow-origin': '*'}, body: picture(s.faces.filter(f => f.item_key === decodeURIComponent(new URL(r.request().url()).pathname).split('/').pop().replace('.svg', '')))}));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_my_features', r => r.fulfill({json: [...OPERATOR_MENU_FEATURES, ...features]}));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_people_list', async r => { s.calls.push('list'); if (s.hold) await new Promise(ok => setTimeout(ok, s.hold)); return s.fail === 'list' ? r.fulfill({status: 500, json: {message: 'x'}}) : r.fulfill({json: s.list()}); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_faces', r => {
    const req = r.request(), q = new URL(req.url()).searchParams, m = req.method();
    if (m === 'GET') {
      s.calls.push(q.get('item_key') ? 'photo-faces' : 'faces ' + (q.get('state') || '')); s.select = q.get('select'); if (s.fail === 'faces') return r.fulfill({status: 500, json: {message: 'x'}});
      const got = s.faces.filter(f => match(f, q)).sort((a, b) => b.taken_day.localeCompare(a.taken_day)), at = Number(q.get('offset') || 0);
      return r.fulfill({json: got.slice(at, at + Number(q.get('limit'))).map(f => ({id: f.id, source: f.source, item_key: f.item_key, box: f.box, taken_day: f.taken_day, state: f.state, person_id: f.person_id, cluster_id: f.cluster_id, cand_person_id: f.cand_person_id, nots: s.nots.filter(x => x.face_id === f.id).map(x => ({person_id: x.person_id}))}))});
    }
    const body = req.postDataJSON(); s.calls.push(`${m} ${JSON.stringify(body)}`); if (s.fail === 'write' || s.fail === 'move' || (s.fail === 'last' && body.state === 'me')) return r.fulfill({status: 500, json: {message: 'x'}});
    const hit = s.faces.filter(f => match(f, q)); hit.forEach(f => Object.assign(f, body));
    return /return=representation/.test(req.headers().prefer || '') ? r.fulfill({json: hit.map(f => ({id: f.id}))}) : r.fulfill({status: 204, body: ''});
  });
  // 합치기·되돌리기 함수: 얼굴·묻는 얼굴을 옮기고 사람 줄을 지운다(엇갈린 '아님'은 DB 시험이 지킨다).
  await page.route(u => u.origin === SB && /\/rpc\/app_photo_people_(un)?merge$/.test(u.pathname), r => {
    const b = r.request().postDataJSON(), un = r.request().url().includes('unmerge'); s.calls.push(un ? 'unmerge' : 'merge'); if (s.fail === 'write') return r.fulfill({status: 500, json: {message: 'x'}});
    const to = (list, k, id) => s.faces.filter(f => list.includes(f.id)).forEach(f => { f[k] = id; });
    if (un) { const u = b.p_undo; if (!s.people.some(p => p.id === u.to)) return r.fulfill({status: 404, json: {message: 'GONE'}}); s.people.splice(u.at, 0, u.row); to(u.faces, 'person_id', u.from); to(u.cands, 'cand_person_id', u.from); return r.fulfill({status: 204, body: ''}); }
    const at = s.people.findIndex(p => p.id === b.p_from), undo = {from: b.p_from, to: b.p_to, at, row: s.people[at], faces: s.faces.filter(f => f.person_id === b.p_from).map(f => f.id), cands: s.faces.filter(f => f.cand_person_id === b.p_from).map(f => f.id)};
    to(undo.faces, 'person_id', b.p_to); to(undo.cands, 'cand_person_id', b.p_to); s.people.splice(at, 1); return r.fulfill({json: undo});
  });
  // 이름으로 찾기·함께 찍은 사람(DB 20261225000000과 같은 규칙, 낱말은 s.words[열쇠] 앞부분).
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_people_find', r => {
    const b = r.request().postDataJSON(); s.finds.push(b); if (s.fail === 'find') return r.fulfill({status: 500, json: {message: 'x'}});
    const by = new Map(); for (const f of s.faces) if (f.person_id) (by.get(f.item_key) || by.set(f.item_key, []).get(f.item_key)).push(f);
    const hit = [...by].filter(([k, l]) => b.p_people.every(g => l.some(f => g.includes(f.person_id))) && b.p_words.every(w => (s.words[k] || []).some(x => x.startsWith(w)))).map(([k, l]) => ({s: isOd(k) ? 'onedrive' : 'phone', k, d: l[0].taken_day, w: 'person'})).sort((x, y) => y.d.localeCompare(x.d));
    return r.fulfill({json: {items: hit, more: false}});
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_photo_people_with', r => {
    const id = new URL(r.request().url()).searchParams.get('p_person'), mine = new Set(s.faces.filter(f => f.person_id === id).map(f => f.item_key)), n = new Map();
    for (const f of s.faces) if (f.person_id && f.person_id !== id && mine.has(f.item_key)) n.set(f.person_id, (n.get(f.person_id) || new Set()).add(f.item_key));
    return r.fulfill({json: [...n].map(([k, v]) => ({id: k, photos: v.size})).sort((x, y) => y.photos - x.photos)});
  });
  // 사람·묶음 줄. 지우면 DB와 같이: 사람 = 그 사람 얼굴도 지워짐, 묶음 = 얼굴의 묶음 칸만 비움.
  for (const [path, key] of [['app_photo_people', 'people'], ['app_photo_clusters', 'clusters']]) await page.route(u => u.origin === SB && u.pathname === `/rest/v1/${path}`, r => {
    const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(); s.urls.push(decodeURIComponent(req.url())); s.calls.push(`${m} ${key}`); if (s.fail === 'write') return r.fulfill({status: 500, json: {message: 'x'}});
    if (m === 'GET') return r.fulfill({json: s[key].filter(x => match(x, q)).map(x => ({cover_face_id: x.cover_face_id || null}))});
    if (m === 'POST') for (const x of [req.postDataJSON()].flat()) { if (!s[key].some(y => y.id === x.id)) s[key].push(key === 'people' ? {id: x.id, name: x.name} : {id: x.id, hidden_at: null}); }
    else if (m === 'PATCH') s[key].filter(x => match(x, q)).forEach(x => Object.assign(x, req.postDataJSON()));
    else for (const x of s[key].filter(y => match(y, q))) { s[key] = s[key].filter(y => y !== x); if (key === 'people') { s.faces = s.faces.filter(f => f.person_id !== x.id); s.faces.filter(f => f.cand_person_id === x.id).forEach(f => { f.cand_person_id = null; }); } else s.faces.filter(f => f.cluster_id === x.id).forEach(f => { f.cluster_id = null; }); }
    return r.fulfill({status: 204, body: ''});
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_face_nots', r => {
    const req = r.request(), q = new URL(req.url()).searchParams; s.calls.push(`${req.method()} nots`); if (s.fail === 'write') return r.fulfill({status: 500, json: {message: 'x'}});
    if (req.method() === 'POST') for (const x of req.postDataJSON()) { if (!s.nots.some(y => y.face_id === x.face_id && y.person_id === x.person_id)) s.nots.push({face_id: x.face_id, person_id: x.person_id}); }
    else { const cut = s.nots.filter(x => match(x, q)); s.nots = s.nots.filter(x => !cut.includes(x)); if (/return=representation/.test(req.headers().prefer || '')) return r.fulfill({json: cut.map(x => ({face_id: x.face_id}))}); }
    return r.fulfill({status: 204, body: ''});
  });
  await page.route('**/__phone/**', r => {
    const u = new URL(r.request().url()), of = id => s.faces.find(f => f.item_key === `ms:${id}`);
    if (u.pathname.endsWith('/ids')) return r.fulfill({json: {items: u.searchParams.get('ids').split(',').filter(id => of(id) && !s.gone.has(id)).map(id => ({id, name: `IMG_${id}.jpg`, day: of(id).taken_day, taken_at: `${of(id).taken_day}T03:00:00.000Z`, size_bytes: 10, approx: false, kind: 'photo', width: 400, height: 300, duration_ms: null, screenshot: false, uploaded_at: `${of(id).taken_day}T03:00:00.000Z`}))}});
    const hit = /\/(?:thumb|media)\/(\d+)/.exec(u.pathname), on = hit ? s.faces.filter(f => f.item_key === `ms:${hit[1]}`) : [];
    return on.length ? r.fulfill({status: 200, contentType: 'image/svg+xml', body: picture(on)}) : r.fallback();
  });
}
