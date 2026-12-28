// CALL-개인통화함 3단계 (docs/design/call-personal.md): this file is also the ONLY place of the app that names the personal call
// table app_call_personal (personal and 애매 calls; owner RLS, select + hidden_at / raw_text clear / updated_at only) and the move
// function app_call_move. The work reads above (readFeed, readDays, readRaw, patchItem) never touch that table.
// CALL-통화메뉴·TG-소식메뉴 4단계: reads and owner writes of app_feed_items / app_feed_days (migration 20261024140000_call_tg_feed)
// for the 통화 (call-feed.js) and 텔레그램 소식 (telegram-feed.js) screens. Plain owner-RLS REST with the signed-in token, no RPC and
// no Edge: the table's one policy (private.app_is_workspace_owner) and its column grants decide. The signed-in owner may only
// change pinned_at, hidden_at, raw_text (clear only — the guard trigger refuses any other value), organization_id, project_id
// and updated_at; there is no insert or delete. Rows come in through collector-feed only.
// TG-방날짜묶기: a telegram item's 삭제/되살리기 goes through the DB function app_feed_set_state; 삭제 is hidden_at (the 휴지통), never emptied by itself.
import {readRecordPages, LIGHT_PAGE} from './basket-link-records.js';
import {readPages} from './page-reads.mjs';
import {myOrganizationIds} from './my-organizations.js';
import {addDays, kstDay} from './feed-model.mjs';
import {callAiAssist} from './basket-ai-summary.js';
import {word} from './brand/brand.mjs';

const encode = encodeURIComponent;
const ctx = rt => rt?.context?.read?.() || {};
export const workspaceOf = rt => { const id = ctx(rt)?.workspace?.id; if (!id) throw Error('업무 공간을 확인할 수 없어요.'); return id; };
export const scopeOf = rt => { const c = ctx(rt); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };

// raw_text is read only for the one row shown (it may be up to 200 KB).
export const ITEM_FIELDS = 'id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,points,counterpart,counterpart_basis,speaker_split,raw_count,organization_id,project_id,drive_url,pinned_at,hidden_at,created_at,updated_at';
// The list keeps the last 120 days, read to the end in pages of PAGE rows; older ones stay in the table and in Drive.
export const LIST_DAYS = 120;
const PAGE = 500;
// 주요 인물 '지난 기록'에 쓰는 텔레그램 줄: 글이 많은 표라 필요한 칸만, 최근 TELEGRAM_MAX줄까지 읽는다(넘으면 화면이 어느 날부터 봤는지 알린다).
export const TELEGRAM_MAX = 4000;
export const TELEGRAM_FIELDS = 'id,workspace_id,source,day,occurred_at,room_key,room_label,title,summary,hidden_at';
export const LIST_MAX = 600;

