// S51-22 [파일] 폰 나무 줄 ⋯ 메뉴 항목(순수 함수, node --test로 시험). 화면은 바뀌지 않고 그 자리 메뉴(row-menu.js)로 연다.
// 항목은 예전 '⋯ → 폴더 안으로 들어가 고르기 줄'에 있던 기능 그대로다(빼지 않음):
//  클라우드(원드라이브·구글): 파일 = 열기·복사·옮기기·이름 바꾸기·별표·휴지통 / 폴더 = 이 폴더로 들어가기·새 폴더·올리기·복사·옮기기·이름 바꾸기·색·위로·아래로·별표·휴지통
//  이 폰: 파일 = 열기·클라우드에 복사·(S52-43 ②) 옮기기·이름 바꾸기·휴지통(폰에 쓸 수 있을 때) / 폴더 = 이 폴더로 들어가기·새 폴더·클라우드에 복사·이름 바꾸기·휴지통(S53-10: 안 파일을 휴지통으로)
//  내 PC: 파일 = 열기(+ 바구니 PC 앱 0.4.0+면 클라우드로 복사·옮기기, S52-41 FILES-내PC클라우드옮기기), 폴더 = 이 폴더로 들어가기.
//   FILES-내PC쓰기(S52-43 ①, 0.5.0+ 문 pcEdit): 클라우드와 같은 항목 — 파일 = 열기·복사·옮기기·이름 바꾸기·휴지통,
//   폴더 = 이 폴더로 들어가기·새 폴더·옮기기·이름 바꾸기·휴지통(드라이브 줄은 이 폴더로 들어가기·새 폴더).
// FILES-자료실로보내기(S52-26): 파일은 [자료실로 보내기] — 구글 드라이브 파일이 이미 자료실에 있으면 그 자리가 [자료실에서 보기].
// S53-8 FILES-폴더째PC폰: 폴더째 복사·옮기기·자료실로 보내기가 내 PC·이 폰에도 —
//   내 PC 폴더 = (0.4.0+) 클라우드로 복사·옮기기·자료실로 보내기, (0.5.0+) 내 PC 안 복사도. 내 PC 파일도 (0.4.0+) 자료실로 보내기.
//   이 폰: 폰에 쓸 수 있으면 받을 곳에 이 폰도 있어 [클라우드에 복사] 대신 [복사](폰 안끼리도), 폴더도 [옮기기]. 클라우드 폴더도 [자료실로 보내기].
// S51-31 UI-⋯작은메뉴(요청함 11/06 23:28): 세 묶음으로 나눠 보인다 — 열기·올리기·복사·옮기기·이름 바꾸기 | 별표·색·위로·아래로 | 휴지통.
// 휴지통은 맨 아래 한 줄(last, 빨강 — 한 번 묻기는 trashRows). 둘째 묶음 첫 항목에 sep(가는 선).
// S53-10 FILES-이폰지우기 덧붙임(메뉴 모양 통일): [휴지통]은 모든 저장소·모든 파일·폴더 ⋯에 늘 같은 자리(맨 아래)에 있다.
//   지울 수 없는 줄은 빼지 않고 off(흐리게, 누르면 이유·할 일 한 줄 — 글은 화면이 off 코드로 고른다):
//   'ph' = 폰에 쓸 수 없음(옛 앱·권한), 'pc' = 바구니 PC 앱이 휴지통을 모르는 판, 'drive' = 내 PC 드라이브 줄(C:\ 등).
//   이 폰 폴더는 폰에 쓸 수 있으면 [휴지통] = 안 파일을 모두 안드로이드 휴지통으로(폴더는 빈 채로 남음 — files.js trashRows).
export const TREE_MENU_LABEL = Object.freeze({
  goto: GOTO_FOLDER_LABEL, select: '선택', open: '열기', only: FOLDER_ROW_LABEL.open, mkdir: FOLDER_ROW_LABEL.newFolder, upload: '업로드', upfolder: '폴더째 업로드', copy: '복사', move: FOLDER_ROW_LABEL.move, tocloud: '클라우드에 복사',
  rename: FOLDER_ROW_LABEL.rename, color: FOLDER_ROW_LABEL.color, up: '위로', down: '아래로', star: '별표', unstar: '별표 빼기', trash: FOLDER_ROW_LABEL.delete,
  tolib: '업무 자료로 보내기', libview: '업무 자료에서 보기', pin: '위에 고정', unpin: '고정 풀기', path: '경로 복사', zip: MENU_WORDS.downloadMany,
  ext: '새 창에서 열기', pcopen: '이 PC에서 열기', reveal: '탐색기에서 위치', save: MENU_WORDS.download, share: '공유'
});
import {MENU_WORDS} from './menu-words.mjs';
import {GOTO_FOLDER_LABEL} from './goto-folder.mjs';
// V91-MU1 ③: 폴더 줄 ⋯ 한 표(열기·새 폴더·이름 바꾸기·폴더로 옮기기…·색 선택… — 삭제). 폴더 줄은 이 표 순서, 파일 줄은 아래 세 묶음 그대로.
import {folderRowItems, FOLDER_ROW_LABEL} from './folder-row-menu.mjs';
const FOLDER_SIDE = ['upload', 'tolib', 'tocloud', 'copy', 'path', 'pin', 'unpin', 'star', 'unstar', 'up', 'down'];
const CLOUD = ['od', 'gd'];
// S70-72: 옮겨 온 항목의 작은 그림(공용 ROW_MENU_ICON에 없는 id만 여기서 준다 — 열기 꼴·받기 화살표·내보내기·폴더 위치).
const OPEN_ICO = 'M6.5 3H3v10h10V9.5M9 3h4v4M13 3L7.5 8.5';
const DETAIL_ICON = Object.freeze({ext: OPEN_ICO, pcopen: OPEN_ICO, save: 'M8 2.5v7M5 6.5l3 3 3-3M3 11.5v2h10v-2', share: 'M8 10V2.5M5 5.5l3-3 3 3M3.5 8v5.5h9V8', reveal: 'M2 4.5h4l1.5 1.5H14v7H2zM9 10.5h3'});
const SECOND = ['pin', 'unpin', 'star', 'unstar', 'color', 'up', 'down']; // 둘째 묶음은 이 순서(요청함 원문 '별표·색·위로·아래로', S52-41 고정이 맨 앞)
// row: 나무 줄의 원래 줄(source·is_folder·starred), opt: phoneWrite(폰에 쓸 수 있나)·pcWrite(내 PC 문이 복사·옮기기를 앎), sibIndex·sibCount(같은 부모 안 폴더 순서, 모르면 -1·0).
// pinned(S52-41 FILES-폴더고정): 폴더를 고정할 수 있으면 true(고정됨)·false(안 됨), 고정할 수 없는 곳이면 null(항목 없음).
// zip(S52-44 ⑤): 이 줄을 포함해 파일을 여러 개 골랐으면 첫 묶음 끝에 [여러 개 받기](고른 파일을 zip 하나로, files-zip-model.mjs).
// copyPath(S52-43 ③ FILES-관리자마무리): 화면이 클립보드에 위치를 넣을 수 있으면 첫 묶음 끝에 [경로 복사](내 PC는 실제 경로, 그 밖은 '원드라이브 › 문서 › 이름').
// folderUp(FOLDER147): 폴더를 통째로 고를 수 있는 기기(PC)면 클라우드 폴더 줄 [업로드…]가 작은 메뉴([파일 업로드]·[폴더째 업로드], files.js askUpload)를 연다 — 메뉴 줄은 늘리지 않는다(MN1).
// select(S70-30 FILES-선택드래그, 사용자 11/24 "파일에 선택 만들어줘"): 화면이 그 줄을 고를 수 있으면 첫 묶음 맨 위 [선택](파일은 맨 위·최근은 [폴더로 가기] 다음, 폴더는 [이 폴더로 들어가기] 다음)
//   = 그 줄을 고른 상태로 고르기 막대(자료실 ⋯·노트 ⋯의 [선택]과 같은 글자·자리, 고르기는 공용 select-mode.js holdPick).
// detail(S70-72 FILES-상세칸정리, 사용자 11/26 08:50 "우클릭하면 메뉴가 나오기 때문에 … 상세화면에서 메뉴가 불필요"): PC 넓은 폭 오른쪽 상세 칸의 동작 줄을 지우며
//   그 칸에만 있던 동작을 파일 줄 메뉴로 옮긴다 — 첫 묶음 [열기] 다음에 클라우드 파일은 [새 창에서 열기]·[받기]·(share면)[공유], 이 폰 파일은 [받기]·(share면)[공유],
//   내 PC 파일은 [이 PC에서 열기]·[탐색기에서 위치]. 폴더 줄에는 없다. share = 화면이 공유 창을 띄울 수 있나.
// goto(S61-12 LIB-최근폴더로가기): '최근' 상자 파일 줄이면 맨 위 [폴더로 가기](그 파일이 든 폴더로 들어가 그 줄 강조). 폴더 줄에는 없다.
// direct(S73-121 FILES-누르면열기, 사용자 11/30 "옆에 ...도 있으니 아예 저런게 안떴으면 함"): 상세 창이 없는 곳(폰·폴드·좁은 PC·두 칸)은 [열기]가 곧 새 창·이 PC에서 열기라
//   [새 창에서 열기]·[이 PC에서 열기]를 되풀이하지 않는다(받기·공유·탐색기에서 위치는 그대로).
export function treeMenuItems(row, {phoneWrite = false, pcWrite = false, pcEdit = false, sibIndex = -1, sibCount = 0, pinned = null, copyPath = false, zip = false, folderUp = false, goto = false, select = false, detail = false, share = false, direct = false} = {}) {
  if (!row || !row.source) return [];
  const folder = !!row.is_folder, ids = goto && !folder ? ['goto'] : [];
  let off = '';
  if (row.source === 'pc' && pcEdit) {
    // 드라이브 줄(C:\ 처럼 부모가 없는 줄)은 복사·옮기기·이름·휴지통이 없다.
    const drive = folder && !row.parent_id;
    if (folder) ids.push('only', 'mkdir', ...(drive ? [] : ['tolib', 'copy', 'move', 'rename']));
    else ids.push('open', 'tolib', 'copy', 'move', 'rename');
    ids.push('trash');
    if (drive) off = 'drive';
  } else if (row.source === 'pc') {
    const drive = folder && !row.parent_id;
    ids.push(...(folder ? ['only', ...(pcWrite && !drive ? ['tolib', 'copy', 'move'] : [])] : ['open', ...(pcWrite ? ['tolib', 'copy', 'move'] : [])]), 'trash');
    off = drive ? 'drive' : 'pc';
  } else if (row.source === 'ph') {
    const send = phoneWrite ? 'copy' : 'tocloud';
    if (folder) ids.push('only', ...(phoneWrite ? ['mkdir'] : []), 'tolib', send, ...(phoneWrite ? ['move', 'rename'] : []));
    else ids.push('open', 'tolib', send, ...(phoneWrite ? ['move', 'rename'] : []));
    ids.push('trash');
    if (!phoneWrite) off = 'ph';
  } else if (CLOUD.includes(row.source)) {
    if (folder) {
      ids.push('only', 'mkdir', 'upload', 'tolib', 'copy', 'move', 'rename', 'color');
      if (sibIndex > 0) ids.push('up');
      if (sibIndex >= 0 && sibIndex < sibCount - 1) ids.push('down');
    } else ids.push('open', row.library_doc_id && row.source === 'gd' ? 'libview' : 'tolib', 'copy', 'move', 'rename');
    ids.push(row.starred ? 'unstar' : 'star', 'trash');
  }
  if (detail && !folder && ids.includes('open')) {
    const extra = row.source === 'pc' ? [...(direct ? [] : ['pcopen']), 'reveal'] : [...(CLOUD.includes(row.source) && !direct ? ['ext'] : []), 'save', ...(share ? ['share'] : [])];
    ids.splice(ids.indexOf('open') + 1, 0, ...extra);
  }
  // 폴더는 첫 줄 [이 폴더로 들어가기](T5) 바로 다음, 파일은 맨 위([폴더로 가기]가 있으면 그다음).
  if (select && ids.length) ids.splice(ids[0] === 'goto' || ids[0] === 'only' ? 1 : 0, 0, 'select');
  if (folder && typeof pinned === 'boolean') ids.push(pinned ? 'unpin' : 'pin');
  if (copyPath) ids.push('path');
  if (zip) ids.push('zip');
  if (folder) {
    const has = id => ids.includes(id), side = FOLDER_SIDE.filter(has);
    const items = folderRowItems({open: has('only'), top: has('select') ? [{key: 'select', label: TREE_MENU_LABEL.select}] : [], newFolder: has('mkdir'), rename: has('rename'), move: has('move'), color: has('color'),
      side: side.map(id => ({key: id, label: TREE_MENU_LABEL[id]})), delete: has('trash')});
    const ID = {open: 'only', newFolder: 'mkdir', delete: 'trash'};
    return items.map(it => {
      const id = ID[it.key] || it.key;
      return {id, label: TREE_MENU_LABEL[id], ...(DETAIL_ICON[id] ? {icon: DETAIL_ICON[id]} : {}), ...(id === 'trash' ? {last: true, ...(off ? {off} : {})} : {}), ...(it.popup || (id === 'upload' && folderUp) ? {popup: true} : {}), ...(it.sep && id !== 'trash' ? {sep: true} : {})};
    });
  }
  const group = id => (SECOND.includes(id) ? 2 : id === 'trash' ? 3 : 1);
  const rank = (id, i) => (group(id) === 2 ? SECOND.indexOf(id) : i);
  const sorted = ids.map((id, i) => ({id, i})).sort((a, b) => group(a.id) - group(b.id) || rank(a.id, a.i) - rank(b.id, b.i)).map(x => x.id);
  return sorted.map((id, i) => ({id, label: TREE_MENU_LABEL[id], ...(DETAIL_ICON[id] ? {icon: DETAIL_ICON[id]} : {}), ...(id === 'trash' ? {last: true, ...(off ? {off} : {})} : {}), ...(id === 'color' ? {popup: true} : {}),
    ...(i && group(id) === 2 && group(sorted[i - 1]) !== 2 ? {sep: true} : {})}));
}
// S73-121: 파일 줄 ⋯ 메뉴 맨 위 작은 회색 한 줄 — 위치 · 크기 · 바뀐 날(예전 상세 창의 정보 줄). 빈 값은 빼고 잇는다.
export function fileInfoLine({where = '', size = '', time = ''} = {}) {
  return [where, size, time].map(x => String(x || '').trim()).filter(x => x && x !== '-' && x !== '—').join(' · ');
}
