// PHOTO-출처 ①(요청함 10/30 17:30, 사용자 결정 "어 맞아"): 사진 메뉴의 출처(원드라이브·구글 드라이브·폰 사진) 규칙. 화면 없이 시험한다.
// - 출처 켜기/끄기는 서버 view_prefs.photo_sources({onedrive, gdrive, phone} 참·거짓, migration 20261030230000) 하나에 둔다(기기 저장 없음).
//   없으면 원드라이브·폰 사진 켜짐, 구글 드라이브 꺼짐(② 전에는 '준비 중'이라 켜지지 않는다).
// - 켜진 출처는 같은 정렬 기준으로 한 목록에 섞는다. 출처마다 따로 쪽을 받아 오므로 '모든 출처가 이미 보낸 것보다 앞인 것'만 보인다(safe 앞부분).
// - 같은 사진이 폰과 원드라이브에 다 있으면(파일 이름·크기·찍은 시각) 한 장만 보인다(원드라이브 것을 남김).
// S46-24 ④: 구글 드라이브(Edge gdrive-photos). 같은 사진 규칙은 원드라이브 > 구글 드라이브 > 폰 사진 순서로 남긴다.
// S62-11 MULTI-구글드라이브사진모두: 칩은 모두에게(운영자 기능 키 판정 없음). 각자 자기 Drive 연결로만 — 연결 전이면 '연결 전 · [연결]', drive.file만이면 '권한 없음 · [Drive 다시 연결]'.
import {sortCompare} from './photos-model.mjs';
import {parseFlags, toggleFlag} from './source-flags.mjs';

export const SOURCES = Object.freeze(['onedrive', 'gdrive', 'phone']);
export const SOURCE_DEFAULT = Object.freeze({onedrive:true, gdrive:false, phone:true});
export const SOURCE_TEXT = Object.freeze({onedrive:'원드라이브', gdrive:'구글 드라이브', phone:'폰 사진'});
// 구글 드라이브: S46-24 ①~③(DB·연결 권한·Edge gdrive-photos)이 들어와 켰다. S62-11부터 칩은 모두에게(연결 상태는 서버 status 답으로).
export const GDRIVE_READY = true;

// PHOTO-기기별출처(S49-5, 요청함 11/03 10:44): 출처 켜기·끄기를 폰 앱과 그 밖(PC·브라우저)이 따로 서버에 기억한다
// (view_prefs.photo_sources_phone / photo_sources_pc, migration 20261103190000). 옛 photo_sources 한 칸은 두 쪽 시작값으로 복사하지 않고 더는 읽지 않는다.
// 처음 기본값: PC = 원드라이브만, 폰 앱 = 폰 폴더만. 그 뒤는 각자 기억한다.
export const DEVICE_SOURCE_KEY = Object.freeze({phone:'photo_sources_phone', pc:'photo_sources_pc'});
export const DEVICE_SOURCE_DEFAULT = Object.freeze({
  phone:Object.freeze({onedrive:false, gdrive:false, phone:true}),
  pc:Object.freeze({onedrive:true, gdrive:false, phone:false}),
});
export const deviceSourcesKey = isPhoneApp => (isPhoneApp ? DEVICE_SOURCE_KEY.phone : DEVICE_SOURCE_KEY.pc);
export const deviceSourcesDefault = isPhoneApp => (isPhoneApp ? DEVICE_SOURCE_DEFAULT.phone : DEVICE_SOURCE_DEFAULT.pc);
// 서버 값 → {onedrive, gdrive, phone}. 모양이 틀린 칸은 기본값(defaults, 없으면 SOURCE_DEFAULT).
export function parseSources(value, defaults = SOURCE_DEFAULT) { return parseFlags(value, SOURCES, defaults); }
export const sourcesValue = state => Object.fromEntries(SOURCES.map(name => [name, parseSources(state)[name]]));
export function toggleSource(state, name) { return toggleFlag(state, SOURCES, SOURCE_DEFAULT, name); }
// 아이콘 줄: 폰 사진은 폰 앱에서만(PC·폰 브라우저는 없음), 구글 드라이브는 gdrive:true일 때(S62-11: 모두).
// gdriveProblem: 권한이 없거나(scope_missing) 연결이 풀렸으면(drive_auth_expired) '권한 없음', 아직 연결 전(drive_not_connected)이면 '연결 전'.
export function sourceButtons(state, {phone = false, gdrive = false, gdriveProblem = ''} = {}) {
  const s = parseSources(state);
  const out = [{name:'onedrive', on:s.onedrive, ready:true}];
  if (gdrive && GDRIVE_READY) out.push({name:'gdrive', on:s.gdrive, ready:!gdriveProblem, problem:gdriveProblem || ''});
  if (phone) out.push({name:'phone', on:s.phone, ready:true});
  return out.map(b => ({...b, label:`${b.name === 'phone' ? '폰 폴더' : SOURCE_TEXT[b.name]}${b.problem ? problemLabel(b.problem) : b.on ? ' 켜짐' : ' 꺼짐'}`}));
}
const problemLabel = p => (p === 'drive_not_connected' ? ' · 연결 전' : GDRIVE_RECONNECT.includes(p) ? ' · 권한 없음' : ' · 못 읽음');
// 이번 화면에서 실제로 읽을 출처. gdrive = 칩이 보이고 권한이 있음.
export function activeSources(state, {onedrive = false, phone = false, gdrive = false} = {}) {
  const s = parseSources(state);
  return {onedrive:s.onedrive && onedrive, phone:s.phone && phone, gdrive:s.gdrive && gdrive && GDRIVE_READY};
}
export const activeCount = u => ['onedrive', 'gdrive', 'phone'].filter(k => u?.[k]).length;

