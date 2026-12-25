// 텔레그램 봇 기능 'alerts'(설계 docs/design/tg-bot-commands.md 2.5절, 약속 docs/design/tg-bot-build.md 3절).
// 명령: `한장`(내일 일정의 한 장 — 저녁 알림과 같은 글) · `알림`(예약 목록·끄기) · `알림 15:00 전화하기`(그 시각에 한 번 알리기) · `알림설정`(종류마다 켜기·끄기·시각) · `약속`(기한 지난 약속).
// 단추: 끝냄 · 내일로 · 1시간 뒤 · 10분 뒤 다시 · 지킴 · 됐어 · 이 회의 그만 · 자세히 · 계속 쓰기.
// 예약 실행(5분마다)은 ../alert-engine.mjs의 runTick이 한다. 이 파일은 사용자가 직접 친 명령과 누른 단추만 다룬다.
// 로그를 남기지 않는다. 가족·통화 도구를 부르지 않는다.
import {
  ALERT_KINDS, KIND_ALIASES, fullPrefs, kst, atMs, addDays, hmOf, toMs, clip, briefLines, promiseButtons, appUrlOf, loadGoogle, FORGET_PATH,
} from '../alert-engine.mjs';
import { undoRetry } from '../core.mjs';
import { parseWhen } from '../commands.mjs';
import { isSheetEvent, readSheet, buildSheet, plain } from '../event-sheet.mjs';

const MIN = 60 * 1000;
const ITEM_ROWS = 10;
export const PROMISE_UNDO_TTL = 10 * 60; // [되돌리기] 단추는 10분만(초). DB도 10분이 지나면 거절한다.

// DB가 준 거절 코드를 사용자 글로. 저장됐는지 모르면 만들었다고 하지 않는다.
export function failText(code) {
  switch (code) {
    case 'UNKNOWN': return '확인 못 했어요. 잠시 뒤 `알림`으로 다시 확인해 주세요.';
    case 'RATE_LIMITED': return '잠시 뒤에 다시 해 주세요(오늘 쓸 수 있는 횟수를 넘었어요).';
    case 'NOT_READY': return '아직 준비 중인 기능이에요.';
    case 'CHANGED': case 'NOT_FOUND': return '그사이 바뀌었거나 이미 처리됐어요.';
    case 'FULL': return '예약된 알림이 너무 많아요. `알림`에서 몇 개를 끄고 다시 해 주세요.';
    case 'BAD_INPUT': return '알아듣지 못했어요.';
    case 'CLOSED': return '이 단추는 지금 꺼져 있어요. 앱에서 해 주세요.';
    case 'NOT_CONNECTED': return '구글 연결을 확인해 주세요(앱 설정).';
    default: return '할 수 없어요. 연결이 꺼졌으면 앱 설정에서 다시 켜 주세요.';
  }
}
const fail = r => ({ text: failText(r?.code) });

// `15:00` · `15시` · `오후 3시` · `오후 3시 30분` · `오전 9:10` → 'HH:MM' | null
export function parseTime(word) {
  const s = String(word || '').replace(/\s+/g, '');
  let m = /^(오전|오후)?(\d{1,2})(?::|시)(\d{1,2})?분?$/.exec(s);
  if (!m) return null;
  let h = Number(m[2]);
  const mi = m[3] === undefined ? 0 : Number(m[3]);
  if (m[1] === '오후' && h < 12) h += 12;
  if (m[1] === '오전' && h === 12) h = 0;
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

// `알림` 뒤의 글을 { at(ms), text }로. 날짜 말은 오늘·내일·모레만, 시각이 이미 지났고 날짜 말이 없으면 내일.
//   못 알아들으면 { error } — 만들지 않고 되묻는다.
export function parseOnce(title, now) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { error: 'empty' };
  let i = 0;
  let plus = null;
  const dayWord = { 오늘: 0, 내일: 1, 모레: 2 }[words[0]];
  if (dayWord !== undefined) { plus = dayWord; i = 1; }
  let hm = null;
  for (const n of [3, 2, 1]) { // '오후 3시 30분'처럼 띄어 쓴 시각도 받는다.
    const t = parseTime(words.slice(i, i + n).join(''));
    if (t && words.length >= i + n) { hm = t; i += n; break; }
  }
  if (!hm) return { error: 'time' };
  const text = clip(words.slice(i).join(' '), 200);
  if (!text) return { error: 'text' };
  const today = kst(now).day;
  let at = atMs(addDays(today, plus ?? 0), hm);
  if (plus === null && at <= now) at = atMs(addDays(today, 1), hm);
  if (at <= now) return { error: 'past' };
  return { at, text };
}

