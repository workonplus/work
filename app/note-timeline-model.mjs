// X2-2 노트 기록(공용 타임라인) 계산 한 곳(요청 4187번, 설계 docs/design/note-timeline.md 1·3·4절, 식물 docs/design/plants.md 8-1·8-2절,
// 사용자 결정 2026-12-16 C① '날짜 머리 + 사진 크게'). 저장은 public.app_note_timeline(migration 20261217030000, 주인만 RLS),
// 폴더 아이콘 묶음은 app_note_folders.timeline_def. 검사 규칙은 서버 표 검사·폴더 함수와 같다(서버가 최종 판정).
// 화면 글자는 '기록'(새 낱말 '타임라인'은 화면에 쓰지 않음). 기기 저장 없음.

import {piecesOf, packPieces, piecesVideos, prefixPieces, cleanPieces, hasVideo, PIECES_MAX, VIDEOS_MAX} from './note-timeline-pieces.mjs';

export const MARK_RE = /^[a-z][a-z0-9_]{0,23}$/;
export const MARKS_MAX = 8, NUMS_MAX = 3, PHOTOS_MAX = 20, MEMO_MAX = 1000, LABEL_MAX = 20, ICON_MAX = 8, UNIT_MAX = 8, DEF_MARKS_MAX = 20;
const PHOTO_ID_RE = /^[A-Za-z0-9_-]{1,255}$/;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CTRL_RE = /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

// 틀이 정하는 아이콘 묶음(설계 note-timeline.md 0절). 낱말은 틀 쪽에만 둔다. icon은 note-timeline-icons.mjs 이름(그림 문자 아님).
export const TIMELINE_TEMPLATES = Object.freeze({
  plant: Object.freeze({on: true, marks: [
    // 식물 한살이의 큰 변화(요청 4901번, 사용자 결정 2026-12-21: 물·비료는 기록하지 않는다). 새순 → 꽃눈 → 개화 → 열매 → 낙엽(단풍 포함) → 가지치기 → 분갈이(옮겨 심기 포함) → 키 → 문제.
    {key: 'shoot', icon: 'sprout', label: '새순'},
    {key: 'bud', icon: 'bud', label: '꽃눈'},
    {key: 'bloom', icon: 'bloom', label: '개화'},
    {key: 'fruit', icon: 'fruit', label: '열매'},
    {key: 'leaf', icon: 'leaf', label: '낙엽'},
    {key: 'prune', icon: 'prune', label: '가지치기'},
    {key: 'repot', icon: 'pot', label: '분갈이'},
    {key: 'measure', icon: 'ruler', label: '키', unit: 'cm', num: true},
    {key: 'issue', icon: 'warn', label: '문제', warn: true},
    // 옛 표시: 새 기록에서는 고를 수 없고(hidden), 이미 적은 기록에는 그대로 보인다(저장된 줄은 바꾸지 않는다).
    {key: 'water', icon: 'drop', label: '물', hidden: true},
    {key: 'feed', icon: 'sprout', label: '비료', hidden: true},
  ], summary: {start: '심은 때'}}),
});
export const timelineTemplate = key => (TIMELINE_TEMPLATES[key] ? structuredClone(TIMELINE_TEMPLATES[key]) : null);
// 아이콘 없이 [기록 켜기]만 한 폴더(설계 3절 끝: 날짜 + 사진 + 코멘트만).
export const PLAIN_TIMELINE = Object.freeze({on: true, marks: []});

