// TG-원문화면(요청 5420, docs/design/tg-ai-off.md): AI 정리가 없는 새 날을 수집함(app_tg_archive_messages) 원문으로 보이는 순수 규칙. DOM·네트워크 없음.
// 글·방 이름·첨부 이름은 바깥(단체방)에서 온 것이라 화면이 글자로만 넣는다. 시험에는 가짜 값만 쓴다.
import {lineOf} from './tg-day-model.mjs';
import {senderShown} from './tg-sender-model.mjs';
import {addDays, hhmm} from './feed-model.mjs';

// 쉬는 틈에 미리 열 때는 최근 이만큼만 읽고, 화면에 들어오면 첫 창(14일)의 나머지를 이어 읽는다(앱을 켤 때마다 나가는 양을 줄임).
export const AHEAD_DAYS = 3;
// 한 번에 묻는 날 수·한 번에 돌아오는 줄 수(DB 함수 app_tg_archive_day_lines와 같은 값), 원문 한 쪽.
export const CALL_DAYS = 7;
export const CALL_MAX = 1000;
export const MSG_PAGE = 100;
export const AROUND = 50; // 메시지 하나로 열 때 그 앞쪽으로 받는 수(뒤쪽은 한 쪽)
export const FILE_WORD = Object.freeze({photo:'사진', doc:'문서', video:'영상', audio:'음성', other:'파일'});

// app_tg_archive_day_lines 한 줄 → 목록 줄. arch: true = AI 정리가 없는 날(요약·소식 없이 메시지 수와 마지막 글 한 줄).
export function archLine(r) {
  const l = lineOf(r); if (!l) return null;
  const last = typeof r.last_text === 'string' ? r.last_text.replace(/\s+/g, ' ').trim() : '';
  return {...l, arch:true, msg_count:Math.max(0, Number(r.message_count) || 0), first_id:/^\d{1,18}$/.test(String(r.first_id ?? '')) ? String(r.first_id) : '', headline:last || FILE_WORD[r.last_file] || '글 없음'};
}
// 같은 방·날에 AI 정리 줄이 있으면 그 줄이 남는다.
export function withoutFeedDays(arch, feed) {
  const have = new Set((feed || []).filter(l => !l.arch).map(l => `${l.room_key}|${l.day}`));
  return (arch || []).filter(l => !have.has(`${l.room_key}|${l.day}`));
}
// 다시 읽어야 하는 날들 → 묶어 부를 구간 [[from,to],…]. have(day)=true면 이미 받아 둔 날. 오늘·어제는 늘 다시(새벽에 쉰 수집이 아침에 어제 글을 채운다).
export function needRanges(from, to, today, have) {
  const out = [], fresh = addDays(today, -1);
  for (let d = to; d >= from; d = addDays(d, -1)) {
    if (d < fresh && have(d)) continue;
    const last = out.at(-1);
    if (last && addDays(last[0], -1) === d && last[2] < CALL_DAYS) { last[0] = d; last[2]++; } else out.push([d, d, 1]);
  }
  return out.map(([a, b]) => [a, b]);
}

const text = v => (typeof v === 'string' ? v : '');
// 수집함 원문 줄들 → 화면 줄. ids: 보낸 이 열쇠 → 사람 id, labels: 그 방·그 날의 사람 id → 라벨(A·B), index: 이름표(tg-sender-model.mjs buildIndex).
// 이름 순서는 소식 원문과 같다(붙인 이름 → 나 → 수집기 이름 → A). 라벨도 이름도 모르는 사람은 '보낸 이 1'처럼 이 묶음 안 차례로.
export function archRows(rows, {ids = new Map(), labels = new Map(), index = null, canName = false} = {}) {
  const anon = new Map(), tagged = new Set(); let prev = null;
  return (rows || []).map(r => {
    const key = text(r.sender_key), id = ids.get(key) || '', sender = (id && index?.byId.get(id)) || null, label = (id && labels.get(id)) || '';
    let shown = senderShown(sender, label);
    if (!shown.text) { if (key && !anon.has(key)) anon.set(key, anon.size + 1); shown = {text:key ? `보낸 이 ${anon.get(key)}` : '보낸 이', kind:'label'}; }
    const named = shown.kind !== 'label';
    const tag = canName && !!label && !named && !tagged.has(label); if (tag) tagged.add(label);
    const same = named && prev === shown.text; prev = named ? shown.text : null;
    const name = text(r.file_name).trim(), word = FILE_WORD[r.file_kind] || '파일';
    const file = name ? {text:r.file_kind === 'photo' ? word : `${word} · ${name}`, url:/^[A-Za-z0-9_-]{10,200}$/.test(text(r.drive_file_id)) ? `https://drive.google.com/file/d/${r.drive_file_id}/view` : ''} : null;
    return {id:String(r.message_id), at:hhmm(r.sent_at), who:label, text:text(r.body), forwarded:r.forwarded === true, shown, same, tag, file};
  });
}
// 머리 줄: 오늘 새로 온 양. 옛 하루 숫자(AI 정리 때 센 것)가 오늘 있으면 부르는 쪽이 그것을 쓴다. 없으면 ''.
export function archToday(lines, today) {
  const list = (lines || []).filter(l => l.arch && l.day === today);
  return list.length ? `오늘 메시지 ${list.reduce((n, l) => n + l.msg_count, 0)}개 · 방 ${list.length}곳` : '';
}
// 방 안 찾기: 소식에서 찾은 줄과 수집함에서 찾은 줄을 시각 순(최근 먼저)으로. 소식 원문에 이미 든 글은 한 번만.
export function mergeFound(feed, arch, limit) {
  const flat = v => String(v || '').replace(/\s+/g, ' ').trim(), raws = new Map();
  for (const r of feed || []) raws.set(r.day, `${raws.get(r.day) || ''} ${flat(r.raw_text)}`);
  const more = (arch || []).filter(r => !(r.body && raws.get(r.day)?.includes(flat(r.body))))
    .map(r => ({id:`m:${r.message_id}`, arch:true, message_id:Number(r.message_id), day:r.day, occurred_at:r.sent_at, raw_text:r.body || r.file_name || ''}));
  return [...(feed || []), ...more].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)).slice(0, limit);
}
