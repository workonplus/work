// photo-looks-drive 규칙(순수 함수, node 시험). DBSIZE125 PR-B(요청 #3646, 조사 docs/qa/db-size-20261217.md 8절 A, 사용자 결정 12/17 4번 '보이는 앱 폴더').
// 사진 '뜻 숫자 묶음'(폰이 계산하는 사진 생김새 숫자)을 DB 표 app_photo_looks 대신 그 사람 본인 구글 드라이브의 보이는 앱 폴더에 둔다.
// 한 조각 = 폰 사본(PhotoLooksRules.Store) 모양 그대로("PLK1"…)의 작은 묶음 하나(사진 번호 2048개 구간마다 하나 — 폰이 나눔).
// 서버는 조각 머리(PLK1·판·차원·수·길이)만 확인하고 내용(숫자)은 읽지 않는다. 지워져도 폰이 다시 계산할 수 있는 자료만 둔다.
import { APP_NAME } from '../_shared/brand-folders.mjs';

// 모델 판: DB 표 app_photo_looks_ver_check와 같은 모양.
export const VER = /^[a-z0-9]{1,12}(:[a-z0-9._-]{1,20}){0,2}$/;
// 조각 번호(사진 번호 ÷ 2048). 폰 MediaStore 번호는 양수 long — 넉넉히 2^40까지.
export const BUCKET_MAX = 2 ** 40;
// 조각 하나 크기 상한: 2048장 × (8 + 768) ≈ 1.6MB. 차원이 더 큰 모델을 생각해 3MB.
export const MAX_PART_BYTES = 3 * 1024 * 1024;
export const DIM_MAX = 4096;
// 한 사람 조각 수 상한(목록 읽기 상한): 2048 × 2000 = 400만 번호 구간.
export const MAX_PARTS = 2000;

export const FOLDER_NAME = '사진 뜻 숫자';
export const FOLDER_DESCRIPTION = `${APP_NAME} 폰 앱이 닮은 사진을 찾으려고 계산해 둔 자료입니다. 지워도 사진은 그대로이고, 폰이 다시 계산합니다.`;
export const MARK_KEY = 'kptu_looks';
export const MARK_FOLDER = 'folder';
export const MARK_PART = 'part';
export const VER_KEY = 'kptu_looks_ver';
export const BUCKET_KEY = 'kptu_looks_b';

export const verOk = v => typeof v === 'string' && VER.test(v);
export const bucketOk = b => Number.isSafeInteger(b) && b >= 0 && b < BUCKET_MAX;

/** 쿼리 글자 '0' 같은 조각 번호 → 수. 모양이 틀리면 null. */
export function parseBucket(s) {
  if (typeof s !== 'string' || !/^(0|[1-9][0-9]{0,12})$/.test(s)) return null;
  const b = Number(s);
  return bucketOk(b) ? b : null;
}

/** 드라이브 파일 이름(사람이 봐도 알게): looks-clip_1-000012.bin */
export function partName(ver, b) {
  if (!verOk(ver) || !bucketOk(b)) throw new Error('bad part');
  return `looks-${ver.replace(/:/g, '_')}-${String(b).padStart(6, '0')}.bin`;
}

/**
 * 조각 머리 확인: "PLK1" · 판 길이(1바이트) · 판 · 차원(int) · 수(int) · [번호(long) · dim바이트]… (큰 끝 먼저, 폰 Store.encode).
 * 판이 요청 판과 같고 길이가 정확히 맞을 때만 {dim, n}. 번호는 모두 이 조각 구간(b×2048 ~ b×2048+2047) 안이어야 한다.
 */
export function parsePart(bytes, ver, b, span = 2048) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 13 || bytes.length > MAX_PART_BYTES) return null;
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4c || bytes[2] !== 0x4b || bytes[3] !== 0x31) return null;
  const vl = bytes[4];
  if (vl < 1 || vl > 20 || bytes.length < 5 + vl + 8) return null;
  let v = '';
  for (let i = 0; i < vl; i++) v += String.fromCharCode(bytes[5 + i]);
  if (v !== ver || !verOk(v)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dim = view.getInt32(5 + vl), n = view.getInt32(9 + vl);
  if (dim < 1 || dim > DIM_MAX || n < 0 || n > span) return null;
  const head = 13 + vl;
  if (bytes.length !== head + n * (8 + dim)) return null;
  const lo = BigInt(b) * BigInt(span), hi = lo + BigInt(span);
  for (let i = 0; i < n; i++) {
    const id = view.getBigInt64(head + i * (8 + dim));
    if (id < lo || id >= hi) return null;
  }
  return { dim, n };
}

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** base64 → 바이트. 모양이 틀리거나 상한을 넘으면 null. */
export function fromBase64(s) {
  if (typeof s !== 'string' || s.length === 0 || s.length > Math.ceil(MAX_PART_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length % 4 !== 0) return null;
  try {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

const q = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** 앱 표식이 붙은 내 '사진 뜻 숫자' 폴더(휴지통 아님). 어디로 옮겨도 표식으로 찾는다. */
export const folderQuery = () =>
  `appProperties has { key='${MARK_KEY}' and value='${MARK_FOLDER}' } and 'me' in owners and mimeType='application/vnd.google-apps.folder' and trashed=false`;

/** 그 폴더 안 이 판의 조각들(앱 표식·내 소유·휴지통 아님). b를 주면 그 조각만. */
export function partsQuery(folderId, ver, b = null) {
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(folderId) || !verOk(ver) || (b !== null && !bucketOk(b))) throw new Error('bad query');
  let s = `'${q(folderId)}' in parents and appProperties has { key='${MARK_KEY}' and value='${MARK_PART}' }`
    + ` and appProperties has { key='${VER_KEY}' and value='${q(ver)}' } and 'me' in owners and trashed=false`;
  if (b !== null) s += ` and appProperties has { key='${BUCKET_KEY}' and value='${b}' }`;
  return s;
}

/** 드라이브 목록 줄 → 화면에 줄 조각 목록. 같은 조각이 둘이면 나중에 고친 것 하나만(남은 하나는 다음 넣기 때 그대로 둠). */
export function partList(files) {
  const by = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    const b = parseBucket(f?.appProperties?.[BUCKET_KEY]);
    const size = Number(f?.size);
    if (b === null || !Number.isSafeInteger(size) || size < 13 || size > MAX_PART_BYTES || typeof f?.id !== 'string') continue;
    const old = by.get(b);
    if (!old || String(f.modifiedTime || '') > String(old.modifiedTime || '')) by.set(b, f);
  }
  return [...by.entries()].sort((x, y) => x[0] - y[0]).map(([b, f]) => ({ b, size: Number(f.size), id: f.id }));
}
