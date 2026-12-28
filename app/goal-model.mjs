// GOALS-TAB(설계 docs/design/goals-tab.md, 확정 docs/design/approved/goals-tab.md): '생활 › 준비' 칸의 계산·모양 한 곳(화면·서버 길 없음, 기기 저장 없음).
// 목표 한 줄(g) = {id, name, template, preset, status, body, rev, deleted_at}. body는 고칠 때마다 새 것으로 만든다(옛 것을 바꾸지 않음 — 거절되면 옛 것으로 되돌린다).
// 할 일·일정의 원본은 Google이다: body에는 이어 둔 것의 id만 둔다(제목·시간·끝냄을 복사하지 않는다 — cleanBody가 지킨다).
// 늦어도 탓하지 않는다(설계 2절): '뒤' 숫자는 한 줄 글자뿐이고, 빨강·연속·밀림 배지를 만들 값은 내보내지 않는다.
import {daySpan} from './business-area-model.mjs'; // LOOK-다섯가지 ②: 기간 적는 법 하나
import {shapeOf, startsOf, NO_DATE, JOB_STAGES} from './goal-templates.mjs';

export const NOW_MAX = 3, NAME_MAX = 80, TEXT_MAX = 200, ROWS_MAX = 60, BODY_MAX = 90000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = s => typeof s === 'string' && DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const dayNum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
export const daysLeft = (s, today) => dayNum(s) - dayNum(today);
export const ddLabel = (s, today) => { const n = daysLeft(s, today); return n === 0 ? 'D-DAY' : n > 0 ? `D-${n}` : `D+${-n}`; };
const WD = '일월화수목금토';
export const mdLabel = s => (isDay(s) ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}(${WD[new Date(dayNum(s) * 864e5).getUTCDay()]})` : '');
const text = (v, max = TEXT_MAX) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v, lo, hi, d = lo) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
// 점수: 0~100, 소수 둘째 자리까지 그대로(72.6이 73이 되지 않게). 범위 밖은 화면이 저장 전에 막는다(scoreOk).
const score = v => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0; };
export const scoreOk = v => /^\d{1,3}(\.\d{1,2})?$/.test(String(v ?? '').trim()) && Number(v) <= 100;
const idOk = v => typeof v === 'string' && /^[A-Za-z0-9_.:@-]{1,200}$/.test(v);

// ---------- 공식 날짜(자료 파일) ----------
// 그 회차의 마지막 날짜(until)가 지났거나 자료가 없으면 빈 것 — 화면은 모두 '공고 확인'이 된다. 지난 회차 날짜를 다음 회차 것처럼 보이지 않는다.
export function officialDates(file, key, today) {
  const o = key && file && typeof file === 'object' ? file[key] : null;
  if (!o || !isDay(o.until) || !isDay(today) || today > o.until || !o.dates || typeof o.dates !== 'object') return {dates: {}, round: '', read: ''};
  const dates = {};
  for (const [k, v] of Object.entries(o.dates)) if (/^[a-z0-9]{1,12}\.\d$/.test(k) && isDay(v?.a) && (v.b == null || isDay(v.b))) dates[k] = v.b ? {a: v.a, b: v.b} : {a: v.a};
  return {dates, round: text(o.round, 30), read: isDay(o.read) ? o.read : ''};
}

// ---------- 읽기 ----------
// 단계 목록: 틀이 준 단계(없으면 사람이 만든 단계) + 날짜(사람이 정한 것이 먼저, 없으면 공식 날짜, 그것도 없으면 빈칸).
export function stepsOf(g, official = {}) {
  const shape = shapeOf(g.template, g.preset), body = g.body || {}, mine = body.dates || {}, cal = body.cal || {};
  const src = shape.steps || (Array.isArray(body.steps) ? body.steps : []);
  return src.map(s => ({id: s.id, n: s.n, m: s.m || '', d: (s.d || []).map((x, j) => {
    const key = `${s.id}.${j}`, own = mine[key], off = official[key], v = own || off || {};
    return {key, k: x.k || '', a: v.a || '', b: v.b || '', own: !!own, cal: !!cal[key]};
  })}));
}
export function atOf(g) {
  const starts = startsOf(g.template, g.preset), body = g.body || {};
  if (starts.length) return (starts.find(s => s.id === body.start) || starts[0]).at;
  return int(body.at, 0, 50, 0);
}
export const stepState = (g, i) => { const at = atOf(g); return i < at ? 'done' : i === at ? 'now' : 'next'; };
export const noDateText = g => NO_DATE[g.template] || NO_DATE.blank;
export const dateText = (x, g) => (x.a ? (x.b && x.b !== x.a ? daySpan(x.a, x.b) : mdLabel(x.a)) : noDateText(g));

// 다음 날짜: 지금 단계부터 앞으로, 오늘 뒤(오늘 포함) 가장 가까운 날짜 하나. 취업 틀은 아직 내지 않은 지원한 곳의 마감도 후보.
export function nextDate(g, today, official = {}) {
  let best = null;
  const push = (a, label) => { if (isDay(a) && daysLeft(a, today) >= 0 && (!best || a < best.a)) best = {a, label}; };
  const at = atOf(g);
  stepsOf(g, official).forEach((s, i) => { if (i < at) return; for (const x of s.d) { const name = `${s.n} ${x.k}`.trim(); push(x.a, name + (x.b ? ' 시작' : '')); if (x.b) push(x.b, `${name} 마감`); } });
  for (const a of g.body?.apps || []) if (a.stage < 2) push(a.due, `${a.co} 서류 마감`);
  return best;
}
// 목록 줄 아래 작은 글.
export function summaryLine(g, official = {}) {
  if (g.status === 'done') return g.body?.doneAt ? `끝냄 ${mdLabel(g.body.doneAt)}` : '끝냄';
  if (g.status === 'paused') return '쉬는 중';
  const steps = stepsOf(g, official), at = Math.min(atOf(g), Math.max(0, steps.length - 1)), first = (g.body?.now || []).find(x => !x.done);
  return [steps.length ? `단계 ${at + 1}/${steps.length} ${steps[at].n}` : '', first ? first.t : ''].filter(Boolean).join(' · ');
}
export const checkCount = g => { const c = g.body?.check || []; return {done: c.filter(x => x.s === 2).length, total: c.length}; };

// 진도: 계획(시작일~끝 날에 고르게 나눈 양)과 한 것. 끝 날이 없으면 '한 주 몇'을 말하지 않는다(null).
export function pace(g, today) {
  const P = (g.body?.prog || []).filter(p => !p.fixed), plan = g.body?.plan || {};
  if (!P.length || !isDay(plan.to) || !isDay(plan.from) || plan.to <= plan.from) return null;
  const sum = f => P.reduce((n, x) => n + f(x), 0), total = sum(p => p.total), done = sum(p => Math.min(p.done, p.total)), base = int(plan.base, 0, total, 0);
  if (total - done <= 0) return null;
  const span = dayNum(plan.to) - dayNum(plan.from), el = Math.min(span, Math.max(0, daysLeft(today, plan.from)));
  const should = Math.round(base + (total - base) * el / span);
  const weeks = Math.max(1, Math.ceil((dayNum(plan.to) - Math.max(dayNum(plan.from), dayNum(today))) / 7));
  return {behind: Math.max(0, should - done), perWeek: Math.ceil((total - done) / weeks), weeks, left: total - done, unit: P[0].u || ''};
}
export function paceText(p) { return p ? `한 주 ${p.perWeek}${p.unit} · 남은 ${p.weeks}주${p.behind > 0 ? ` · 계획보다 ${p.behind}${p.unit} 뒤` : ''}` : ''; }
export const mockAvg = m => (m.s.length ? Math.round(m.s.reduce((n, v) => n + v, 0) / m.s.length) : 0);
export const stageName = i => JOB_STAGES[int(i, 0, JOB_STAGES.length - 1, 0)];

// 이어 둔 Google 할 일의 끝냄: Google이 아는 할 일이면 그 값, 모르면(오래전에 끝냈거나 지워짐) 이 줄의 값.
export function nowDone(item, tasks = null) {
  if (item.task?.id && tasks instanceof Map && tasks.has(item.task.id)) return tasks.get(item.task.id) === 'completed';
  return !!item.done;
}

// ---------- 고치기(새 body를 돌려줌) ----------
const put = (body, key, value) => ({...body, [key]: value});
const at = (list, i, fn) => (list || []).map((x, j) => (j === i ? fn(x) : x));
const drop = (list, i) => (list || []).filter((_, j) => j !== i);
export const B = {
  nowAdd: (b, id, t) => ((b.now || []).length >= NOW_MAX || !text(t) ? b : put(b, 'now', [...(b.now || []), {id, t: text(t)}])),
  nowEdit: (b, i, t) => (text(t) ? put(b, 'now', at(b.now, i, x => ({...x, t: text(t)}))) : b),
  nowDone: (b, i, done) => put(b, 'now', at(b.now, i, x => ({...x, done: !!done}))),
  nowTask: (b, i, taskId) => (idOk(taskId) ? put(b, 'now', at(b.now, i, x => ({...x, task: {id: taskId}}))) : b),
  nowUntask: (b, i) => put(b, 'now', at(b.now, i, ({task, ...x}) => x)),
  nowDrop: (b, i) => put(b, 'now', drop(b.now, i)),
  start: (b, id) => put(b, 'start', id),
  advance: (b, max) => put(b, 'at', Math.min(max, int(b.at, 0, 50, 0) + 1)),
  stepAt: (b, n) => put(b, 'at', int(n, 0, 50, 0)),
  date: (b, key, a, bEnd) => { const dates = {...(b.dates || {})}; if (isDay(a)) dates[key] = isDay(bEnd) && bEnd > a ? {a, b: bEnd} : {a}; else delete dates[key]; return put(b, 'dates', dates); },
  cal: (b, key, eventId) => { const cal = {...(b.cal || {})}; if (idOk(eventId)) cal[key] = {id: eventId}; else delete cal[key]; return put(b, 'cal', cal); },
  check: (b, i, s) => put(b, 'check', at(b.check, i, x => ({...x, s: int(s, 0, 2, 0)}))),
  checkAdd: (b, g, t) => (text(t) && (b.check || []).length < ROWS_MAX ? put(b, 'check', [...(b.check || []), {g: text(g, 20) || '그 밖', t: text(t), s: 0}]) : b),
  // 묶음을 바꾸거나 글을 고친다(상태는 그대로). 빈 글이면 그대로.
  checkSet: (b, i, {g, t}) => (t == null || text(t) ? put(b, 'check', at(b.check, i, x => ({...x, ...(t == null ? {} : {t: text(t)}), ...(g == null ? {} : {g: text(g, 20) || x.g})}))) : b),
  checkDrop: (b, i) => put(b, 'check', drop(b.check, i)),
  prog: (b, i, by) => put(b, 'prog', at(b.prog, i, x => ({...x, done: int(x.done + by * (x.step || 1), 0, x.total, 0)}))),
  progSet: (b, i, {n, u, total}) => put(b, 'prog', at(b.prog, i, x => { const tot = int(total, 1, 99999, x.total); return {...x, n: text(n, 40) || x.n, u: text(u, 8) || x.u, total: tot, done: Math.min(x.done, tot)}; })),
  progAdd: (b, {n, u, total}) => (text(n, 40) && (b.prog || []).length < ROWS_MAX ? put(b, 'prog', [...(b.prog || []), {n: text(n, 40), u: text(u, 8) || '개', done: 0, total: int(total, 1, 99999, 10), step: 1}]) : b),
  progDrop: (b, i) => put(b, 'prog', drop(b.prog, i)),
  planTo: (b, to, today) => put(b, 'plan', {from: isDay(b.plan?.from) ? b.plan.from : today, base: int(b.plan?.base, 0, 1e6, 0), to: isDay(to) ? to : ''}),
  // 남은 날에 다시 나누기: 오늘부터 끝 날까지, 지금까지 한 양을 바탕으로 다시 고르게.
  replan: (b, today) => { const P = (b.prog || []).filter(p => !p.fixed); return put(b, 'plan', {...(b.plan || {}), from: today, base: P.reduce((n, x) => n + Math.min(x.done, x.total), 0)}); },
  mockAdd: (b, d, s) => (isDay(d) ? put(b, 'mocks', [{d, s: s.map(score)}, ...(b.mocks || [])].sort((x, y) => (x.d < y.d ? 1 : -1)).slice(0, ROWS_MAX)) : b),
  mockDrop: (b, i) => put(b, 'mocks', drop(b.mocks, i)),
  mockSet: (b, i, d, s) => (isDay(d) ? B.mockAdd(B.mockDrop(b, i), d, s) : b),
  appSave: (b, i, a) => { const row = {co: text(a.co, 60), pos: text(a.pos, 60), due: isDay(a.due) ? a.due : '', stage: int(a.stage, 0, JOB_STAGES.length - 1, 0), next: text(a.next)}; if (!row.co) return b; return put(b, 'apps', i == null ? [...(b.apps || []), row].slice(0, ROWS_MAX) : at(b.apps, i, () => row)); },
  appDrop: (b, i) => put(b, 'apps', drop(b.apps, i)),
  docBump: (b, i, today) => put(b, 'docs', at(b.docs, i, x => ({...x, v: int(x.v, 1, 999, 1) + 1, d: today}))),
  docSave: (b, i, a) => { const row = {n: text(a.n, 40), v: int(a.v, 1, 999, 1), d: isDay(a.d) ? a.d : '', used: int(a.used, 0, 999, 0)}; if (!row.n) return b; return put(b, 'docs', i == null ? [...(b.docs || []), row].slice(0, ROWS_MAX) : at(b.docs, i, () => row)); },
  docDrop: (b, i) => put(b, 'docs', drop(b.docs, i)),
  linkAdd: (b, k, id) => (!idOk(id) || (b.links || []).some(l => l.k === k && l.id === id) || (b.links || []).length >= ROWS_MAX ? b : put(b, 'links', [...(b.links || []), {k, id}])),
  linkDrop: (b, i) => put(b, 'links', drop(b.links, i)),
  stepAdd: (b, id, n) => (text(n, 40) && (b.steps || []).length < 20 ? put(b, 'steps', [...(b.steps || []), {id, n: text(n, 40), m: '', d: [{k: ''}]}]) : b),
  stepName: (b, i, n) => (text(n, 40) ? put(b, 'steps', at(b.steps, i, x => ({...x, n: text(n, 40)}))) : b),
  // 사람이 만든 단계 지우기: 그 단계의 날짜·일정 연결도 함께 빼고, 지금 단계 자리는 같은 단계를 가리키게 맞춘다(지금 단계를 지우면 그 다음 단계).
  stepDrop: (b, i) => {
    const gone = b.steps?.[i]; if (!gone) return b;
    const rest = drop(b.steps, i), now = int(b.at, 0, 50, 0), keep = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith(`${gone.id}.`)));
    return {...b, steps: rest, at: Math.max(0, Math.min(rest.length - 1, i < now ? now - 1 : now)), ...(b.dates ? {dates: keep(b.dates)} : {}), ...(b.cal ? {cal: keep(b.cal)} : {})};
  },
  done: (b, today) => put(b, 'doneAt', today),
};

// 서버로 보내기 전 마지막 손질: 아는 칸만, 길이·개수 상한, 이어 둔 것은 id만. 모르는 칸은 버린다(다른 판의 화면이 넣은 칸이 섞이지 않게 하는 것이 아니라 크기를 지키는 것).
export function cleanBody(b = {}) {
  const out = {};
  if (typeof b.start === 'string') out.start = text(b.start, 20);
  if (b.at != null) out.at = int(b.at, 0, 50, 0);
  out.now = (b.now || []).slice(0, NOW_MAX).map(x => ({id: text(x.id, 40), t: text(x.t), ...(x.done ? {done: true} : {}), ...(isDay(x.due) ? {due: x.due} : {}), ...(idOk(x.task?.id) ? {task: {id: x.task.id}} : {})})).filter(x => x.t);
  out.check = (b.check || []).slice(0, ROWS_MAX).map(x => ({g: text(x.g, 20), t: text(x.t), s: int(x.s, 0, 2, 0)})).filter(x => x.t);
  out.prog = (b.prog || []).slice(0, ROWS_MAX).map(x => { const total = int(x.total, 1, 99999, 1); return {n: text(x.n, 40), u: text(x.u, 8), done: int(x.done, 0, total, 0), total, step: int(x.step, 1, 999, 1), ...(x.fixed ? {fixed: true} : {})}; }).filter(x => x.n);
  out.plan = {from: isDay(b.plan?.from) ? b.plan.from : '', to: isDay(b.plan?.to) ? b.plan.to : '', base: int(b.plan?.base, 0, 1e6, 0)};
  const pairs = (o, fn) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => /^[A-Za-z0-9_-]{1,40}\.\d$/.test(k)).slice(0, 80).map(([k, v]) => [k, fn(v)]).filter(([, v]) => v));
  const dates = pairs(b.dates, v => (isDay(v?.a) ? (isDay(v.b) ? {a: v.a, b: v.b} : {a: v.a}) : null)), cal = pairs(b.cal, v => (idOk(v?.id) ? {id: v.id} : null));
  if (Object.keys(dates).length) out.dates = dates;
  if (Object.keys(cal).length) out.cal = cal;
  if (Array.isArray(b.mocks)) out.mocks = b.mocks.slice(0, ROWS_MAX).filter(m => isDay(m?.d) && Array.isArray(m.s)).map(m => ({d: m.d, s: m.s.slice(0, 12).map(score)}));
  if (Array.isArray(b.apps)) out.apps = b.apps.slice(0, ROWS_MAX).map(a => ({co: text(a.co, 60), pos: text(a.pos, 60), due: isDay(a.due) ? a.due : '', stage: int(a.stage, 0, JOB_STAGES.length - 1, 0), next: text(a.next)})).filter(a => a.co);
  if (Array.isArray(b.docs)) out.docs = b.docs.slice(0, ROWS_MAX).map(d => ({n: text(d.n, 40), v: int(d.v, 1, 999, 1), d: isDay(d.d) ? d.d : '', used: int(d.used, 0, 999, 0)})).filter(d => d.n);
  out.links = (b.links || []).slice(0, ROWS_MAX).filter(l => (l?.k === 'note' || l?.k === 'file') && idOk(l.id)).map(l => ({k: l.k, id: l.id}));
  if (Array.isArray(b.steps)) out.steps = b.steps.slice(0, 20).map(s => ({id: text(s.id, 40), n: text(s.n, 40), m: text(s.m, 60), d: (Array.isArray(s.d) && s.d.length ? s.d : [{k: ''}]).slice(0, 4).map(x => ({k: text(x?.k, 12)}))})).filter(s => s.id && s.n);
  if (isDay(b.doneAt)) out.doneAt = b.doneAt;
  return out;
}
export const bodyFits = b => JSON.stringify(b).length <= BODY_MAX;
export const cleanName = v => text(v, NAME_MAX);

// 목록 세 묶음(하는 중 · 쉬는 · 끝낸). 휴지통에 든 것은 따로.
export function groups(rows) {
  const live = rows.filter(g => !g.deleted_at);
  return {active: live.filter(g => g.status === 'active'), paused: live.filter(g => g.status === 'paused'), done: live.filter(g => g.status === 'done'), trash: rows.filter(g => g.deleted_at)};
}
