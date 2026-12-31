// S68-02(사용자 11/22 08:49 결정): 서버가 사용자 드라이브에 만드는 폴더 이름. 지금 이름은 누구나 '복둥닷컴 …'(요청 #5424, 그 전 'WORK ON+ …'·'노조+ …').
// S69-42(사용자 11/24 15:49 "중단없이 꾸준히 WORK ON+ 등 최신 이름으로 폴더 명도 최신화"): 앱 폴더는 이름이 아니라 저장한 id·표식으로 찾고,
// 옛 이름(아래 olds)은 계속 알아본다. 기능이 그 폴더를 쓸 때(app-folders.mjs renameIfOld)와 [한곳으로 모으기]를 누를 때 새 이름으로 바꾼다.
// 바꾸려는 새 이름의 폴더가 같은 자리에 이미 있으면 합치지 않고 그대로 둔다(결과에 '같은 이름 있음'으로 셈).
// (S69-41로 바뀜: 구글 드라이브 폴더는 새로 만들 때 늘 새 이름, 이미 있는 폴더는 사람이 [한곳으로 모으기]를 누를 때만 표식으로 알아본 앱 폴더의 옛 이름을 바꾼다.)
// 데이터 안전이 먼저다: 이미 있는 폴더의 이름은 몰래 바꾸지 않는다. 찾을 때는 옛 이름·새 이름을 모두 보고, 옛 이름 폴더가 있으면 그것을 계속 쓴다.
// 새로 만들 때만 이름을 고른다(folderNameFor). nojo_words인지 모르면(확인 실패) 지금 이름 그대로(옛 이름) — 지금 동작과 같은 쪽.
// 화면(app/brand/girok-words.mjs '노조+' → 'WORK ON+')도 같은 규칙으로 글자를 보인다. 서버가 실제 폴더 이름을 알려 줄 수 있으면 화면은 그 이름을 쓴다.
// DOM·네트워크 없음(단위 시험 tests/brand-folders.test.mjs).
export const NOJO_WORDS_FEATURE = 'nojo_words';

// S69-20(사용자 11/24 08:48 'ㄱ'): 서버가 새 사용자 드라이브 맨 위에 만드는 앱 폴더 이름(자료실·회의자료·회의 녹음이 이 아래).
// 이미 있는 사람은 app_drive_settings.root_folder_id(폴더 id)로 찾으므로 이름을 바꾸지 않는다(사용자는 '웹2' 그대로 — 드라이브에서 바꾼 이름 존중).
// 옛 기본 이름: library-files·workspace-drive '공공기관사업팀 Workspace', meeting-files·meeting-transcribe '웹2'.
// S69-41(사용자 11/24 "구글드라이브에 웹2, 노조플러스 같은 옛 이름 모두 WORK ON PLUS 라는 새 이름으로"):
// 구글 드라이브에 앱이 만드는 폴더의 앱 이름 글자는 이 한 줄이 기준이다. 'WORK ON PLUS'로 바꾸려면 여기만 고친다
// (지금 'WORK ON+' 이름 폴더는 PAST_BRANDS 덕분에 옛 이름이 되어 [한곳으로 모으기]가 새 글자로 다시 바꾼다).
// 요청 #5424(2026-12-29 사용자 결정): 앱 이름이 '복둥닷컴'이 되어 폴더 이름도 '복둥닷컴 …'. 마침표가 든 'bokdoong.com'은 폴더 이름에 쓰지 않는다
// (점 뒤가 확장자로 읽히는 곳이 있다). 'WORK ON+ …'는 PAST_BRANDS라 옛 이름이 되어, 기능이 그 폴더를 쓸 때 이름만 새 이름으로 바뀐다.
// 되돌릴 때는 이 한 줄만 'WORK ON+'로: '복둥닷컴 …' 폴더는 KNOWN_BRANDS 덕분에 계속 같은 폴더로 알아보고(다시 바꾸지는 않는다) 새로 만들지 않는다.
export const DRIVE_BRAND = '복둥닷컴';
// 예전에 드라이브 폴더 이름에 썼던 앱 이름(지금 DRIVE_BRAND와 같으면 빠진다).
const PAST_BRANDS = Object.freeze(['WORK ON+']);
const pastBrand = suffix => PAST_BRANDS.map(b => `${b}${suffix}`);
// 요청 #5424(2026-12-29 사용자 결정 '앱의 옛 이름을 드라이브 폴더까지 모두 복둥닷컴으로, 연결 끊김 없이'):
// 드라이브 폴더 이름에 쓰였거나 쓰일 앱 이름 전부. 읽는 쪽(찾기·판별·건너뛰기)은 이 목록의 이름을 모두 같은 앱 폴더로 알아본다.
// 이름을 '바꾸는' 기준(olds)과는 따로다: 여기에만 있고 PAST_BRANDS에 없는 이름은 알아보기만 하고 바꾸지 않는다.
// 그래서 DRIVE_BRAND를 새 이름으로 올리기 전에도, 올렸다가 되돌린 뒤에도 새 이름 폴더를 같은 폴더로 계속 쓴다(하나 더 만들지 않는다).
export const KNOWN_BRANDS = Object.freeze(['WORK ON+', '복둥닷컴']);
const knownBrand = (suffix, prefix = '') => KNOWN_BRANDS.map(b => `${prefix}${b}${suffix}`);

