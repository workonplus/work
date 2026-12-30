// S70-73 LIB-드라이브자동등록(사용자 11/26 08:52 "자동으로 들어오게해야지 메뉴 없애고"):
// 구글 드라이브 'WORK ON+ › 자료실' 폴더(app_drive_settings.library_folder_id)와 그 하위 폴더 안에, 앱을 거치지 않고 생긴 파일을
// 같은 자리 자료실 폴더의 자료로 저절로 등록한다. 자료실 ⋯ [드라이브에서 가져오기](S69-25)는 지웠다.
//
// 언제: 화면이 자료실을 열 때 library-files POST {action:'drive-auto'} 한 번(버튼 없음). 예약 작업(cron)은 쓰지 않는다 — 남의 구글 연결로
//   서버가 몰래 읽지 않고, 그 사람이 로그인해 자료실을 열 때 그 사람 연결로만 읽는다.
// 무엇을 '바뀐 것'으로 보나: 마지막 확인 시각·위치 대신 '자료실 나무 안 파일 id' 와 '이미 등록된 자료 파일 id' 를 견준다.
//   등록 여부 자체가 서버(DB)에 저장된 확인 결과다. 시각(modifiedTime)으로 거르면 다른 곳에서 옮겨 넣은 파일(수정일이 옛날)을 놓치고,
//   Drive changes 목록은 드라이브 전체 변경이라 자료실 나무 밖 일까지 읽게 되므로 쓰지 않는다. 한 번에 다 못 훑으면(more) 화면이 이어서 부른다.
// DRIVEIN126(요청 #4719 '드라이브로 넣은 자료가 저절로 안 들어옴'): '언제'를 화면이 열려 있는 동안으로 넓혔다(app/library-drive-auto.mjs — 열 때·다시
//   보일 때·폴더를 열 때). 만든 지 얼마 안 돼 건너뛴 파일이 있으면 wait_ms(그 파일이 들어올 수 있을 때까지)를 돌려주고 화면이 그때 다시 부른다.
//   훑기는 폴더 먼저·파일 나중(walk), 넣기는 못 넣는 줄 하나가 같은 묶음을 막지 않게 한 줄씩 다시(insertDocs), 드라이브 맞추기와 같은 작업공간 잠금을 쓴다
//   (더 자주 부르므로 두 창·두 기기가 겹쳐 같은 파일을 두 번 넣지 않게).
//
// 규칙(한 곳):
// - 작업공간·구글 연결은 서버가 정한다(로그인한 사람의 owner 작업공간, 그 작업공간 자기 연결). 화면이 보내는 값은 action 하나뿐.
// - 'WORK ON+ › 자료실' 아래만. 그 아래 앱 폴더('정리 대기'·'할 일 첨부'·'노트 첨부'·'일정 첨부'·바구니·백업 등, 앱 표식 kptu_* 폴더,
//   설정에 저장된 다른 앱 폴더 id)는 통째로 들어가지 않는다.
// - 넣지 않는 것: 공용 거름(drive-skip.mjs + S70-69 _shared/drive-hidden-files.mjs — 폴더·바로가기·0바이트·앱 임시 문서·열쇠·비밀번호·
//   비밀값 보관 폴더 안·운영 문서·앱 표식),
//   이미 자료실에 있는 드라이브 파일(지금 파일 + 교체로 남긴 옛 파일), 할 일·노트 첨부로 쓰는 파일,
//   막 만든 파일(youngMs, 앱이 올리는 중 — 드라이브에 파일을 만든 뒤 자료 행을 넣으므로 그 사이를 겹치지 않게. 다음 열 때 들어감).
// - V93-LB2(요청 #3838, 사용자 결정 2026-12-09 "추천대로" ③ — 자료실 나무에 보이는 것은 업무 자료에도): 남이 올린 파일(ownedByMe 거짓,
//   공유받은 파일)과 자료실 자료와 내용(md5 + 크기)이 같은 파일도 넣는다(예전 S70-73의 '남의 파일'·'같은 내용' 빼기를 없앰).
//   남의 파일은 앱에서 지워도 드라이브 원본은 두고(_shared/basket-file-origin.ts — 내 파일 아님 = 'linked_original'),
//   이름 바꾸기는 서버가 거절하고(document-actions/file-rename.ts DRIVE_NOT_OWNER), 드라이브 맞추기는 옮기지 않는다(_shared/library-mirror.mjs not_owned).
// - 자리: 파일의 드라이브 부모 폴더와 짝인 자료실 폴더(app_library_folders.drive_folder_id, 휴지통 아님). 짝이 없으면
//   폴더를 정하지 않고 넣는다 → 넣기 뒤 트리거(app_documents_receive_folder)가 받는 폴더(잡동사니)로 넣는다.
// - V93-LB2 ①(사용자 결정 2026-12-09): 드라이브 자료실 맨 위(폴더 밖) 파일은 업무 자료에서도 '폴더 밖'. 받는 폴더 트리거가 넣은 연결 줄을
//   넣은 직후 내 토큰(owner RLS)으로 거둔다(이 길에서 막 만든 자료 행만 — 받는 폴더 규칙 LIB-받는폴더의 '드라이브 맨 위' 예외,
//   docs/design-decisions.md). 연결 줄이 없으면 드라이브 맞추기도 그 파일을 자료실 맨 위에 그대로 둔다(폴더 밖 → 자료실 폴더).
// - V93-LB2 ②: 드라이브 자료실 맨 위 '회의 녹음' 폴더(앱 표식 kptu_meeting=recordings, _shared/meeting-drive-place.mjs)는 안을 읽지 않되
//   (녹음 조각·저장 전 녹음은 S71-02대로 안 들어옴) 업무 자료 맨 위 '회의 녹음' 폴더와 짝을 지어 늘 보이게 한다(placeRecordings).
// - S70-73b(사용자 11/26 10:17 드라이브 '회의자료' 안 회의별 폴더를 폴더째 자료실 제자리로): 짝 자료실 폴더가 있는 드라이브 폴더 아래에
//   짝이 없는 드라이브 하위 폴더가 있으면 같은 이름 자료실 폴더를 그 짝 폴더 아래에 만들고(또는 같은 부모 아래 같은 이름·짝 없는 자료실 폴더에
//   연결만) 그 안 파일을 그 폴더로 넣는다. 여러 단계도 위에서 아래로 같게(planFolders). 만들기 길은 지금 것 그대로:
//   내 토큰으로 app_library_folders 넣기(owner RLS·칸 권한·나무 검사 그대로) → app_library_folder_set_drive(짝 칸은 이 함수로만).
//   새 표·칸 없음. 드라이브는 읽기만(표식도 붙이지 않음).
//   LIBTWO(요청 #5477): 자료실 맨 위 바로 아래 새 드라이브 폴더도 업무 자료 맨 위 폴더로 만든다(빈 폴더도). 예전에는 맨 위만 건너뛰어 그 폴더와
//   그 아래 나무가 업무 자료에 영영 없고, 안의 파일은 받는 폴더(잡동사니)로 갔다. 그렇게 간 자료는 짝이 생기면 따라가기(planFollow)가 제 폴더로 옮긴다.
//   만들지 않는 것: 앱 폴더·앱 표식·비밀값 보관 폴더(나무 훑기에서 이미 빠짐), 자료실 이름 규칙(1~40자)에 안 맞는 이름,
//   지금 업무 자료 휴지통에 있는 폴더의 짝(되살리기 전에는 다시 만들지 않음 — app_library_trashed_drive_folders로 안다). 그 목록을 못 읽으면
//   예전 짝 표식(won_n·won_p)이 있는 폴더는 모두 휴지통 폴더의 짝일 수 있다고 보고 만들지 않는다(LIBTWO 전과 같음).
//   한 번에 FOLDER_MAKE_MAX개까지. 못 만든(한도·실패) 폴더 안 파일은 이번에 넣지 않고 다음 열 때(잡동사니로 잘못 가지 않게).
// - 파일을 복사·이동·삭제하지 않는다. 자료 행만 넣는다(제목·분류는 파일 이름으로만, AI 없음).
// - 드라이브에서 파일이 지워지거나 자료실 밖으로 옮겨진 자료는 여기서 지우지 않는다(데이터 보존 — 이 PR 범위 밖, 보고만).
// - S70-73c(사용자 11/26 10:47 '잡동사니' 파일을 드라이브에서 제자리 폴더로 옮김): 이미 등록된 자료의 드라이브 부모 폴더가 지금 자료실 폴더의
//   짝과 다르고 다른 자료실 폴더(휴지통 아님)의 짝이면, 그 자료의 자료실 폴더(app_library_folder_items.folder_id 한 칸)를 그쪽으로 고친다(planFollow).
//   드라이브 부모가 자료실 맨 위·자료실 밖·짝 없는 폴더이거나, 지금 자료실 폴더가 휴지통이거나, 자료가 폴더 밖이면(연결 줄이 없어 앱에서
//   언제 뺐는지 모름) 그대로. 지금 자료실 폴더(예: 잡동사니)가 짝이 없어도 드라이브 부모가 다른 자료실 폴더의 짝이면 따라간다.
//   앱에서 옮긴 직후(드라이브 맞추기 S70-76 drive-mirror가 아직 드라이브를 옮기기 전)를 되돌리지 않게: 연결 줄의 옮긴 시각(moved_at, DB가
//   옮길 때마다 적음)이 FOLLOW_QUIET_MS 안이면 건너뛰고, 고칠 때도 '그때 본 폴더 그대로이고 옮긴 시각이 여전히 옛날인 줄'만 고친다
//   (그 사이 앱이 옮겼으면 아무것도 안 바뀜). moved_at 칸이 아직 없으면(DB 적용 전) 따라가기는 통째로 쉰다. 내 토큰(owner RLS)으로만, 드라이브는 읽기만.
// - V93-LB3(요청 #3838, 사용자 결정 ① '드라이브 맨 위 = 업무 자료 폴더 밖'을 이미 등록된 자료에도): 위 '지금 자료실 폴더가 휴지통이면 그대로'의
//   예외 하나 — 휴지통 폴더 안 자료(업무 자료 목록에 안 보임)인데 드라이브 파일이 자료실 맨 위(폴더 밖)에 있으면 연결 줄을 거둬 '폴더 밖'으로 보인다.
//   판정은 _shared/library-mirror.mjs followTarget 한 곳({outside}), 옮긴 시각 규칙(FOLLOW_QUIET_MS)도 같다. 자료 행·드라이브 파일·휴지통 폴더는 그대로
//   (지우는 것 없음 — 휴지통 폴더를 되살려도 이 자료는 폴더 밖에 남는다). 살아 있는 폴더 안 자료의 드라이브 파일이 맨 위인 것은 지금처럼 앱이 이긴다
//   (앱에서 올린·바꾼 파일은 먼저 자료실 맨 위에 생기고 드라이브 맞추기가 폴더로 옮기는 중일 수 있음).
// - 이렇게 들어온 자료는 보통 자료실 자료다(classification_note 앞머리 AUTO_NOTE, document-actions의 '연결만 한 원본' 표식이 아님):
//   지우면 지금처럼 드라이브 파일도 휴지통으로 간다. 그래야 지운 자료가 다음 확인 때 다시 들어오지 않는다.
//   (V93-LB2: 공유받은 파일은 원본을 두므로, 드라이브 자료실 나무에 남아 있는 동안은 다음 확인 때 다시 들어온다 — 나무에 보이면 목록에도.)
// - LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절): 이제 보통 부름은 나무를 훑지 않고 드라이브 '바뀐 것 목록'만 본다
//   (_shared/drive-changes.mjs → drive-live.mjs). 나무 전체 훑기는 처음 한 번·하루 한 번·구글이 자리를 더 안 받을 때만. 위 '드라이브 changes 목록은 쓰지
//   않는다'·'지워진 자료는 지우지 않는다'는 훑기에만 남는 말이다(훑기는 여전히 아무것도 치우지 않는다). 어디까지 읽었는지는 app_drive_settings.library_drive_state.
//   그 칸이 아직 없으면(DB 적용 전) 전처럼 훑기만 한다. 답에 watch:true가 있으면 화면이 1분 안에 다시 물어도 된다(바뀐 것이 없으면 구글에 한 번 묻고 끝).
//   막 만든 파일은 30초만 기다린다(FRESH_MS). 앱이 올린 파일(표식 won_up)은 전처럼 10분 — 자료 행을 앱이 넣는 중일 수 있다.
//   새로 만든·연결한 폴더의 드라이브 짝에 '맞춘 모양' 표식(won_n·won_p)을 바로 붙인다 — 표식이 없으면 곧바로 드라이브에서 이름을 바꿨을 때 맞추기가 되돌린다.
// 순수 규칙 + 주입받은 입출력(admin·db·fetch)만. 시험: tests/security/library-files-drive-auto.test.mjs.
import { knownFolderNames } from '../_shared/brand-folders.mjs';
import { FOLDER_MIME, appMarked, isSecretFolder, linkKind, skipReason } from './drive-skip.mjs';
import { SYNC_NAME, SYNC_PARENT, appNameOk, appPlaced, FOLLOW_QUIET_MS, followTarget, nameSig, withMirrorLock } from '../_shared/library-mirror.mjs';
import { MEETING_MARK, RECORDING_FOLDER } from '../_shared/meeting-drive-place.mjs';
import { ChangesFail, driveStateRow, parseDriveState, readChanges, startToken } from '../_shared/drive-changes.mjs';
import { applyDriveChanges, untrashRestored } from './drive-live.mjs';
export { FOLLOW_QUIET_MS };

