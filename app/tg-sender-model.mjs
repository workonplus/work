// TG-발언자이름 4단계 (docs/design/telegram-sender-names.md 6절): 텔레그램 원문 줄의 A·B에 이름을 입히는 규칙. DOM·네트워크 없이 순수 계산만 한다.
// 표시 순서(사용자 결정): 손으로 붙인 이름(name) → "나"(is_self) → 수집기 이름(auto_name) → A 그대로. 표가 비었거나 읽기가 실패하면(index가 null) 지금처럼 A·B.
// 이름을 붙이고 합치던 관리 화면은 텔레그램 소식과 함께 없앴다(요청 5420). 붙여 둔 이름은 그대로 읽는다.
// 원문(raw_text)은 한 글자도 바꾸지 않고, (방, 날짜, 라벨)로 사람을 찾아 화면에서만 입힌다. AI 요약에는 이름이 가지 않는다.
const SEP = '\u0001';
export const linkKey = (room, day, label) => `${room}${SEP}${day}${SEP}${label}`;

// senders: [{id, name, auto_name, is_self, keyed}], links: [{room_key, day, label, sender_id}] → 찾아보기 표. 읽기 실패(null)면 null.
export function buildIndex(senders, links) {
  if (!Array.isArray(senders) || !Array.isArray(links)) return null;
  const byId = new Map(senders.map(s => [s.id, s])), byLink = new Map();
  for (const l of links) { const s = byId.get(l?.sender_id); if (s) byLink.set(linkKey(l.room_key, l.day, l.label), s); }
  return {byId, byLink};
}

// 한 사람(또는 없음)이 라벨 자리에 어떻게 보이나. kind: name(직접) | self(나) | auto(수집기) | label(A 그대로).
export function senderShown(sender, label = '') {
  const clean = v => (typeof v === 'string' && v.trim() ? v.trim() : '');
  if (clean(sender?.name)) return {text:clean(sender.name), kind:'name'};
  if (sender?.is_self === true) return {text:'나', kind:'self'};
  if (clean(sender?.auto_name)) return {text:clean(sender.auto_name), kind:'auto'};
  return {text:label, kind:'label'};
}

// telegramLines() 결과에 이름을 입힌다. same: 같은 이름이 이어서 말하면 첫 줄에만 쓴다(이름 없는 A·B는 줄마다 그대로).
export function rawRows(lines, index, room, day) {
  let prev = null;
  return lines.map(l => {
    if (!l.who) { prev = null; return {...l, shown:{text:'', kind:'label'}, same:false}; }
    const shown = senderShown(index?.byLink.get(linkKey(room, day, l.who)) || null, l.who), named = shown.kind !== 'label';
    const same = named && prev === shown.text;
    prev = named ? shown.text : null;
    return {...l, shown, same};
  });
}