const whenText = (ms, now) => {
  const d = kst(ms).day;
  const today = kst(now).day;
  const word = d === today ? '오늘' : d === addDays(today, 1) ? '내일' : d.slice(5).replace('-', '/');
  return `${word} ${hmOf(ms)}`;
};

async function listItems(ctx) {
  const r = await ctx.tool('tgb_alerts_get', {});
  if (!r?.ok) return fail(r);
  const now = toMs(ctx.now()) ?? Date.now();
  const items = Array.isArray(r.data?.items) ? r.data.items : [];
  if (!items.length) return { text: '예약된 알림이 없어요.\n`알림 15:00 전화하기`처럼 쓰면 그 시각에 한 번 알려요.' };
  const shown = items.slice(0, ITEM_ROWS);
  const lines = shown.map((it, i) => `${i + 1}. ${whenText(toMs(it.at), now)} · ${it.kind === 'task' ? '할 일 알림' : clip(it.text || '', 60)}`);
  if (items.length > shown.length) lines.push(`외 ${items.length - shown.length}개`);
  const buttons = [];
  for (let i = 0; i < shown.length; i += 5) buttons.push(shown.slice(i, i + 5).map((it, j) => ({ label: `${i + j + 1} 끄기`, action: 'alerts.item_off', data: { item: it.id } })));
  return { text: ['예약된 알림', ...lines].join('\n'), buttons };
}

async function addOnce(ctx, cmd) {
  const now = toMs(ctx.now()) ?? Date.now();
  const p = parseOnce([cmd.title, cmd.body].filter(Boolean).join(' '), now);
  if (p.error) {
    return { text: p.error === 'past' ? '이미 지난 시각이에요. 시각을 다시 써 주세요.' : '시각과 내용을 함께 써 주세요. 예: `알림 15:00 전화하기`, `알림 내일 오전 9시 서류 챙기기`' };
  }
  const r = await ctx.tool('tgb_alert_time_set', { text: p.text, at: new Date(p.at).toISOString() });
  if (!r?.ok) return fail(r);
  return { text: `알림 예약했어요 · ${whenText(p.at, now)} · ${p.text}`, buttons: [[{ label: '끄기', action: 'alerts.item_off', data: { item: r.data?.id } }]] };
}

function prefsReply(saved) {
  const prefs = fullPrefs(saved);
  const lines = ['알림 설정'];
  const buttons = [];
  let row = [];
  for (const [kind, base] of Object.entries(ALERT_KINDS)) {
    const p = prefs[kind];
    lines.push(`${p.on ? '켬' : '끔'} · ${base.label}${p.time ? ` ${p.time}` : ''}`);
    row.push({ label: `${base.word} ${p.on ? '끄기' : '켜기'}`, action: 'alerts.pref_set', data: { kind, on: !p.on }, reuse: true });
    if (row.length === 2) { buttons.push(row); row = []; }
  }
  if (row.length) buttons.push(row);
  lines.push('', '시각 바꾸기: `알림설정 아침 08:00` · 끄기: `알림설정 저녁 끄기`', '밤 10시~아침 7시에는 내가 시각을 정한 알림과 일정 알림만 보내요.');
  return { text: lines.join('\n'), buttons };
}

