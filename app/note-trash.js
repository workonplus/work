// S69-27 노트 휴지통(사용자 11/24 "지운 노트 어디서봐? 휴지통 보여야함"): 노트 [삭제]는 이미 휴지통으로 간다(basket-record-delete.js
// deleteNoteToTrash, DB 20261026100000_trash_notes_db.sql). 그 노트를 노트 [폴더] 보기 안에서 본다 — 왼쪽 나무(폰은 첫 화면 폴더 상자) 맨 아래
// '휴지통 N' 줄, 누르면 오른쪽(폰은 '그 폴더만' 상자)에 지운 노트(제목·지운 날짜), 줄마다 그림 단추 [되살리기]·[영구 삭제](공용 trash-row.js, 시안 '마').
// 꾹 눌러(PC Ctrl+클릭) 고르면 위 [모두 고르기]·[취소], 아래 막대 'N개 고름 · 되살리기 · 영구 삭제'(일괄도 줄마다 쓰는 서버 길 그대로, 한 개씩).
// 서버 길은 사업 관리 휴지통 탭(project-system-v3.js)과 같은 app_trash_list / app_trash_restore / app_trash_purge('note')뿐이고 같은 문구를 쓴다.
// 목록·되살리기·영구 삭제·비우기·고르기·밀기·우클릭 비우기는 공용 trash-box.js(조직 기록 휴지통과 같은 부품), 이 파일은 나무 줄·자리 그리기만.
// 휴지통 종류 'note'에는 정리함 업데이트도 들어 있어 여기서는 노트(note_kind 'note')만 보인다(업데이트는 사업 관리 휴지통 탭 그대로).
// 그리기 주인은 이 파일 하나(껍데기 basket-notes.js renderList가 paint를 부른다). 상태는 화면 메모리만(기기 저장 없음).
import {ftTrashRowHtml, ftFocusHtml} from './folder-tree-ui.mjs';
import {TRASH_STATE, restoredText} from './project-trash-model.mjs';
import {createTrashBox} from './trash-box.js';
import {trashNoteShut} from './source-lock.js';

export const NOTE_TRASH = 'note-trash';
export const NOTE_TRASH_NAME = '휴지통';
export const isTrashAt = v => v === NOTE_TRASH;
// 휴지통 줄에 보일 것: 노트만(업데이트 빼기). 가장 최근에 지운 것이 위(normalizeTrashRows 순서 그대로).
export const noteTrashRows = rows => (Array.isArray(rows) ? rows.filter(r => r && r.kind === 'note' && r.note_kind === 'note') : []);

// esc: 글자 지우기. rt: 서버. onChange(): 다시 그려 달라(껍데기 renderList). onRestored(): 되돌린 노트를 목록에 다시 올려 달라(껍데기 refresh).
// scope(): 지금 작업공간(늦게 온 답이 다른 작업공간 화면을 바꾸지 않게).
export function createNoteTrash({box, esc, rt = globalThis.window?.KPTURuntime, onChange = () => {}, onRestored = () => {}, scope = () => ''} = {}) {
  // 줄 모양(시안 '마', 11/28): 제목·날짜 + 그림 단추 ↶ 되살리기·휴지통X 영구 삭제(공용 trash-row.js). 되살리기는 휴지통에서 꺼내기(ui-words.md).
  // 폰은 줄을 왼쪽으로 밀어도 같은 [되살리기][영구 삭제](다른 휴지통 줄과 같은 밀기 칸). 영구 삭제는 줄마다 묻는다.
  // 되살리면 다른 화면(사업영역·담당조직 기록 줄 등)도 다시 읽게 — 노트를 지우고 되돌릴 때와 같은 공용 알림.
  const tb = createTrashBox({box, kind:'note', pickRows:noteTrashRows, locked:trashNoteShut, unit:'노트', listLabel:'휴지통에 있는 노트', restoredMsg:restoredText('note').replace('글을', '노트를'),
    emptyKey:NOTE_TRASH, layer:'note-trash-pick', rt, onChange, scope,
    onRestored:ids => { window.dispatchEvent(new Event('kptu:basket-links-changed')); onRestored(ids[0]); }});
  const {load, count} = tb;
  // 줄 하나(나무·폴더 상자 맨 아래, '+ 새 폴더' 위). 서버에 아직 노트 휴지통이 없으면(DB 적용 전) 줄도 없다.
  function navHtml({tree = false, at = null} = {}) {
    if (tb.state() === TRASH_STATE.MISSING) return '';
    const n = count();
    return ftTrashRowHtml({label:NOTE_TRASH_NAME, count:n === null ? '' : n, countLabel:n === null ? '' : `휴지통 노트 ${n}개`, current:tree && at === NOTE_TRASH, tree,
      attrs:{'data-nx-open':NOTE_TRASH, 'data-nx-trash-item':''}, emptyKey:NOTE_TRASH});
  }
  const ICON = '<span class="ft-ico ft-ico-trash" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></span>';
  // 그리기. at: 지금 자리(NOTE_TRASH일 때만 보인다), phone: 폰 '그 폴더만' 상자, query: 찾는 중이면 숨김, folderView: [폴더] 보기일 때만.
  function paint({at = null, phone = false, query = '', folderView = true} = {}) {
    if (!box) return;
    if (!folderView || query || at !== NOTE_TRASH) { box.hidden = true; box.replaceChildren(); delete box.dataset.ctxTrash; delete box.dataset.ctxTrashN; return; }
    box.hidden = false;
    // C15: 휴지통 칸 어디를 우클릭해도 [휴지통 비우기] 한 줄(공용 context-menu.js). 건수를 알면 함께(0이면 흐린 줄).
    box.dataset.ctxTrash = NOTE_TRASH;
    if (count() === null) delete box.dataset.ctxTrashN; else box.dataset.ctxTrashN = String(count());
    tb.prunePick();
    const n = count(), num = n === null ? '' : String(n);
    if (phone) { box.innerHTML = ftFocusHtml({back:{'data-nx-back':''}, trail:[{label:'노트', attrs:{'data-nx-at':''}}], name:NOTE_TRASH_NAME, icon:ICON, count:num, act:tb.headActHtml(), body:tb.listHtml(), attrs:{'data-nxt-focus':''}}); return; }
    box.innerHTML = `<div class="nxt-head">${ICON}<b>${NOTE_TRASH_NAME}</b>${num ? `<span class="nxt-n">${num}</span>` : ''}${tb.headActHtml()}</div>${tb.listHtml()}`;
  }
  return {load, count, navHtml, paint, isBusy:tb.isBusy, reset() { tb.reset(); box?.replaceChildren(); if (box) box.hidden = true; }};
}
