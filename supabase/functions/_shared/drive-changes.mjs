// LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절): 구글 드라이브 '바뀐 것 목록'(Drive v3 changes.list)을 읽는 한 곳.
// 쓰는 곳: library-files drive-auto(드라이브에서 한 일을 업무 자료에 반영) · workspace-drive 드라이브 맞추기(아직 반영하지 않은 드라이브 쪽 일을 덮지 않게).
// 다음 자리(cursor)는 app_drive_settings.library_drive_state에 둔다. 앞으로 옮기는 것은 library-files뿐이고, 반영을 끝낸 뒤에만 옮긴다(실패하면 다음에 다시 읽음).
// DOM·Deno 없음. get(url) → {status, data}(토큰은 부르는 쪽이 붙임). 시험: tests/library-drive-changes.test.mjs.
const CHANGES = 'https://www.googleapis.com/drive/v3/changes';
export const CHANGE_FILE_FIELDS = 'id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,parents,appProperties,ownedByMe,webViewLink,trashed';
export const CHANGE_PAGES = 20;
const ID = /^[A-Za-z0-9_-]{10,200}$/;
const TOKEN_MAX = 4000;
const token = v => typeof v === 'string' && v !== '' && v.length <= TOKEN_MAX ? v : null;

export class ChangesFail extends Error {
  // reset: 다음 자리를 구글이 더는 받지 않음(처음부터 다시 훑어야 함)
  constructor(status, reset = false) { super('drive changes ' + status); this.status = status; this.reset = reset; }
}

export async function startToken(get) {
  const r = await get(`${CHANGES}/startPageToken`);
  const t = r.status === 200 ? token(r.data?.startPageToken) : null;
  if (!t) throw new ChangesFail(r.status);
  return t;
}

/**
 * cursor 뒤에 바뀐 것. 답 {list: [{id, at(ms), gone, file|null}], next, done}. 같은 것이 여러 번 바뀌었으면 마지막 하나.
 * gone = 아주 지워졌거나 더는 볼 수 없음. done이 false면 쪽 한도까지만 읽은 것(next부터 이어서).
 */
export async function readChanges(get, cursor, { fields = CHANGE_FILE_FIELDS, maxPages = CHANGE_PAGES } = {}) {
  const byId = new Map();
  let at = cursor;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ pageToken: at, spaces: 'drive', restrictToMyDrive: 'true', includeRemoved: 'true', pageSize: '1000',
      fields: `nextPageToken,newStartPageToken,changes(fileId,removed,time,file(${fields}))` });
    const r = await get(`${CHANGES}?${q}`);
    if (r.status === 400 || r.status === 404 || r.status === 410) throw new ChangesFail(r.status, true);
    // 깨진 답을 '바뀐 것 없음'으로 읽지 않는다.
    if (r.status !== 200 || !Array.isArray(r.data?.changes)) throw new ChangesFail(r.status);
    for (const c of r.data.changes) {
      const id = c?.fileId;
      if (typeof id !== 'string' || !ID.test(id)) continue;
      const file = c.removed === true || !c.file || c.file.id !== id ? null : c.file;
      if (!file && c.removed !== true) continue; // 파일 정보가 없는 줄(지워진 것도 아님)은 모르는 일로 두고 넘긴다
      const time = Date.parse(String(c.time || ''));
      byId.delete(id);
      byId.set(id, { id, at: Number.isFinite(time) ? time : null, gone: c.removed === true, file });
    }
    const next = token(r.data.nextPageToken), fresh = token(r.data.newStartPageToken);
    if (!next && !fresh) throw new ChangesFail(r.status);
    at = next || fresh;
    if (!next) return { list: [...byId.values()], from: cursor, next: at, done: true };
  }
  return { list: [...byId.values()], from: cursor, next: at, done: false };
}

/** 저장한 상태(library_drive_state) → 쓰기 좋은 모양. 모양이 틀리면 빈 상태(= 처음부터 훑기). */
export function parseDriveState(v) {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const ids = x => (Array.isArray(x) ? x.filter(i => typeof i === 'string' && ID.test(i)) : []);
  const full = Date.parse(String(o.full_at || ''));
  return {
    cursor: token(o.cursor), full_at: Number.isFinite(full) ? full : null,
    // 드라이브에서 지워진 것이 확인됐지만 아직 업무 자료에 반영하지 않은 것(드라이브 id). held = 많아서 멈춘 수.
    gone: { docs: ids(o.gone?.docs), folders: ids(o.gone?.folders) }, held: Number.isSafeInteger(o.held) && o.held > 0 ? o.held : 0,
    // 드라이브를 따라 업무 자료 휴지통에 넣은 것 {자료·폴더 id: 넣은 때}
    trashed: o.trashed && typeof o.trashed === 'object' && !Array.isArray(o.trashed) ? { ...o.trashed } : {},
  };
}
export const GONE_MAX = 600, GONE_FOLDERS_MAX = 200, TRASHED_MAX = 200, TRASHED_DAYS = 35;
/** 저장할 모양(64KB 안). trashed는 오래된 것부터 버린다. */
export function driveStateRow(s, now = Date.now()) {
  const keep = Object.entries(s.trashed).filter(([, at]) => now - Date.parse(at) < TRASHED_DAYS * 86400000).sort((a, b) => Date.parse(b[1]) - Date.parse(a[1])).slice(0, TRASHED_MAX);
  return {
    cursor: s.cursor, full_at: s.full_at ? new Date(s.full_at).toISOString() : null, held: s.held,
    gone: { docs: s.gone.docs.slice(0, GONE_MAX), folders: s.gone.folders.slice(0, GONE_FOLDERS_MAX) }, trashed: Object.fromEntries(keep),
  };
}
