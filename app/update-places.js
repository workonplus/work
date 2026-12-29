// BASKET-업데이트통합: where an "업데이트" goes, in one place for the home input and the shared write window (update-window.js).
// No place → a basket note (미분류); an organization → that organization's record; a project (사업영역) → a basket update linked to it.
// MTG-프로젝트합치기 3단계: 프로젝트 진행 기록은 더 쓰지 않는다(기록은 사업 보고 한 곳). 사업영역을 고르면 바구니 [연결하기]와 같은
// 연결 줄로 남고(결정 ⑦: 주간보고 ②에 그대로), 지난 진행 기록 표·데이터는 그대로 둔다.
// Every save is an existing owner-RLS path (createNote, saveOrganizationUpdate, app_basket_confirm_links); nothing new is written here.
// UPD-여러곳고르기: several places can be chosen at once (an array; empty is the basket). Two or more → one basket update linked
// to every chosen place through the basket's own [연결하기] path (app_basket_confirm_links: owner RLS, INVOKER, 1~20 places, all
// or none), so the update is one original shown in each place's records, as a linked basket update already is.
import { createNote, readBasketNote } from './basket-data.js';
import { uploadBatch, validateBatch, sendFilesBehind, updateFileLine, readNewPhotos } from './basket-upload.js';
import { basketOcrFor } from './basket-ocr-runtime.js';
import { putFilesIntoTargets } from './basket-file-docs.js';
import { saveOrganizationUpdate } from './quick-save.js';
import { projectRows } from './choice-sheet.js';
import { areaTree, areaListHtml, orgListHtml, openKeysFor, ensureStyles, orgWriteIn, orgWriteInHtml, bindOrgWriteIn } from './area-org-picker.js';
import { orgWriteInFor } from './feed-link.js';
import { confirmLinks, LINK_ORIGIN } from './basket-classification.js';
import { announceRecordSaved, basketDetail } from './record-saved.js';
import { pickMyOrganizations } from './my-organizations.js';
import { fallbackFileLine } from './record-file-line.mjs';
import {word} from './brand/brand.mjs';

// place: null (basket) | {kind:'organization'|'project', id}
// ORG-참고묶음삭제(S71-22, 2026-11-26 사용자 "참고 묶음 기능 삭제 안씀"): 참고 묶음은 이 창에서 고르지 않는다(이미 붙은 연결은 DB에 그대로).
export const BASKET = null;
export const placeValue = place => !place ? 'basket' : place.kind === 'project' ? 'project:' + place.id : place.id;
export function placeFromValue(value) {
  if (!value || value === 'basket') return BASKET;
  if (value.startsWith('project:')) return {kind:'project', id:value.slice(8)};
  return {kind:'organization', id:value};
}
export const samePlace = (a, b) => placeValue(a) === placeValue(b);
export const PLACE_LIMIT = 20; // app_basket_confirm_links takes 1~20 places
// A list of chosen places (no basket value, no repeats) from any mix of values, places and null.
export function placeList(chosen) {
  const out = [];
  for (const item of Array.isArray(chosen) ? chosen : chosen ? [chosen] : []) {
    const place = typeof item === 'string' ? placeFromValue(item) : item;
    if (place && !out.some(p => samePlace(p, place))) out.push({kind:place.kind, id:place.id});
  }
  return out;
}
export const samePlaces = (a, b) => { const x = placeList(a), y = placeList(b); return x.length === y.length && x.every((p, i) => samePlace(p, y[i])); };
// Pending choice of the 기록할 곳 sheet: [바구니(미분류)] and the other places never go together; a press toggles.
// Returns the next list, or null when it would pass the limit.
export function togglePlace(chosen, value) {
  const list = placeList(chosen);
  if (!value || value === 'basket') return [];
  const place = placeFromValue(value), at = list.findIndex(p => samePlace(p, place));
  if (at >= 0) return list.filter((_, i) => i !== at);
  return list.length >= PLACE_LIMIT ? null : [...list, place];
}
export const choiceCountText = chosen => { const n = placeList(chosen).length; return n ? `${n}곳 선택됨` : '잊지 말기(미분류) 선택됨'; };

