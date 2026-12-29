// HAB-홈·HAB-운동(요청 4184): '꾸준히' 표(app_repeat_tracks·app_repeat_checks·app_repeat_entries)를 흉내 내는 가짜 서버(시험 쪽 메모리).
// openHome의 beforeLoad로 설치한다. 날짜 기준은 openHome 기본 시계 2026-10-06(화). 가짜 이름·값만 쓴다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const REPEAT_TODAY = '2026-10-06';
export const repeatTrack = (id, name, extra = {}) => ({ id, name, shape: 'check', cadence: 'daily', per_week: null, weekdays: null, fields: {}, remind_at: null, in_review: false, sort: 0, archived_at: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', ...extra });
export const repeatEntry = (id, trackId, day, kind, data, extra = {}) => ({ id, track_id: trackId, day, kind, data, estimated: false, source: 'app', memo: null, sort: 0, deleted_at: null, created_at: `${day}T01:00:00Z`, updated_at: `${day}T01:00:00Z`, ...extra });

// HAB-식사음주: foods = 영양 참고 표(app_food_ref) 가짜 줄, ai = 식사 사진 AI 가짜 답(body → {status, body} 또는 Promise) — 주면 ai-assist meal_photo만 받는다.
// HAB-지우기: trash = 서버가 휴지통 종류 'repeat_track'을 아는가(false면 DB 적용 전 — app_trash_list가 TRASH_KIND_UNKNOWN).
// trashed = 처음부터 휴지통에 든 항목(repeatTrack 모양 + deleted_at). trashFail = 휴지통 보내기가 서버 오류(500).
// MEALPHOTO(요청 #4344): 식사 사진은 폰 앱 밖이면 일기 사진 길(app_notes kind=diary + basket-files 업로드)로 남긴다.
// 그 길을 흉내 낸다(diaries = 날짜별 일기 가짜 행, uploads = 받은 업로드 수, photoReads = 사진 그림 읽기). photoFail = 서버가 사진 가리키기를 거절(DB 적용 전).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
export const DIARY_NOTE = '00000000-0000-4000-8000-00000000d1a7';
// PHOTOSPEED(요청 #4379): upload(n) = n번째 사진 올리기 흉내 조절({ms: 늦추기, fail: 거절}). uploadBodies = 받은 몸통(작은 사본 크기 확인),
// uploadPeak = 한꺼번에 받던 가장 많은 수(함께 올리기 확인). 답에는 서버와 같이 이번 요청이 붙인 첨부 id(added)를 넣는다(요청 3669).
export function repeatServer(page, { tracks = [], checks = [], entries = [], hold = null, missing = false, foods = [], ai = null, trash = true, trashed = [], trashFail = false, photoFail = false, upload = null } = {}) {
  const state = { tracks: [...tracks, ...trashed].map(t => ({ deleted_at: null, ...t })), checks: checks.map(c => ({ num: null, minutes: null, memo: null, ...c })), entries: entries.map(e => ({ photo: null, ...e })), calls: [], aiCalls: [], trashReads: 0, entryFail: false,
    diaries: [], uploads: 0, photoReads: [], uploadBodies: [], uploadNow: 0, uploadPeak: 0, uploadTries: 0 };
  let seq = 0;
  const install = async () => {
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && (u.searchParams.get('kind') === 'eq.diary'), async route => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), ok = (d, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
    const eq = k => (u.searchParams.get(k) || '').replace(/^eq\./, '');
    if (m === 'GET') return ok(state.diaries.filter(r => !eq('journal_day') || r.journal_day === eq('journal_day')).slice(0, 1));
    if (m === 'PATCH') { const row = state.diaries.find(r => r.id === eq('id')); if (!row) return ok([]); Object.assign(row, req.postDataJSON?.() || {}); return ok([row]); }
    if (m === 'DELETE') { state.diaries = state.diaries.filter(r => r.id !== eq('id')); return ok([]); }
    return route.fallback();
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async route => {
    const req = route.request();
    const body = req.method() === 'POST' ? req.postDataJSON?.() : null;
    if (body?.kind !== 'diary') return route.fallback();
    const row = { id: DIARY_NOTE, journal_day: body.journal_day, raw_text: body.raw_text, doc: null, attachments: [], metadata: {}, updated_at: '2026-10-06T01:00:00.000Z' };
    state.diaries.push(row);
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([row]) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() === 'GET' && u.searchParams.get('action') === 'photo') { state.photoReads.push(`${u.searchParams.get('note_id')}:${u.searchParams.get('file_id')}:${u.searchParams.get('size')}`); return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }); }
    if (req.method() !== 'POST' || u.searchParams.get('action')) return route.fallback();
    const row = state.diaries[0];
    if (!row) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"no note"}' });
    const n = ++state.uploadTries, how = (await upload?.(n, req)) || {};
    state.uploadNow++; state.uploadPeak = Math.max(state.uploadPeak, state.uploadNow);
    if (how.wait) await how.wait; // 부른 시험이 답을 붙잡았다 놓는다
    if (how.ms) await new Promise(r => setTimeout(r, how.ms));
    state.uploadNow--;
    if (how.fail) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"drive_upload_failed"}' });
    state.uploads++;
    state.uploadBodies.push(req.postDataBuffer());
    const id = `drv_${state.uploads}`;
    row.attachments = [...row.attachments, { drive_file_id: id, file_name: `meal-${state.uploads}.jpg`, mime_type: 'image/jpeg', size: 10 }];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, note_id: row.id, attachments: row.attachments, added: [id] }) });
  });
  if (ai) await page.route(SB + '/functions/v1/ai-assist', async route => {
    const body = route.request().postDataJSON?.() ?? null;
    if (body?.kind !== 'meal_photo' && body?.kind !== 'meal_parse') return route.fallback(); // MEALPASTE3: meal_parse(붙여 넣은 글 읽기)도 같은 가짜 AI
    state.aiCalls.push(body);
    const r = await ai(body);
    return route.fulfill({ status: r.status ?? 200, contentType: 'application/json', body: JSON.stringify(r.body) });
  });
  await page.route(SB + '/rest/v1/app_food_ref**', route => {
    const u = new URL(route.request().url()), q = decodeURIComponent((u.searchParams.get('name') || '').replace(/^ilike\./, '')).replace(/\*/g, '');
    state.calls.push({ path: u.pathname, method: route.request().method(), query: u.search, body: null });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(foods.filter(f => f.name.includes(q)).slice(0, 8)) });
  });
  // HAB-모양바꾸기(요청 #4270): 서버 함수 app_repeat_track_reshape 흉내(migration 20261212213000과 같은 규칙).
  // 판(updated_at) 다르면 stale, 다른 모양 살아 있는 줄 n개를 trash로 확인 안 했으면 confirm(안 바뀜), 확인하면 휴지통 + 바꿈, restore_at이면 되살림.
  await page.route(SB + '/rest/v1/rpc/app_repeat_track_reshape', async route => {
    const b = route.request().postDataJSON?.() ?? {};
    state.calls.push({ path: '/rest/v1/rpc/app_repeat_track_reshape', method: 'POST', query: '', body: b });
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    const row = state.tracks.find(t => t.id === b.p_track_id);
    if (!row) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"code":"42501","message":"REPEAT_TRACK_NOT_FOUND"}' });
    if (row.updated_at !== b.p_updated_at) return ok({ status: 'stale' });
    const other = state.entries.filter(e => e.track_id === row.id && !e.deleted_at && e.kind !== b.p_shape);
    if (other.length && b.p_trash !== other.length) return ok({ status: 'confirm', count: other.length });
    const at = new Date(Date.parse(row.updated_at) + 60000).toISOString();
    for (const e of other) e.deleted_at = at;
    Object.assign(row, { shape: b.p_shape, name: b.p_name, cadence: b.p_cadence, per_week: b.p_per_week, weekdays: b.p_weekdays, fields: b.p_fields || {}, updated_at: at });
    let restored = 0;
    if (b.p_restore_at) for (const e of state.entries) if (e.track_id === row.id && e.deleted_at === b.p_restore_at && e.kind === b.p_shape) { e.deleted_at = null; restored++; }
    return ok({ status: 'ok', track: { ...row }, trashed: other.length, trashed_at: other.length ? at : null, restored });
  });
  // HAB-지우기(요청 #4285): 서버 함수 app_repeat_track_trash와 공용 휴지통 길(app_trash_list/restore/purge, 종류 repeat_track) 흉내
  // (migration 20261213030000과 같은 규칙: 살아 있는 항목만 휴지통으로, 휴지통 항목은 그 '했음'·기록 줄과 함께 숨음, 영구 삭제는 딸린 줄까지).
  const unknownKind = route => route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"22023","message":"TRASH_KIND_UNKNOWN"}' });
  const notFound = route => route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"P0002","message":"TRASH_NOT_FOUND"}' });
  await page.route(SB + '/rest/v1/rpc/app_repeat_track_trash', async route => {
    const b = route.request().postDataJSON?.() ?? {};
    state.calls.push({ path: '/rest/v1/rpc/app_repeat_track_trash', method: 'POST', query: '', body: b });
    if (!trash) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST202","message":"Could not find the function"}' });
    if (trashFail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"synthetic failure"}' });
    const row = state.tracks.find(t => t.id === b.p_track_id && !t.deleted_at);
    if (!row) return notFound(route);
    row.deleted_at = '2026-10-06T01:30:00.000Z';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, kind: 'repeat_track', id: row.id, deleted_at: row.deleted_at }) });
  });
  for (const op of ['list', 'restore', 'purge']) await page.route(SB + `/rest/v1/rpc/app_trash_${op}`, async route => {
    const b = route.request().postDataJSON?.() ?? {};
    if (b.p_kind !== 'repeat_track') return route.fallback();
    // 목록 읽기는 쓰기가 아니라 따로 센다(다른 시험의 '쓰기 없음' 확인이 POST 읽기에 걸리지 않게).
    if (op === 'list') state.trashReads++; else state.calls.push({ path: `/rest/v1/rpc/app_trash_${op}`, method: 'POST', query: '', body: b });
    if (!trash) return unknownKind(route);
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (op === 'list') return ok(state.tracks.filter(t => t.deleted_at).map(t => ({ kind: 'repeat_track', id: t.id, workspace_id: 'ws', name: t.name, shape: t.shape, deleted_at: t.deleted_at,
      child_count: state.checks.filter(c => c.track_id === t.id).length })));
    const row = state.tracks.find(t => t.id === b.p_id && t.deleted_at);
    if (!row) return notFound(route);
    if (op === 'restore') { row.deleted_at = null; return ok({ ok: true, kind: 'repeat_track', id: row.id, restored: 1 }); }
    state.tracks = state.tracks.filter(t => t !== row);
    state.checks = state.checks.filter(c => c.track_id !== row.id);
    state.entries = state.entries.filter(e => e.track_id !== row.id);
    return ok({ ok: true, kind: 'repeat_track', id: row.id });
  });
  const live = id => state.tracks.some(t => t.id === id && !t.deleted_at);
  return page.route(SB + '/rest/v1/app_repeat_**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method();
    const body = req.postDataJSON?.() ?? null;
    state.calls.push({ path: p, method: m, query: u.search, body });
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (missing) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST205","message":"Could not find the table"}' });
    if (hold) await hold;
    const eq = k => (u.searchParams.getAll(k).find(v => v.startsWith('eq.')) || '').slice(3);
    if (p.endsWith('/app_repeat_tracks')) {
      // 순서(sort → 만든 때)는 실제 서버처럼 읽을 때 정한다. sort 저장은 '읽은 값 그대로일 때만'(sort=eq.) 조건을 지키고, sortHook(id, body)이 실패·끼어들기를 흉내 낸다.
      if (m === 'GET') return ok(state.tracks.filter(t => !t.deleted_at).sort((a, b) => a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)).map(({ deleted_at, ...t }) => t));
      if (m === 'POST') { const row = repeatTrack('t' + (state.tracks.length + 1), body.name, { ...body }); delete row.workspace_id; state.tracks.push(row); return ok([row], 201); }
      if (m === 'PATCH') {
        if ('sort' in body && await state.sortHook?.(eq('id'), body) === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"synthetic failure"}' });
        const row = state.tracks.find(t => t.id === eq('id')); if (!row || (eq('sort') && row.sort !== +eq('sort'))) return ok([]);
        // HLTH-걷기(설계 14절): 표시(fields.walk_basis)는 걷기 모양에 3만(서버 20261229190000). refuseBasis = DB 적용 전, basisFail = 표시 저장만 서버 오류.
        if (body.fields && 'walk_basis' in body.fields) {
          if (state.basisFail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"synthetic failure"}' });
          if (state.refuseBasis || row.shape !== 'steps' || body.fields.walk_basis !== 3) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"23514","message":"new row for relation \\"app_repeat_tracks\\" violates check constraint \\"app_repeat_tracks_fields_check\\""}' });
        }
        if (eq('updated_at')) { if (row.updated_at !== eq('updated_at')) return ok([]); row.updated_at = new Date(Date.parse(row.updated_at) + 60000).toISOString(); } // 읽은 판일 때만
        Object.assign(row, body); return ok([row]);
      }
    }
    if (p.endsWith('/app_repeat_checks')) {
      if (m === 'GET') return ok(state.checks.filter(c => live(c.track_id)));
      if (m === 'POST') { const row = { track_id: body.track_id, day: body.day, num: body.num ?? null, minutes: body.minutes ?? null, memo: body.memo ?? null }; state.checks.push(row); return ok([row], 201); }
      if (m === 'DELETE') { state.checks = state.checks.filter(c => !(c.track_id === eq('track_id') && c.day === eq('day'))); return ok(null, 204); }
      if (m === 'PATCH') { const row = state.checks.find(c => c.track_id === eq('track_id') && c.day === eq('day')); Object.assign(row, body); return ok([row]); }
    }
    if (p.endsWith('/app_repeat_entries')) {
      // entryHook(방법, id) = 저장이 도중에 하나만 실패하거나('fail') 그사이 다른 기기가 끼어드는 흉내(시험이 켠다).
      if (state.entryHold && m === 'POST') await state.entryHold; // 더하기 답을 시험이 붙잡았다 놓는다
      if ((state.entryFail && m !== 'GET') || state.entryHook?.(m, eq('id')) === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"fail"}' }); // 시험이 켜는 저장 실패(요청 #4323)
      // HLTH-달리기(요청 4321번): 종류 하나를 휴지통 거르기(deleted_at=is.null) 없이 읽으면 휴지통 줄까지 준다(지운 달리기 견주기).
      // 줄 하나를 id로 다시 읽는 요청(고치기 전 확인)은 종류 칸이 없으므로 아래 길로 간다.
      if (m === 'GET' && !u.searchParams.has('deleted_at') && u.searchParams.has('kind')) return ok(state.entries.filter(e => live(e.track_id) && e.kind === eq('kind')));
      if (m === 'GET') return ok(state.entries.filter(e => !e.deleted_at && live(e.track_id) && (!eq('id') || e.id === eq('id'))));
      // MEALDAY(요청 #4184): DB 적용 전 서버 흉내 — 끼니 '하루'(slot day)를 표 검사가 거절한다(시험이 켜고 끈다).
      if (state.refuseDay && body?.data?.slot === 'day') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"23514","message":"new row for relation \\"app_repeat_entries\\" violates check constraint \\"app_repeat_entries_data_check\\""}' });
      // HLTH-걷기(요청 4321번): 걷기 새 날들은 배열 한 요청. 살아 있는 걷기 줄은 하루 하나(서버 20261221090000 부분 고유 색인), 겹치면 모두 거절.
      if (m === 'POST' && [].concat(body)[0]?.kind === 'steps') {
        const list = [].concat(body);
        if (list.some(b => state.entries.some(e => e.track_id === b.track_id && e.day === b.day && e.kind === 'steps' && !e.deleted_at))) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"code":"23505","message":"duplicate key value violates unique constraint \\"app_repeat_entries_steps_day_key\\""}' });
        const rows = list.map(b => repeatEntry('e' + (++seq), b.track_id, b.day, b.kind, b.data));
        state.entries.push(...rows);
        for (const r of rows) if (!state.checks.some(c => c.track_id === r.track_id && c.day === r.day)) state.checks.push({ track_id: r.track_id, day: r.day, num: null, minutes: null, memo: null }); // 서버 트리거
        return ok(rows, 201);
      }
      // HLTH-달리기: 폰에서 온 새 달리기들은 배열 한 요청.
      if (m === 'POST' && Array.isArray(body)) {
        const rows = body.map(b => repeatEntry('e' + (++seq), b.track_id, b.day, b.kind, b.data));
        state.entries.push(...rows);
        for (const r of rows) if (!state.checks.some(c => c.track_id === r.track_id && c.day === r.day)) state.checks.push({ track_id: r.track_id, day: r.day, num: null, minutes: null, memo: null }); // 서버 트리거
        return ok(rows, 201);
      }
      if (m === 'PATCH' && eq('updated_at') && state.entries.find(e => e.id === eq('id'))?.updated_at !== eq('updated_at')) return ok([]); // 읽은 판이 아니면 고치지 않는다
      if (m === 'POST') {
        const row = repeatEntry('e' + (++seq), body.track_id, body.day, body.kind, body.data, { estimated: body.estimated ?? false, photo: body.photo ?? null });
        state.entries.push(row);
        if (!state.checks.some(c => c.track_id === body.track_id && c.day === body.day)) state.checks.push({ track_id: body.track_id, day: body.day, num: null, minutes: null, memo: null }); // 서버 트리거
        return ok([row], 201);
      }
      if (m === 'PATCH') {
        if (photoFail && body && 'photo' in body) return route.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"23514","message":"new row violates check constraint"}' });
        const row = state.entries.find(e => e.id === eq('id')); if (!row || (eq('updated_at') && eq('updated_at') !== row.updated_at)) return ok([]); // 앱 점검 03: 판이 다르면 0줄
        Object.assign(row, body, { updated_at: new Date(Date.parse(row.updated_at) + 1000).toISOString() }); return ok([row]);
      }
    }
    return ok([]);
  });
  };
  return { state, install };
}

// HABITCARD(요청 #4314): 시트 첫 화면은 습관 카드 목록이고, 달력·날짜 기록·[수정]은 카드를 눌러 들어가는 '세부'에 있다.
// 그 습관의 세부(`[data-repeat-item]`)를 연다 — 이미 열려 있으면 그대로, 다른 습관 세부가 열려 있으면 '‹ 습관'으로 목록에 돌아간 뒤 그 카드를 누른다.
export async function gotoRepeatDetail(sheet, id) {
  const item = sheet.locator(`[data-repeat-item="${id}"]`);
  if (await item.count()) return item;
  const back = sheet.locator('[data-repeat-detail-back]');
  if (await back.count()) await back.click();
  await sheet.locator(`[data-repeat-card="${id}"]`).click();
  await item.waitFor();
  return item;
}