// size: 가벼운 칸만 읽을 때 한 쪽의 줄 수(서버가 한 번에 주는 최대는 1000).
export async function readFeed(source, rt = window.KPTURuntime, today = kstDay(), {fields = ITEM_FIELDS, max = Infinity, days = LIST_DAYS, size = PAGE} = {}) {
  const ws = workspaceOf(rt), from = addDays(today, -days);
  const rows = await readPages(offset => rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.${encode(source)}&hidden_at=is.null&day=gte.${from}&select=${fields}&order=day.desc,occurred_at.desc,id.desc&limit=${size}&offset=${offset}`), {size, max, key:`feed:${source}:${size}:${days}`});
  return rows.filter(r => r?.id && r.workspace_id === ws && r.source === source);
}
// ---------- 필요한 방·날과 이름만 읽기(CC151-B: 조직 화면이 120일 소식을 다 받아 화면에서 거르던 것을 대신한다)
// 주소 한 줄이 너무 길어지지 않게(서버 앞단이 한 줄 8KB쯤에서 거절) 조건을 이만큼씩 나눈다.
const FILTER_MAX = 4000;
const quoted = v => `"${String(v).replace(/["\\]/g, '\\$&')}"`;
export function filterChunks(parts, max = FILTER_MAX) {
  const out = []; let cur = [], len = 0;
  for (const part of parts) {
    const n = encode(part).length + 3;
    if (cur.length && len + n > max) { out.push(cur); cur = []; len = 0; }
    cur.push(part); len += n;
  }
  if (cur.length) out.push(cur);
  return out;
}
// 방·날 짝([{room_key, day}]) → or=(…)에 넣을 조각. 방 목록과 날 목록을 따로 걸면 안 고른 날의 글까지 오므로 방마다 그 방의 날만 건다.
export function roomDayFilters(pairs) {
  const byRoom = new Map(), out = [];
  for (const {room_key, day} of pairs || []) byRoom.set(room_key, (byRoom.get(room_key) || new Set()).add(day));
  for (const [room, days] of byRoom) { const list = [...days]; for (let i = 0; i < list.length; i += 120) out.push(`and(room_key.eq.${quoted(room)},day.in.(${list.slice(i, i + 120).join(',')}))`); }
  return out;
}
// 찾을 이름(공백·점을 뺀 글자) → 제목·요약에 그 글자들이 차례로 든 소식. 화면의 이름 찾기(띄어쓰기·대소문자 무시)보다 넓게 받아 화면이 같은 규칙으로 다시 거른다.
export function nameFilters(needles) {
  const out = [];
  for (const n of new Set(needles || [])) {
    const chars = [...String(n)].filter(c => /[\p{L}\p{N}]/u.test(c)); if (!chars.length) return null; // 글자가 없는 이름은 서버에서 고를 수 없다
    for (const col of ['title', 'summary']) out.push(`${col}.ilike.${quoted(`*${chars.join('*')}*`)}`);
  }
  return out;
}
// 그 방·날의 소식 전부 + 최근 LIST_DAYS일 가운데 제목·요약에 이름이 든 소식. readFeed('telegram')과 같은 칸·같은 차례, 겹친 줄은 한 번.
// 이름이 너무 많아 요청이 여러 번으로 나뉘면(NAME_CHUNKS 넘음) null — 부르는 쪽이 예전처럼 다 읽는다.
const NAME_CHUNKS = 3;
export async function readTelegramAbout({pairs = null, needles = null}, rt = window.KPTURuntime, today = kstDay()) {
  const ws = workspaceOf(rt), base = `/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&hidden_at=is.null&day=gte.${addDays(today, -LIST_DAYS)}&select=${TELEGRAM_FIELDS}&order=day.desc,occurred_at.desc,id.desc`;
  const names = needles ? nameFilters(needles) : [];
  if (!names) return null;
  const nameChunks = filterChunks(names); if (nameChunks.length > NAME_CHUNKS) return null;
  const chunks = [...filterChunks(roomDayFilters(pairs)), ...nameChunks];
  const pages = await Promise.all(chunks.map(list => readRecordPages(`${base}&or=${encode(`(${list.join(',')})`)}`, rt, {size:LIGHT_PAGE})));
  return mergeFeed(pages, ws);
}
// 여러 읽기의 소식을 한 목록으로(겹친 줄 한 번, 최근 먼저).
export function mergeFeed(pages, ws) {
  const byId = new Map(pages.flat().filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram').map(r => [r.id, r]));
  const later = (a, b) => (a < b ? 1 : a > b ? -1 : 0);
  return [...byId.values()].sort((a, b) => later(String(a.day), String(b.day)) || later(Date.parse(a.occurred_at) || 0, Date.parse(b.occurred_at) || 0) || later(a.id, b.id));
}
export async function readDays(source, rt = window.KPTURuntime, today = kstDay()) {
  const ws = workspaceOf(rt);
  return readRecordPages(`/rest/v1/app_feed_days?workspace_id=eq.${encode(ws)}&source=eq.${encode(source)}&day=gte.${addDays(today, -6)}&select=day,source,total_count,kept_count,room_count,personal_count,unsure_count,failed_count&order=day.desc`, rt);
}
// The stored copy of one row: {raw_text, speaker_split, drive_url} or null when the row is gone.
export async function readRaw(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await rt.api(`/rest/v1/app_feed_items?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=id,raw_text,speaker_split,drive_url&limit=1`);
  return Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
}
// One owner change (only the columns the grant allows). Returns the saved row, or null when it is gone.
const ALLOWED = new Set(['pinned_at', 'hidden_at', 'raw_text', 'organization_id', 'project_id']);
export async function patchItem(id, changes, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), body = {};
  for (const [k, v] of Object.entries(changes || {})) { if (!ALLOWED.has(k)) throw Error('바꿀 수 없는 칸이에요.'); body[k] = v; }
  if (Object.hasOwn(body, 'raw_text') && body.raw_text !== null) throw Error('전문은 비우기만 할 수 있어요.');
  body.updated_at = new Date().toISOString();
  const rows = await rt.api(`/rest/v1/app_feed_items?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=${ITEM_FIELDS}`, {method:'PATCH', prefer:'return=representation', body});
  return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
}
export const setPinned = (id, on, rt) => patchItem(id, {pinned_at:on ? new Date().toISOString() : null}, rt);
export const setHidden = (id, on, rt) => patchItem(id, {hidden_at:on ? new Date().toISOString() : null}, rt);

