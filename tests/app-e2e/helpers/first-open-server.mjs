// 요청 5422(켜자마자 누른 업무 자료·드라이브): 운영만큼 많은 자료를 둔 느린 가짜 서버. 모두 지어낸 값이다.
// 자료 4,760개·폴더 60개(24개가 맨 위, 나머지는 하위)·폴더 밖 7개(하나는 사진)·업무 메모 노트 둘. 묶기는 폴더(서버 기억).
import { installSpeedServer } from './speed-server.mjs';
import { budgetTables } from './speed-real-data.mjs';
import { restRows } from './rest-table.mjs';
import { HEAVY_FEATURES } from './egress-data.mjs';
import { fakePage } from './cloud-page-fake.mjs';
const uid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const DOCS = 4760, LOOSE = 7;
export const isWhole = url => /^\/rest\/v1\/app_(documents|library_folder_items)$/.test(url.pathname) && /limit=1000/.test(url.search);
export const isFirst = url => url.pathname === '/rest/v1/app_documents' && /app_library_folder_items\(/.test(decodeURIComponent(url.search));
export function openTables(ws, user) {
  const base = budgetTables(ws, user), w = {workspace_id: ws}, day = 86400000;
  const at = i => new Date(Date.now() - i * 3600000).toISOString();
  const docs = Array.from({length: DOCS}, (_, i) => ({...base.app_documents[i % base.app_documents.length], id: uid('d', i), title: i === DOCS - 1 ? '맨끝표본' : `가상 자료 ${i + 1}`, file_name: `가상 자료 ${i + 1}.${i === 3 ? 'jpg' : 'pdf'}`, mime_type: i === 3 ? 'image/jpeg' : 'application/pdf', file_id: `fake${i}`,
    category: i % 7 === 5 ? '회의자료' : '정책자료', document_date: new Date(Date.now() - (i % 300) * day).toISOString().slice(0, 10), created_at: at(i), updated_at: at(i), project_id: null, meeting_id: i % 11 ? null : uid('7', i % 300)}));
  const folders = Array.from({length: 60}, (_, i) => ({...w, id: uid('e', i), project_id: null, parent_id: i < 24 ? null : uid('e', i % 24), name: `가상 자료 폴더 ${i + 1}`, sort_order: i, created_at: at(9000), color: i % 5 || null, item_sort: null}));
  // 폴더 밖: 1·2·4(사진)와 오래된 넷.
  const loose = new Set([0, 1, 3, 700, 1400, 2100, 2800]);
  const items = docs.flatMap((d, i) => loose.has(i) ? [] : [{...w, document_id: d.id, folder_id: uid('e', i % 59), sort_order: null}]); // 마지막 폴더는 빈 폴더
  const mirror = [{...base.app_note_folders[0], id: uid('f', 9001), parent_id: null, name: '가상 업무 메모', record_role: 'work_root', record_ref: null}, {...base.app_note_folders[0], id: uid('f', 9002), parent_id: uid('f', 9001), name: '가상 자료 폴더 1', record_role: 'work', record_ref: uid('e', 0)}];
  const note = (n, folder) => ({...base.app_notes[0], id: uid('b', n), title: `가상 업무 메모 ${n - 9000}`, metadata: {folder_id: folder}, attachments: []});
  return {...base, app_documents: docs, app_library_folders: folders, app_library_folder_items: items, app_note_folders: [...base.app_note_folders, ...mirror], app_notes: [note(9001, uid('f', 9001)), note(9002, uid('f', 9002)), ...base.app_notes]};
}
const prefs = ({two = true, files = {}}) => ({...(two ? {} : {library_two: false}), ...files});
// rest = 작은 읽기, whole = 자료·폴더 연결의 큰 쪽 하나, status = 드라이브 연결 상태(statusAs = 그 답을 바꾸는 함수, slow로 준다). hold(url, body) = 답을 붙들 약속(없으면 바로). group = 기억한 묶기.
export async function installOpenServer(page, {two = true, group = 'folder', files = {}, rest = 30, whole = 30, status = 30, hold = null, oldServer = false, loose = null} = {}) {
  const wait = ms => new Promise(done => setTimeout(done, ms)), delays = {rest, whole, status}, asked = [];
  const profile = {custom_words: null, view_prefs: prefs({two, files}), library_view: {group_by: group}, document_categories: null, library_receive_folder: null, weekly_folder: null, weekly_team_folder: null};
  const cloud = (source, parent) => Array.from({length: 24}, (_, i) => ({source, item_id: `${source}${parent ? parent + '-' : ''}${i}`, parent_id: parent, name: `${source === 'od' ? '원' : '구글'} ${parent ? '안쪽 ' : ''}${i < 6 ? '폴더' : '파일'} ${i + 1}`, is_folder: i < 6, mime: i < 6 ? null : 'application/pdf', size_bytes: i < 6 ? null : 1000, modified_at: new Date(Date.now() - i * 3600000).toISOString(), hash: null, starred: false, library_doc_id: null}));
  const linked = tables => tables.linked ||= new Map(tables.app_library_folder_items.map(x => [x.document_id, x]));
  const server = await installSpeedServer(page, {real: true, marks: true, realFor: (ws, user) => { const t = openTables(ws, user); if (loose) t.app_library_folder_items = t.app_library_folder_items.filter((_, i) => i >= loose); return t; }, features: HEAVY_FEATURES,
    delays: {calendarEvents: 40, calendarStatus: 40, tasks: 40, get edge() { return delays.rest; }, get rest() { return delays.rest; }, auth: 20, photoUrls: 40, photoSync: 40, photoLibrary: 40, photoMonths: 40, get cloudList() { return delays.rest; }},
    answers: {'/rest/v1/rpc/app_lock_read': {has_pin: false, features: [], relock: '5m', left: 5, blocked_until: null}},
    answer: async (url, body, method, tables) => {
      const path = url.pathname; asked.push({path, search: decodeURIComponent(url.search), body, at: Date.now()});
      await hold?.(url, body);
      if (path === '/functions/v1/cloud-files' && body?.action === 'status') { await wait(delays.status); return delays.statusAs?.() || {od: {connected: true}, gd: {connected: true}}; }
      // 뒤에서 도는 달별 사진 미리 받기(od-warm.js)는 끝없이 이어져 조용해지지 않으므로 빈 답으로 끝낸다.
      if (body?.action === 'photo-months') return {months: {}};
      if (body?.action === 'photos') return {month: body.month, days: {}, indexing: false};
      if (path === '/functions/v1/cloud-files') { await wait(delays.rest); return {changed: [], removed: [], jobs: []}; }
      if (path === '/rest/v1/rpc/app_cloud_list_page') { await wait(delays.rest); return fakePage(cloud(body.p_source, body.p_parent_id), body); }
      if (path === '/rest/v1/rpc/app_cloud_trail') { await wait(delays.rest); return [{item_id: body.p_item_id, name: '가상 안쪽 폴더', depth: 0}]; }
      if (method !== 'GET' || !path.startsWith('/rest/v1/app_')) return undefined;
      if (path === '/rest/v1/app_profiles') { await wait(delays.rest); const cols = (url.searchParams.get('select') || '').split(','); return cols.every(c => c in profile) ? [Object.fromEntries(cols.map(c => [c, profile[c]]))] : undefined; }
      if (isFirst(url)) { // PostgREST: 묶어 읽은 표의 is.null은 '연결이 없는 줄만'
        await wait(delays.rest);
        const map = linked(tables), q = new URL(url.href), none = q.searchParams.get('app_library_folder_items') === 'is.null';
        q.searchParams.delete('app_library_folder_items');
        const cols = q.searchParams.get('select').split(',').filter(c => !c.includes('(')); q.searchParams.set('select', '*');
        const rows = none ? tables.app_documents.filter(d => !map.has(d.id)) : tables.app_documents;
        return restRows({app_documents: rows}, q.href).map(d => { const out = Object.fromEntries(cols.map(c => [c, d[c] ?? null])); return oldServer ? out : {...out, app_library_folder_items: map.has(d.id) ? {folder_id: map.get(d.id).folder_id} : null}; });
      }
      if (isWhole(url)) await wait(delays.whole);
      if (/_mark\b/.test(url.search) || /^\/rest\/v1\/app_(workspaces|workspace_members)$/.test(path)) return undefined;
      const rows = restRows(tables, url.href); if (rows !== undefined) await wait(delays.rest);
      return rows;
    }});
  return Object.assign(server, {asked, delaysNow: delays, slow: next => Object.assign(delays, next)});
}
