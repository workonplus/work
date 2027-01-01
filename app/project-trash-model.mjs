import {word as brandWord} from './brand/brand.mjs';
// TRASH-삭제휴지통 2단계 + TRASH-화면2: 휴지통 화면의 순수 규칙(화면·네트워크 없음). 시험이 직접 읽는다.
// 서버 쪽은 app_trash_list / app_trash_restore / app_trash_purge (p_kind = 프로젝트·담당조직·사업 보고·자료실 폴더) 뿐이고, 이 파일은
// 그 응답과 오류를 화면 글로 바꾸고 "휴지통을 쓸 수 있는가"를 종류마다 한 곳에서 판정한다. 브라우저 저장소는 쓰지 않는다.

export const TRASH_KIND = 'project';
export const TRASH_KINDS = Object.freeze(['project', 'organization', 'report', 'library_folder', 'note', 'share_page', 'org_record', 'project_record', 'bargaining_case', 'document']);
// 종류 이름(화면 글). 사업 보고는 화면 어디서나 '사업 보고'라고 부른다.
export const TRASH_KIND_LABEL = Object.freeze({project: brandWord('사업영역'), organization: brandWord('담당조직'), report: brandWord('사업 보고'), library_folder: '업무 자료 폴더', note: '노트·잊지 말기', share_page: '공유 페이지', org_record: brandWord('조직 기록'), project_record: brandWord('사업 기록'), bargaining_case: brandWord('교섭 건'), document: '업무 자료', reading: '저장한 글'});
// TRASH-저장한글(이슈 #3636 4단계): 저장한 글 휴지통(종류 reading)은 저장한 글 화면 폴더 나무 맨 아래 '휴지통 N' 창에만 보인다(사업 관리 보관 창 [휴지통] 탭의 TRASH_KINDS에는 넣지 않음).
export const READING_TRASH_KIND = 'reading';
// 저장한 글 휴지통의 C15 우클릭 이름·창 뒤로가기 칸 이름(화면과 휴지통 창이 함께 쓴다 — 화면은 창 모듈을 첫 그림에 부르지 않는다).
export const READING_TRASH_KEY = 'reading-trash';
// TRASH-자료실자료 ③: 업무 자료(app_documents) 휴지통. 업무 자료 화면 '휴지통 N' 창(library-trash.js)과 사업 관리 보관 창 [휴지통] 탭 두 곳에 보인다.
export const DOCUMENT_TRASH_KIND = 'document';
export const DOCUMENT_TRASH_KEY = 'library-trash';

// 판정은 목록 호출 결과 하나로 한다. ready = 목록을 받음(함수가 있음), missing = 함수 없음(DB 미적용), failed = 그 밖의 실패.
export const TRASH_STATE = Object.freeze({ UNKNOWN: 'unknown', READY: 'ready', MISSING: 'missing', FAILED: 'failed' });

// 판단 근거(DB 적용 전): 프로젝트 휴지통만 아는 옛 app_trash_list는 다른 종류를 받으면 TRASH_KIND_UNKNOWN(22023)으로 거절한다.
// 그 신호는 "이 종류는 아직 휴지통이 없다"는 뜻이라 MISSING으로 본다. 그때 [삭제]를 보내면 휴지통이 아니라 진짜 삭제가 되므로
// 화면은 삭제 요청을 보내지 않는다. 종류가 프로젝트일 때의 TRASH_KIND_UNKNOWN은 있을 수 없는 오류라 FAILED로 둔다.
export function classifyTrashError(error, kind = TRASH_KIND) {
  const status = Number(error?.status || 0);
  const text = `${error?.message || ''} ${error?.code || ''} ${error?.details || ''}`;
  if (status === 404 || /PGRST202|Could not find the function|schema cache/i.test(text)) return TRASH_STATE.MISSING;
  if (kind !== TRASH_KIND && /TRASH_KIND_UNKNOWN/.test(text)) return TRASH_STATE.MISSING;
  return TRASH_STATE.FAILED;
}