async function prefsCommand(ctx, cmd) {
  const words = String(cmd.title || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) {
    const r = await ctx.tool('tgb_alerts_get', {});
    return r?.ok ? prefsReply(r.data?.prefs) : fail(r);
  }
  const kind = KIND_ALIASES[words[0].replace(/\s+/g, '')];
  const rest = words.slice(1).join('');
  if (!kind || !rest) return { text: '예: `알림설정 아침 08:00`, `알림설정 저녁 끄기`\n종류: 아침 · 하루전 · 당일 · 일정 · 할일 · 저녁 · 약속' };
  const args = { kind };
  if (rest === '끄기' || rest === '끔') args.on = false;
  else if (rest === '켜기' || rest === '켬') args.on = true;
  else {
    const hm = parseTime(rest);
    if (!hm) return { text: '시각을 알아듣지 못했어요. 예: `알림설정 아침 08:00`' };
    if (!ALERT_KINDS[kind].time) return { text: `${ALERT_KINDS[kind].label}은 시각을 바꿀 수 없어요. 켜기·끄기만 돼요.` };
    args.time = hm;
    args.on = true;
  }
  const r = await ctx.tool('tgb_alerts_set', args);
  return r?.ok ? prefsReply(r.data?.prefs) : fail(r);
}

async function promisesCommand(ctx) {
  const r = await ctx.tool('tgb_waiting_list', {});
  if (!r?.ok) return fail(r);
  const rows = Array.isArray(r.data?.rows) ? r.data.rows : [];
  const url = appUrlOf(ctx, FORGET_PATH);
  if (!rows.length) return { text: r.data?.hidden > 0 ? `기한이 지난 약속 ${r.data.hidden}건은 앱에서 보세요.` : '기한이 지난 약속이 없어요.', buttons: url && r.data?.hidden > 0 ? [[{ label: '앱에서 열기', url }]] : [] };
  const canClose = r.data?.can_close === true;
  const shown = rows.slice(0, 5);
  const lines = [`기한이 지난 약속 ${r.data?.count ?? rows.length}건`];
  shown.forEach((p, i) => lines.push(`${i + 1}. ${clip(p.title || '(제목 없음)', 100)}${p.who ? ` · ${clip(p.who, 30)}` : ''}${p.due ? ` · ${String(p.due).slice(5).replace('-', '/')}` : ''}`));
  if ((r.data?.count ?? rows.length) > shown.length) lines.push(`그 밖 ${(r.data?.count ?? rows.length) - shown.length}건`);
  if (r.data?.hidden > 0) lines.push(`내용을 넣지 않은 약속 ${r.data.hidden}건은 앱에서 보세요.`);
  const buttons = canClose
    ? shown.map((p, i) => [{ label: `${i + 1} 지킴`, action: 'alerts.promise_close', data: { id: p.id, to: 'fulfilled' } }, { label: `${i + 1} 됐어`, action: 'alerts.promise_close', data: { id: p.id, to: 'cancelled' } }])
    : promiseButtons(null, false, url);
  return { text: lines.join('\n'), buttons };
}

