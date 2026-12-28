// 전체 검색 결과 맨 위 묶음(그날·사람)의 순수 규칙(DOM·네트워크 없음). 검색 모듈만 쓴다 — 달력이 함께 받는 global-search-model.mjs에 넣지 않는다(첫 화면 무게).
import {seoulDateKey, addSeoulDays} from './meeting-time.js';
import {MIN_WORD} from './global-search-model.mjs';

// ---------- 날짜로 찾기 ----------
const NEAR_DAYS = Object.freeze({그저께: -2, 그제: -2, 어제: -1, 오늘: 0, 내일: 1, 모레: 2, 글피: 3});
const WEEKDAY = '(?:\\s*\\(?[일월화수목금토](?:요일)?\\)?)?';
const FULL_DAY = new RegExp(`^(\\d{4})\\s*(?:년|[-./])\\s*(\\d{1,2})\\s*(?:월|[-./])\\s*(\\d{1,2})\\s*(?:일|\\.)?${WEEKDAY}$`);
const SHORT_DAY = new RegExp(`^(\\d{1,2})\\s*(?:월\\s*(\\d{1,2})\\s*일|[/.]\\s*(\\d{1,2})\\.?)${WEEKDAY}$`);
const realDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
// 검색어 전체가 날짜 하나면 그날('YYYY-MM-DD'), 아니면 ''. '12월 28일'·'12/28'·'12.28'·'2026-12-28'·'내일'(뒤에 요일이 붙어도).
// 해를 적지 않으면 오늘에서 가장 가까운 그날(12월 말의 '1/3' = 다음 해).
export function dayOfQuery(raw, today = seoulDateKey()) {
  const text = String(raw ?? '').trim();
  if (Object.hasOwn(NEAR_DAYS, text)) return seoulDateKey(addSeoulDays(today, NEAR_DAYS[text]));
  const full = FULL_DAY.exec(text);
  if (full) return realDay(Number(full[1]), Number(full[2]), Number(full[3]));
  const short = SHORT_DAY.exec(text);
  if (!short) return '';
  const y = Number(today.slice(0, 4)), far = day => Math.abs(Date.parse(day) - Date.parse(today));
  return [y, y + 1, y - 1].map(year => realDay(year, Number(short[1]), Number(short[2] || short[3]))).filter(Boolean).sort((a, b) => far(a) - far(b))[0] || '';
}
export function dayTitle(day) {
  const [y, m, d] = day.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일 (${'일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}
// 그날 줄: 일정 → 할 일 → 일기 → 기록(그 안은 받은 차례 = 시각순). records = review-day-model.mjs dayRecords 줄(opens = 누르면 열리는가).
const DAY_ICON = {event: 'schedule', task: 'task', diary: 'work', note: 'note', record: 'organization'};
export function dayRows(day, {records = [], tasks = [], diary = false} = {}) {
  const row = (r, over = {}) => ({key: `day:${r.key}`, title: r.title, meta: [r.label, r.time].filter(Boolean).join(' · '), icon: DAY_ICON[r.group] || 'update', open: r.opens ? r.open : null, off: !!r.off, ...over});
  const mine = (tasks || []).filter(t => t?.id && (t.status === 'completed' ? !!t.completed && seoulDateKey(t.completed) === day : String(t.due || '').slice(0, 10) === day));
  return [
    ...records.filter(r => r.group === 'event').map(r => row(r)),
    ...mine.map(t => ({key: `day:task:${t.id}`, title: String(t.title || '') || '(제목 없음)', meta: '할 일', icon: DAY_ICON.task, open: {kind: 'task', ref: String(t.id)}, off: false, done: t.status === 'completed'})),
    ...(diary ? [{key: 'day:diary', title: '일기', meta: '', icon: DAY_ICON.diary, open: {kind: 'diary'}, off: false}] : []),
    ...records.filter(r => r.group !== 'event').map(r => row(r)),
  ];
}

// ---------- 사람 이름으로 찾기 ----------
export const PEOPLE_SHOWN = 5;
const nameKey = v => String(v ?? '').normalize('NFKC').replace(/[\s·ㆍ.]+/gu, '').toLowerCase();
const text = v => String(v ?? '').trim();
// 주요 인물 + 주소록 사람 → [{id, name, names, desc, orgId, keyId}]. 같은 이름이 같은 조직(또는 조직을 모르는 주소록)에 있으면 주요 인물 한 줄로 합친다.
export function mergePeople({people = [], contacts = [], orgs = []} = {}) {
  const orgName = new Map(orgs.map(o => [o.id, text(o.name)])), out = [];
  for (const p of people) if (p?.id && text(p.name)) out.push({id: `key:${p.id}`, keyId: p.id, name: text(p.name), names: [p.name, ...(p.match_names || [])], orgId: p.organization_id || null,
    desc: ['주요 인물', orgName.get(p.organization_id)].filter(Boolean).join(' · ')});
  for (const c of contacts) {
    if (!c?.id || c.kind === 'group' || !text(c.name)) continue;
    const roles = (Array.isArray(c.roles) ? c.roles : []).filter(r => r && !r.until), role = roles.find(r => orgName.has(r.org_id)) || roles[0] || null;
    const same = out.find(p => p.keyId && nameKey(p.name) === nameKey(c.name) && (!role?.org_id || p.orgId === role.org_id));
    if (same) { same.names.push(...(c.aliases || [])); continue; }
    out.push({id: `contact:${c.id}`, keyId: null, name: text(c.name), names: [c.name, ...(c.aliases || [])], orgId: role && orgName.has(role.org_id) ? role.org_id : null,
      desc: ['주소록', [orgName.get(role?.org_id), text(role?.title)].filter(Boolean).join(' ')].filter(Boolean).join(' · ')});
  }
  return out;
}
// 이름(찾을 이름·별칭 포함)에 검색어가 들어 있는 사람. 이름이 똑같은 사람 먼저.
export function matchPeople(list, query) {
  const q = nameKey(query);
  if ([...q].length < MIN_WORD) return [];
  const rank = p => { const names = p.names.map(nameKey); return names.includes(q) ? 0 : names.some(n => n.startsWith(q)) ? 1 : names.some(n => n.includes(q)) ? 2 : 9; };
  return (list || []).map((p, i) => ({p, i, r: rank(p)})).filter(x => x.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, PEOPLE_SHOWN).map(x => x.p);
}
