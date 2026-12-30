// TG-방날짜묶기 4단계 (docs/design/tg-room-day-group.md): 텔레그램 지난 요약 화면(방·날 하나)의 순수 규칙.
// DOM·네트워크 없음. 글은 모두 바깥(Drive, 서버 AI)에서 온 것이라 화면이 글자로만 넣는다. 방 이름·아이디·소식 내용은 시험에 가짜 값만 쓴다.
import {messageUrl} from './forget-waiting-model.mjs';

// 요약 상자는 4줄까지 보이고 나머지는 접는다. 요약이 없는 날(결정 4)은 소식 제목을 4개까지 모아 보여 준다.
export const SUMMARY_SHOWN = 4;
export const TITLES_SHOWN = 4;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const clean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const text = v => (typeof v === 'string' ? clean(v) : '');

// 방·날 한 줄의 열쇠. 방 번호는 DB 검사(^[A-Za-z0-9_.:-]{1,100}$)로 '|'를 갖지 못한다.
export const rdKey = (room, day) => `${room}|${day}`;
export function splitRdKey(key) {
  const s = String(key ?? ''), i = s.lastIndexOf('|');
  return i > 0 && DAY.test(s.slice(i + 1)) ? {room:s.slice(0, i), day:s.slice(i + 1)} : null;
}

// app_feed_room_day_lines 한 줄 → 화면 줄. 모양이 틀리면 null(버린다).
export function lineOf(r) {
  if (!r || typeof r.room_key !== 'string' || !r.room_key || !DAY.test(String(r.day ?? ''))) return null;
  const n = v => Math.max(0, Number(v) || 0);
  return {
    room_key:r.room_key, room_label:text(r.room_label) || r.room_key, day:r.day, last_at:typeof r.last_at === 'string' ? r.last_at : '',
    item_count:n(r.item_count), raw_count:n(r.raw_count), headline:text(r.headline), part_count:n(r.part_count),
    chat_kind:['user', 'group', 'channel'].includes(r.chat_kind) ? r.chat_kind : null, chat_username:typeof r.chat_username === 'string' ? r.chat_username : null,
    folder_id:typeof r.folder_id === 'string' ? r.folder_id : null, archived_at:r.archived_at || null, day_hidden_at:r.day_hidden_at || null,
  };
}



// app_feed_room_days.parts → 묶음마다 {first_at, headline, lines, open_ref}를 시각 순으로 이어 붙인다(설계 3.2절).
// headline = 가장 이른 글 있는 묶음의 것, open_ref = 가장 이른 묶음 중 있는 것.
// TG-1시간수집: 묶음 이름(batch)이 CUMULATIVE_PREFIX로 시작하면 서버가 그때까지 모인 소식 전체로 다시 쓴 그날 요약이다.
// 그런 묶음이 있으면 저장 순서(배열 순서)로 가장 나중의 것 하나와, 그 뒤에 더해진 보통 묶음만 쓴다(앞의 묶음은 그 요약에 이미 들어 있다).
export const CUMULATIVE_PREFIX = 'c-';
export function mergeParts(parts) {
  const all = (Array.isArray(parts) ? parts : []).filter(p => p && typeof p === 'object' && !Array.isArray(p));
  let from = 0;
  all.forEach((p, i) => { if (typeof p.batch === 'string' && p.batch.startsWith(CUMULATIVE_PREFIX)) from = i; });
  const openRef = all.map(p => typeof p.open_ref === 'string' ? {first_at:typeof p.first_at === 'string' ? p.first_at : '', ref:p.open_ref} : null)
    .filter(p => p?.ref).sort((a, b) => a.first_at.localeCompare(b.first_at))[0]?.ref || '';
  const list = all.slice(from).map(p => ({
    first_at:typeof p.first_at === 'string' ? p.first_at : '', headline:text(p.headline),
    lines:(Array.isArray(p.lines) ? p.lines : []).map(text).filter(Boolean),
  })).filter(p => p.lines.length || p.headline).sort((a, b) => a.first_at.localeCompare(b.first_at));
  return {headline:list.find(p => p.headline)?.headline || '', lines:list.flatMap(p => p.lines), openRef};
}
// 방 상세의 요약 상자 재료. kind: 'ai'(AI가 쓴 요약) | 'titles'(요약이 없는 날: 소식 제목 모음, 결정 4) | 'none'.
// partsKnown=false(요약 표를 읽지 못함)면 제목 모음이어도 "AI 요약 이전 날" 표시를 하지 않는다(old=false).
export function daySummary(parts, items, {partsKnown = true, edit = null} = {}) {
  const m = mergeParts(parts);
  // 고친 줄이 있으면 AI 줄 대신 그것을 보여 준다(AI 줄은 서버에 그대로 있다). edited=true면 화면이 '고침'을 붙인다.
  if (edit?.lines?.length) return {kind:'ai', old:false, edited:true, lines:edit.lines, shown:edit.lines.slice(0, SUMMARY_SHOWN), rest:edit.lines.slice(SUMMARY_SHOWN), openRef:m.openRef};
  if (m.lines.length) return {kind:'ai', old:false, edited:false, lines:m.lines, shown:m.lines.slice(0, SUMMARY_SHOWN), rest:m.lines.slice(SUMMARY_SHOWN), openRef:m.openRef};
  const titles = [];
  for (const r of items || []) { const t = clean(r?.title) || clean(r?.summary); if (t && !titles.includes(t)) titles.push(t); }
  if (!titles.length) return {kind:'none', old:false, lines:[], shown:[], rest:[], openRef:m.openRef};
  return {kind:'titles', old:partsKnown, lines:titles.slice(0, TITLES_SHOWN), shown:titles.slice(0, TITLES_SHOWN), rest:[], openRef:m.openRef};
}