// ---------- 텔레그램 소식 (TG-방날짜묶기 4단계): 방·날 한 줄 목록과 방 상세. 읽기는 DB 함수 app_feed_room_day_lines(소유자 RLS 그대로)와
// 소유자 읽기 표(app_feed_items·app_feed_room_days). 소식 한 줄의 삭제·되살리기는 DB 함수 app_feed_set_state(주인만, 텔레그램 줄만)로 하며
// 삭제(hidden_at)는 휴지통이고 자동으로 비우지 않는다. Drive 원문은 건드리지 않는다.
// 이 날 범위의 방·날 줄. 한 번에 7일씩 나눠 부른다(chunks: [[from,to],...]).
export async function readRoomDayLines(chunks, rt = window.KPTURuntime) {
  const pages = await Promise.all(chunks.map(async ([from, to]) => {
    const data = await rt.api('/rest/v1/rpc/app_feed_room_day_lines', {method:'POST', body:{p_from:from, p_to:to}, singleFlight:false, readOnly:true});
    if (!Array.isArray(data)) throw Error('목록을 확인하지 못했어요.');
    return data;
  }));
  return pages.flat();
}
// 그 방·날의 지우지 않은 소식(시간 순)과 요약 묶음. parts는 읽지 못하면 null(화면이 소식 제목 모음으로 물러난다).
export async function readRoomDay(room, day, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), at = `workspace_id=eq.${encode(ws)}&room_key=eq.${encode(room)}&day=eq.${encode(day)}`;
  const [items, days] = await Promise.all([
    rt.api(`/rest/v1/app_feed_items?${at}&source=eq.telegram&hidden_at=is.null&select=${ITEM_FIELDS}&order=occurred_at.asc,id.asc&limit=200`),
    rt.api(`/rest/v1/app_feed_room_days?${at}&select=parts&limit=1`).catch(() => null),
  ]);
  if (!Array.isArray(items)) throw Error('목록을 확인하지 못했어요.');
  return {items:items.filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram'), parts:Array.isArray(days) ? (days[0]?.parts ?? []) : null};
}
// 한 방의 여러 날을 두 요청으로(방 상세 — CC149: 전에는 날마다 두 번씩 물어 방 하나를 열 때 요청이 서른 개였다). 돌려줌 Map(날 → 위와 같은 모양).
// 한 번에 받는 한도(1000줄)를 채웠으면 뒤쪽 날이 잘렸을 수 있으므로 날마다 읽는 길로 물러난다.
const DAYS_MAX = 1000;
export async function readRoomDays(room, days, rt = window.KPTURuntime) {
  const one = async list => new Map(await Promise.all(list.map(async day => [day, await readRoomDay(room, day, rt)])));
  if (days.length < 2) return one(days);
  const ws = workspaceOf(rt), at = `workspace_id=eq.${encode(ws)}&room_key=eq.${encode(room)}&day=in.(${days.map(encode).join(',')})`;
  const [items, parts] = await Promise.all([
    rt.api(`/rest/v1/app_feed_items?${at}&source=eq.telegram&hidden_at=is.null&select=${ITEM_FIELDS}&order=occurred_at.asc,id.asc&limit=${DAYS_MAX}`),
    rt.api(`/rest/v1/app_feed_room_days?${at}&select=day,parts`).catch(() => null),
  ]);
  if (!Array.isArray(items)) throw Error('목록을 확인하지 못했어요.');
  if (items.length >= DAYS_MAX) return one(days);
  const mine = items.filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram');
  return new Map(days.map(day => [day, {items:mine.filter(r => r.day === day).slice(0, 200), parts:Array.isArray(parts) ? (parts.find(p => p?.day === day)?.parts ?? []) : null}]));
}
// S67-45 방 상세 찾기: 그 방의 지우지 않은 소식 가운데 원문·요약·제목에 글자가 든 것(최근 먼저, limit개). filter는 tg-room-view-model.mjs roomFindFilter.
// 읽기는 소유자 읽기 표(RLS) 그대로이고 새 서버 함수는 없다. from = 불러올 수 있는 가장 옛 날(그보다 옛 소식은 방 상세에 펼칠 수 없음).
export async function readRoomFind(room, filter, from, limit = 20, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&room_key=eq.${encode(room)}&hidden_at=is.null&day=gte.${encode(from)}&or=${encode(filter)}&select=id,workspace_id,source,day,occurred_at,room_key,title,summary,raw_text&order=occurred_at.desc,id.desc&limit=${Number(limit) || 20}`);
  if (!Array.isArray(rows)) throw Error('찾지 못했어요.');
  return rows.filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram' && r.room_key === room && r.day >= from);
}
// 요약이 없는 날의 소식 제목 재료(방·날 줄 글이 빈 날만). days: 날짜 배열(14개씩 나눠 부름).
export async function readTitleRows(days, rt = window.KPTURuntime) {
  // TG-불러오기속도: 14일 묶음마다 한 번(500줄까지)씩, 묶음끼리는 함께 부른다.
  const ws = workspaceOf(rt), parts = [];
  for (let i = 0; i < days.length; i += 14) parts.push(days.slice(i, i + 14));
  const pages = await Promise.all(parts.map(async part => {
    const page = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&hidden_at=is.null&day=in.(${part.map(encode).join(',')})&select=room_key,day,title,summary,occurred_at&order=day.desc,occurred_at.asc&limit=500`, {singleFlight:false});
    if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
    return page;
  }));
  return pages.flat();
}
// TG-요청강조: 방·날 줄의 회색 꼬리표(담당조직·일정) 재료. 지우지 않은 소식의 방·날·조직·제목·요약만(원문 없음), 600줄까지.
export async function readLineMarks(from, to, rt = window.KPTURuntime) {
  // TG-불러오기속도: 100줄씩 차례로 여러 번 부르던 것을 한 번에(같은 600줄 한도).
  const ws = workspaceOf(rt);
  const page = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&hidden_at=is.null&day=gte.${encode(from)}&day=lte.${encode(to)}&select=room_key,day,organization_id,title,summary&order=day.desc,occurred_at.asc,id.asc&limit=${LIST_MAX}`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  return page;
}
export async function readPinnedItems(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const page = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&pinned_at=not.is.null&hidden_at=is.null&select=${ITEM_FIELDS}&order=pinned_at.desc,id.desc&limit=50`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  return page.filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram');
}
// 휴지통: 지운 소식(날짜 제한 없이 최근 200줄).
export async function readTrashedItems(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const page = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&hidden_at=not.is.null&select=${ITEM_FIELDS}&order=day.desc,occurred_at.desc,id.desc&limit=200`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  return page.filter(r => r?.id && r.workspace_id === ws && r.source === 'telegram');
}
// 소식 한 줄의 삭제('trashed')·되살리기('active'). {ok:true, hidden_at} 또는 {ok:false, error: GONE | UNAVAILABLE | REFUSED | UNKNOWN}.
export async function setFeedState(id, state, rt = window.KPTURuntime) {
  if (state !== 'active' && state !== 'trashed') return {ok:false, error:'REFUSED'};
  let data;
  try { data = await rt.api('/rest/v1/rpc/app_feed_set_state', {method:'POST', body:{p_id:id, p_state:state}, singleFlight:false}); }
  catch (error) {
    const status = Number(error?.status) || 0, text = String(error?.message || '');
    if (/FEED_NOT_FOUND/.test(text)) return {ok:false, error:'GONE'};
    if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return {ok:false, error:'UNAVAILABLE'};
    return {ok:false, error:status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN'};
  }
  if (data && typeof data === 'object' && data.ok === true) return {ok:true, hidden_at:data.hidden_at ?? null};
  return {ok:false, error:'UNKNOWN'};
}

// ---------- TG-방날짜묶기 4-나: 폴더·보관·날 삭제. 새 표 3개는 소유자 읽기만, 쓰기는 DB 함수(TGDG_* 오류 코드)로만 한다.
export async function readFeedFolders(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await readRecordPages(`/rest/v1/app_feed_folders?workspace_id=eq.${encode(ws)}&select=id,name,sort_order&order=sort_order.asc,name.asc`, rt);
  return rows.filter(f => f?.id && typeof f.name === 'string');
}
// TG-방고정: pinned_at = 고정한 시각(고정 순서). 칸이 아직 없으면(DB 20261030060000 적용 전) 고정 없이 읽고 pinReady=false(화면이 [고정]을 감춘다).
// 돌려주는 값 {rooms: Map(room_key → {room_label, folder_id, archived_at, pinned_at, chat_kind, news_at}), pinReady, newsReady}.
// NEWS-모두에게열기 ③: chat_kind(1:1·그룹·채널)·news_at(뉴스방으로 정한 시각)은 따로 읽는다 — 칸이 없거나 못 읽으면 newsReady=false(화면이 [뉴스방으로]를 감춘다).
export async function readFeedRooms(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), path = cols => `/rest/v1/app_feed_rooms?workspace_id=eq.${encode(ws)}&select=${cols}&order=room_key.asc`;
  let rows, pinReady = true, news = null;
  // TG-불러오기속도: 칸이 다 있으면 한 번에 읽는다(두 번 차례로 읽던 것). 칸이 없을 때만 예전처럼 나눠 읽는다.
  try { rows = await readRecordPages(path('room_key,room_label,folder_id,archived_at,pinned_at,chat_kind,news_at'), rt); news = new Map(rows.filter(r => r?.room_key).map(r => [r.room_key, r])); }
  catch {
    try { rows = await readRecordPages(path('room_key,room_label,folder_id,archived_at,pinned_at'), rt); }
    catch { pinReady = false; rows = await readRecordPages(path('room_key,room_label,folder_id,archived_at'), rt); }
    try { news = new Map((await readRecordPages(path('room_key,chat_kind,news_at'), rt)).filter(r => r?.room_key).map(r => [r.room_key, r])); } catch { news = null; }
  }
  const rooms = new Map(rows.filter(r => r?.room_key).map(r => [r.room_key, {room_label:r.room_label || '', folder_id:r.folder_id || null, archived_at:r.archived_at || null, pinned_at:(pinReady && r.pinned_at) || null,
    chat_kind:news?.get(r.room_key)?.chat_kind || null, news_at:news?.get(r.room_key)?.news_at || null}]));
  return {rooms, pinReady, newsReady:!!news};
}
// TG-방고정: 고정한 방이 불러온 기간에 줄이 없을 때, 그 방의 가장 최근 날(지우지 않은 소식) 한 줄을 따로 읽는다. 없으면 null.
export async function readRoomLatestLine(roomKey, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const page = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${encode(ws)}&source=eq.telegram&room_key=eq.${encode(roomKey)}&hidden_at=is.null&select=day&order=day.desc&limit=1`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  const day = page[0]?.day; if (!day) return null;
  return (await readRoomDayLines([[day, day]], rt)).find(r => r?.room_key === roomKey && r.day === day) || null;
}
// 지운 날(휴지통): {room_key, day, hidden_at}, 날짜 제한 없이 최근 200줄.
export async function readTrashedDays(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const page = await rt.api(`/rest/v1/app_feed_room_days?workspace_id=eq.${encode(ws)}&hidden_at=not.is.null&select=room_key,day,hidden_at&order=day.desc,room_key.asc&limit=200`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  return page.filter(r => r?.room_key && r.day);
}
const TGDG = [[/TGDG_FOLDER_NAME_TAKEN/, 'TAKEN'], [/TGDG_FOLDER_LIMIT/, 'LIMIT'], [/TGDG_FOLDER_NAME|TGDG_ARGS/, 'INVALID'], [/TGDG_NOT_FOUND|TGDG_NO_ROOM/, 'GONE'],
  [/TGNEWS_KIND/, 'NEWS_KIND'], [/TGNEWS_FAMILY/, 'NEWS_FAMILY'], [/OPERATOR_FEATURE_REQUIRED/, 'REFUSED'], [/TGPIN_ARCHIVED/, 'ARCHIVED'], [/TGPIN_LIMIT/, 'PIN_LIMIT'], [/TGSE_NOT_FOUND/, 'GONE'], [/TGSE_(SUMMARY|HEADLINE|LINES|ARGS|FIELD|PATCH|RESET)/, 'INVALID']];
function tgdgError(error) {
  const status = Number(error?.status) || 0, text = String(error?.message || '') + ' ' + String(error?.code || '');
  for (const [re, code] of TGDG) if (re.test(text)) return code;
  if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return 'UNAVAILABLE';
  return status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN';
}
async function tgdg(name, body, rt) {
  try {
    const data = await rt.api(`/rest/v1/rpc/${name}`, {method:'POST', body, singleFlight:false});
    return data && typeof data === 'object' && data.ok === true ? {...data, ok:true} : {ok:false, error:'UNKNOWN'};
  } catch (error) { return {ok:false, error:tgdgError(error)}; }
}
// 방의 폴더와 보관을 통째로 정한다(folder: 폴더 ID 또는 null, archived: true/false). 돌려주는 값 {ok, folder_id, archived} 또는 {ok:false, error}.
export const setRoom = (roomKey, folder, archived, rt = window.KPTURuntime) => tgdg('app_feed_room_set', {p_room_key:roomKey, p_folder:folder || null, p_archived:!!archived}, rt);
// TG-방고정: 방 고정(true)·풀기(false). DB 함수 app_feed_room_pin(소유자·텔레그램 허용 작업공간만, 보관한 방 거절, 20곳까지). 돌려주는 값 {ok, changed, pinned_at} 또는 {ok:false, error}.
export const setRoomPin = (roomKey, pinned, rt = window.KPTURuntime) => tgdg('app_feed_room_pin', {p_room_key:roomKey, p_pinned:!!pinned}, rt);
// NEWS-모두에게열기: 방을 뉴스방으로(true)·뉴스방에서 빼기(false). DB 함수 app_feed_room_news(텔레그램 허용 작업공간 주인만 — 서버 판정, 1:1·가족 방 거절).
// 뉴스방 글에서는 기사 주소만 공용 News로 간다(글·방 이름·보낸 사람은 가지 않음). 빼도 이미 들어간 기사는 남는다. 돌려주는 값 {ok, changed, news_at} 또는 {ok:false, error}.
export const setRoomNews = (roomKey, on, rt = window.KPTURuntime) => tgdg('app_feed_room_news', {p_room_key:roomKey, p_on:!!on}, rt);
// 그날 그 줄만 삭제('trashed')·되살리기('active').
export const setRoomDay = (roomKey, day, state, rt = window.KPTURuntime) => tgdg('app_feed_room_day_set', {p_room_key:roomKey, p_day:day, p_state:state}, rt);
// TG-안본것: 방·날을 열면 '봤음' 시각을 서버에 남긴다(DB 함수 app_feed_room_day_seen, 소유자·텔레그램 허용 작업공간만). 기기에는 남기지 않는다.
export const markRoomDaySeen = (roomKey, day, rt = window.KPTURuntime) => tgdg('app_feed_room_day_seen', {p_room_key:roomKey, p_day:day}, rt);
// 이 날 범위에서 '봤음' 시각이 있는 방·날(소유자 읽기). 칸이 아직 없거나(DB 적용 전) 읽지 못하면 던진다(부르는 쪽이 안 본 것 표시를 끈다).
export async function readSeenDays(from, to, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt); // TG-불러오기속도: 한 번에(같은 600줄 한도)
  const page = await rt.api(`/rest/v1/app_feed_room_days?workspace_id=eq.${encode(ws)}&day=gte.${encode(from)}&day=lte.${encode(to)}&seen_at=not.is.null&select=room_key,day,seen_at,updated_at&order=day.desc,room_key.asc&limit=${LIST_MAX}`);
  if (!Array.isArray(page)) throw Error('목록을 확인하지 못했어요.');
  return page;
}
export const createFolder = (name, rt = window.KPTURuntime) => tgdg('app_feed_folder_create', {p_name:name}, rt);
export const renameFolder = (id, name, rt = window.KPTURuntime) => tgdg('app_feed_folder_rename', {p_id:id, p_name:name}, rt);
export const deleteFolder = (id, rt = window.KPTURuntime) => tgdg('app_feed_folder_delete', {p_id:id}, rt);

