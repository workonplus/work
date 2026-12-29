// 일정 전 한 장(이슈 #4696, 2026-12-25 사용자 결정: 전용 텔레그램 봇으로). 설계 docs/design/ledger-commitment-auto.md 2.3절, 고른 안 docs/design/approved/event-sheet-bot.md.
// 저녁 알림(alert-engine.mjs)과 `한장` 명령(features/alerts.mjs)이 같은 글을 만들게 고르기·글 만들기를 한 곳에 둔다.
// - 기록은 받은 ctx.tool('tgb_meeting_brief', {sheet:true, …})로만 읽는다(봇 연결의 위임 열쇠·주인만). 서버 키를 쓰지 않고 아무것도 저장하지 않는다.
// - AI를 부르지 않는다. 기록 글은 자료다: 풀이하거나 실행하지 않고 한 줄 글자로만 옮긴다.
// - 글은 꾸밈 없는 일반 글자로 나간다(core가 parse_mode를 쓰지 않음). 로그를 남기지 않는다(제목·이름·본문).

const KST = 9 * 3600 * 1000;
export const SHEET_ROWS = 5;
export const SHEET_TEXT_MAX = 4096; // 텔레그램 메시지 하나의 글자 한도
const LINE_MAX = 160;
const TURN = Object.freeze({ settled: '타결', collapsed: '결렬', passed: '가결', setback: '후퇴' });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// 한 줄 글자로: 줄바꿈·제어 글자·글 방향을 바꾸는 글자·짝 없는 대리 글자를 없애고, 텔레그램이 누를 수 있는 명령으로 만드는 '/영문'의 빗금을 전각으로 바꾼다.
export function plain(value, max = LINE_MAX) {
  const s = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\p{Surrogate}/gu, '').replace(/(^|[^\p{L}\p{N}:/.<>])\/(?=[A-Za-z])/gu, '$1／').replace(/\s+/g, ' ').trim();
  const chars = Array.from(s);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : s;
}
// 이름 맞추기용(app/record-window-model.mjs cleanName과 같음).
const compact = s => String(s ?? '').replace(/[\s·.,()[\]]/g, '');
const dayOf = ms => new Date(ms + KST).toISOString().slice(0, 10);
const clock = ms => new Date(ms + KST).toISOString().slice(11, 16);

function dateText(day, precision, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return '';
  if (precision === 'year') return `${day.slice(0, 4)}년`;
  if (precision === 'month') return day.slice(0, 7);
  const text = day.slice(0, 4) === dayOf(now).slice(0, 4) ? day.slice(5).replace('-', '/') : day;
  return precision === 'range' ? `${text}부터` : text;
}
const marks = (row, extra = []) => {
  const list = [...extra, row.call ? '통화' : '', row.internal ? '내부용' : '', row.check ? '확인필요' : ''].filter(Boolean);
  return list.length ? ` (${list.join('·')})` : '';
};

// 저녁 알림 대상: 내일, 업무 달력, 시각 있는 일정, '이 회의 그만'을 누르지 않은 것. 되풀이 일정도 넣는다.
export const isSheetEvent = (e, day) => !!e && e.work === true && e.allDay !== true && e.day === day && Number.isFinite(e.startMs);
// 하루 한 번: 열쇠에 시작 시각을 넣지 않는다(알림을 보낸 뒤 시각이 바뀌어도 같은 날 저녁에 또 보내지 않는다).
export const sheetKey = (today, e) => `sheet:${today}:${e.id}`;
export const orgIds = value => [...new Set((Array.isArray(value) ? value : []).map(v => String(v).toLowerCase()).filter(v => UUID.test(v)))].slice(0, 10);

// 한 장 재료 읽기. → { ok: true, sheet } (맞는 기록이 없으면 sheet null, match = 'none'·'many') | { ok: false, code, again }
//   again = 잠깐의 실패라 다시 읽어 볼 만함. 서버가 새 입력을 아직 모르면(BAD_INPUT) 준비 전으로 본다.
export async function readSheet(ctx, { title, orgs = [] }) {
  const ids = orgIds(orgs);
  const r = await ctx.tool('tgb_meeting_brief', { sheet: true, title: plain(title, 200) || '(제목 없음)', ...(ids.length ? { orgs: ids } : {}) });
  if (!r?.ok) {
    const code = r?.code || 'UNKNOWN';
    return { ok: false, code: code === 'BAD_INPUT' ? 'NOT_READY' : code, again: code === 'UNKNOWN' || code === 'RATE_LIMITED' };
  }
  const d = r.data;
  if (!d || d.sheet !== true) return { ok: false, code: 'NOT_READY', again: false };
  return { ok: true, sheet: d.found === true ? d : null, match: d.match, orgs: Array.isArray(d.orgs) ? d.orgs : [] };
}

// 우리 할 일: 그 조직에 이어진 구글 할 일과 제목에 조직·상대 이름이 든 것(끝낸 것 빼고, 받은 차례 = 날짜순).
export function ourTasks(tasks, sheet) {
  const ids = new Set(Array.isArray(sheet?.task_ids) ? sheet.task_ids.map(String) : []);
  const words = (Array.isArray(sheet?.task_words) ? sheet.task_words : []).map(compact).filter(w => w.length >= 2);
  return (Array.isArray(tasks) ? tasks : []).filter(t => t && t.id && !t.done && (ids.has(String(t.id)) || words.some(w => compact(t.title).includes(w))));
}

