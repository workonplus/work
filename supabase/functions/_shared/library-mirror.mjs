// S69-20 ③④⑤(사용자 11/24 08:48 "ㄱ 폴더도"): 자료실 앱 폴더 구조를 구글 드라이브 '자료실' 폴더 아래에 똑같이 맞춘다.
// workspace-drive POST ?action=drive-mirror {mode:'auto'}가 부른다(새 자료실 폴더 표시 MIRROR_MARK는 library-files도 씀). DOM·네트워크 없음(db·drive는 부르는 쪽이 넣는다, 시험 tests/library-drive-mirror.test.mjs).
//
// 규칙(한 곳):
// - 기준은 앱(DB). 앱 폴더마다 짝 드라이브 폴더(app_library_folders.drive_folder_id). 짝이 없거나 드라이브에서 지워졌으면
//   부모 짝 폴더 안의 같은 이름 폴더(아직 아무 앱 폴더와도 짝이 아닌 것)를 다시 쓰고, 없으면 만든다. 이름·부모가 다르면 드라이브 쪽을 고친다.
// - 자료: 폴더 안 자료는 그 폴더의 짝, '폴더 밖' 자료는 '자료실' 폴더로. 파일 id는 그대로 두고 부모(parents)만 바꾼다(링크가 깨지지 않음).
//   지금 '자료실' 나무(자료실 폴더와 짝 폴더들) 안에 있는 파일만 옮긴다. 회의자료·바구니처럼 다른 곳에 있는 파일은 건드리지 않는다.
//   S71-05: 단, 드라이브에서 사람이 옮긴 자료(자료실 열 때 따라가기 drive-auto가 자료실을 고칠 것)는 덮지 않는다 — 판정은 followTarget 한 곳.
//   앱이 옮긴 지 FOLLOW_QUIET_MS 안(앱이 이김)·폴더 밖·맨 위·짝 없는 곳·옮긴 시각 모름은 지금처럼 앱 자리로 민다. 숫자 drive_wins.
// - LIBX2(요청 #4000, 사용자 원칙 12/10 "드라이브 폴더 = DB = 화면, 셋이 늘 같아야"): 앱에서 휴지통에 간 폴더의 짝 드라이브 폴더도 드라이브 휴지통으로
//   보낸다(안의 내 파일도 드라이브가 함께 휴지통으로). 영구 삭제는 하지 않는다 — 드라이브 휴지통은 되돌릴 수 있고, 앱에서 되살리면 짝 폴더를
//   드라이브 휴지통에서 꺼낸다(새로 만들지 않음). 보내기 전에, 그 폴더 안에 있지만 앱에서는 보이는 자리(다른 폴더·폴더 밖)의 자료 파일을 먼저 제자리로
//   옮기고, 못 옮긴 것(남의 파일 등)이 남아 있으면 그 폴더는 이번에 보내지 않는다(keep). 휴지통 폴더 목록은 서버 함수(db.trashedFolders, 주인만·id만).
// - LIBX2: 한 작업공간의 맞추기는 한 번에 하나(서버 잠금 db.lock — 겹쳐 돌면 같은 이름 새 폴더가 두 번 생겼다). 잠금을 못 잡으면 잠깐 기다렸다
//   다시 잡고, 그래도 못 잡으면 아무것도 하지 않고 busy·more로 돌려준다(화면이 이어서 다시 부름).
// - S70-76 LIB-드라이브늘같게(사용자 11/24·11/26 "자료실은 그냥 드라이브를 항상 반영하는걸로"): 갈래는 'auto' 하나다. 화면은 자료를 옮기거나
//   폴더를 만들거나 이름을 바꾸거나 옮길 때마다 그 자리에서 부르고(app/drive-follow.mjs), 자료실에 들어올 때도 한 번 부른다.
//   [드라이브 폴더 맞추기]('align')·[드라이브와 맞는지 보기]는 일회용이 되어 지웠다(AGENTS.md 4절). 맞춤 표시(appProperties won_mirror=1)가
//   아직 없는 자료실(옛 사용자)도 'auto'가 기존 자료까지 맞추고, 끝까지(남은 것·대기 없이) 마치면 표시를 붙인다(표시는 기록일 뿐 막지 않음).
// - 밀린 것: 기준은 서버 DB(자료실 폴더·연결 줄)이고 드라이브와 다른 곳을 부를 때마다 서버가 다시 계산한다. 그래서 드라이브 쪽이 실패해도
//   잃지 않고, 다음 부름(어느 기기든 자료실 열기·다음 옮기기·[다시])에서 서버가 다시 한다. 밀린 수는 pending·left로 돌려준다.
// - 시간 한도(budgetMs) 안에서만 하고, 남으면 more:true(이어서 다시 부르면 이어서 함). 드라이브 실패는 멈추지 않고 대기(pending)로 센다.
//   S69-40(사용자 11/24 13시 "폴더 0개 만들고 자료 0개 옮겼어요"가 되풀이): 한도는 화면 기다림(45초)보다 훨씬 짧게(10초) 두고, 드라이브 읽기는
//   폴더 하나씩 묻지 않고 부모 폴더 여러 개를 한 번에(drive.list) 묻는다. 그래서 한 번 부를 때마다 앞에서 읽기만 하다 끝나지 않고 꼭 몇 개씩 옮긴다.
//   left = 아직 옮길 자료 수(화면 진행 표시), stage = 멈춘 단계(library·folders·list·files·mark — 화면 일상어 한 줄).
// - 드라이브 실패는 앱 동작을 막지 않는다: 셀 수 있는 숫자(pending·cant)만 돌려주고 다음 부름에서 다시 한다.
//   cant = 드라이브가 이 앱에 그 파일 권한을 주지 않음(403·404: 앱이 만들지 않은 파일 등) — 다시 해도 안 되므로 대기로 세지 않는다.
// - 다루는 값은 폴더 이름·파일 id·폴더 id뿐(파일 내용은 열지 않음). 로그에도 이름을 남기지 않는다.
// S69-52 ①(사용자 11/24 "파일 안에서 자료실에 해당하는 구글 드라이브 폴더를 클릭하면 자료실과 사실상 내용이 동일"): 폴더 구조의 원본은 드라이브 폴더,
//   자료실은 id로 대응한다. 짝 드라이브 폴더마다 '마지막으로 맞춘 모양' 표식(appProperties won_n = 이름 지문, won_p = 부모 드라이브 id)을 붙여 두고,
//   다음 읽기 때 어느 쪽이 바뀌었는지 본다(decideFolder):
//     드라이브만 바뀜(이름·부모) → 자료실이 따라간다(앱 폴더 이름·부모를 고침, 내 토큰·owner RLS·나무 검사 그대로).
//     자료실만 바뀜 → 드라이브를 고친다(지금까지와 같음). 표식이 아직 없는 옛 짝 → 지금까지와 같이 자료실 기준(legacy).
//     둘 다 바뀜 → 나중 것이 이긴다(LIBTWO). 앱에서 바꾼 것은 저장하자마자 드라이브로 보내므로, 아직 안 보낸 앱 쪽이 나중이다 → 드라이브를 고친다.
//     따라갈 수 없음(드라이브에서 자료실 밖·짝 없는 폴더로 옮김, 이름이 자료실 규칙(1~40자)에 안 맞음) → 아무것도 바꾸지 않고
//     conflicts로 센다(S70-76: 점검 창은 지웠고, 숫자만 서버 기록에 남는다).
// LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절) 드라이브에서 한 일을 덮지 않는다:
// - 드라이브 쪽을 고치기 직전에, 아직 업무 자료에 반영하지 않은 드라이브의 바뀐 것(db.pending)을 한 번 묻는다. 그 안에 있으면서 앱에서 옮긴 때보다
//   나중인 것은 건드리지 않고 넘긴다(drive_wins) — library-files drive-auto가 업무 자료를 고친다. 고칠 것이 없으면 묻지 않는다.
// - 앱이 드라이브 휴지통에 보낸 폴더에는 표식 won_t를 붙인다. 드라이브 휴지통에 있는 폴더가 앱에 보일 때: 표식이 있으면 앱에서 되살린 것 → 꺼낸다.
//   표식이 없고 바뀐 것에 있으면 사람이 드라이브에서 지운 것 → 그대로 둔다(그 폴더와 아래는 이번에 건너뜀). 둘 다 아니면 전처럼 꺼낸다.
// - 앱이 드라이브에서 옮긴 자료 파일에는 표식 won_p(놓은 폴더 id)를 함께 붙인다. 지금 자리가 won_p와 같으면 사람이 드라이브에서 옮긴 것이 아니다
//   → 앱이 이긴다(앱에서 옮기고 바로 되돌리거나 폴더 밖으로 뺀 것을, 앱 자신이 만든 바뀜 때문에 되감지 않게).