// ---------- TG-요약고치기: 사용자가 손으로 고친 요약은 AI 값과 따로 서버(app_feed_summary_edits, 소유자 읽기만)에 있고, 쓰기는 DB 함수 app_feed_summary_edit 하나뿐이다.
// 읽기: [{target, vals}] 전부(소식 한 줄은 'item:<id>', 그날 요약은 'day:<방>|<날짜>'). 표가 아직 없거나 읽지 못하면 던진다(부르는 쪽이 고치기를 숨긴다).
export async function readSummaryEdits(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await readRecordPages(`/rest/v1/app_feed_summary_edits?workspace_id=eq.${encode(ws)}&select=target,vals&order=target.asc`, rt);
  return rows.filter(r => r && typeof r.target === 'string');
}
// target 하나를 고친다. 소식 한 줄: {item}, 그날 요약: {room, day}. patch: {summary} | {headline?, lines?} 와 {reset:[칸 이름]}(AI 값으로 되돌림).
// 돌려주는 값 {ok:true, changed, target, vals(그 target의 고친 값 전부)} 또는 {ok:false, error: GONE | INVALID | UNAVAILABLE | REFUSED | UNKNOWN}.
export const editSummary = ({item = null, room = null, day = null, patch}, rt = window.KPTURuntime) =>
  tgdg('app_feed_summary_edit', {p_item:item, p_room_key:room, p_day:day, p_patch:patch || {}}, rt);