// ---- 구글 드라이브 사진 한 장(Edge gdrive-photos list 답) → 사진 메뉴 칸 ----
// {id, folder, name, video, size_bytes, taken_at, approx, day}. 칸 id는 'gd:'+Drive id(원드라이브 id·폰 'ph:'와 겹치지 않게).
const driveIdRe = /^[A-Za-z0-9_-]{1,200}$/;
export const gdriveKey = driveId => `gd:${driveId}`;
export const gdriveIdOf = id => (/^gd:([A-Za-z0-9_-]{1,200})$/.exec(String(id || '')) || [])[1] || null;
export function gdriveToItem(p) {
  if (!p || !driveIdRe.test(String(p.id ?? ''))) return null;
  const taken = isoOf(p.taken_at);
  if (!taken || !dayRe.test(p.day || '')) return null;
  return {kind:'gdrive', source:'gdrive', key:gdriveKey(p.id), id:gdriveKey(p.id), gdId:String(p.id), day:p.day, name:String(p.name || ''), taken_at:taken, approx:p.approx === true,
    video:p.video === true, duration_ms:null, width:null, height:null, size_bytes:Number.isFinite(p.size_bytes) && p.size_bytes >= 0 ? p.size_bytes : null,
    folder:typeof p.folder === 'string' && driveIdRe.test(p.folder) ? p.folder : null};
}
// 다음 쪽 기준(before): 앞 쪽 마지막 사진. 달·날로 건너뛰기(from)는 그 시각보다 앞(가장 큰 id 'z…'로 같은 시각 모두 포함).
export const gdriveBefore = last => (last ? {t:last.taken_at, id:last.gdId} : null);
export const gdriveFrom = t => (Number.isFinite(Date.parse(t || '')) ? {t:new Date(Date.parse(t)).toISOString(), id:'z'.repeat(40)} : null);
// 서버 답 오류 코드 → 화면 글(작은 글자로 이유 코드도 함께 보인다).
const GDRIVE_TEXT = Object.freeze({
  scope_missing:'구글 드라이브 사진 권한이 없어요', drive_auth_expired:'구글 드라이브 연결이 풀렸어요', drive_not_connected:'구글 드라이브가 연결돼 있지 않아요',
  forbidden:'쓸 수 없어요',
  drive_denied:'구글 드라이브가 거절했어요', not_found:'구글 드라이브에 없어요', folder_not_found:'폴더를 찾지 못했어요', photo_not_in_index:'켠 폴더 사진이 아니에요',
  too_many_folders:'켤 수 있는 폴더는 50개까지예요', name_invalid:'이름을 확인해 주세요(1~200자)', confirm_required:'확인이 필요해요', ids_invalid:'한 번에 50장까지예요',
  thumb_unavailable:'그림을 받지 못했어요', media_unsupported:'열 수 없는 파일이에요', gdrive_unavailable:'구글 드라이브에 연결하지 못했어요',
  gdrive_store_unavailable:'사진 목록 저장소에 닿지 못했어요', session_required:'로그인이 필요해요', action_invalid:'서버가 아직 이 기능을 몰라요',
});
// 권한·연결 문제(칩 '권한 없음'·'연결 전' + [구글 드라이브 다시 연결]·[구글 드라이브 연결])로 볼 코드.
export const GDRIVE_RECONNECT = Object.freeze(['scope_missing', 'drive_auth_expired', 'drive_not_connected']);
// S62-16 FILES-구글드라이브아이콘연결전: 구글 드라이브 연결 글 규칙 한 곳(사진 칩·[파일] 아이콘 공용, connect-note.mjs와 짝).
// 사진(gdrive-photos)은 drive_*·scope_missing, [파일](cloud-files)은 gd_* 코드를 준다. 'none' = 아직 연결 전 → [구글 드라이브 연결],
// 'reconnect' = 권한 빠짐·연결 풀림 → [구글 드라이브 다시 연결], '' = 연결 문제가 아님(그 화면의 [다시]).
export function gdriveLinkMode(problem) {
  const p = String(problem || '');
  if (/^(drive|gd)_not_connected$/.test(p)) return 'none';
  if (/^(gd_)?scope_missing$|^(drive|gd)_auth_expired$/.test(p)) return 'reconnect';
  return '';
}
export const gdriveCode = error => { const m = String(error?.message || ''); return /^[a-z_]{1,40}$/.test(m) ? m : (error?.status ? `http_${error.status}` : 'error'); };
export const gdriveNeedsReconnect = error => GDRIVE_RECONNECT.includes(gdriveCode(error));
export function gdriveErrorText(error) {
  const code = gdriveCode(error);
  return `${GDRIVE_TEXT[code] || '구글 드라이브에서 받지 못했어요'} (${code})`;
}
// status 답 → 칸 상태. scope:false면 권한 없음(scope_missing).
export function gdriveState(status) {
  if (!status || status.ok !== true) return {problem:'error', foldersOn:0};
  return {problem:status.scope === true ? '' : 'scope_missing', foldersOn:Number.isInteger(status.folders_on) ? status.folders_on : 0};
}