export const ROOT_FOLDER_NAME = DRIVE_BRAND;
const without = (list, now) => Object.freeze([...new Set(list)].filter(n => n !== now));
// 맨 위 앱 폴더의 옛 기본 이름(앱이 만들 때 쓴 이름만). 사람이 드라이브에서 다른 이름으로 바꿨으면 그 이름은 그대로 둔다.
export const ROOT_OLD_NAMES = without(['웹2', 'Web2', '공공기관사업팀 Workspace', '노조+', '노동조합+', ...PAST_BRANDS], ROOT_FOLDER_NAME);
/** 맨 위 앱 폴더를 이름으로 찾을 때 볼 앱 이름(지금 이름 먼저, 그다음 KNOWN_BRANDS). 사람이 붙였을 수 있는 옛 기본 이름('웹2' 등)은 넣지 않는다. */
export const ROOT_BRAND_NAMES = Object.freeze([...new Set([ROOT_FOLDER_NAME, ...KNOWN_BRANDS])]);

// old: 예전 대표 이름(찾기 보조), now: 지금 이름(새로 만들 때·이름 맞추기), olds: 이름 맞추기가 now로 바꿀 옛 이름 전부.
// 구글 드라이브 폴더(drive: true)는 새로 만들 때도 늘 now(S69-41). photo_trash는 원드라이브라 예전 규칙(S68-02) 그대로.
const driveKind = (old, suffix, more = []) => {
  const now = `${DRIVE_BRAND}${suffix}`;
  const olds = without([old, ...more, ...pastBrand(suffix)], now);
  return Object.freeze({ old, now, olds, known: Object.freeze([...new Set([...olds, now, ...knownBrand(suffix)])]), drive: true });
};
export const FOLDER_NAMES = Object.freeze({
  // record-backup '내 기록 백업' 맨 위 폴더(찾기는 이름이 아니라 appProperties 표식 kptu_backup=root)
  record_backup: driveKind('노조+ 백업', ' 백업'),
  // _shared/hwp-edit.ts 한글 문서 덮어쓰기 전 사본 폴더(표식 kptu_app_folder=edit_backup, 옛 폴더만 이름으로 한 번)
  edit_backup: driveKind('노조+ 편집 백업', ' 편집 백업', ['Web2 편집 백업']),
  // _shared/drive-upload.ts 바구니 원본 폴더(저장한 id basket_folder_id·표식 kptu_app_folder=basket)
  basket: driveKind('Web2 바구니', ' 바구니'),
  // drive-summary 읽기용 사본(표식 kptu_summary=folder)
  copy: driveKind('노조+ 읽기용 사본', ' 읽기용 사본', ['Web2 읽기용 사본']),
  // onedrive-photos 사진 휴지통(고른 맨 위 폴더 바로 아래, 저장한 id로 찾고 없을 때만 이름). 원드라이브라 [한곳으로 모으기] 대상은 아니고,
  // S69-42(사용자 11/24 15:46 "WORK ON+ 휴지통이어야하지 않은지"): 서버가 휴지통을 쓸 때마다 옛 이름 둘을 '.WORK ON+ 휴지통'으로 바꾼다.
  photo_trash: (() => {
    const now = `.${DRIVE_BRAND} 휴지통`;
    const olds = without(['.노조+ 휴지통', '.Web2 휴지통', ...pastBrand(' 휴지통').map(n => `.${n}`)], now);
    return Object.freeze({ old: '.노조+ 휴지통', now, olds, known: Object.freeze([...new Set([...olds, now, ...knownBrand(' 휴지통', '.')])]), drive: false });
  })(),
});