export const MIRROR_MARK = 'won_mirror';
export const MIRROR_BUDGET_MS = 10000;
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const PARENTS_PER_LIST = 40;
export const LIST_AT_ONCE = 6;      // 나란히 묻는 묶음 수(library-files drive-auto의 훑기와 같음)
export const READ_FREE_MS = 10000;  // 드라이브 목록을 읽은 시간은 이만큼까지 시간 한도(budgetMs)에서 뺀다 — 화면은 30초를 기다리고 잠금은 120초
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;

export class DriveFail extends Error {
  constructor(status) { super('drive ' + status); this.status = Number(status) || 0; }
}
const cantFail = e => e instanceof DriveFail && (e.status === 403 || e.status === 404);
export const isDriveId = v => typeof v === 'string' && DRIVE_ID.test(v);

// S69-52: 마지막으로 맞춘 모양 표식. 이름은 지문(8자리)만 — 드라이브 표식 한 칸은 124바이트까지라 긴 한글 이름은 못 담는다.
export const SYNC_NAME = 'won_n';
export const SYNC_PARENT = 'won_p';
// LIBTWO: 앱(맞추기)이 드라이브 휴지통에 보낸 폴더 표식. 꺼낼 때 지운다.
export const SYNC_TRASH = 'won_t';
/** 자료 파일이 지금 앱이 놓은 자리에 그대로 있나(사람이 드라이브에서 옮긴 것이 아님). */
export const appPlaced = f => { const p = f?.appProperties?.[SYNC_PARENT]; return !!p && Array.isArray(f.parents) && f.parents.length === 1 && f.parents[0] === p; };
// 되돌리기 뒤 '양쪽 다 바뀜'으로 붙들어 두는 값(어떤 지문과도 같지 않음 — 다음 읽기가 어느 쪽도 덮어쓰지 않고 목록에 띄운다).
export const SYNC_HOLD = '0';
/** 이름 지문: NFC로 맞춘 이름의 FNV-1a 32비트(16진 8자리). */
export function nameSig(name) {
  const s = String(name ?? '').normalize('NFC');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
/** 자료실 폴더 이름 규칙(DB 검사 app_library_folders_name_check와 같음): 1~40자, 앞뒤 공백 없음, 제어 문자 없음. */
export const appNameOk = name => typeof name === 'string' && name.length >= 1 && [...name].length <= 40 && name === name.trim() && !/[\u0000-\u001f\u007f]/.test(name);

/**
 * 짝 폴더 하나의 이름·부모를 어느 쪽에 맞출지. 답 {name, parent}: 'same' | 'drive'(드라이브를 자료실처럼) | 'app'(자료실을 드라이브처럼)
 *   | 'legacy'(표식 없음 — 부르는 쪽이 정함: 맞추기는 자료실 기준, 점검은 '어느 쪽인지 모름') | 'conflict'(따라갈 수 없음·붙들어 둠). 둘 다 바뀌었으면 'drive'(앱이 나중).
 * app: {name, parentDrive(앱 부모의 짝 드라이브 id 또는 자료실 폴더 id)}, drive: {name, parents, appProperties},
 * appParentOf(driveId) → 앱 부모 id(자료실 폴더면 null) | undefined(자료실이 모르는 폴더).
 */
export function decideFolder(app, drive, appParentOf = () => undefined) {
  const props = drive?.appProperties && typeof drive.appProperties === 'object' ? drive.appProperties : {};
  const out = { name: 'same', parent: 'same' };
  if (drive.name !== app.name) {
    const base = props[SYNC_NAME];
    if (!base) out.name = 'legacy';
    else {
      const dCh = nameSig(drive.name) !== base, aCh = nameSig(app.name) !== base;
      out.name = dCh && !aCh ? (appNameOk(drive.name) ? 'app' : 'conflict') : base === SYNC_HOLD ? 'conflict' : 'drive';
    }
  }
  const ps = Array.isArray(drive.parents) ? drive.parents : [];
  if (app.parentDrive && (!ps.includes(app.parentDrive) || ps.length !== 1)) {
    const base = props[SYNC_PARENT], cur = ps.length === 1 ? ps[0] : null;
    if (!base) out.parent = 'legacy';
    else if (!cur) out.parent = 'drive';
    else {
      const dCh = cur !== base, aCh = app.parentDrive !== base;
      if (dCh && !aCh) out.parent = appParentOf(cur) === undefined ? 'conflict' : 'app';
      else out.parent = base === SYNC_HOLD ? 'conflict' : 'drive';
    }
  }
  return out;
}
/** 맞춘 뒤 붙일 표식(이미 같으면 빈 객체). */
export function stampFor(drive, name, parent) {
  const props = drive?.appProperties && typeof drive.appProperties === 'object' ? drive.appProperties : {};
  const out = {};
  if (name != null && props[SYNC_NAME] !== nameSig(name)) out[SYNC_NAME] = nameSig(name);
  if (parent != null && props[SYNC_PARENT] !== parent && String(parent).length <= 110) out[SYNC_PARENT] = parent;
  return out;
}

/**
 * S71-05 자료 한 개의 자리가 앱과 드라이브에서 다를 때 '드라이브가 이기는가' — 한 곳의 규칙.
 * 드라이브 맞추기(mirrorLibrary 2단계)와 자료실 열 때 따라가기(library-files drive-auto planFollow)가 같이 쓴다(중복 구현 금지).
 *   답 {to}: 드라이브에서 사람이 옮긴 것 → 자료실이 드라이브 부모의 짝 폴더(to)로 따라가고, 맞추기는 드라이브를 덮지 않는다.
 *   답 {outside:true}(V93-LB3): 휴지통 폴더 안 자료의 드라이브 파일이 자료실 맨 위 → 따라가기가 연결 줄을 거둬 '폴더 밖'으로(맞추기는 휴지통 폴더 자료를 원래 안 건드림).
 *   답 {skip}: 드라이브가 이기지 않음 → 따라가기는 그대로 두고, 맞추기는 앱 자리로 민다(지금까지와 같음).
 *     same(이미 같음) · loose(폴더 밖 자료 — 연결 줄이 없어 앱에서 언제 뺐는지 모름) · trashed(휴지통·안 보이는 폴더) · parents(부모가 하나가 아님)
 *     · top(드라이브 부모가 자료실 맨 위) · nopair(짝 없는 폴더) · unknown(옮긴 시각을 모름 — DB 칸 적용 전) · quiet(앱에서 FOLLOW_QUIET_MS 안에 옮김 = 앱이 이김).
 * 두 쪽이 같은 답을 쓰므로 어느 쪽이 먼저 돌아도 끝 자리가 같다: 따라가기가 먼저면 자료실이 바뀌어(옮긴 시각도 새로) 맞추기는 '이미 같음',
 *   맞추기가 먼저면 드라이브를 그대로 두고 다음 따라가기가 자료실을 고친다. 앱이 막 옮긴 것(quiet)은 따라가기가 쉬고 맞추기가 드라이브로 민다.
 * LIBTWO: changedAt(ms) = 드라이브 '바뀐 것 목록'에 적힌 그 파일의 바뀐 때(library-files drive-auto만 안다). 있으면 30분을 기다리지 않고 나중 것이 이긴다 —
 *   앱에서 옮긴 때(moved_at)보다 나중이면 드라이브가 이긴다(quiet 아님). 폴더 밖 자료도 드라이브 부모의 짝으로 따라가고({to}), 살아 있는 폴더 자료의 파일이
 *   맨 위로 갔으면 폴더 밖으로 뺀다({outside}) — 단 settled(앱이 막 올린 파일이 아님)일 때만(앱이 올린 파일은 먼저 맨 위에 생길 수 있다).
 *   placed(appPlaced — 앱이 놓은 자리 그대로)면 드라이브에서 옮긴 것이 아니므로 앱이 이긴다(quiet).
 * item: {folder_id, moved_at} | null · parents: 파일의 드라이브 부모 id들 · appPair: Map(보이는 자료실 폴더 id → 짝 드라이브 id 또는 null)
 * · pairOf: Map(드라이브 폴더 id → 보이는 자료실 폴더 id)
 */
export const FOLLOW_QUIET_MS = 30 * 60 * 1000; // S70-73c: 앱에서 옮긴 지 이 안이면 드라이브 위치를 따라가지 않음(드라이브 맞추기가 끝나기 전)
// V93-LB3(요청 #3838, 사용자 결정 ① '드라이브 맨 위 = 업무 자료 폴더 밖'을 이미 등록된 자료에도): 휴지통 폴더 안 자료인데 드라이브 파일이
//   자료실 맨 위에 있으면 {outside:true} — 따라가기가 연결 줄을 거둬 '폴더 밖'으로 보인다(자료 행·드라이브 파일은 그대로, 옮긴 시각 규칙은 같음).
//   휴지통 폴더 안 자료는 드라이브 맞추기가 드라이브를 건드리지 않으므로(아래 mirrorLibrary) 맨 위에 남은 파일은 앞으로도 거기 있다.
//   살아 있는 폴더 안 자료의 드라이브 파일이 맨 위면 지금처럼 'top'(앱이 이김 — 앱에서 올리거나 바꾼 파일은 먼저 자료실 맨 위에 생기고
//   드라이브 맞추기가 폴더로 옮기므로, 맨 위를 '사람이 옮긴 것'으로 볼 수 없다). 휴지통 폴더 안 자료의 드라이브 부모가 다른 폴더면 지금처럼 'trashed'.
export function followTarget({ item, parents, appPair, pairOf, libraryId, now = Date.now(), quietMs = FOLLOW_QUIET_MS, changedAt = null, settled = false, placed = false }) {
  const ps = (Array.isArray(parents) ? parents : []).filter(isDriveId);
  if (changedAt !== null && placed && (!item?.folder_id || appPair.has(item.folder_id))) return { skip: (item?.folder_id ? appPair.get(item.folder_id) : libraryId) === ps[0] ? 'same' : 'quiet' };
  if (!item?.folder_id) {
    if (changedAt === null) return { skip: 'loose' };
    if (ps.length !== 1) return { skip: 'parents' };
    if (ps[0] === libraryId) return { skip: 'same' };
    return pairOf.has(ps[0]) ? { to: pairOf.get(ps[0]) } : { skip: 'nopair' };
  }
  if (!appPair.has(item.folder_id)) {
    if (ps.length !== 1 || ps[0] !== libraryId) return { skip: 'trashed' };
    return quietSkip(item, now, quietMs, changedAt) || { outside: true };
  }
  if (ps.length !== 1) return { skip: 'parents' };
  const dp = ps[0];
  if (appPair.get(item.folder_id) === dp) return { skip: 'same' };
  if (dp === libraryId) return changedAt !== null && settled ? quietSkip(item, now, quietMs, changedAt) || { outside: true } : { skip: 'top' };
  const to = pairOf.get(dp);
  if (!to || to === item.folder_id) return { skip: 'nopair' };
  return quietSkip(item, now, quietMs, changedAt) || { to };
}
// 옮긴 시각을 모르면(DB 칸 적용 전) unknown, 앱에서 quietMs 안에 옮겼으면 quiet(앱이 이김). 아니면 null.
function quietSkip(item, now, quietMs, changedAt = null) {
  const at = Date.parse(String(item.moved_at ?? ''));
  if (!Number.isFinite(at)) return { skip: 'unknown' };
  if (changedAt !== null ? at >= changedAt : now - at < quietMs) return { skip: 'quiet' };
  return null;
}

export function parseMirrorBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).join(',') !== 'mode') return null;
  return body.mode === 'auto' ? 'auto' : null; // S70-76: 'align'([드라이브 폴더 맞추기])은 지웠다
}

