// FILES-통합 3단계(S49-51, 설계 docs/design/files-unified-plan.md J절 H-1·H-7): [파일] '이 폰' 줄 모양 계산. DOM·네트워크 없음.
// - 폰 앱 다리(android-app PhoneFilesRules.kt)가 돌려준 줄 {p(뿌리 기준 상대 경로), n(이름), d(폴더), s(크기), m(바뀐 시각 ms), t(종류)}을
//   [파일] 화면이 클라우드 색인 줄과 같은 모양으로 그리게 바꾼다: {source:'ph', item_id: 경로, parent_id: 부모 경로, name, is_folder, size_bytes, modified_at, mime, folder_path}.
// - 폰 파일 목록은 화면 메모리에만 있고 서버로 보내지 않는다(이 파일은 계산만).
import {word, APP_NAME} from './brand/brand.mjs';
export const PHONE_SOURCE = 'ph';
export const PHONE_NAME = '이 폰';
const PATH_MAX = 1024, SEG_MAX = 255, DEPTH_MAX = 40;

// 앱 규칙과 같은 경로 검사(앱이 다시 본다). 빈 칸·'.'·'..'·점으로 시작·역슬래시·제어 글자·Android/data·Android/obb는 거절.
export function phonePathOk(path) {
  const p = String(path ?? '');
  if (!p || p.length > PATH_MAX || p.startsWith('/') || p.endsWith('/')) return false;
  const segs = p.split('/');
  if (segs.length > DEPTH_MAX) return false;
  // eslint-disable-next-line no-control-regex
  if (segs.some(s => !s || s.length > SEG_MAX || s.startsWith('.') || /[\\\u0000-\u001f\u007f]/.test(s))) return false;
  return !(segs.length >= 2 && /^android$/i.test(segs[0]) && /^(data|obb)$/i.test(segs[1]));
}
export const phoneParent = path => { const p = String(path || ''); const i = p.lastIndexOf('/'); return i > 0 ? p.slice(0, i) : null; };
export const phoneBase = path => { const p = String(path || ''); return p.slice(p.lastIndexOf('/') + 1); };

// 다리 줄 하나 → 화면 줄. 모양이 틀리면 null.
export function phoneRow(e) {
  if (!e || typeof e !== 'object') return null;
  const path = typeof e.p === 'string' ? e.p : '';
  if (!phonePathOk(path)) return null;
  const name = typeof e.n === 'string' && e.n ? e.n : phoneBase(path);
  if (name !== phoneBase(path)) return null;
  const folder = e.d === true, m = Number(e.m), s = Number(e.s);
  const parent = phoneParent(path);
  return {
    source: PHONE_SOURCE, item_id: path, parent_id: parent, name, is_folder: folder,
    size_bytes: folder || !Number.isFinite(s) || s < 0 ? null : s,
    modified_at: Number.isFinite(m) && m > 0 ? new Date(m).toISOString() : null,
    mime: folder ? null : (typeof e.t === 'string' && e.t.length <= 120 ? e.t : null),
    folder_path: parent ? parent.split('/').join(' › ') : '',
    starred: false, library_doc_id: null, hash: null,
  };
}
export const phoneRows = list => (Array.isArray(list) ? list : []).map(phoneRow).filter(Boolean);

// FILES-폰목록전부: 폴더 목록은 쪽으로 받는다(0.5.34+ 앱 page). 첫 쪽 PHONE_PAGE줄(빨리 한 번에 그림), 굴려 이어 받는 쪽과 전체 읽기(옮기기·삭제·이름 겹침·정렬)는
// 앱 한도 PHONE_LIST_MAX줄씩(다시 그리는 횟수를 줄인다).
export const PHONE_PAGE = 1000;
export const PHONE_LIST_MAX = 3000;
const count = v => (Number.isInteger(v) && v >= 0 ? v : null);
// 다리 답 한 쪽 → {rows, next, counts, more}. counts = 그 폴더 전체 개수 {folders, files, images}(받은 줄 수가 아님), 옛 앱(전체 개수 없음)은 null.
// next = 다음 쪽 offset(끝이면 null). more = 뒤가 더 있다(옛 앱은 앞 3000줄만 주고 more만 붙인다 — 이어 받을 길이 없다).
export function phoneListPage(body) {
  const rows = phoneRows(body?.items);
  const folders = count(body?.folders), files = count(body?.files), images = count(body?.images);
  const counts = folders !== null && files !== null && images !== null ? {folders, files, images} : null;
  const next = counts && count(body?.next) !== null && body.next > 0 ? body.next : null;
  return {rows, next, counts, more: next !== null || body?.more === true};
}
// 머리 숫자(사진 n·폴더 n · 파일 m): 전체 개수가 있으면 그 값, 옛 앱이 앞 줄만 줬으면 받은 수 + '+'(끝이 아님), 아니면 받은 수.
// 앱은 폴더를 먼저 주므로 옛 앱이라도 폴더 수는 받은 수 그대로(파일·사진만 '+').
export function phoneCountOf(meta, shown, what) {
  if (meta?.counts) return meta.counts[what];
  return meta?.more && what !== 'folders' ? `${shown}+` : shown;
}
export const PHONE_OLD_LIST_TEXT = '앱을 새로 받으면 모두 보여요';
// 이어 받을 줄 수(전체 − 받은 줄). 모르면 0.
export const phoneRest = (meta, got) => (meta?.counts && meta.next !== null ? Math.max(0, meta.counts.folders + meta.counts.files - got) : 0);