// 배열이 아닌 응답(null 등)은 휴지통 목록으로 보지 않는다. 그때는 기존 삭제 문구를 쓴다.
export function classifyTrashList(data) {
  return Array.isArray(data) ? TRASH_STATE.READY : TRASH_STATE.MISSING;
}

function reportTitle(row) {
  const series = String(row.series_name || '').trim();
  const title = String(row.title || '').trim();
  const round = Number(row.round_no) > 0 ? ` ${Number(row.round_no)}회` : '';
  return (series ? `${series}${round}` : title) || brandWord('이름 없는 사업 보고');
}

// 노트·업데이트 줄 이름: 제목, 없으면 본문 앞부분 미리보기, 둘 다 없으면 안내 이름.
function noteTitle(row) {
  return String(row.title || '').trim() || String(row.preview || '').trim() || (row.note_kind === 'note' ? '이름 없는 노트' : '내용 없는 글');
}
export const noteKindWord = (noteKind) => (noteKind === 'note' ? '노트' : '잊지 말기');
// 공유 페이지: 휴지통에 넣기 전 상태(초안·게시·보관) 이름. 모르는 값은 빈 글(표시 안 함).
export const sharePrevWord = (prev) => (prev === 'published' ? '게시 중이던 페이지' : prev === 'archived' ? '보관함에 있던 페이지' : prev === 'draft' ? '초안' : '');
// TRASH-조직기록 ②: 조직 기록 휴지통(종류 org_record)은 세 표 묶음이다. 줄마다 어느 표인지(update·memo·timeline)와 그 이름.
export const ORG_RECORD_TABLES = Object.freeze(['update', 'memo', 'timeline']);
export const orgRecordWord = (table) => (table === 'memo' ? '메모' : table === 'timeline' ? '타임라인 항목' : '기록');
const objectJosa = (word) => (/[가-힣]$/.test(word) && (word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '을' : '를');
// 조직 기록 줄 이름: 제목(메모·타임라인), 없으면 본문 앞부분, 둘 다 없으면 안내 이름.
function orgRecordTitle(row) {
  return String(row.title || '').trim() || String(row.preview || '').trim() || `내용 없는 ${orgRecordWord(row.table)}`;
}
// TRASH-사업기록 ②: 사업 기록 휴지통(종류 project_record)도 세 표 묶음이다. 줄마다 어느 표인지(record = 사업 기록 줄·progress = 진행 기록·workstream = 진행상황).
export const PROJECT_RECORD_TABLES = Object.freeze(['record', 'progress', 'workstream']);
export const projectRecordWord = (table) => (table === 'progress' ? '진행 기록' : table === 'workstream' ? '진행상황' : brandWord('사업 기록'));
// 저장한 글 줄 이름: 제목, 없으면 매체, 둘 다 없으면 주소.
function readingTitle(row) {
  return String(row.title || '').trim() || String(row.site || '').trim() || String(row.url || '').trim() || '제목 없는 글';
}
// 업무 자료 줄 이름: 제목, 없으면 파일 이름.
function documentTitle(row) {
  return String(row.title || '').trim() || String(row.file_name || '').trim() || '이름 없는 자료';
}
function projectRecordTitle(row) {
  return String(row.title || '').trim() || String(row.preview || '').trim() || `내용 없는 ${projectRecordWord(row.table)}`;
}

// kind를 주면 그 종류의 줄만, null을 주면 모든 종류. 줄마다 kind를 붙인다(프로젝트 줄 모양은 그대로).
export function normalizeTrashRows(data, kind = TRASH_KIND) {
  if (!Array.isArray(data)) return [];
  const want = (row) => (kind ? (row.kind || TRASH_KIND) === kind : TRASH_KINDS.includes(row.kind || TRASH_KIND));
  return data
    .filter((row) => row && row.id && want(row))
    .map((row) => {
      const rowKind = row.kind || TRASH_KIND;
      return {
        id: String(row.id),
        kind: rowKind,
        name: rowKind === 'report' ? reportTitle(row) : rowKind === 'note' ? noteTitle(row) : rowKind === 'org_record' ? orgRecordTitle(row) : rowKind === 'project_record' ? projectRecordTitle(row) : rowKind === READING_TRASH_KIND ? readingTitle(row) : rowKind === DOCUMENT_TRASH_KIND ? documentTitle(row) : rowKind === 'bargaining_case' ? String(row.title || '').trim() || brandWord('이름 없는 교섭 건') : rowKind === 'share_page' ? String(row.title || '').trim() || '제목 없음' : String(row.name || '').trim() || '이름 없음',
        parent_id: row.parent_id || null,
        deleted_at: row.deleted_at || null,
        child_count: Math.max(0, Number(row.child_count) || 0),
        file_count: Math.max(0, Number(row.file_count) || 0),
        // 지운 노트의 폴더 두 칸(잠근 폴더 판정용, DB 20270214000000). 칸이 없는 서버면 null = 모름.
        place: rowKind === 'note' && 'folder_id' in row ? {metadata: {folder_id: row.folder_id ?? null, folder: row.folder ?? null}} : null,
        note_kind: rowKind === 'note' ? (row.note_kind === 'note' ? 'note' : 'basket') : '',
        link_count: Math.max(0, Number(row.link_count) || 0),
        prev_status: rowKind === 'share_page' ? (['draft', 'published', 'archived'].includes(row.prev_status) ? row.prev_status : '') : '',
        parent_in_trash: row.parent_in_trash === true,
        org_table: rowKind === 'org_record' ? (ORG_RECORD_TABLES.includes(row.table) ? row.table : 'update') : '',
        organization_id: rowKind === 'org_record' ? String(row.organization_id || '') : '',
        organization_name: rowKind === 'org_record' ? String(row.organization_name || '').trim() : '',
        project_table: rowKind === 'project_record' ? (PROJECT_RECORD_TABLES.includes(row.table) ? row.table : 'record') : '',
        project_id: rowKind === 'project_record' ? String(row.project_id || '') : '',
        project_name: rowKind === 'library_folder' || rowKind === 'project_record' ? String(row.project_name || '').trim() : '',
      };
    })
    .sort((a, b) => String(b.deleted_at || '').localeCompare(String(a.deleted_at || '')) || a.id.localeCompare(b.id));
}

// 종류별로 따로 읽은 상태를 한 장으로 합친다. 하나라도 READY면 휴지통 탭을 연다(준비 중인 종류는 목록만 비어 있다).
// READY가 하나도 없으면: FAILED가 있으면 FAILED(다시 시도), 아니면 MISSING.
export function mergeTrashStates(states) {
  const list = Object.values(states || {});
  if (!list.length || list.includes(TRASH_STATE.UNKNOWN)) return TRASH_STATE.UNKNOWN;
  if (list.includes(TRASH_STATE.READY)) return TRASH_STATE.READY;
  return list.includes(TRASH_STATE.FAILED) ? TRASH_STATE.FAILED : TRASH_STATE.MISSING;
}

// 삭제 창 글. 휴지통을 쓸 수 있을 때만 휴지통 문구를 쓰고, 아니면 지금 동작(바로 지움)에 맞는 기존 문구를 쓴다.
export function deleteDialogText({ trash, name, isChild, childCount }) {
  const label = isChild ? brandWord('하위 사업영역') : brandWord('사업영역');
  if (trash === TRASH_STATE.READY) {
    const kids = childCount ? brandWord` 하위 사업영역 ${childCount}개도 함께 옮겨지고,` : '';
    return {
      title: name,
      message: `${label}을 휴지통으로 옮깁니다.${kids} 연결된 기록은 그대로 남습니다. 휴지통에서 되돌릴 수 있습니다.`,
      note: '',
      button: '휴지통으로 옮기기',
      busy: '옮기는 중…',
    };
  }
  return {
    title: name,
    message: `${label}을 삭제합니다.${childCount ? brandWord` 하위 사업영역 ${childCount}개도 함께 삭제됩니다.` : ''}`,
    note: brandWord('연결된 할 일·일정·사업 보고·자료·게시물은 삭제하지 않고 사업영역 연결만 해제함. 사업영역 전용 진행기록·주요 일정·의견은 함께 삭제됨.'),
    button: '삭제',
    busy: '삭제 중…',
  };
}

// 담당조직·사업 보고·자료실 폴더 [삭제]의 글. 휴지통에 들어갔다는 안내는 목록으로 확인한 뒤에만 한다.
// detail: 자료실 폴더의 {folders, files}(아래 폴더 수·그 안 자료 수).
export function otherDeleteText(kind, name, detail = null) {
  const shown = String(name || '').trim();
  const q = shown ? `“${shown}” ` : '';
  if (kind === 'organization') {
    return {
      confirm: brandWord`${q}담당조직을 휴지통으로 옮길까요?\n연결된 기록·담당자·타임라인은 그대로 남고, 휴지통에서 되돌릴 수 있습니다.`,
      moved: brandWord('담당조직을 휴지통으로 옮겼습니다.'),
    };
  }
  if (kind === 'library_folder') {
    const inside = [detail?.folders ? `아래 폴더 ${detail.folders}개` : '', detail?.files ? `자료 ${detail.files}개` : ''].filter(Boolean).join('·');
    return {
      confirm: `${q}폴더를 휴지통으로 옮길까요?${inside ? `\n${inside}도 함께 들어가고, 자료는 업무 자료 목록에서 함께 숨습니다.` : ''}\n자료와 Drive 파일은 삭제되지 않고, 휴지통에서 되돌리면 원래 자리로 돌아옵니다.`,
      moved: '폴더를 휴지통으로 옮겼습니다.',
    };
  }
  if (kind === 'note') {
    const word = noteKindWord(detail?.noteKind);
    const files = detail?.attachments ? `\n첨부 파일 ${detail.attachments}개는 Drive에 그대로 남습니다.` : '';
    const links = detail?.links ? `\n연결된 ${detail.links}곳은 그대로 이어져 있고, 휴지통에서 되돌리면 원래 자리로 돌아옵니다.` : '\n휴지통에서 되돌릴 수 있습니다.';
    const subs = detail?.subnotes ? `\n하위 노트 ${detail.subnotes}개도 함께 들어가고, 되돌리면 함께 돌아옵니다.` : ''; // NT3: 서버가 하위 노트를 함께 휴지통에
    return {
      confirm: `${q}${word}를 휴지통으로 옮길까요?${subs}${files}${links}`,
      moved: `${word}를 휴지통으로 옮겼어요.`,
    };
  }
  if (kind === 'org_record') {
    // 조직 기록·메모·타임라인: [삭제]는 되돌리기 알림이 있어 확인 없이 휴지통으로 간다(K1). confirm은 되돌리기가 없을 때만 쓴다.
    const word = orgRecordWord(detail?.table);
    return {
      confirm: `${q}${word}${objectJosa(word)} 휴지통으로 옮길까요?\n휴지통에서 되살릴 수 있어요.`,
      moved: `${word}${objectJosa(word)} 휴지통으로 옮겼어요.`,
    };
  }
  if (kind === 'project_record') {
    // 사업 기록 줄·진행 기록·진행상황: [삭제]는 되돌리기 알림이 있어 확인 없이 휴지통으로 간다(K1, 조직 기록과 같음). confirm은 되돌리기가 없을 때만 쓴다.
    const word = projectRecordWord(detail?.table);
    return {
      confirm: `${q}${word}${objectJosa(word)} 휴지통으로 옮길까요?\n휴지통에서 되살릴 수 있어요.`,
      moved: `${word}${objectJosa(word)} 휴지통으로 옮겼어요.`,
    };
  }
  if (kind === READING_TRASH_KIND) {
    // 저장한 글(직접 넣은 글): [삭제]는 되돌리기 알림이 있어 확인 없이 휴지통으로 간다(K1). confirm은 되돌리기가 없을 때만 쓴다.
    return {
      confirm: `${q}글을 휴지통으로 옮길까요?\n휴지통에서 되살릴 수 있어요.`,
      moved: '글을 휴지통으로 옮겼어요.',
    };
  }
  if (kind === DOCUMENT_TRASH_KIND) {
    // 업무 자료: [삭제]는 되돌리기 알림이 있어 확인 없이 휴지통으로 간다(K1). confirm은 되돌리기가 없을 때만 쓴다.
    return {
      confirm: `${q}자료를 휴지통으로 옮길까요?\n휴지통에서 되살릴 수 있어요.`,
      moved: '자료를 휴지통으로 옮겼어요.',
    };
  }
  if (kind === 'share_page') {
    const live = detail?.status === 'published' ? '\n게시가 멈춰 링크로 보던 사람도 볼 수 없게 되고, 휴지통에서 되돌리면 같은 링크가 다시 열립니다.' : '\n휴지통에서 되돌릴 수 있습니다.';
    return {
      confirm: `${q}공유 페이지를 휴지통으로 옮길까요?\n링크·사진은 삭제되지 않습니다.${live}`,
      moved: '공유 페이지를 휴지통으로 옮겼어요.',
    };
  }
  return {
    confirm: brandWord`${q}사업 보고를 휴지통으로 옮길까요?\n후속 할 일은 Google 할 일에 남고 자료 파일은 삭제하지 않습니다. 휴지통에서 되돌릴 수 있습니다.`,
    moved: brandWord('사업 보고를 휴지통으로 옮겼습니다.'),
  };
}

// 휴지통 확인이 끝나기 전에는 삭제를 보내지 않는다. 이유별 글.
export function otherDeleteBlockedText(kind, state) {
  if (state === TRASH_STATE.MISSING) return `${TRASH_KIND_LABEL[kind]} 휴지통은 준비 중입니다. 준비가 끝나기 전에는 삭제할 수 없어요.`;
  return '휴지통 상태를 확인하지 못해 삭제하지 않았어요. 잠시 뒤 다시 시도해 주세요.';
}

export const TRASH_TEXT = Object.freeze({
  MOVED: '휴지통으로 옮겼습니다.',
  DELETED: brandWord('사업영역을 삭제했습니다.'),
  RESTORED: brandWord('사업영역을 되돌렸습니다.'),
  PURGED: '영구 삭제했습니다.',
  PREPARING: '휴지통은 준비 중입니다.',
  LOAD_FAILED: '휴지통을 불러오지 못했어요.',
  // 서버가 하루 한 번 30일 지난 휴지통 행을 영구 삭제한다(private.app_trash_auto_purge, docs/design/trash-standard.md 6-3·3-2절). 휴지통 머리 아래 작은 회색 한 줄(설계 글 '지워져요'는 ui-words 기준 '삭제'로).
  AUTO_PURGE: '30일 지나면 저절로 삭제돼요',
  PARENT_FIRST: brandWord('상위 사업영역을 먼저 되돌려 주세요.'),
  NOT_FOUND: '이미 휴지통에 없어요. 목록을 다시 불러왔습니다.',
  UNDO_DONE: '되돌렸습니다.',
  UNDO_FAILED: '되돌리지 못했어요.',
  NOT_CONFIRMED: '삭제 요청은 보냈지만 휴지통에서 확인하지 못했어요. 보관 창의 휴지통을 확인해 주세요.',
  PARENT_FIRST_FOLDER: '상위 폴더를 먼저 되돌려 주세요.',
  PARENT_FIRST_ORG: brandWord('담당조직을 먼저 되살려 주세요.'),
  PARENT_FIRST_PROJECT: brandWord('사업영역을 먼저 되살려 주세요.'),
  FOLDER_DEPTH: '폴더 단 제한을 넘어 되돌리지 못했어요. 위 폴더를 옮긴 뒤 다시 시도해 주세요.',
  NAME_TAKEN: '같은 이름이 이미 있어 되돌리지 못했어요. 이름을 바꾼 뒤 다시 시도해 주세요.',
});

// 위 단계가 아직 휴지통일 때 먼저 되돌리라는 안내(프로젝트는 상위 프로젝트, 자료실 폴더는 상위 폴더).
export const parentFirstText = (kind) => (kind === 'library_folder' ? TRASH_TEXT.PARENT_FIRST_FOLDER : kind === 'org_record' ? TRASH_TEXT.PARENT_FIRST_ORG : kind === 'project_record' ? TRASH_TEXT.PARENT_FIRST_PROJECT : TRASH_TEXT.PARENT_FIRST);

export const restoredText = (kind) => (kind === 'org_record' || kind === 'project_record' ? '기록을 되살렸어요.' : kind === READING_TRASH_KIND ? '글을 되살렸어요.' : kind === DOCUMENT_TRASH_KIND ? '자료를 되살렸어요.' : kind === 'bargaining_case' ? brandWord('교섭 건을 되살렸어요.') : kind === 'share_page' ? '공유 페이지를 되돌렸습니다.' : kind === 'note' ? '글을 되돌렸습니다.' : kind === 'organization' ? brandWord('담당조직을 되돌렸습니다.') : kind === 'report' ? brandWord('사업 보고를 되돌렸습니다.') : kind === 'library_folder' ? '폴더를 되돌렸습니다.' : TRASH_TEXT.RESTORED);

// 서버 오류 코드(메시지 첫머리)를 화면 글로 바꾼다. 모르는 오류는 일반 문구로 둔다. kind를 주면 '먼저 되돌리기' 글을 그 종류에 맞춘다.
export function trashErrorText(error, fallback = '처리하지 못했어요. 다시 시도해 주세요.', kind = null) {
  const message = String(error?.message || '');
  if (/TRASH_PARENT_IN_TRASH/.test(message)) return kind ? parentFirstText(kind) : TRASH_TEXT.PARENT_FIRST;
  if (/TRASH_NOT_FOUND/.test(message)) return TRASH_TEXT.NOT_FOUND;
  if (/LIB_FOLDER_DEPTH/.test(message)) return TRASH_TEXT.FOLDER_DEPTH;
  if (/TRASH_KIND_UNKNOWN/.test(message)) return fallback;
  // 되돌릴 때 같은 이름이 이미 있어 막히는 경우(고유 제약 23505). 서버가 막으면 일상어로 안내한다.
  if (error?.code === '23505' || /23505|duplicate key|unique constraint/i.test(`${message} ${error?.details || ''}`)) return TRASH_TEXT.NAME_TAKEN;
  return fallback;
}

export function purgeConfirmText(row) {
  if (row.kind === 'organization') {
    return brandWord`“${row.name}” 담당조직을 영구 삭제할까요?\n조직에 달린 기록·담당자·타임라인·쟁의단계와 메모·원장 연결이 함께 삭제되며 되돌릴 수 없어요.`;
  }
  if (row.kind === 'report') {
    return brandWord`“${row.name}” 사업 보고를 영구 삭제할까요?\n보고에 달린 댓글·원장 연결이 함께 삭제되며 되돌릴 수 없어요. 후속 할 일(Google 할 일)과 자료 파일은 삭제하지 않아요.`;
  }
  if (row.kind === 'org_record') {
    const word = orgRecordWord(row.org_table);
    return `“${row.name}” ${word}${objectJosa(word)} 영구 삭제할까요?\n삭제하면 되돌릴 수 없어요.`;
  }
  if (row.kind === 'project_record') {
    const word = projectRecordWord(row.project_table);
    return `“${row.name}” ${word}${objectJosa(word)} 영구 삭제할까요?\n삭제하면 되돌릴 수 없어요.`;
  }
  if (row.kind === 'bargaining_case') {
    // TRASH-교섭 건(요청 #4399): 교섭 건 한 건. 위임장·인준투표 차수·자료 연결 줄이 함께 지고, 자료실 자료 파일은 남는다.
    return brandWord`“${row.name}” 교섭 건을 영구 삭제할까요?\n위임장·인준투표 기록과 자료 연결이 함께 삭제되며 되돌릴 수 없어요. 업무 자료의 파일은 남아요.`;
  }
  if (row.kind === READING_TRASH_KIND) {
    return `“${row.name}” 글을 영구 삭제할까요?\n그은 밑줄·댓글은 노트에 남고, 글은 되돌릴 수 없어요.`;
  }
  if (row.kind === DOCUMENT_TRASH_KIND) {
    // 파일은 서버(document-actions purge)가 Drive 휴지통으로 보낸다. 연결만 한 원본·다른 기록이 쓰는 파일은 그대로 둔다.
    return `“${row.name}” 자료를 영구 삭제할까요?\n분류·연결·브리핑이 함께 삭제되고 되돌릴 수 없어요. 파일은 Drive 휴지통으로 가요(연결만 한 원본은 그대로).`;
  }
  if (row.kind === 'repeat_track') {
    // HAB-지우기(요청 4285): 습관 항목. child_count = 함께 숨은 '했음' 날 수(서버 app_trash_list).
    return `“${row.name}”을(를) 영구 삭제할까요?\n${row.child_count ? `기록 ${row.child_count}일도 함께 삭제되고 ` : ''}되돌릴 수 없어요.`;
  }
  if (row.kind === 'share_page') {
    return `“${row.name}” 공유 페이지를 영구 삭제할까요?\n페이지·링크${row.file_count ? `·사진 ${row.file_count}장` : '·사진'}이 모두 삭제되고 되돌릴 수 없어요.`;
  }
  if (row.kind === 'note') {
    return `“${row.name}” ${noteKindWord(row.note_kind)}를 영구 삭제할까요?\n${row.link_count ? brandWord`조직·사업영역·사업 보고 연결 ${row.link_count}곳도 함께 삭제되고 ` : ''}되돌릴 수 없어요.${row.file_count ? ` 첨부 파일 ${row.file_count}개는 Drive에 그대로 남습니다.` : ''}`;
  }
  if (row.kind === 'library_folder') {
    const inside = [row.child_count ? `아래 폴더 ${row.child_count}개` : '', row.file_count ? `자료 ${row.file_count}개` : ''].filter(Boolean).join('·');
    return `“${row.name}” 폴더를 영구 삭제할까요?\n폴더만 삭제되고${inside ? ` 안의 ${inside}는` : ' 안의 것은'} 한 단 위로 올라갑니다. 자료와 Drive 파일은 삭제하지 않으며 폴더는 되돌릴 수 없어요.`;
  }
  const kids = row.child_count ? brandWord`\n함께 든 하위 사업영역 ${row.child_count}개도 삭제됩니다.` : '';
  return brandWord`“${row.name}” 사업영역을 영구 삭제할까요?${kids}\n연결된 할 일·일정·사업 보고·자료·게시물은 삭제하지 않고 사업영역 연결만 풀립니다. 사업영역 전용 진행기록·주요 일정·의견은 함께 삭제되며 되돌릴 수 없어요.`;
}

// 휴지통에 들어간 담당조직을 가리키는 연결의 이름자리. 조직 목록을 이미 읽었는데 이 조직만 없으면 휴지통에 있다.
export function missingOrganizationLabel(listLoaded) {
  return listLoaded ? brandWord('휴지통의 담당조직') : brandWord('담당조직');
}

// 모달 위쪽 단추 줄(보관 / 휴지통) 이름. 보관이 없고 휴지통만 있으면 휴지통만 보인다.
export function archiveButtonLabel({ archived, trashCount, trash }) {
  const parts = [];
  if (archived > 0) parts.push(`보관 ${archived}`);
  if (trash === TRASH_STATE.READY && trashCount > 0) parts.push(`휴지통 ${trashCount}`);
  return parts.join(' · ');
}

// 단추를 눌렀을 때 먼저 보일 탭: 보관이 있으면 보관, 없으면 휴지통.
export function firstArchiveTab({ archived }) {
  return archived > 0 ? 'archive' : 'trash';
}
