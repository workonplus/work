// S69-22(사용자 11/24 08:54 "앱과 자동 수집이 쓰고 있는것좀 한 폴더에 몰아두면 안되니"):
// 서버가 사용자 드라이브에 만드는 앱 폴더를 '맨 위 앱 폴더'(app_drive_settings.root_folder_id — 사용자 '웹2', 새 사용자 'WORK ON+') 한 곳 아래로 모은다.
//
// 규칙(이 파일 하나가 기준):
// - 맨 위 앱 폴더는 이름이 아니라 저장한 id(root_folder_id)로만 찾는다. 이름은 바꾸지 않는다(사용자 드라이브 존중).
// - 앱 폴더(바구니·백업·편집 백업·읽기용 사본)는 '내 드라이브 맨 위' 또는 '맨 위 앱 폴더 바로 아래' 둘 중 어디에 있어도 같은 폴더로 찾는다
//   (topParentsClause). 그래서 [앱 폴더 한곳에 모으기]로 옮긴 뒤에도 새 폴더를 또 만들지 않는다.
// - 찾기는 저장한 id(바구니 basket_folder_id) 또는 appProperties 표식(kptu_backup·kptu_summary·kptu_app_folder)으로.
//   표식이 없는 옛 폴더(편집 백업)만 이름으로 한 번 찾고, 찾으면 표식을 적어 둔다(다음부터는 표식).
// - 새로 만들 때는 맨 위 앱 폴더 id를 알면 그 아래, 모르면(자료실을 아직 안 쓴 새 사용자) 지금처럼 내 드라이브 맨 위
//   (createParentFor). 맨 위 앱 폴더를 이 함수들이 몰래 만들지는 않는다 — 맨 위 앱 폴더가 처음 생길 때 서버가 모은다
//   (S70-29, gather-folders.mjs gatherIntoNewRoot — 옛 [한곳으로 모으기] 버튼은 지움).
// - 앱 코드 밖(사용자 Apps Script·PC 텔레그램 수집기)이 쓰는 폴더는 모으지 않는다(NOT_GATHERED — 옮기면 그쪽이 깨질 수 있음).
// - S69-41: [한곳으로 모으기]는 표식(또는 저장한 id)으로 알아본 앱 폴더의 옛 이름('Web2 바구니'·'노조+ 백업' 등)만 새 이름으로 바꾼다
//   (renameQuery·renameTarget). 사람이 직접 바꾼 이름·사람이 만든 폴더는 건드리지 않는다. 이름 글자는 brand-folders.mjs 한 곳.
// DOM·네트워크 없음(단위 시험 tests/app-folders.test.mjs).
import { FOLDER_NAMES, knownFolderNames, renameTo, rootRenameTo } from './brand-folders.mjs';

/** 드라이브 파일 id 모양(쿼리 글자 안에 그대로 넣어도 되는 글자만). 'root' 별칭은 id가 아니다. */
export const isDriveId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(v);

/** 표식 열쇠: 이 파일이 새로 붙이는 앱 폴더 표식(바구니·편집 백업). 기존 표식(kptu_backup·kptu_summary)은 그대로 쓴다. */
export const APP_FOLDER_MARK = 'kptu_app_folder';

/** 앱 폴더가 놓일 수 있는 부모: 내 드라이브 맨 위('root')와 맨 위 앱 폴더(들). */
export function topParents(rootIds) {
  const list = (Array.isArray(rootIds) ? rootIds : [rootIds]).filter(isDriveId);
  return ['root', ...new Set(list)];
}

/** Drive 검색(q)에 넣는 부모 조건: ('root' in parents or '<맨 위 앱 폴더>' in parents). */
export function topParentsClause(rootIds) {
  return '(' + topParents(rootIds).map(id => `'${id}' in parents`).join(' or ') + ')';
}

/** 새 앱 폴더를 만들 부모: 맨 위 앱 폴더 id를 알면 그것, 아니면 'root'(지금 동작). */
export const createParentFor = rootId => isDriveId(rootId) ? rootId : 'root';