// ---- 폰 사진 한 장(앱 PhoneMediaRules.itemJson) → 사진 메뉴 칸 ----
const dayRe = /^\d{4}-\d{2}-\d{2}$/, idRe = /^\d{1,18}$/;
const isoOf = v => { const ms = Date.parse(v || ''); return Number.isFinite(ms) ? new Date(ms).toISOString() : ''; };
export const phoneKey = phoneId => `ms:${phoneId}`;
export function phoneToItem(p) {
  if (!p || !idRe.test(String(p.id ?? ''))) return null;
  const phoneId = String(p.id), taken = isoOf(p.taken_at);
  if (!taken || !dayRe.test(p.day || '')) return null;
  return {kind:'phone', source:'phone', key:phoneKey(phoneId), id:`ph:${phoneId}`, phoneId, day:p.day, name:String(p.name || ''), taken_at:taken, approx:p.approx === true,
    video:p.kind === 'video', duration_ms:Number.isFinite(p.duration_ms) ? p.duration_ms : null, width:Number.isFinite(p.width) ? p.width : null, height:Number.isFinite(p.height) ? p.height : null,
    screenshot:p.screenshot === true, mime:typeof p.mime === 'string' && /^[a-z]+\/[a-z0-9.+-]{1,60}$/.test(p.mime) ? p.mime : null, size_bytes:Number.isFinite(p.size_bytes) && p.size_bytes >= 0 ? p.size_bytes : null, uploaded_at:isoOf(p.uploaded_at),
    // PHOTO-폴더스위치(앱 0.4.1+): 폰 폴더(relative_path). 옛 앱은 없음(null). 화면 메모리에서만 쓴다.
    folder:typeof p.folder === 'string' && p.folder.length <= 255 ? p.folder : null};
}
// ---- PHOTO-폰사진못읽음: 앱 다리 실패 이유(앱 0.4.0+는 상태 코드 + {"error":종류,"detail":예외 클래스 이름}) ----
export const PHONE_FAIL_KINDS = Object.freeze(['permission', 'key', 'bad_request', 'query', 'column', 'decode', 'not_found']);
const PHONE_FAIL_TEXT = Object.freeze({
  permission:'사진 접근 허용이 없어요', key:'앱 열쇠가 바뀌었어요, [다시]를 눌러 주세요', bad_request:'앱이 요청 모양을 받지 않았어요',
  query:'사진첩을 읽지 못했어요', column:'사진첩 항목 이름이 맞지 않아요', decode:'그림을 만들지 못했어요', not_found:'그 사진이 폰에 없어요',
  unreached:'앱이 요청을 받지 못했어요', timeout:'폰 앱이 답하지 않아요', answer:'앱 답을 읽지 못했어요', no_access:'사진 접근 허용이 없어요', old:'앱이 이유를 주지 않았어요(앱 새 판 필요)',
});
const DETAIL_RE = /^[A-Za-z0-9_$.]{1,60}$/;
// 실패 답 해석. status: HTTP 상태(0 = 앱에 닿지 않음), body: 답 글(JSON이 아니어도 됨). 모르는 종류·이상한 글은 버린다.
export function phoneFailure(status, body = '', {error = '', detail: given = ''} = {}) {
  let v = null;
  try { v = body ? JSON.parse(body) : null; } catch { v = null; }
  const kind = error || (PHONE_FAIL_KINDS.includes(v?.error) ? v.error : '');
  const raw = given || v?.detail;
  const detail = typeof raw === 'string' && DETAIL_RE.test(raw) ? raw : '';
  return {status:Number.isInteger(status) && status >= 0 && status < 1000 ? status : 0, error:kind, detail};
}
// 실패 → 화면 글('폰 사진을 읽지 못했어요: 이유 (종류·클래스·상태)'). 사진 이름·경로는 들어오지 않는다(앱이 보내지 않음).
export function phoneErrorText(err) {
  const p = err?.phone;
  if (!p) return `폰 사진을 읽지 못했어요${err?.message === 'phone_no_access' ? `: ${PHONE_FAIL_TEXT.no_access}` : '.'}`;
  const kind = PHONE_FAIL_TEXT[p.error] ? p.error : p.status === 404 ? 'old' : '';
  const tags = [p.error, p.detail && DETAIL_RE.test(p.detail) ? p.detail : '', p.status ? String(p.status) : ''].filter(Boolean).join('·');
  return `폰 사진을 읽지 못했어요: ${PHONE_FAIL_TEXT[kind] || '알 수 없는 실패'}${tags ? ` (${tags})` : ''}`;
}
export const phoneIdOfKey = key => (/^ms:(\d{1,18})$/.exec(String(key || '')) || [])[1] || null;

