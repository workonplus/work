// TODAYPHOTO(요청 4377): 사진을 '찍은 때' 한 곳. 화면 없이 시험한다(tests/photo-taken-model.test.mjs).
// - fileTakenAt(file): 올리기 전 원본 파일에서 찍은 시각(ISO)을 꺼낸다. JPEG 안의 EXIF 찍은 시각(DateTimeOriginal, 없으면 DateTime)이 먼저,
//   없으면 파일의 lastModified — 단 지금부터 10분 안쪽이면 쓰지 않는다(앱이 방금 만든 파일·방금 찍은 사진은 '모름'으로 둔다:
//   사진 화면이 폰·원드라이브 사진을 받아 새로 만든 파일은 lastModified가 지금이라 찍은 날로 쓸 수 없다). 모르면 null.
//   읽는 것은 파일 앞 256KB뿐이고, 사진 바이트·EXIF는 서버로 보내지 않는다(서버에는 시각 글자 하나만, basket-files 첨부 칸 taken_at).
// - takenOtherDay(file, day): 하루 기록 첨부 칸의 taken_at이 그날(서울 날짜)이 아니면 참. taken_at이 없으면(옛 첨부·모름) 거짓 = 지금처럼 그날 사진.
// - photoTaken(photo): 사진을 어느 '날'에 넣을지 정하는 한 곳(요청 4187, 식물 사진 기록). 파일·사진 목록 칸(원드라이브·구글 드라이브·폰)·노트 첨부 칸을 모두 받는다.
import {seoulDateKey} from './meeting-time.js';

export const HEAD_BYTES = 256 * 1024;
const FRESH_MS = 10 * 60 * 1000;
const MIN_MS = Date.UTC(1990, 0, 1);
const DAY_MS = 86400000;

const okMs = (ms, now) => Number.isFinite(ms) && ms >= MIN_MS && ms <= now + DAY_MS;

