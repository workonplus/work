// 보드 링크 공유(docs/design/board-share-security.md): 사본 짓기와 거르기 한 곳.
// - buildBoard: 주인 토큰으로 읽은 원본 줄(보드·상자·선·노트 머리 칸)에서 사본을 짓는다(share-page-media).
// - cleanBoard: 사본을 허용 목록으로 다시 거른다. 지을 때 한 번, 로그인 없는 읽기(share-page-read)가 돌려주기 전에 한 번 더 쓴다.
// 허용 목록 방식: 아래에 적은 칸만 나간다. 원본 번호(uuid)·Drive 번호·작업공간·주인·노트 본문·파일 주소를 담는 칸이 없다.
// 이 파일은 노트 본문(raw_text·doc)을 받지 않는다 — 부르는 쪽이 그 칸을 읽지 않는다.

export const LIMITS = Object.freeze({ boxes: 3000, lines: 5000, photos: 200, bytes: 2 * 1024 * 1024, text: 2000, label: 200, title: 20, reveal: 200 });
export const DAYS = Object.freeze([0, 7, 30]);
export const BOARD_ID = /^b[0-9a-z]{6,12}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BOX_ID = /^n[1-9]\d{0,4}$/, LINE_ID = /^l[1-9]\d{0,4}$/, PHOTO_ID = /^p[1-9]\d{0,3}$/;
const KINDS = new Set(["topic", "sticky", "label", "shape", "photo", "note", "file", "locked"]);
const TEXT_KINDS = new Set(["topic", "sticky", "label", "shape", "note", "file"]);
const SHAPES = new Set(["round", "rect", "pill", "plain", "ellipse", "diamond", "triangle", "arrow"]);
const BGS = new Set(["sand", "sage", "sky", "lilac", "peach", "mint", "rose", "gray"]);
const SIDES = new Set(["top", "right", "bottom", "left"]);
const LINE_SHAPES = new Set(["curve", "line", "elbow"]), DASHES = new Set(["solid", "dashed"]), ENDS = new Set(["end", "both", "none"]);
const ALIGNS = new Set(["left", "center", "right"]);
const COORD = 1e7;

const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : null);
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const word = (v, set) => (typeof v === "string" && set.has(v) ? v : null);
// 보이지 않는 글자: 제어문자(줄바꿈 빼고)·폭 없는 글자·방향 바꿈 문자·부드러운 하이픈.
const UNSEEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
// 글자: 보이지 않는 글자를 지우고 길이를 자른다.
function letters(v, max) {
  if (typeof v !== "string") return "";
  const t = v.replace(/\r\n?/g, "\n").replace(UNSEEN, "");
  return [...t].slice(0, max).join("");
}

// ── 번호 모양 글자 ───────────────────────────────────────────────────────────
// 늘 가리는 것(주인이 켤 수 없음): 주민등록번호·카드 번호·계좌 번호 모양. 주인이 고르는 것: 전화번호·메일(처음 값은 가림).
const MASK = "●●●";
const MAIL = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 지역·통신 번호를 괄호로 감싼 모양((010)1234-5678, 02)123-4567)도 번호로 본다. 번호 사이는 줄표·점·빗금 하나와 앞뒤 빈칸까지.
// 대표번호(1588-1234)는 앞 네 자리가 정해져 있고, 뒤가 연도 모양(1588-1650)이면 햇수로 본다.
const PHONE = /(?<!\d)(?<!\d-)\(?(?:\+82[- .]?(?:\(0\))?\d{1,2}|050\d|0\d{1,2})\)? ?[-./]? ?\d{3,4} ?[-./]? ?\d{4}(?!-?\d)|(?<!\d)(?<!\d-)1(?:5(?:00|22|33|44|47|55|66|70|77|88|99)|6(?:00|11|22|33|44|46|55|61|66|68|70|77|88)|8(?:00|11|33|44|55|66|70|77|99)) ?[-./ ] ?(?!1[5-9]\d\d|20\d\d)\d{4}(?!-?\d)/g;
const RRN = /(?<!\d)\d{6} ?[- ]? ?[1-8]\d{6}(?!\d)/g;
const CARD = /(?<!\d)\d{4} ?[-./ ] ?\d{4} ?[-./ ] ?\d{4} ?[-./ ] ?\d{4}(?!\d)|(?<!\d)\d{16}(?!\d)/g;
const ACCOUNT = /(?<!\d)(?<!\d-)\d{2,6} ?- ?\d{2,6} ?- ?\d{2,8}(?: ?- ?\d{1,6})?(?!-?\d)/g;
const digits = (s) => s.replace(/\D/g, "").length;
// 찾기 전에 글자를 고른다: 웹·메신저에서 복사한 번호에 낀 폭 없는 글자를 지우고(남겨 두면 번호로 못 보고 사본에는 멀쩡한 번호가 남는다),
// 특수 빈칸은 빈칸으로, 전각 글자는 반각으로, 숫자 사이의 긴 줄표는 '-'로. 찾기·가리기·돌려주는 글이 모두 이 글자를 쓴다.
const even = (text) => String(text ?? "").replace(/\r\n?/g, "\n").replace(UNSEEN, "").replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ")
  .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/(?<=[\d)] ?)[\u2010-\u2015\u2043\u2212\ufe58\ufe63](?= ?\d)/g, "-");