/** 앱 폴더를 위에서 아래 차례로. 부모가 보이지 않는 폴더(휴지통 아래 등)는 뺀다. */
export function topDown(folders) {
  const byParent = new Map();
  for (const f of folders) {
    const key = f.parent_id || '';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(f);
  }
  for (const list of byParent.values()) list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.id).localeCompare(String(b.id)));
  const out = [], queue = [...(byParent.get('') || [])], seen = new Set();
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f.id)) continue;
    seen.add(f.id); out.push(f);
    queue.push(...(byParent.get(f.id) || []));
  }
  return out;
}

/**
 * deps:
 *  db.folders() → [{id,parent_id,name,sort_order,drive_folder_id}] (owner RLS, 휴지통 숨김)
 *  db.items() → [{document_id, folder_id, moved_at?}] (S71-05 moved_at: 드라이브에서 옮긴 것을 덮지 않는 판정 followTarget)
 *  db.documents() → [{id, file_id}]
 *  db.todo?(where, pairs, libraryId, goneFiles) → {todo,live,asked,asked_gone} | null(DB 함수가 아직 없음) — 어긋난 자료만 받기(요청 #4954 07).
 *    있으면 items()·documents()를 부르지 않는다. 답이 모자라거나 틀리면 throw(그 부름에서는 아무 자료도 옮기지 않고 폴더도 휴지통에 보내지 않음).
 *  db.setDrive(id, drive, expect) → {ok, taken?}
 *  db.pending?() → Map(드라이브 id → {at: ms|null, trashed: boolean, placed: boolean}) | null — 업무 자료에 아직 반영하지 않은 드라이브의 바뀐 것(LIBTWO). null = 모름(칸 없음·처음) → 전처럼.
 *    읽기에 실패하면 throw — 그 부름에서는 자료를 옮기지 않고 폴더를 휴지통에 넣거나 꺼내지 않는다(대기로 셈).
 *  drive.get(id) → meta|null, drive.children(parentId) → [{id,name,mimeType,parents}], drive.createFolder(name,parent) → id,
 *  drive.list?(parentIds[]) → 그 부모들 바로 아래 전부(한 번에 묻기, 없으면 children을 하나씩),
 *    list·children 답 배열에 cut:true가 붙으면 '끝까지 못 읽은 목록' — 그 부름에서는 자료를 옮기지 않고(대기로 셈), 그 부모 안에 새 폴더를 만들지 않고,
 *    어떤 폴더도 드라이브 휴지통에 보내지 않는다. 목록 읽기 실패도 같다(휴지통 폴더 쪽만 실패하면 자료는 옮기고 폴더만 남긴다).
 *  drive.patch(id, {name?, addParents?, removeParents?, appProperties?, trashed?}) — 실패는 DriveFail(status) throw.
 *  db.renameFolder?(id, name), db.moveFolder?(id, parentId|null) — S69-52 드라이브에서 바뀐 것을 자료실이 따라갈 때(없으면 따라가지 않고 conflicts로 셈).
 *  drive.createFolder(name, parent, appProperties?) — S69-52 새 짝 폴더에 처음부터 표식.
 *  now() → ms(시간 한도), clock() → ms(S71-05 옮긴 시각과 견주는 실제 시각)
 */
