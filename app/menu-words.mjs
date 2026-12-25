// 메뉴 항목 글자와 메뉴 모양 규칙 한 곳(V91-MU1, 2026-12-08 사용자 결정 "모두 ㅇ" — 조사·제안 docs/qa/menu-audit-20261208.md).
// 같은 일을 화면마다 다른 말로 부르던 것(이름 수정·이름 고치기·받기·휴지통·…에서 빼기·노트로 만들기 등)을 이 글자 하나로 맞춘다.
// 화면 파일은 메뉴 항목 글자를 여기서 읽는다. 기준표: docs/design/ui-words.md '메뉴 항목 말(MU1)' · 규칙: docs/design/standard-interactions.md 19절(MN).
// DOM 없이 읽히는 순수 모듈(시험이 그대로 읽는다).

export const MENU_WORDS = Object.freeze({
  open: '열기',
  openBig: '크게 보기',
  openDrive: 'Drive에서 열기', // '드라이브에서 열기'·'Drive 원본 열기' 아님(라-15)
  download: '다운로드', // 파일을 기기로(2026-12-25 사용자 결정, 옛 '내려받기') — 업로드와 짝. AI 요약 [받기]는 다른 뜻이라 그대로(라-2)
  downloadMany: '여러 개 다운로드',
  rename: '이름 바꾸기', // 이름 수정·이름 고치기·이름 아님(라-1)
  remove: '빼기', // 원본은 두고 목록·보고·칸에서만 뺀다. 어디서 빼는지는 메뉴 머리·안내에(라-4)
  delete: '삭제', // 휴지통으로 가는 것도 [삭제](라-3)
  deleteForever: '영구 삭제', // 휴지통 안에서만(바로 삭제 아님)
  newFolder: '새 폴더', // 새 하위 폴더·안에 새 폴더·맨 위에 새 폴더 아님 — 자리는 누른 곳이 정한다(라-6)
  moveToFolder: '폴더로 옮기기…', // 옮기기·옮기기…·폴더로 옮기기 ›·폴더로 아님 — 늘 '옮길 곳' 창 하나(라-7)
  color: '색 선택…',
  nameSort: '이름 순으로 정리', // 그 폴더 바로 안의 하위 폴더·파일·노트를 이름 순(숫자는 크기대로)으로 다시 늘어놓고 저장(FOLDSORT112·FOLDSORT2)
  toNote: '노트로', // 노트로 만들기·노트로 보내기·노트로 옮기기 아님(라-8)
  noteContinue: '노트로 이어 쓰기', // 밑줄 메뉴: 새 노트 + 연결(요청 4325, 옛 [노트로] 합침)
  toDay: '하루 기록으로', // 하루 기록으로 보내기·하루 기록에 넣기 아님(라-8)
  link: '연결하기', // 기록을 다른 기록에 이어 붙임(라-9)
  unlink: '연결 해제', // 이어 붙인 것을 뗌(연결 빼기 아님)
  disconnect: '연결 끊기', // 바깥 서비스 계정 연결을 끊음
  sortModified: '수정한 날', // 정렬: 수정일·수정한 날 순 아님(라-12)
  select: '선택', // 고르기 갈래(라-14, ui-words '고르기' 행)
  selectAll: '모두 선택',
  barSelectAll: '전체 선택', // 고르기 막대의 켜고 끄는 칸만
  selectEnd: '선택 끝내기', // 선택 풀기·선택 해제 아님
});