// 차례: 주민·카드 모양을 먼저 가리고 → 메일·전화번호를 자리표로 빼 두고 → 남은 계좌 모양을 가린 뒤 → 자리표를 되돌린다(pick이 정함).
function sweep(text, pick) {
  const kept = [];
  const hold = (kind) => (m) => { kept.push({ kind, value: m }); return `\u0001${kept.length - 1}\u0001`; };
  const t = even(text).replace(RRN, MASK).replace(CARD, MASK)
    .replace(MAIL, hold("mail")).replace(PHONE, hold("phone"))
    .replace(ACCOUNT, (m) => (digits(m) < 10 || digits(m) > 16 ? m : MASK));
  return { kept, text: t.replace(/\u0001(\d+)\u0001/g, (_, i) => pick(kept[Number(i)])) };
}
// 글 하나에서 전화번호·메일을 찾는다. 반환: [{kind:'mail'|'phone', value}] (메일 먼저, 그다음 전화번호 — 글 차례)
export function scanText(text) {
  const { kept } = sweep(text, (k) => k.value);
  return [...kept.filter((k) => k.kind === "mail"), ...kept.filter((k) => k.kind === "phone")];
}
// reveal에 든 글자와 똑같은 전화번호·메일만 남기고 나머지는 가린다.
export function maskText(text, reveal = new Set()) {
  return sweep(text, (k) => (reveal.has(k.value) ? k.value : MASK)).text;
}