export const LOCK_TRIES = 15;
export const LOCK_WAIT_MS = 1000;
const pause = ms => new Promise(r => setTimeout(r, ms));
/**
 * LIBX2: 작업공간 하나의 맞추기는 한 번에 하나. db.lock?() → {take():Promise<true|false|null>, drop():Promise} (서버 잠금, 시간이 지나면 저절로 풀림).
 * take: true 잡음 · false 다른 맞추기가 도는 중 · null 잠금 함수가 아직 없음(DB 적용 전 — 지금까지처럼 잠금 없이 돈다).
 * 잠금이 없으면(부르는 쪽이 안 넣으면) 그대로 돈다. 못 잡으면 tries번 기다렸다 다시 잡고, 그래도 못 잡으면 busy.
 */
export async function mirrorLibrary(args) {
  const { libraryId, db, sleep, lockTries, lockWaitMs } = args;
  const lock = typeof db?.lock === 'function' && typeof libraryId === 'string' && DRIVE_ID.test(libraryId) ? db.lock() : null;
  return withMirrorLock(lock, { sleep, tries: lockTries, waitMs: lockWaitMs }, () => mirrorOnce(args), () => ({ ...emptyOut(), busy: true, more: true, stage: 'lock' }));
}
/**
 * 작업공간 잠금을 잡고 run을 돌린다(끝나면 놓음). 못 잡으면 onBusy()의 값. 드라이브 맞추기(위)와 자료실 자동 등록(library-files drive-auto)이
 * 같은 잠금을 쓴다 — 두 창·두 기기가 겹쳐 같은 파일·폴더를 두 번 만들지 않게(DRIVEIN126).
 */
