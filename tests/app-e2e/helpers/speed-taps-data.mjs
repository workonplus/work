// CC149 누름 재기(speed-taps-all.mjs)와 그 시험의 가짜 자료: 노트 500·사진 2천·할 일 300·조직 80·사업 보고 300·저장한 글 200·통화 200·옷 60·식물 20.
// 모두 지어낸 값이다(실제 이름·기록 없음). 답 하나 300ms, 한꺼번에 여섯까지만 처리한다(lanes).
import { realTables, selectRows, photoAnswer, cloudAnswer, cloudRows } from './speed-real-data.mjs';
import { closet, folder, note, DEF, P, GRAY, NAVY, SVG } from './wardrobe-server.mjs';
import { garden, PL, HOME, OFFICE, PDEF } from './plants-server.mjs';
import { goalTables } from './goal-server.mjs';
import { occasionTables } from './occasion-server.mjs';
import { fakePage } from './cloud-page-fake.mjs';
export const TAP_COUNTS = {notes: 500, basket: 140, documents: 800, orgs: 80, meetings: 300, reading: 200, calls: 200, clothes: 60, plants: 20, tasks: 300, photos: 2000, updates: 600, news: 200};
export const TAP_FEATURES = ['outside', 'files', 'life', 'weekly_report', 'full_app', 'calls', 'telegram', 'arsenal'];
const DAY = 86400000, range = (n, make) => Array.from({length: n}, (_, i) => make(i));
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const uid = (h, n) => `${h}00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const when = n => new Date(Date.now() - n * 3600000).toISOString();
const kst = n => new Date(Date.now() + 9 * 3600000 - n * DAY).toISOString().slice(0, 10);
const doc = text => ({v: 'ed1', doc: {type: 'doc', content: String(text).split('\n').map(t => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text: t}]}))}});

export function tapTables(ws, user) {
  const w = {workspace_id: ws}, C = TAP_COUNTS, base = realTables(ws, user);
  const long = i => `지어낸 글 ${i + 1}\n둘째 줄은 조금 더 긴 지어낸 문장입니다.\n셋째 줄`;
  const wf = [{...folder(1, '가상 옷장', null, {props_def: DEF, table_view: {wardrobe: {on: true}, life: 'wardrobe'}})}, folder(2, '상의', folder(1).id), folder(3, '하의', folder(1).id), folder(4, '코디', folder(1).id)].map(f => ({...f, ...w}));
  const pf = [{...folder(11, '가상 식물', null, {props_def: PDEF, table_view: {life: 'plants'}}), ...w}];
  const cloth = range(C.clothes, i => ({...note(uid('c10', i), `가상 옷 ${i + 1}`, i % 9 === 8 ? wf[3].id : wf[1 + i % 2].id, {props: {[P.color.id]: i % 2 ? GRAY : NAVY, [P.price.id]: 10000 + i, [P.fall.id]: true}}), ...w, metadata: {folder_id: i % 9 === 8 ? wf[3].id : wf[1 + i % 2].id, ...(i % 9 === 8 ? {} : {wardrobe: {svg: SVG}})}}));
  const plant = range(C.plants, i => ({...note(uid('d10', i), `가상 식물 ${i + 1}`, pf[0].id, {props: {[PL.no]: `P-${String(i + 1).padStart(3, '0')}`, [PL.place]: i % 2 ? HOME : OFFICE, [PL.start]: '2026-07-01'}}), ...w}));
  const areas = range(12, i => id('8', i));
  const meetings = range(C.meetings, i => ({...w, id: id('7', i), title: `가상 회의 ${i + 1}`, series_name: i % 3 ? null : '가상 정기회의', round_no: i % 3 ? null : i + 1, meeting_at: new Date(Date.now() - i * DAY / 2).toISOString(), activity_kind: i % 4 ? 'meeting' : 'field', project_id: areas[i % 12], business_area_id: areas[i % 12],
    business_area_none: false, location: '가상 회의실', attendees: '가나다, 라마바', next_plan: '지어낸 다음 계획', result_status: null, finalized_at: null, summary: long(i), notes: long(i), transcript_text: '', deleted_at: null, google_event_id: null, organization_id: i % 2 ? id('a', i % C.orgs) : null, created_by: user, created_at: when(i * 12), updated_at: when(i * 12)}));
  const feed = {...w, room_key: null, room_label: null, counterpart_basis: null, speaker_split: false, raw_count: 0, project_id: null, drive_url: null, pinned_at: null, hidden_at: null, organization_id: null};
  const news = range(C.news, i => ({id: uid('e10', i), lane: 'media', url: `https://example.org/n${i}`, title: `가짜 기사 ${i + 1}`, lang: 'ko', publisher: '가짜노동신문', source_key: 'news-fake-a', keywords: [], published_at: when(i), scrapped_at: null, created_at: when(i), state: 'ok', summary: '가짜 요약.', body_kind: 'full', body: long(i), title_ko: null, translated_at: null, author: null, manual_at: null, origin: null, app_news_marks: [], app_reading_items: []}));
  const track = (n, name, extra) => ({...w, id: uid('b10', n), name, shape: 'check', cadence: 'daily', per_week: null, weekdays: null, fields: {}, remind_at: null, in_review: false, sort: n, archived_at: null, created_at: when(3000), updated_at: when(3000), ...extra});
  const tracks = range(8, i => track(i, `가상 습관 ${i + 1}`));
  const orgs = range(C.orgs, i => ({...w, id: id('a', i), name: `가상지부 ${i + 1}`, active: true, sort_order: i, created_at: when(9000), updated_at: when(100)}));
  return {...base,
    app_note_folders: [...base.app_note_folders, ...wf, ...pf],
    app_notes: [...base.app_notes.filter(n => n.kind === 'note').slice(0, C.notes).map((n, i) => ({...n, raw_text: long(i), doc: doc(long(i))})), ...base.app_notes.filter(n => n.kind === 'basket').slice(0, C.basket), ...cloth, ...plant,
      ...range(60, i => ({...w, id: uid('f10', i), kind: 'diary', journal_day: kst(i), title: null, raw_text: long(i), doc: doc(long(i)), attachments: [], metadata: {}, tags: [], created_at: when(i * 24), updated_at: when(i * 24), occurred_at: when(i * 24), archived_at: null}))],
    app_documents: base.app_documents.slice(0, C.documents),
    app_library_folder_items: base.app_library_folder_items.slice(0, C.documents),
    app_suborganizations: orgs,
    app_suborganization_assignees: orgs.map(o => ({organization_id: o.id, user_id: user, assigned_by: user, created_at: when(9000)})),
    app_suborganization_updates: base.app_suborganization_updates.slice(0, C.updates).map((u, i) => ({...u, organization_id: orgs[i % 60].id, deleted_at: null, raw_text: long(i), body: long(i)})),
    app_meetings: meetings,
    app_reading_items: range(C.reading, i => ({...w, id: uid('a10', i), url: `https://example.org/r${i}`, title: `가짜 저장 글 ${i + 1}`, site: 'example.org', saved_at: when(i * 5), read_at: i % 2 ? when(i) : null, body_state: 'ok', body_at: when(i), body: long(i), body_text: long(i), business_area_id: null, updated_at: when(i), origin: null, news_article_id: null, outside_article_id: null, folder_id: null, note_id: null, note: null, deleted_at: null})),
    app_feed_items: [...range(C.calls, i => ({...feed, ...w, id: uid('ca0', i), source: 'call', day: kst(i >> 3), occurred_at: when(i * 3), title: `가상 통화 ${i + 1}`, summary: '지어낸 요약', points: ['하나', '둘'], counterpart: `가상 사람 ${i % 20}`, raw_text: long(i), created_at: when(i * 3), updated_at: when(i * 3)})),
      ...range(C.calls, i => ({...feed, ...w, id: uid('fa0', i), source: 'telegram', room_key: `r${i % 12}`, room_label: `가상 방 ${i % 12 + 1}`, day: kst((i / 12 | 0) >> 1), occurred_at: when((i / 12 | 0) * 12 + i % 3), title: `가상 소식 ${i + 1}`, summary: '지어낸 요약', points: ['하나'], counterpart: null, raw_count: 3, raw_text: long(i), created_at: when(i * 3), updated_at: when(i * 3)}))],
    app_call_personal: [], app_feed_days: [], app_feed_room_days: [], app_feed_rooms: range(12, i => ({...w, room_key: `r${i}`, room_label: `가상 방 ${i + 1}`, folder_id: null, archived_at: null, pinned_at: null, chat_kind: 'group'})), app_feed_folders: [],
    app_repeat_tracks: tracks, app_repeat_checks: range(120, i => ({...w, track_id: tracks[i % 8].id, day: kst(1 + (i >> 3)), num: null, minutes: null, memo: null})), app_repeat_entries: [],
    app_note_timeline: range(60, i => ({...w, id: uid('cc0', i), note_id: plant[i % C.plants].id, day: kst(i), marks: ['water'], nums: {}, memo: i % 5 ? null : '새 잎', photo_files: [], pieces: null, source: 'app', version: 1, created_at: when(i * 24), updated_at: when(i * 24), deleted_at: null})),
    ...goalTables(w), ...occasionTables(w),
    app_outside_article_bodies: range(100, i => ({article_id: uid('0e0', i), blocks: long(i).split('\n').map(text => ({t: 'p', text})), state: 'ok', reason: null, rule: null})), app_news_article_bodies: news.map((n, i) => ({article_id: n.id, blocks: long(i).split('\n').map(text => ({t: 'p', text})), state: 'ok', reason: null, rule: null})),
    app_news_articles: news, app_news_marks: [], app_news_folders: [], app_news_keywords: [], app_news_highlights: [], app_outside_sources: [{...w, source_key: 'news-fake-a', enabled: true, last_ok_at: when(1), last_error: null}, {...w, source_key: 'kctu', enabled: true, last_ok_at: when(1), last_error: null}],
    app_outside_articles: range(100, i => ({id: uid('0e0', i), source_key: 'kctu', kind: 'statement', lang: 'ko', title: `가짜 성명 ${i + 1}`, title_ko: null, url: `https://example.org/o${i}`, published_at: when(i * 4), fetched_at: when(i * 4), summary_ko: '가짜 요약', key_sentences: [], has_body: true, author: null, body: long(i), app_outside_marks: [], app_reading_items: []})),
  };
}