// ── 허용 목록 거르기 ─────────────────────────────────────────────────────────
function cleanBox(b, ids) {
  if (!plain(b) || typeof b.id !== "string" || !BOX_ID.test(b.id) || !KINDS.has(b.kind)) return null;
  const x = num(b.x, -COORD, COORD), y = num(b.y, -COORD, COORD);
  if (x === null || y === null) return null;
  const out = { id: b.id, kind: b.kind, x, y };
  const w = num(b.w, 1, 20000), h = num(b.h, 1, 20000);
  if (w !== null) out.w = w;
  if (h !== null) out.h = h;
  if (TEXT_KINDS.has(b.kind)) out.text = letters(b.text, LIMITS.text);
  if (typeof b.parent === "string" && BOX_ID.test(b.parent) && b.parent !== b.id && ids.has(b.parent)) out.parent = b.parent;
  const ord = int(b.ord, -1e6, 1e6); if (ord !== null) out.ord = ord;
  if (b.side === -1 || b.side === 1) out.side = b.side;
  if (b.collapsed === true) out.collapsed = true;
  if (b.pinned === true) out.pinned = true;
  if (b.laid === true) out.laid = true;
  if (b.kind !== "locked") {
    for (const [k, min, max] of [["color", -1, 99], ["font", 0, 20], ["stroke", -1, 99], ["stroke_w", 0, 20], ["alpha", 0, 100], ["ink", -1, 99]]) {
      const v = int(b[k], min, max); if (v !== null) out[k] = v;
    }
    const shape = word(b.shape, SHAPES); if (shape) out.shape = shape;
    const align = word(b.align, ALIGNS); if (align) out.align = align;
    if (b.dash === true) out.dash = true;
    if (b.bold === true) out.bold = true;
  }
  const z = int(b.z, 0, 1e9); if (z !== null) out.z = z;
  const r = num(b.r, -6, 6); if (r !== null && r !== 0) out.r = r;
  if (b.kind === "photo") {
    if (typeof b.photo === "string" && PHOTO_ID.test(b.photo)) out.photo = b.photo;
    if (plain(b.crop)) {
      const c = { x: num(b.crop.x, 0, 1), y: num(b.crop.y, 0, 1), w: num(b.crop.w, 0, 1), h: num(b.crop.h, 0, 1) };
      if (c.x !== null && c.y !== null && c.w !== null && c.h !== null && c.w > 0 && c.h > 0) out.crop = c;
    }
  }
  return out;
}
function cleanLine(l, ids) {
  if (!plain(l) || typeof l.id !== "string" || !LINE_ID.test(l.id)) return null;
  const out = { id: l.id };
  for (const end of ["from", "to"]) {
    if (typeof l[end] === "string") { if (!BOX_ID.test(l[end]) || !ids.has(l[end])) return null; out[end] = l[end]; }
    else {
      const px = num(l[end + "_x"], -COORD, COORD), py = num(l[end + "_y"], -COORD, COORD);
      if (px === null || py === null) return null;
      out[end + "_x"] = px; out[end + "_y"] = py;
    }
    const side = word(l[end + "_side"], SIDES); if (side) out[end + "_side"] = side;
  }
  out.shape = word(l.shape, LINE_SHAPES) || "curve";
  out.dash = word(l.dash, DASHES) || "solid";
  out.ends = word(l.ends, ENDS) || "end";
  const label = letters(l.label, LIMITS.label); if (label) out.label = label;
  const bx = num(l.bend_x, -COORD, COORD), by = num(l.bend_y, -COORD, COORD);
  if (bx !== null && by !== null) { out.bend_x = bx; out.bend_y = by; }
  const color = int(l.color, -1, 99); if (color !== null) out.color = color;
  const width = int(l.width, 0, 20); if (width !== null) out.width = width;
  return out;
}
// 사본(또는 사본 후보) → { board, media }. board = 받는 사람에게 나갈 모양(사진 주소는 부르는 쪽이 붙인다), media = 사진 새 번호 → 사본 사진 기록 번호(서버 안에서만).
// 모양이 틀리면 null. 모르는 칸·틀린 값은 조용히 떨어진다.
export function cleanBoard(snap) {
  if (!plain(snap) || snap.v !== 1 || !Array.isArray(snap.boxes) || !Array.isArray(snap.lines)) return null;
  if (snap.boxes.length > LIMITS.boxes || snap.lines.length > LIMITS.lines) return null;
  const at = typeof snap.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(snap.at) ? snap.at : null;
  if (!at) return null;
  const ids = new Set();
  for (const b of snap.boxes) if (plain(b) && typeof b.id === "string" && BOX_ID.test(b.id)) ids.add(b.id);
  const boxes = [], seen = new Set();
  for (const b of snap.boxes) { const c = cleanBox(b, ids); if (c && !seen.has(c.id)) { seen.add(c.id); boxes.push(c); } }
  // 가지 부모가 돌고 돌면 끊는다(받는 화면이 멈추지 않게).
  const byId = new Map(boxes.map((b) => [b.id, b]));
  for (const b of boxes) {
    let p = b.parent, hops = 0;
    while (p && hops++ <= boxes.length) { if (p === b.id) { delete b.parent; break; } p = byId.get(p)?.parent; }
    if (b.parent && !byId.has(b.parent)) delete b.parent;
  }
  const lines = [], seenL = new Set();
  for (const l of snap.lines) { const c = cleanLine(l, seen); if (c && !seenL.has(c.id)) { seenL.add(c.id); lines.push(c); } }
  const media = {}, used = new Set();
  const src = plain(snap.media) ? snap.media : {};
  for (const b of boxes) {
    if (!b.photo) continue;
    const id = src[b.photo];
    if (typeof id === "string" && UUID.test(id) && used.size < LIMITS.photos) { media[b.photo] = id; used.add(b.photo); }
    else delete b.photo;
  }
  const board = { v: 1, title: letters(snap.title, LIMITS.title).replace(/\n/g, " "), at, boxes, lines };
  const bg = word(snap.bg, BGS); if (bg) board.bg = bg;
  return { board, media };
}