// S71-49 NOTE-보드사진(사용자 결정 2026-11-26 "보드 위에 붙여넣은 사진은 WORK ON + 폴더 안에 보드 사진 관련 폴더를 만들어서 자동으로 거기"):
// 노트 보드에 넣은 사진 파일이 들어가는 폴더 이름. 맨 위 앱 폴더(app_drive_settings.root_folder_id) 바로 아래에 서버가 찾거나 만든다
// (_shared/drive-upload.ts boardPhotoFolder). 앱 이름이 붙지 않는 이름이라 브랜드가 바뀌어도 그대로다.
export const BOARD_PHOTO_FOLDER_NAME = '보드 사진';

// NOTE-첨부폴더(사용자 결정 2026-11-28 "Work on + 폴더 … 안에 노트 첨부 폴더를 만들고 거기다 모아"): 노트에 붙인 파일이 들어가는 폴더 이름.
// 맨 위 앱 폴더(root_folder_id) 바로 아래에 서버가 찾거나 만든다(_shared/drive-upload.ts noteFilesFolder). 맨 위 앱 폴더를 모르거나 못 쓰면
// 예전 자리(바구니 폴더 안 같은 이름 폴더). 앱 이름이 붙지 않는 이름이라 브랜드가 바뀌어도 그대로다.
export const NOTE_FILES_FOLDER_NAME = '노트 첨부';

// TGSEND2-FILE(요청 #4636, 설계 docs/design/tg-send-2.md 5.1 ①): Claude 대화에 올린 파일을 확인 전까지 잠깐 두는 폴더 이름. 맨 위 앱 폴더(root_folder_id)
// 바로 아래에 tg-send가 찾거나 만든다. 보낸 뒤(또는 안 보낸 초안은 다음 첨부 때) 안의 사본은 드라이브 휴지통으로 간다.
export const TG_SEND_FILES_FOLDER_NAME = '텔레그램 보낼 파일';

// BOARD-파일바로(사용자 결정 2026-11-28 "첨부된 파일은 '보드에서 올린 파일'이나 '잡동사니'로 자동으로 올라가"): 노트 보드에 끌어 놓거나
// [파일] › [기기에서 올리기]로 올린 사진 아닌 파일이 들어가는 폴더 이름. 보드 사진과 같은 규칙으로 맨 위 앱 폴더(root_folder_id) 바로 아래에
// 서버가 찾거나 만든다(_shared/drive-upload.ts boardFilesFolder). 두 후보 중 무엇이 든 폴더인지 뜻이 분명한 쪽.
export const BOARD_FILES_FOLDER_NAME = '보드에서 올린 파일';

/** 이 종류 폴더로 알아볼 이름 전부(옛 이름들 + 지금 이름 + KNOWN_BRANDS로 만든 이름). 표식 없는 옛 폴더 찾기·이름 거절·건너뛰기에 쓴다. */
export const knownFolderNames = kind => FOLDER_NAMES[kind].known;

// 이슈 5561(2027-01-01 사용자 결정): '복둥닷컴'은 운영자(전체 기능 작업공간)만의 이름이다. 전체 기능이 없는 작업공간은 앱도 드라이브 폴더도 'WORK ON+'.
// 가르는 값은 주소가 아니라 서버의 작업공간 기능이다: full = true(전체 기능)·false(없음)·null(확인 못 함). 부르는 쪽이 안 넘기면(운영자만 쓰는 길) 전체 기능으로 본다.
// 이미 '복둥닷컴 …'이 된 그 사람의 폴더는 되돌리지 않고 같은 폴더로 계속 쓴다(KNOWN_BRANDS). 확인을 못 했으면 이미 있는 폴더 이름을 바꾸지 않는다.
export const SLIM_BRAND = 'WORK ON+';
/** @param {boolean | null} [full] */
export const brandFor = (full = true) => full === false ? SLIM_BRAND : DRIVE_BRAND;
const slimNow = kind => FOLDER_NAMES[kind].now.replace(DRIVE_BRAND, SLIM_BRAND);
/** 이 작업공간에 새로 만들 때 쓸 폴더 이름. kind 'root'는 맨 위 앱 폴더.
 * @param {string} kind
 * @param {boolean | null} [full] */
