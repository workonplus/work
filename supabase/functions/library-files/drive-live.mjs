// LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절): 드라이브 '바뀐 것 목록'에 적힌 일만 업무 자료에 반영한다.
// 새 폴더·새 파일·자리 따라가기는 지금 있는 자동 등록 길(drive-auto.mjs register)을 그대로 쓰고, 여기서는 그 길에 바뀐 것만 골라 넘긴 뒤
// 이름·내용·휴지통·되살리기를 더한다. 나무를 새로 다 훑지 않는다(새로 들어온 폴더는 그 아래만).
// 규칙
// - 자료실 나무(자료실 폴더·짝 폴더·그 아래 새 폴더) 안의 일만. 앱 폴더·표식 폴더·비밀값 폴더·회의 녹음 폴더 안은 전처럼 보지 않는다.
// - 휴지통: 드라이브가 '휴지통에 있음' 또는 '지워짐'이라고 직접 적은 것만. 목록에 안 보인다는 까닭으로는 아무것도 치우지 않는다.
//   앱에서도 휴지통으로만(되살리기 가능, 영구 삭제 없음). 한 번에 많으면(tooMany) 하나도 넣지 않고 held로 돌려주고, 사람이 단추를 누른 부름(confirm)에서만 넣는다.
//   바뀐 것을 끝까지 읽지 못했으면(done 거짓) 모아만 두고 다음에 정한다.
// - 되살리기: 드라이브를 따라 휴지통에 넣은 것(state.trashed) 또는 앱이 드라이브 휴지통에 보냈던 폴더(표식 won_t)를 사람이 드라이브에서 꺼낸 것만.
//   앱에서 지운 자료는 드라이브 원본이 그대로 있으므로 '드라이브에 살아 있음'을 되살리기로 읽지 않는다.
//   반대로 드라이브를 따라 휴지통에 넣은 자료를 앱에서 되살리면 드라이브 원본도 휴지통에서 꺼낸다(폴더는 드라이브 맞추기가 꺼낸다).
// - 파일을 고쳐도 자료 행의 이름·크기·읽어 둔 글자만 고친다(연결·메모·종류·별 그대로). 제목은 옛 파일 이름에서 온 것일 때만 새 이름을 따른다.
// 쓰기: 폴더·연결 줄·되살리기는 내 토큰(owner RLS), 자료 행은 이 함수가 지금 쓰는 서버 키로 내 작업공간 줄만. 순수 규칙 + 주입받은 입출력.
// 시험: tests/library-drive-live.test.mjs
import { splitFileName } from '../_shared/file-rename-name.mjs';
import { decideFolder, isDriveId, stampFor, SYNC_TRASH } from '../_shared/library-mirror.mjs';
import { FOLDER_MIME, linkKind } from './drive-skip.mjs';

export const HELD_COUNT = 20;    // 이보다 많이 사라지면 멈춤
export const HELD_SHARE = 0.1;   // 나무의 이 몫보다 많이 사라지면 멈춤(FEW개까지는 작은 자료실에서도 그냥 따라감)
export const FEW = 5;
const CHUNK = 100;
/** 한 번에 너무 많이 사라졌는가. */
export const tooMany = (n, total) => n > HELD_COUNT || (n > FEW && n > total * HELD_SHARE);

/** 드라이브 파일 → 자료 행에서 고칠 칸(없으면 null). titleFor: 파일 이름 → 처음 등록할 때의 제목. */
export function documentPatch(doc, file, { titleFor = n => n, now = Date.now() } = {}) {
  const out = {}, old = String(doc.file_name ?? ''), name = String(file.name ?? '');
  if (name && name !== old) {
    out.file_name = name;
    const title = String(doc.title ?? '').trim();
    // 옛 파일 이름에서 온 제목만 새 이름을 따른다(document-actions file-rename syncDocuments와 같은 뜻). 사람이 고친 제목은 그대로.
    if (title && [old, splitFileName(old).base, titleFor(old)].includes(title)) out.title = title === titleFor(old) ? titleFor(name) : splitFileName(name).base;
  }
  const size = Number(file.size), read = Date.parse(String(doc.extracted_at ?? '')), touched = Date.parse(String(file.modifiedTime ?? ''));
  const changed = linkKind(file) ? Number.isFinite(read) && touched > read && name === old : Number.isSafeInteger(size) && size > 0 && size !== Number(doc.file_size);
  if (changed) {
    if (!linkKind(file)) out.file_size = size;
    // 읽어 둔 글자는 옛 내용이라 비운다(파일 바꿔 올리기 replaceDocument와 같은 칸).
    Object.assign(out, { extracted_text: null, extraction_status: null, extraction_error: null, extracted_at: null, updated_at: new Date(now).toISOString() });
  }
  return Object.keys(out).length ? out : null;
}