// ── 사본 짓기 ────────────────────────────────────────────────────────────────
// 원본 줄(주인 토큰으로 읽은 것):
//   board {name, bg}
//   texts [{id, body, x, y, w, h, parent_id, parent_note, ord, side, kind, color, shape, font, collapsed, pinned, z, stroke, stroke_w, dash, alpha, bold, align, ink, created_at}]
//   links [{id, from_note, to_note, from_text, to_text, from_side, to_side, shape, dash, ends, label, bend_x, bend_y, from_x, from_y, to_x, to_y, color, width, created_at}]
//   notes [{id, kind, title, metadata, attachments, deleted_at, archived_at}] — 본문 칸 없음
//   emptyBody Set<노트 id> — 본문이 빈 노트(사진·파일 한 개뿐인 노트 판정용, 본문 자체는 읽지 않고 DB에 '빈 것만' 물은 결과)
//   locks {covered: [폴더 id], top_names: [이름]} — 주인의 잠근 폴더(하위 포함)
// 고르기: reveal Set<글자>(그대로 둘 전화번호·메일), photos Map<원본 상자·노트 id → 사본 사진 기록 id>(서버가 이 페이지 소속임을 확인한 것만).
const mimes = (note) => (Array.isArray(note.attachments) ? note.attachments.map((f) => (plain(f) && typeof f.drive_file_id === "string" && f.drive_file_id ? String(f.mime_type || "") : null)) : []);
export function noteKind(note, emptyBody, locks) {
  if (!plain(note) || note.deleted_at != null || note.archived_at != null) return null;
  if (note.kind !== "note") return "locked";
  const meta = plain(note.metadata) ? note.metadata : {};
  const covered = new Set(Array.isArray(locks?.covered) ? locks.covered : []), names = new Set(Array.isArray(locks?.top_names) ? locks.top_names : []);
  if (typeof meta.folder_id === "string" && meta.folder_id ? covered.has(meta.folder_id) : typeof meta.folder === "string" && names.has(meta.folder.trim())) return "locked";
  if (emptyBody.has(note.id)) {
    const list = mimes(note);
    if (list.length === 1 && list[0] !== null) return /^image\//.test(list[0]) ? "photo" : "file";
  }
  return "note";
}
const byMade = (a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id));

