// 식물 기록의 조각(요청 4187번 12/20 "텍스트만 / 사진만 / 텍스트 + 사진 / 영상만 / 텍스트 + 영상 / 순서 조절 가능", 설계 docs/design/plants.md '기록 조각' 절) — 화면 없는 계산 한 곳.
// 기록 하나 = 글·사진·영상 조각을 차례로 쌓은 것. 조각: {t:'text', text} · {t:'photo', id, memo?} · {t:'video', id, ms?, memo?}(id = 그 노트 첨부의 Drive 파일 번호, memo = 그 사진·영상의 설명).
// 저장: app_note_timeline.pieces(migration 20261220110000). 옛 칸 memo(글·설명을 차례로 이은 것)·photo_files(사진 번호)도 늘 함께 채워, 그 칸을 읽는 곳(합치기·대표 사진·백업)이 그대로 맞는다.
// 옛 기록(pieces 없음)은 자료를 옮기지 않고 '사진들 + 마지막 사진의 설명 = 코멘트'로 읽는다. 그 모양과 같은 새 기록은 pieces를 비워 둔다.
export const PIECES_MAX = 80, VIDEOS_MAX = 10;
const ID_RE = /^[A-Za-z0-9_-]{1,255}$/;
const tidy = v => String(v ?? '').replace(/\r\n?/g, '\n').trim();
export const isMedia = p => p?.t === 'photo' || p?.t === 'video';

// 쓸 수 있는 조각만 남긴다: 빈 글·틀린 번호·두 번 든 파일은 빼고 칸을 정해진 차례로.
export function cleanPieces(list) {
  const out = [], seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    if (p?.t === 'text') { const text = tidy(p.text); if (text) out.push({t: 'text', text}); continue; }
    if (!isMedia(p) || !ID_RE.test(String(p.id || '')) || seen.has(p.id)) continue;
    seen.add(p.id);
    const memo = tidy(p.memo), ms = p.t === 'video' && Number.isFinite(p.ms) && p.ms > 0 ? Math.round(p.ms) : 0;
    out.push({t: p.t, id: p.id, ...(ms ? {ms} : {}), ...(memo ? {memo} : {})});
  }
  return out;
}
export const piecesMemo = list => (list || []).map(p => (p.t === 'text' ? p.text : p.memo)).filter(Boolean).join('\n');
const idsOf = (list, t) => (list || []).filter(p => p.t === t).map(p => p.id);
export const piecesPhotos = list => idsOf(list, 'photo');
export const piecesVideos = list => idsOf(list, 'video');

// 옛 칸 → 조각: 사진들, 코멘트는 마지막 사진의 설명. 사진이 없으면 글 하나.
export function legacyPieces(memo, photos) {
  const text = tidy(memo), ids = [...new Set(photos || [])];
  if (!ids.length) return text ? [{t: 'text', text}] : [];
  return ids.map((id, i) => ({t: 'photo', id, ...(text && i === ids.length - 1 ? {memo: text} : {})}));
}
// 기록 줄 → 조각. 조각 칸이 옛 칸과 어긋나면(조각을 모르는 옛 화면·SQL이 글·사진만 고친 줄) 옛 칸이 맞다: 빠진 사진은 빼고, 새 사진은 끝에, 글이 다르면 그 글 하나로. 영상은 그대로 둔다.
export function piecesOf(row) {
  const memo = tidy(row?.memo), photos = [...new Set(row?.photo_files || [])], list = cleanPieces(row?.pieces);
  if (!list.length) return legacyPieces(memo, photos);
  const on = new Set(photos), has = new Set(piecesPhotos(list)), same = piecesMemo(list) === memo;
  if (same && has.size === on.size && photos.every(id => has.has(id))) return list;
  let out = [...list.filter(p => p.t !== 'photo' || on.has(p.id)), ...photos.filter(id => !has.has(id)).map(id => ({t: 'photo', id}))];
  if (piecesMemo(out) !== memo) {
    out = out.filter(isMedia).map(({memo: _, ...p}) => p);
    if (memo) { const at = out.findLastIndex(p => p.t === 'photo'); if (at < 0) out.unshift({t: 'text', text: memo}); else out[at] = {...out[at], memo}; }
  }
  return out;
}
// 조각 → 저장할 칸 셋. 옛 칸만으로 같은 모양이 나오면 pieces는 null.
export function packPieces(list) {
  const pieces = cleanPieces(list), memo = piecesMemo(pieces) || null, photo_files = piecesPhotos(pieces);
  return {memo, photo_files, pieces: JSON.stringify(legacyPieces(memo, photo_files)) === JSON.stringify(pieces) ? null : pieces};
}
export const hasVideo = row => piecesVideos(piecesOf(row)).length > 0;