/** 폴더의 부모 목록이 '맨 위 또는 맨 위 앱 폴더 바로 아래'인지. rootIdOfDrive: 쿼리로 확인한 내 드라이브 맨 위 id(모르면 null). */
export function placedAtTop(parents, rootIds, rootIdOfDrive = null) {
  if (!Array.isArray(parents) || parents.length !== 1 || typeof parents[0] !== 'string') return false;
  const ok = new Set(topParents(rootIds).filter(id => id !== 'root'));
  if (isDriveId(rootIdOfDrive)) ok.add(rootIdOfDrive);
  return ok.has(parents[0]);
}

// ---- [앱 폴더 한곳에 모으기] 대상 표 --------------------------------------------------------------------------------
// 모두 '서버(앱)가 만든 폴더'. kind = 표식 값(새로 붙이는 것은 APP_FOLDER_MARK). names = 표식이 없는 옛 폴더를 찾을 이름(없으면 표식만).
export const GATHER_KINDS = Object.freeze([
  // _shared/drive-upload.ts 바구니 원본 폴더(저장한 id basket_folder_id, 첫 찾기만 이름)
  Object.freeze({ kind: 'basket', label: '바구니', mark: { key: APP_FOLDER_MARK, value: 'basket' }, names: knownFolderNames('basket') }),
  // record-backup '내 기록 백업' 맨 위(표식 kptu_backup=root)
  Object.freeze({ kind: 'record_backup', label: '기록 백업', mark: { key: 'kptu_backup', value: 'root' }, names: Object.freeze([]) }),
  // _shared/hwp-edit.ts 한글 덮어쓰기 전 사본(옛 폴더는 이름, 이제 표식 kptu_app_folder=edit_backup)
  Object.freeze({ kind: 'edit_backup', label: '편집 백업', mark: { key: APP_FOLDER_MARK, value: 'edit_backup' }, names: knownFolderNames('edit_backup') }),
  // drive-summary 읽기용 사본(표식 kptu_summary=folder + kptu_workspace=kptu-work)
  Object.freeze({ kind: 'copy', label: '읽기용 사본', mark: { key: 'kptu_summary', value: 'folder' }, names: Object.freeze([]) }),
]);

// 앱이 옮기지 않는 것(보고·안내용). 앱 코드 밖이 쓰거나 앱이 만들지 않은 것.
export const NOT_GATHERED = Object.freeze([
  Object.freeze({ name: 'Telegram업무자료', why: 'PC 텔레그램 수집기가 씀(저장소 밖 코드라 이름·위치로 찾는지 확인 불가) — 옮기면 수집이 깨질 수 있음' }),
  Object.freeze({ name: 'AI 업무수집', why: '사용자 Apps Script(통화 전사·수집 점검)가 씀 — 저장소의 수집 코드는 폴더 주소(id)로 찾지만 실제 붙인 스크립트는 확인 불가' }),
  Object.freeze({ name: '음성 녹음 백업', why: '휴대폰 녹음 백업 앱·Apps Script가 씀(저장소 밖)' }),
  Object.freeze({ name: '요청함 문서·Apps Script 파일·web2-phone-key-백업', why: '앱이 만들지 않음. id로 쓰이니 사용자가 손으로 옮겨도 됨' }),
]);

const quoted = name => String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const markClause = m => `appProperties has { key='${m.key}' and value='${m.value}' }`;

/** 모으기 후보 찾기 쿼리: 내 드라이브 맨 위('root' in parents)에 있는 내 폴더 중 표식 또는 옛 이름이 맞는 것. */
export function gatherQuery() {
  const any = GATHER_KINDS.flatMap(k => [markClause(k.mark), ...k.names.map(n => `name = '${quoted(n)}'`)]);
  return `'root' in parents and 'me' in owners and trashed = false and mimeType = 'application/vnd.google-apps.folder' and (${any.join(' or ')})`;
}