// 폴더 기록 설정 모양 검사(서버 app_note_folder_set_timeline_def와 같은 규칙). 틀리면 throw.
export function validateTimelineDef(def) {
  if (def === null) return null;
  const bad = () => { throw new Error('기록 설정을 확인해 주세요.'); };
  if (!def || typeof def !== 'object' || Array.isArray(def)) bad();
  if (Object.keys(def).some(k => !['on', 'marks', 'summary'].includes(k)) || typeof def.on !== 'boolean' || !Array.isArray(def.marks) || def.marks.length > DEF_MARKS_MAX) bad();
  const keys = new Set(); let nums = 0;
  for (const m of def.marks) {
    if (!m || typeof m !== 'object' || Object.keys(m).some(k => !['key', 'icon', 'label', 'unit', 'num', 'warn', 'hidden'].includes(k))) bad();
    if (typeof m.key !== 'string' || !MARK_RE.test(m.key) || keys.has(m.key)) bad();
    if (typeof m.icon !== 'string' || [...m.icon.trim()].length < 1 || [...m.icon.trim()].length > ICON_MAX) bad();
    if (typeof m.label !== 'string' || [...m.label.trim()].length < 1 || [...m.label.trim()].length > LABEL_MAX) bad();
    if ('unit' in m && (typeof m.unit !== 'string' || [...m.unit.trim()].length < 1 || [...m.unit.trim()].length > UNIT_MAX || m.num !== true)) bad();
    for (const k of ['num', 'warn', 'hidden']) if (k in m && m[k] !== true) bad();
    if (CTRL_RE.test(m.icon + m.label + (m.unit || ''))) bad();
    keys.add(m.key); if (m.num && !m.hidden) nums++;
  }
  if (nums > NUMS_MAX) bad();
  if ('summary' in def && (!def.summary || typeof def.summary !== 'object' || Object.keys(def.summary).some(k => k !== 'start')
    || typeof def.summary.start !== 'string' || [...def.summary.start.trim()].length < 1 || [...def.summary.start.trim()].length > LABEL_MAX)) bad();
  return def;
}

// 노트가 든 폴더(없으면 그 위 폴더)의 기록 설정. 가장 가까운 설정이 꺼짐이면 null(아래 폴더가 위 폴더 기록을 끌 수 있음).
// folders: [{id, parent_id, timeline_def}]. 노트 폴더 칸 세트 물려받기(note-props-model effectiveProps)와 같은 방향.
export function timelineDefOf(folderId, folders) {
  const byId = new Map((folders || []).map(f => [f.id, f]));
  const seen = new Set();
  for (let f = byId.get(folderId); f && !seen.has(f.id); f = byId.get(f.parent_id)) {
    seen.add(f.id);
    const d = f.timeline_def;
    if (d && typeof d === 'object') return d.on === true ? d : null;
  }
  return null;
}
// 그 폴더 자신의 설정(물려받기 없음) — 폴더 ⋯ [기록 켜기]/[기록 끄기] 판단.
export const ownTimelineOn = folder => folder?.timeline_def?.on === true;
// 고를 수 있는 아이콘(숨긴 것 뺌). 옛 기록 줄의 숨긴 열쇠는 markOf로 그대로 보인다.
export const liveMarks = def => (def?.marks || []).filter(m => !m.hidden);
export function markOf(def, key) {
  return (def?.marks || []).find(m => m.key === key) || {key, icon: '·', label: key};
}