export const AUTO_NOTE = '자료실 드라이브 폴더에서 자동 등록 · 파일명 기반 자동분류';
const isAutoNote = v => String(v || '').startsWith('자료실 드라이브 폴더에서 자동 등록');
// 일정 첨부 폴더 이름(_shared/event-attach-file.ts EVENT_ATTACH_FOLDER와 같음 — 시험이 견준다).
export const EVENT_FOLDER_NAME = '일정 첨부';
// 옛 [맨 위 파일 정리](S69-40, S70-29에서 지움)가 자료실 아래 만든 폴더 이름. 폴더·파일은 드라이브에 남아 있을 수 있어 계속 들어가지 않는다.
export const WAIT_FOLDER_NAME = '정리 대기';
export const ATTACH_FOLDER_NAMES = Object.freeze({ task: '할 일 첨부', note: '노트 첨부' });
// 자료실 나무 안에서 들어가지 않는 앱 폴더 이름.
export const SKIP_FOLDER_NAMES = Object.freeze([
  WAIT_FOLDER_NAME, ATTACH_FOLDER_NAMES.task, ATTACH_FOLDER_NAMES.note, EVENT_FOLDER_NAME,
  ...knownFolderNames('basket'), ...knownFolderNames('copy'), '원장 백업',
  ...knownFolderNames('record_backup'), ...knownFolderNames('edit_backup'), ...knownFolderNames('photo_trash'),
]);
// 설정(app_drive_settings)의 *_folder_id 중 자료실 나무의 뿌리·그 위라 빼지 않는 것.
export const KEEP_SETTING_KEYS = Object.freeze(['library_folder_id', 'root_folder_id']);

export const RECENT_MS = 10 * 60 * 1000; // 앱이 올린 파일(UPLOAD_MARK)이 자료 행 없이 남은 때 기다리는 시간
export const FRESH_MS = 30 * 1000;       // 그 밖의 막 만든 파일(드라이브에서 넣은 것, 표식을 안 붙이는 다른 앱 길)
export const UPLOAD_MARK = 'won_up';     // library-files 올리기가 드라이브 파일에 붙이는 표식
export const FULL_MS = 24 * 60 * 60 * 1000; // 나무 전체 훑기 간격(바뀐 것 목록을 쓸 때)
const youngMs = f => (f?.appProperties?.[UPLOAD_MARK] ? RECENT_MS : FRESH_MS);
export const PAGE_SIZE = 1000;
export const FOLDERS_MAX = 10000;
export const PARENTS_PER_QUERY = 40;
export const LIST_PARALLEL = 6;      // 나란히 묻는 묶음 수
export const FOLDERS_MS = 12000;     // 폴더 찾기를 새로 묻는 시간 한도(훑기 시작부터)
export const WALK_MS = 22000;        // 파일까지 새로 묻는 시간 한도(훑기 시작부터) — 넘으면 partial·more, 화면이 이어서 부름
export const LOCK_TRIES_AUTO = 8;    // 드라이브 맞추기·다른 창의 자동 등록이 도는 동안 기다리는 횟수(1초 간격)
export const ADD_MAX = 200;        // 한 번에 넣는 자료 수(넘으면 more — 다음 열 때 이어서)
export const INSERT_CHUNK = 50;
export const FOLDER_MAKE_MAX = 30;  // 한 번에 만들거나 연결하는 자료실 폴더 수(넘으면 more)
export const FOLLOW_MAX = 500;                 // 한 번에 따라가는 자료 수(넘으면 more)
export const ASK_CHUNK = 2000;                 // 나가는 데이터 11: DB 함수에 한 번에 묻는 드라이브 파일 수
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
export const isDriveId = v => typeof v === 'string' && DRIVE_ID.test(v);

// 드라이브 전체 권한(연결 때 drive.file과 함께 묻는 그 권한)이 있어야 앱이 만들지 않은 파일이 보인다. 없으면 조용히 쉰다.
const SCOPE_FULL = 'https://www.googleapis.com/auth/drive';
export const scopeCanList = scope => typeof scope === 'string' && scope.split(/\s+/).includes(SCOPE_FULL);

// 자료실에 이미 등록된 드라이브 id(지금 파일 + 교체로 남긴 옛 파일).
export function registeredIds(rows) {
  const out = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (isDriveId(r?.file_id)) out.add(r.file_id);
    for (const p of Array.isArray(r?.previous_files) ? r.previous_files : []) if (isDriveId(p?.file_id)) out.add(p.file_id);
  }
  return out;
}
// 설정 행 → 들어가지 않는 앱 폴더 id.
export function appFolderIdsFrom(settings) {
  const out = new Set();
  for (const [k, v] of Object.entries(settings && typeof settings === 'object' ? settings : {})) {
    if (k.endsWith('_folder_id') && !KEEP_SETTING_KEYS.includes(k) && isDriveId(v)) out.add(v);
  }
  return out;
}
// 자료실 나무에서 들어가지 않는 폴더인가.
//   S70-69 비밀값 보관 폴더(폰 열쇠 백업 등, 공용 거름 isSecretFolder) 안도 들어가지 않는다 — 그 안 파일은 이름과 상관없이 넣지 않음.
export const skipFolder = (f, appFolderIds) => !f || appFolderIds.has(f.id) || appMarked(f) || isSecretFolder(f) || SKIP_FOLDER_NAMES.includes(String(f.name || '').normalize('NFC').trim());