/** 찾은 폴더 하나의 종류(표식 먼저, 없으면 이름). 읽기용 사본은 작업공간 표식까지 맞아야 한다. 모르면 null. */
export function gatherKindOf(file) {
  const props = file && typeof file.appProperties === 'object' && file.appProperties ? file.appProperties : {};
  for (const k of GATHER_KINDS) {
    if (props[k.mark.key] !== k.mark.value) continue;
    if (k.kind === 'copy' && props.kptu_workspace !== 'kptu-work') continue;
    return { kind: k.kind, marked: true };
  }
  for (const k of GATHER_KINDS) if (k.names.includes(file?.name)) return { kind: k.kind, marked: false };
  return null;
}

/** 옮길 때 같이 붙일 표식(표식이 없던 옛 폴더만). */
export function markFor(kind) {
  const k = GATHER_KINDS.find(x => x.kind === kind);
  return k && k.mark.key === APP_FOLDER_MARK ? { [k.mark.key]: k.mark.value } : null;
}

/** 맨 위 앱 폴더가 '나만 보는 폴더'인지(공유된 폴더 아래로 옮기면 안의 자료가 함께 공유되므로 옮기지 않는다). */
export function privateOwnedFolder(f) {
  return !!f && isDriveId(f.id) && f.mimeType === 'application/vnd.google-apps.folder' && f.ownedByMe === true && f.trashed === false &&
    Array.isArray(f.permissions) && f.permissions.length === 1 && f.permissions[0]?.type === 'user' && f.permissions[0]?.role === 'owner';
}

// ---- 바구니 폴더 알아보기(_shared/drive-upload.ts·basket-file-origin.ts가 함께 쓴다) -------------------------------------
// S69-41: 예전에는 이름('Web2 바구니')으로만 찾고 확인했다. 이제 표식(kptu_app_folder=basket) 또는 알려진 이름(옛·새)으로 찾고 확인한다.
// 그래서 [한곳으로 모으기]가 이름을 'WORK ON+ 바구니'로 바꾼 뒤에도 같은 폴더를 찾는다(저장한 id basket_folder_id가 먼저).
export const BASKET_MARK = Object.freeze({ key: APP_FOLDER_MARK, value: 'basket' });
export const BASKET_NAMES = knownFolderNames('basket');
/** Drive 검색(q)의 바구니 조건: (표식 또는 알려진 이름). */
export const basketFolderClause = () => '(' + [markClause(BASKET_MARK), ...BASKET_NAMES.map(n => `name = '${quoted(n)}'`)].join(' or ') + ')';
/** 폴더 하나가 바구니 폴더로 보이나(표식 또는 알려진 이름). 공유·자리 확인은 부르는 쪽이 따로 한다. */
export function isBasketFolder(f) {
  const props = f && typeof f.appProperties === 'object' && f.appProperties ? f.appProperties : {};
  return props[BASKET_MARK.key] === BASKET_MARK.value || BASKET_NAMES.includes(f?.name);
}

// ---- [한곳으로 모으기]의 이름 맞추기(S69-41) ----------------------------------------------------------------------------
/** 이름 맞추기 후보 찾기 쿼리: 맨 위 또는 맨 위 앱 폴더 바로 아래의 내 폴더 중 표식 또는 옛 이름이 맞는 것. */
export function renameQuery(rootId) {
  const any = GATHER_KINDS.flatMap(k => [markClause(k.mark), ...k.names.map(n => `name = '${quoted(n)}'`)]);
  return `${topParentsClause(rootId)} and 'me' in owners and trashed = false and mimeType = 'application/vnd.google-apps.folder' and (${any.join(' or ')})`;
}

/** 찾은 폴더 하나 → {kind, name: 새 이름, mark: 같이 붙일 표식|null} 또는 null(앱 폴더가 아니거나 이미 새 이름·사람이 바꾼 이름).
 * @param {any} file
 * @param {boolean | null} [full] */
export function renameTarget(file, full = true) {
  const k = gatherKindOf(file);
  if (!k || !FOLDER_NAMES[k.kind]) return null;
  const name = renameTo(k.kind, file?.name, full);
  return name ? { kind: k.kind, name, mark: k.marked ? null : markFor(k.kind) } : null;
}