export async function withMirrorLock(lock, { sleep = pause, tries = LOCK_TRIES, waitMs = LOCK_WAIT_MS } = {}, run, onBusy) {
  if (!lock) return run();
  let held = false;
  for (let i = 0; i < Math.max(1, tries); i++) {
    let got;
    try { got = await lock.take(); } catch { got = false; }
    if (got === null) return run(); // 서버 잠금 함수가 아직 없음(DB 적용 전) — 지금까지처럼 잠금 없이
    held = got === true;
    if (held) break;
    if (i + 1 < tries) await sleep(waitMs);
  }
  if (!held) return onBusy();
  try { return await run(); }
  finally { try { await lock.drop(); } catch { /* 시간이 지나면 저절로 풀림 */ } }
}
const emptyOut = () => ({ ok: true, state: 'not_aligned', folders_made: 0, folders_fixed: 0, files_moved: 0, cant: 0, pending: 0, left: 0, more: false, stopped: false, stage: null, app_renamed: 0, app_moved: 0, conflicts: 0, stamped: 0, drive_wins: 0, not_owned: 0, folders_trashed: 0, folders_restored: 0, trash_kept: 0 });

/** 한 번에 DB 함수에 묻는 파일 수. 넘으면 나눠 묻고 답을 모두 받은 뒤에만 쓴다. */
export const TODO_FILES = 2000;
/**
 * 어긋난 자료만 받기(요청 #4954 07, DB 함수 app_library_mirror_todo). 답 {docs, itemOf, live} — 옛 길의 자료·연결 줄 가운데 어긋난 것만 담은 같은 모양.
 * null이면 함수가 아직 없음(옛 길로). 보낸 수와 답의 수가 다르거나 모양이 틀리면 throw — '빈 답'을 '지킬 자료 없음'으로 읽지 않는다.
 * where: Map(파일 id → 지금 드라이브 폴더 id) · pairs: {보이는 자료실 폴더 id: 짝 드라이브 id | null}
 */
export async function misplacedOnly(db, { where, pairs, libraryId, goneFiles, size = TODO_FILES }) {
  if (typeof db.todo !== 'function') return null;
  const files = [...where], docs = [], itemOf = new Map(), live = new Set();
  const bad = () => { throw new Error('mirror todo answer incomplete'); };
  for (let i = 0; i < files.length || i < goneFiles.length; i += size) {
    const part = files.slice(i, i + size), gone = goneFiles.slice(i, i + size), asked = new Set(part.map(([file]) => file)), spots = {};
    for (const [file, folder] of part) (spots[folder] ||= []).push(file);
    const r = await db.todo(spots, pairs, libraryId, gone);
    if (r === null) return null;
    if (!r || !Array.isArray(r.todo) || !Array.isArray(r.live) || r.asked !== part.length || r.asked_gone !== gone.length) bad();
    for (const t of r.todo) {
      if (typeof t?.d !== 'string' || !asked.has(t.f) || !(t.folder === null || typeof t.folder === 'string')) bad();
      docs.push({ id: t.d, file_id: t.f });
      if (t.folder !== null) itemOf.set(t.d, { document_id: t.d, folder_id: t.folder, moved_at: t.moved_at });
    }
    for (const f of r.live) live.add(f);
  }
  docs.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0); // 옛 길과 같은 차례(자료 id)
  return { docs, itemOf, live };
}

