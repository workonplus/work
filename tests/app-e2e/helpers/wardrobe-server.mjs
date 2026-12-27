// LIFE-L2(요청 #4634): 생활 › 옷장이 쓰는 서버 길을 흉내 내는 가짜 서버(시험 메모리). 가짜 이름·값만. openHome의 beforeLoad로 설치한다.
// - 노트 폴더 보기 설정 함수는 운영 판(20261218091000_note_folder_life)처럼 life를 작업공간에 값마다 폴더 하나만 받는다.
// - 노트 고치기는 읽은 판(updated_at)이 같을 때만 1행이 바뀐다. fail(요청 종류) = 한 번 거절할 일 이름 모음.
import { deflateSync } from 'node:zlib';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const P = Object.fromEntries([['brand', '브랜드'], ['size', '사이즈'], ['price', '가격'], ['color', '색'], ['spring', '봄'], ['summer', '여름'], ['fall', '가을'], ['winter', '겨울'], ['bought', '산 날']].map(([k, name], i) => [k, { id: `p_cloth00${i}`, name }]));
export const SHEET_ID = 'sheetFileAAAAAAAAAAAAAAAA', FOLDER_ID = 'folderFileAAAAAAAAAAAAAAA', PIC_ID = 'picFileAAAAAAAAAAAAAAAAAA';
export const GRAY = 'o_gray0001', NAVY = 'o_navy0001';
export const DEF = [{ ...P.brand, type: 'text' }, { ...P.size, type: 'text' }, { ...P.price, type: 'number', unit: '원' }, { ...P.bought, type: 'date' },
  { ...P.color, type: 'select', options: [{ id: GRAY, name: '회색', color: 8 }, { id: NAVY, name: '남색', color: 1 }] }, ...['spring', 'summer', 'fall', 'winter'].map(k => ({ ...P[k], type: 'check' }))];