// ---- 쓸 때 이름 맞추기(S69-42) ------------------------------------------------------------------------------------------
// 사용자 11/24 15:49 "중단없이 꾸준히 … 폴더명을 바꿔서 기능이 고장나면 안되고": 기능(바구니·백업·편집 백업·읽기용 사본)이 앱 폴더를
// 저장한 id·표식으로 찾은 뒤, 그 폴더 이름이 옛 이름이면 새 이름으로 바꾼다. 이름(name)과 표식만 바꾸고 id·자리·안 파일은 그대로.
// 같은 자리(부모)에 새 이름 폴더가 이미 있으면 합치지 않고 그대로 둔다('dup'). 이름 바꾸기는 덤이다: 실패해도 부르는 기능은 그대로 간다.
const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
// 드라이브가 준 id(쿼리·주소에 넣어도 되는 글자만). 'root' 별칭도 부모로는 받는다.
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;

/** 이 폴더(이름)의 새 이름. kind 'root'는 맨 위 앱 폴더(옛 기본 이름일 때만). 옛 이름이 아니면 null.
 * @param {string} kind
 * @param {any} name
 * @param {boolean | null} [full] */
export const renameNameFor = (kind, name, full = true) => kind === 'root' ? rootRenameTo(name, full) : renameTo(kind, name, full);

/** 같은 자리에 같은 이름 폴더가 있는지 묻는 Drive 검색(q). */
export const sameNameQuery = (name, parentId) =>
  `name = '${quoted(name)}' and '${quoted(parentId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`;

/**
 * drive(url, init) → Response(인증 머리말은 부르는 쪽이 붙인다). file: {id, name, parents?}. mark: 같이 붙일 표식(appProperties)|null.
 * 인증: drive가 init.headers에 Authorization을 더해 보낸다. dryRun: 바꾸지 않고 바꿀 수 있는지만('renamed'는 '바꿀 수 있음').
 * 답: 'renamed' | 'dup'(같은 자리에 새 이름이 이미 있음) | 'skip'(옛 이름 아님·id 모양 틀림) | 'failed'(드라이브 실패 — 다음에 쓸 때 다시).
 * full: 이 작업공간이 전체 기능인가(brand-folders.mjs, 안 넘기면 운영자 길). false면 'WORK ON+ …'로, null(확인 못 함)이면 바꾸지 않는다('skip').
 * @param {{ drive: any, kind: string, file: any, mark?: Record<string, string> | null, dryRun?: boolean, full?: boolean | null }} args
 * @returns {Promise<'renamed' | 'dup' | 'skip' | 'failed'>}
 */
export async function renameIfOld({ drive, kind, file, mark = null, dryRun = false, full = true }) {
  const to = renameNameFor(kind, file?.name, full);
  if (!to || typeof file?.id !== 'string' || !SAFE_ID.test(file.id)) return 'skip';
  try {
    let parents = Array.isArray(file.parents) ? file.parents : null;
    if (!parents) {
      const r = await drive(`${DRIVE_FILES}/${encodeURIComponent(file.id)}?fields=id,parents`, {});
      const d = r?.ok ? await r.json().catch(() => null) : null;
      parents = d?.id === file.id && Array.isArray(d.parents) ? d.parents : null;
    }
    if (!parents || parents.length !== 1 || typeof parents[0] !== 'string' || !SAFE_ID.test(parents[0])) return 'failed';
    const p = new URLSearchParams({ q: sameNameQuery(to, parents[0]), spaces: 'drive', pageSize: '10', fields: 'incompleteSearch,files(id)' });
    const listed = await drive(`${DRIVE_FILES}?${p}`, {});
    const found = listed?.ok ? await listed.json().catch(() => null) : null;
    if (!found || !Array.isArray(found.files) || found.incompleteSearch === true) return 'failed';
    if (found.files.some(f => f?.id !== file.id)) return 'dup';
    if (dryRun) return 'renamed';
    const r = await drive(`${DRIVE_FILES}/${encodeURIComponent(file.id)}?fields=id,name`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mark ? { name: to, appProperties: mark } : { name: to }),
    });
    const d = r?.ok ? await r.json().catch(() => null) : null;
    return d?.id === file.id && d?.name === to ? 'renamed' : 'failed';
  } catch {
    return 'failed';
  }
}

