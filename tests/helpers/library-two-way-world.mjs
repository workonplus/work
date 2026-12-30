// LIBTWO ②(이슈 #5477) 시험용: 가짜 구글 드라이브(바뀐 것 목록 포함)와 가짜 DB(폴더·연결 줄·자료, 트리거 흉내) 하나를
// 진짜 자동 등록(library-files/drive-auto.mjs)과 진짜 드라이브 맞추기(_shared/library-mirror.mjs)가 함께 쓴다. 값은 모두 지어낸 것.
import { createDriveAuto } from '../../supabase/functions/library-files/drive-auto.mjs';
import { appPlaced, DriveFail, FOLDER_MIME, mirrorLibrary } from '../../supabase/functions/_shared/library-mirror.mjs';
import { ChangesFail, parseDriveState, readChanges } from '../../supabase/functions/_shared/drive-changes.mjs';
import { fakeKnown, fakeSpots } from './auto-asks-fake.mjs';

export const F = FOLDER_MIME, LIB = 'libraryFolder0001', ROOT = 'rootFolder000001', OUT = 'outsideFolder001';
const sleep = async () => {};
export const did = s => (s + '________________').slice(0, 16);

export function twoWayWorld({ now = Date.parse('2026-12-30T00:00:00Z'), noColumn = false } = {}) {
  const w = { now, writes: [], drive: new Map(), log: [], fail: null, pages: 1000, info: [] };
  w.tick = ms => { w.now += ms; };
  const iso = () => new Date(w.now).toISOString();
  // ---- 드라이브 ----
  const inTrash = id => { for (let cur = id, i = 0; cur && i < 30; i++) { const m = w.drive.get(cur); if (!m) return false; if (m.trashed) return true; cur = m.parents[0]; } return false; };
  const view = id => { const m = w.drive.get(id); return m ? { ...m, id, parents: [...m.parents], trashed: inTrash(id), appProperties: m.appProperties ? { ...m.appProperties } : undefined } : null; };
  const changed = id => { w.log.push({ id, time: iso() }); };
  w.put = (key, name, parent, over = {}) => { const id = did(key); w.drive.set(id, { name, parents: [parent], mimeType: 'application/pdf', size: '100', createdTime: iso(), modifiedTime: iso(), ownedByMe: true, webViewLink: `https://drive.google.com/file/d/${id}/view`, ...over }); changed(id); return id; };
  w.mkdir = (key, name, parent, over = {}) => w.put(key, name, parent, { mimeType: F, size: undefined, ...over });
  // 사람이 드라이브에서 한 일
  w.person = (id, patch) => { Object.assign(w.drive.get(id), patch); changed(id); };
  w.erase = id => { w.drive.delete(id); changed(id); };
  const patchDrive = (id, body, add, remove) => {
    const m = w.drive.get(id); if (!m) return 404;
    w.writes.push([id, { ...body, ...(add ? { add } : {}) }]);
    if (body.name) m.name = body.name;
    if (typeof body.trashed === 'boolean') m.trashed = body.trashed;
    if (body.appProperties) { m.appProperties = { ...(m.appProperties || {}), ...body.appProperties }; for (const [k, v] of Object.entries(m.appProperties)) if (v === null) delete m.appProperties[k]; }
    if (add) { const rm = String(remove || '').split(','); m.parents = [...m.parents.filter(p => !rm.includes(p)), add]; }
    changed(id); return 200;
  };
  const listOf = q => [...w.drive.keys()].map(view).filter(f => !f.trashed && f.parents.some(p => q.includes(`'${p}' in parents`)));
  w.asked = [];
  w.fetch = async (url, init = {}) => {
    const u = new URL(String(url)), json = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
    w.asked.push((init.method || 'GET') + ' ' + u.pathname.split('/').slice(3).join('/').replace(/files\/.+/, 'files/one'));
    if (u.host === 'oauth2.googleapis.com') return json({ scope: 'https://www.googleapis.com/auth/drive' });
    const forced = w.fail?.(u, init); if (forced) return json(forced.data ?? {}, forced.status);
    if (u.pathname.endsWith('/changes/startPageToken')) return json({ startPageToken: 't' + w.log.length });
    if (u.pathname.endsWith('/changes')) {
      const from = Number(u.searchParams.get('pageToken').slice(1)), to = Math.min(w.log.length, from + w.pages), last = new Map();
      for (const c of w.log.slice(from, to)) { last.delete(c.id); last.set(c.id, c); }
      return json({ changes: [...last.values()].map(c => { const f = view(c.id); return { fileId: c.id, time: c.time, removed: !f, ...(f ? { file: f } : {}) }; }), ...(to < w.log.length ? { nextPageToken: 't' + to } : { newStartPageToken: 't' + to }) });
    }
    if (u.searchParams.has('q')) { const q = u.searchParams.get('q'); return json({ files: listOf(q).filter(f => !/mimeType/.test(q) || (f.mimeType === F) === /mimeType = /.test(q)) }); }
    const id = decodeURIComponent(u.pathname.split('/').pop());
    if (init.method === 'PATCH') { const s = patchDrive(id, JSON.parse(init.body)); return json({ id }, s); }
    const f = view(id); return f ? json(f) : json({}, 404);
  };
  // ---- DB ----
  const T = w.tables = { app_drive_settings: [{ workspace_id: 'w1', library_folder_id: LIB, root_folder_id: ROOT, ...(noColumn ? {} : { library_drive_state: null }) }], app_documents: [], app_library_folders: [], app_library_folder_items: [], app_task_attachments: [], app_notes: [], app_drive_download_tokens: [] };
  let seq = 0; const uuid = () => `${String(++seq).padStart(8, '0')}-0000-4000-8000-000000000000`;
  const below = id => T.app_library_folders.filter(f => f.parent_id === id).flatMap(f => [f, ...below(f.id)]);
  const trashFolder = f => { for (const x of [f, ...below(f.id)]) if (!x.deleted_at) { x.deleted_at = iso(); x.deleted_root_id = f.id; } };
  w.dbCalls = [];
  const client = server => ({
    async rpc(fn, a) {
      w.dbCalls.push(fn);
      const ok = data => ({ data, error: null }), no = code => ({ data: null, error: { code } });
      if (fn === 'app_library_mirror_lock') { if (a.p_release) { if (w.lease === a.p_holder) w.lease = null; return ok(true); } if (w.lease && w.lease !== a.p_holder) return ok(false); w.lease = a.p_holder; return ok(true); }
      if (fn === 'app_library_trashed_drive_folders') return ok(T.app_library_folders.filter(f => f.deleted_at && f.drive_folder_id).map(f => ({ id: f.id, drive_folder_id: f.drive_folder_id })));
      if (fn === 'app_library_auto_spots') return ok(fakeSpots(T, a));
      if (fn === 'app_library_auto_known') return server ? ok(fakeKnown(T, a)) : no('42501');
      if (fn === 'app_library_folder_set_drive') {
        const f = T.app_library_folders.find(x => x.id === a.p_id && !x.deleted_at); if (!f) return no('42501');
        if (T.app_library_folders.some(x => x.id !== f.id && x.drive_folder_id === a.p_drive)) return ok({ ok: false, taken: true });
        f.drive_folder_id = a.p_drive; return ok({ ok: true });
      }
      if (fn === 'app_trash_restore') {
        if (server) return no('42501');
        const list = a.p_kind === 'document' ? T.app_documents : T.app_library_folders, r = list.find(x => x.id === a.p_id && x.deleted_at); if (!r) return no('P0002');
        if (a.p_kind === 'document') r.deleted_at = null;
        else { if (r.deleted_root_id !== r.id || T.app_library_folders.some(x => x.id === r.parent_id && x.deleted_at)) return no('23514'); for (const x of T.app_library_folders) if (x.deleted_root_id === r.id) { x.deleted_at = null; x.deleted_root_id = null; } }
        return ok({ ok: true });
      }
      throw new Error('rpc ' + fn);
    },
    from(name) {
      const t = T[name]; if (!t) throw new Error('table ' + name);
      let op = 'select', payload, head = false; const fs = [];
      const hidden = r => !server && ['app_documents', 'app_library_folders'].includes(name) && r.deleted_at;
      const rows = () => t.filter(r => !hidden(r) && fs.every(f => f(r)));
      const run = () => {
        w.dbCalls.push(name + ':' + op);
        if (op === 'insert') {
          if (name === 'app_library_folder_items' && payload.some(p => t.some(r => r.document_id === p.document_id))) return { data: null, error: { code: '23505' } };
          const made = payload.map(p => ({ ...(name === 'app_library_folder_items' ? { moved_at: iso() } : { id: uuid() }), ...(name === 'app_library_folders' ? { drive_folder_id: null, deleted_at: null } : {}), ...(name === 'app_documents' ? { deleted_at: null, previous_files: [], extracted_at: null } : {}), ...p }));
          t.push(...made);
          if (name === 'app_documents' && w.receive) for (const d of made) T.app_library_folder_items.push({ document_id: d.id, folder_id: w.receive, workspace_id: 'w1', moved_at: iso() });
          return { data: made.map(r => ({ ...r })), error: null };
        }
        const hit = rows();
        if (op === 'update') { for (const r of hit) { if (name === 'app_library_folder_items' && payload.folder_id && payload.folder_id !== r.folder_id) r.moved_at = iso(); Object.assign(r, structuredClone(payload)); } }
        if (op === 'delete') { if (name === 'app_library_folders') hit.forEach(trashFolder); else for (const r of hit) t.splice(t.indexOf(r), 1); }
        return head ? { data: null, count: hit.length, error: null } : { data: hit.map(r => ({ ...r })), error: null };
      };
      const b = {
        select(_c, o) { if (o?.head) head = true; return b; }, insert(v) { op = 'insert'; payload = [v].flat(); return b; }, update(v) { op = 'update'; payload = v; return b; }, delete() { op = 'delete'; return b; },
        eq(k, v) { fs.push(r => r[k] === v); return b; }, in(k, v) { fs.push(r => v.includes(r[k])); return b; }, is(k, v) { fs.push(r => (r[k] ?? null) === v); return b; },
        lt(k, v) { fs.push(r => r[k] && Date.parse(r[k]) < Date.parse(v)); return b; }, not(k) { fs.push(r => r[k] != null); return b; }, order() { return b; },
        async range(a, z) { const r = run(); return { ...r, data: r.data.slice(a, z + 1) }; }, async maybeSingle() { const r = run(); return { data: r.data[0] || null, error: null }; }, then(x, y) { return Promise.resolve().then(run).then(x, y); },
      };
      return b;
    },
  });
  const admin = client(true), db = client(false);
  // ---- 사람이 앱에서 한 일(저장 → 바로 맞추기) ----
  w.folder = key => T.app_library_folders.find(f => f.drive_folder_id === did(key) && !f.deleted_at);
  w.doc = key => T.app_documents.find(d => d.file_id === did(key));
  w.at = key => T.app_library_folder_items.find(i => i.document_id === w.doc(key)?.id)?.folder_id ?? null;
  w.app = { admin, db, uuid,
    async move(key, folderId) { const id = w.doc(key).id; if (!folderId) return db.from('app_library_folder_items').delete().eq('document_id', id); const u = await db.from('app_library_folder_items').update({ folder_id: folderId }).eq('document_id', id); if (!u.data.length) await db.from('app_library_folder_items').insert({ document_id: id, folder_id: folderId, workspace_id: 'w1' }); },
    async makeFolder(name, parent = null) { return (await db.from('app_library_folders').insert({ workspace_id: 'w1', project_id: null, parent_id: parent, name, sort_order: 99 })).data[0].id; },
  };
  // ---- 부르기 ----
  w.poll = opts => { const auto = createDriveAuto({ admin, db, fetch: w.fetch, token: 't', workspaceId: 'w1', userId: 'u1', titleFor: n => n.replace(/\.[^.]+$/, '').replace(/_/g, ' '), classify: () => ({ category: '기타', tags: [] }), now: () => w.now, log: c => w.info.push(c), info: () => {}, cut: () => {}, sleep }); return auto.run(opts); };
  const get = async url => { const r = await w.fetch(url); return { status: r.status, data: await r.json() }; };
  w.mirror = async () => {
    const rowsOf = async (name, f = () => true) => T[name].filter(f).map(r => ({ ...r }));
    const mdb = {
      folders: () => rowsOf('app_library_folders', f => !f.deleted_at), items: () => rowsOf('app_library_folder_items'), documents: () => rowsOf('app_documents', d => !d.deleted_at),
      trashedFolders: () => rowsOf('app_library_folders', f => f.deleted_at && f.drive_folder_id),
      setDrive: async (p_id, p_drive) => (await db.rpc('app_library_folder_set_drive', { p_id, p_drive })).data,
      renameFolder: async (id, name) => { await db.from('app_library_folders').update({ name }).eq('id', id); }, moveFolder: async (id, parent_id) => { await db.from('app_library_folders').update({ parent_id }).eq('id', id); },
      // workspace-drive pendingChanges와 같은 뜻
      pending: async () => {
        const state = parseDriveState(T.app_drive_settings[0].library_drive_state); if (!state.cursor) return null;
        try { const got = await readChanges(get, state.cursor); if (!got.done) throw new Error('x'); return new Map([...state.gone.folders.map(id => [id, { at: null, trashed: true, placed: false }]), ...got.list.map(c => [c.id, { at: c.at, trashed: c.gone || c.file?.trashed === true, placed: appPlaced(c.file) }])]); }
        catch (e) { if (e instanceof ChangesFail && e.reset) return null; throw e; }
      },
    };
    const drive = {
      get: async id => view(id), children: async p => listOf(`'${p}' in parents`), list: async ps => listOf(ps.map(p => `'${p}' in parents`).join()),
      createFolder: async (name, parent, appProperties) => { const id = did('made' + (++seq)); w.writes.push([id, { create: name }]); w.drive.set(id, { name, parents: [parent], mimeType: F, createdTime: iso(), ownedByMe: true, appProperties }); changed(id); return id; },
      patch: async (id, p) => { const s = patchDrive(id, { ...(p.name ? { name: p.name } : {}), ...('trashed' in p ? { trashed: p.trashed } : {}), ...(p.appProperties ? { appProperties: p.appProperties } : {}) }, p.addParents, p.removeParents); if (s !== 200) throw new DriveFail(s); },
    };
    return mirrorLibrary({ libraryId: LIB, db: mdb, drive, clock: () => w.now, sleep });
  };
  /** 몇 번을 더 돌려도 아무것도 바뀌지 않는가(서로 되돌리지 않음). 조용해질 때까지 돈 뒤의 모양을 돌려준다. */
  w.shape = () => JSON.stringify([[...w.drive].map(([id, m]) => [id, m.name, m.parents, inTrash(id)]), T.app_documents.map(d => [d.id, d.file_id, d.file_name, !!d.deleted_at, w.tables.app_library_folder_items.find(i => i.document_id === d.id)?.folder_id ?? null]), T.app_library_folders.map(f => [f.id, f.name, f.parent_id, !!f.deleted_at, f.drive_folder_id])]);
  w.settle = async (order = ['poll', 'mirror']) => { for (let i = 0; i < 4; i++) { w.tick(45000); for (const k of order) await w[k](); } const a = w.shape(), n = w.writes.length; for (let i = 0; i < 3; i++) { w.tick(45000); for (const k of order) await w[k](); } return { steady: a === w.shape() && n === w.writes.length }; };
  w.drive.set(ROOT, { name: '앱', parents: [], mimeType: F }); w.drive.set(LIB, { name: '자료실', parents: [ROOT], mimeType: F, appProperties: { won_mirror: '1' } }); w.drive.set(OUT, { name: '밖', parents: ['myDriveRoot00001'], mimeType: F });
  w.inTrash = key => inTrash(did(key));
  return w;
}