// ---- 중복 판정: 이름(대소문자 무시)이 같고 크기나 찍은 시각(2초 안)이 같거나, 크기가 같고 찍은 시각이 2초 안 ----
export const SAME_MS = 2000;
const lower = v => String(v || '').trim().toLowerCase();
// S53-2 PHOTO-같은사진오판: 가로세로를 둘 다 알면 같아야 한다(돌린 사진은 가로·세로가 바뀐 것도 같음으로 본다).
export const dimsClash = (a, b) => a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0
  && !((a.width === b.width && a.height === b.height) || (a.width === b.height && a.height === b.width));
export function sameMedia(a, b) {
  if (!a || !b || a.video !== b.video || dimsClash(a, b)) return false;
  const ta = Date.parse(a.taken_at || ''), tb = Date.parse(b.taken_at || '');
  const close = Number.isFinite(ta) && Number.isFinite(tb) && Math.abs(ta - tb) <= SAME_MS;
  const sizeEq = Number.isFinite(a.size_bytes) && a.size_bytes > 0 && a.size_bytes === b.size_bytes;
  const nameEq = !!lower(a.name) && lower(a.name) === lower(b.name);
  return (nameEq && (sizeEq || close)) || (sizeEq && close);
}
// 칸들로 찾기표를 만든다(크기·이름으로 후보만 본다). 답: p와 같은 사진인 후보 칸들.
function sameCandidates(list) {
  const bySize = new Map(), byName = new Map();
  const put = (m, k, it) => { if (!k) return; const l = m.get(k); if (l) l.push(it); else m.set(k, [it]); };
  for (const it of list || []) { if (it.size_bytes > 0) put(bySize, it.size_bytes, it); put(byName, lower(it.name), it); }
  return p => [...(bySize.get(p.size_bytes) || []), ...(byName.get(lower(p.name)) || [])].filter(o => sameMedia(p, o));
}
// 원드라이브 칸들로 찾기표를 만든다: 같은 사진이 있나(참/거짓).
export function dupFinder(odItems) {
  const same = sameCandidates(odItems);
  return p => same(p).length > 0;
}
// V91-PS1: 다른 출처의 같은 사진 칸 찾기표. find(p) = 표 안에서 p와 같은 사진인 다른 출처 칸 하나(목록에서 그 사진을 대신 보이는 칸) 또는 null,
// add(칸) = 표에 더하기(찾기로 더한 칸끼리도 한 장만 보이게). 찾기로 걸린 사진의 '보이는 짝'을 찾을 때 쓴다.
export function twinIndex(list = []) {
  const bySize = new Map(), byName = new Map();
  const put = (m, k, it) => { if (!k) return; const l = m.get(k); if (l) l.push(it); else m.set(k, [it]); };
  const add = it => { if (!it) return; if (it.size_bytes > 0) put(bySize, it.size_bytes, it); put(byName, lower(it.name), it); };
  for (const it of list || []) add(it);
  const find = p => (p ? [...(bySize.get(p.size_bytes) || []), ...(byName.get(lower(p.name)) || [])].find(o => o.source !== p.source && sameMedia(p, o)) || null : null);
  return {add, find};
}