// 조각 → 보일 덩어리(기록 목록과 쓰는 판이 같은 묶기를 쓴다): 글 하나 = {t:'text'}, 설명 없는 사진을 이어 넣으면 한 묶음(마지막 사진의 설명이 묶음 설명), 영상은 하나씩.
// 돌려줌 [{t: 'text'|'photo'|'video', items: [조각], at: 첫 조각의 자리}].
export function pieceBlocks(list) {
  const out = []; let open = null;
  (list || []).forEach((p, at) => {
    if (p.t === 'photo') {
      if (open) open.items.push(p); else out.push(open = {t: 'photo', items: [p], at});
      if (p.memo) open = null;
    } else { open = null; out.push({t: p.t, items: [p], at}); }
  });
  return out;
}
// 묶음 사진의 칸 수: 1장은 한 칸, 2·4장은 두 칸, 그 밖은 세 칸.
export const gridCols = n => (n === 1 ? 1 : n === 2 || n === 4 ? 2 : 3);

// 차례 바꾸기: from 자리의 조각을 (그 조각을 뺀 목록의) to 자리로.
export function movePiece(list, from, to) {
  if (!list[from]) return list;
  const out = [...list], [one] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, one);
  return out;
}
// 찍은 날이 다른 사진·영상을 날짜마다 나눈다: day에 그대로 남는 조각(글은 모두 여기)과 날짜별 조각들. groups = photoDays().groups 중 day가 아닌 날.
export function splitPieces(list, groups) {
  const away = new Set(groups.flatMap(g => g.photos));
  return {stay: list.filter(p => !away.has(p.id)), days: groups.map(g => ({day: g.day, pieces: list.filter(p => g.photos.includes(p.id))}))};
}
// 사진 한 장 빼기(요청 4942번). 그 사진의 설명은 버리지 않는다: 같은 묶음의 앞 사진(설명 없음)이 이어받고, 앞 사진이 없으면 그 자리에 글로 남는다. 그 사진이 없으면 null.
export function dropPhoto(list, id) {
  const at = (list || []).findIndex(p => p.t === 'photo' && p.id === id); if (at < 0) return null;
  const {memo} = list[at], out = list.filter((_, i) => i !== at);
  if (memo) { const prev = out[at - 1]; if (prev?.t === 'photo' && !prev.memo) out[at - 1] = {...prev, memo}; else out.splice(at, 0, {t: 'text', text: memo}); }
  return out;
}
// 빼기 되돌리기. before = 빼기 전, after = 뺀 직후. 그 뒤 달라진 것이 없으면 before 그대로, 그사이 기록이 바뀌었으면 지금 것(current)에 그 사진만 원래 자리에 다시 넣는다(옮겨 간 설명도 돌려놓음).
export function putPhotoBack(current, before, after, id) {
  if (JSON.stringify(cleanPieces(current)) === JSON.stringify(cleanPieces(after))) return before;
  const at = (before || []).findIndex(p => p.t === 'photo' && p.id === id);
  if (at < 0 || current.some(p => p.id === id)) return current;
  const {memo} = before[at]; let out = [...current];
  if (memo) {
    const moved = out.findIndex(p => (p.t === 'text' ? p.text === memo : p.memo === memo));
    if (moved >= 0) out = out[moved].t === 'text' ? out.filter((_, i) => i !== moved) : out.map((p, i) => { if (i !== moved) return p; const {memo: _, ...rest} = p; return rest; });
  }
  out.splice(Math.min(at, out.length), 0, before[at]);
  return out;
}
// 앞에 붙일 말(합친 기록의 날짜·표시)을 첫 글(글 조각 또는 설명) 앞에 붙인다. 글이 없으면 마지막 사진·영상의 설명으로, 조각이 없으면 글 하나로.
export function prefixPieces(list, head, glue) {
  if (!head) return list;
  const at = list.findIndex(p => p.t === 'text' || p.memo), text = v => (v ? head + glue + v : head);
  if (at >= 0) return list.map((p, i) => (i !== at ? p : p.t === 'text' ? {...p, text: text(p.text)} : {...p, memo: text(p.memo)}));
  return list.length ? list.map((p, i) => (i === list.length - 1 ? {...p, memo: head} : p)) : [{t: 'text', text: head}];
}