// ---------- [텔레그램에서 열기] (설계 6.3절). 링크는 화면에서 만든다. 통과하지 못하면 방 이름 복사로 물러난다.
export const USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
const ROOM_NUMBER = /^-?\d{1,20}$/;
export const COPY_NOTE = '방 이름을 복사했어요. 텔레그램 첫 화면에서 검색 칸에 붙여 넣으세요.';
export const OPEN_APP_URL = 'tg://';
// {kind:'link', url, how:'name'|'number'} 또는 {kind:'copy', url:OPEN_APP_URL}. 순서: 방 주소(@아이디) → 번호 링크 → 앱 첫 화면 + 방 이름 복사.
export function openTarget({room_key, chat_username, open_ref} = {}) {
  const name = String(chat_username ?? '').replace(/^@/, '');
  if (USERNAME.test(name)) return {kind:'link', url:`https://t.me/${name}`, how:'name'};
  const key = String(room_key ?? '');
  if (!ROOM_NUMBER.test(key)) return {kind:'copy', url:OPEN_APP_URL};
  const super_ = /^-100(\d{1,15})$/.exec(key);
  if (super_) {
    const at = messageUrl(key, open_ref);
    return at ? {kind:'link', url:at, how:'number'} : {kind:'link', url:`tg://openmessage?chat_id=${super_[1]}`, how:'number'};
  }
  if (key.startsWith('-')) return {kind:'link', url:`tg://openmessage?chat_id=${key.slice(1)}`, how:'number'};
  return {kind:'link', url:`tg://openmessage?user_id=${key}`, how:'number'};
}


// ---------- TG-요약고치기 (docs/design/tg-summary-edit.md): 사용자가 손으로 고친 요약은 AI 값과 따로 서버에 있다(app_feed_summary_edits).
// 화면은 AI 값 위에 고친 값을 입혀 보여 줄 뿐이고 AI 값은 지우지 않는다. [AI 원래 요약으로]는 고친 값을 비워 AI 값이 다시 보이게 한다.
export const SUMEDIT = Object.freeze({SUMMARY_MAX:400, HEADLINE_MAX:60, LINES_MAX:12, LINE_MAX:150});
export const SUMEDIT_TEXT = Object.freeze({
  done:'요약을 수정했어요.', reset:'AI가 쓴 요약으로 되돌렸어요.', noop:'바뀐 곳이 없어요.',
  EMPTY:'요약을 적어 주세요.', LONG_SUMMARY:`요약은 ${SUMEDIT.SUMMARY_MAX}자까지예요.`, LONG_HEADLINE:`한 줄은 ${SUMEDIT.HEADLINE_MAX}자까지예요.`,
  MANY:`요약은 ${SUMEDIT.LINES_MAX}줄까지예요.`, LONG_LINE:`한 줄은 ${SUMEDIT.LINE_MAX}자까지예요.`,
  GONE:'이 요약이 그사이 사라졌어요. 목록을 다시 불러왔어요.', REFUSED:'저장하지 못했어요. 아무것도 바뀌지 않았어요.', UNAVAILABLE:'요약 수정이 아직 준비되지 않았어요. 아무것도 바뀌지 않았어요.',
  UNKNOWN:'저장했는지 확인하지 못했어요. 목록을 다시 불러왔어요.',
});
export const itemTarget = id => `item:${id}`;
export const dayTarget = (room, day) => `day:${room}|${day}`;
const oneLine = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
// 서버가 돌려준 고친 값 한 벌 → 화면이 쓰는 꼴({summary?, headline?, lines?}). 모양이 틀린 칸은 버린다. headline은 빈 글도 "고쳐서 비운 것"이라 남긴다.
export function cleanEditVals(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  if (typeof v.summary === 'string' && oneLine(v.summary)) out.summary = oneLine(v.summary);
  if (typeof v.headline === 'string') out.headline = oneLine(v.headline);
  if (Array.isArray(v.lines)) { const lines = v.lines.map(x => (typeof x === 'string' ? oneLine(x) : '')).filter(Boolean); if (lines.length) out.lines = lines; }
  return out;
}
// 읽기 함수가 돌려준 줄 [{target, vals}] → Map(target → 고친 값). 값이 하나도 없는 줄은 뺀다.
export function editMap(rows) {
  const map = new Map();
  for (const r of rows || []) {
    const t = typeof r?.target === 'string' ? r.target : '', vals = cleanEditVals(r?.vals);
    if (/^(item:[0-9a-f-]{36}|day:[A-Za-z0-9_.:-]{1,100}\|\d{4}-\d{2}-\d{2})$/.test(t) && Object.keys(vals).length) map.set(t, vals);
  }
  return map;
}
// 소식 한 줄의 요약: 고친 값이 있으면 그것, 없으면 AI가 쓴 summary.
export const itemSummary = (r, edits) => edits?.get?.(itemTarget(r?.id))?.summary ?? r?.summary ?? '';
export const isItemEdited = (r, edits) => edits?.get?.(itemTarget(r?.id))?.summary !== undefined;
// 목록 줄: 고친 한 줄(headline)이 있으면 그것을 입힌다(빈 글로 고친 것도 그대로: 소식 제목 모음으로 물러난다).
export function applyLineEdit(line, edits) {
  const e = edits?.get?.(dayTarget(line?.room_key, line?.day));
  return e && e.headline !== undefined ? {...line, headline:e.headline} : line;
}
export const dayEdit = (edits, room, day) => edits?.get?.(dayTarget(room, day)) || null;