// 'YYYY:MM:DD HH:MM:SS' (+ 'OffsetTimeOriginal' '+09:00') → ISO. 오프셋이 없으면 서울(+09:00)로 본다(앱 날짜 기준이 서울).
export function exifTimeIso(text, offset = '') {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text || '').trim());
  if (!m) return null;
  const off = /^[+-]\d{2}:\d{2}$/.test(String(offset || '').trim()) ? String(offset).trim() : '+09:00';
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${off}`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[3]) < 1 || Number(m[3]) > 31) return null;
  return new Date(ms).toISOString();
}

// JPEG 앞부분(ArrayBuffer) → EXIF 찍은 시각 ISO 또는 null. 틀린 바이트는 모두 null(던지지 않음).
export function exifTakenAt(buffer) {
  try {
    const v = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer?.buffer ?? new ArrayBuffer(0));
    if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
    let at = 2;
    while (at + 4 <= v.byteLength) {
      if (v.getUint8(at) !== 0xFF) return null;
      const marker = v.getUint8(at + 1), size = v.getUint16(at + 2);
      if (marker === 0xDA || marker === 0xD9) return null; // 그림 바이트 시작 = EXIF 없음
      if (marker === 0xE1 && at + 10 <= v.byteLength && v.getUint32(at + 4) === 0x45786966 && v.getUint16(at + 8) === 0) return tiffTime(v, at + 10, Math.min(v.byteLength, at + 2 + size));
      at += 2 + size;
    }
  } catch { /* 틀린 파일 */ }
  return null;
}
function tiffTime(v, start, end) {
  const order = v.getUint16(start);
  if (order !== 0x4949 && order !== 0x4D4D) return null;
  const le = order === 0x4949;
  const u16 = o => v.getUint16(start + o, le), u32 = o => v.getUint32(start + o, le);
  const len = end - start;
  const ascii = (count, off) => {
    const from = count > 4 ? off : null;
    if (from === null || from + count > len) return '';
    let s = ''; for (let i = 0; i < count; i++) { const c = v.getUint8(start + from + i); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  const read = ifd => {
    const out = {};
    if (!ifd || ifd + 2 > len) return out;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > len) break;
      const tag = u16(e), count = u32(e + 4), off = u32(e + 8);
      if (tag === 0x8769) out.exif = off;
      else if (tag === 0x0132 || tag === 0x9003 || tag === 0x9011) out[tag] = count <= 4 ? '' : ascii(count, off);
    }
    return out;
  };
  const ifd0 = read(u32(4));
  const exif = ifd0.exif ? read(ifd0.exif) : {};
  return exifTimeIso(exif[0x9003], exif[0x9011]) || exifTimeIso(ifd0[0x0132]);
}

// 원본 파일 → 찍은 시각 ISO 또는 null. now는 시험용.
export async function fileTakenAt(file, {now = Date.now()} = {}) {
  return file ? await fileExifAt(file, now) || fileTimeAt(file, now) : null;
}
async function fileExifAt(file, now) {
  const jpeg = /^image\/jpe?g$/i.test(file.type || '') || /\.jpe?g$/i.test(file.name || '');
  if (!jpeg || typeof file.slice !== 'function') return null;
  try {
    const exif = exifTakenAt(await file.slice(0, HEAD_BYTES).arrayBuffer());
    return exif && okMs(Date.parse(exif), now) ? exif : null;
  } catch { return null; /* 읽지 못함 → 파일 시각 */ }
}
function fileTimeAt(file, now) {
  const lm = Number(file.lastModified);
  return okMs(lm, now) && lm < now - FRESH_MS ? new Date(lm).toISOString() : null;
}

// 파일 이름의 날짜(20261203_101530.jpg · Screenshot_20261203-101530 · IMG-20261203-WA0001 · 2026-12-03 10.15.30) → ISO 또는 null.
// 시각은 서울로 읽고(구글 카메라 PXL_만 이름이 UTC), 날짜만 있으면 그날 낮 12시. 앞뒤가 다른 숫자와 이어진 긴 번호는 날짜로 보지 않는다.
const NAME_RE = /(?:^|\D)(20\d{2})([-_. ]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?:[-_. T]*([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)\d{0,3})?(?=\D|$)/;
export function nameTakenAt(name) {
  const text = String(name || ''), m = NAME_RE.exec(text);
  if (!m || new Date(Date.UTC(+m[1], +m[3] - 1, +m[4])).getUTCDate() !== +m[4]) return null;
  const time = m[5] ? `${m[5]}:${m[6]}:${m[7]}` : '12:00:00';
  return new Date(`${m[1]}-${m[3]}-${m[4]}T${time}${m[5] && /^PXL_/i.test(text) ? 'Z' : '+09:00'}`).toISOString();
}

// 사진 한 장 → {iso, day, from}. day = 서울 날짜(YYYY-MM-DD), 모르면 셋 다 null(부르는 곳이 오늘로 하고 '찍은 날 모름'을 알린다).
// photo: 고른 파일(File) · 사진 목록 칸({taken_at, approx, name}) · 노트 첨부 칸({taken_at, file_name}).
// known: 목록에서 고른 사진을 받아 새로 만든 File이면 그 목록 칸(이름·찍은 때는 목록 것이 맞다).
// 차례: 앱이 아는 찍은 때(taken_at) → EXIF → 파일 이름의 날짜 → 어림 시각(approx) → 파일 시각. 오늘 뒤·2000년 전 날짜는 건너뛴다.
export async function photoTaken(photo, {known = null, now = Date.now()} = {}) {
  const item = known || photo || {}, at = item.taken_at || item.takenAt || '', name = item.name || item.file_name || photo?.name || '', last = seoulDateKey(new Date(now));
  const steps = [['photo', () => (item.approx === true ? null : at)], ['photo', () => (photo ? fileExifAt(photo, now) : null)], ['name', () => nameTakenAt(name)],
    ['file', () => (item.approx === true ? at : null)], ['file', () => (photo && !known ? fileTimeAt(photo, now) : null)]];
  for (const [from, read] of steps) {
    const ms = Date.parse(await read() || ''); if (!Number.isFinite(ms)) continue;
    const day = seoulDateKey(new Date(ms));
    if (day >= '2000-01-01' && day <= last) return {iso: new Date(ms).toISOString(), day, from};
  }
  return {iso: null, day: null, from: null};
}

// 이미 붙은 같은 사진(노트 첨부 칸) 찾기: 이름(끝 확장자 빼고)이 같고 찍은 때나 보낼 파일 크기가 같으면 같은 사진이다. 없으면 null.
const stem = name => String(name || '').normalize('NFC').replace(/\.[^./]{1,8}$/, '').trim();
export function samePhoto(files, {name, iso = null, size = 0} = {}) {
  const key = stem(name); if (!key) return null;
  const sec = v => { const ms = Date.parse(v || ''); return Number.isFinite(ms) ? Math.floor(ms / 1000) : null; }, at = sec(iso);
  return (files || []).find(f => stem(f?.file_name) === key && ((at !== null && sec(f.taken_at) === at) || (size > 0 && Number(f.size_bytes) === size))) || null;
}

// 첨부 칸(하루 기록 사진) 하나가 그날 찍은 사진이 아님이 확실하면 참.
export function takenOtherDay(file, day) {
  const ms = Date.parse(file?.taken_at || '');
  if (!Number.isFinite(ms)) return false;
  return seoulDateKey(new Date(ms)) !== day;
}
// 하루 기록 행(사진 칸만 읽은 것)에서 그날 찍지 않은 사진 칸을 뺀 행. 행이 없으면 그대로.
export function rowTakenOn(row, day) {
  if (!row || !Array.isArray(row.attachments)) return row;
  const keep = row.attachments.filter(file => !takenOtherDay(file, day));
  return keep.length === row.attachments.length ? row : {...row, attachments:keep};
}