// ---- DRVFIX: 앱 폴더는 저장한 id로 찾는다(사용자 12/15 요청) ------------------------------------------------------------
// 왜: 구글 드라이브 appProperties는 그것을 붙인 OAuth 클라이언트(구글 클라우드 프로젝트)에서만 보인다. 구글 창구가 둘('review'·'full',
// google-oauth-clients.mjs)이 된 뒤 새 창구 토큰이 옛 창구가 붙인 표식을 못 봐서 '표식 0건 → 새로 만듦'으로 같은 폴더가 둘 생겼다(12/11).
// 규칙(이 함수 하나가 기준 — 백업·읽기용 사본·원장 백업·편집 백업이 함께 쓴다):
//  1) 저장한 id(app_drive_settings의 FOLDER_ID_COLUMN 칸)가 있으면 그 폴더만 쓴다(내 소유·폴더·휴지통 아님 확인). 없어졌거나 휴지통이면
//     새로 만들지 않고 APP_FOLDER_GONE(부르는 쪽이 실패 + 사용자 알림).
//  2) 저장한 id가 없으면(이 기능이 아직 id를 저장한 적 없음) 잠금 아래에서 찾는다: 표식(appProperties 또는 properties — 어느 창구가
//     붙였든 보이는 쪽)이 맞는 폴더가 정확히 하나면 그것, 없으면 정해진 자리의 같은 이름 폴더가 정확히 하나면 그것을 채택하고 id를 저장한다.
//     둘 이상이면 고르지 않고 APP_FOLDER_AMBIGUOUS(만들지 않음).
//  3) 하나도 없을 때만(그리고 부르는 쪽이 만들기를 허락할 때만) 새로 만들고 id를 저장한다. 처음 쓰는 사람만 여기에 온다
//     (한 번 저장한 뒤에는 1)에서 끝남 — 표식 검색 0건으로 다시 만드는 일이 없다).
//  4) 찾기·채택·만들기는 작업공간·종류마다 DB 잠금 하나 아래에서만(동시에 두 번 불러도 폴더 하나). 잠금을 못 잡으면 APP_FOLDER_BUSY.
// 앞으로 붙이는 표식은 appProperties와 같은 값을 properties(창구와 상관없이 보이는 공개 속성)에도 적는다. 표식 값은 앱 이름표뿐(내용 없음).
export const FOLDER_ID_COLUMN = Object.freeze({
  record_backup: 'backup_folder_id',
  copy: 'read_copy_folder_id',
  ledger_backup: 'ledger_backup_folder_id',
  edit_backup: 'edit_backup_folder_id',
});
export const APP_FOLDER_ERRORS = Object.freeze(['APP_FOLDER_GONE', 'APP_FOLDER_AMBIGUOUS', 'APP_FOLDER_BUSY', 'APP_FOLDER_LOOKUP_FAILED', 'APP_FOLDER_SAVE_FAILED', 'APP_FOLDER_CREATE_FAILED']);
export class AppFolderError extends Error {
  constructor(code) { super(code); this.code = code; this.name = 'AppFolderError'; }
}
const FOLDER_FIELDS = 'id,name,mimeType,trashed,ownedByMe,parents,appProperties,properties';
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** 표식 조건 하나: 어느 창구가 붙였든(appProperties) 또는 공개 속성(properties)이든. */
export const anyMarkClause = m => `(appProperties has { key='${quoted(m.key)}' and value='${quoted(m.value)}' } or properties has { key='${quoted(m.key)}' and value='${quoted(m.value)}' })`;
/** 파일의 두 속성을 하나로(이 창구 속성 위에 공개 속성 — 앞으로는 둘에 같은 값을 쓰므로, 어긋나면 어느 창구나 같이 보는 공개 속성이 최신). 읽기 전용 보기. */
export const mergedProps = f => ({ ...(isObj(f?.appProperties) ? f.appProperties : {}), ...(isObj(f?.properties) ? f.properties : {}) });
export const hasMarks = (f, marks) => { const p = mergedProps(f); return marks.every(m => p[m.key] === m.value); };
/** 새로 만들거나 고쳐 쓸 때 보낼 표식 몸통(두 속성 모두). */
export const markBody = props => ({ appProperties: { ...props }, properties: { ...props } });

