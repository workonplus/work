// 이용자 기능 줄이기(이슈 #5071, docs/design/slim-users.md 3-2): 서버 함수의 '전체 기능만' 문. 판정·동작 표는 이 파일 한 곳.
// - 전체 기능(full_app) 작업공간 = 서버 허용 표(app_operator_features, SQL로만 씀)에 full_app 줄이 있는 곳. 그 밖은 모두 '줄인 작업공간'.
// - 함수마다 동작(action) 이름을 빠짐없이 적고 셋 가운데 하나로 가른다.
//     keep  : 그대로(판정을 읽지도 않는다 — 남기는 기능이 허용 표 읽기 실패로 막히지 않게)
//     full  : 전체 기능 작업공간만. 아니면 쓰기·바깥 호출 전에 403 feature_off
//     split : 한 동작이 남기는 줄과 끄는 줄을 함께 다룬다. 함수가 대상을 서버에서 읽어 '남기는 줄'인지 정한 뒤 gate.split()에 넘긴다
// - 표에 없는 동작은 full로 다룬다(닫힌 쪽). 시험(tests/security/slim-gate-actions.test.mjs)이 함수 원문에서 동작 이름을 뽑아
//   표와 맞춰 보므로, 새 동작이 분류 없이 들어오면 시험이 깨진다.
// - 판정을 읽지 못하면(함수 없음·오류·모양 틀림) 닫는다(403 feature_off). 작업공간은 서버가 로그인에서 정한 값만 넘긴다.
// - Node 시험·Deno 배포 양쪽에서 읽으므로 .mjs로 둔다(ai-user-cap.mjs와 같은 방식).
//
// 가르는 기준(표를 고칠 때 이 차례로 본다)
//   1) 남기는 화면(노트·일정·조직·사업, 일기의 그날 사진, 보드에 사진 넣기, 내보내기, 계정 지우기)이 부르는 동작 → keep
//   2) 읽기만 하는 동작, 내 클라우드 연결·끊기·폴더 고르기(연결 설정) → keep (읽기는 좁히지 않는다)
//   3) 내 클라우드·색인·자료에 쓰는 동작(이름 바꾸기·옮기기·지우기·만들기·올리기·설명 쓰기) → full
//   4) 화면째로 끄는 기능(드라이브 화면, 폰 앱 사진 뜻 묶음)만 쓰는 함수 → 읽기까지 full

export const SLIM_CODE = 'feature_off';
export const SLIM_STATUS = 403;
export const SLIM_MESSAGE = '이 계정에서는 쓰지 않는 기능이에요.';
export const SLIM_FEATURE = 'full_app';
export const SLIM_VERDICTS = Object.freeze(['keep', 'full', 'split']);

const K = 'keep', F = 'full', S = 'split';
const table = (rows) => Object.freeze(Object.assign(Object.create(null), rows));