// 위치 줄(app_cloud_trail과 같은 모양): 지금 폴더가 depth 0, 위로 갈수록 depth가 크다.
export function phoneTrail(path) {
  if (!path || !phonePathOk(path)) return [];
  const segs = String(path).split('/');
  return segs.map((name, i) => ({item_id: segs.slice(0, i + 1).join('/'), name, depth: segs.length - 1 - i}));
}


// 다리 상태 글 'pfiles:state:{…}' → {known, can, all, key}. 열쇠는 켜져 있을 때만 받는다.
export function phoneState(text) {
  if (typeof text !== 'string' || !text.startsWith('pfiles:state:')) return null;
  let v = null;
  try { v = JSON.parse(text.slice('pfiles:state:'.length)); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const all = v.all === true && /^[A-Za-z0-9_-]{22,64}$/.test(v.key || '');
  // write = 앱이 받기·새 폴더·이름·휴지통을 안다(앱 3-③ 판부터).
  // del(S53-7, 폰 앱 0.5.4+) = 휴지통이 문서·PDF까지 되고 못 한 이유를 알려 준다.
  // mv·rmdir(FILES-옮기기한도없앰, 폰 앱 0.5.33+) = 폰 안 옮기기가 이름 바꾸기 한 번(폴더째, 개수 한도 없음) · 빈 폴더 지우기(빈 것만).
  // page(FILES-폰목록전부, 폰 앱 0.5.34+) = 폴더 목록을 쪽(offset·limit)으로 주고 전체 개수(total·folders·files·images)를 붙인다.
  // apptrash(PHONE-폴더휴지통, 폰 앱 0.5.35+) = 폴더 [삭제]가 폴더째 앱 휴지통(복구·영구 삭제·30일 뒤 비움, 목록 pfiles:trash).
  // filetrash(PF2, 폰 앱 0.5.50+) = 파일 휴지통: 사진·동영상·음악은 폰 휴지통, 나머지(문서·한글·폰 색인에 없는 파일)는 앱 휴지통(답에 ids).
  return {known: true, can: v.can === true, all, key: all ? v.key : '', write: v.write === true, del: v.del === true, mv: v.mv === true, rmdir: v.rmdir === true, page: v.page === true,
    apptrash: v.apptrash === true, filetrash: v.filetrash === true};
}

// 실패 글(앱 다리 {error}) → 화면 한 줄.
export function phoneErrorText(code) {
  switch (code) {
    case 'permission': return '폰 저장 공간 허락이 꺼져 있어요(설정 › 모든 파일 접근)';
    case 'key': return '앱을 다시 켜서 폰 연결이 바뀌었어요. 다시 눌러 주세요';
    case 'blocked': return '이 폴더는 열 수 없어요';
    case 'not_found': return '폰에서 그 파일을 찾지 못했어요';
    case 'unreached': return '폰 앱 다리에 닿지 못했어요';
    case 'timeout': return '폰 앱이 답하지 않아요';
    default: return '폰 파일을 읽지 못했어요';
  }
}
// 다리 답(pfiles:done·pfiles:save) 모양 맞추기. 글자는 정해 둔 짧은 말만.
const code = v => (typeof v === 'string' && /^[a-z_]{1,20}$/.test(v) ? v : '');
export function phoneDone(text) {
  if (typeof text !== 'string' || !text.startsWith('pfiles:done:')) return null;
  let v = null; try { v = JSON.parse(text.slice('pfiles:done:'.length)); } catch { return null; }
  return {ok: v?.ok === true, op: code(v?.op), path: typeof v?.path === 'string' && phonePathOk(v.path) ? v.path : '', count: Number.isInteger(v?.count) ? v.count : 0, error: code(v?.error),
    ids: Array.isArray(v?.ids) ? v.ids.filter(phoneTrashIdOk) : []};
}
// ---------- PHONE-폴더휴지통(사용자 결정 2026-11-30, 폰 앱 0.5.35+): 이 폰 폴더 [삭제] = 폴더째 앱 휴지통 ----------
// 앱 휴지통 칸 id(앱 PhoneAppTrash: 지운 시각 ms 13자리 + '-' + 16진 8자리). 화면은 경로가 아니라 id만 앱에 보낸다(영구 삭제는 휴지통 칸만).
export const phoneTrashIdOk = v => typeof v === 'string' && /^[0-9]{13}-[0-9a-f]{8}$/.test(v);
export const PHONE_TRASH_DAYS = 30;
// 다리 답 'pfiles:trash:{days, items:[{id, n, from, c, at, left}]}' → {days, items:[{id, name, from, count, at, left}]}. 모양이 틀린 줄은 뺀다.
export function phoneTrashList(text) {
  if (typeof text !== 'string' || !text.startsWith('pfiles:trash:')) return null;
  let v = null; try { v = JSON.parse(text.slice('pfiles:trash:'.length)); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const items = (Array.isArray(v.items) ? v.items : []).map(x => {
    if (!x || !phoneTrashIdOk(x.id) || typeof x.n !== 'string' || !x.n || x.n.length > 255 || x.n.includes('/')) return null;
    const from = typeof x.from === 'string' && (x.from === '' || phonePathOk(x.from)) ? x.from : '';
    const int = (n, d) => (Number.isInteger(n) && n >= 0 ? n : d);
    return {id: x.id, name: x.n, from, count: int(x.c, 0), at: int(x.at, 0), left: Math.min(PHONE_TRASH_DAYS, int(x.left, 0))};
  }).filter(Boolean);
  return {days: Number.isInteger(v.days) && v.days > 0 ? v.days : PHONE_TRASH_DAYS, items};
}
// 원래 자리 글: 맨 위면 '맨 위', 아니면 'Download › 모음'.
export const phoneTrashFrom = from => (from ? String(from).split('/').join(' › ') : '맨 위');
// 휴지통 줄 둘째 줄(흐림): '원래 자리 · n개 · n일 남음'. 오늘 비울 것은 '오늘 비움'.
export const phoneTrashSub = it => `${phoneTrashFrom(it?.from)} · ${Number(it?.count) || 0}개 · ${it?.left > 0 ? `${it.left}일 남음` : '오늘 비움'}`;
export const PHONE_TRASH_EMPTY_LATER = '30일 뒤 비움';
export const PHONE_TRASH_NOTE = "[파일] › 이 폰 › 휴지통에서 30일 안에 원래 자리로 복구할 수 있어요";
// PF2(폰 앱 0.5.50+, filetrash): 파일이 가는 곳. 사진·동영상·음악 = 폰 휴지통(확인 창), 나머지 = 앱 휴지통(이 폰 › 휴지통). 둘 다 30일.
export const PHONE_FILE_TRASH_NOTE = '사진·동영상·음악은 폰 휴지통, 나머지 파일은 [파일] › 이 폰 › 휴지통으로 가요 · 30일 안에 되돌릴 수 있어요';
// 폴더 [삭제] 묻는 글(폴더째 앱 휴지통). files = 함께 고른 파일 수(파일은 그대로 안드로이드 휴지통).
export function phoneAppTrashAsk({folders = [], files = 0, filetrash = false} = {}) {
  const f = (folders || []).filter(Boolean), n = Number(files) || 0;
  const what = f.length === 1 ? `'${f[0]}' 폴더` : `폴더 ${f.length}개`;
  const text = n ? `${what}와 파일 ${n}개를 삭제할까요?` : `${what}를 삭제할까요?`;
  const note = `폴더는 폴더째 휴지통으로 가요 · ${PHONE_TRASH_NOTE}`
    + (n ? (filetrash ? ' · 파일 중 사진·동영상·음악은 폰 휴지통으로 가요' : ' · 파일은 폰 휴지통(갤러리·내 파일 앱의 휴지통)으로 가요') : '');
  return {text, note};
}
// 폴더 [삭제] 끝 알림: "'이름' 폴더를 휴지통으로 · 30일 뒤 비움" (여럿이면 '폴더 n개를'). failed = 못 옮긴 폴더 수.
export function phoneAppTrashDoneText({names = [], failed = 0} = {}) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return '';
  const what = list.length === 1 ? `'${list[0]}' 폴더를` : `폴더 ${list.length}개를`;
  return `${what} 휴지통으로 · ${PHONE_TRASH_EMPTY_LATER}` + (failed ? ` · ${failed}개 못 함` : '');
}
export function phoneSaved(text) {
  if (typeof text !== 'string' || !text.startsWith('pfiles:save:')) return null;
  let v = null; try { v = JSON.parse(text.slice('pfiles:save:'.length)); } catch { return null; }
  return {ok: v?.ok === true, step: code(v?.step), got: Number.isFinite(v?.got) ? v.got : 0, path: typeof v?.path === 'string' && phonePathOk(v.path) ? v.path : '', error: code(v?.error)};
}
export const PHONE_SAVE_MAX = 1024 * 1024 * 1024;
// 폰 쓰기 실패 글. del = 폰 앱이 0.5.4+(휴지통이 문서까지 되는 판). 옛 판에서 막연히 '못했어요'만 보이지 않게 할 일을 붙인다(S53-7).
export const PHONE_TRASH_OLD_TEXT = word`폰에서 삭제하지 못했어요. ${APP_NAME} 앱을 새 판으로 올리면 삭제할 수 있어요(앱 위쪽 새 버전 줄)`;
export function phoneWriteText(code, {del = true} = {}) {
  switch (code) {
    case 'exists': return '같은 이름이 이미 있어요';
    case 'space': return '폰 저장 공간이 모자라요';
    case 'refused': return '안드로이드 확인 창에서 그만둬서 삭제하지 않았어요';
    // missing·direct는 0.5.49 이하 앱만 준다(휴지통을 폰 색인 줄로만 넣던 판 — 색인에 없는 파일은 다시 해도 같다). 0.5.50+는 앱 휴지통으로 보낸다(PF2).
    case 'missing': return word`폰 미디어 목록에 없는 파일이라 휴지통으로 보내지 못했어요. ${APP_NAME} 앱을 새 판으로 올리면 보낼 수 있어요`;
    case 'direct': return "문서·PDF 일부를 폰 휴지통에 넣지 못했어요. 폰 '내 파일' 앱에서 삭제해 주세요";
    case 'unsupported': return '이 폰에서는 휴지통으로 보낼 수 없어요';
    case 'into_self': return '폴더를 자기 안으로는 옮길 수 없어요';
    case 'not_dir': return '폴더만 폴더째 휴지통으로 보낼 수 있어요';
    case 'keep': return '폰 기본 폴더(DCIM·Download 등)는 삭제하지 않아요';
    case 'not_empty': return PHONE_FOLDER_KEPT_TEXT;
    case 'trashed': return PHONE_FOLDER_TRASHED_TEXT;
    case 'permission': return phoneErrorText('permission');
    case 'blocked': return phoneErrorText('blocked');
    case 'not_found': return phoneErrorText('not_found');
    case 'timeout': return '폰 앱이 답하지 않아요. 다시 해 주세요';
    default: return del ? '폰에 쓰지 못했어요. 다시 해 보고, 또 안 되면 폰 앱을 껐다 켜 주세요' : PHONE_TRASH_OLD_TEXT;
  }
}
// S53-10 FILES-이폰지우기 덧붙임: 이 폰 폴더 ⋯ [휴지통] = 안 파일(하위 폴더 포함)을 모두 안드로이드 휴지통으로.
// 안드로이드는 폴더째 휴지통이 없고 영구 삭제는 쓰지 않으므로(H-3) 폴더는 빈 채로 남는다. 폰 앱은 한 번에 50개까지 받는다(PhoneFilesRules.TRASH_MAX).
export const PHONE_TRASH_BATCH = 50;
// 옛 앱(폴더째 앱 휴지통 apptrash·빈 폴더 지우기 rmdir 없음)에서만 쓰는 글. 0.5.35+ 앱은 폴더째 앱 휴지통(PHONE-폴더휴지통). 0.5.33+ 앱은 휴지통 뒤 비게 된 폴더를 지운다(FILES-옮기기한도없앰, 사용자 결정 "삭제가 내 의도").
export const PHONE_FOLDER_LEFT_NOTE = '폴더는 빈 채로 남아요(안드로이드에는 폴더째 휴지통이 없어요)';
export const PHONE_FOLDER_GONE = '폴더 삭제'; // ui-words-ok 다 지운 뒤 알림 글(메뉴 항목 아님)
export const PHONE_FOLDER_KEPT_TEXT = '폴더 안에 아직 파일이 있어 폴더는 남겨 뒀어요';
export const PHONE_FOLDER_TRASHED_TEXT = '폰 휴지통에 든 파일이 폴더 안에 30일 동안 남아 있어 폴더는 남겨 뒀어요(폰 휴지통을 비우면 삭제할 수 있어요)';
// 이 폰 폴더 [삭제] 끝 알림 한 줄: 'n개 휴지통으로 · 폴더 삭제'. trashed = 휴지통으로 간 파일 수, gone = 지운 폴더 수(고른 폴더 기준).
export function phoneFolderDoneText({trashed = 0, failed = 0, gone = 0, folders = 0} = {}) {
  const parts = [];
  if (trashed || failed) parts.push(failed ? `${trashed}개 휴지통으로 · ${failed}개 못 함` : `${trashed}개 휴지통으로`);
  if (folders) parts.push(gone >= folders ? PHONE_FOLDER_GONE : gone ? `폴더 ${gone}개 삭제 · ${folders - gone}개 남음` : '폴더 남음');
  return parts.join(' · ');
}
// 묻는 글: 파일만 / 폴더 하나 / 섞임. files = 보낼 파일 수(폴더 안 포함), folders = 고른 폴더 이름들.
// rmdir = 앱이 빈 폴더를 지울 수 있음(0.5.33+): 폴더째 지운다고 묻고, 빈 폴더만 고른 경우도 묻는다.
// filetrash = 폰 앱 0.5.50+(PF2): 사진·동영상·음악 말고는 앱 휴지통으로 간다고 사실대로 적는다.
export function phoneTrashAsk({files = 0, folders = [], one = '', rmdir = false, filetrash = false} = {}) {
  const n = Number(files) || 0, f = (folders || []).filter(Boolean);
  if (rmdir && f.length) {
    const what = f.length === 1 ? `'${f[0]}' 폴더` : `폴더 ${f.length}개`;
    const text = n ? `${what}를 삭제할까요? 안 파일 ${n}개는 휴지통으로 가요` : `빈 ${what}를 삭제할까요?`;
    const note = (n ? '폰 휴지통(갤러리·내 파일 앱의 휴지통)에서 30일 안에 되돌릴 수 있어요 · 비게 된 폴더는 삭제해요' : '안에 파일이 없는 폴더만 삭제해요')
      + (n > PHONE_TRASH_BATCH ? ` · 사진·동영상은 폰이 ${PHONE_TRASH_BATCH}개마다 확인 창을 띄워요` : '');
    return {text, note};
  }
  const text = !f.length ? (n === 1 && one ? `'${one}'을(를) 휴지통으로 보낼까요?` : `${n}개를 휴지통으로 보낼까요?`)
    : f.length === 1 ? `'${f[0]}' 폴더 안 파일 ${n}개를 휴지통으로 보낼까요?` : `폴더 ${f.length}개를 포함해 파일 ${n}개를 휴지통으로 보낼까요?`;
  const note = (filetrash ? PHONE_FILE_TRASH_NOTE : '폰 휴지통(갤러리·내 파일 앱의 휴지통)에서 30일 안에 되돌릴 수 있어요')
    + (f.length ? ' · ' + PHONE_FOLDER_LEFT_NOTE : '') + (n > PHONE_TRASH_BATCH ? ` · 사진·동영상은 폰이 ${PHONE_TRASH_BATCH}개마다 확인 창을 띄워요` : '');
  return {text, note};
}
// '이 폰'에서 아직 안 되는 일. 옛 앱(쓰기 모름)은 보기·클라우드로 복사만.
export const PHONE_READONLY_TEXT = '폰 파일은 지금은 보기·받기만 돼요';
export const PHONE_OLD_APP_TEXT = word`폰에 쓰려면 ${APP_NAME} 앱을 새 판으로 올려 주세요`;
// FILES-저장소사이(S52-43 ②): 폰에 쓸 수 있는 앱(3-③)이면 폰 ↔ 클라우드 옮기기(복사 뒤 원본 휴지통)가 된다.
//   S53-8 FILES-폴더째PC폰: 폰 안끼리도(복사 뒤 원본 휴지통). 폰에 쓸 수 없을 때(옛 앱·권한 없음)만 이 한 줄.
export const PHONE_MOVE_TEXT = word`폰에서 옮기려면 ${APP_NAME} 앱 새 판과 폰 쓰기 허용이 필요해요`;
export const PHONE_ASK_TEXT = "설정에서 '모든 파일 접근 허용'을 켜고 돌아오세요";
export const PHONE_CANNOT_TEXT = '이 폰(안드로이드 10 이하)에서는 폰 저장 공간을 열 수 없어요';