export function tapTasks() {
  return range(TAP_COUNTS.tasks, i => ({id: `gt${i}`, title: `가상 할 일 ${i + 1}`, taskListId: i % 5 ? 'l1' : 'l2', taskListTitle: i % 5 ? '업무' : '집', due: i % 3 ? `${kst(20 - (i % 60))}T00:00:00.000Z` : null, notes: i % 4 ? '' : '지어낸 메모', status: 'needsAction', source: 'google-task', updated: when(i)}));
}
export function tapEvents() {
  return range(200, i => { const at = Date.parse(`${kst(60 - (i * 120 / 200 | 0))}T00:00:00+09:00`) + (8 + i * 7 % 12) * 3600000; return {id: `ev${i}`, title: `가상 일정 ${i + 1}`, start: new Date(at).toISOString(), end: new Date(at + 3600000).toISOString(), allDay: false, calendarId: 'primary', source: 'google', location: '', recurring: false, organizationIds: []}; });
}
const PNG = 'https://od-thumb.example.test/';
const PHOTOS = range(TAP_COUNTS.photos, i => { const at = new Date(Date.now() - (i / 30 | 0) * DAY - (i % 30) * 300000).toISOString(); return {id: `P${String(i).padStart(4, '0')}`, name: 'p.jpg', day: new Date(Date.parse(at) + 9 * 3600000).toISOString().slice(0, 10), taken_at: at, approx: false, kind: 'photo', screenshot: false, duration_ms: null}; });
function photos(body) {
  if (body?.action === 'library') { const c = body.cursor, list = PHOTOS.filter(m => !c || m.taken_at < c.t || (m.taken_at === c.t && m.id < c.id)), items = list.slice(0, body.limit || 60); return {items, next_cursor: list.length > items.length ? {t: items.at(-1).taken_at, id: items.at(-1).id} : null, indexing: false}; }
  if (body?.action === 'months') { const months = {}; for (const p of PHOTOS) months[p.day.slice(0, 7)] = (months[p.day.slice(0, 7)] || 0) + 1; return {months, total: PHOTOS.length, indexing: false}; }
  if (body?.action === 'photos') { const days = {}; for (const p of PHOTOS) if (p.day.startsWith(body.month)) (days[p.day] ||= []).push(p); return {month: body.month, days, indexing: false}; }
  return photoAnswer(body, {})?.[1];
}
// 쓰기는 실제 서버처럼 돌려준다(고친 줄·넣은 줄). 자료(tables)도 바꿔 다시 읽기가 옛 값이 아니게.
function write(tables, table, method, params, body) {
  const rows = tables[table] ||= [], key = /^eq\.(.*)$/.exec(params.get('id') || '')?.[1];
  if (method === 'POST') { const add = [body].flat().map((b, i) => ({id: uid('9e0', rows.length + i), created_at: when(0), updated_at: when(0), ...b})); rows.push(...add); return add; }
  const hit = rows.filter(r => (key ? String(r.id) === key : [...params].every(([k, v]) => !v.startsWith('eq.') || String(r[k]) === v.slice(3))));
  if (method === 'DELETE') { tables[table] = rows.filter(r => !hit.includes(r)); return hit; }
  for (const r of hit) Object.assign(r, body, {updated_at: when(0)});
  return hit;
}
export function tapAnswer() {
  const tasks = tapTasks(), events = tapEvents();
  return (url, body, method, tables) => {
    const path = url.pathname, action = url.searchParams.get('action') || '';
    if (path === '/functions/v1/google-tasks') {
      if (action === 'links') return {links: [], meeting_links: []};
      if (method === 'GET') return {connected: true, authorized: true, needs_reconnect: false, pending_scope: 'all', completed_days: 8, tasks, lists: [{id: 'l1', title: '업무'}, {id: 'l2', title: '집'}]};
      const t = tasks.find(x => x.id === (body?.task_id || body?.id)); if (t && typeof body?.completed === 'boolean') Object.assign(t, {status: body.completed ? 'completed' : 'needsAction', completed: body.completed ? when(0) : null});
      return {ok: true, task: t || {...tasks[0], id: `new${Date.now()}`, title: body?.title || ''}, links: []};
    }
    if (path === '/functions/v1/google-calendar') {
      if (action === 'events' && method === 'GET') { const min = Date.parse(url.searchParams.get('timeMin')), max = Date.parse(url.searchParams.get('timeMax')); return {connected: true, events: events.filter(e => Date.parse(e.start) < max && Date.parse(e.end) > min), eventColors: {}}; }
      return undefined;
    }
    if (path === '/functions/v1/onedrive-photos') return photos(body) ?? undefined;
    if (path === '/functions/v1/cloud-files') { const got = cloudAnswer(body, {}); return got ? got[1] : undefined; }
    if (path === '/rest/v1/rpc/app_cloud_list') return cloudRows(body);
    if (path === '/rest/v1/rpc/app_cloud_find_in' && body?.p_shelf) return cloudRows({p_source: 'od'}).slice(10, 20).map(r => ({...r, name: `가상 ${body.p_shelf === 'starred' ? '별표' : '큰'} 파일 ${r.item_id}`, starred: body.p_shelf === 'starred'}));
    if (path === '/rest/v1/rpc/app_cloud_list_page') return fakePage(cloudRows(body), body);
    if (path === '/rest/v1/rpc/app_feed_room_day_lines') {
      const out = new Map(); for (const x of tables.app_feed_items) if (x.source === 'telegram' && x.day >= body.p_from && x.day <= body.p_to) { const k = `${x.room_key}|${x.day}`, had = out.get(k); if (had) { had.item_count++; had.raw_count += 3; if (x.occurred_at > had.last_at) had.last_at = x.occurred_at; } else out.set(k, {room_key: x.room_key, room_label: x.room_label, day: x.day, last_at: x.occurred_at, item_count: 1, raw_count: 3, headline: x.title, part_count: 1, chat_kind: 'group', chat_username: null, folder_id: null, archived_at: null, day_hidden_at: null}); }
      return [...out.values()].sort((a, b) => b.day.localeCompare(a.day) || b.last_at.localeCompare(a.last_at));
    }
    if (path.startsWith('/rest/v1/app_') && tables) {
      const table = path.slice(9);
      if (method !== 'GET') return ['app_profiles', 'app_input_drafts'].includes(table) ? undefined : write(tables, table, method, url.searchParams, body);
      const inFolders = /folder_id\.in\.\(([^)]*)\)/.exec(url.searchParams.get('or') || '')?.[1]?.split(',').map(x => x.replace(/"/g, ''));
      const between = (url.searchParams.getAll('journal_day') || []).filter(v => /^[gl]te\./.test(v));
      if (table === 'app_notes' && (inFolders || between.length)) {
        const view = {app_notes: tables.app_notes.filter(n => (!inFolders || inFolders.includes(n.metadata?.folder_id)) && between.every(v => (v[0] === 'g' ? n.journal_day >= v.slice(4) : n.journal_day <= v.slice(4))))};
        const p = new URLSearchParams(url.searchParams); p.delete('or'); p.delete('journal_day'); return selectRows(view, 'app_notes', p);
      }
      if (table === 'app_feed_items') { const d = url.searchParams.getAll('day').find(v => v.startsWith('gte.'))?.slice(4); if (d) { const p = new URLSearchParams(url.searchParams); p.delete('day'); return selectRows({app_feed_items: tables.app_feed_items.filter(x => x.day >= d)}, table, p); } }
    }
    return undefined;
  };
}
// 서버가 한꺼번에 lanes개만 처리하고 하나에 ms가 든다. 로그인 묻기는 세지 않는다. installSpeedServer가 돌려준 state.gate에 건다.
export function serverTurns({ms = 300, lanes = 6} = {}) {
  let busy = 0; const line = [], conf = {ms, lanes};
  const gate = async (url, body) => {
    if (url.pathname.startsWith('/auth/') || body?.action === 'photo-urls') return; // 작은 그림 주소는 뒤에서 한 쪽씩 도는 미리 받기라 누름과 섞이지 않게 뺀다
    if (busy >= conf.lanes) await new Promise(go => line.push(go)); else busy++;
    await new Promise(r => setTimeout(r, conf.ms));
    const next = line.shift(); if (next) next(); else busy--;
  };
  return Object.assign(gate, {conf});
}
export const NO_DELAYS = {calendarEvents: 0, calendarStatus: 0, tasks: 0, edge: 0, rest: 0, auth: 20, photoUrls: 0, photoSync: 0, photoLibrary: 0, photoMonths: 0, cloudList: 0};
