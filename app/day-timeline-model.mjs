// DAY-타임라인(요청 #4520, 고른 안 docs/design/approved/day-timeline.md A①·B①·C①·D③·E①): 하루 기록 '그날 줄' 탭이 그리는 줄 목록을 만드는 한 곳.
// DOM 없음(Node 시험이 돌림). 저장하지 않는다.
//   서버 줄 = public.app_day_lines(날짜, 종류) 응답의 lines(내 작업공간 것만, 잠금·허용·S2는 서버가 이미 거름 — 여기서 다시 판단하지 않는다).
//   Google 줄 = 원본이 Google이라 화면이 지금 길(그날 맥락과 같은 주 단위 읽기)로 받은 그날 일정·끝낸 할 일.
//   마음 줄 = 마음챙김 원본에서 그날 것만 읽은 줄(mind-model.mjs dayMindLines — 받은 말·답 글 없음). 부르는 쪽이 주지 않으면 없다(돌아보기 등).
//   생활 줄 = 옷장·식물·습관(day-life-lines.js). 같은 노트가 서버 줄에도 있으면 생활 줄 하나만 남긴다.
//   timelineLines({server, events, tasks, mind, life}) — 모두 합친 줄 [{key, at, time, group, label, title, more, s2, open}] : 시각 없는 줄 먼저(묶음 순서), 그다음 시각순.
//   GROUPS                                 — 칩 줄의 묶음(차례 고정). 서버가 off로 준 묶음과 줄이 없는 묶음은 칩도 없다.
//   groupCounts(lines)                     — 칩 숫자 [{group, name, n}] (줄이 있는 묶음만, GROUPS 차례).
//   summaryText(lines)                     — 날짜 옆 한 줄 '일정 2 · 통화 2 · 사진 · 원장 3'(사진은 숫자 없이). 줄이 없으면 ''.
//   visibleLines(lines, off)               — 끈 묶음(Set·배열)을 뺀 줄.
import {reportKindLabel} from './report-kinds.mjs';
import {word} from './brand/brand.mjs'; // 기록+ 얼굴에서 노조 색 낱말을 바꾼다(check-girok-words)

const SEOUL_MS = 9 * 60 * 60 * 1000;
const hhmm = ms => new Date(ms + SEOUL_MS).toISOString().slice(11, 16);
const text = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();

// 칩 묶음(차례 = 칩 줄 차례 = 시각 없는 줄 차례). 원장은 한 칩(사건·결정·약속은 줄 꼬리표로 가른다).
export const GROUPS = Object.freeze([
  {id: 'diary', name: '하루'}, {id: 'mind', name: '마음'}, {id: 'life', name: '생활'}, {id: 'photo', name: '사진'}, {id: 'event', name: '일정'}, {id: 'task', name: '할 일'},
  {id: 'ledger', name: '원장'}, {id: 'record', name: '기록'}, {id: 'call', name: '통화'}, {id: 'telegram', name: '메시지'}, {id: 'note', name: '노트'},
].map(Object.freeze));
const ORDER = new Map(GROUPS.map((g, i) => [g.id, i]));
// 서버 종류 → 칩 묶음. org·report·business는 모두 '기록'(조직 기록·사업 보고·사업 기록 줄), note·update(잊지 말기)는 '노트'.
const GROUP_OF = {diary: 'diary', photo: 'photo', ledger: 'ledger', org: 'record', report: 'record', business: 'record', call: 'call', telegram: 'telegram', note: 'note', update: 'note'};
const LEDGER_LABEL = {event: '사건', decision: '결정', commitment: '약속'};

// 줄 꼬리표(종류 글자): 원장은 사건·결정·약속, 사업 보고는 그 칸 이름(회의·투쟁…), 텔레그램 중요 표시는 '중요'.
function labelOf(line) {
  switch (line.kind) {
    case 'diary': return '하루';
    case 'photo': return '사진';
    case 'ledger': return LEDGER_LABEL[line.sub] || '원장';
    case 'org': return word('조직');
    case 'report': return reportKindLabel(line.sub || 'meeting');
    case 'business': return '사업';
    case 'call': return '통화';
    case 'telegram': return line.sub === 'mark' ? '중요' : '메시지';
    case 'note': return '노트';
    case 'update': return '잊지 말기';
    default: return '';
  }
}
// 줄을 누르면 여는 곳(화면이 이 값을 보고 원래 화면을 연다).
const openOf = line => ({kind: line.kind, sub: line.sub ?? null, ref: line.ref ?? null});