// V92-LB1: 들어가지 않는 폴더의 까닭(숫자 세기용, skipFolder와 같은 판정). null = 들어감.
export function topFolderSkip(f, appFolderIds) {
  if (!f) return null;
  if (appFolderIds.has(f.id)) return 'setting';
  if (appMarked(f)) return 'app';
  if (isSecretFolder(f)) return 'secret';
  if (SKIP_FOLDER_NAMES.includes(String(f.name || '').normalize('NFC').trim())) return 'name';
  return null;
}
const nfc = v => String(v ?? '').normalize('NFC');
// 예전에 짝이었던 표식(S69-52 맞추기가 짝 드라이브 폴더에 붙임).
export const wasPaired = f => !!f?.appProperties && typeof f.appProperties === 'object' && (SYNC_NAME in f.appProperties || SYNC_PARENT in f.appProperties);

/**
 * S70-73b 짝 없는 드라이브 하위 폴더 → 만들 자료실 폴더. 순수 규칙.
 * driveFolders: 나무 훑기에서 들어간 폴더(위에서 아래 차례) · libraryId · pairOf: Map(드라이브 폴더 id → 자료실 폴더 id)
 * trashed: Set·Map(열쇠 = 업무 자료 휴지통 폴더의 짝 드라이브 id) | null(모름)
 * 답: steps [{drive, name, parentKey(드라이브 부모 id — libraryId면 업무 자료 맨 위)}] — 위에서 아래 차례(부모가 앞 차례면 그 결과 짝 아래).
 *     hold: Set(이번에 못 하는 드라이브 폴더 — 그 안 파일은 다음에), skipped: {stamped, name}, more
 */
export function planFolders({ driveFolders, libraryId, pairOf = new Map(), trashed = null, max = FOLDER_MAKE_MAX }) {
  const steps = [], hold = new Set(), skipped = { stamped: 0, name: 0 };
  const planned = new Set();
  let more = false;
  for (const f of Array.isArray(driveFolders) ? driveFolders : []) {
    if (!isDriveId(f?.id) || pairOf.has(f.id)) continue;
    const parent = (Array.isArray(f.parents) ? f.parents : []).find(isDriveId) || null;
    if (!parent) continue;
    if (hold.has(parent)) { hold.add(f.id); continue; }
    if (parent !== libraryId && !pairOf.has(parent) && !planned.has(parent)) continue; // 부모가 못 들어온 폴더(이름 규칙 등) → 지금처럼 잡동사니
    if (trashed ? trashed.has(f.id) : wasPaired(f)) { skipped.stamped++; continue; }
    if (!appNameOk(f.name)) { skipped.name++; continue; }
    if (steps.length >= max) { more = true; hold.add(f.id); continue; }
    steps.push({ drive: f.id, name: f.name, parentKey: parent });
    planned.add(f.id);
  }
  return { steps, hold, skipped, more };
}

// V93-LB2 ②: 드라이브 '회의 녹음' 폴더(앱 표식 kptu_meeting=recordings, 자료실 바로 아래)인가. 안은 읽지 않는다(skipFolder 그대로).
export const isRecordingsFolder = (f, libraryId) => !!f && f.mimeType === FOLDER_MIME && isDriveId(f.id) && f.appProperties?.[MEETING_MARK] === 'recordings'
  && (Array.isArray(f.parents) ? f.parents : []).includes(libraryId);

/**
 * V93-LB2 ② 드라이브 '회의 녹음' 폴더 → 업무 자료 맨 위 '회의 녹음' 폴더 짝. 순수 규칙.
 * drives: 나무 훑기가 찾은 녹음 폴더(isRecordingsFolder) · folders: 내 자료실 폴더 줄(휴지통 포함해 읽힌 만큼) · pairOf: Map(드라이브 → 자료실, 휴지통 아님)
 * 답: {act:'none'|'paired'|'trashed'|'stamped'|'other'|'link'|'make', drive?, folderId?}
 *  - 가장 먼저 만든 것 하나만(meeting-drive-place findChildFolder와 같은 차례).
 *  - 이미 짝(paired)·휴지통 폴더의 짝(trashed)·예전 짝 표식(stamped — 업무 자료에서 지운 폴더, S70-73b와 같게 되살리지 않음)은 그대로.
 *  - 업무 자료 맨 위(프로젝트 없음)에 같은 이름 폴더가 있으면: 짝이 없으면 연결(link), 다른 드라이브 폴더와 짝이면 그대로(other — 중복 폴더 금지).
 *    없으면 새로 만든다(make — meeting-transcribe recordingLibraryFolder와 같은 이름·같은 자리라 녹음을 저장하면 그 폴더로 감).
 */
export function planRecordings({ drives, folders = [], pairOf = new Map() }) {
  const list = (Array.isArray(drives) ? drives : []).filter(f => isDriveId(f?.id))
    .sort((a, b) => String(a.createdTime || '').localeCompare(String(b.createdTime || '')) || a.id.localeCompare(b.id));
  const rec = list[0];
  if (!rec) return { act: 'none' };
  if (pairOf.has(rec.id)) return { act: 'paired', drive: rec.id };
  const rows = Array.isArray(folders) ? folders.filter(Boolean) : [];
  if (rows.some(f => f.deleted_at && f.drive_folder_id === rec.id)) return { act: 'trashed', drive: rec.id };
  if (wasPaired(rec)) return { act: 'stamped', drive: rec.id };
  const same = rows.find(f => !f.deleted_at && !f.parent_id && !f.project_id && nfc(f.name).trim() === RECORDING_FOLDER);
  if (same && isDriveId(same.drive_folder_id)) return { act: 'other', drive: rec.id };
  if (same) return { act: 'link', drive: rec.id, folderId: same.id };
  return { act: 'make', drive: rec.id };
}

/**
 * 나무에서 읽은 파일들 → 넣을 것. 순수 규칙.
 * files: libraryId 아래(들어가도 되는 폴더만 훑은) 파일·폴더 목록(id,name,mimeType,size,md5Checksum,createdTime,parents,appProperties,ownedByMe)
 * registered: Set(드라이브 id) · used: Set(할 일·노트 첨부 드라이브 id) · pairOf: Map(드라이브 폴더 id → 자료실 폴더 id, 휴지통 아님) · now(ms)
 * hold: Set(이번에 자료실 폴더를 못 만든 드라이브 폴더 — 그 안 파일은 다음에, S70-73b)
 * 답: {add:[{file, folderId|null, top}], skipped:{...}, more, waitMs} — waitMs: 막 만든 파일이 들어올 수 있을 때까지(없으면 null) · top: 자료실 맨 위(폴더 밖) 파일(V93-LB2 ①, 업무 자료에서도 폴더 밖)
 */
export function planAuto({ files, libraryId, registered = new Set(), used = new Set(), pairOf = new Map(), hold = new Set(), now = Date.now() }) {
  let waitMs = null;
  const skipped = { registered: 0, used: 0, folder: 0, not_file: 0, empty: 0, temp: 0, secret: 0, app: 0, recent: 0, hold: 0 };
  const add = [];
  const list = (Array.isArray(files) ? files : []).filter(f => isDriveId(f?.id));
  // 넣는 차례를 고정(만든 순 → 이름 순) — 한 번에 ADD_MAX를 넘으면 앞의 것부터.
  list.sort((a, b) => String(a.createdTime || '').localeCompare(String(b.createdTime || '')) || String(a.name || '').localeCompare(String(b.name || ''), 'ko') || a.id.localeCompare(b.id));
  let more = false;
  for (const f of list) {
    if (f.mimeType === FOLDER_MIME) continue;
    if (registered.has(f.id)) { skipped.registered++; continue; }
    if (used.has(f.id)) { skipped.used++; continue; }
    const why = skipReason(f);
    if (why) { skipped[why]++; continue; }
    const made = Date.parse(String(f.createdTime || ''));
    if (!Number.isFinite(made)) { skipped.recent++; continue; }
    // DRIVEIN126: 막 만든 파일은 건너뛰되 언제 들어올 수 있는지 돌려준다(예전에는 건너뛴 채 아무도 다시 묻지 않았다).
    // 만든 시각이 RECENT_MS 넘게 앞날인 것(시계가 어긋난 PC가 올린 파일)은 앱이 올리는 중일 수 없으므로 막지 않는다.
    const age = now - made;
    const young = youngMs(f);
    if (age < young && age > -RECENT_MS) { skipped.recent++; const w = young - Math.max(age, 0); if (waitMs === null || w < waitMs) waitMs = w; continue; }
    const parent = (Array.isArray(f.parents) ? f.parents : []).find(isDriveId) || null;
    if (parent && hold.has(parent)) { skipped.hold++; more = true; continue; }
    if (add.length >= ADD_MAX) { more = true; continue; }
    const top = !!parent && parent === libraryId;
    add.push({ file: f, folderId: parent && !top ? pairOf.get(parent) || null : null, top });
  }
  return { add, skipped, more, waitMs };
}