export const newFolderName = (kind, full = true) => kind === 'root' ? brandFor(full) : full === false ? slimNow(kind) : FOLDER_NAMES[kind].now;
/** 폴더 이름을 바꿀지 정하려고 작업공간 기능을 물어야 하는가(이미 지금 이름이면 묻지 않는다 — 읽기 수가 늘지 않게). */
export const mayRename = (kind, name) => (kind === 'root' ? rootRenameTo(name) : renameTo(kind, name)) !== null;

/** 이름 맞추기: 지금 이름이 이 종류의 옛 이름이면 새 이름, 아니면(이미 새 이름·사람이 바꾼 이름) null.
 * S69-42: 원드라이브 사진 휴지통도 같은 규칙(서버가 쓸 때 바꾼다). NFC로 맞춰 본다(원드라이브 이름은 NFD로 올 수 있음).
 * @param {string} kind
 * @param {any} name
 * @param {boolean | null} [full] */
export function renameTo(kind, name, full = true) {
  const k = FOLDER_NAMES[kind];
  if (!k || full === null || typeof name !== 'string') return null;
  const now = newFolderName(kind, full), was = name.normalize('NFC').trim();
  return was !== now && k.olds.includes(was) ? now : null;
}
/** 맨 위 앱 폴더 이름 맞추기: 옛 기본 이름이면 새 이름, 아니면 null.
 * @param {any} name
 * @param {boolean | null} [full] */
export const rootRenameTo = (name, full = true) => {
  if (full === null || typeof name !== 'string' || !ROOT_OLD_NAMES.includes(name.trim())) return null;
  const now = newFolderName('root', full);
  return name.trim() === now ? null : now;
};

// BRAND-복둥닷컴: 서버 글자에 보이는 앱 이름은 이 한 줄에서만 나온다(글자로 적지 않고 `${APP_NAME}`을 쓴다). 이름의 원본은
// app/brand/faces.mjs NAME이고, Edge 배포 묶음은 app/을 불러올 수 없어 같은 글자를 여기 한 번만 적는다(tests/brand-server-name.test.mjs가 같은지 본다).
export const APP_NAME = '복둥닷컴';

// S68-21(사용자 11/22 17:04): 서버가 새로 만드는 문서 안에 쓰는 앱 이름(record-backup 읽기용 문서 첫 줄). 폴더 이름과 같은 규칙.
export const APP_NAMES = Object.freeze({ old: '노조+', now: APP_NAME });

/** 서버가 이 작업공간 사람에게 보이는 글에 쓸 앱 이름(이슈 5561: 전체 기능이 없으면 'WORK ON+', 확인 못 했으면 지금 이름).
 * @param {boolean | null} [full] */
export const appNameFor = (full = true) => full === false ? SLIM_BRAND : APP_NAMES.now;

/** 이 종류 폴더의 이름 둘(옛·새). 찾기·휴지통 판별·이름 거절에 쓴다. */
export const folderNames = kind => [FOLDER_NAMES[kind].old, FOLDER_NAMES[kind].now];

/** 새로 만들 때 쓸 이름. 늘 새 이름(구글 드라이브 S69-41, 원드라이브 사진 휴지통 S69-42 — 사용자도 WORK ON+).
 * keepOld는 예전 부르는 쪽과 모양을 맞추려고 받기만 하고 쓰지 않는다. */
export function folderNameFor(kind, keepOld) {
  const names = FOLDER_NAMES[kind];
  if (!names) throw new Error(`모르는 폴더 종류: ${kind}`);
  return names.now;
}

/** 로그인 사용자 토큰으로 부른 app_my_features() 답 → 옛 이름을 쓰나(true/false). 답이 목록이 아니면 null(모름). */
export function keepOldFromMyFeatures(features) {
  return Array.isArray(features) ? features.includes(NOJO_WORDS_FEATURE) : null;
}

/** service role로 부른 app_operator_feature_workspace('nojo_words') 답 → 이 작업공간이 옛 이름을 쓰나.
 * 답: 그 기능이 있는 작업공간 하나의 id, 없으면(또는 둘 이상이면) null. id가 이 작업공간이면 true, null이면 false, 그 밖(실패 등) null. */
export function keepOldFromFeatureWorkspace(answer, workspaceId) {
  if (typeof answer === 'string' && answer) return answer === workspaceId;
  if (answer === null) return false;
  return null;
}

/** Drive 검색 쿼리(q)의 작은따옴표 글자 안에 넣을 이름. '+'·공백은 그대로 되고, 역슬래시·작은따옴표만 막는다(URLSearchParams가 '+'를 %2B로 보냄). */
export const driveQuoted = name => String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
