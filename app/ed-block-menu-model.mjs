import {TOGGLE_DEPTH_MAX} from './ed-schema.mjs';
// NOTE-블록메뉴종류별(2026-12-06): 블록 메뉴에 어떤 항목이 나오는지를 블록 종류마다 한 곳에서 정한다(종류 → 항목 표 하나).
// 화면(ed-blocks.js)은 이 표만 보고 메뉴를 그린다. 표에 없는 종류가 생기면 기본(복제·삭제)만 나온다.
// 항목 key: 'copy'·'del' = 공용, 'turn:<종류>' = 바꾸기(글 블록만), 'x:<이름>' = 편집기가 더하는 항목(사진·표 — 편집기가 그 블록에 적용할 수 있을 때만 준다),
// 'head:<p|h1|h2|h3>' = 접기 블록 첫 줄(▸ 줄)의 크기만 바꾸기(접기는 그대로, TGH1 요청 3973). 화면 이름은 HEAD_TURNS.
export const HEAD_TURNS = [['p', '본문'], ['h1', '제목 1'], ['h2', '제목 2'], ['h3', '제목 3']];
export const COMMON_LABELS = {copy: '복제', del: '삭제'};

// 노드 이름 → 메뉴 종류. photoChosen: 사진 한 장이 골라져 있음(묶음 안 사진 포함).
export function menuKindOf(typeName, {photoChosen = false} = {}) {
  switch (typeName) {
    case 'paragraph': case 'heading': case 'bullet_list': case 'ordered_list': case 'blockquote': return 'text';
    case 'toggle': return 'toggle';
    case 'code_block': return 'code';
    case 'image': return 'photo';
    case 'photo_row': return photoChosen ? 'photo' : 'photoRow';
    case 'table': return 'table';
    case 'horizontal_rule': case 'vertical_rule': return 'rule';
    case 'file': return 'file';
    case 'subnote': return 'subnote';
    case 'calendar': return 'calendar';
    case 'record_embed': return 'embed';
    default: return 'other';
  }
}

const TEXT_TURNS = ['p', 'h1', 'h2', 'h3', 'bullet', 'ordered', 'check', 'quote', 'toggle', 'code'].map(k => 'turn:' + k);
// 종류 → 항목(차례대로). '바꾸기' 글자 줄은 turn 항목이 하나라도 있을 때만 붙는다.
export const MENU_BY_KIND = {
  text: ['copy', 'del', ...TEXT_TURNS],
  toggle: ['copy', 'del', ...HEAD_TURNS.map(([k]) => 'head:' + k), 'turn:p'],
  code: ['copy', 'del', 'turn:p'],
  // 대표 1장 + 작은 사진(요청 3713): x:lead = 묶음 모양 켜고 끄기, x:lead-pick = 이 사진을 대표(큰 칸)로.
  photo: ['x:crop', 'x:pos', 'x:whole', 'x:align-left', 'x:align-center', 'x:align-right', 'x:size-reset', 'x:apart', 'x:join', 'x:lead-pick', 'x:lead', 'x:wide', 'x:cover', 'copy', 'del'],
  photoRow: ['x:lead', 'x:wide', 'copy', 'del'],
  table: ['x:rowBefore', 'x:rowAfter', 'x:colBefore', 'x:colAfter', 'x:rowDel', 'x:colDel', 'x:head', 'x:indent', 'x:outdent', 'x:wide', 'copy', 'del'],
  rule: ['copy', 'del'],
  file: ['copy', 'del'],
  // NTB2 하위 노트 블록: 복제는 없다(같은 노트 블록 둘은 첫 것만 보인다). 삭제 = 저장할 때 그 하위 노트 휴지통.
  subnote: ['del'],
  // 노트 달력 블록(요청 4349): 보기(월·주·일)는 블록 머리 줄에 늘 있어 메뉴에 두지 않는다(메뉴 8줄 안쪽, RC1-04). 주 모양은 한 주 보기일 때만 나온다.
  calendar: ['x:cal-today', 'x:cal-pin', 'x:cal-pick', 'x:cal-shape', 'x:cal-fold', 'copy', 'del'],
  // 기록 넣기 07: 넣은 기록 칸 — 원본 열기 / 한 줄 · 앞 몇 줄 · 전체 글(지금 모양에 ✓) / 빼기. 복제는 없다(같은 기록 칸 둘은 뜻이 없다). 빼기 = 칸만 지움(원본 그대로).
  embed: ['x:embed-open', 'x:embed-line', 'x:embed-mid', 'x:embed-full', 'del'],
  other: ['copy', 'del'],
};
// 종류마다 다른 삭제 말(없으면 COMMON_LABELS.del). 넣은 기록은 원본을 지우지 않으므로 '빼기'.
export const DEL_LABELS = {photoRow: '묶음 전체 삭제', embed: '빼기'};
export const menuKeysFor = kind => (MENU_BY_KIND[kind] || MENU_BY_KIND.other).slice();

// TGN1(요청 4017): 접기 안 접기는 3단까지. folds = 그 줄을 감싼 접기 수(맨 바깥 0). 그 줄을 접기로 바꾸면 folds + 1단이 된다.
export {TOGGLE_DEPTH_MAX};
export const canFoldAt = folds => (folds || 0) < TOGGLE_DEPTH_MAX;
// TGN1: 제목 줄을 접기로 바꿀 때 안쪽으로 묶을 범위 — levels[i] = 그 줄이 제목이면 급(1~3, 제목 머리 접기도 그 급), 아니면 0.
// i번 제목 다음 줄부터, 같은 급이거나 더 높은 급(숫자가 같거나 작은) 제목 바로 앞까지. 돌려주는 값 = 묶음이 끝나는 번호(그 번호는 빠짐).
export function sectionEnd(levels, i) {
  const own = levels[i] || 0;
  if (!own) return i + 1;
  for (let k = i + 1; k < levels.length; k++) if (levels[k] && levels[k] <= own) return k;
  return levels.length;
}