export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M20 10 L80 10 L85 90 L15 90 Z" fill="#c8b48c" stroke="#333"/></svg>';
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// 투명 배경 그림(100 × 100). boxes = [[x, y, 폭, 높이, [r,g,b]]]. 시트 그림처럼 옷이 그림의 일부만 차지한다.
export function artPng(boxes, n = 100, high = n) {
  const raw = Buffer.alloc(high * (n * 4 + 1));
  for (const [x, y, w, h, [r, g, b, a = 255]] of boxes) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) raw.set([r, g, b, a], j * (n * 4 + 1) + 1 + i * 4);
  const table = Array.from({ length: 256 }, (_, k) => { for (let i = 0; i < 8; i++) k = k & 1 ? 0xedb88320 ^ (k >>> 1) : k >>> 1; return k >>> 0; });
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((body.reduce((c, v) => table[(c ^ v) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0, body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(n, 0); head.writeUInt32BE(high, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const note = (id, title, folder, extra = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: '', occurred_at: '2026-10-01T01:00:00Z', created_at: '2026-10-01T01:00:00Z', updated_at: '2026-10-01T01:00:00Z',
  archived_at: null, ai_export_allowed: true, attachments: [], metadata: folder ? { folder_id: folder } : {}, doc: null, tags: [], props: null, parent_note_id: null, record_kind: null, record_ref: null, ...extra });
export const folder = (n, name, parent = null, extra = {}) => ({ id: U(n), workspace_id: 'w', parent_id: parent, name, sort_order: n * 1024, created_at: '2026-09-01T00:00:00Z', color: null, note_sort: null, props_def: null, table_view: null, record_role: null, record_ref: null, ...extra });
export const closet = (view = { wardrobe: { on: true }, life: 'wardrobe' }) => [folder(1, '가상 옷장', null, { props_def: DEF, table_view: view }), folder(2, '상의', U(1)), folder(3, '하의', U(1)), folder(4, '코디', U(1)), folder(5, '가상 서랍')];
export const clothes = () => [
  note(U(101), '가상 회색 니트', U(2), { props: { [P.color.id]: GRAY, [P.price.id]: 39000, [P.fall.id]: true } }),
  note(U(102), '가상 면바지', U(3), { metadata: { folder_id: U(3), wardrobe: { svg: SVG } } }),
  note(U(103), '가상 남색 셔츠', U(2), { props: { [P.color.id]: NAVY }, attachments: [{ drive_file_id: 'f1', file_name: 'a.png', mime_type: 'image/png', size: 70 }] }),
  note(U(104), '가상 코디 1', U(4)),
  note(U(105), '다른 노트', U(5)),
];

export function wardrobeServer(page, { folders = closet(), notes = clothes(), taken = null, sheet = null, pictures = {}, picBody = null, picDelay = 0 } = {}) {
  const s = { folders, notes, trash: [], writes: [], tries: [], views: [], uploads: 0, sheet, sheetCalls: [], fail: new Set(), hold: null, late: null, reading: 0, dropHold: null, picDelay, thumbs: new Map(), thumbCalls: [] };
  let clock = 0, seq = 500;
  const stamp = () => `2026-10-06T01:00:${String(++clock % 60).padStart(2, '0')}.${String(clock).padStart(3, '0')}Z`;
  const eq = (q, k) => (q.get(k) || '').replace(/^eq\./, '');
  const json = (r, data, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  const failed = name => s.fail.delete(name);
  const install = async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(), id = eq(q, 'id');
      if (m === 'GET') {
        if (q.get('kind') !== 'eq.note') return r.fallback();
        const or = q.get('or') || '', only = or.match(/folder_id\.in\.\(([^)]*)\)/)?.[1].split(','), many = (q.get('id') || '').match(/^in\.\((.*)\)$/)?.[1].split(',');
        // late: 폴더 노트 읽기의 답을 그때 줄로 만들어 둔 채 늦게 돌려준다(그사이 저장은 답에 없다). reading: 답을 기다리는 읽기 수
        if (only && s.late) { const data = structuredClone(s.notes.filter(n => only.includes(n.metadata?.folder_id))); s.reading++; try { await s.late; return await json(r, data); } finally { s.reading--; } }
        const rows = s.notes.filter(n => (!only || only.includes(n.metadata?.folder_id)) && (many ? many.includes(n.id) : !id || n.id === id));
        if ((q.get('select') || '').includes('folder_id:metadata')) return json(r, rows.map(n => ({ id: n.id, folder_id: n.metadata.folder_id || null, folder: n.metadata.folder || null, ...((q.get('select') || '').includes('props') ? { props: n.props } : {}) })));
        if ((q.get('select') || '').includes('tried:metadata')) return json(r, rows.filter(n => n.metadata?.plant).map(n => ({ id: n.id, tried: n.metadata.plant.tried ?? null, at: n.metadata.plant.at ?? null }))); // 식물 정보: 오늘 물어본 수
        return json(r, rows);
      }
      const body = req.postDataJSON?.() || null;
      if (m === 'POST' && body?.kind !== 'note') return r.fallback();
      // 식물 정보를 AI에 묻기 직전 '시도한 때'만 적는 저장은 화면이 뒤에서 하는 일이라 사람의 저장(writes)·한 번 거절(fail)과 따로 센다(tries).
      const rest = p => JSON.stringify(Object.entries(p || {}).filter(([k, v]) => !['tried', 'tq', 'rev'].includes(k) && v != null && v !== '' && String(v) !== '').sort());
      // '시도한 때'만 적는 저장 = 식물 정보의 나머지도, 식물 정보 밖의 다른 칸도 서버 것과 같다(식물 합치기의 표시처럼 다른 칸을 함께 바꾸는 저장은 사람의 저장이다).
      const others = meta => JSON.stringify(Object.entries(meta || {}).filter(([k]) => k !== 'plant').sort(([a], [b]) => a.localeCompare(b)));
      const stored = s.notes.find(n => n.id === id)?.metadata;
      const mark = m === 'PATCH' && !!body?.metadata?.plant?.tried && rest(body.metadata.plant) === rest(stored?.plant) && others(body.metadata) === others(stored);
      (mark ? s.tries : s.writes).push({ m, id, body });
      if (s.hold) await s.hold;
      if (m === 'POST') { if (failed('create')) return json(r, { message: 'x' }, 500); if (body.id && [...s.notes, ...s.trash].some(n => n.id === body.id)) return json(r, { code: '23505', message: 'duplicate key' }, 409); const row = note(U(++seq), body.title, null, { ...body, updated_at: stamp(), created_at: stamp() }); s.notes.unshift(row); return json(r, [row], 201); }
      const row = s.notes.find(n => n.id === id);
      if (m === 'DELETE') { if (s.dropHold) await s.dropHold; if (failed('delete') || !row) return json(r, [], 200); s.notes = s.notes.filter(n => n !== row); s.trash.push(row); return json(r, [{ id }]); }
      if (!mark && failed('patch')) return json(r, { message: 'x' }, 500);
      if (!row || (q.get('updated_at') && eq(q, 'updated_at') !== row.updated_at)) return json(r, []);
      const rev = q.get('metadata->plant->>rev'); if (rev && rev !== (row.metadata?.plant?.rev == null ? 'is.null' : `eq.${row.metadata.plant.rev}`)) return json(r, []); // 식물 정보는 읽은 판일 때만
      Object.assign(row, body); return json(r, [row]);
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
      const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(), id = eq(q, 'id');
      if (m === 'GET') return json(r, id ? s.folders.filter(f => f.id === id) : s.folders);
      if (m === 'POST') { const b = req.postDataJSON(), row = { ...folder(++seq, b.name, b.parent_id), sort_order: b.sort_order }; s.folders.push(row); s.writes.push({ m: 'FOLDER', body: b }); const { id: fid, parent_id, name, sort_order, created_at } = row; return json(r, [{ id: fid, parent_id, name, sort_order, created_at }], 201); }
      if (m === 'DELETE') { s.folders = s.folders.filter(f => f.id !== id); s.writes.push({ m: 'FOLDER-DELETE', id }); return json(r, [{ id }]); }
      return json(r, { message: 'x' }, 500);
    });
    await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_note_folder_set_'), r => {
      const b = r.request().postDataJSON(), x = s.folders.find(f => f.id === b.p_id);
      if (r.request().url().includes('props_def')) { x.props_def = b.p_def; return json(r, { ok: true, id: b.p_id, props_def: b.p_def }); }
      s.views.push(b);
      if (s.oldView && b.p_view?.wardrobe && 'worn' in b.p_view.wardrobe) return json(r, { code: '22023', message: 'NOTE_FOLDER_PROPS_ARGS' }, 400);
      if (failed('view')) return json(r, { message: 'x' }, 500);
      if (taken && b.p_view?.life) { s.folders.push(...taken()); taken = null; }
      if (b.p_view?.life && s.folders.some(f => f !== x && f.table_view?.life === b.p_view.life)) return json(r, { code: '23505', message: 'NOTE_FOLDER_LIFE_TAKEN' }, 409);
      x.table_view = b.p_view; return json(r, { ok: true, id: b.p_id, table_view: b.p_view });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
      const req = r.request();
      const asked = new URL(req.url()).searchParams;
      if (req.method() === 'GET' && asked.get('action') === 'media') { (s.media ||= []).push(asked.get('file_id')); return failed('media') ? json(r, { code: 'media_unavailable' }, 502) : r.fulfill({ status: 200, contentType: 'video/webm', body: s.video }); }
      if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'image/png', body: s.photo || PNG }); // s.photo = 올린 사진 대신 줄 그림
      const sent = req.postDataBuffer()?.toString('latin1') || '', id = sent.match(/name="note_id"\r\n\r\n([0-9a-f-]+)/)?.[1], row = s.notes.find(n => n.id === id);
      if (!row) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      s.uploads++; if (s.uploadHold) await s.uploadHold; if (failed('upload')) return json(r, { error: 'x', code: 'x' }, 500);
      const taken = sent.match(/name="taken_at"\r\n\r\n([^\r]+)/)?.[1], name = sent.match(/name="file"; filename="([^"]+)"/)?.[1] || 'n.jpg', mime = sent.match(/name="file"; filename="[^"]+"\r\nContent-Type: (video\/[^\r;]+)/)?.[1] || 'image/jpeg';
      const file = `up${s.uploads}`; row.attachments = [...row.attachments, { drive_file_id: file, file_name: name, mime_type: mime, size: 10, ...(taken ? { taken_at: taken } : {}) }]; row.updated_at = stamp();
      return json(r, { ok: true, note_id: id, attachments: row.attachments, added: [file] });
    });
    // 입은 옷 사진 읽기(요청 #5186): s.wear = 몸통 → 답 items(배열) 또는 {status, body}(Promise도 됨). 없으면 아직 배포하지 않은 서버.
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async r => {
      const b = r.request().postDataJSON(); if (b?.kind !== 'wear_photo') return r.fallback();
      (s.wearCalls ||= []).push(b); const got = s.wear ? await s.wear(b, s.wearCalls.length) : { status: 400, body: { error: 'unsupported_kind' } };
      return Array.isArray(got) ? json(r, { ok: true, kind: 'wear_photo', items: got }) : json(r, got.body, got.status);
    });
    // [스타일](요청 #4185, 설계 docs/design/wardrobe-style.md): s.style = {weeks: Map(월요일 → 묶음), marks: Map(열쇠 → ±1), make(몸통) → 이번 주 묶음, 못 만들었으면 {skipped: 까닭, day: 대신 주는 앞 주}, 또는 {status, body}}. 답 모양은 서버 함수 ai-assist wardrobe_style 그대로(made = 준 묶음의 월요일). 없으면 아직 적용하지 않은 서버(400).
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_home_day_picks' && u.search.includes('style'), async r => {
      const q = new URL(r.request().url()).searchParams; (s.styleReads ||= []).push(q.get('select')); if (s.styleHold) await s.styleHold;
      if (!s.style) return json(r, { code: '42703', message: 'column app_home_day_picks.style does not exist' }, 400);
      if (failed('style-read')) return json(r, { message: 'x' }, 500);
      return json(r, [...s.style.weeks].sort(([a], [b]) => b.localeCompare(a)).map(([day, style]) => ({ day, style })));
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_ai_feedback' && (u.search.includes('eq.wardrobe') || !u.search), async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, m = req.method(), key = eq(q, 'target_key');
      if (m === 'GET') return json(r, [...(s.style?.marks || [])].map(([target_key, rating]) => ({ target_key, rating })));
      if (!s.style || failed('style-mark')) return json(r, { message: 'x' }, 500);
      if (m === 'DELETE') { s.style.marks.delete(key); return r.fulfill({ status: 204, body: '' }); }
      const b = req.postDataJSON(); if (b.place !== 'wardrobe') return r.fallback(); (s.styleMarks ||= []).push(b);
      if (s.style.marks.has(b.target_key)) return json(r, { code: '23505', message: 'duplicate key' }, 409);
      s.style.marks.set(b.target_key, b.rating); return r.fulfill({ status: 201, body: '' });
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/ai-assist', async r => {
      const b = r.request().postDataJSON(); if (b?.kind !== 'wardrobe_style') return r.fallback();
      (s.styleCalls ||= []).push(b); const got = s.style?.make ? await s.style.make(b, s.styleCalls.length) : { status: 400, body: { ok: false, error: 'unsupported_kind' } };
      return got.status ? json(r, got.body, got.status) : json(r, { ok: true, kind: 'wardrobe_style', week: '2026-10-05', ...(got.skipped ? { made: got.day || null, style: s.style.weeks.get(got.day) || null, skipped: got.skipped } : { made: '2026-10-05', style: got }) });
    });
    // 옷장 시트(요청 4756번): s.sheet = {rows, pics, links, stamp, error}. 서버 함수 wardrobe-sheet의 답 모양 그대로.
    // 작은 사본 표: s.thumbs = Map(파일 id → {image, created_at}).
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_thumbs', r => {
      const req = r.request(), q = new URL(req.url()).searchParams, ids = (q.get('file_id') || '').match(/^in\.\((.*)\)$/)?.[1].split(',');
      s.thumbCalls.push({ m: req.method(), ids });
      if (req.method() === 'POST') { const b = req.postDataJSON(); if (!s.thumbs.has(b.file_id)) s.thumbs.set(b.file_id, { image: b.image, created_at: '2026-12-10T00:00:00Z' }); return r.fulfill({ status: 201, body: '' }); }
      if (req.method() === 'DELETE') { for (const id of ids) s.thumbs.delete(id); return r.fulfill({ status: 204, body: '' }); }
      return json(r, [...s.thumbs].filter(([id]) => !ids || ids.includes(id)).map(([file_id, v]) => ({ file_id, ...v })));
    });
    // 오늘 날씨(요청 #4756): s.sky = {fresh, days, feed(받으면 들어올 줄), delay, error}. 없으면 아직 DB·함수를 적용하지 않은 서버(404). 지역은 옷장 폴더 보기 설정에서.
    const skyNow = () => ({ region: s.folders.find(f => f.table_view?.life === 'wardrobe')?.table_view.wardrobe?.region || null, fresh: s.sky.fresh === true, days: s.sky.days || [] });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_weather_today', r => (s.sky ? json(r, skyNow()) : json(r, { message: 'x' }, 404)));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/weather-feed', async r => {
      s.skyCalls = (s.skyCalls || 0) + 1; await new Promise(ok => setTimeout(ok, s.sky?.delay || 0)); if (!s.sky || s.sky.error) return json(r, { ok: false, error: 'WEATHER_UNAVAILABLE' }, 502);
      s.sky.days = s.sky.feed || []; s.sky.fresh = true; return json(r, skyNow());
    });
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/wardrobe-sheet', r => {
      const q = new URL(r.request().url()).searchParams, action = q.get('action'); s.sheetCalls.push(Object.fromEntries(q));
      if (action === 'picture') {
        s.picNow = (s.picNow || 0) + 1; s.picPeak = Math.max(s.picPeak || 0, s.picNow);
        return new Promise(ok => setTimeout(ok, s.picDelay || 0)).then(() => { s.picNow--; 
          if (failed(`picture:${q.get('file_id')}`) || s.picBad) return json(r, { ok: false, error: 'PICTURE_UNAVAILABLE' }, 502);
          // s.shrunk = Map(파일 id → 구글이 줄여 둔 옛 그림): 원본(exact)이 아니거나 서버가 원본을 못 주면(s.unsure) 이것이 나간다. s.oldPics = 머리글이 없는 예전 함수.
          const id = q.get('file_id'), exact = q.get('exact') === '1' && !s.oldPics, sure = exact && !s.unsure, body = (!sure && s.shrunk?.get(id)) || pictures[id] || picBody || PNG;
          return r.fulfill({ status: 200, contentType: 'image/png', body, headers: exact ? { 'X-Photo-Exact': sure ? '1' : '0', 'Access-Control-Expose-Headers': 'X-Photo-Exact', 'Access-Control-Allow-Origin': '*' } : {} }); });
      }
      if (s.sheet?.error) return json(r, { ok: false, error: s.sheet.error }, 422);
      if (action === 'pick') return json(r, { files: (q.get('kind') === 'sheet' ? [{ id: SHEET_ID, name: '가상 옷 시트' }, { id: 'sheetFileBBBBBBBBBBBBBBBB', name: '<b>가상</b> 다른 시트' }] : [{ id: FOLDER_ID, name: '가상 그림 폴더' }]).filter(f => f.name.includes(q.get('q') || '')) });
      if (q.get('stamp') === s.sheet.stamp) return json(r, { same: true, stamp: s.sheet.stamp });
      return json(r, { stamp: s.sheet.stamp, rows: s.sheet.rows, over: false, pics: s.sheet.pics || [], ...(s.sheet.links ? { links: s.sheet.links } : {}), ...(s.sheet.outfits ? { outfits: s.sheet.outfits } : {}) });
    });
    await page.route(u => u.origin === SB && /\/rpc\/app_trash_(list|restore)$/.test(u.pathname), r => {
      const b = r.request().postDataJSON(); if (b?.p_kind !== 'note') return r.fallback();
      if (r.request().url().endsWith('restore')) { const row = s.trash.find(n => n.id === b.p_id); s.trash = s.trash.filter(n => n !== row); s.notes.push(row); return json(r, true); }
      return json(r, s.trash.map(n => ({ kind: 'note', note_kind: 'note', id: n.id, title: n.title, deleted_at: '2026-10-06T01:00:00Z' })));
    });
    await page.route(SB + '/rest/v1/app_record_links?**', r => json(r, []));
  };
  return { s, install, row: id => s.notes.find(n => n.id === id), patches: id => s.writes.filter(w => w.m === 'PATCH' && w.id === id) };
}