// 끝내지 않은 할 일 전체(null = 못 읽음). 구글 읽기가 실패하거나 예외를 던져도 한 장은 할 일 묶음만 빼고 보낸다.
// onFail: 못 읽은 답을 보고 싶은 곳(알림 엔진의 권한 빠짐 판정)만 준다.
export async function readOpenTasks(ctx, google, onFail = null) {
  try {
    const r = google ? await google.listTasks(ctx, { done: false }) : null;
    if (r?.ok && Array.isArray(r.tasks)) return r.tasks;
    onFail?.(r);
    return null;
  } catch { return null; }
}

// 일정에 붙인 조직이 여럿이면 줄 맨 앞에 어느 조직 것인지 적는다(하나면 서버가 이름을 주지 않아 빈 글자).
const orgMark = names => { const s = (Array.isArray(names) ? names : [names]).map(n => plain(n, 40)).filter(Boolean).join(', '); return s ? `[${s}] ` : ''; };
function taskOrgs(sheet, task) {
  const linked = sheet?.task_orgs?.[String(task.id)];
  if (linked) return linked;
  const title = compact(task.title);
  return [...new Set(Object.entries(sheet?.word_orgs || {}).filter(([w]) => compact(w).length >= 2 && title.includes(compact(w))).flatMap(([, names]) => names))];
}

const rows = value => (Array.isArray(value) ? value : []).filter(r => r && typeof r === 'object').slice(0, SHEET_ROWS);

// 한 장 글. tasks: 할 일 목록 전체(null = 구글을 못 읽음). event가 없으면(이름으로 물었을 때) 조직 이름이 머리다.
// 4,096자를 넘으면 줄이 가장 많은 묶음의 맨 아래 줄부터 한 줄씩 뺀다(줄 가운데를 자르지 않는다).
export function buildSheet({ event = null, sheet, tasks = null, now, max = SHEET_TEXT_MAX }) {
  const today = dayOf(now);
  const orgNames = (Array.isArray(sheet.orgs) ? sheet.orgs : []).map(n => plain(n, 40)).filter(Boolean).slice(0, 5).join(', ');
  const head = [];
  if (event) {
    const word = event.day === today ? '오늘' : event.day === dayOf(now + 86400000) ? '내일' : dateText(event.day, 'day', now);
    head.push(`${word} ${clock(event.startMs)} ${plain(event.title, 120)} · 한 장`);
    if (event.location) head.push(`장소 ${plain(event.location, 80)}`);
    if (orgNames) head.push(`조직 ${orgNames}`);
  } else head.push(`${orgNames} · 한 장`);

  const mine = tasks === null ? [] : ourTasks(tasks, sheet);
  const shown = mine.slice(0, SHEET_ROWS);
  const late = rows(sheet.promises);
  const lateCount = Math.max(late.length, Number(sheet.promise_count) || 0);
  const join = (...parts) => parts.filter(Boolean).join(' ');
  const parts = [
    {
      title: () => '지난 경과',
      lines: rows(sheet.past).map(r => `- ${orgMark(r.org)}${join(dateText(r.date, r.precision, now), plain(r.title))}${marks(r, [r.kind === 'decision' ? '결정' : '', TURN[r.turn] || ''])}`),
    },
    {
      title: () => `안 지킨 약속 ${lateCount}건`, rest: n => (lateCount > n ? `그 밖 ${lateCount - n}건` : ''),
      lines: late.map(r => `- ${orgMark(r.org)}${plain(r.title)} · ${[plain(r.who, 40), r.due ? `기한 ${dateText(r.due, 'day', now)}` : '', `${Math.max(1, Number(r.times) || 1)}번 약속`].filter(Boolean).join(' · ')}${marks(r)}`),
    },
    {
      title: () => '우리 할 일', rest: n => (mine.length > n ? `외 ${mine.length - n}개` : ''), tasks: true,
      lines: shown.map((t, i) => `${i + 1}. ${orgMark(taskOrgs(sheet, t))}${plain(t.title)}${t.due ? ` (${dateText(t.due, 'day', now)}${t.due < today ? ' 지남' : ''})` : ''}`),
      note: tasks === null ? '할 일은 지금 못 읽었어요.' : '',
    },
    {
      title: () => '쓸 근거',
      lines: rows(sheet.evidence).map(r => { const from = [dateText(r.date, r.precision, now), plain(r.source, 60)].filter(Boolean).join(', '); return `- ${orgMark(r.org)}${plain(r.title)}${from ? ` — ${from}` : ''}${marks(r)}`; }),
    },
  ];
  let cut = 0;
  const render = () => {
    const out = [...head];
    for (const p of parts) {
      const rest = p.rest?.(p.lines.length) || '';
      if (!p.lines.length && !p.note && !rest) continue;
      out.push('', p.title(), ...p.lines, ...(rest ? [rest] : []), ...(p.note ? [p.note] : []));
    }
    if (cut) out.push('', `길어서 ${cut}줄을 뺐어요.`);
    return out.join('\n');
  };
  let text = render();
  while (text.length > max) {
    const longest = parts.reduce((a, b) => (b.lines.length >= a.lines.length ? b : a));
    if (!longest.lines.length) break;
    longest.lines.pop();
    cut += 1;
    text = render();
  }
  // 줄에 남은 할 일만 단추를 붙인다(번호 = 줄 번호).
  const kept = shown.slice(0, parts.find(p => p.tasks).lines.length);
  // 한 장은 저녁 알림 바로 뒤에 오므로 '가장 최근 목록'으로 치지 않는다(latest: false). 이 글에 답장으로 쓰면 이 글의 번호를 쓴다.
  return { text, tasks: { list: kept.map(t => ({ id: String(t.id) })), numbered: true, latest: false }, buttons: kept.length ? [kept.map((t, i) => ({ label: `${i + 1} 끝냄`, action: 'alerts.task_done', data: { id: String(t.id) } }))] : [] };
}