export const SLIM_ACTIONS = Object.freeze({
  // 드라이브 화면(원드라이브·구글 드라이브 탐색기)과 폰 앱 뒤에서 받기·보내기만 쓴다 → 읽기까지 모두 full.
  'cloud-files': table({
    status: F, sync: F, thumb: F, folder: F, media: F, 'media-url': F, 'open-url': F, preview: F, rename: F, mkdir: F, move: F, trash: F, trash_list: F, untrash: F, purge: F,
    across: F, copy: F, job_add: F, job_list: F, job_pause: F, job_resume: F, job_cancel: F,
    upload_open: F, upload_resume: F, upload_progress: F, upload_done: F, star: F,
  }),
  // 보드에 사진 넣기(목록·작은 그림·원본 보기)가 쓴다. 읽기·연결 설정은 keep, 드라이브에 쓰는 것은 full.
  'gdrive-photos': table({
    status: K, folders: K, 'folder-toggle': K, sync: K, list: K, thumb: K, media: K, 'photos-meta-read': K,
    'content-find': K, 'drive-find': K, 'desc-get': K, 'desc-words': K,
    'desc-set': F, rename: F, move: F, trash: F, 'photos-meta-write': F, 'folder-create': F, 'folder-rename': F, 'folder-trash': F,
  }),
  // 일기의 그날 사진·보드에 사진 넣기가 쓴다. 연결·읽기는 keep, 원드라이브·사진 기록에 쓰는 것은 full.
  'onedrive-photos': table({
    status: K, 'auth-start': K, 'auth-finish': K, disconnect: K, folders: K, 'folder-set': K, 'whole-drive': K, 'folders-tree': K, 'folder-toggle': K, sync: K,
    photos: K, photo: K, 'photo-urls': K, 'media-url': K, 'photos-meta-read': K, library: K, months: K, 'photo-months': K, days: K,
    'trash-list': K, 'copy-check': K, 'kept-list': K, 'trash-watch': K,
    'photo-delete': F, 'photos-meta-write': F, 'trash-restore': F, 'trash-purge': F, 'folder-create': F, 'folder-rename': F, 'folder-move': F, 'folder-delete': F,
    'photos-move': F, 'trash-log': F, 'kept-drop': F, 'trash-seen': F,
  }),
  // 폰 앱 사진 뜻 묶음(사진 화면 찾기용)만 쓴다 → 모두 full.
  'photo-looks-drive': table({ list: F, get: F, put: F }),
  // 작은 사진을 바깥 저장에도 두기(이슈 #5560). 전체 기능 작업공간의 사본만 옮긴다 → 모두 full.
  'store-copy': table({ sync: F, check: F, fill: F }),
  // 올리기 한 입구가 여러 일을 한다. 요청 모양으로 동작 이름을 정한다(slimLibraryUploadAction).
  //   upload:meeting  사업 보고(회의) 첨부 — 폰 앱 뒤에서 올리기도 이 모양 → keep
  //   upload:new      이어진 곳 없이 파일만 — 조직 화면 첨부가 이 모양으로 올리고 화면이 뒤에 조직에 잇는다(서버가 가를 값이 없다) → keep
  //   upload:receive  PC 올리기 도구의 업무 자료 받는 폴더 칸 / upload:folder 정해 둔 업무 자료 폴더로 / upload:replace 바꿔 올리기 → full
  'library-files': table({
    photo: K, 'photo-brief': K, 'upload:record_line': K, 'upload:meeting': K, 'upload:new': K,
    'drive-auto': F, 'previous-keep': F, 'upload:replace': F, 'upload:receive': F, 'upload:folder': F,
  }),
  // 보기(글자 읽기·HTML 보기)·노트/할 일 첨부 다루기·일정 사진 잇기는 keep. 한글 편집·드라이브 파일 등록은 full.
  // 자료 줄을 다루는 동작(이름 바꾸기·휴지통·영구 삭제)은 split: 남기는 기록에 붙은 줄(사업 보고·사업·조직에 이어졌거나 노트가 가리킴)만 keep.
  // brief-*는 AI 문(ai-user-cap)이, dev-*는 운영자 기능 키가 이미 닫는다.
  'document-actions': table({
    'html-view': K, 'document-text': K, 'brief-start': K, 'brief-step': K, 'trash-file': K, 'restore-file': K,
    'register-basket-attachment': K, 'link-event-photo': K, 'dev-inbox': K, 'dev-made': K,
    'hwp-open': F, 'hwp-overwrite': F, 'register-drive-file': F, 'agreement-split': F,
    'rename-file': S, delete: S, 'delete-many': S, purge: S,
  }),
  // 내려받기(내보내기·보기)는 keep. 업무 자료↔드라이브 맞추기·폴더 모으기·옛 사업 파일 올리기는 full.
  'workspace-drive': table({
    download: K, 'download-token': K,
    upload: F, 'drive-mirror': F, 'drive-place': F, 'gather-folders': F,
  }),
});

/** 그 함수의 그 동작 판정. 표에 없으면 null(부르는 쪽은 full로 다룬다). */
export function slimVerdict(fn, action) {
  const t = SLIM_ACTIONS[fn];
  if (!t || typeof action !== 'string') return null;
  const v = t[action];
  return v === K || v === F || v === S ? v : null;
}