/** @param {any} input @returns {any} — Edge(Deno) 형 검사용. 모양은 이 함수가 직접 확인한다. */
export function buildBoard({ boardId, board, texts = [], links = [], notes = [], emptyBody = new Set(), locks = null, reveal = new Set(), photos = new Map(), rects = new Map(), at }) {
  if (!BOARD_ID.test(String(boardId)) || !plain(board)) return { ok: false, error: "bad_request" };
  const found = [], foundKey = new Set(), photoBoxes = [];
  const say = (text) => {
    for (const f of scanText(text)) { const k = f.kind + ":" + f.value; if (!foundKey.has(k) && found.length < LIMITS.reveal) { foundKey.add(k); found.push(f); } }
    return maskText(text, reveal);
  };
  const idOf = new Map(), boxes = [], media = {};
  let n = 0, p = 0;
  const photoFor = (source) => {
    photoBoxes.push(source);
    const id = photos.get(source);
    if (typeof id !== "string" || !UUID.test(id) || p >= LIMITS.photos) return undefined;
    const key = "p" + (++p); media[key] = id; return key;
  };
  const rows = [];
  for (const t of [...texts].sort(byMade)) if (plain(t) && typeof t.id === "string") rows.push({ src: t.id, text: t });
  for (const note of [...notes].sort(byMade)) {
    if (!plain(note) || typeof note.id !== "string") continue;
    const place = plain(note.metadata) && plain(note.metadata.boards) ? note.metadata.boards[boardId] : null;
    const kind = noteKind(note, emptyBody, locks);
    if (!plain(place) || !kind) continue;
    rows.push({ src: note.id, note, place, kind });
  }
  // 접힌 가지 아래는 받는 화면에 그리지 않는다 → 사본에도 담지 않는다(응답을 열어 보면 읽히지 않게). 그 상자에 이은 선도 함께 빠진다.
  const rowOf = new Map(rows.map((r) => [r.src, r]));
  const tucked = (r) => {
    for (let q = r, hops = 0; q?.text && hops <= rows.length; hops++) { q = rowOf.get(q.text.parent_id) || rowOf.get(q.text.parent_note); if (q === r) return false; if (q?.text?.collapsed === true) return true; }
    return false;
  };
  const shown = rows.filter((r) => !tucked(r)); rows.length = 0; rows.push(...shown);
  if (rows.length > LIMITS.boxes) return { ok: false, error: "too_big", what: "boxes" };
  for (const r of rows) idOf.set(r.src, "n" + (++n));
  // 화면에 그려진 자리(주인 화면이 보낸 숫자 넷 — 자동 배치된 가지의 실제 자리·크기). 숫자만 받고 cleanBoard가 범위를 다시 본다.
  const laid = (box, src) => { const q = rects.get(src); if (Array.isArray(q) && q.length === 4 && q.every((v) => typeof v === "number" && Number.isFinite(v))) { [box.x, box.y, box.w, box.h] = q; box.laid = true; } return box; };
  for (const r of rows) {
    const id = idOf.get(r.src);
    if (r.text) {
      const t = r.text, kind = KINDS.has(t.kind) && t.kind !== "note" && t.kind !== "file" && t.kind !== "locked" ? t.kind : "topic";
      const box = { ...pick(t, ["x", "y", "w", "h", "ord", "side", "collapsed", "pinned", "color", "shape", "font", "z", "stroke", "stroke_w", "dash", "alpha", "bold", "align", "ink"]), id, kind };
      if (kind === "photo") box.photo = photoFor(t.id); else box.text = say(t.body);
      const parent = idOf.get(t.parent_id) || idOf.get(t.parent_note); if (parent) box.parent = parent;
      boxes.push(laid(box, t.id));
    } else {
      const pl = r.place, box = { ...pick(pl, ["x", "y", "w", "h", "z", "r"]), id, kind: r.kind };
      if (r.kind !== "locked") Object.assign(box, pick(pl, ["color", "shape", "font", "stroke", "stroke_w", "dash", "alpha", "bold", "align", "ink"]));
      if (r.kind === "photo") { box.photo = photoFor(r.note.id); if (plain(pl.crop)) box.crop = pl.crop; }
      else if (r.kind !== "locked") box.text = say(typeof pl.label === "string" && pl.label ? pl.label : String(r.note.title || ""));
      boxes.push(laid(box, r.note.id));
    }
  }
  const lines = [];
  let ln = 0;
  for (const l of [...links].sort(byMade)) {
    if (!plain(l)) continue;
    const line = { ...pick(l, ["from_side", "to_side", "shape", "dash", "ends", "bend_x", "bend_y", "color", "width"]), id: "l" + (ln + 1) };
    let ok = true;
    for (const end of ["from", "to"]) {
      const src = l[end + "_note"] || l[end + "_text"];
      if (src) { const id = idOf.get(src); if (!id) { ok = false; break; } line[end] = id; }
      else { line[end + "_x"] = l[end + "_x"]; line[end + "_y"] = l[end + "_y"]; }
    }
    if (!ok) continue;
    if (typeof l.label === "string" && l.label) line.label = say(l.label);
    ln++; lines.push(line);
  }
  if (lines.length > LIMITS.lines) return { ok: false, error: "too_big", what: "lines" };
  const cleaned = cleanBoard({ v: 1, title: say(String(board.name || "")), at, bg: board.bg, boxes, lines, media });
  if (!cleaned) return { ok: false, error: "bad_request" };
  const snapshot = { ...cleaned.board, media: cleaned.media };
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
  if (bytes > LIMITS.bytes) return { ok: false, error: "too_big", what: "bytes" };
  return { ok: true, snapshot, bytes, found, photoBoxes, counts: { boxes: cleaned.board.boxes.length, lines: cleaned.board.lines.length, photos: Object.keys(cleaned.media).length } };
}
function pick(o, keys) { const out = {}; for (const k of keys) if (o[k] !== undefined && o[k] !== null) out[k] = o[k]; return out; }

// 원본 지문('공유한 뒤 바뀐 것이 있어요'): 고르기(켠 글자·사진)와 무관하게 원본만으로 지은 사본의 sha256. 주인만 읽는다.
export async function sourceHash(input) {
  const base = buildBoard({ ...input, reveal: new Set(), photos: new Map(), at: "2000-01-01T00:00:00Z" });
  const text = base.ok ? JSON.stringify([base.snapshot, base.photoBoxes.length, base.found]) : "!" + String(base.error);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
