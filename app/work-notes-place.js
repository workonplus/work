// WORKNOTE PR-4(요청 4393, 설계 docs/design/work-notes-library.md 4절 (나), 사용자 결정 2026-12-14 질문 2 — 기록 칸은 그대로, 업무 자료 칸에도):
// 조직·사업영역 상세의 '업무 자료' 칸에 그 조직·영역의 업무 메모 노트를 파일과 함께 보인다.
//  - 조직: 업무 메모 아래 노트 중 ⓐ 그 조직에 확정 연결(app_record_links.organization_id, status confirmed)된 노트
//          + ⓑ 그 조직 짝 업무 자료 폴더(app_library_folders.organization_id)와 그 아래 폴더의 거울 안 노트(겹치면 하나).
//  - 사업영역: 업무 메모 아래 노트 중 그 영역(과 하위 영역)에 확정 연결된 노트.
// 읽기는 업무 자료 목록과 같은 readWorkNotes(본문 제외), 잠근 폴더 노트는 feature-lock.js noteHidden 한 곳으로 가린다. 표시가 없으면(적용 전) 노트 없음.
// 줄 동작은 업무 자료 노트 줄과 같은 부품(library-notes.js openWorkNote·viewWorkNote·trashWorkNote), 연결 해제는 기록 칸과 같은 disconnectWithUndo.
// 그리기는 각 상세 화면의 자료 칸 그리기 주인이 한다(이 파일은 읽기·줄 HTML·섞기·누르기 처리만).
import * as lock from './feature-lock.js';
import {readWorkNotes, openWorkNote, viewWorkNote, trashWorkNote, NOTE_TAG, NOTE_VIEW_LABEL} from './library-notes.js';
import {noteLibraryFolder, noteRow, noteRowDate} from './library-notes-model.mjs';
import {readLibraryFolders} from './library-folder-data.js';
import {MENU_WORDS} from './menu-words.mjs';
import {menuItemsHtml} from './file-actions.js';
import {word} from './brand/brand.mjs';

const enc = encodeURIComponent;
const PAGE = 1000;
async function pages(api, path) {
  const out = [];
  for (let off = 0; ; off += PAGE) {
    const got = await api(`${path}&limit=${PAGE}&offset=${off}`);
    if (!Array.isArray(got)) throw new Error('읽지 못했어요.');
    out.push(...got);
    if (got.length < PAGE) return out;
  }
}