// 조직 관리 화면 ⋯ 항목과 '목록 구분'(내 조직 목록을 칸으로 나누는 것, 값은 org_order 그대로) 글자 한 곳(ORGM1, 2026-12-09 사용자 결정 — 요청 3940번).
// 차례·구분선: [새 담당조직 · 목록 구분 만들기] ─ [설정…] ─ [여러 개 선택 · 휴지통]
// MNU2(요청 3791번 ⑤): 설정성 세 줄(쟁의 단계 관리 · 첨부 파일 저장 폴더… · '연락 없는 조직' 기준)은 [설정…] 하위 창(공용 고르기 창) 하나에 모았다.
// (그리는 곳 suborganizations.js screenMenuHtml). 부서·노조 묶음 만들기·'내 묶음' 칸은 화면에서 내렸다(서버 app_collab_*는 그대로).
// '새 담당조직'·'쟁의 단계 관리'·''연락 없는 조직' 기준'은 노조 색 낱말이라 부르는 곳(suborganizations.js)에 word('…') 글자 그대로 둔다
// (기록+ 금지어 검사 scripts/check-girok-words.mjs는 word() 안의 글자만 통과시키고, 사람마다 고친 이름도 그릴 때 읽어야 한다).
export const ORG_MENU_WORDS = Object.freeze({
  newSection: '목록 구분 만들기',
  renameSection: '목록 구분 이름 바꾸기',
  ungroupSection: '목록 구분 풀기',
  section: '목록 구분', // 목록 머리·알림·창 칸 이름에 쓰는 이름(옛 '묶음')
  filesFolderTitle: '첨부 파일 저장 폴더', // 창 제목(하위 창을 여는 메뉴 줄은 끝에 '…' — 아래 ORG_FILES_FOLDER_ITEM)
  settings: '설정', // 창 제목(메뉴 줄은 끝에 '…' — 아래 ORG_SETTINGS_ITEM)
  pick: '여러 개 선택', // 고른 뒤 고르기 막대에서 [삭제](옛 '여러 개 선택해 삭제')
  trash: '휴지통',
});

// 메뉴 모양 규칙(standard-interactions.md 19절):
// MN1 한 메뉴는 구분선 빼고 8줄 안쪽 · MN2 같은 갈래가 3줄 이상이면 '…' 하위 창 하나 · MN3 항목 1개짜리 ⋯는 두지 않고 바깥 단추로 · MN4 하위 창을 여는 항목 표시는 늘 '…'.
export const MENU_RULES = Object.freeze({maxItems: 8, groupMin: 3, minItems: 2, more: '…'});
const OLD_MORE = /\s*[\u203A\u25B8>]\s*$/; // 옛 하위 창 표시(꺾쇠·세모·>)

// MN4: 하위 창(작은 메뉴·고르기 창)을 여는 항목의 보이는 글자. 끝의 옛 표시(꺾쇠·세모)는 떼고 '…' 하나만 붙인다.
export function subLabel(label) {
  const s = String(label ?? '').replace(OLD_MORE, '').replace(/\s*(?:…|\.\.\.)$/, '');
  return s ? s + MENU_RULES.more : s;
}

// 항목 표 [{label|text, sep?, popup?}] 하나가 규칙을 어기는 곳을 돌려준다(시험·개발 확인용). 구분선만 있는 항목({sep:true}이고 글자 없음)은 세지 않는다.
// opts.group: 항목 → 갈래 이름(같은 갈래 3줄 이상이면 MN2), opts.single: 항목 1개가 정상인 곳(우클릭만 있고 ⋯ 그림이 없는 줄 — 다-3)
export function menuRuleIssues(items, {group = null, single = false} = {}) {
  const list = (items || []).filter(Boolean).filter(it => String(it.label ?? it.text ?? '').trim());
  const out = [];
  if (list.length > MENU_RULES.maxItems) out.push(`MN1: ${list.length}줄(8줄 안쪽)`);
  if (!single && list.length > 0 && list.length < MENU_RULES.minItems) out.push('MN3: 항목 1개짜리 메뉴 — 바깥 단추로');
  if (group) {
    const n = new Map();
    for (const it of list) { const g = group(it); if (g) n.set(g, (n.get(g) || 0) + 1); }
    for (const [g, c] of n) if (c >= MENU_RULES.groupMin) out.push(`MN2: '${g}' 갈래 ${c}줄 — '…' 하위 창 하나로`);
  }
  for (const it of list) {
    const t = String(it.label ?? it.text ?? '');
    if (OLD_MORE.test(t)) out.push(`MN4: '${t}' — 하위 창 표시는 '…'`);
    else if (it.popup && !t.endsWith(MENU_RULES.more)) out.push(`MN4: '${t}' — 하위 창을 여는 항목은 '…'로 끝남`);
  }
  return out;
}

// ORGM1: 조직 관리 ⋯ [첨부 파일 저장 폴더…](하위 창을 여는 줄이라 MN4 '…').
export const ORG_FILES_FOLDER_ITEM = subLabel(ORG_MENU_WORDS.filesFolderTitle);
export const ORG_SETTINGS_ITEM = subLabel(ORG_MENU_WORDS.settings);