// ---- PHO1 같은 사진 한 장(요청 3652번 ①): 짝 맺기 ----
// lower(아래 출처) 칸마다 upper(위 출처)에서 같은 사진 칸 하나를 찾는다. 답: Map(아래 칸 → 위 칸). 보수적으로 — 헷갈리면 합치지 않는다
// (틀리게 합쳐 사진이 안 보이는 것보다 두 장 보이는 게 낫다): ① 위 출처 후보가 여럿인데 서로 같은 사진이 아니면 짝 없음,
// ② 위 칸 하나에 아래 칸 여럿이 붙었는데 그 아래 칸끼리 같은 사진이 아니면(이름·크기·때가 우연히 겹친 다른 사진) 모두 짝 없음.
export function pairUp(lower, upper) {
  const out = new Map();
  if (!lower?.length || !upper?.length) return out;
  const same = sameCandidates(upper), byUp = new Map();
  for (const p of lower) {
    const c = [...new Set(same(p))];
    if (!c.length || !c.every(o => o === c[0] || sameMedia(o, c[0]))) continue;
    out.set(p, c[0]);
    const l = byUp.get(c[0]); if (l) l.push(p); else byUp.set(c[0], [p]);
  }
  for (const l of byUp.values()) if (l.length > 1 && !l.every(p => p === l[0] || sameMedia(p, l[0]))) for (const p of l) out.delete(p);
  return out;
}
// 합친 사진이 있는 곳(보이는 칸 출처 + 숨은 사본 출처), 늘 원드라이브 → 구글 드라이브 → 폰 사진 순서. copies = mergeSources 답 copies.
export const PLACE_ORDER = Object.freeze(['onedrive', 'gdrive', 'phone']);
const placeName = s => SOURCE_TEXT[s] || SOURCE_TEXT.onedrive;
export const copiesOf = (item, copies) => (item && copies?.get?.(item.id)) || [];
// 짝(pairUp 답 Map(아래 칸 → 위 칸)들) → copies(Map(위 칸 id → 숨은 아래 칸들)). mergeSources·일기 하루 사진이 같이 쓴다.
export function twinCopies(...pairMaps) {
  const copies = new Map();
  for (const pairs of pairMaps) for (const [low, up] of pairs || []) { const l = copies.get(up.id); if (l) l.push(low); else copies.set(up.id, [low]); }
  return copies;
}
// 요청 4246 사용자 결정 "로컬 사진 영상은 무조건 로컬 우선": 같은 사진이 폰과 클라우드(원드라이브·구글 드라이브)에 다 있으면
// 보기(크게 보기 그림)·재생·확대 원본은 늘 폰 것부터 쓴다. 목록에 보이는 칸(별표·지우기·찾는 말 대상)은 그대로 두고 '어느 원본을 읽나'만 여기서 정한다.
// 답 = 읽을 차례(앞부터 시도, 앞 것을 못 읽을 때만 다음): [폰 사본…, 보이는 칸]. phone:false(폰 사진을 지금 읽을 수 없음)면 폰 사본을 건너뛴다.
export function localFirst(item, copies, {phone = true} = {}) {
  if (!item) return [];
  if (item.kind === 'phone') return [item];
  const ph = phone ? copiesOf(item, copies).filter(c => c?.kind === 'phone' && !!c.video === !!item.video) : [];
  return [...ph, item];
}
export function placesOf(item, copies) {
  if (!item) return [];
  const has = new Set([PLACE_ORDER.includes(item.source) ? item.source : 'onedrive', ...copiesOf(item, copies).map(c => c.source)]);
  return PLACE_ORDER.filter(s => has.has(s));
}
// 정보 칸 '출처' 값: '원드라이브' / '원드라이브 · 폰 사진'.
export const placesText = (item, copies) => placesOf(item, copies).map(placeName).join(' · ');
// 지우기 안내: 고른 칸은 그 칸 출처 것만 지운다. 같은 사진이 다른 곳에 남으면 그 한 줄(없으면 '').
export function remainNote(list, copies) {
  const from = new Set(), left = new Set();
  let n = 0;
  for (const it of list || []) {
    const c = copiesOf(it, copies).filter(x => x.source !== it.source);
    if (!c.length) continue;
    n++; from.add(PLACE_ORDER.includes(it.source) ? it.source : 'onedrive');
    for (const x of c) left.add(x.source);
  }
  if (!n) return '';
  const names = set => PLACE_ORDER.filter(s => set.has(s)).map(placeName).join('·');
  return `${names(from)} 것만 삭제해요 · 같은 사진${n > 1 ? ` ${n}장` : ''}이 ${names(left)}에 남아요`;
}