/** 찾기 쿼리: 내 폴더 중 (표식 모두 또는 알려진 이름) + 자리(parents가 null이면 표식만 어디서든, 이름은 parents 안에서만). */
export function appFolderSearchQuery({ marks, names = [], parents = null, markAnywhere = false }) {
  const where = Array.isArray(parents) && parents.length ? '(' + parents.filter(id => id === 'root' || SAFE_ID.test(id)).map(id => `'${id}' in parents`).join(' or ') + ')' : null;
  const markPart = marks.map(anyMarkClause).join(' and ');
  const namePart = names.length ? '(' + names.map(n => `name = '${quoted(n)}'`).join(' or ') + ')' : null;
  const marked = markAnywhere || !where ? `(${markPart})` : `((${markPart}) and ${where})`;
  const named = namePart && where ? `(${namePart} and ${where})` : null;
  return `'me' in owners and trashed = false and mimeType = '${FOLDER_MIME}' and (${named ? `${marked} or ${named}` : marked})`;
}

/** 저장한 id 폴더가 쓸 수 있나(내 소유·폴더·휴지통 아님·id 같음). */
export const usableFolder = (f, id) => !!f && f.id === id && f.mimeType === FOLDER_MIME && f.trashed === false && f.ownedByMe === true;

/**
 * 앱 폴더 하나를 고른다(위 규칙). drive(url, init) → Response(인증 머리말은 부르는 쪽이 붙인다).
 * store: {get(ws, column) → id|null, save(ws, column, id), lock(ws, key, seconds) → 잠금표|null, unlock(ws, key, 잠금표)} — 서버 키(app-folder-store.mjs).
 * kind: FOLDER_ID_COLUMN 열쇠. marks: [{key, value}] 모두 맞아야 표식 폴더. names: 표식이 안 보일 때 채택할 이름(정해진 자리 안에서만).
 * parents: 찾을 자리(부모 id 목록, 'root' 가능). markAnywhere: 표식 폴더는 자리 상관없이(읽기용 사본처럼 옛 동작이 그랬던 것).
 * create: null(만들지 않음 → 없으면 null) 또는 async () => ({name, parent, props}).
 * readOnly: true면 잠금·저장·만들기 없이 찾기만(상태 보기용). 답: {folder, source: 'saved'|'adopted'|'created'} 또는 null.
 */