/**
 * S70-73c 드라이브에서 옮긴 등록 자료 → 자료실 폴더를 드라이브 부모의 짝으로. 순수 규칙.
 * docs: [{id, file_id}] · files: 자료실 나무에서 읽은 파일(parents) · items: [{document_id, folder_id, moved_at}]
 * appPair: Map(휴지통 아닌 자료실 폴더 id → 짝 드라이브 id 또는 null) · pairOf: Map(드라이브 폴더 id → 자료실 폴더 id, 휴지통 아님)
 * changedAt: Map(드라이브 파일 id → 바뀐 때 ms) | null — 바뀐 것 목록으로 부를 때만(LIBTWO, 나중 것이 이긴다). 목록에 때가 없는 파일은 전 규칙.
 * 답: moves [{docId, from, to}], skipped {...}, more — to null = 폴더 밖(V93-LB3, followTarget {outside}) · from null = 폴더 밖이던 자료
 */
export function planFollow({ docs, files, items, appPair = new Map(), pairOf = new Map(), libraryId, now = Date.now(), quietMs = FOLLOW_QUIET_MS, max = FOLLOW_MAX, changedAt = null }) {
  const skipped = { loose: 0, trashed: 0, parents: 0, top: 0, nopair: 0, quiet: 0, unknown: 0 };
  const moves = [];
  const fileOf = new Map((Array.isArray(files) ? files : []).filter(f => isDriveId(f?.id) && f.mimeType !== FOLDER_MIME).map(f => [f.id, f]));
  const itemOf = new Map((Array.isArray(items) ? items : []).filter(i => i?.document_id).map(i => [i.document_id, i]));
  let more = false;
  for (const d of Array.isArray(docs) ? docs : []) {
    const f = isDriveId(d?.file_id) ? fileOf.get(d.file_id) : null;
    if (!f) continue; // 자료실 나무 밖(다른 앱 폴더·휴지통·자료실 밖) → 그대로
    const item = itemOf.get(d.id) || null;
    // S71-05: 드라이브가 이기는지는 드라이브 맞추기(_shared/library-mirror.mjs mirrorLibrary)와 같은 한 곳(followTarget)에서 정한다.
    const at = changedAt?.get(d.file_id) ?? null;
    const settled = isAutoNote(d.classification_note) || now - Date.parse(String(f.createdTime || '')) > RECENT_MS;
    const r = followTarget({ item, parents: f.parents, appPair, pairOf, libraryId, now, quietMs, changedAt: at, settled, placed: appPlaced(f) });
    if (!r.to && !r.outside) { if (r.skip !== 'same') skipped[r.skip]++; continue; }
    if (moves.length >= max) { more = true; continue; }
    // V93-LB3: to null = 폴더 밖(연결 줄을 거둠 — 휴지통 폴더 안 자료인데 드라이브 파일은 자료실 맨 위).
    moves.push({ docId: d.id, file: d.file_id, from: item?.folder_id ?? null, to: r.to || null });
  }
  return { moves, skipped, more };
}

/**
 * V92-LB1(요청 #3838 '자료실 폴더에 있는 파일들이 업무 자료에 안 나타남'): 드라이브 'WORK ON+ › 자료실' 맨 위(폴더 밖)와 업무 자료가
 * 어디서 어긋나는지 숫자로만 센다(이름·id·내용 없음 — AGENTS.md 3절 '남의 기록 안 보기', 운영 확인은 개수만). 동작은 바꾸지 않는다.
 * files: 이번 훑기의 파일(맨 위 = 부모가 libraryId인 것만 센다) · registered: 등록된 드라이브 id · fileDoc: Map(드라이브 id → 자료 id)
 * items: [{document_id, folder_id}] · liveFolders: Set(휴지통 아닌 자료실 폴더 id) · plan: 맨 위 파일만으로 돌린 planAuto 답
 * topFolders: {paired, unpaired, skipped:{app, secret, name, setting}} — 나무 훑기가 센 맨 위 폴더 수.
 * 답: {files, registered:{outside, live, trashed, previous}, add, skipped:{…planAuto 까닭}, folders:{…}}
 */
export function topReport({ files, libraryId, registered = new Set(), fileDoc = new Map(), items = [], liveFolders = new Set(), plan = null, topFolders = null }) {
  const top = (Array.isArray(files) ? files : []).filter(f => isDriveId(f?.id) && f.mimeType !== FOLDER_MIME && (Array.isArray(f.parents) ? f.parents : []).includes(libraryId));
  const itemOf = new Map((Array.isArray(items) ? items : []).filter(i => i?.document_id).map(i => [i.document_id, i.folder_id || null]));
  const reg = { outside: 0, live: 0, trashed: 0, previous: 0 };
  for (const f of top) {
    if (!registered.has(f.id)) continue;
    const doc = fileDoc.get(f.id);
    // V93-LB3: 지금 파일이 아니라 교체로 남긴 옛 파일(previous_files)로만 등록된 것 — 자료 줄은 새 파일 하나뿐이라 목록에 따로 안 나옴.
    if (!doc) { reg.previous++; continue; }
    const folder = itemOf.get(doc);
    if (!folder) reg.outside++; else if (liveFolders.has(folder)) reg.live++; else reg.trashed++;
  }
  const skipped = {};
  for (const [k, v] of Object.entries(plan?.skipped || {})) if (k !== 'registered' && v) skipped[k] = v;
  return { files: top.length, registered: reg, add: Array.isArray(plan?.add) ? plan.add.length : 0, skipped, folders: topFolders || { paired: 0, unpaired: 0, skipped: {} } };
}

export function parseAutoRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (input.action !== 'drive-auto') return null;
  const keys = Object.keys(input).sort().join(',');
  // trash:true = 한 번에 많이 지워져 멈춘 것을 사람이 [삭제]로 허락한 부름(LIBTWO). 무엇을 넣을지는 서버가 적어 둔 것만 — 화면은 고르지 않는다.
  if (keys === 'action,trash' && input.trash === true) return { action: 'auto', trash: true };
  return keys === 'action' ? { action: 'auto' } : null;
}

// 작업공간 잠금(드라이브 맞추기와 같은 서버 함수 app_library_mirror_lock — 내 토큰, 주인만). 함수가 없으면(DB 적용 전) null = 잠금 없이.
export function mirrorLock(db, workspaceId) {
  const holder = crypto.randomUUID();
  const call = release => db.rpc('app_library_mirror_lock', { p_workspace: workspaceId, p_holder: holder, p_release: release });
  return {
    take: async () => { const { data, error } = await call(false); if (!error) return data === true; if (error.code === 'PGRST202') return null; throw error; },
    drop: async () => { await call(true); },
  };
}

/**
 * deps: admin(service_role — app_drive_settings·app_documents 읽기/넣기·app_notes 첨부 id), db(내 토큰 supabase client — 자료실 폴더·폴더 항목·할 일 첨부),
 *       fetch, token(내 작업공간 드라이브 토큰), workspaceId, userId, titleFor(name), classify(text), now?, log?, clock?(시간 한도용), random?, sleep?
 */