// 오늘(서울) YYYY-MM-DD.
export const seoulDay = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
// 날짜 머리 '2026. 12. 14. (월)'(가상 사이트 C①과 같은 모양 + 요일).
export function dayHead(day) {
  const m = DAY_RE.exec(String(day || '')); if (!m) return '';
  const w = WEEK[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  return `${m[1]}. ${+m[2]}. ${+m[3]}. (${w})`;
}
// 'n일 전'·'오늘'·'어제'(한 문장 요약용).
export function daysAgo(day, today) {
  const a = DAY_RE.exec(String(day || '')), b = DAY_RE.exec(String(today || ''));
  if (!a || !b) return '';
  const n = Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  return n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전`;
}

// 휴지통 줄을 빼고 날짜 묶음(최신 날짜 위, 같은 날은 나중에 쓴 것 위).
export function groupByDay(rows) {
  const live = (rows || []).filter(r => r && !r.deleted_at && DAY_RE.test(String(r.day || '')));
  live.sort((x, y) => (x.day === y.day ? String(y.created_at || '').localeCompare(String(x.created_at || '')) : y.day.localeCompare(x.day)));
  const out = [];
  for (const r of live) { const last = out.at(-1); if (last && last.day === r.day) last.rows.push(r); else out.push({day: r.day, rows: [r]}); }
  return out;
}
// 한 문장 요약(늘 보임): '기록 n개 · 마지막 3일 전'. 기록이 없으면 '기록 없음'.
export function timelineSummary(rows, today) {
  const groups = groupByDay(rows), n = groups.reduce((s, g) => s + g.rows.length, 0);
  return n ? `기록 ${n}개 · 마지막 ${daysAgo(groups[0].day, today)}` : '기록 없음';
}
// 그 노트 첨부 중 사진(기록 사진은 이 첨부만 가리킴 — 서버 트리거와 같은 규칙).
export const notePhotoFiles = note => (Array.isArray(note?.attachments) ? note.attachments : [])
  .filter(f => f && PHOTO_ID_RE.test(String(f.drive_file_id || '')) && /^image\//i.test(String(f.mime_type || '')));

// 대표 사진 = 첨부의 맨 앞 사진. 다만 metadata.plant_cover_off(식물 기록 사진을 모두 삭제해 대표에서 뺀 번호, 요청 4942)에 든 것은 건너뛴다. 없으면 null(대표 없음).
export const coverOff = note => (Array.isArray(note?.metadata?.plant_cover_off) ? note.metadata.plant_cover_off : []);
export const plantCover = note => { const off = new Set(coverOff(note)); return notePhotoFiles(note).find(f => !off.has(f.drive_file_id)) || null; };

// 지금 보이는 사진 = 살아 있는 기록(rows)에 있는 사진 + also(판에서 막 더한 사진) + 대표 사진(첨부 맨 앞). 기록에서 뺀·휴지통 간 기록의 사진은 첨부(연결)에 남아 있어도 여기서 거른다(파일·연결은 지우지 않음).
// rows를 아직 못 불렀으면(undefined) 거르지 않는다. 순서: 기록 순서대로, 기록에 없는 대표 사진은 뒤.
export function livePhotoFiles(note, rows, also = []) {
  const files = notePhotoFiles(note); if (!Array.isArray(rows)) return files;
  const by = new Map(files.map(f => [f.drive_file_id, f])), order = [];
  for (const id of [...rows.flatMap(r => r.photo_files || []), ...also, plantCover(note)?.drive_file_id]) if (by.has(id) && !order.includes(id)) order.push(id);
  return order.map(id => by.get(id));
}

// 그 노트 첨부 중 영상(기록의 영상 조각이 가리킴).
export const noteVideoFiles = note => (Array.isArray(note?.attachments) ? note.attachments : [])
  .filter(f => f && PHOTO_ID_RE.test(String(f.drive_file_id || '')) && /^video\//i.test(String(f.mime_type || '')));

// 숫자 칸 글자 → 숫자('64.5', '1,200' 받음). 빈 칸 = null, 틀리면 NaN. 쉼표는 세 자리 끊기만 — '1,5'를 15로 읽지 않는다.
export function parseNum(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : NaN;
}

// [+ 기록]·고치기 시트 값 → 서버로 보낼 몸통. 틀리면 throw(화면 한 줄 안내 글).
// input: {day, marks: [key], nums: {key: 글자 또는 숫자}, memo, photos: [drive_file_id]}
//   pieces(있으면 memo·photos 대신): 글·사진·영상 조각(note-timeline-pieces.mjs) — 몸통에 pieces 칸이 더 생기고 memo·photo_files도 거기서 채운다.
// ctx: {today, def(폴더 기록 설정), photoIds(그 노트 첨부 사진 id 목록), videoIds(그 노트 첨부 영상 id 목록)}
export function entryBody(input, {today, def = null, photoIds = [], videoIds = []} = {}) {
  const day = String(input?.day || '');
  if (!DAY_RE.test(day) || !isRealDay(day)) throw new Error('날짜를 선택해 주세요.');
  if (day < '2000-01-01') throw new Error('날짜를 확인해 주세요.');
  if (today && day > today) throw new Error('오늘 뒤 날짜는 선택할 수 없어요.');
  const marks = [...new Set((input?.marks || []).map(String))];
  if (marks.length > MARKS_MAX || marks.some(k => !MARK_RE.test(k))) throw new Error(`표시는 ${MARKS_MAX}개까지예요.`);
  const numKeys = new Set((def?.marks || []).filter(m => m.num).map(m => m.key)), nums = {};
  for (const [k, v] of Object.entries(input?.nums || {})) {
    if (!marks.includes(k) || !numKeys.has(k)) continue; // 켜지 않은 아이콘 숫자는 버림
    const n = typeof v === 'number' ? v : parseNum(v);
    if (n === null) continue;
    if (!Number.isFinite(n) || Math.abs(n) > 1e9 || (n < 0 && markOf(def, k).unit === 'cm')) throw new Error(`${markOf(def, k).label} 숫자를 확인해 주세요.`);
    nums[k] = n;
  }
  if (Object.keys(nums).length > NUMS_MAX) throw new Error(`숫자는 ${NUMS_MAX}개까지예요.`);
  const pack = Array.isArray(input?.pieces) ? packPieces(input.pieces) : null, clips = pack ? piecesVideos(pack.pieces) : [];
  if (pack) input = {...input, memo: pack.memo, photos: pack.photo_files};
  const memoText = String(input?.memo ?? '').replace(/\r\n?/g, '\n').trim();
  if ([...memoText].length > MEMO_MAX) throw new Error(`글은 모두 합쳐 ${MEMO_MAX.toLocaleString('ko-KR')}자까지예요.`);
  if (CTRL_RE.test(memoText)) throw new Error('글에 쓸 수 없는 글자가 있어요.');
  const allowed = new Set(photoIds), photos = [...new Set((input?.photos || []).map(String))];
  if (photos.length > PHOTOS_MAX) throw new Error(`사진은 ${PHOTOS_MAX}장까지예요.`);
  if (photos.some(id => !PHOTO_ID_RE.test(id) || !allowed.has(id))) throw new Error('이 노트에 붙은 사진만 선택할 수 있어요.');
  if (clips.length > VIDEOS_MAX) throw new Error(`영상은 ${VIDEOS_MAX}개까지예요.`);
  if (pack?.pieces?.length > PIECES_MAX) throw new Error(`글·사진·영상은 모두 ${PIECES_MAX}개까지예요.`);
  if (clips.some(id => !videoIds.includes(id))) throw new Error('이 노트에 붙은 영상만 선택할 수 있어요.');
  if (!marks.length && !memoText && !photos.length && !clips.length) throw new Error('표시·글·사진·영상 중 하나는 넣어 주세요.');
  return {day, marks, nums, memo: memoText || null, photo_files: photos, ...(pack ? {pieces: pack.pieces} : {})};
}
// 기록 합치기: keep(남는 기록)에 others를 모은 시트 값(entryBody에 그대로 넣는다). 날짜는 keep의 날짜, 사진은 모두(keep 먼저, 그다음 날짜순).
// 조각(pieces)도 같은 차례로 잇는다: 사진마다 붙은 설명은 그 사진을 따라간다.
// 같은 날 기록은 아이콘·숫자를 합치고(숫자가 서로 다르면 남는 쪽 값 + 다른 값은 글로), 다른 날 기록의 아이콘·숫자·글은 '날짜 내용' 한 줄로 글에 남긴다
// — 다른 날 준 물이 이 날 준 물로 바뀌지 않는다.
export function mergeInput(keep, others, def = null) {
  const rows = [...(others || [])].sort((a, b) => (a.day === b.day ? String(a.created_at || '').localeCompare(String(b.created_at || '')) : a.day.localeCompare(b.day)));
  const marks = [...(keep.marks || [])], nums = {...(keep.nums || {})}, lines = keep.memo ? [keep.memo] : [], photos = [...(keep.photo_files || [])]; let pieces = piecesOf(keep);
  for (const r of rows) {
    const same = r.day === keep.day, left = [];
    for (const k of r.marks || []) {
      const n = r.nums?.[k], has = marks.includes(k);
      if (same && (!has || typeof n !== 'number' || typeof nums[k] !== 'number' || nums[k] === n)) { if (!has) marks.push(k); if (typeof n === 'number') nums[k] = n; } else left.push(k);
    }
    const head = entryLine({marks: left, nums: r.nums}, def), text = [head, r.memo].filter(Boolean).join(' · '), again = same && lines.includes(text);
    if (text && !again) lines.push(same ? text : `${dayHead(r.day)} ${text}`);
    photos.push(...(r.photo_files || []));
    const mine = piecesOf(r);
    pieces.push(...(again ? mine.filter(p => p.t !== 'text').map(({memo: _, ...p}) => p) : same ? prefixPieces(mine, head, ' · ') : text ? prefixPieces(prefixPieces(mine, head, ' · '), dayHead(r.day), ' ') : mine));
  }
  pieces = cleanPieces(pieces);
  return {day: keep.day, marks, nums, memo: lines.join('\n'), photos: [...new Set(photos)], pieces};
}
// 사진 → 날짜별 기록으로 나누기(식물 '사진 기록은 찍은 날로', 요청 4187). photos: [{id, day}](day = 찍은 날, 모르면 null → 오늘).
// picked = 사람이 직접 고른 날짜(있으면 모두 그 날). 돌려줌 {day(날짜 칸에 보일 날 = 가장 최근 날), groups: [{day, photos}] 최신 먼저, unknown(찍은 날 모르는 장수)}.
export function photoDays(photos, {today, picked = null} = {}) {
  const by = new Map(), list = photos || [];
  for (const p of list) { const day = picked || p.day || today; if (!by.has(day)) by.set(day, []); if (!by.get(day).includes(p.id)) by.get(day).push(p.id); }
  const groups = [...by].map(([day, ids]) => ({day, photos: ids})).sort((a, b) => b.day.localeCompare(a.day));
  return {day: picked || groups[0]?.day || today, groups, unknown: list.filter(p => !p.day).length};
}
// 사진이 든 새 기록(entryBody 결과)을 어디에 쓸지: 그 날짜에 기록이 있으면 {row(더할 기록), body(합친 값)}, 없거나 상한을 넘으면 {row: null, body}(새 기록).
// 그 날짜 기록에 이미 있는 사진은 빼고, 더할 것이 하나도 없으면 null. 사진이 없는 기록(물 한 번 더 등)은 늘 새 기록이다.
export function placeEntry(rows, body, def = null) {
  const clips = piecesVideos(body.pieces);
  if (!body.photo_files?.length && !clips.length) return {row: null, body};
  const same = groupByDay(rows).find(g => g.day === body.day)?.rows || []; if (!same.length) return {row: null, body};
  const has = r => (r.photo_files || []).some(id => body.photo_files.includes(id)), used = new Set(same.flatMap(r => [...(r.photo_files || []), ...piecesVideos(piecesOf(r))]));
  const row = same.find(has) || same.find(r => r.photo_files?.length || hasVideo(r)) || same[0], fresh = body.photo_files.filter(id => !used.has(id));
  const memo = body.memo && `\n${row.memo || ''}\n`.includes(`\n${body.memo}\n`) ? null : body.memo, marks = (body.marks || []).filter(k => !(row.marks || []).includes(k) || body.nums?.[k] !== row.nums?.[k]);
  if (!fresh.length && !clips.some(id => !used.has(id)) && !memo && !marks.length) return null;
  // 이미 든 사진·영상은 빼되, 거기 붙은 새 설명은 글로 남긴다. 같은 글이 이미 있으면 글·설명을 뺀다.
  const pieces = piecesOf(body).flatMap(p => (p.t === 'text' ? (memo ? [p] : []) : used.has(p.id) ? (memo && p.memo ? [{t: 'text', text: p.memo}] : []) : [memo ? p : {...p, memo: ''}]));
  const part = {...body, marks, ...packPieces(pieces)}, sum = mergeInput(row, [part], def), pack = packPieces(sum.pieces);
  if (pack.photo_files.length > PHOTOS_MAX || piecesVideos(sum.pieces).length > VIDEOS_MAX || sum.pieces.length > PIECES_MAX || sum.marks.length > MARKS_MAX || [...pack.memo || ''].length > MEMO_MAX) return {row: null, body: {...body, ...packPieces(pieces)}};
  return {row, body: {day: row.day, marks: sum.marks, nums: sum.nums, ...pack}};
}
function isRealDay(day) {
  const m = DAY_RE.exec(day); const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === day;
}
// 기록 덩어리 한 줄 글자(읽기 프로그램·메뉴 머리): '물 · 키 64cm · 코멘트 앞부분'.
export function entryLine(row, def) {
  const parts = (row?.marks || []).map(k => {
    const m = markOf(def, k), n = row?.nums?.[k];
    return `${m.label}${typeof n === 'number' ? ` ${n.toLocaleString('ko-KR', {maximumFractionDigits: 10})}${m.unit || ''}` : ''}`;
  });
  if (row?.memo) parts.push([...String(row.memo).split('\n')[0]].slice(0, 30).join(''));
  const clips = row?.pieces ? piecesVideos(piecesOf(row)).length : 0;
  if (!parts.length && row?.photo_files?.length) parts.push(`사진 ${row.photo_files.length}장`);
  if (clips) parts.push(`영상 ${clips}개`);
  return parts.join(' · ');
}