export async function resolveAppFolder({ drive, store, workspaceId, kind, marks, names = [], parents = null, markAnywhere = false, create = null, readOnly = false, lockSeconds = 120 }) {
  const column = FOLDER_ID_COLUMN[kind];
  if (!column || !Array.isArray(marks) || !marks.length) throw new AppFolderError('APP_FOLDER_LOOKUP_FAILED');
  const json = async (res, code) => {
    if (!res?.ok) throw new AppFolderError(code);
    try { return await res.json(); } catch { throw new AppFolderError(code); }
  };
  const call = async (url, init, code) => { try { return await drive(url, init); } catch { throw new AppFolderError(code); } };
  const readSaved = async () => { try { return await store.get(workspaceId, column); } catch { throw new AppFolderError('APP_FOLDER_LOOKUP_FAILED'); } };
  async function bySaved(id) {
    const res = await call(`${DRIVE_FILES}/${encodeURIComponent(id)}?fields=${FOLDER_FIELDS}`, {}, 'APP_FOLDER_LOOKUP_FAILED');
    if (res?.status === 404) throw new AppFolderError('APP_FOLDER_GONE');
    const f = await json(res, 'APP_FOLDER_LOOKUP_FAILED');
    if (!usableFolder(f, id)) throw new AppFolderError('APP_FOLDER_GONE');
    return f;
  }
  async function markIfMissing(f) {
    // 덤: 옛 창구가 붙인 표식만 있는 폴더에 공개 속성 표식을 더한다. 실패해도 그 폴더를 그대로 쓴다.
    if (readOnly || marks.every(m => isObj(f.properties) && f.properties[m.key] === m.value)) return;
    const props = Object.fromEntries(marks.map(m => [m.key, m.value]));
    try { await drive(`${DRIVE_FILES}/${encodeURIComponent(f.id)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ properties: props }) }); } catch { /* 다음에 다시 */ }
  }
  async function search() {
    const files = []; let pageToken = '';
    do {
      const p = new URLSearchParams({ q: appFolderSearchQuery({ marks, names, parents, markAnywhere }), spaces: 'drive', pageSize: '50', fields: `incompleteSearch,nextPageToken,files(${FOLDER_FIELDS})` });
      if (pageToken) p.set('pageToken', pageToken);
      const data = await json(await call(`${DRIVE_FILES}?${p}`, {}, 'APP_FOLDER_LOOKUP_FAILED'), 'APP_FOLDER_LOOKUP_FAILED');
      if (!Array.isArray(data?.files) || data.incompleteSearch === true) throw new AppFolderError('APP_FOLDER_LOOKUP_FAILED');
      files.push(...data.files); pageToken = data.nextPageToken || '';
    } while (pageToken && files.length < 200);
    // 쿼리가 이미 '내 폴더·휴지통 아님'으로 좁힌다. 답에 그 칸이 있으면 한 번 더 본다.
    const mine = files.filter(f => typeof f?.id === 'string' && SAFE_ID.test(f.id) && (f.mimeType ?? FOLDER_MIME) === FOLDER_MIME && f.trashed !== true && f.ownedByMe !== false);
    const marked = mine.filter(f => hasMarks(f, marks));
    const pool = marked.length ? marked : mine.filter(f => names.includes(f.name));
    if (pool.length > 1) throw new AppFolderError('APP_FOLDER_AMBIGUOUS');
    return pool[0] || null;
  }
  const save = async id => { try { await store.save(workspaceId, column, id); } catch { throw new AppFolderError('APP_FOLDER_SAVE_FAILED'); } };

  const saved = await readSaved();
  if (saved) {
    if (!SAFE_ID.test(saved)) throw new AppFolderError('APP_FOLDER_GONE');
    const f = await bySaved(saved);
    await markIfMissing(f);
    return { folder: f, source: 'saved' };
  }
  if (readOnly) { const f = await search(); return f ? { folder: f, source: 'found' } : null; }
  const key = `folder:${kind}`;
  let ticket;
  try { ticket = await store.lock(workspaceId, key, lockSeconds); } catch { throw new AppFolderError('APP_FOLDER_LOOKUP_FAILED'); }
  if (!ticket) throw new AppFolderError('APP_FOLDER_BUSY');
  try {
    // 잠금을 기다리는 사이 다른 실행이 저장했으면 그것.
    const again = await readSaved();
    if (again) {
      if (!SAFE_ID.test(again)) throw new AppFolderError('APP_FOLDER_GONE');
      return { folder: await bySaved(again), source: 'saved' };
    }
    const found = await search();
    if (found) {
      await save(found.id);
      await markIfMissing(found);
      return { folder: found, source: 'adopted' };
    }
    if (typeof create !== 'function') return null;
    const plan = await create();
    if (!plan || typeof plan.name !== 'string' || !plan.name || !(plan.parent === 'root' || SAFE_ID.test(plan.parent))) throw new AppFolderError('APP_FOLDER_CREATE_FAILED');
    const body = JSON.stringify({ name: plan.name, mimeType: FOLDER_MIME, parents: [plan.parent], ...markBody(plan.props || Object.fromEntries(marks.map(m => [m.key, m.value]))) });
    const made = await json(await call(`${DRIVE_FILES}?fields=${FOLDER_FIELDS}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, 'APP_FOLDER_CREATE_FAILED'), 'APP_FOLDER_CREATE_FAILED');
    if (typeof made?.id !== 'string' || !SAFE_ID.test(made.id)) throw new AppFolderError('APP_FOLDER_CREATE_FAILED');
    await save(made.id);
    return { folder: made, source: 'created' };
  } finally {
    try { await store.unlock(workspaceId, key, ticket); } catch { /* 잠금은 시간이 지나면 풀린다 */ }
  }
}