export function createDriveAuto(deps) {
  const { admin, db, token, workspaceId, userId } = deps;
  const request = deps.fetch ?? globalThis.fetch;
  const now = deps.now ?? Date.now, clock = deps.clock ?? Date.now, random = deps.random ?? Math.random;
  const log = deps.log ?? (code => console.error('library-files drive-auto', { code }));
  // V92-LB1: 숫자만 담은 한 줄(topReport — 이름·id·내용 없음).
  const info = deps.info ?? (top => console.info('library-files drive-auto top', JSON.stringify(top)));
  // 목록이 잘렸을 때의 한 줄(숫자만 — 이름·id 없음). 잘린 부름은 partial·more로 답해 화면이 이어 부르지만, 서버 기록이 없으면 나중에 까닭을 알 수 없다.
  const cutInfo = deps.cut ?? (n => console.error('library-files drive-auto list cut', JSON.stringify(n)));
  const auth = { Authorization: `Bearer ${token}` };
  class AutoFail extends Error { constructor(code, status = 503) { super(code); this.code = code; this.status = status; } }

  async function drive(stage, url) {
    let r;
    try { r = await request(url, { headers: auth }); } catch { log(stage + '_network'); throw new AutoFail('drive_unavailable'); }
    let d = {};
    try { d = await r.json(); } catch { d = {}; }
    if (r.status === 404) return null;
    if (r.status === 401 || r.status === 403) { log(stage + '_' + r.status); throw new AutoFail(r.status === 401 ? 'drive_auth_expired' : 'drive_denied', 424); }
    if (!r.ok) { log(stage + '_' + r.status); throw new AutoFail('drive_unavailable'); }
    return d;
  }
  // 바뀐 것 목록 읽기용(상태 번호를 그대로 돌려준다).
  async function getJson(url) {
    let r;
    try { r = await request(url, { headers: auth }); } catch { log('changes_network'); throw new AutoFail('drive_unavailable'); }
    let d = null;
    try { d = await r.json(); } catch { d = null; }
    return { status: r.status, data: d };
  }
  // 드라이브 고치기 둘뿐: 표식(appProperties won_*) · 휴지통에서 꺼내기(trashed:false). 답 true | 'gone'(없음·권한 없음) | false(잠깐 실패).
  async function write(id, body) {
    if (!isDriveId(id)) return 'gone';
    let r;
    try { r = await request(`${DRIVE}/${encodeURIComponent(id)}?fields=id`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { log('write_network'); return false; }
    if (r.ok) return true;
    log('write_' + r.status);
    return r.status === 403 || r.status === 404 ? 'gone' : false;
  }
  async function writeAll(list) { for (let i = 0; i < list.length; i += LIST_PARALLEL) await Promise.all(list.slice(i, i + LIST_PARALLEL).map(([id, body]) => write(id, body))); }
  async function scopeOk() {
    let r;
    try { r = await request('https://oauth2.googleapis.com/tokeninfo', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ access_token: token }) }); }
    catch { log('tokeninfo_network'); throw new AutoFail('drive_unavailable'); }
    if (!r.ok) { log('tokeninfo_' + r.status); throw new AutoFail('drive_unavailable'); }
    let d = {};
    try { d = await r.json(); } catch { d = {}; }
    return scopeCanList(d?.scope);
  }
  async function pages(read, stage) {
    const out = [];
    for (let from = 0; from < 200000; from += 1000) {
      const { data, error } = await read(from, from + 999);
      if (error) { log(stage + '_read'); throw new AutoFail('db_read'); }
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  // 자료실 나무 훑기(DRIVEIN126): 먼저 폴더만 층층이 끝까지 찾고, 그다음 찾은 폴더들 안 파일을 묻는다. 부모 몇십 개씩 묶어 몇 묶음을 나란히.
  //   예전에는 폴더와 파일을 한 줄로 앞에서부터 MAX_PAGES(30번)까지만 물어, 나무가 크면 깊은 폴더는 '폴더는 찾았는데 안 파일은 못 물음'으로
  //   늘 같은 자리에서 끊겼다(다음에도 맨 위부터라 영영 못 닿음). 이제 한도는 시간이고, 다 못 물을 때는 업무 자료에서 비어 있는 폴더부터,
  //   나머지는 부를 때마다 차례를 섞어 묻는다(늘 같은 폴더가 밀리지 않게 — 위치를 따로 적어 두지 않음). first(폴더 id) = 먼저 물을 것인가.
  // roots: 훑기를 시작할 폴더(보통 자료실 하나, LIBTWO 바뀐 것 목록에서는 새로 들어온 폴더들).
  async function walk(libraryId, appFolderIds, first, roots = [libraryId]) {
    const files = [], folders = [], seen = new Set(roots), topSkip = {}, recordings = [];
    const began = clock();
    let partial = false;
    // 드라이브가 목록을 덜 줬거나(incompleteSearch) 폴더 수 한도를 넘어 잘린 횟수 — 시간 한도(평소에도 생김)와 달리 기록을 남긴다(숫자만).
    const cut = { search: 0, folders: 0 };
    // 부모 묶음 하나의 바로 아래(폴더만 또는 파일만)를 끝 쪽까지. 시간이 다 되면 거기까지만.
    async function under(batch, wantFolders, untilMs) {
      const out = [];
      let pageToken = '';
      do {
        if (clock() - began >= untilMs) { partial = true; break; }
        // id는 isDriveId로 이미 걸렀다(따옴표·공백 없음).
        const p = new URLSearchParams({
          q: `(${batch.map(x => `'${x}' in parents`).join(' or ')}) and mimeType ${wantFolders ? '=' : '!='} '${FOLDER_MIME}' and trashed = false`, spaces: 'drive', corpora: 'user', pageSize: String(PAGE_SIZE),
          fields: 'nextPageToken,incompleteSearch,files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,parents,appProperties,ownedByMe,webViewLink)',
        });
        if (pageToken) p.set('pageToken', pageToken);
        const d = await drive('list', `${DRIVE}?${p}`);
        for (const f of Array.isArray(d?.files) ? d.files : []) if (isDriveId(f?.id) && (f.mimeType === FOLDER_MIME) === wantFolders) out.push(f);
        if (d?.incompleteSearch) { partial = true; cut.search++; }
        pageToken = typeof d?.nextPageToken === 'string' ? d.nextPageToken : '';
      } while (pageToken);
      return out;
    }
    // 묶음들을 LIST_PARALLEL개씩 나란히. 답은 묶음 차례 그대로.
    async function underAll(parents, wantFolders, untilMs) {
      const batches = [], out = [];
      for (let i = 0; i < parents.length; i += PARENTS_PER_QUERY) batches.push(parents.slice(i, i + PARENTS_PER_QUERY));
      for (let i = 0; i < batches.length; i += LIST_PARALLEL) {
        for (const got of await Promise.all(batches.slice(i, i + LIST_PARALLEL).map(x => under(x, wantFolders, untilMs)))) out.push(...got);
      }
      return out;
    }
    // ① 폴더: 한 층씩(위에서 아래 차례 — planFolders가 부모를 먼저 본다).
    let level = [...roots];
    while (level.length) {
      const next = [];
      for (const f of await underAll(level, true, FOLDERS_MS)) {
        if (seen.has(f.id)) continue;
        const atTop = (Array.isArray(f.parents) ? f.parents : []).includes(libraryId);
        // V92-LB1: 자료실 맨 위 폴더 중 들어가지 않는 것을 까닭별로 센다(숫자만, topReport).
        if (atTop) { const why = topFolderSkip(f, appFolderIds); if (why) topSkip[why] = (topSkip[why] || 0) + 1; }
        // V93-LB2 ②: 회의 녹음 폴더는 짝만 짓고 안은 읽지 않는다(아래 skipFolder가 앱 표식으로 뺀다).
        if (isRecordingsFolder(f, libraryId) && !recordings.some(r => r.id === f.id)) recordings.push(f);
        if (skipFolder(f, appFolderIds)) continue;
        if (seen.size >= FOLDERS_MAX) { partial = true; cut.folders++; continue; }
        seen.add(f.id); next.push(f.id); folders.push(f);
      }
      level = next;
    }
    // ② 파일: 맨 위 → 먼저 물을 폴더 → 나머지.
    const rank = folderId => (folderId === libraryId ? 0 : first(folderId) ? 1 : 2);
    const order = [...seen].map(x => ({ x, r: rank(x), k: random() })).sort((p, q) => p.r - q.r || p.k - q.k).map(o => o.x);
    files.push(...new Map((await underAll(order, false, WALK_MS)).map(f => [f.id, f])).values());
    if (cut.search || cut.folders) cutInfo({ search: cut.search, folders: cut.folders });
    return { files, folders, partial, topSkip, recordings };
  }

  // 업무 자료 휴지통 폴더의 짝 드라이브 id(주인만·id만, 드라이브 맞추기와 같은 함수). 못 읽으면 null.
  async function trashedRows() {
    let r;
    try { r = await db.rpc('app_library_trashed_drive_folders', { p_workspace: workspaceId }); } catch { r = { error: { code: 'x' } }; }
    if (r?.error || !Array.isArray(r?.data)) { if (!noFn(r?.error)) log('trashed_read'); return null; }
    return new Map(r.data.filter(f => isDriveId(f?.drive_folder_id) && f.id).map(f => [f.drive_folder_id, f.id]));
  }

  // S70-73b: 짝 없는 드라이브 폴더 → 자료실 폴더(만들기 또는 같은 이름에 연결). pairOf를 채운다. 드라이브에는 쓰지 않는다.
  async function placeFolders(driveFolders, libraryId, pairOf, appFolders) {
    const unpaired = driveFolders.some(f => !pairOf.has(f.id));
    const plan = planFolders({ driveFolders, libraryId, pairOf, trashed: unpaired ? await trashedRows() : null });
    const hold = plan.hold, skipped = { folder_stamped: plan.skipped.stamped, folder_name: plan.skipped.name, folder_failed: 0 };
    let made = 0, linked = 0;
    const marks = [];
    const sortOf = new Map(), taken = new Set();
    for (const a of appFolders) { const k = a.parent_id || ''; sortOf.set(k, Math.max(sortOf.get(k) ?? 0, Number(a.sort_order) || 0)); }
    const projectOf = new Map(appFolders.map(a => [a.id, a.project_id ?? null]));
    for (const st of plan.steps) {
      const top = st.parentKey === libraryId, parentApp = top ? null : pairOf.get(st.parentKey);
      if ((!top && !parentApp) || hold.has(st.parentKey)) { hold.add(st.drive); continue; }
      // 같은 부모 아래 같은 이름·짝 없는 자료실 폴더가 있으면 새로 만들지 않고 그 행에 연결(중복 폴더 금지).
      const same = appFolders.find(a => a && !a.drive_folder_id && !taken.has(a.id) && (a.parent_id || null) === parentApp && (!top || !a.project_id) && nfc(a.name).trim() === nfc(st.name).trim());
      let folderId = same ? same.id : null, fresh = false;
      if (same) taken.add(same.id);
      if (!folderId) {
        const sort = (sortOf.get(parentApp || '') ?? 0) + 1;
        const ins = await db.from('app_library_folders').insert({ workspace_id: workspaceId, project_id: projectOf.get(parentApp) ?? null, parent_id: parentApp, name: st.name, sort_order: sort }).select('id');
        const row = Array.isArray(ins?.data) ? ins.data[0] : ins?.data;
        if (ins?.error || !row?.id) { log('folder_insert'); skipped.folder_failed++; hold.add(st.drive); continue; }
        folderId = row.id; fresh = true; sortOf.set(parentApp || '', sort); projectOf.set(folderId, projectOf.get(parentApp) ?? null);
      }
      const set = await db.rpc('app_library_folder_set_drive', { p_id: folderId, p_drive: st.drive, p_expect: null });
      if (set?.error || set?.data?.ok !== true) {
        log('folder_set_drive');
        if (fresh) await db.from('app_library_folders').delete().eq('id', folderId).eq('workspace_id', workspaceId);
        skipped.folder_failed++; hold.add(st.drive); continue;
      }
      pairOf.set(st.drive, folderId);
      marks.push([st.drive, { appProperties: { [SYNC_NAME]: nameSig(st.name), [SYNC_PARENT]: st.parentKey } }]);
      if (fresh) made++; else linked++;
    }
    await writeAll(marks); // 표식은 최선만(못 붙이면 다음 맞추기가 붙인다)
    return { made, linked, hold, skipped, more: plan.more };
  }

  // V93-LB2 ②: 드라이브 '회의 녹음' 폴더 → 업무 자료 맨 위 '회의 녹음' 폴더(만들기 또는 같은 이름에 연결). 길은 placeFolders와 같다:
  // 내 토큰으로 app_library_folders 넣기(owner RLS) → app_library_folder_set_drive(짝 칸은 이 함수로만). 드라이브에는 쓰지 않는다.
  async function placeRecordings(drives, folders, pairOf) {
    const p = planRecordings({ drives, folders, pairOf });
    if (p.act !== 'link' && p.act !== 'make') return p.act === 'none' ? null : p.act;
    let folderId = p.folderId || null;
    if (p.act === 'make') {
      const tops = folders.filter(f => f && !f.deleted_at && !f.parent_id);
      const sort = tops.reduce((m, f) => Math.max(m, Number(f.sort_order) || 0), 0) + 1;
      const ins = await db.from('app_library_folders').insert({ workspace_id: workspaceId, project_id: null, parent_id: null, name: RECORDING_FOLDER, sort_order: sort }).select('id');
      const row = Array.isArray(ins?.data) ? ins.data[0] : ins?.data;
      if (ins?.error || !row?.id) { log('recordings_insert'); return 'failed'; }
      folderId = row.id;
    }
    const set = await db.rpc('app_library_folder_set_drive', { p_id: folderId, p_drive: p.drive, p_expect: null });
    if (set?.error || set?.data?.ok !== true) {
      log('recordings_set_drive');
      if (p.act === 'make') await db.from('app_library_folders').delete().eq('id', folderId).eq('workspace_id', workspaceId);
      return 'failed';
    }
    pairOf.set(p.drive, folderId);
    return p.act === 'make' ? 'made' : 'linked';
  }

  // 휴지통 아닌 자료실 폴더 id → 짝 드라이브 id 또는 null(이번에 만든·연결한 폴더 포함).
  function appPairs(folders, pairOf) {
    const appPair = new Map();
    for (const f of folders) if (f?.id && !f.deleted_at) appPair.set(f.id, isDriveId(f.drive_folder_id) ? f.drive_folder_id : null);
    for (const [drive, app] of pairOf) if (!appPair.has(app) || !appPair.get(app)) appPair.set(app, drive); // S70-73b가 이번에 만든·연결한 폴더
    return appPair;
  }

  // ---- 나가는 데이터 11(요청 #4954): 부를 때마다 자료·노트 첨부·연결 줄을 전부 읽지 않는다 ----
  // 드라이브에서 본 파일 id를 DB 함수에 보내고 필요한 것만 돌려받는다(따로 기억해 두는 상태 없음 — 부를 때마다 처음부터 견준다).
  //  app_library_auto_spots(내 토큰, 주인만): 본 파일 가운데 등록된 자료의 연결 줄 — 드라이브 자리와 이미 같은 것(followTarget의 same)은 빼고.
  //    rows [{d,f,folder,moved_at}] · loose [폴더 밖 자료의 파일 id] · filled [자료가 든 자료실 폴더 id — 파일을 하나도 묻지 않은 첫 물음에만] · asked.
  //  app_library_auto_known(service_role만 — 휴지통 자료·휴지통 노트까지 본다): 본 파일 가운데 fresh [등록된 적 없는 것] · noted [노트 첨부로 쓰이는 것] · asked.
  // 함수가 아직 없으면(DB 적용 전, PGRST202) 옛 길(전부 읽기). 판정 규칙(planAuto·planFollow·followTarget·topReport)은 두 길이 같은 코드다.
  const noFn = e => e?.code === 'PGRST202';
  // 답: {rows, loose, filled} · null = 함수 없음(옛 길) · {off:true} = 못 읽음(옛 길에서 연결 줄을 못 읽은 때와 같게 따라가기만 쉰다)
  async function askSpots(spots, pairs) {
    const keys = Object.keys(spots), out = { rows: [], loose: [], filled: [] };
    for (let i = 0; i === 0 || i < keys.length; i += ASK_CHUNK) {
      const part = Object.fromEntries(keys.slice(i, i + ASK_CHUNK).map(k => [k, spots[k]]));
      let r;
      try { r = await db.rpc('app_library_auto_spots', { p_workspace: workspaceId, p_spots: part, p_pairs: pairs }); } catch { r = { error: { code: 'x' } }; }
      if (r?.error) { if (noFn(r.error)) return null; log('spots_read'); return { off: true }; }
      const d = r?.data;
      // 보낸 수와 받은 수가 다르면(덜 간 요청·깨진 답) 그 답을 쓰지 않는다.
      if (!d || !Array.isArray(d.rows) || !Array.isArray(d.loose) || !Array.isArray(d.filled) || d.asked !== Object.keys(part).length) { log('spots_shape'); return { off: true }; }
      out.rows.push(...d.rows); out.loose.push(...d.loose);
      if (i === 0) out.filled = d.filled;
    }
    return out;
  }
  // 답: {fresh:Set, noted:Set}. 못 읽으면 멈춘다(옛 길에서 자료·노트를 못 읽은 때와 같다 — 모르는 채로 넣으면 같은 파일이 두 번 등록된다).
  async function askKnown(ids) {
    const fresh = new Set(), noted = new Set();
    for (let i = 0; i < ids.length; i += ASK_CHUNK) {
      const part = ids.slice(i, i + ASK_CHUNK);
      let r;
      try { r = await admin.rpc('app_library_auto_known', { p_workspace: workspaceId, p_file_ids: part }); } catch { r = { error: { code: 'x' } }; }
      const d = r?.data;
      if (r?.error || !d || !Array.isArray(d.fresh) || !Array.isArray(d.noted) || d.asked !== part.length) { log('known_read'); throw new AutoFail('db_read'); }
      const mine = new Set(part);
      for (const x of d.fresh) if (mine.has(x)) fresh.add(x);
      for (const x of d.noted) if (mine.has(x)) noted.add(x);
    }
    return { fresh, noted };
  }

  // S70-73c: 드라이브에서 옮긴 등록 자료 → 자료실 폴더 칸만 고친다(내 토큰, owner RLS). 연결 줄을 못 읽으면(옮긴 시각 칸 없음 등) 통째로 쉰다.
  async function follow(docs, items, files, folders, pairOf, libraryId, changedAt = null) {
    const skip = { follow_off: 0, follow_lost: 0 };
    if (!items) return { moved: 0, outside: 0, more: false, items: null, skipped: { ...skip, follow_off: 1 } };
    const appPair = appPairs(folders, pairOf);
    const t = now();
    const plan = planFollow({ docs, files, items, appPair, pairOf, libraryId, now: t, changedAt });
    const skipped = { ...skip };
    for (const [k, v] of Object.entries(plan.skipped)) skipped['follow_' + k] = v;
    const groups = new Map();
    for (const m of plan.moves) { const k = (m.from || '') + '>' + (m.to || ''); if (!groups.has(k)) groups.set(k, { from: m.from, to: m.to, ids: [] }); groups.get(k).ids.push(m.docId); }
    // 그때 본 폴더 그대로이고 옮긴 시각이 여전히 조용한 시간 밖인 줄만(그 사이 앱이 옮겼으면 0줄).
    // 바뀐 것 목록으로 부를 때는 30분을 기다리지 않으므로, 그때 본 옮긴 시각 가운데 가장 늦은 것까지만(읽은 뒤에 앱이 옮긴 줄은 그보다 늦다).
    const seenAt = changedAt ? (items || []).map(i => i.moved_at).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() : null;
    const cutoff = changedAt ? new Date(Date.parse(seenAt || 0) + 1).toISOString() : new Date(t - FOLLOW_QUIET_MS).toISOString();
    let moved = 0, outside = 0;
    for (const g of groups.values()) {
      for (let i = 0; i < g.ids.length; i += INSERT_CHUNK) {
        const ids = g.ids.slice(i, i + INSERT_CHUNK);
        // LIBTWO: 폴더 밖이던 자료 → 연결 줄을 새로 넣는다(그 사이 앱이 넣었으면 기본키가 겹쳐 거절되고 앱 값이 남는다).
        if (!g.from) {
          for (const document_id of ids) {
            const put = await db.from('app_library_folder_items').insert({ document_id, folder_id: g.to, workspace_id: workspaceId });
            if (put?.error) { log('follow_insert'); skipped.follow_lost++; } else moved++;
          }
          continue;
        }
        // V93-LB3: 폴더 밖(to 없음)은 연결 줄을 거둔다 — 같은 조건(그때 본 폴더·옮긴 시각이 여전히 옛날)인 줄만. 자료 행은 그대로.
        const q = g.to ? db.from('app_library_folder_items').update({ folder_id: g.to }) : db.from('app_library_folder_items').delete();
        const up = await q.eq('workspace_id', workspaceId).eq('folder_id', g.from).lt('moved_at', cutoff).in('document_id', ids).select('document_id');
        if (up?.error) { log(g.to ? 'follow_update' : 'follow_outside'); skipped.follow_lost += ids.length; continue; }
        const n = Array.isArray(up?.data) ? up.data.length : 0;
        moved += n; if (!g.to) outside += n; skipped.follow_lost += ids.length - n;
      }
    }
    // 앱이 놓았던 자리 표식(won_p)이 있는 파일은 따라간 자리로 고쳐 둔다 — 안 그러면 다음에 사람이 그 옛 자리로 되옮겼을 때 '앱이 놓은 자리'로 읽힌다.
    if (changedAt) {
      const fileOf = new Map(files.map(f => [f.id, f]));
      await writeAll(plan.moves.map(m => fileOf.get(m.file)).filter(f => f?.appProperties?.[SYNC_PARENT]).map(f => [f.id, { appProperties: { [SYNC_PARENT]: f.parents[0] } }]));
    }
    return { moved, outside, more: plan.more, items, skipped };
  }

  // 자료 행 넣기. 한 묶음이 줄 하나의 값 때문에 거절되면(SQLSTATE 22·23) 한 줄씩 다시 넣어 나머지는 들어가게 한다(한 문장 = 전부 또는 전무).
  // 다른 실패(연결 끊김 등)는 넣어졌는지 모르므로 다시 하지 않는다(다음 확인에서 등록 여부를 다시 본다).
  async function insertDocs(rows) {
    const put = async list => {
      const { data, error } = await admin.from('app_documents').insert(list).select('id,file_id');
      if (!error && Array.isArray(data)) return { data };
      log('insert_' + (error?.code || 'x'));
      return { data: [], rowFault: /^2[23]/.test(String(error?.code || '')) };
    };
    const all = await put(rows);
    if (!all.rowFault || rows.length < 2) return all.data;
    const data = [];
    for (const r of rows) data.push(...(await put([r])).data);
    return data;
  }

  const readSettings = async () => {
    const { data, error } = await admin.from('app_drive_settings').select('*').eq('workspace_id', workspaceId).maybeSingle();
    if (error) { log('settings_read'); throw new AutoFail('db_read'); }
    return data;
  };
  const locked = (work, extra = {}) => withMirrorLock(mirrorLock(db, workspaceId), { tries: LOCK_TRIES_AUTO, ...(deps.sleep ? { sleep: deps.sleep } : {}) },
    work, () => ({ ok: true, added: 0, followed: 0, busy: true, more: true, ...extra }));
  // 자료실 드라이브 폴더가 살아 있고 앱이 만들지 않은 파일도 볼 수 있는 연결인가. null = 됨, 아니면 답에 실을 code.
  async function blocked(libraryId, scope) {
    if (scope && !(await scopeOk())) return 'scope_missing';
    const lib = await drive('library', `${DRIVE}/${encodeURIComponent(libraryId)}?fields=id,mimeType,trashed`);
    return !lib || lib.trashed === true || lib.mimeType !== FOLDER_MIME ? 'library_missing' : null;
  }
  // LIBTWO: 구글이 저장한 자리를 더 안 받으면 null(처음부터), 다른 실패는 그대로 멈춘다(자리를 옮기지 않으므로 다음에 다시 읽는다).
  async function changesAfter(cursor) {
    try { return await readChanges(getJson, cursor); }
    catch (e) {
      if (!(e instanceof ChangesFail)) throw e;
      log('changes_' + e.status);
      if (e.reset) return null;
      throw new AutoFail(e.status === 401 ? 'drive_auth_expired' : e.status === 403 ? 'drive_denied' : 'drive_unavailable', e.status === 401 || e.status === 403 ? 424 : 503);
    }
  }

  async function run({ trash = false } = {}) {
    const settings = await readSettings(), libraryId = settings?.library_folder_id;
    if (!isDriveId(libraryId)) return { ok: true, added: 0, code: 'library_missing' };
    // 칸이 아직 없으면(DB 적용 전) 전처럼 훑기만.
    if (!('library_drive_state' in settings)) {
      const code = await blocked(libraryId, true);
      return code ? { ok: true, added: 0, code } : locked(() => register(settings, libraryId));
    }
    const state = parseDriveState(settings.library_drive_state);
    const due = s => !s.cursor || !s.full_at || now() - s.full_at > FULL_MS;
    let peek = null;
    if (!due(state)) {
      peek = await changesAfter(state.cursor);
      // 바뀐 것도 되살린 것도 없으면 여기서 끝(보고 있는 동안의 보통 부름 — 잠금·폴더 읽기 없음).
      if (peek && !peek.list.length && !trash && !(await restoredSome(state))) return { ok: true, watch: true, added: 0, followed: 0, more: false, held: state.held };
    }
    if (!peek) { const code = await blocked(libraryId, true); if (code) return { ok: true, added: 0, code }; }
    return locked(() => live(libraryId, { trash, peek, due }), { watch: true });
  }
  // 드라이브를 따라 휴지통에 넣었던 자료 가운데 앱에서 되살린 것이 있나.
  async function restoredSome(state) {
    const ids = Object.keys(state.trashed);
    if (!ids.length) return false;
    const { data, error } = await admin.from('app_documents').select('id').eq('workspace_id', workspaceId).in('id', ids).is('deleted_at', null);
    return !error && Array.isArray(data) && data.length > 0;
  }
  // 잠금 안에서: 바뀐 것 반영 → (처음·하루 한 번) 나무 훑기 → 자리 저장. 저장은 반영이 끝난 뒤에만 하므로 중간에 멈추면 다음에 같은 것을 다시 본다(두 번 해도 결과가 같다).
  async function live(libraryId, { trash, peek, due }) {
    const settings = await readSettings(), state = parseDriveState(settings?.library_drive_state), was = JSON.stringify(driveStateRow(state, now()));
    if (settings?.library_folder_id !== libraryId) return { ok: true, added: 0, followed: 0, more: true, watch: true };
    const ctx = {
      admin, db, workspaceId, libraryId, log, now, titleFor: deps.titleFor, write, folderRead: () => folderRows(true), trashedPairs: trashedRows, fromDrive: d => isAutoNote(d.classification_note),
      skip: f => skipFolder(f, appFolderIdsFrom(settings)), recordings: f => isRecordingsFolder(f, libraryId),
      walkUnder: ids => walk(libraryId, appFolderIdsFrom(settings), () => true, ids), register: seen => register(settings, libraryId, seen),
    };
    const got = state.cursor ? (peek?.from === state.cursor ? peek : await changesAfter(state.cursor)) : null;
    let out = { ok: true, watch: true, added: 0, followed: 0, more: false }, did = null;
    if (state.cursor && !got) { state.cursor = null; state.full_at = null; }
    if (got) {
      if (got.list.some(c => c.gone || c.file?.trashed === true) || state.gone.docs.length || state.gone.folders.length) {
        const code = await blocked(libraryId, false);
        if (code) return { ok: true, added: 0, code };
      }
      const undone = await untrashRestored(ctx, state);
      try { did = await applyDriveChanges(ctx, { state, changes: got.list, done: got.done, confirm: trash }); }
      catch (e) { if (e instanceof AutoFail) throw e; log('live_apply'); throw new AutoFail('db_read'); }
      if (did.missing) return { ok: true, added: 0, code: 'library_missing' };
      if (!did.hold) state.cursor = got.next;
      out = { ...out, ...did.result, renamed: did.renamed, updated: did.updated, trashed: did.trashed, restored: did.restored + undone, held: did.held, more: !got.done };
    } else {
      // 처음: 지금 자리를 먼저 받아 두고 훑는다(훑는 사이 바뀐 것은 다음에 목록으로 온다).
      try { state.cursor = await startToken(getJson); }
      catch (e) { if (e instanceof AutoFail) throw e; log('start_token'); throw new AutoFail('drive_unavailable'); }
      state.full_at = null;
    }
    if (due(state)) {
      const full = await register(settings, libraryId);
      if (!full.more) state.full_at = now();
      out = { ...full, ...(did ? { renamed: did.renamed, updated: did.updated, trashed: did.trashed, restored: out.restored, held: did.held } : {}), added: out.added + full.added, followed: out.followed + full.followed,
        folders_made: (out.folders_made || 0) + full.folders_made, folders_linked: (out.folders_linked || 0) + full.folders_linked, more: full.more || out.more, watch: true };
    }
    const row = driveStateRow(state, now());
    if (JSON.stringify(row) !== was) {
      const { error } = await admin.from('app_drive_settings').update({ library_drive_state: row }).eq('workspace_id', workspaceId);
      if (error) { log('state_write'); throw new AutoFail('db_write'); }
    }
    return out;
  }
  const folderRows = async visible => {
    const rows = await pages((a, b) => db.from('app_library_folders').select('id,parent_id,name,sort_order,project_id,drive_folder_id,deleted_at').eq('workspace_id', workspaceId).order('id').range(a, b), 'folders');
    return visible ? rows.filter(f => f && !f.deleted_at) : rows;
  };
  // seen(LIBTWO): 바뀐 것 목록에서 고른 것만 {files, folders, recordings, docs, items, changedAt, folderRows, pairOf}. 없으면 나무를 훑는다.
  async function register(settings, libraryId, seen = null) {
    const appFolderIds = appFolderIdsFrom(settings);

    const folderRead = () => folderRows(false);
    const taskRead = () => pages((a, b) => db.from('app_task_attachments').select('drive_file_id').eq('workspace_id', workspaceId).order('drive_file_id').range(a, b), 'tasks');
    // 새 길인지: 자료가 든 폴더 목록(먼저 물을 폴더 차례에 쓴다)을 DB 함수에 묻는다. 함수가 없으면 옛 길.
    const first = seen ? { filled: [] } : await askSpots({}, {});
    let docs, folders, tasks, notes = [], items, registered;
    if (first === null) {
      [docs, folders, tasks, notes, items] = await Promise.all([
        pages((a, b) => admin.from('app_documents').select('id,file_id,file_size,mime_type,previous_files').eq('workspace_id', workspaceId).order('id').range(a, b), 'docs'),
        folderRead(), taskRead(),
        // 노트 첨부는 서버 키로 휴지통 노트까지 본다(휴지통 노트가 되살아날 수 있으므로 그 첨부는 계속 지킨다). 첨부 id만 쓴다.
        pages((a, b) => admin.from('app_notes').select('id,attachments').eq('workspace_id', workspaceId).not('attachments', 'is', null).order('id').range(a, b), 'notes'),
        pages((a, b) => db.from('app_library_folder_items').select('document_id,folder_id,moved_at').eq('workspace_id', workspaceId).order('document_id').range(a, b), 'items').catch(() => null),
      ]);
      registered = registeredIds(docs);
    } else {
      [folders, tasks] = seen ? [seen.folderRows, seen.files.length > seen.docs.length ? await taskRead() : []] : await Promise.all([folderRead(), taskRead()]);
    }
    const used = new Set();
    for (const t of tasks) if (isDriveId(t?.drive_file_id)) used.add(t.drive_file_id);
    for (const n of notes) for (const a of Array.isArray(n?.attachments) ? n.attachments : []) if (isDriveId(a?.drive_file_id)) used.add(a.drive_file_id);
    const pairOf = seen ? seen.pairOf : new Map();
    for (const f of folders) if (!f?.deleted_at && isDriveId(f?.drive_folder_id)) pairOf.set(f.drive_folder_id, f.id);

    // 업무 자료에서 비어 있는(또는 짝이 아직 없는) 폴더의 파일부터 묻는다.
    const filled = new Set(first === null ? (items || []).map(i => i?.folder_id).filter(Boolean) : first.off ? [] : first.filled);
    const tree = seen ? { files: seen.files, folders: seen.folders, partial: false, topSkip: {}, recordings: seen.recordings } : await walk(libraryId, appFolderIds, driveId => !filled.has(pairOf.get(driveId)));
    const made = await placeFolders(tree.folders, libraryId, pairOf, folders.filter(f => f && !f.deleted_at));
    const recordings = await placeRecordings(tree.recordings, folders, pairOf);
    if (seen) {
      const ids = [...new Set(tree.files.map(f => f.id))], mine = new Set(seen.docs.map(d => d.file_id));
      const known = await askKnown(ids.filter(x => !mine.has(x)));
      registered = new Set(ids.filter(x => !known.fresh.has(x)));
      for (const x of known.noted) used.add(x);
      docs = seen.docs; items = seen.items;
    } else if (first !== null) {
      // 본 파일만 묻는다. 등록 여부·노트 첨부(서비스 역할) → 연결 줄(내 토큰, 자리가 이미 같은 것은 빼고).
      const seen = [...new Set(tree.files.filter(f => isDriveId(f?.id) && f.mimeType !== FOLDER_MIME).map(f => f.id))];
      const known = await askKnown(seen);
      registered = new Set(seen.filter(x => !known.fresh.has(x)));
      for (const x of known.noted) used.add(x);
      docs = []; items = null;
      if (!first.off) {
        const spots = {};
        for (const f of tree.files) {
          if (!isDriveId(f?.id) || f.mimeType === FOLDER_MIME) continue;
          const ps = (Array.isArray(f.parents) ? f.parents : []).filter(isDriveId);
          spots[f.id] = ps.length === 1 ? ps[0] : null; // 부모가 하나가 아니면 '이미 같음'으로 빼지 않는다(followTarget parents)
        }
        const got = await askSpots(spots, Object.fromEntries(appPairs(folders, pairOf)));
        if (got && !got.off) {
          items = [];
          for (const r of got.rows) { docs.push({ id: r.d, file_id: r.f }); items.push({ document_id: r.d, folder_id: r.folder, moved_at: r.moved_at ?? null }); }
          // 폴더 밖 자료(연결 줄 없음): 따라가기는 '폴더 밖'으로 세고 넘긴다. 자료 id는 쓰이지 않아 자리만 채운다.
          got.loose.forEach((f, n) => docs.push({ id: 'loose:' + n, file_id: f }));
          docs.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
        }
      }
    }
    const plan = planAuto({ files: tree.files, libraryId, registered, used, pairOf, hold: made.hold, now: now() });
    const followed = await follow(docs, items, tree.files, folders, pairOf, libraryId, seen ? seen.changedAt : null);

    let added = 0, placed = 0, failed = 0, outside = 0, outsideLost = 0;
    for (let i = 0; i < plan.add.length; i += INSERT_CHUNK) {
      const part = plan.add.slice(i, i + INSERT_CHUNK);
      const rows = part.map(({ file: f }) => {
        const name = String(f.name || '이름 없음'), link = linkKind(f);
        const title = deps.titleFor(name);
        const auto = deps.classify(title + ' ' + name) || {};
        return {
          workspace_id: workspaceId, project_id: null, meeting_id: null, title, category: auto.category, source: auto.source || null,
          document_date: auto.document_date || null, description: null, tags: Array.isArray(auto.tags) ? auto.tags : [],
          drive_url: typeof f.webViewLink === 'string' && f.webViewLink.startsWith('https://') ? f.webViewLink : (link ? `https://drive.google.com/open?id=${f.id}` : `https://drive.google.com/file/d/${f.id}/view`),
          file_id: f.id, file_name: name, mime_type: f.mimeType || 'application/octet-stream', file_size: link ? null : Number(f.size),
          visibility: 'private', uploaded_by: userId, auto_classified: true, classification_note: AUTO_NOTE,
        };
      });
      const data = await insertDocs(rows);
      failed += part.length - data.length;
      if (!data.length) continue;
      added += data.length;
      // 짝 자료실 폴더로: 받는 폴더 트리거가 먼저 넣었을 수 있으므로 고치기 → 없으면 넣기(내 토큰, owner RLS).
      const docOf = new Map(data.map(r => [r.file_id, r.id]));
      // V93-LB2 ①: 자료실 맨 위 파일 → 폴더 밖. 받는 폴더 트리거가 넣은 연결 줄을 막 만든 이 자료 행에서만 거둔다(내 토큰, owner RLS).
      const topIds = part.filter(x => x.top).map(x => docOf.get(x.file.id)).filter(Boolean);
      if (topIds.length) {
        const off = await db.from('app_library_folder_items').delete().eq('workspace_id', workspaceId).in('document_id', topIds);
        if (off?.error) { log('item_outside'); outsideLost += topIds.length; } else outside += topIds.length;
      }
      const byFolder = new Map();
      for (const { file: f, folderId } of part) {
        const docId = docOf.get(f.id);
        if (!folderId || !docId) continue;
        if (!byFolder.has(folderId)) byFolder.set(folderId, []);
        byFolder.get(folderId).push(docId);
      }
      for (const [folderId, ids] of byFolder) {
        const up = await db.from('app_library_folder_items').update({ folder_id: folderId }).in('document_id', ids).select('document_id');
        if (up.error) { log('item_update'); continue; }
        const done = new Set((up.data || []).map(r => r.document_id));
        const rest = ids.filter(id => !done.has(id));
        if (rest.length) {
          const ins = await db.from('app_library_folder_items').insert(rest.map(id => ({ document_id: id, folder_id: folderId, workspace_id: workspaceId })));
          if (ins.error) { log('item_insert'); placed += done.size; continue; }
        }
        placed += ids.length;
      }
    }
    // V92-LB1: 맨 위(폴더 밖) 어긋남 숫자. 서버 기록에 숫자 한 줄(이름·id 없음) + 답의 top. 판정·등록은 위 그대로.
    const liveFolders = new Set(folders.filter(f => f?.id && !f.deleted_at).map(f => f.id));
    const topFiles = tree.files.filter(f => (Array.isArray(f.parents) ? f.parents : []).includes(libraryId));
    const topPlan = planAuto({ files: topFiles, libraryId, registered, used, pairOf, hold: made.hold, now: now() });
    const topDrive = tree.folders.filter(f => (Array.isArray(f.parents) ? f.parents : []).includes(libraryId));
    const top = topReport({
      files: topFiles, libraryId, registered, fileDoc: new Map(docs.filter(d => isDriveId(d?.file_id)).map(d => [d.file_id, d.id])),
      items: followed.items || [], liveFolders, plan: topPlan,
      topFolders: { paired: topDrive.filter(f => pairOf.has(f.id)).length, unpaired: topDrive.filter(f => !pairOf.has(f.id)).length, skipped: { ...tree.topSkip } },
    });
    if (followed.items === null) top.items_unread = true;
    if (!seen) info(top);
    return { ok: true, added, placed, outside, failed, followed: followed.moved, followed_outside: followed.outside, top, recordings, folders_made: made.made, folders_linked: made.linked, partial: tree.partial, wait_ms: plan.waitMs, more: plan.more || tree.partial || made.more || followed.more, skipped: { ...plan.skipped, ...made.skipped, ...followed.skipped, ...(outsideLost ? { outside_lost: outsideLost } : {}) } };
  }
  return { run, AutoFail };
}