// 소식 한 줄 입력 → {ok, value} | {ok:false, error}. 줄바꿈은 띄어쓰기로.
export function cleanSummaryInput(value) {
  const v = oneLine(value);
  if (!v) return {ok:false, error:'EMPTY'};
  return [...v].length > SUMEDIT.SUMMARY_MAX ? {ok:false, error:'LONG_SUMMARY'} : {ok:true, value:v};
}
// 그날 요약 입력: headline(목록에 보이는 한 줄) + 줄 모음(글 상자의 한 줄 = 요약 한 줄). → {ok, headline, lines} | {ok:false, error}
export function cleanDayInput({headline = '', text = ''} = {}) {
  const h = oneLine(headline);
  if ([...h].length > SUMEDIT.HEADLINE_MAX) return {ok:false, error:'LONG_HEADLINE'};
  const lines = String(text ?? '').split(/\r?\n/).map(oneLine).filter(Boolean);
  if (!lines.length) return {ok:false, error:'EMPTY'};
  if (lines.length > SUMEDIT.LINES_MAX) return {ok:false, error:'MANY'};
  if (lines.some(l => [...l].length > SUMEDIT.LINE_MAX)) return {ok:false, error:'LONG_LINE'};
  return {ok:true, headline:h, lines};
}
// 지금 보이는 값({headline, lines})과 입력을 견줘 바뀐 칸만 담은 patch를 만든다. 바뀐 곳이 없으면 {}.
export function dayPatch(current, input) {
  const patch = {};
  if (input.headline !== oneLine(current?.headline)) patch.headline = input.headline;
  const cur = (current?.lines || []).map(oneLine).filter(Boolean);
  if (cur.length !== input.lines.length || cur.some((l, i) => l !== input.lines[i])) patch.lines = input.lines;
  return patch;
}
// 서버가 거절한 이유 코드 → 화면 글.
export const sumEditErrorText = code => SUMEDIT_TEXT[code] || SUMEDIT_TEXT.REFUSED;
// 요약 상자 줄 모음의 글 상자용 글(한 줄 = 요약 한 줄).
export const linesToText = lines => (lines || []).join('\n');

// TG-원문폰배치: 폰에서 원문 메시지를 6줄까지만 보이고 [더보기]로 펼친다. 실제로 잘렸는지는 화면이 그린 뒤 높이로 다시 본다.
// 여기서는 "접기 후보"만 고른다 — 글 줄이 6줄을 넘거나, 폴드 접힘 폭(한 줄 약 22자)으로 셈한 줄 수가 6줄을 넘는 글.
export const RAW_FOLD_LINES = 6;
export const RAW_FOLD_CHARS = 22;
export function rawFoldable(text, {lines = RAW_FOLD_LINES, perLine = RAW_FOLD_CHARS} = {}) {
  const parts = String(text ?? '').split('\n');
  if (parts.length > lines) return true;
  let n = 0;
  for (const p of parts) { n += Math.max(1, Math.ceil([...p].length / perLine)); if (n > lines) return true; }
  return false;
}
// 펼친 메시지 열쇠: 소식 ID + 원문 줄 순서. 펼친 상태는 화면 상태(메모리)에만 둔다.
export const rawMoreKey = (rowId, index) => `${rowId}:${index}`;