// 조직 또는 사업영역(들)의 업무 노트 줄. 반환: [{id, note:true, title, updated_at, ..., linkId(조직 확정 연결 줄 id, 없으면 null)}](고친 날 최신 먼저).
export async function readPlaceWorkNotes(api, workspace, {organizationId = null, projectIds = []} = {}) {
  if (!workspace || (!organizationId && !projectIds.length)) return [];
  const ws = enc(workspace);
  const [work] = await Promise.all([readWorkNotes(api, workspace), lock.ready().catch(() => null)]);
  if (!work.mirror.on || !work.notes.length) return [];
  const linkPath = organizationId ? `organization_id=eq.${enc(organizationId)}` : `project_id=in.(${projectIds.map(enc).join(',')})`;
  const [links, libFolders, pairs] = await Promise.all([
    pages(api, `/rest/v1/app_record_links?workspace_id=eq.${ws}&${linkPath}&status=eq.confirmed&note_id=not.is.null&select=id,note_id&order=id.asc`),
    organizationId ? readLibraryFolders(api, workspace) : [],
    organizationId ? api(`/rest/v1/app_library_folders?workspace_id=eq.${ws}&organization_id=eq.${enc(organizationId)}&select=id`).catch(() => []) : [],
  ]);
  const linkOf = new Map();
  for (const l of links) if (l?.note_id && !linkOf.has(l.note_id)) linkOf.set(l.note_id, l.id);
  // ⓑ 조직 짝 폴더와 그 아래 폴더(휴지통 폴더는 읽기에 없음).
  const under = new Set((Array.isArray(pairs) ? pairs : []).map(f => f.id));
  for (let grew = true; grew;) { grew = false; for (const f of libFolders || []) if (f.parent_id && under.has(f.parent_id) && !under.has(f.id)) { under.add(f.id); grew = true; } }
  const live = new Set((libFolders || []).map(f => f.id));
  const out = [];
  for (const n of work.notes) {
    if (lock.noteHidden(n)) continue;
    const lib = noteLibraryFolder(n, work.mirror);
    if (lib === undefined) continue;
    if (organizationId && lib && !live.has(lib)) continue;
    const linked = linkOf.has(n.id), inPair = !!lib && under.has(lib);
    if (!linked && !inPair) continue;
    out.push({...noteRow(n, lib), linkId: organizationId && linked ? linkOf.get(n.id) : null});
  }
  return out.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

// 파일과 노트를 날짜로 섞기: 파일은 서버가 준 차례 그대로(자료 날짜 최신 → 날짜 없는 것), 노트(고친 날 최신 먼저)를 그 사이 날짜 자리에 끼운다
// (같은 날이면 파일 먼저, 날짜 없는 파일보다는 노트가 먼저). '최근 5개 + 전체 N개'가 이 순서로 센다.
export function mixByDate(docs, notes) {
  const out = [], ns = [...(notes || [])].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  let j = 0;
  for (const d of docs || []) {
    const key = String(d.document_date || '').slice(0, 10);
    while (j < ns.length && String(ns[j].updated_at).slice(0, 10) > key) out.push(ns[j++]);
    out.push(d);
  }
  while (j < ns.length) out.push(ns[j++]);
  return out;
}

// 노트 줄 HTML(상세 화면 자료 줄 틀을 그대로: cls = {row, main, more, panel}). unlink: 조직 연결 해제를 둘지(조직 상세의 확정 연결 노트만).
export function placeNoteRowHtml(d, esc, cls, {unlink = false} = {}) {
  const id = esc(d.id), title = esc(d.title), date = noteRowDate(d.updated_at);
  // 줄 본문은 파일 줄처럼 누르면 여는 칸(키보드 Enter·Space도 같음, bindPlaceNotes).
  // ⋯ 칸 단추는 파일 줄 ⋯와 같은 공용 단추 부품(file-actions.js menuItemsHtml) — 그 화면 메뉴 칸 모양 그대로, 차례 [열기·노트에서 보기·연결 해제] ─ [삭제].
  const act = (a, extra = '') => `data-wn-act="${a}" data-wn-id="${id}"${extra}`;
  const side = [[act('open'), MENU_WORDS.open], [act('view'), NOTE_VIEW_LABEL], ...(unlink ? [[act('unlink', ` data-wn-link="${esc(d.linkId)}"`), MENU_WORDS.unlink, `${d.title} ${word('조직 연결 해제')}`]] : [])];
  return `<div class="${cls.row} wn-row" data-wn-note="${id}"><div class="${cls.main}" role="button" tabindex="0" data-wn-open="${id}"><b>${title}</b><small><span class="wn-tag">${NOTE_TAG}</span>${date ? ' ' + esc(date) : ''}</small></div>`
    + `<details class="${cls.more}"><summary class="icon-btn" aria-label="노트 관리: ${title}"><span class="more-dots" aria-hidden="true">⋯</span></summary><div class="${cls.panel}" role="group" aria-label="노트 관리">`
    + menuItemsHtml({name: '', mime: ''}, {side, del: act('delete')})
    + `</div></details></div>`;
}

// 누르기 처리(상세 화면 하나에 한 번). refresh(): 자료 칸을 다시 읽어 그림. unlinkName(): 연결 해제 확인에 쓸 조직 이름. organizationId(): 지금 조직.
export function bindPlaceNotes(root, {rt = globalThis.window?.KPTURuntime, refresh, unlinkName = () => '', organizationId = () => null}) {
  if (!root || root.dataset.wnBound) return;
  root.dataset.wnBound = '1';
  root.addEventListener('keydown', e => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.matches?.('[data-wn-open]') || !root.contains(e.target)) return;
    e.preventDefault(); void openWorkNote(e.target.dataset.wnOpen, {rt, onMissing: refresh, onSavedLate: refresh, onClose: ({saved} = {}) => { if (saved) void refresh(); }});
  });
  root.addEventListener('click', async e => {
    const open = e.target.closest?.('[data-wn-open]');
    if (open && root.contains(open)) { e.preventDefault(); void openWorkNote(open.dataset.wnOpen, {rt, onMissing: refresh, onSavedLate: refresh, onClose: ({saved} = {}) => { if (saved) void refresh(); }}); return; }
    const b = e.target.closest?.('[data-wn-act]');
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    const id = b.dataset.wnId, act = b.dataset.wnAct, menu = b.closest('details');
    if (menu) menu.open = false;
    if (act === 'open') void openWorkNote(id, {rt, onMissing: refresh, onSavedLate: refresh, onClose: ({saved} = {}) => { if (saved) void refresh(); }});
    else if (act === 'view') void viewWorkNote(id, rt);
    else if (act === 'delete') { if (await trashWorkNote(id, rt)) void refresh(); }
    else if (act === 'unlink') {
      const org = organizationId(), linkId = b.dataset.wnLink;
      if (!org || !linkId) return;
      const {disconnectWithUndo} = await import('./basket-record-delete.js');
      const r = await disconnectWithUndo({id: linkId, note_id: id, organization_id: org}, {name: unlinkName(), rt, anchor: menu?.querySelector('summary') || b, onRestored: () => void refresh()});
      if (r?.status && r.status !== 'cancelled') void refresh();
    }
  });
}