/** library-files 올리기(multipart) 요청의 동작 이름. 값은 서버가 읽은 요청 칸에서만 정한다. */
export function slimLibraryUploadAction({ mode = '', replaceId = '', receive = '', folderId = '', meetingId = '' } = {}) {
  if (mode === 'record_line') return 'upload:record_line';
  if (replaceId) return 'upload:replace';
  if (receive === 'required') return 'upload:receive';
  if (folderId) return 'upload:folder';
  if (meetingId) return 'upload:meeting';
  return 'upload:new';
}

/** 남기는 기록에 붙은 자료 줄인가(app_documents 한 줄 + 노트가 그 파일을 가리키는지). 모양이 틀리면 false(닫힌 쪽). */
export function slimAttachedDocument(row, noteReferenced = false) {
  if (!row || typeof row !== 'object') return false;
  const set = (v) => typeof v === 'string' && v.length > 0;
  return set(row.meeting_id) || set(row.project_id) || set(row.organization_id) || noteReferenced === true;
}

export class SlimGateError extends Error {
  constructor() { super(SLIM_MESSAGE); this.name = 'SlimGateError'; this.status = SLIM_STATUS; this.code = SLIM_CODE; }
}

/**
 * 요청 하나에 문 하나. readFull은 '이 작업공간이 전체 기능인가'를 서버에서 읽어 true/false로 답한다(요청당 한 번만 부른다).
 * @param {string} fn 함수 이름(SLIM_ACTIONS의 키)
 * @param {() => Promise<unknown>} readFull
 */
export function createSlimGate(fn, readFull) {
  if (!SLIM_ACTIONS[fn]) throw new Error('slim-gate: unknown function ' + fn);
  let memo = null;
  const isFull = () => (memo ??= (async () => { try { return (await readFull()) === true; } catch { return false; } })());
  const must = async () => { if (!(await isFull())) throw new SlimGateError(); };
  return {
    isFull,
    verdict: (action) => slimVerdict(fn, action),
    /** check()의 참/거짓 판(던지지 않음): 지나가도 되면 true. */
    async ok(action) { return slimVerdict(fn, action) === K || await isFull(); },
    /** split()의 참/거짓 판(던지지 않음). */
    async okSplit(action, kept) {
      if (await isFull()) return true;
      if (slimVerdict(fn, action) !== S) return false;
      try { return (await kept()) === true; } catch { return false; }
    },
    /** keep이면 그냥 지나간다. full·표에 없음이면 전체 기능만. split 동작은 split()을 써야 한다(여기로 오면 닫힌 쪽). */
    async check(action) {
      if (slimVerdict(fn, action) === K) return;
      await must();
    },
    /** split 동작: kept()가 '남기는 줄'이라고 답하면 지나가고, 아니면 전체 기능만. 전체 기능 작업공간은 kept()를 부르지 않는다(전과 같은 읽기 수). */
    async split(action, kept) {
      if (slimVerdict(fn, action) !== S) return await must();
      if (await isFull()) return;
      let ok = false;
      try { ok = (await kept()) === true; } catch { ok = false; }
      if (!ok) throw new SlimGateError();
    },
  };
}

/** supabase-js 서버 클라이언트(service role)로 읽기. workspaceId는 서버가 DB·로그인에서 확인한 값만. */
export function slimFullReader(admin, workspaceId) {
  return async () => {
    const { data, error } = await admin.rpc('app_workspace_is_full', { p_workspace: workspaceId });
    if (error) throw error;
    return data;
  };
}

/** 이름 고르기용(이슈 5561, brand-folders.mjs): 전체 기능이면 true, 없으면 false, 확인하지 못하면 null. 막는 판정에는 쓰지 않는다(위 createSlimGate가 한다). */
export async function workspaceFullOrNull(admin, workspaceId) {
  try { const answer = await slimFullReader(admin, workspaceId)(); return typeof answer === 'boolean' ? answer : null; } catch { return null; }
}

/** 서버 키 PostgREST 길(db(path, init) → 답 JSON)로 읽기. */
export function slimFullRestReader(rest, workspaceId) {
  return async () => await rest('rpc/app_workspace_is_full', { method: 'POST', body: JSON.stringify({ p_workspace: workspaceId }) });
}