// 공용 사업영역 목록(project-catalog.js)을 줄 목록 [{project, depth, path}]으로(path = "1단 › 2단", 3단 줄 찾기에 쓴다). activeOnly면 활성만.
// 읽을 곳 목록(readPlaces)과 사업 보고 표·사업영역 칩(report-places-sheet.js loadReportTree)이 같은 이 한 곳에서 만든다.
export function placeProjects(ps, activeOnly = true) {
  const trail = [], rows = window.KPTUProjectCatalog.tree(ps).map(x => { trail.length = x.depth; const path = trail.join(' › '); trail.push(x.project.name || word('이름 없는 사업영역')); return {...x, path}; });
  return activeOnly ? rows.filter(x => x.project.status === 'active') : rows;
}
// sources: {projects(), orgs(), assignments()} — the home passes its shared reads; the write window reads them itself.
// Returns {projects:[tree rows of active projects], orgs:{recent, groups}} with the three most recent organizations first.
export async function readPlaces(sources, {rt = window.KPTURuntime, isCurrent = () => true} = {}) {
  const [ps, os, as] = await Promise.all([sources.projects(), sources.orgs(), sources.assignments()]);
  if (!isCurrent()) return null;
  const ctx = rt.context.read(), order = window.KPTUOrganizationOrder;
  // ORG-고르기통일: my organizations only (my-organizations.js); no assignment still offers none here, as before.
  const eligible = order.forPicker(pickMyOrganizations(os, as, {whenNone: 'none'}));
  const recent = [], recentIds = new Set(), eligibleIds = new Set(eligible.map(o => o.id));
  // Page older records until three distinct organizations are found; one busy organization must not hide the others.
  for (let offset = 0; eligible.length && recentIds.size < Math.min(3, eligible.length); offset += 100) {
    const rows = await rt.api(`/rest/v1/app_suborganization_updates?created_by=eq.${encodeURIComponent(ctx.user.id)}&organization_id=in.(${eligible.map(o => encodeURIComponent(o.id)).join(',')})&select=organization_id,occurred_at&order=occurred_at.desc,id.desc&limit=100&offset=${offset}`);
    if (!isCurrent()) return null;
    recent.push(...rows); rows.forEach(r => { if (eligibleIds.has(r.organization_id)) recentIds.add(r.organization_id); });
    if (rows.length < 100) break;
  }
  if (!isCurrent()) return null;
  // PRJ-3단: each row also carries its parents' names ("1단 › 2단"), shown on third-level rows while searching (choice-sheet.js).
  const projects = placeProjects(ps, false);
  // S61-52: orgs.all = 이 작업공간의 활동 중인 조직 전체 — [직접 쓰기]가 새로 만들기 전에 비슷한 이름을 찾는 데만 쓴다(중복 방지).
  const orgs = order.withRecent(eligible, recent.map(r => r.organization_id), 3);
  orgs.all = (Array.isArray(os) ? os : []).filter(o => o?.id && o.active !== false);
  return {projects: projects.filter(x => x.project.status === 'active'), orgs};
}
// A place that is no longer offered (organization unassigned, project archived) falls back to the basket.
export function keepPlace(places, place) {
  if (!place || !places) return place;
  if (place.kind === 'project') return places.projects.some(x => x.project.id === place.id) ? place : BASKET;
  return places.orgs.groups.flat().some(o => o.id === place.id) ? place : BASKET;
}
export const keepPlaces = (places, chosen) => placeList(chosen).filter(place => keepPlace(places, place));
export function placeName(places, place) {
  if (!place) return '';
  if (place.kind === 'project') return places?.projects.find(x => x.project.id === place.id)?.project.name || '';
  return places?.orgs.groups.flat().find(o => o.id === place.id)?.name || '';
}
// UPD-여러곳고르기 ⑥: what the input's button says — one place by its name, more as "첫 곳 이름 외 N" (in the order picked).
export function placesLabel(places, chosen, fallback = () => '') {
  const list = placeList(chosen); if (!list.length) return '';
  const first = placeName(places, list[0]) || fallback(list[0]) || '선택한 곳';
  return list.length > 1 ? `${first} 외 ${list.length - 1}` : first;
}
// UI-기록할곳되돌리기: after an update is added to an organization or a project, the input goes back to the basket; the place
// just used stays on the 최근 line (first, after [바구니(미분류)]) until the page reloads or the signed-in user changes. Memory only.
// UPD-여러곳고르기: every place of a save stays there, in the order picked.
let lastUsed = null;
const viewer = () => window.KPTURuntime?.context?.read?.()?.user?.id || '';
export function rememberPlace(chosen) { const list = placeList(chosen); if (list.length) lastUsed = {owner:viewer(), places:list}; }
function usedPlaces(places) {
  if (!lastUsed || lastUsed.owner !== viewer() || !places) return [];
  return keepPlaces(places, lastUsed.places);
}
// The 기록할 곳 sheet: [바구니(미분류)] then the recent places on one line, all organizations by group, then projects.
// UI-고르기창개선: the projects are one per line with a small check box; the search box above filters both (the recent line steps
// aside while searching, its chips are also below). UPD-여러곳고르기 ①: the organizations look the same: each group's name is a small
// heading and its organizations follow one per line with a check box. Many may be chosen; the sheet marks them (choice-sheet.js multi).
// UI-기록할곳창PC: the organizations and the projects are each one column block (data-sheet-col); on a wide PC (761px~) the sheet
// sets them side by side under the 최근 line (choice-sheet.js wide, choice-sheet.css). Phones and middle widths keep them stacked.
export function placeSheetHtml(places, chosen, esc, {basket: withBasket = true, writeIn = null} = {}) {
  const list = placeList(chosen), picked = value => value === 'basket' ? !list.length : list.some(p => placeValue(p) === value);
  const chip = (value, name) => `<button type="button" class="ds-chip home-choice-chip" data-sheet-value="${esc(value)}" aria-pressed="${picked(value)}">${esc(name)}</button>`;
  const basket = `<span data-sheet-basket class="home-choice-inline">${chip('basket', '잊지 말기(미분류)')}</span>`;
  const orgs = places?.orgs || {recent:[], groups:[]}, projects = places?.projects || [];
  const used = usedPlaces(places), usedIds = new Set(used.filter(p => p.kind === 'organization').map(p => p.id));
  const all = orgs.groups.flat();
  const recent = [...used.map(p => p.kind !== 'organization' ? chip(placeValue(p), placeName(places, p)) : chip(p.id, all.find(o => o.id === p.id)?.name || '')),
    ...orgs.recent.filter(o => !usedIds.has(o.id)).slice(0, Math.max(0, Math.max(3, orgs.recent.length) - usedIds.size)).map(o => chip(o.id, o.name))];
  // MTG-사업보고 6단계: 사업 보고의 [연결할 곳]은 바구니(미분류)가 없는 같은 창이다({basket:false}). 최근 줄은 고를 곳이 있을 때만.
  const recentBlock = withBasket || recent.length ? `<div data-sheet-recent-block data-sheet-hide-on-search><p class="home-choice-label">최근</p><div class="home-choice-group home-choice-group-plain">${withBasket ? basket : ''}<span data-sheet-recent class="home-choice-inline">${recent.join('')}</span></div></div>` : '';
  // S52-01 ② UI-사업영역조직고르기창: 담당조직·사업영역은 모든 화면과 같은 접는 목록(area-org-picker.js) — 큰 묶음만 보이고
  // 꺾쇠로 하위를 펼친다(고른 것이 든 묶음은 처음부터 펼침, 찾는 동안은 맞는 하위가 모두 보임). 값('project:<id>'·'<조직 id>')은 그대로.
  ensureStyles();
  const order = window.KPTUOrganizationOrder, tree = areaTree(projects.map(x => ({key:'project:' + x.project.id, name:x.project.name, depth:x.depth})));
  const groups = (orgs.groups || []).map(g => g.map(o => ({key:o.id, name:o.name || word('이름 없는 조직'), group:order?.groupName?.(o) || ''})));
  const open = openKeysFor(tree, groups, [...list.map(placeValue)]), pressed = picked;
  const projectCol = projects.length ? word`<div class="home-choice-col" data-sheet-col="projects"><p class="home-choice-label" data-sheet-label-of="projects">사업영역</p><div class="aop-list" data-sheet-projects data-sheet-part="projects">${areaListHtml(tree, {open, pressed})}</div></div>` : '';
  return `${recentBlock}${orgColumnHtml(places, open, pressed, writeIn)}${projectCol}`;
}
// 담당조직 칸: 접는 조직 목록 + (writeIn이 있으면) 맨 아래 [직접 쓰기](S61-52, 다른 조직 고르기 창과 같은 부품).
function orgColumnHtml(places, open, pressed, writeIn) {
  const order = window.KPTUOrganizationOrder;
  const groups = (places?.orgs?.groups || []).map(g => g.map(o => ({key:o.id, name:o.name || word('이름 없는 조직'), group:order?.groupName?.(o) || ''})));
  return word`<div class="home-choice-col" data-sheet-col="orgs"><p class="home-choice-label" data-sheet-label-of="all">담당조직</p><div class="aop-list" data-sheet-all data-sheet-part="all">${orgListHtml(groups, {open, pressed})}</div>${orgWriteInHtml(writeIn, pressed)}</div>`;
}
// S61-52(CALL-상대표시정리 ④): '기록할 곳'·[연결할 곳] 창의 [직접 쓰기] 칸 상태. 창을 그릴 때(render)마다 새로 만든다. 고를 담당조직이
// 하나도 없는 사람(담당을 정하지 않아 이 창이 조직을 내놓지 않는 경우)에게는 없다 — 만든 조직이 다음에 이 창에 보이지 않기 때문이다.
// 값은 이 창의 값 모양(조직 id 그대로), 만들기는 feed-link.js orgWriteInFor(담당조직 추가와 같은 서버 경로) 한 곳.
export function placeWriteIn(places) {
  if (!places?.orgs?.groups?.flat().length) return null;
  return orgWriteIn(orgWriteInFor({orgs:() => places.orgs.all || (places.orgs.all = []), key:id => id}));
}
// 새로 만들었거나 비슷한 이름 줄로 고른 조직이 이 창 목록에 없으면 더한다(같은 묶음 순서로). places.orgs를 그 자리에서 바꿔
// 같은 목록을 쓰는 화면(홈 입력칸 등)도 이름표를 그릴 수 있게 한다.
export function addPlaceOrg(places, org) {
  const orgs = places?.orgs;
  if (!orgs || !org?.id || orgs.groups.flat().some(o => o.id === org.id)) return;
  const order = window.KPTUOrganizationOrder, flat = [...orgs.groups.flat(), {...org, active:true}];
  const next = order?.withRecent ? order.withRecent(order.forPicker ? order.forPicker(flat, [org.id]) : flat, orgs.recent.map(o => o.id), 3) : {recent:orgs.recent, groups:[...orgs.groups, [org]]};
  orgs.groups = next.groups; orgs.recent = next.recent;
}
// 고르기 창(choice-sheet.js 하나)에 [직접 쓰기]를 한 번 붙인다. get() → 지금 열린 창의 {places, writeIn, toggle(value)} | null.
// 새 조직은 목록에 더하고 고른 것(눌림)으로 한다. 창 전체를 다시 그리지 않고 담당조직 칸만 바꾼 뒤 눌림 표시(sheet.sync)와
// 찾기·자리(찾기 칸 input)를 다시 맞춘다 — 다시 그리면 창이 그동안 고른 것을 처음 값으로 되돌리기 때문이다.
export function bindPlaceWriteIn(sheet, sheetId, get) {
  const box = document.getElementById(sheetId);
  if (!box) return;
  const repaint = (g, focus) => {
    const col = box.querySelector('[data-sheet-col="orgs"]'); if (!col) return;
    const open = new Set([...col.querySelectorAll('.aop-group.is-open')].map(n => n.dataset.aopGroup));
    const tmp = document.createElement('div'); tmp.innerHTML = orgColumnHtml(g.places, open, () => false, g.writeIn);
    col.replaceWith(tmp.firstElementChild);
    sheet.sync(); box.querySelector('[data-sheet-search]')?.dispatchEvent(new Event('input'));
    box.querySelector(focus)?.focus({preventScroll:true});
  };
  bindOrgWriteIn(box, () => {
    const g = get(); if (!g?.writeIn) return null;
    return {writeIn:g.writeIn, repaint:focus => repaint(g, focus),
      made:made => { addPlaceOrg(g.places, made.org); g.toggle(made.key); repaint(g, '[data-aop-create-input]'); },
      picked:x => { addPlaceOrg(g.places, x.org); repaint(g, `[data-sheet-col="orgs"] [data-sheet-value="${CSS.escape(x.key)}"]`); }};
  });
}
export { projectRows };
// Text-only save of one update. owner is the signed-in user (the record's created_by/author_id, checked again by RLS).
// chosen: one place, null, or a list. None → a basket note; one → that place's own record (unchanged); two or more → one basket
// note linked to every place at once (app_basket_confirm_links, the basket [연결하기] path; the database refuses all or none).
// When the links are refused the note stays in the basket (nothing is lost or doubled): {note, linkError} says so to the caller.
// ED③ 업데이트·기록: doc (optional) is the new editor's saved form. It goes onto the basket note (no place, or two or more places) and,
// with one organization, onto that record with its letters in the same insert (ED③ 기록, 설계 11.4 순서 5).
export async function saveUpdate({place, places, text, owner, doc = null}, rt = window.KPTURuntime) {
  const list = placeList(places ?? place);
  if (!list.length) return createNote({raw_text:text, ...(doc ? {doc} : {})}, rt);
  // MTG-프로젝트합치기 3단계: one project (사업영역) alone goes the basket-update-and-link way below (no new progress record).
  if (list.length === 1 && list[0].kind === 'organization') {
    const [one] = list;
    return saveOrganizationUpdate({organization_id:one.id, raw_text:text.trim(), created_by:owner, doc}, rt);
  }
  if (list.length > PLACE_LIMIT) throw new Error(`한 번에 ${PLACE_LIMIT}곳까지 선택할 수 있어요.`);
  return saveLetters({list, text, doc}, rt);
}
// The letters (and the saved form) as one basket update, linked to every place in list (none: it stays in the basket, 미분류).
// A refused link leaves the update in the basket ({note, linkError}); a failed letters save throws.
// BIZ-저장먼저닫기 2차(S59-10): an update with files saves this first too (saveUpdateFilesBehind) — the files follow behind.
async function saveLetters({list, text, doc}, rt) {
  const note = await createNote({raw_text:text, ...(doc ? {doc} : {})}, rt);
  let linkError = '';
  if (list.length) {
    try {
      const result = await confirmLinks(note.id, note.updated_at, list.map(p => ({kind:p.kind, target_id:p.id, reason:MULTI_REASON, origin:LINK_ORIGIN.RECORD_INPUT})), rt);
      if (result?.ok !== true) linkError = result?.error || 'UNKNOWN';
    } catch (error) { linkError = error?.message || 'UNKNOWN'; }
  }
  window.dispatchEvent(new CustomEvent('kptu:basket-note-created'));
  if (!list.length) return {note, linkError};
  if (!linkError) window.dispatchEvent(new CustomEvent('kptu:basket-links-changed'));
  if (!linkError) announceRecordSaved(basketDetail(note, list)); // MTG-기록겹침거르기: 연결이 모두 끝난 뒤에만 비슷한 사업 보고를 확인한다
  return {note, linkError};
}
// 사업을 골라도 사업 기록 한 줄은 저절로 생기지 않는다(2026-12-29 사용자 결정, 요청 5412번): 업데이트와 그 사업 연결만 남는다.
// ORG-기록첨부표시이름 ①(S61-6): 여기서 만든 연결은 모두 기록할 곳을 고르고 바로 올린 것이라 origin 'record_input'(목록은 일반 기록처럼 날짜만).
export const MULTI_REASON = '직접 연결'; // the same reason as the basket [연결하기] (basket-manual-link.js)
export const linkFailText = '글은 잊지 말기에 저장했지만 선택한 곳에 연결하지 못했어요. 잊지 말기에서 [연결하기]로 다시 연결해 주세요.';
// ED③ 기록: the most letters a record may hold at these places. MTG-프로젝트합치기 3단계: no place takes a one-line progress record any more.
export const textLimitFor = () => 20000;
export const fileFailText = '파일은 잊지 말기에 저장했지만 선택한 곳 자료로 넣지 못했어요. 잊지 말기에서 [연결하기]로 다시 넣어 주세요.';
// BUG-업데이트첨부연결: an update with files and one or more chosen places gives the same result as saving it in the basket and
// then using the basket's [연결하기] / [자료로 넣기] on it — through those same paths, nothing new on the server:
// ① with text, the letters (and the saved form) are saved as one basket update and linked to every chosen place first (saveLetters:
//    app_basket_confirm_links, owner RLS, all or none), so it is one original shown in each place's records with its files;
// ② the files go up to that update (uploadBatch → basket-files with note_id, photo text reading included); files only (no text): the
//    first file makes the update, as before, and makes no organization or project record, as [자료로 넣기];
// ③ the files become the first chosen project's and the first chosen organization's documents (putFilesIntoTargets:
//    document-actions register-basket-attachment + the owner-RLS app_documents update). A document belongs to one project and
//    one organization, so further places of the same kind show the files through the linked update only.
// A refused link or filing leaves the update (and files) saved in the basket; {linkError, filed} says which, never a retry.
// ORG-기록첨부(S50-22): fileRecord (true) is given only by the organization/project record input (record-attach.js).
// With it, files without letters still make the record: one line made from the files themselves ('그림 1장 · 이름', record-file-line.mjs)
// goes in as that link's summary, which [요약 수정]·[요약 만들기] changes later. RECATT-A(요청 4422번, 사용자 결정 "AI 한줄요약은 내가 요청할 때만"):
// saving never asks the server AI for a line. Without it (home, basket, update window opened elsewhere) nothing changes.
// saveUpdateWithFiles waits for all of it (the 기록 표 drop queue, which is itself behind the screen); the save buttons use
// saveUpdateFilesBehind below (BIZ-저장먼저닫기 2차): ① waited, ②③ behind.
function filesPlan({places, text, batch, fileRecord, basket = false}) {
  const list = placeList(places);
  if (!basket && !list.length) throw new Error('기록할 곳을 선택해 주세요.');
  if (list.length > PLACE_LIMIT) throw new Error(`한 번에 ${PLACE_LIMIT}곳까지 선택할 수 있어요.`);
  const lettered = !!String(text || '').trim();
  const picked = !lettered && fileRecord === true && list.some(p => p.kind === 'project' || p.kind === 'organization') ? batch.entries.filter(e => e.kind !== 'success' && e.file).map(e => e.file) : [];
  return {list, lettered, picked};
}
const filesLine = ({picked}) => picked.length ? fallbackFileLine(picked) : '';
// ②③ after the upload. link: files only, not linked yet — linked with that line (filesLine); without a line it stays unlinked.
// files: the update's files to put into documents (a retry passes only the ones not put in yet). Another account by now: nothing (stale).
async function placeFiles({noteId, list, link, line, files, sameOwner}, rt) {
  const linkTo = link && line ? list : [];
  let note = null, linkError = '', filed = null;
  if (linkTo.length) { try { note = await readBasketNote(noteId, rt); } catch { note = null; } }
  if (!sameOwner()) return {note:{id:noteId}, linkError:'STALE', filed:null, stale:true};
  if (linkTo.length) {
    if (!note) linkError = 'NOTE_MISSING';
    else {
      try {
        const result = await confirmLinks(noteId, note.updated_at, linkTo.map(p => ({kind:p.kind, target_id:p.id, reason:MULTI_REASON, origin:LINK_ORIGIN.RECORD_INPUT, summary:line})), rt);
        if (result?.ok !== true) linkError = result?.error || 'UNKNOWN';
      } catch (error) { linkError = error?.message || 'UNKNOWN'; }
      if (!linkError) { window.dispatchEvent(new CustomEvent('kptu:basket-links-changed')); announceRecordSaved(basketDetail(note, linkTo)); }
    }
  }
  const project = list.find(p => p.kind === 'project') || null, organization = list.find(p => p.kind === 'organization') || null;
  // Files go into a project's or an organization's documents only.
  if (sameOwner() && files.length && (project || organization)) {
    try { filed = await putFilesIntoTargets({noteId, files, projectId:project?.id || null, organizationId:organization?.id || null, rt, expectedSessionEpoch:rt.session.epoch(), isCurrent:sameOwner}); }
    catch { filed = {ok:false, kind:'unknown', message:''}; }
    // ORG-기록자료폴더: 조직 기록에 붙여 새로 자료가 된 파일은 자료실 '모으는 폴더 › 그 조직 폴더'로(이미 있던 자료는 옮기지 않음, org-files-folder.js).
    const made = organization && filed?.docs ? [...filed.docs.values()].filter(d => d.created).map(d => d.id) : [];
    if (made.length && sameOwner()) void import('./org-files-folder.js').then(m => m.fileIntoOrgFolder({docIds:made, org:{id:organization.id}, rt})).catch(() => {});
  }
  return {note:note || {id:noteId}, linkError, filed};
}
export async function saveUpdateWithFiles({places, text, batch, doc = null, isCurrent = () => true, sameOwner = () => true, ocr, onChange, onOcrChange, fileRecord = false}, rt = window.KPTURuntime) {
  const plan = filesPlan({places, text, batch, fileRecord});
  validateBatch(batch);
  let note = null, linkError = '';
  if (plan.lettered) { ({note, linkError} = await saveLetters({list:plan.list, text, doc}, rt)); batch.note_id = note.id; }
  await uploadBatch(batch, {rt, isCurrent, ...(ocr ? {ocr} : {}), ...(onChange ? {onChange} : {}), ...(onOcrChange ? {onOcrChange} : {})});
  window.dispatchEvent(new CustomEvent('kptu:basket-note-created'));
  const line = filesLine(plan);
  const placed = await placeFiles({noteId:batch.note_id, list:plan.list, link:!plan.lettered, line, files:batch.attachments || [], sameOwner}, rt);
  return {...placed, note:note || placed.note, linkError:placed.linkError || linkError};
}
// BIZ-저장먼저닫기 2차(S59-10, 요청함 11/11 07:01 '같은 종류 전수'): 파일이 있는 업데이트 [저장]·[추가](업데이트 큰 창 · 빠른 입력칸 업데이트 ·
// 조직 기록 입력칸). 서버 길은 그대로(위 ①②③)이고, 부른 곳이 기다리는 것은 앞(①)뿐이다.
// - 앞(기다림): 파일 검사, 글이 있으면 그 글(과 서식)만 업데이트로 저장하고 고른 곳에 잇는다. 글 저장이 실패하면 던진다 — 부른 곳은 창·입력칸을
//   그대로 두고 파일은 보내지 않는다. 연결이 거절되면 업데이트는 잊지 말기에 남는다(linkError). 글이 없으면 앞에서 저장할 것이 없다.
//   places가 비면 잊지 말기(미분류) 업데이트다.
// - 뒤(기다리지 않음): 고른 파일을 그 업데이트의 줄(updateFileLine — basket.js [첨부 저장]과 같은 줄)에 세워 화면을 옮겨도 끝까지 올린다
//   (sendFilesBehind: 하단바 위 한 줄, 끝 '<where>에 사진 n장 올렸어요', 못 올린 것만 [다시 올리기]). 글이 없으면 첫 파일이 업데이트를 만든다.
//   올린 뒤 ②③(파일만 + fileRecord면 파일 이름 한 줄로 기록 연결, 자료로 넣기 — 저장 때 AI 한 줄은 부르지 않는다)을 하고, 못 한 것은 끝 알림 둘째 줄에 붙인다.
//   사진 글자 읽기는 지금처럼 올린 뒤 저절로 한다(PR 2407의 결정 거리 — 바꾸지 않음). 지킴도 예전 그대로 저장한 그 화면·그 로그인인 동안만이고
//   (photoGuard), 확인이 필요한 결과만 끝 알림 둘째 줄에 붙인다(그냥 못 읽은 사진은 사진의 [글자 읽기]로).
// - done(id): 뒤가 끝난 뒤 부른 곳의 화면 일(목록 다시 읽기). 계정·작업공간이 바뀌면 남은 파일을 보내지 않고 알리지도 않는다.
// 돌려줌: {note(글이 있을 때 앞에서 만든 업데이트 | null), linkError, stale?}.
let newUpdateKeys = 0;
const contextScope = rt => { const c = rt?.context?.read?.(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
// 사진 글자 읽기는 한 번에 하나만 돈다(basket-ocr-runtime.js — 도는 중이면 다른 읽기를 거절한다). 예전에는 입력칸·창이 읽기가 끝날 때까지 잠겨
// 저장이 하나씩이었으므로, 뒤 줄 여럿이 겹쳐도 읽기는 차례로 서게 한다(이 탭 메모리의 차례 하나).
let photoTurn = Promise.resolve();
function readPhotosInTurn(batch, originalIds, options) {
  const run = photoTurn.then(() => readNewPhotos(batch, originalIds, options));
  photoTurn = run.catch(() => {});
  return run;
}
const NO_OCR = Object.freeze({enabled:false});
// 사진 글자 읽기 지킴(예전 빠른 입력칸의 지킴 그대로 — PR 2407의 결정 거리, 바꾸지 않음): 저장한 그 화면·그 로그인(사람·작업공간·세션 판·토큰)인
// 동안만 저절로 읽는다. 한 번이라도 어긋난 것을 보면 다시 돌아와도 읽지 않는다(그 사진은 [글자 읽기]로). 누름·입력·다른 탭 저장소·세션 바뀜·
// 화면 옮김 때마다 확인한다. 올리기 자체는 화면을 옮겨도 이어진다.
const photoGuards = new Set();
let guardsWatched = false;
function photoGuard(rt) {
  const ctx = rt.context.read(), user = ctx?.user?.id, workspace = ctx?.workspace?.id, epoch = rt.session.epoch?.(), view = globalThis.window?.KPTURouter?.current;
  let ok = !!user && !!workspace;
  const guard = () => {
    if (!ok) return false;
    const c = rt.context.read(), session = rt.session.read?.();
    if (c?.user?.id !== user || c?.workspace?.id !== workspace || rt.session.epoch?.() !== epoch || session?.user?.id !== user || !session?.access_token || globalThis.window?.KPTURouter?.current !== view) { ok = false; photoGuards.delete(guard); }
    return ok;
  };
  guard.watch = () => { if (!ok) return; photoGuards.add(guard); if (guardsWatched || !globalThis.window?.addEventListener) return; guardsWatched = true;
    const check = () => { for (const one of [...photoGuards]) one(); };
    for (const type of ['click', 'keydown', 'input']) window.addEventListener(type, check, true);
    for (const type of ['storage', 'kptu:session-changed', 'kptu:view-changed']) window.addEventListener(type, check); };
  guard.done = () => photoGuards.delete(guard);
  return guard;
}
export async function saveUpdateFilesBehind({places, text, batch, doc = null, fileRecord = false, where = '잊지 말기', done = () => {}}, rt = window.KPTURuntime) {
  const plan = filesPlan({places, text, batch, fileRecord, basket:true});
  validateBatch(batch);
  const owner = contextScope(rt), sameOwner = () => contextScope(rt) === owner, photos = photoGuard(rt);
  photos.watch();
  let note = null, linkError = '';
  try { if (plan.lettered) ({note, linkError} = await saveLetters({list:plan.list, text, doc}, rt)); }
  catch (error) { photos.done(); throw error; }
  if (!sameOwner()) { photos.done(); return {note, linkError, stale:true}; } // 글을 저장하는 사이 다른 계정이 됨: 파일은 보내지 않는다
  if (note) batch.note_id = note.id;
  const filed = new Set();
  let linkTried = plan.lettered, ocrNote = '';
  const key = note?.id || `new-update:${++newUpdateKeys}`;
  // RECATT-A(요청 4422번): 글 없이 파일만 넣은 기록은 올리기가 끝나야 서버에 기록이 생긴다 — 그래서 [넣기]를 누른 즉시 그 조직 목록이
  // 맨 위에 '올리는 중' 줄을 그린다(그리는 곳은 목록 하나: 부른 화면이 이 알림을 듣고 자기 목록 그리기에 더한다). 기록이 생기면 같은 자리에서 실제 줄로 바뀐다.
  if (plan.picked.length) window.dispatchEvent(new CustomEvent('kptu:record-pending', {detail:{key, places:plan.list, batch, files:plan.picked, line:fallbackFileLine(plan.picked)}}));
  void sendFilesBehind({line:updateFileLine, key, batch, rt, where,
    send:async ({request, isCurrent}) => {
      ocrNote = ''; photos.watch();
      const originalIds = new Set((batch.attachments || []).map(file => file.drive_file_id)), reading = () => isCurrent() && photos();
      try {
        await uploadBatch(batch, {rt, isCurrent, request, ocr:NO_OCR});
        if (reading()) await readPhotosInTurn(batch, originalIds, {rt, isCurrent:reading, ocr:basketOcrFor({rt, isCurrent:reading}), onOcrChange:value => { ocrNote = ocrCheckText(value) || ocrNote; }});
      } finally { photos.done(); }
    },
    finish:async () => {
      const noteId = batch.note_id; if (!noteId) return '';
      const link = !linkTried; linkTried = true;
      const line = link ? filesLine(plan) : '';
      const fresh = (batch.attachments || []).filter(file => !filed.has(file.drive_file_id));
      const placed = await placeFiles({noteId, list:plan.list, link, line, files:fresh, sameOwner}, rt);
      if (placed.filed?.ok !== false) for (const file of fresh) filed.add(file.drive_file_id);
      return [placed.linkError && !placed.stale ? linkFailText : '', placed.filed?.ok === false ? [fileFailText, placed.filed.message].filter(Boolean).join(' ') : '', ocrNote].filter(Boolean).join(' ');
    },
    done:() => {
      window.dispatchEvent(new CustomEvent('kptu:basket-note-created'));
      if (batch.note_id) window.dispatchEvent(new CustomEvent('kptu:update-files-sent', {detail:{id:batch.note_id, attachments:batch.attachments || []}}));
      // 못 올린 파일이 남았으면 '올리는 중' 줄은 그대로 두고 [다시]를 보인다(다시 올려 다 끝나면 그때 실제 줄로 바뀜).
      if (batch.entries.every(entry => entry.kind === 'success')) window.dispatchEvent(new CustomEvent('kptu:record-pending-end', {detail:{key}}));
      done(batch.note_id || null);
    }});
  return {note, linkError};
}
// RECATT-B(요청 4422번): 이미 있는 기록(업데이트·노트 원본)에 파일을 더한다 — 기록 수정 칸 [저장]의 뒤 올리기. 새 길을 만들지 않고 위 saveUpdateFilesBehind와 같은 부품만 쓴다:
// 그 글의 뒤 줄(updateFileLine)에서 한 개씩 올리고, 사진 글자 읽기·끝 알림·[다시 올리기]는 같고, 올린 새 파일(원래 붙어 있던 것 제외)은 그 조직·사업 자료로도 들어간다
// (기록 입력칸으로 넣은 파일과 같은 결과). 저장 때 AI 한 줄은 부르지 않는다. batch는 note_id·attachments(빼기를 마친 지금 첨부)를 갖고 있어야 한다.
export function addFilesToRecord({noteId, places, batch, where = '기록', done = () => {}}, rt = window.KPTURuntime) {
  const list = placeList(places);
  validateBatch(batch);
  const owner = contextScope(rt), sameOwner = () => contextScope(rt) === owner, photos = photoGuard(rt);
  photos.watch();
  batch.note_id = noteId;
  const before = new Set((batch.attachments || []).map(file => file.drive_file_id)), filed = new Set();
  let ocrNote = '';
  return sendFilesBehind({line:updateFileLine, key:noteId, batch, rt, where,
    send:async ({request, isCurrent}) => {
      ocrNote = ''; photos.watch();
      const originalIds = new Set((batch.attachments || []).map(file => file.drive_file_id)), reading = () => isCurrent() && photos();
      try {
        await uploadBatch(batch, {rt, isCurrent, request, ocr:NO_OCR});
        if (reading()) await readPhotosInTurn(batch, originalIds, {rt, isCurrent:reading, ocr:basketOcrFor({rt, isCurrent:reading}), onOcrChange:value => { ocrNote = ocrCheckText(value) || ocrNote; }});
      } finally { photos.done(); }
    },
    finish:async () => {
      const fresh = (batch.attachments || []).filter(file => !before.has(file.drive_file_id) && !filed.has(file.drive_file_id));
      const placed = await placeFiles({noteId, list, link:false, line:'', files:fresh, sameOwner}, rt);
      if (placed.filed?.ok !== false) for (const file of fresh) filed.add(file.drive_file_id);
      return [placed.filed?.ok === false ? [fileFailText, placed.filed.message].filter(Boolean).join(' ') : '', ocrNote].filter(Boolean).join(' ');
    },
    done:() => {
      window.dispatchEvent(new CustomEvent('kptu:basket-links-changed'));
      window.dispatchEvent(new CustomEvent('kptu:update-files-sent', {detail:{id:noteId, attachments:batch.attachments || []}}));
      done(noteId);
    }});
}
// 사진 글자 읽기 결과 가운데 사람이 확인해야 하는 것만 말로(그냥 못 읽은 사진·읽은 사진은 '').
export function ocrCheckText(value) {
  if (!value || value.ok) return '';
  if (value.result_unknown) return '사진 글자 읽기 결과를 확인하지 못했어요. 잊지 말기에서 확인해 주세요.';
  if (value.ocr_saved) return '사진 글자는 저장했어요. 임시 문서 정리는 잊지 말기에서 확인해 주세요.';
  if (value.text) return '이전 사진 글자는 그대로 두었어요. 읽기 결과와 임시 문서 정리는 잊지 말기에서 확인해 주세요.';
  return '';
}
// Reads for a screen without the home's shared flights (the write window).
export function placeSources(rt = window.KPTURuntime) {
  const ctx = () => rt.context.read();
  const pages = path => import('./basket-link-records.js').then(m => m.readRecordPages(path, rt));
  return {
    projects: async () => { const c = ctx(); return (await window.KPTUProjectCatalog.load({workspaceId:c.workspace.id, userId:c.user.id})).projects; },
    orgs: () => pages(`/rest/v1/app_suborganizations?workspace_id=eq.${encodeURIComponent(ctx().workspace.id)}&active=eq.true&select=id,name,active&order=id.asc`),
    assignments: () => pages(`/rest/v1/app_suborganization_assignees?user_id=eq.${encodeURIComponent(ctx().user.id)}&select=organization_id&order=organization_id.asc`),
  };
}