// Organizations for names and for the 조직 연결 box: every organization of the workspace (names of inactive ones are still shown on
// old rows), plus which are mine (my-organizations.js, ORG-고르기통일: the one rule every organization picker uses).
export async function readOrganizations(rt = window.KPTURuntime) {
  const c = ctx(rt), ws = workspaceOf(rt);
  const [orgs, mine] = await Promise.all([
    readRecordPages(`/rest/v1/app_suborganizations?workspace_id=eq.${encode(ws)}&select=id,name,aliases,active&order=id.asc`, rt),
    readRecordPages(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(c.user?.id || '')}&select=organization_id&order=organization_id.asc`, rt).catch(() => []),
  ]);
  const rows = orgs.filter(o => o?.id);
  return {orgs:rows, mine:myOrganizationIds(rows, mine)};
}
// CALL-상대표시정리 ④ [직접 쓰기]: 쓴 이름으로 담당조직 한 곳을 새로 만든다. 담당조직 화면의 [담당조직 추가](suborganizations.js saveOrg)와
// 같은 표·같은 칸(app_suborganizations, 작업공간 주인 RLS)이다. 내가 담당을 정해 둔 사람이면(담당 행이 하나라도 있으면) 새 조직도 내 담당에
// 더해(내 프로필 담당 사업장과 같은 app_suborganization_assignees 행) 다음 고르기에도 보이게 한다. 담당을 안 정했으면 모든 조직이 내 것이라 더하지 않는다.
export async function createMyOrganization(name, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), user = ctx(rt).user?.id || '', text = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!text) throw Error(word('조직 이름을 써 주세요.'));
  if (!user) throw Error('로그인을 확인할 수 없어요.');
  const rows = await rt.api('/rest/v1/app_suborganizations?select=id,name,aliases,active', {method:'POST', prefer:'return=representation',
    body:{workspace_id:ws, name:text, aliases:[], organization_type:'미분류', description:null, created_by:user, active:true, updated_at:new Date().toISOString()}});
  const org = Array.isArray(rows) ? rows[0] : null;
  if (!org?.id) throw Error(word('조직을 만들지 못했어요.'));
  let assigned = false;
  try {
    const had = await rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(user)}&select=organization_id&limit=1`);
    if (Array.isArray(had) && had.length) { await rt.api('/rest/v1/app_suborganization_assignees', {method:'POST', body:{organization_id:org.id, user_id:user, assigned_by:user}}); assigned = true; }
  } catch { /* 조직은 만들어졌다. 담당 더하기만 못 했으면 이번 연결은 그대로 되고, 내 프로필 › 담당 사업장에서 더할 수 있다. */ }
  try { window.dispatchEvent(new Event('kptu:suborganization-updated')); } catch {}
  return {org:{id:org.id, name:org.name || text, aliases:Array.isArray(org.aliases) ? org.aliases : [], active:org.active !== false}, assigned};
}