export function timelineLines({server = [], events = [], tasks = [], mind = [], life = []} = {}) {
  const out = [], mine = Array.isArray(life) ? life : [], lifeNotes = new Set(mine.filter(l => l.kind === 'note').map(l => l.ref));
  for (const l of Array.isArray(server) ? server : []) {
    const group = GROUP_OF[l?.kind];
    if (!group || (l.kind === 'note' && lifeNotes.has(l.ref))) continue;
    const ms = l.at ? Date.parse(l.at) : NaN;
    out.push({key: `${l.kind}:${l.sub ?? ''}:${l.ref ?? ''}`, at: Number.isFinite(ms) ? ms : null, group, label: labelOf(l), title: text(l.title) || '(제목 없음)',
      more: l.s2 ? '' : text(l.more), s2: !!l.s2, open: openOf(l)});
  }
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || e.status === 'cancelled') continue;
    const ms = e.allDay ? NaN : Date.parse(e.start);
    out.push({key: `event:${e.calendarId || 'primary'}:${e.id ?? ''}`, at: Number.isFinite(ms) ? ms : null, group: 'event', label: '일정', title: text(e.title) || '(제목 없음)',
      more: '', s2: false, open: {kind: 'event', sub: e.calendarId || 'primary', ref: String(e.id ?? '')}});
  }
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!t) continue;
    const ms = t.completed ? Date.parse(t.completed) : NaN;
    out.push({key: `task:${t.id ?? ''}`, at: Number.isFinite(ms) ? ms : null, group: 'task', label: '할 일', title: `${t.completed ? '✓ ' : ''}${text(t.title) || '(제목 없음)'}`,
      more: '', s2: false, open: {kind: 'task', sub: null, ref: String(t.id ?? '')}});
  }
  for (const m of Array.isArray(mind) ? mind : []) {
    const ms = m.at ? Date.parse(m.at) : NaN;
    out.push({key: `mind:${m.kind}:${m.ref}`, at: Number.isFinite(ms) ? ms : null, group: 'mind', label: '마음', title: m.kind === 'mood' ? text(m.title) : `${m.label} · ${text(m.title)}`,
      more: '', s2: false, open: {kind: 'mind', sub: m.kind, ref: String(m.ref)}});
  }
  for (const l of mine) {
    const ms = l.at ? Date.parse(l.at) : NaN;
    out.push({key: `${l.kind}:${l.sub ?? ''}:${l.ref ?? ''}`, at: Number.isFinite(ms) ? ms : null, group: 'life', label: l.label, title: text(l.title), more: '', s2: false,
      open: {kind: l.kind === 'plantlog' ? 'note' : l.kind, sub: l.sub ?? null, ref: l.ref ?? null}});
  }
  out.sort((a, b) => (a.at !== null) - (b.at !== null) || (a.at ?? 0) - (b.at ?? 0) || ORDER.get(a.group) - ORDER.get(b.group) || a.key.localeCompare(b.key));
  return out.map(l => ({...l, time: l.at === null ? '' : hhmm(l.at)}));
}

export function groupCounts(lines) {
  const n = new Map();
  for (const l of Array.isArray(lines) ? lines : []) n.set(l.group, (n.get(l.group) || 0) + 1);
  return GROUPS.filter(g => n.has(g.id)).map(g => ({group: g.id, name: g.name, n: n.get(g.id)}));
}

export function summaryText(lines) {
  return groupCounts(lines).map(c => (c.group === 'photo' || c.group === 'diary' ? c.name : `${c.name} ${c.n}`)).join(' · ');
}

export function visibleLines(lines, off) {
  const hide = off instanceof Set ? off : new Set(Array.isArray(off) ? off : []);
  return (Array.isArray(lines) ? lines : []).filter(l => !hide.has(l.group));
}