async function mirrorOnce({ libraryId, db, drive, now = Date.now, clock = Date.now, budgetMs = MIRROR_BUDGET_MS, log }) {
  const started = now();
  const out = emptyOut();
  if (typeof libraryId !== 'string' || !DRIVE_ID.test(libraryId)) return { ...out, state: 'none' };
  let lib;
  try { lib = await drive.get(libraryId); } catch (e) { return { ...out, ok: false, code: 'drive_unavailable', stage: 'library', pending: 1 }; }
  if (!lib || lib.trashed === true) return { ...out, ok: false, code: 'library_missing', stage: 'library' };
  const aligned = lib.appProperties?.[MIRROR_MARK] === '1';
  out.state = aligned ? 'aligned' : 'not_aligned';

  // 폴더가 많으면 읽는 데만 한도를 다 써서 부를 때마다 아무것도 못 고치고 more만 돌려줬다(폴더 약 1,000개, 2026-12-30). 읽은 시간은 따로 센다.
  let readMs = 0;
  const late = () => now() - started - Math.min(readMs, READ_FREE_MS) > budgetMs;
  const failed = (e, stage) => { out.stage = out.stage || stage; out.pending++; return e; };

  // 부모 드라이브 폴더 → 바로 아래(폴더·파일). 여러 부모를 한 번에 묻는다.
  const kids = new Map();
  let partial = false; // 드라이브 목록을 끝까지 못 읽음(실패·쪽 끊김) → 이번에는 폴더를 휴지통에 보내지 않는다
  let short = false; // 그 가운데 살아 있는 폴더 쪽 목록이 모자람 → 이번에는 자료도 옮기지 않는다
  const cutOf = new Set(); // 목록이 잘린 부모
  // 목록이 잘리면(쪽 한도·드라이브의 '다 못 찾음'·깨진 답) 그 부름은 조용히 미루기만 해서 서버 기록에 흔적이 없었다 — 부름마다 한 번, 낱말 하나만 남긴다(이름·id 없음).
  let cutLogged = false;
  const cutSeen = () => { partial = true; if (!cutLogged && typeof log === 'function') { cutLogged = true; try { log('list_cut'); } catch { /* 기록 실패는 맞추기를 막지 않는다 */ } } };
  async function listBatch(batch) {
    if (typeof drive.list === 'function') {
      const all = await drive.list(batch);
      if (!Array.isArray(all) || all.cut) { cutSeen(); for (const p of batch) cutOf.add(p); }
      for (const p of batch) kids.set(p, []);
      for (const c of Array.isArray(all) ? all : []) for (const p of Array.isArray(c.parents) ? c.parents : []) if (batch.includes(p)) kids.get(p).push(c);
    } else {
      for (const p of batch) { const all = await drive.children(p); if (!Array.isArray(all) || all.cut) { cutSeen(); cutOf.add(p); } kids.set(p, Array.isArray(all) ? all : []); }
    }
  }
  // 묶음을 LIST_AT_ONCE개씩 나란히 읽는다. 하나가 실패해도 함께 물은 묶음의 답은 남기고, 처음 실패를 던진다(그 뒤 묶음은 묻지 않음).
  async function listMany(parents) {
    const need = [...new Set(parents)].filter(p => !kids.has(p)), batches = [], from = now();
    for (let i = 0; i < need.length; i += PARENTS_PER_LIST) batches.push(need.slice(i, i + PARENTS_PER_LIST));
    try {
      for (let i = 0; i < batches.length; i += LIST_AT_ONCE) {
        const bad = (await Promise.allSettled(batches.slice(i, i + LIST_AT_ONCE).map(listBatch))).find(x => x.status === 'rejected');
        if (bad) throw bad.reason;
      }
    } finally { if (need.length) readMs += now() - from; }
  }
  const childrenOf = p => kids.get(p) || [];

  // LIBTWO: 드라이브 쪽을 고칠 일이 있을 때만 한 번 묻는다. 답 Map | null(모름) | false(못 읽음).
  let pendingOnce;
  const pendingDrive = () => (pendingOnce ??= (async () => {
    if (typeof db.pending !== 'function') return null;
    try { return (await db.pending()) ?? null; } catch (e) { failed(e, 'pending'); return false; }
  })());
  const awaiting = new Set(); // 드라이브에서 지운 것이 아직 반영되지 않은 앱 폴더와 그 아래
  const waitFor = f => { const q = [f]; while (q.length) { const x = q.pop(); awaiting.add(x.id); q.push(...(byParent.get(x.id) || [])); } };

  const folders = topDown(await db.folders());
  const pair = new Map(), used = new Set(), appOfDrive = new Map(), metaOf = new Map();
  for (const f of folders) if (isDriveId(f.drive_folder_id)) { used.add(f.drive_folder_id); appOfDrive.set(f.drive_folder_id, f.id); }
  // 드라이브 폴더 id → 앱 부모(자료실 폴더면 null, 모르는 폴더면 undefined). S69-52 드라이브에서 옮긴 폴더를 따라갈 때.
  const appParentOf = d => d === libraryId ? null : appOfDrive.get(d);
  const canFollow = typeof db.renameFolder === 'function' && typeof db.moveFolder === 'function';

  // 1) 폴더: 한 층씩(그 층의 부모들을 한 번에 읽고) 위에서 아래로.
  const byParent = new Map();
  for (const f of folders) { const k = f.parent_id || ''; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(f); }
  // 짝을 아는 폴더는 층을 기다리지 않고 한꺼번에 먼저 읽는다(아래 층별 읽기와 자료 읽기가 이 답을 쓴다). 못 읽은 묶음(드라이브에서 아주 지워진 짝 등)은 여기서 세지 않고 아래에서 다시 묻는다.
  if (typeof drive.list === 'function' && used.size > PARENTS_PER_LIST) { try { await listMany([libraryId, ...used]); } catch { /* 아래에서 다시 */ } }
  // 드라이브 휴지통에서 꺼낸 폴더와 그 아래는 다시 읽는다(휴지통에 있을 때 읽은 목록은 비어 있다).
  const forget = f => { const q = [f]; while (q.length) { const x = q.pop(); if (x.drive_folder_id) kids.delete(x.drive_folder_id); q.push(...(byParent.get(x.id) || [])); } };
  let level = byParent.get('') || [];
  while (level.length && !out.stopped && !out.more) {
    const parents = level.map(f => f.parent_id ? pair.get(f.parent_id) : libraryId).filter(Boolean);
    try { await listMany(parents); } catch (e) { short = true; failed(e, 'list'); }
    const next = [];
    for (const f of level) {
      if (out.stopped) break;
      if (late()) { out.more = true; break; }
      const parent = f.parent_id ? pair.get(f.parent_id) : libraryId;
      if (!parent) { out.pending++; continue; }
      if (!kids.has(parent)) { out.pending++; continue; } // 그 부모 목록을 못 읽었으면 같은 이름 폴더를 또 만들지 않게 다음 부름으로
      try {
        let id = isDriveId(f.drive_folder_id) ? f.drive_folder_id : null;
        let meta = id ? childrenOf(parent).find(c => c.id === id) || null : null;
        if (id && !meta) meta = await drive.get(id); // 다른 곳으로 옮겨졌거나 지워짐
        if (meta && meta.mimeType && meta.mimeType !== FOLDER_MIME) meta = null;
        // LIBX2: 앱에서 되살린 폴더 — 짝 드라이브 폴더를 드라이브 휴지통에서 꺼낸다(새로 만들지 않음, 안의 파일도 함께 돌아온다).
        if (meta && meta.trashed === true) {
          const mine = !!meta.appProperties?.[SYNC_TRASH], pend = mine ? null : await pendingDrive();
          if (pend === false) { waitFor(f); continue; }
          if (pend?.get(id)?.trashed) { waitFor(f); out.drive_wins++; continue; } // 사람이 드라이브에서 지움 → drive-auto가 업무 자료 휴지통으로
          try { await drive.patch(id, { trashed: false, ...(mine ? { appProperties: { [SYNC_TRASH]: null } } : {}) }); meta = { ...meta, trashed: false }; out.folders_restored++; forget(f); }
          catch (e) { if (cantFail(e)) meta = null; else throw e; }
        }
        if (!meta) {
          const reuse = childrenOf(parent).find(c => c.mimeType === FOLDER_MIME && c.name === f.name && !used.has(c.id));
          if (!reuse && cutOf.has(parent)) { out.stage = out.stage || 'list'; out.pending++; continue; } // 잘린 쪽에 같은 이름 폴더가 있을 수 있다 — 또 만들지 않는다
          const made = reuse ? reuse.id : await drive.createFolder(f.name, parent, { [SYNC_NAME]: nameSig(f.name), [SYNC_PARENT]: parent });
          if (!reuse) { out.folders_made++; if (kids.has(parent)) kids.get(parent).push({ id: made, name: f.name, mimeType: FOLDER_MIME, parents: [parent], appProperties: { [SYNC_NAME]: nameSig(f.name), [SYNC_PARENT]: parent } }); kids.set(made, []); }
          const saved = await db.setDrive(f.id, made, id);
          if (!saved?.ok) { out.pending++; continue; }
          if (id) { used.delete(id); appOfDrive.delete(id); }
          used.add(made); appOfDrive.set(made, f.id); pair.set(f.id, made); next.push(...(byParent.get(f.id) || []));
          metaOf.set(f.id, reuse ? { ...reuse, appProperties: reuse.appProperties || {} } : { id: made, name: f.name, parents: [parent], appProperties: { [SYNC_NAME]: nameSig(f.name), [SYNC_PARENT]: parent } });
          continue;
        }
        // S69-52: 어느 쪽이 바뀌었는지 보고 맞춘다(표식 없는 옛 짝은 지금까지와 같이 자료실 기준).
        const d = decideFolder({ name: f.name, parentDrive: parent }, meta, appParentOf);
        const nameAct = d.name === 'legacy' ? 'drive' : d.name, parentAct = d.parent === 'legacy' ? 'drive' : d.parent;
        const patch = {};
        let agreedName = f.name, agreedParent = parent, conflict = false;
        if (nameAct === 'drive') patch.name = f.name;
        else if (nameAct === 'app') {
          if (canFollow) { await db.renameFolder(f.id, meta.name); f.name = meta.name; agreedName = meta.name; out.app_renamed++; }
          else { conflict = true; agreedName = null; }
        } else if (nameAct === 'conflict') { conflict = true; agreedName = null; }
        const ps = Array.isArray(meta.parents) ? meta.parents : [];
        if (parentAct === 'drive') { patch.addParents = parent; const rm = ps.filter(p => p !== parent); if (rm.length) patch.removeParents = rm.join(','); }
        else if (parentAct === 'app') {
          const to = appParentOf(ps[0]);
          if (canFollow && to !== undefined) { await db.moveFolder(f.id, to); f.parent_id = to; agreedParent = ps[0]; out.app_moved++; }
          else { conflict = true; agreedParent = null; }
        } else if (parentAct === 'conflict') { conflict = true; agreedParent = null; }
        if (conflict) out.conflicts++;
        const stamp = stampFor(meta, agreedName, agreedParent);
        if (Object.keys(patch).length) {
          if (Object.keys(stamp).length) patch.appProperties = stamp;
          await drive.patch(id, patch); out.folders_fixed++;
          meta = { ...meta, appProperties: { ...(meta.appProperties || {}), ...stamp } };
        }
        metaOf.set(f.id, meta);
        pair.set(f.id, id); next.push(...(byParent.get(f.id) || []));
      } catch (e) { failed(e, 'folders'); }
    }
    level = next;
  }

  // 2) 자료(폴더를 모두 맞춘 뒤에만): 자료실 나무 안 파일 자리를 한 번에 읽고, 옮길 것만 차례로 옮긴다.
  if (!out.stopped && !out.more) {
    const visible = new Set(folders.map(f => f.id));
    const managed = [libraryId, ...pair.values()];
    // LIBX2: 휴지통 폴더의 짝 드라이브 폴더(아직 드라이브 휴지통이 아닌 것도 목록에는 나온다). 안에 든 '보이는 자료' 파일을 먼저 제자리로.
    let gone = [];
    if (typeof db.trashedFolders === 'function') {
      try { gone = [...new Set((await db.trashedFolders()).map(f => f?.drive_folder_id).filter(d => isDriveId(d) && d !== libraryId && !used.has(d)))]; }
      catch (e) { failed(e, 'trash'); gone = null; }
    }
    try { await listMany([...managed, ...(gone || [])]); } catch (e) {
      partial = true; failed(e, 'list');
      // 휴지통 폴더 쪽(드라이브에서 아주 지워진 짝 등)이 실패해 살아 있는 폴더 목록까지 못 읽었으면 그것만 다시 — 계속 실패하는 옛 짝 하나가 옮기기를 영영 막지 않게.
      try { await listMany(managed); } catch { short = true; }
    }
    if (managed.some(p => cutOf.has(p))) short = true;
    if (!out.stopped) {
      const where = new Map(), parentsOf = new Map(), notOwned = new Set();
      for (const folderId of [...managed, ...(gone || [])]) for (const c of childrenOf(folderId)) if (c.mimeType !== FOLDER_MIME) { where.set(c.id, folderId); parentsOf.set(c.id, Array.isArray(c.parents) && c.parents.length ? c.parents : [folderId]); if (c.ownedByMe === false) notOwned.add(c.id); }
      // 어긋난 자료만 DB에서 받는다. DB 함수가 아직 없으면(null) 지금까지처럼 연결 줄·자료를 모두 읽는다. 뒤의 규칙은 두 길이 같다.
      const goneFiles = [...new Set((gone || []).flatMap(d => childrenOf(d).filter(c => c.mimeType !== FOLDER_MIME).map(c => c.id)))];
      const pairs = Object.fromEntries(folders.map(f => [f.id, pair.get(f.id) ?? null]));
      const less = await misplacedOnly(db, { where, pairs, libraryId, goneFiles });
      const itemOf = less ? less.itemOf : new Map((await db.items()).map(i => [i.document_id, i]));
      const followNow = clock(); // 옮긴 시각과 견주는 실제 시각(now는 시간 한도용 — 시험이 작은 수로 돌림)
      const todo = [];
      const docs = less ? less.docs : await db.documents();
      for (const doc of docs) {
        const file = doc.file_id, cur = where.get(file);
        if (!file || !cur) continue; // 자료실 나무 밖 파일(회의자료·바구니 등)은 그대로
        const item = itemOf.get(doc.id) || null, folderId = item?.folder_id || null;
        if (folderId && !visible.has(folderId)) continue; // 휴지통 폴더 안 자료는 그대로
        const target = folderId ? pair.get(folderId) : libraryId;
        if (folderId && awaiting.has(folderId)) continue;
        if (!target) { out.pending++; continue; }
        if (target === cur) continue;
        // V93-LB2(요청 #3838 ③): 내 파일이 아닌 원본(공유받은 파일)은 드라이브에서 옮기지 않는다(앱 자리만 바뀜 — 남의 원본 자리를 건드리지 않음).
        if (notOwned.has(file)) { out.not_owned++; continue; }
        // S71-05: 드라이브에서 사람이 옮긴 것(따라가기가 자료실을 고칠 것)은 덮지 않는다 — followTarget 한 곳의 규칙.
        const ft = followTarget({ item, parents: parentsOf.get(file), appPair: pair, pairOf: appOfDrive, libraryId, now: followNow });
        if (ft.to || ft.outside) { out.drive_wins++; continue; }
        // LIBTWO: 아직 반영하지 않은 드라이브 쪽 일이 앱에서 옮긴 때보다 나중이면 드라이브가 이긴다(폴더 밖 자료는 뺀 때를 모르므로 드라이브 쪽을 따른다).
        const pend = await pendingDrive(), seen = pend ? pend.get(file) : null;
        if (pend === false) { out.pending++; continue; }
        if (seen && !seen.placed) { const moved = Date.parse(String(item?.moved_at ?? '')); if (!Number.isFinite(moved) || seen.at === null || seen.at > moved) { out.drive_wins++; continue; } }
        todo.push([file, cur, target, doc.id, folderId]);
      }
      out.left = todo.length;
      if (short && todo.length) { out.stage = out.stage || 'list'; out.pending += todo.length; } // 덜 읽은 목록으로는 옮기지 않는다(다음 부름에서 다시)
      else for (const [file, cur, target, docId, folderId] of todo) {
        if (out.stopped) break;
        if (late()) { out.more = true; break; }
        // 새 길: 옮기기 바로 앞에서 그 자료 하나만 다시 묻는다 — 맞추는 사이 앱에서 옮기거나 지운 자료를 옛 자리로 보내지 않게. 달라졌으면 다음 부름에서 다시 계산한다.
        if (less) {
          const again = await misplacedOnly(db, { where: new Map([[file, cur]]), pairs, libraryId, goneFiles: [] });
          if (!again?.docs.some(x => x.id === docId && (again.itemOf.get(x.id)?.folder_id ?? null) === folderId)) { out.pending++; continue; }
        }
        try { await drive.patch(file, { addParents: target, removeParents: cur, appProperties: { [SYNC_PARENT]: target } }); out.files_moved++; out.left--; where.set(file, target); }
        catch (e) { if (cantFail(e)) { out.cant++; out.left--; } else failed(e, 'files'); }
      }
      // LIBX2: 휴지통 폴더의 짝을 드라이브 휴지통으로. 보이는 자료 파일이 아직 남은 폴더(옮기기 실패·남의 파일)는 이번에 보내지 않는다(keep).
      if (gone && !out.more && !out.stopped) {
        const liveDocs = less ? less.live : new Set(), inTree = new Set();
        for (const list of kids.values()) for (const c of list) inTree.add(c.id);
        if (!less) for (const doc of docs) {
          const it = itemOf.get(doc.id) || null;
          if (doc.file_id && (!it?.folder_id || visible.has(it.folder_id))) liveDocs.add(doc.file_id);
        }
        for (const d of gone) {
          if (late()) { out.more = true; break; }
          // 자료실 나무 목록(드라이브 휴지통 제외)에 보이는 것만 — 이미 드라이브 휴지통이거나(위 폴더째 포함) 나무 밖이면 그대로(부를 때마다 따로 묻지 않음).
          if (!kids.has(d) || !inTree.has(d)) continue;
          // LIBTWO: 사람이 드라이브 휴지통에서 꺼낸 폴더면 다시 보내지 않는다(drive-auto가 업무 자료에서도 되살린다).
          const pend = await pendingDrive();
          if (pend === false || pend?.has(d)) { out.trash_kept++; continue; }
          if (partial) { out.trash_kept++; continue; } // 덜 읽은 목록으로는 '안에 산 자료가 없다'고 말할 수 없다
          if (childrenOf(d).some(c => c.mimeType !== FOLDER_MIME && where.get(c.id) === d && liveDocs.has(c.id))) { out.trash_kept++; continue; }
          // 새 길: 보내기 바로 앞에서 안에 남은 파일을 다시 묻는다 — 맞추는 사이 폴더를 되살렸거나 자료를 산 자리로 옮겼으면 남긴다.
          const inside = less ? childrenOf(d).filter(c => c.mimeType !== FOLDER_MIME && where.get(c.id) === d).map(c => c.id) : [];
          if (inside.length) {
            const again = await misplacedOnly(db, { where: new Map(), pairs, libraryId, goneFiles: [...new Set(inside)] });
            if (!again || again.live.size) { out.trash_kept++; continue; }
          }
          try { await drive.patch(d, { trashed: true, appProperties: { [SYNC_TRASH]: '1' } }); out.folders_trashed++; for (const c of childrenOf(d)) inTree.delete(c.id); }
          catch (e) { if (!cantFail(e)) failed(e, 'trash'); }
        }
      }
    }
  }

  // S69-52: 표식이 없는(또는 낡은) 짝 폴더에 '지금 맞춘 모양' 표식을 남은 시간 안에서 붙인다(한 번 붙으면 다시 하지 않음 — 다음 부름에 이어서).
  // 이름·부모가 이미 같은 것만(다른 것은 위에서 고치며 붙였다). 실패는 대기로 세지 않는다(맞추기에는 영향 없음).
  if (!out.stopped && !out.more) {
    for (const f of folders) {
      if (late()) break;
      const id = pair.get(f.id), meta = metaOf.get(f.id);
      if (!id || !meta) continue;
      const parent = f.parent_id ? pair.get(f.parent_id) : libraryId;
      if (meta.name !== f.name || !parent || !(Array.isArray(meta.parents) && meta.parents.length === 1 && meta.parents[0] === parent)) continue;
      const stamp = stampFor(meta, f.name, parent);
      if (!Object.keys(stamp).length) continue;
      try { await drive.patch(id, { appProperties: stamp }); out.stamped++; } catch { /* 다음에 다시 */ }
    }
  }

  // 3) 맞춤 표시: 처음으로 끝까지(남은 것·대기 없이) 맞췄을 때 한 번(S70-76: 'auto'가 저절로).
  if (!aligned && !out.more && !out.stopped && out.pending === 0) {
    try { await drive.patch(libraryId, { appProperties: { [MIRROR_MARK]: '1' } }); out.state = 'aligned'; }
    catch (e) { failed(e, 'mark'); }
  }
  return out;
}