// 조직 연결 (요약 부품 통일 ②, minimal): the row's organization is set, and the summary (default: the core points) is added to that
// organization's 기록 through the existing organization-record path (quick-save.js, app_suborganization_updates owner RLS).
export async function linkOrganization(row, organizationId, summary, rt = window.KPTURuntime) {
  const saved = await patchItem(row.id, {organization_id:organizationId || null}, rt);
  if (!saved) return {saved:null, recorded:false, recordFailed:false};
  const text = String(summary || '').trim();
  if (!organizationId || !text) return {saved, recorded:false, recordFailed:false};
  try {
    const {saveOrganizationUpdate} = await import('./quick-save.js');
    await saveOrganizationUpdate({organization_id:organizationId, raw_text:text, created_by:ctx(rt).user?.id, source_kind:'feed', source_id:row.id}, rt); // ORG-기록하나로 O-4: 원래 통화·텔레그램 줄
    return {saved, recorded:true, recordFailed:false};
  } catch { return {saved, recorded:false, recordFailed:true}; }
}

// ---------- CALL-개인통화함 3단계: 개인 통화함(app_call_personal). 업무 읽기(위)와 섞이지 않게 이 아래에만 둔다.
export const PERSONAL_FIELDS = 'id,workspace_id,kind,day,occurred_at,title,summary,points,counterpart,counterpart_basis,speaker_split,drive_url,hidden_at,moved_at,updated_at';
// personal (개인 통화) and unsure (애매, 정하기 전) rows of the last LIST_DAYS days, newest first; raw_text is not in the list.
export async function readPersonal(rt = window.KPTURuntime, today = kstDay(), {fields = PERSONAL_FIELDS, size = PAGE} = {}) {
  const ws = workspaceOf(rt), from = addDays(today, -LIST_DAYS);
  const rows = await readPages(offset => rt.api(`/rest/v1/app_call_personal?workspace_id=eq.${encode(ws)}&kind=in.(personal,unsure)&hidden_at=is.null&day=gte.${from}&select=${fields}&order=day.desc,occurred_at.desc,id.desc&limit=${size}&offset=${offset}`), {size, key:`feed:personal:${size}`});
  return rows.filter(r => r?.id && r.workspace_id === ws && (r.kind === 'personal' || r.kind === 'unsure')).map(r => ({...r, box:'personal'}));
}
export async function readPersonalRaw(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await rt.api(`/rest/v1/app_call_personal?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=id,raw_text,speaker_split,drive_url&limit=1`);
  return Array.isArray(rows) && rows[0]?.id === id ? rows[0] : null;
}
// 지우기(목록에서만)·되돌리기: hidden_at and updated_at are the only columns the owner may change on this table.
export async function setPersonalHidden(id, on, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), body = {hidden_at:on ? new Date().toISOString() : null, updated_at:new Date().toISOString()};
  const rows = await rt.api(`/rest/v1/app_call_personal?id=eq.${encode(id)}&workspace_id=eq.${encode(ws)}&select=${PERSONAL_FIELDS}`, {method:'PATCH', prefer:'return=representation', body});
  return Array.isArray(rows) && rows.length === 1 ? {...rows[0], box:'personal'} : null;
}
// 옮기기: one DB function (one transaction) moves the call between the two boxes. to = 'work' | 'personal'.
// {ok:true, changed, needsRefill} or {ok:false, error: GONE | DUPLICATE | UNAVAILABLE | REFUSED | UNKNOWN}.
export async function moveCall(id, to, rt = window.KPTURuntime) {
  if (to !== 'work' && to !== 'personal') return {ok:false, error:'REFUSED'};
  let data;
  try { data = await rt.api('/rest/v1/rpc/app_call_move', {method:'POST', body:{p_id:id, p_to:to}, singleFlight:false}); }
  catch (error) {
    const status = Number(error?.status) || 0, text = String(error?.message || '');
    if (/CALL_NOT_FOUND/.test(text)) return {ok:false, error:'GONE'};
    if (status === 409 || /23505|CALL_REF_IN/.test(text)) return {ok:false, error:'DUPLICATE'};
    if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return {ok:false, error:'UNAVAILABLE'};
    return {ok:false, error:status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN'};
  }
  if (data && typeof data === 'object' && data.ok === true) return {ok:true, changed:data.changed === true, needsRefill:data.needs_refill === true};
  return {ok:false, error:'UNKNOWN'};
}
// CALL-개인통화함 4단계: 업무로 옮긴 직후 그 한 건만 서버 AI(ai-assist call_refill)가 제목·조직·상대·직함을 다시 채운다.
// 화면은 통화 ID만 보낸다. 저장은 서버가 DB 함수로 하므로 여기서는 쓰지 않는다. Never throws.
// {ok:true, skipped} or {ok:false, code}. An undeployed server answers with a known code and the old values stay.
export async function refillCall(id, rt = window.KPTURuntime, options = {}) {
  const r = await callAiAssist({kind:'call_refill', id}, {rt, ...options});
  return r.ok ? {ok:true, skipped:r.data.skipped === true} : {ok:false, code:r.code};
}
// 업무→개인 안내: has this work call already been read into the ledger? (원장 처리 표 app_ledger_auto_sources, owner RLS.)
// true / false, or null when it cannot be told (the table is not there or the read failed).
export async function readLedgerSeen(id, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  try {
    const rows = await rt.api(`/rest/v1/app_ledger_auto_sources?workspace_id=eq.${encode(ws)}&source_kind=eq.call&source_id=eq.${encode(id)}&select=source_id&limit=1`);
    return Array.isArray(rows) ? rows.length > 0 : null;
  } catch { return null; }
}

// ---------- CALL-손고치기 (docs/design/call-user-edit.md): 통화의 제목·조직·상대 이름·핵심내용을 손으로 고친 값.
// 고친 값은 app_call_edits(소유자 읽기 전용)에 따로 있고 AI가 채운 칸은 그대로다. 쓰기는 DB 함수 app_call_edit 하나로만 한다.
// Map(통화 ID → 사용자 값). 표가 아직 없으면(DB 적용 전) 위로 던져서 화면이 missingTable로 알아본다.
export async function readCallEdits(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  const rows = await readRecordPages(`/rest/v1/app_call_edits?workspace_id=eq.${encode(ws)}&select=call_id,vals&order=call_id.asc`, rt, {size:LIGHT_PAGE});
  return new Map(rows.filter(r => r?.call_id && r.vals && typeof r.vals === 'object').map(r => [r.call_id, r.vals]));
}
// patch 키: title · counterpart · organization_id (업무 통화만) · points · reset(고쳤던 칸 이름 배열 = AI 값으로).
// {ok:true, changed, vals} 또는 {ok:false, error: GONE | INVALID | UNAVAILABLE | REFUSED | UNKNOWN}.
export async function editCall(id, patch, rt = window.KPTURuntime) {
  let data;
  try { data = await rt.api('/rest/v1/rpc/app_call_edit', {method:'POST', body:{p_id:id, p_patch:patch}, singleFlight:false}); }
  catch (error) {
    const status = Number(error?.status) || 0, text = String(error?.message || '');
    if (/CALL_NOT_FOUND/.test(text)) return {ok:false, error:'GONE'};
    if (/CALL_EDIT_|FEED_LINK_SCOPE/.test(text)) return {ok:false, error:'INVALID'};
    if (status === 404 || /PGRST202|Could not find the function/i.test(text)) return {ok:false, error:'UNAVAILABLE'};
    return {ok:false, error:status >= 400 && status < 500 ? 'REFUSED' : 'UNKNOWN'};
  }
  if (data && typeof data === 'object' && data.ok === true && data.vals && typeof data.vals === 'object') return {ok:true, changed:data.changed === true, vals:data.vals};
  return {ok:false, error:'UNKNOWN'};
}
