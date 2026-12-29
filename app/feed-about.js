// 텔레그램 소식(app_feed_items)을 필요한 방·날과 이름만 골라 읽기(CC151-B: 조직 화면). 할 일·자료 같은 첫 화면이 받지 않게 feed-data.js와 따로 둔다. 같은 주인만 읽기(RLS), 쓰기는 없다.
import {readRecordPages, LIGHT_PAGE} from './basket-link-records.js';
import {workspaceOf, LIST_DAYS, TELEGRAM_FIELDS} from './feed-data.js';
import {addDays, kstDay} from './feed-model.mjs';

const encode = encodeURIComponent;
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