// `한장`: 내일 · `한장 오늘`·`한장 12/28`: 그날 · `한장 가상지부`: 그 조직. 저녁 알림과 같은 글이고, 읽기만 한다.
const SHEET_EVENTS = 12; // 한 번에 살펴볼 일정 수
const SHEET_REPLIES = 8; // 한 번에 보낼 한 장 수(core는 답 10개까지 보낸다)
async function openTasksOf(ctx, google) {
  if (!google) return null;
  const r = await google.listTasks(ctx, { done: false });
  return r?.ok ? r.tasks : null;
}
const sheetFail = code => ({ text: code === 'UNKNOWN' ? '지금은 못 읽었어요. 잠시 뒤 다시 해 주세요.' : failText(code) });
export async function sheetCommand(ctx, cmd, deps = {}) {
  const now = toMs(ctx.now()) ?? Date.now();
  const words = String(cmd.title || '').trim();
  const google = deps.google === undefined ? await loadGoogle() : deps.google;
  const when = words ? parseWhen(words, now) : null;
  if (when?.unknown) return { text: '날짜를 못 알아들었어요. 예: `한장`, `한장 오늘`, `한장 12/28`, `한장 가상지부`' };
  if (words && !(when.date && !when.time && !when.rest)) {
    const got = await readSheet(ctx, { title: words });
    if (!got.ok) return sheetFail(got.code);
    if (got.match === 'many') return { text: `이름이 여럿에 맞아요: ${got.orgs.map(n => plain(n, 30)).join(', ')}
하나만 써 주세요.` };
    if (got.match === 'none') return { text: `'${plain(words, 40)}'에 맞는 담당조직을 찾지 못했어요.` };
    if (!got.sheet) return { text: `${plain(got.orgs[0], 40)}에는 아직 모인 기록이 없어요.` };
    return buildSheet({ sheet: got.sheet, tasks: await openTasksOf(ctx, google), now });
  }
  const today = kst(now).day;
  const day = when?.date || addDays(today, 1);
  const label = day === today ? '오늘' : day === addDays(today, 1) ? '내일' : day.slice(5).replace('-', '/');
  if (!google) return { text: failText('NOT_READY') };
  const from = atMs(day, '00:00');
  const list = await google.listEvents(ctx, new Date(from).toISOString(), new Date(from + 24 * 60 * MIN).toISOString(), { ownOnly: true });
  if (!list?.ok) return sheetFail(list?.code === 'UNAVAILABLE' ? 'UNKNOWN' : list?.code);
  // 오늘 것은 이미 끝난 일정을 뺀다.
  const events = list.events.filter(e => e.own !== false && isSheetEvent(e, day) && !(day === today && Number.isFinite(e.endMs) && e.endMs <= now));
  if (!events.length) return { text: `${label}은 시각 있는 업무 일정이 없어요.` };
  const found = [];
  let failed = '';
  for (const e of events.slice(0, SHEET_EVENTS)) {
    const got = await readSheet(ctx, { title: e.title, orgs: e.organizationIds });
    if (!got.ok) { failed = got.code; break; }
    if (got.sheet) found.push({ event: e, sheet: got.sheet });
  }
  if (!found.length) return failed ? sheetFail(failed) : { text: `${label} 일정 ${events.length}개 가운데 한 장이 있는 일정이 없어요. 일정에 조직을 붙이거나 제목에 조직 이름을 쓰면 찾아요.` };
  const tasks = await openTasksOf(ctx, google);
  const replies = found.slice(0, SHEET_REPLIES).map(x => buildSheet({ ...x, tasks, now }));
  if (failed) replies.push({ text: '나머지 일정은 지금 못 읽었어요. 잠시 뒤 다시 해 주세요.' });
  else if (found.length > SHEET_REPLIES || events.length > SHEET_EVENTS) replies.push({ text: '일정이 많아 앞의 것만 보냈어요. 나머지는 `한장 조직이름`으로 보세요.' });
  return replies;
}

// 구글 쓰기(끝냄·내일로)는 5번 갈래 함수를 그대로 쓴다. 사용자가 단추를 눌렀을 때만 부른다.
async function googleDo(name, ctx, ...args) {
  const g = await loadGoogle();
  if (!g || typeof g[name] !== 'function') return { ok: false, code: 'NOT_READY' };
  try { return await g[name](ctx, ...args); } catch { return { ok: false, code: 'UNKNOWN' }; }
}