// ---- 섞기 ----
// streams = [{items(그 출처 정렬 순서로 받은 것), ended}]. 끝나지 않은 출처의 마지막 칸보다 뒤(정렬상)는 아직 보이지 않는다
// (그 출처의 다음 쪽에 더 앞선 것이 있을 수 있어서). 끝나지 않았는데 아직 하나도 못 받은 출처가 있으면 아무것도 보이지 않는다.
// 결과: {items(보일 것, 정렬·중복 제거), waiting(아직 받아야 하는 출처 번호들 — 가장 앞을 막는 출처 먼저), ended(모두 끝),
//   copies(PHO1: Map(보이는 칸 id → 그 칸에 합쳐져 숨은 다른 출처 칸들))}.
// S53-3 PHOTO-폰불러오기느림: late인 출처(아직 한 장도 없이 첫 답을 기다리는 중이거나 멈춘 출처)는 다른 출처를 막지 않는다 —
// 준비된 출처부터 보이고, 늦은 출처가 오면 그 칸은 정렬 자리에 끼워진다. floor(이미 그린 마지막 칸)까지는 늘 보인다(그린 칸이 사라지지 않게).
export function mergeSources(streams, sort, {dropDup = true, floor = null} = {}) {
  const cmp = sortCompare(sort);
  const live = streams.map((s, i) => ({i, s})).filter(({s}) => !s.ended);
  // 같은 사진 한 장: 원드라이브 > 구글 드라이브 > 폰 사진 순서로 남긴다(뒤 출처의 같은 사진을 뺀다, 짝 맺기는 pairUp 한 곳).
  const of = name => streams.filter(s => s.source === name).flatMap(s => s.items);
  const od = of('onedrive'), gd = of('gdrive'), ph = of('phone');
  const gdUp = dropDup ? pairUp(gd, od) : new Map();
  const gdKept = gd.filter(it => !gdUp.has(it));
  const phOd = dropDup ? pairUp(ph, od) : new Map();
  const phGd = dropDup ? pairUp(ph.filter(it => !phOd.has(it)), gdKept) : new Map();
  const copies = twinCopies(gdUp, phOd, phGd);
  const all = [];
  for (const s of streams) for (const it of s.items) {
    if (it.source === 'gdrive' && gdUp.has(it)) continue;
    if (it.source === 'phone' && (phOd.has(it) || phGd.has(it))) continue;
    all.push(it);
  }
  all.sort(cmp);
  let items = all;
  const gate = live.filter(({s}) => !(s.late && !s.items.length));
  if (gate.length) {
    const lasts = gate.some(({s}) => !s.items.length) ? null : gate.map(({s}) => s.items[s.items.length - 1]);
    const upto = it => (floor && cmp(it, floor) <= 0) || (!!lasts && lasts.every(last => cmp(it, last) <= 0));
    items = all.filter(upto);
  }
  // 막는 출처: 아직 하나도 없는 것 먼저, 그다음 마지막 칸이 가장 앞(정렬상 작음)인 것.
  const waiting = live.slice().sort((a, b) => {
    if (!a.s.items.length || !b.s.items.length) return (a.s.items.length ? 1 : 0) - (b.s.items.length ? 1 : 0);
    return cmp(a.s.items[a.s.items.length - 1], b.s.items[b.s.items.length - 1]);
  }).map(({i}) => i);
  return {items, waiting, ended:!live.length, copies};
}

