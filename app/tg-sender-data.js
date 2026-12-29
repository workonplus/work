// TG-발언자이름 4단계: 보낸 사람 이름표 읽기(소유자 RLS REST, 쓰기 없음). docs/design/telegram-sender-names.md 2절.
// app_tg_senders(사람)·app_tg_day_senders(방·날짜·라벨 → 사람). 번호 원문은 어디에도 없고, 열쇠(해시)는 "열쇠 있음" 여부(keyed)만 남기고 버린다.
import {readRecordPages,LIGHT_PAGE} from './basket-link-records.js';
import {filterChunks, roomDayFilters} from './feed-about.js';

const enc = encodeURIComponent;
const workspaceOf = rt => { const id = rt?.context?.read?.()?.workspace?.id; if (!id) throw Error('업무 공간을 확인할 수 없어요.'); return id; };

// TG-불러오기속도(S70-31): 방·날짜·라벨 줄은 날마다 쌓여 많다(12/19 약 6천 줄). 쪽마다 서버가 전체 줄의 주인을 확인하고 정렬하므로
// 쪽 수가 곧 DB 부담이다(100줄씩 60번 읽어 DB CPU 경고가 왔다). 서버가 한 번에 주는 최대인 1000줄씩, 첫 쪽이 꽉 찼을 때만 다음 두 쪽을 함께 부른다.
// 짧은 쪽에서 멈춘다. 그 사이 로그인·업무 공간이 바뀌면 던진다.
const PAGE = 1000, LANES = 2;
const scopeKey = rt => { const c = rt?.context?.read?.() || {}; return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
export async function readLinkPages(path, rt = window.KPTURuntime) {
  const owner = scopeKey(rt), rows = [];
  const page = async offset => {
    const got = await rt.api(`${path}&limit=${PAGE}&offset=${offset}`, {singleFlight:false});
    if (owner !== scopeKey(rt)) throw Error('업무 공간이나 로그인이 바뀌었어요. 다시 확인해 주세요.');
    if (!Array.isArray(got)) throw Error('기록을 확인하지 못했어요. 다시 시도해 주세요.');
    return got;
  };
  const first = await page(0); rows.push(...first); if (first.length < PAGE) return rows;
  for (let start = PAGE; ; start += PAGE * LANES) {
    const pages = await Promise.all(Array.from({length:LANES}, (_, i) => page(start + i * PAGE)));
    for (const got of pages) { rows.push(...got); if (got.length < PAGE) return rows; }
  }
}
// 사람 줄(손 이름·수집기 이름·나). 번호 열쇠는 있는지만 남긴다.
export async function readSenderPeople(rt = window.KPTURuntime) {
  const ws = workspaceOf(rt), people = await readRecordPages(`/rest/v1/app_tg_senders?workspace_id=eq.${enc(ws)}&select=id,workspace_id,name,auto_name,is_self,sender_key&order=id.asc`, rt, {size:LIGHT_PAGE});
  return people.filter(s => s?.id && s.workspace_id === ws).map(s => ({id:s.id, name:s.name ?? null, auto_name:s.auto_name ?? null, is_self:s.is_self === true, keyed:!!s.sender_key}));
}
// CC151-B: 방·날·라벨 줄(하루에 백 줄 넘게 쌓임)은 화면에 필요한 만큼만 읽는다 — 고른 사람(senderIds)·고른 방(rooms)·고른 방·날(pairs [{room_key, day}])·그날부터(from).
// 조건 없이 전부 읽는 화면은 없다(하루 백 줄 넘게 쌓임). 고른 것이 비었으면 묻지 않는다. 1000줄이 넘어도 끝까지 읽는다.
const ID_CHUNK = 80, LINK_COLS = 'workspace_id,room_key,day,label,sender_id', LINK_ORDER = 'order=day.desc,room_key.asc,label.asc';
const linkBase = ws => `/rest/v1/app_tg_day_senders?workspace_id=eq.${enc(ws)}&select=${LINK_COLS}&${LINK_ORDER}`;
const cleanLinks = (rows, ws) => {
  const seen = new Map();
  for (const l of rows) if (l?.sender_id && l.workspace_id === ws) seen.set(`${l.room_key}|${l.day}|${l.label}`, {room_key:l.room_key, day:l.day, label:l.label, sender_id:l.sender_id});
  return [...seen.values()];
};
export async function readSenderLinks({senderIds = null, rooms = null, pairs = null, from = ''} = {}, rt = window.KPTURuntime) {
  const ws = workspaceOf(rt);
  if ([senderIds, rooms, pairs].some(list => list && !list.length)) return [];
  let base = linkBase(ws) + (from ? `&day=gte.${enc(from)}` : '');
  const roomPart = rooms ? `&room_key=in.(${rooms.map(enc).join(',')})` : '';
  if (roomPart.length <= 3000) base += roomPart; // 방이 아주 많으면 방으로는 거르지 않는다(더 받은 줄은 부르는 쪽 규칙이 버린다)
  const paths = pairs ? filterChunks(roomDayFilters(pairs)).map(list => `${base}&or=${enc(`(${list.join(',')})`)}`)
    : senderIds ? Array.from({length:Math.ceil(senderIds.length / ID_CHUNK)}, (_, i) => `${base}&sender_id=in.(${senderIds.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK).map(enc).join(',')})`)
    : [base];
  return cleanLinks((await Promise.all(paths.map(path => readLinkPages(path, rt)))).flat(), ws);
}