export const feature = Object.freeze({
  id: 'alerts',
  commands: {
    알림: { help: '예약된 알림 보기 · `알림 15:00 전화하기`는 그 시각에 한 번 알리기', run: (ctx, cmd) => (String(cmd.title || '').trim() || String(cmd.body || '').trim() ? addOnce(ctx, cmd) : listItems(ctx)) },
    알림설정: { help: '알림 종류마다 켜기·끄기와 시각', run: prefsCommand },
    약속: { help: '기한이 지난 약속 보기', run: promisesCommand },
    한장: { help: '내일 일정마다 지난 경과·안 지킨 약속·할 일·쓸 근거', run: (ctx, cmd) => sheetCommand(ctx, cmd) },
  },
  actions: {
    // 할 일 끝냄: 구글 할 일을 끝낸 것으로. 딸린 시각 알림이 있으면 닫는다.
    'alerts.task_done': async (ctx, data) => {
      const r = await googleDo('setTaskDone', ctx, String(data?.id || ''), true);
      if (!r?.ok) return fail(r);
      if (data?.item) await ctx.tool('tgb_alert_time_set', { id: data.item, state: 'done' });
      await ctx.tool('tgb_alert_mark', { stale: true });
      return { text: `끝냈어요 · ${clip(r.task?.title || '', 100)}` };
    },
    // 내일로: 구글 할 일의 날짜를 내일로. 딸린 시각 알림은 같은 시각으로 내일에 다시 건다.
    'alerts.task_tomorrow': async (ctx, data) => {
      const now = toMs(ctx.now()) ?? Date.now();
      const tomorrow = addDays(kst(now).day, 1);
      const r = await googleDo('moveTask', ctx, String(data?.id || ''), tomorrow);
      if (!r?.ok) return fail(r);
      if (data?.item) await ctx.tool('tgb_alert_time_set', { id: data.item, plus_days: 1 });
      await ctx.tool('tgb_alert_mark', { stale: true });
      return { text: `내일로 옮겼어요 · ${clip(r.task?.title || '', 100)}` };
    },
    // 1시간 뒤: 그 예약을 지금부터 n분 뒤로 다시 건다.
    'alerts.item_later': async (ctx, data) => {
      const now = toMs(ctx.now()) ?? Date.now();
      const minutes = Math.min(Math.max(Number(data?.minutes) || 60, 5), 24 * 60);
      const r = await ctx.tool('tgb_alert_time_set', { id: data?.item, at: new Date(now + minutes * MIN).toISOString() });
      return r?.ok ? { text: `${hmOf(now + minutes * MIN)}에 다시 알릴게요.` } : fail(r);
    },
    // 10분 뒤 다시(일정 알림): 일정 제목으로 한 번짜리 알림을 건다. 일정 시작 뒤면 걸지 않는다.
    'alerts.event_again': async (ctx, data) => {
      const now = toMs(ctx.now()) ?? Date.now();
      const at = now + 10 * MIN;
      const start = Number(data?.start);
      const text = clip(`${Number.isFinite(start) ? `${hmOf(start)} ` : ''}${data?.title || '일정'}`, 200);
      const r = await ctx.tool('tgb_alert_time_set', { text, at: new Date(at).toISOString() });
      return r?.ok ? { text: `${hmOf(at)}에 다시 알릴게요.` } : fail(r);
    },
    'alerts.item_off': async (ctx, data) => {
      const r = await ctx.tool('tgb_alert_time_set', { id: data?.item, state: 'cancelled' });
      return r?.ok ? { text: '알림을 껐어요.' } : fail(r);
    },
    'alerts.pref_set': async (ctx, data) => {
      const r = await ctx.tool('tgb_alerts_set', { kind: data?.kind, on: data?.on === true });
      return r?.ok ? { ...prefsReply(r.data?.prefs), edit: true } : fail(r);
    },
    // 이 회의 그만: 그 일정의 준비 알림(하루 전·당일)을 더 보내지 않는다. 30분 전 일정 알림은 그대로 간다.
    'alerts.meeting_mute': async (ctx, data) => {
      const r = await ctx.tool('tgb_alerts_set', { mute: String(data?.id || '') });
      return r?.ok ? { text: '이 회의의 준비 알림을 그만 보낼게요. 시작 30분 전 일정 알림은 그대로 가요.' } : fail(r);
    },
    // 자세히: 이어진 조직의 기록을 더 길게(8개까지).
    'alerts.meeting_more': async (ctx, data) => {
      const r = await ctx.tool('tgb_meeting_brief', { title: String(data?.title || ''), limit: 8 });
      if (!r?.ok) return fail(r);
      const lines = briefLines(r.data, `${clip(r.data?.orgs?.[0] || '조직', 30)} 최근 기록`, 8);
      return { text: [clip(data?.title || '', 100), ...(lines.length ? lines : ['', '이어진 조직 기록을 찾지 못했어요.'])].join('\n') };
    },
    // 지킴·됐어(2026-12-24 사용자 결정으로 봇에서도 연다): 앱의 지난 약속 줄과 같은 서버 함수를 쓴다(옛 약속은 대체됨 + 상태만 바꾼 새 약속, 지우기 없음).
    // 직접 누른 단추만 여기로 온다(전달된 글·다른 사람 글은 core가 막는다). 누른 그 줄 하나만 처리하고, 10분 동안 [되돌리기]를 붙인다.
    // 두 번 누름·옛 단추·그사이 앱에서 바뀐 줄은 DB가 거절하고 그대로 알린다. 서버에서 꺼 둔 작업공간(CLOSED)은 앱으로 안내.
    'alerts.promise_close': async (ctx, data) => {
      const to = data?.to === 'fulfilled' ? 'fulfilled' : data?.to === 'cancelled' ? 'cancelled' : null;
      if (!to) return { text: failText('BAD_INPUT') };
      const r = await ctx.tool('tgb_commitment_close', { id: String(data?.id || ''), to });
      if (!r?.ok) {
        const url = appUrlOf(ctx, FORGET_PATH);
        if (r?.code === 'CLOSED') return { text: failText('CLOSED'), buttons: url ? [[{ label: '앱에서 열기', url }]] : [] };
        if (r?.code === 'CHANGED' || r?.code === 'NOT_FOUND') return { text: '이미 처리됐거나 그사이 앱에서 바뀐 약속이에요. `약속`으로 다시 확인해 주세요.' };
        return fail(r);
      }
      const made = typeof r.data?.id === 'string' ? r.data.id : '';
      return {
        text: `${to === 'fulfilled' ? '지킴' : '됐어'}으로 닫았어요.${made ? ' 10분 안에는 되돌릴 수 있어요.' : ''}`,
        buttons: made ? [[{ label: '되돌리기', action: 'alerts.promise_undo', data: { id: made }, ttl: PROMISE_UNDO_TTL }]] : [],
      };
    },
    // 되돌리기: 이 봇에서 방금(10분 안) 닫은 것만. 새 약속은 폐기, 옛 약속은 다시 기다림으로(앱 알림 [되돌리기]와 같은 서버 함수).
    'alerts.promise_undo': async (ctx, data) => {
      const id = String(data?.id || '');
      const r = await ctx.tool('tgb_commitment_close', { id, to: 'undo' });
      if (!r?.ok) {
        const unsure = data?.unsure === true;
        if (r?.code === 'UNKNOWN') return undoRetry('되돌렸는지 확인하지 못했어요. 다시 눌러 주세요.', 'alerts.promise_undo', { id, unsure: true });
        if (r?.code === 'RATE_LIMITED') return undoRetry('잠깐만요. 너무 자주 불렀어요. 조금 뒤에 다시 눌러 주세요.', 'alerts.promise_undo', { id, ...(unsure ? { unsure } : {}) });
        if (r?.code === 'NOT_FOUND') return { text: '되돌릴 수 있는 10분이 지났거나 이미 되돌렸어요.' };
        if (r?.code === 'CHANGED') return { text: '그사이 앱에서 바뀌어서 되돌리지 못했어요. 앱에서 확인해 주세요.' };
        const url = appUrlOf(ctx, FORGET_PATH);
        return r?.code === 'CLOSED' ? { text: failText('CLOSED'), buttons: url ? [[{ label: '앱에서 열기', url }]] : [] } : fail(r);
      }
      return { text: '되돌렸어요. 약속이 다시 기다리는 중이에요.' };
    },
    // 계속 쓰기: 단추를 누른 것 자체가 직접 사용으로 세어진다(세는 것은 core·DB). 여기서는 답만 한다.
    'alerts.keep_using': async () => ({ text: '계속 쓸게요. 잠기지 않아요.' }),
  },
});