const alive = c => !!c && !c.gone && !!c.file && c.file.trashed !== true;
const parentOf = f => (Array.isArray(f?.parents) ? f.parents : []).find(isDriveId) || null;
const uniq = a => [...new Set(a)];

/**
 * ctx: { admin, db, workspaceId, libraryId, log(code), now(), titleFor,
 *   folderRead() → 보이는 업무 자료 폴더 줄, trashedPairs() → Map(드라이브 id → 앱 폴더 id) | null, skip(folder) → 들어가지 않는 폴더인가,
 *   recordings(folder) → 회의 녹음 폴더인가, walkUnder(ids) → {files, folders, partial},
 *   register({files, folders, recordings, docs, items, changedAt, folderRows, pairOf}) → 자동 등록 답,
 *   write(id, body) → 드라이브 고치기(true | 'gone' | false) }
 * state: parseDriveState 모양 — 이 함수가 gone·held·trashed를 고친다(cursor는 부르는 쪽).
 * 답: {missing?, hold, result, renamed, updated, trashed, restored, held}
 */
export async function applyDriveChanges(ctx, { state, changes, done = true, confirm = false }) {
  const { admin, db, workspaceId, libraryId, log } = ctx;
  const out = { hold: false, result: null, renamed: 0, updated: 0, trashed: 0, restored: 0, held: 0 };
  const byId = new Map(changes.map(c => [c.id, c]));
  // 자료실 폴더 자체가 지워졌으면 아래가 모두 '휴지통'으로 보인다 → 아무것도 하지 않는다.
  if (byId.has(libraryId) && !alive(byId.get(libraryId))) return { ...out, missing: true };

  async function chunks(ids, read, stage) {
    const rows = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { data, error } = await read(ids.slice(i, i + CHUNK));
      if (error || !Array.isArray(data)) { log(stage); throw new Error(stage); }
      rows.push(...data);
    }
    return rows;
  }
  const readDocs = (col, ids) => chunks(ids, part => admin.from('app_documents').select('id,file_id,title,file_name,file_size,extracted_at,classification_note,deleted_at').eq('workspace_id', workspaceId).in(col, part), 'live_docs');
  const restore = async (kind, id) => { const r = await db.rpc('app_trash_restore', { p_kind: kind, p_id: id }); if (r?.error) { log('live_restore'); return false; } return true; };

  let rows = await ctx.folderRead();
  const gonePairs = (await ctx.trashedPairs()) || new Map();
  const isFolder = c => c.file?.mimeType === FOLDER_MIME;

  // 1) 되살린 폴더(위에서 아래로 — 위가 휴지통이면 서버가 거절하고, 위를 되살리면 함께 돌아온다).
  let back = 0;
  for (const c of changes) {
    if (!alive(c) || !isFolder(c) || !gonePairs.has(c.id)) continue;
    const app = gonePairs.get(c.id), mark = !!c.file.appProperties?.[SYNC_TRASH];
    if (!state.trashed[app] && !mark) continue;
    if (!(await restore('library_folder', app))) continue;
    delete state.trashed[app]; back++; out.restored++;
    if (mark) await ctx.write(c.id, { appProperties: { [SYNC_TRASH]: null } });
  }
  if (back) rows = await ctx.folderRead();
  const rowOf = new Map(rows.map(f => [f.id, f]));
  const pairOf = new Map(rows.filter(f => isDriveId(f.drive_folder_id)).map(f => [f.drive_folder_id, f.id]));
  const before = new Set(pairOf.keys());
  for (const f of gonePairs.keys()) if (pairOf.has(f)) gonePairs.delete(f);

  // 2) 나무 안에 새로 보이는 폴더(만든 것·옮겨 온 것). 부모가 먼저 오게 층층이.
  const known = new Set([libraryId, ...pairOf.keys()]), fresh = [], recordings = [];
  for (let grew = true; grew;) {
    grew = false;
    for (const c of changes) {
      if (!alive(c) || !isFolder(c) || known.has(c.id) || gonePairs.has(c.id) || !known.has(parentOf(c.file))) continue;
      if (ctx.recordings(c.file)) { if (!recordings.includes(c.file)) recordings.push(c.file); continue; }
      if (ctx.skip(c.file)) continue;
      known.add(c.id); fresh.push(c); grew = true;
    }
  }
  const under = fresh.length ? await ctx.walkUnder(fresh.map(c => c.id)) : { files: [], folders: [], partial: false };
  for (const f of under.folders) known.add(f.id);
  if (under.partial) out.hold = true;

  // 3) 바뀐 파일과 그 자료.
  const files = new Map(under.files.map(f => [f.id, f]));
  const cameAt = Math.max(0, ...fresh.map(c => c.at ?? 0)) || null;
  const changedAt = new Map(under.files.map(f => [f.id, cameAt]));
  for (const c of changes) if (alive(c) && !isFolder(c) && known.has(parentOf(c.file))) { files.set(c.id, c.file); changedAt.set(c.id, c.at); }
  const lost = changes.filter(c => !alive(c) && !isFolder(c)).map(c => c.id);
  const waiting = state.gone.docs.filter(id => !alive(byId.get(id)));
  const docs = await readDocs('file_id', uniq([...files.keys(), ...lost, ...waiting]));
  for (const d of docs) {
    const at = state.trashed[d.id];
    if (!d.deleted_at || !at || !files.has(d.file_id)) continue;
    if (Date.parse(at) !== Date.parse(d.deleted_at)) { delete state.trashed[d.id]; continue; } // 그 뒤 사람이 앱에서 다시 지운 것
    if (await restore('document', d.id)) { d.deleted_at = null; delete state.trashed[d.id]; out.restored++; }
  }
  const live = docs.filter(d => !d.deleted_at);
  let items = [];
  try { items = await chunks(live.map(d => d.id), part => db.from('app_library_folder_items').select('document_id,folder_id,moved_at').eq('workspace_id', workspaceId).in('document_id', part), 'live_items'); }
  catch { items = null; }

  // 4) 새 폴더·새 자료·자리: 지금 있는 자동 등록 길.
  const inTree = live.filter(d => files.has(d.file_id));
  out.result = await ctx.register({ files: [...files.values()], folders: [...fresh.map(c => c.file), ...under.folders.filter(f => !fresh.some(c => c.id === f.id))], recordings, docs: inTree, items, changedAt, folderRows: rows, pairOf });
  const r = out.result;
  if (r.wait_ms || (r.more && !r.skipped?.folder_failed)) out.hold = true;

  // 5) 폴더 이름·자리(전부터 짝인 것만). 어느 쪽이 나중인지는 맞추기와 같은 decideFolder 한 곳.
  for (const c of changes) {
    if (!alive(c) || !isFolder(c) || !before.has(c.id)) continue;
    const f = rowOf.get(pairOf.get(c.id));
    const parentDrive = f.parent_id ? rowOf.get(f.parent_id)?.drive_folder_id : libraryId;
    if (!parentDrive) continue;
    const d = decideFolder({ name: f.name, parentDrive }, c.file, p => (p === libraryId ? null : pairOf.get(p)));
    const put = async patch => { const u = await db.from('app_library_folders').update(patch).eq('id', f.id).eq('workspace_id', workspaceId).select('id'); if (u?.error || u?.data?.length !== 1) { log('live_folder'); return false; } Object.assign(f, patch); return true; };
    let name = null, parent = null;
    if (d.name === 'app' && await put({ name: c.file.name })) name = c.file.name;
    if (d.parent === 'app') { const to = parentOf(c.file); if (await put({ parent_id: to === libraryId ? null : pairOf.get(to) })) parent = to; }
    if (name === null && parent === null) continue;
    out.renamed++;
    await ctx.write(c.id, { appProperties: stampFor(c.file, name, parent) });
  }

  // 6) 파일 이름·내용.
  for (const d of inTree) {
    if (!changedAt.has(d.file_id) || !byId.has(d.file_id)) continue;
    const patch = documentPatch(d, files.get(d.file_id), { titleFor: ctx.titleFor, now: ctx.now() });
    if (!patch) continue;
    const u = await admin.from('app_documents').update(patch).eq('id', d.id).eq('workspace_id', workspaceId).eq('file_id', d.file_id).select('id');
    if (u?.error) { log('live_update'); continue; }
    if (patch.file_name) out.renamed++; else out.updated++;
  }

  // 7) 휴지통. 폴더 먼저, 그 안에 든 자료는 폴더와 함께 숨으므로 따로 넣지 않는다.
  const goneFolders = uniq([...state.gone.folders.filter(id => !alive(byId.get(id))),
    ...changes.filter(c => !alive(c) && pairOf.has(c.id) && !c.file?.appProperties?.[SYNC_TRASH]).map(c => c.id)])
    .filter(id => pairOf.has(id) && !state.trashed[pairOf.get(id)]); // 앱에서 되살린 폴더(드라이브는 맞추기가 꺼내는 중)는 다시 넣지 않는다
  const inTrash = f => { const c = byId.get(f), p = parentOf(c?.file); return !c || c.gone || known.has(p) || gonePairs.has(p); };
  const goneDocs = live.filter(d => (lost.includes(d.file_id) || waiting.includes(d.file_id)) && !state.trashed[d.id] && (inTrash(d.file_id) || ctx.fromDrive(d)));
  const kids = new Map();
  for (const f of rows) { if (!kids.has(f.parent_id)) kids.set(f.parent_id, []); kids.get(f.parent_id).push(f.id); }
  const tops = goneFolders.map(id => pairOf.get(id)), sub = new Set();
  for (const q = [...tops]; q.length;) { const x = q.pop(); if (sub.has(x)) continue; sub.add(x); q.push(...(kids.get(x) || [])); }
  if (goneDocs.length || sub.size) {
    // 이번에 자리를 따라 옮겨졌을 수 있으니 지금 폴더를 다시 읽는다.
    const spot = new Map((await chunks(goneDocs.map(d => d.id), part => db.from('app_library_folder_items').select('document_id,folder_id').eq('workspace_id', workspaceId).in('document_id', part), 'live_items')).map(i => [i.document_id, i.folder_id]));
    const loose = goneDocs.filter(d => !sub.has(spot.get(d.id)));
    const inside = sub.size ? await chunks([...sub], part => db.from('app_library_folder_items').select('document_id').eq('workspace_id', workspaceId).in('folder_id', part), 'live_inside') : [];
    const n = loose.length + inside.length + tops.length;
    const count = await admin.from('app_documents').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId).is('deleted_at', null);
    const total = count?.error || !Number.isSafeInteger(count?.count) ? 0 : count.count;
    if (!done || (!confirm && tooMany(n, total))) {
      state.gone = { docs: uniq(loose.map(d => d.file_id)), folders: goneFolders };
      out.held = done ? n : 0;
    } else {
      const at = new Date(ctx.now()).toISOString();
      const root = tops.filter(id => { for (let p = rowOf.get(id)?.parent_id; p; p = rowOf.get(p)?.parent_id) if (tops.includes(p)) return false; return true; });
      for (const id of root) {
        // 폴더 지우기 = 휴지통(DB 트리거). 앱에서 [폴더 지우기]를 누를 때와 같은 길.
        const x = await db.from('app_library_folders').delete().eq('id', id).eq('workspace_id', workspaceId);
        if (x?.error) { log('live_folder_trash'); out.hold = true; continue; }
        state.trashed[id] = at; out.trashed++;
      }
      for (let i = 0; i < loose.length; i += CHUNK) {
        const ids = loose.slice(i, i + CHUNK).map(d => d.id);
        const u = await admin.from('app_documents').update({ deleted_at: at }).in('id', ids).eq('workspace_id', workspaceId).is('deleted_at', null).select('id,deleted_at');
        if (u?.error || !Array.isArray(u?.data)) { log('live_trash'); out.hold = true; continue; }
        for (const d of u.data) state.trashed[d.id] = d.deleted_at;
        out.trashed += u.data.length;
        // 이미 내준 내려받기 열쇠도 거둔다(document-actions trashDocuments와 같게, 실패해도 휴지통은 그대로).
        await admin.from('app_drive_download_tokens').delete().in('document_id', ids);
      }
      state.gone = { docs: [], folders: [] };
    }
  } else state.gone = { docs: [], folders: [] };
  state.held = out.held;

  // 되살아나 다시 보이는 폴더의 기록은 드라이브에서도 살아 있을 때 지운다.
  for (const f of rows) if (state.trashed[f.id] && !tops.includes(f.id) && (!byId.has(f.drive_folder_id) || alive(byId.get(f.drive_folder_id)))) delete state.trashed[f.id];
  return out;
}

/** 드라이브를 따라 휴지통에 넣었던 자료를 앱에서 되살렸으면 드라이브 원본도 휴지통에서 꺼낸다. 답: 꺼낸 수. */
export async function untrashRestored(ctx, state) {
  const ids = Object.keys(state.trashed);
  let n = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await ctx.admin.from('app_documents').select('id,file_id').eq('workspace_id', ctx.workspaceId).in('id', ids.slice(i, i + CHUNK)).is('deleted_at', null);
    if (error || !Array.isArray(data)) { ctx.log('live_restored'); return n; }
    for (const d of data) {
      const w = await ctx.write(d.file_id, { trashed: false });
      if (w === false) continue; // 잠깐 실패 → 다음에
      delete state.trashed[d.id]; n++;
    }
  }
  return n;
}