// 달력 한 달: 출처마다 받은 days({날: {count, cover}})를 합친다. 대표는 원드라이브 것 먼저(없으면 폰 사진). 장수는 더한다
// (같은 사진이 두 곳에 있으면 달력 장수는 두 번 셀 수 있다 — 목록은 한 장만).
export function mergeDays(odDays, phoneDays) {
  const out = {};
  for (const [day, d] of Object.entries(odDays || {})) if (d?.count > 0) out[day] = {count:d.count, cover:d.cover, rep:null};
  for (const [day, d] of Object.entries(phoneDays || {})) {
    if (!(d?.count > 0)) continue;
    const rep = phoneToItem(d.cover);
    if (out[day]) out[day].count += d.count;
    else out[day] = {count:d.count, cover:null, rep};
  }
  return out;
}
// 빠른 이동 막대: 달마다 장수를 더한다.
export function mergeMonths(...lists) {
  const out = {};
  for (const m of lists) for (const [k, n] of Object.entries(m || {})) if (Number.isFinite(n) && n > 0) out[k] = (out[k] || 0) + n;
  return out;
}
// 폰 사진 별표 목록을 그 달 날마다 묶기(★ 거르기 달력).
export function daysFromItems(items, monthKey) {
  const out = {};
  for (const it of items || []) {
    if (!String(it.day).startsWith(monthKey + '-')) continue;
    const d = out[it.day] || (out[it.day] = {count:0, cover:null});
    d.count++; if (!d.cover) d.cover = {id:it.phoneId, name:it.name, taken_at:it.taken_at, day:it.day, kind:it.video ? 'video' : 'photo'};
  }
  return out;
}
