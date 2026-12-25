// CAL-반복일정수정(요청 #5206): 반복 일정을 [이 일정만 / 이후 모두 / 전체]로 고치고 지우고 되돌린다.
// Google 규칙 그대로: 전체 = 본 일정(recurringEventId)을 고친다 · 이후 모두 = 앞 묶음을 그 회차 바로 앞에서 끝내고(UNTIL) 새 묶음을 만든다 ·
// 이 일정만 = 그 회차를 고친다. 첫 회차의 '이후 모두'는 전체와 같다.
// - 시각·날짜는 화면이 보낸 값과 그 회차의 차이만 본 일정에 더한다(회차 날짜를 본 일정에 덮지 않는다). 시간대는 본 일정 것 그대로.
// - 이후 모두는 두 번 쓴다: ① 새 묶음 만들기(요청마다 정해지는 id) → ② 앞 묶음 끝내기(읽은 판일 때만). ②가 안 되면 ①을 지워
//   원래대로 둔다. 지우지도 못했으면 '두 벌일 수 있음'을 답하고, 같은 요청을 다시 보내면 ①은 이미 있으니 ②부터 이어서 한다.
//   먼저 만들고 나중에 끝내므로 중간에 멈춰도 일정이 사라지지 않는다.
// - 같은 요청(request_id)이 두 번 오면 본 일정에 적어 둔 표시(won_req)로 알아보고 다시 쓰지 않는다.
// - 쓰기는 읽은 판(etag)일 때만(If-Match). 그사이 다른 곳에서 바뀌었으면 덮지 않고 거절한다.
// - 초대 메일은 지금처럼 보내지 않는다(sendUpdates=none). 참석자 목록은 새 묶음에 그대로 옮기되 화면에는 주지 않는다.
// - 권한: 부른 사람 자기 Google 토큰으로만 부른다(남의 캘린더·읽기 전용 캘린더는 Google이 거절). 초대받은 일정은 묶음째 고치지 않는다.
import * as R from '../_shared/calendar-recurrence.mjs';

const API = 'https://www.googleapis.com/calendar/v3';
const enc = encodeURIComponent;
const ZONE = 'Asia/Seoul';
const MAX_PAGES = 8, MAX_CARRY = 40, MAX_UNDO_STEPS = 160, WINDOW = 2 * 366 * R.DAY;
const FIELDS = ['summary', 'description', 'location', 'colorId', 'transparency', 'visibility'];
const CHANGED = '다른 곳에서 바뀐 일정이에요. 다시 열어 확인해 주세요.';
const LOCKED = '초대받은 일정은 이 일정만 고칠 수 있어요.';
const TOO_MANY = '따로 고친 회차가 많아 한 번에 바꿀 수 없어요. Google 캘린더에서 고쳐 주세요.';
const stop = (message: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(message), extra);
const priv = (e: any) => e?.extendedProperties?.private || {};
const recurring = (e: any) => !!(e?.recurringEventId || e?.recurrence?.length);
const fileIds = (e: any) => (Array.isArray(e?.attachments) ? e.attachments : []).map((a: any) => a?.fileId).join(',');

type Ctx = { token: string; calendarId: string; db: any };
type Deps = { fetch?: typeof fetch; norm: (e: any, calendarId: string) => any; randomId?: () => string };

export function createSeries(deps: Deps) {
  const doFetch = deps.fetch || fetch;
  async function call(ctx: Ctx, url: string, { method = 'GET', body, etag }: any = {}) {
    let r: Response;
    try {
      r = await doFetch(url, { method, headers: { Authorization: `Bearer ${ctx.token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(etag ? { 'If-Match': etag } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch { return { ok: false, status: 0, data: {} as any }; }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) console.error('google-calendar series request failed', { status: r.status, method });
    return { ok: r.ok, status: r.status, data };
  }
  const events = (ctx: Ctx, calendarId = ctx.calendarId) => `${API}/calendars/${enc(calendarId)}/events`;
  const write = (extra: Record<string, string> = {}) => '?' + new URLSearchParams({ sendUpdates: 'none', supportsAttachments: 'true', ...extra });
  const get = (ctx: Ctx, id: string) => call(ctx, `${events(ctx)}/${enc(id)}`);
  const patch = (ctx: Ctx, id: string, body: unknown, etag?: string) => call(ctx, `${events(ctx)}/${enc(id)}${write()}`, { method: 'PATCH', body, etag });
  const del = (ctx: Ctx, id: string, etag?: string) => call(ctx, `${events(ctx)}/${enc(id)}?sendUpdates=none`, { method: 'DELETE', etag });
  const gone = (status: number) => stop(`Google Calendar 요청 실패 (${status === 404 ? 404 : 410})`, { status: 404 });
  function need(r: any) {
    if (r.ok) return r.data;
    if (r.status === 412) throw stop(CHANGED, { code: 'changed' });
    if (r.status === 404 || r.status === 410) throw gone(r.status);
    if (r.status === 403) throw stop('이 일정은 고칠 수 없어요. 내 캘린더의 일정만 고칠 수 있어요.');
    throw stop(r.status === 401 ? 'Google 재인증이 필요합니다. (401)' : `Google Calendar 요청 실패 (${r.status})`, { status: r.status });
  }

  function masterOf(raw: any) {
    const tz = R.validZone(raw.start?.timeZone) ? raw.start.timeZone : ZONE;
    const s = R.edge(raw.start, tz), e = R.edge(raw.end, tz);
    return { raw, id: raw.id as string, etag: raw.etag as string | undefined, tz, allDay: s.allDay, start: s.naive, dur: e.naive - s.naive, lines: (raw.recurrence || []) as string[], parsed: R.readRule(raw.recurrence, { naive: s.naive }, tz) };
  }
  type Master = ReturnType<typeof masterOf>;
  const times = (e: any, tz: string) => { const s = R.edge(e.start, tz), en = R.edge(e.end, tz); return { allDay: s.allDay, start: s.naive, end: en.naive }; };
  const original = (inst: any, m: Master) => R.edge(inst.originalStartTime || inst.start, m.tz).naive;

  // 일정을 읽는다. 회차가 이미 없어졌어도(앞선 같은 요청이 끝낸 뒤) 본 일정의 표시가 같은 요청이면 이어서 답한다.
  async function load(ctx: Ctx, eventId: string, requestId: string) {
    const r = await get(ctx, eventId);
    if (!r.ok && r.status !== 404 && r.status !== 410) need(r);
    const inst = r.ok && r.data.status !== 'cancelled' ? r.data : null;
    if (inst && !inst.recurringEventId) return { inst, raw: inst, repeated: !!requestId && priv(inst).won_req === requestId };
    const cut = /^(.+)_(\d{8}(?:T\d{6}Z)?)$/.exec(eventId);
    const masterId = inst?.recurringEventId || (requestId && cut ? cut[1] : '');
    if (!masterId) throw gone(r.status);
    const mr = await get(ctx, masterId);
    if (!mr.ok || mr.data.status === 'cancelled') { if (inst) need(mr.ok ? { ok: false, status: 410 } : mr); throw gone(410); }
    const repeated = !!requestId && priv(mr.data).won_req === requestId;
    if (!inst && !repeated) throw gone(410);
    return { inst, raw: mr.data, repeated };
  }

  // 그 묶음의 회차를 읽는다(지운 회차 포함). 따로 고친 회차·지운 회차를 찾는 데만 쓴다.
  async function instances(ctx: Ctx, m: Master, { timeMin, timeMax }: { timeMin?: number; timeMax?: number }) {
    const out: any[] = [];
    let pageToken = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const q = new URLSearchParams({ showDeleted: 'true', maxResults: '250' });
      if (timeMin !== undefined) q.set('timeMin', new Date(timeMin).toISOString());
      if (timeMax !== undefined) q.set('timeMax', new Date(timeMax).toISOString());
      if (pageToken) q.set('pageToken', pageToken);
      const d = need(await call(ctx, `${events(ctx)}/${enc(m.id)}/instances?${q}`));
      for (const inst of d.items || []) {
        if (!inst?.originalStartTime && !inst?.start) continue;
        out.push({ orig: original(inst, m), cancelled: inst.status === 'cancelled', dev: inst.status === 'cancelled' ? null : deviation(inst, m) });
      }
      pageToken = d.nextPageToken || '';
      if (!pageToken) return out;
    }
    throw stop(TOO_MANY);
  }
  // 회차가 본 일정과 다른 점(따로 고친 것). 같으면 null.
  function deviation(inst: any, m: Master) {
    const d: any = {};
    for (const f of FIELDS) if ((inst[f] ?? '') !== (m.raw[f] ?? '')) d[f] = inst[f] ?? null;
    if ((priv(inst).kptu_suborg_ids || '') !== (priv(m.raw).kptu_suborg_ids || '')) d.orgs = priv(inst).kptu_suborg_ids || '[]';
    const t = times(inst, m.tz);
    if (t.allDay !== m.allDay || t.start !== original(inst, m) || t.end - t.start !== m.dur) { d.start = inst.start; d.end = inst.end; }
    if (fileIds(inst) !== fileIds(m.raw)) d.attachments = Array.isArray(inst.attachments) ? inst.attachments : [];
    return Object.keys(d).length ? d : null;
  }
  const whole = (edge: any) => edge?.date ? { date: edge.date, dateTime: null, timeZone: null } : { dateTime: edge?.dateTime, timeZone: edge?.timeZone ?? null, date: null };
  const baseOf = (raw: any, fields: any = {}) => {
    const b: any = { orgs: priv(raw).kptu_suborg_ids ?? '[]', attachments: Array.isArray(raw.attachments) ? raw.attachments : [] };
    for (const f of FIELDS) b[f] = f in fields ? fields[f] : raw[f] ?? null;
    if (fields.extendedProperties?.private?.kptu_suborg_ids !== undefined) b.orgs = fields.extendedProperties.private.kptu_suborg_ids;
    return b;
  };
  // 회차 하나에 쓸 온전한 값: 묶음의 값 위에 그 회차가 따로 고친 것만 얹는다.
  function fullBody(base: any, dev: any, occ: { naive: number; dur: number; allDay: boolean; tz: string }) {
    const body: any = { status: 'confirmed' };
    for (const f of FIELDS) body[f] = dev && f in dev ? dev[f] : base[f];
    for (const f of ['summary', 'description', 'location']) body[f] ??= '';
    body.extendedProperties = { private: { kptu_suborg_ids: dev?.orgs ?? base.orgs } };
    if (dev?.start) { body.start = whole(dev.start); body.end = whole(dev.end); }
    else { body.start = R.edgeOut(occ.naive, occ.allDay, occ.tz); body.end = R.edgeOut(occ.naive + occ.dur, occ.allDay, occ.tz); }
    body.attachments = dev?.attachments ?? base.attachments;
    return body;
  }

  // 화면이 보낸 시각과 그 회차의 차이를 base(본 일정 시작 또는 가르는 회차의 원래 시작)에 더한다.
  function planTimes(m: Master, inst: any, body: any, baseNaive: number) {
    const allDay = !!body.all_day, shown = times(inst, m.tz);
    const rs = allDay ? R.parseDateKey(body.start_date) : R.toNaive(Date.parse(String(body.start_iso)), m.tz);
    const re = allDay ? R.parseDateKey(body.end_date) + R.DAY : R.toNaive(Date.parse(String(body.end_iso)), m.tz);
    if (!Number.isFinite(rs) || !Number.isFinite(re) || re <= rs) throw stop('시작·종료 시간을 확인해 주세요.');
    const sameKind = allDay === shown.allDay && allDay === m.allDay;
    const start = sameKind ? baseNaive + (rs - shown.start) : R.dayOf(baseNaive) + (R.dayOf(rs) - R.dayOf(shown.start)) + (allDay ? 0 : rs - R.dayOf(rs));
    const dur = sameKind ? m.dur + ((re - rs) - (shown.end - shown.start)) : re - rs;
    if (dur <= 0) throw stop('시작·종료 시간을 확인해 주세요.');
    return { allDay, start, dur, delta: start - baseNaive, typeSwitch: allDay !== m.allDay, dayShift: Math.round((R.dayOf(start) - R.dayOf(baseNaive)) / R.DAY), moved: start !== baseNaive || allDay !== m.allDay };
  }
  type Plan = ReturnType<typeof planTimes>;
  const shiftOf = (p: Plan) => (orig: number) => p.allDay ? R.dayOf(orig + p.delta) : orig + p.delta;

  // 새 규칙 줄들. wanted: undefined = 규칙 그대로(옮긴 만큼만 맞춤) · null = 반복 안 함 · 객체 = 화면에서 고른 규칙.
  function nextLines(m: Master, p: Plan, wanted: any, { exNaives = [] as number[], countBefore = 0, from = null as number | null } = {}) {
    if (wanted === null) return null;
    const start = { naive: p.start }, s = R.splitLines(m.lines), shift = shiftOf(p);
    const old = R.readExdates(s.exdates, m.tz);
    const kept = old ? old.filter(n => from === null || n >= from).map(shift) : null;
    const exLines = (list: number[]) => { const l = R.exdateLine(list, p.allDay, m.tz); return l ? [l] : []; };
    if (wanted) return [R.ruleLine(wanted, start, p.allDay, m.tz), ...exLines([...(kept || []), ...exNaives])];
    if (!kept && p.moved) throw stop('이 반복 규칙은 날짜를 옮길 수 없어요. 시간만 바꾸거나 이 일정만 옮겨 주세요.');
    if (m.parsed?.rule) {
      let rule = R.shiftDays(m.parsed.rule, p.dayShift);
      if (rule.count && countBefore) rule = { ...rule, count: Math.max(1, rule.count - countBefore) };
      return [R.ruleLine(rule, start, p.allDay, m.tz), ...(kept ? exLines([...kept, ...exNaives]) : [...s.exdates, ...exLines(exNaives)])];
    }
    if (p.dayShift || p.typeSwitch || (p.moved && s.others.length)) throw stop('이 반복 규칙은 날짜를 옮길 수 없어요. 시간만 바꾸거나 이 일정만 옮겨 주세요.');
    const rules = s.rrules.map(l => countBefore && R.countOf(l) ? R.withEnd(l, { count: Math.max(1, R.countOf(l)! - countBefore) }) : l);
    return [...rules, ...s.others, ...(p.moved || !kept ? (kept ? exLines([...kept, ...exNaives]) : [...s.exdates, ...exLines(exNaives)]) : [...s.exdates, ...exLines(exNaives)])];
  }
  const startEnd = (p: Plan, tz: string) => ({ start: R.edgeOut(p.start, p.allDay, tz), end: R.edgeOut(p.start + p.dur, p.allDay, tz) });

  // ── 우리 기록의 일정 id 잇기: 회차 id가 바뀌면 그 id로 이어 둔 줄을 새 id로 옮긴다(부른 사람 자기 권한으로만 — 주인 RLS 그대로). ──
  type Relink = { from: string; to: string; split: number | null; delta: number; fromAllDay: boolean; toAllDay: boolean; tz: string; one?: { from: string; to: string } | null };
  const reverse = (s: Relink): Relink => ({ from: s.to, to: s.from, split: s.split === null ? null : (s.toAllDay ? R.dayOf(s.split + s.delta) : s.split + s.delta), delta: -s.delta, fromAllDay: s.toAllDay, toAllDay: s.fromAllDay, tz: s.tz, one: s.one ? { from: s.one.to, to: s.one.from } : null });
  async function relink(db: any, s: Relink) {
    const failed: string[] = [];
    if (!db) return failed;
    const like = s.from.replace(/[\\%_]/g, '\\$&') + '\\_%';
    const map = (id: string) => {
      if (s.one) return id === s.one.from ? s.one.to : null;
      const p = R.parseInstanceId(id, s.tz);
      if (!p || p.master !== s.from || p.allDay !== s.fromAllDay || (s.split !== null && p.naive < s.split)) return null;
      return R.instanceId(s.to, s.toAllDay ? R.dayOf(p.naive + s.delta) : p.naive + s.delta, s.toAllDay, s.tz);
    };
    const find = (table: string, col: string, select: string) => { const q = db.from(table).select(select); return s.one ? q.eq(col, s.one.from) : q.like(col, like); };
    for (const table of ['app_project_milestones', 'app_meetings']) {
      try {
        const { data, error } = await find(table, 'google_event_id', 'id,google_event_id');
        if (error) throw error;
        for (const row of data || []) {
          const to = map(row.google_event_id);
          if (!to || to === row.google_event_id) continue;
          const { error: e } = await db.from(table).update({ google_event_id: to }).eq('id', row.id);
          if (e) throw e;
        }
      } catch { failed.push(table); }
    }
    // 일정 id 칸을 고칠 권한이 없는 표(넣기·지우기만): 같은 줄을 새 id로 넣고 옛 줄을 지운다.
    for (const t of [{ table: 'app_calendar_report_plans', col: 'google_event_id', drop: ['id', 'created_at'] }, { table: 'app_report_line_marks', col: 'ref_key', drop: ['id', 'created_at', 'updated_at'] }]) {
      try {
        let q = find(t.table, t.col, '*');
        if (t.table === 'app_report_line_marks') q = q.eq('ref_kind', 'event');
        const { data, error } = await q;
        if (error) throw error;
        const moves = (data || []).map((row: any) => ({ row, to: map(row[t.col]) })).filter((x: any) => x.to && x.to !== x.row[t.col]);
        if (!moves.length) continue;
        const strip = (row: any) => { const c = { ...row }; for (const k of t.drop) delete c[k]; return c; };
        const { error: gone1 } = await db.from(t.table).delete().in('id', moves.map((x: any) => x.row.id));
        if (gone1) throw gone1;
        const { error: put } = await db.from(t.table).insert(moves.map((x: any) => ({ ...strip(x.row), [t.col]: x.to })));
        if (put) { await db.from(t.table).insert(moves.map((x: any) => strip(x.row))); throw put; }
      } catch { failed.push(t.table); }
    }
    return failed;
  }
  async function relinkCalendar(db: any, masterId: string, from: string[], to: string) {
    const failed: string[] = [];
    if (!db) return failed;
    const like = masterId.replace(/[\\%_]/g, '\\$&') + '\\_%';
    for (const table of ['app_project_milestones', 'app_meetings', 'app_calendar_report_plans']) {
      try {
        for (const q of [db.from(table).update({ google_calendar_id: to }).in('google_calendar_id', from).eq('google_event_id', masterId), db.from(table).update({ google_calendar_id: to }).in('google_calendar_id', from).like('google_event_id', like)]) {
          const { error } = await q;
          if (error) throw error;
        }
      } catch { failed.push(table); }
    }
    return failed;
  }

  // 되돌리기 표: 서버가 만들어 화면에 주고, [되돌리기]를 누르면 화면이 그대로 돌려보낸다. 부른 사람 자기 Google 일정에만 쓰인다.
  const undoToken = (ctx: Ctx, steps: any[]) => {
    const token = { v: 1, calendar_id: ctx.calendarId, steps };
    return steps.length && steps.length <= MAX_UNDO_STEPS && JSON.stringify(token).length <= 120000 ? token : null;
  };
  const answer = (ctx: Ctx, event: any, extra: Record<string, unknown>) => ({ ok: true, event: deps.norm(event, ctx.calendarId), ...extra });
  async function shownEvent(ctx: Ctx, instId: string | null, fallback: any) {
    if (instId) { const r = await get(ctx, instId); if (r.ok && r.data.status !== 'cancelled') return r.data; }
    return fallback;
  }
  async function carry(ctx: Ctx, masterId: string, writes: { naive: number; dev: any }[], base: any, p: Plan, tz: string) {
    let lost = 0;
    for (const w of writes) {
      const r = await patch(ctx, R.instanceId(masterId, w.naive, p.allDay, tz), fullBody(base, w.dev, { naive: w.naive, dur: p.dur, allDay: p.allDay, tz }));
      if (!r.ok) lost++;
    }
    return lost;
  }
  async function newSeriesId(m: Master, split: number, requestId: string) {
    if (!requestId) return (deps.randomId?.() || crypto.randomUUID()).replace(/-/g, '');
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${m.id}|${split}|${requestId}`));
    return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  // ── 고치기 ──
  async function update(ctx: Ctx, body: any, sent: any) {
    const scope = ['this', 'following', 'all'].includes(body.scope) ? String(body.scope) : 'this';
    const requestId = /^[A-Za-z0-9-]{8,64}$/.test(String(body.request_id || '')) ? String(body.request_id) : '';
    const wanted = body.recurrence === undefined ? undefined : R.cleanRule(body.recurrence);
    if (body.recurrence !== undefined && wanted === undefined) throw stop('반복 설정을 확인해 주세요.');
    const { start: sentStart, end: sentEnd, ...fields } = sent;
    const { inst, raw, repeated } = await load(ctx, String(body.event_id), requestId);
    const etag = typeof body.etag === 'string' && body.etag ? body.etag : undefined;

    // 반복이 아닌 일정(반복을 새로 넣을 때) · 이 일정만
    if (inst && (!recurring(raw) || scope === 'this')) {
      const plain = !recurring(raw), tz = R.validZone(inst.start?.timeZone) ? inst.start.timeZone : ZONE;
      const body2: any = { ...sent };
      if (plain && wanted) {
        const allDay = !!body.all_day, naive = allDay ? R.parseDateKey(body.start_date) : R.toNaive(Date.parse(String(body.start_iso)), ZONE);
        body2.recurrence = [R.ruleLine(wanted, { naive }, allDay, ZONE)];
        if (!allDay) { body2.start = { ...sentStart, timeZone: ZONE }; body2.end = { ...sentEnd, timeZone: ZONE }; }
      }
      const saved = need(await patch(ctx, inst.id, body2, etag));
      const t = times(inst, tz);
      const before = fullBody(baseOf(inst), null, { naive: t.start, dur: t.end - t.start, allDay: t.allDay, tz });
      before.start = whole(inst.start); before.end = whole(inst.end);
      if (plain) before.recurrence = null;
      return answer(ctx, saved, { scope: 'this', undo: undoToken(ctx, [{ op: 'patch', id: inst.id, etag: saved.etag, body: before }]) });
    }

    const m = masterOf(raw);
    if (raw.organizer && raw.organizer.self === false) throw stop(LOCKED);
    if (repeated) {
      // 같은 요청이 이미 끝났다: 다시 쓰지 않고 지금 모양을 답한다.
      const made = priv(raw).won_next ? await get(ctx, String(priv(raw).won_next)) : null;
      return answer(ctx, made?.ok ? made.data : raw, { scope, repeated: true, undo: null });
    }
    if (!inst) throw gone(410);
    if (typeof body.series_etag === 'string' && body.series_etag && m.etag && body.series_etag !== m.etag) throw stop(CHANGED, { code: 'changed' });
    const instOrig = original(inst, m), first = instOrig === m.start;
    const all = scope === 'all' || first;
    const p = planTimes(m, inst, body, all ? m.start : instOrig);
    const base = baseOf(raw, fields), oldBase = baseOf(raw);
    const mark = (extra: Record<string, unknown> = {}) => ({ private: { ...(fields.extendedProperties?.private || {}), won_req: requestId || null, ...extra } });

    if (all) {
      // 전체: 본 일정 하나를 고친다. 시각이 옮겨지면 회차 id가 모두 바뀌므로 지운 회차는 규칙(EXDATE)으로, 따로 고친 회차는 새 id에 다시 쓴다.
      const single = wanted === null;
      let olds: any[] = [], writes: { naive: number; dev: any }[] = [], exNaives: number[] = [];
      const shift = shiftOf(p), near = m.allDay ? original(inst, m) : R.fromNaive(original(inst, m), m.tz);
      if (p.moved || single) {
        olds = await instances(ctx, m, R.countOf(R.splitLines(m.lines).rrules[0]) ? {} : { timeMin: near - WINDOW, timeMax: near + WINDOW });
        if (!single) {
          const oldEx = new Map(olds.filter(o => o.cancelled || o.dev).map(o => [o.orig, o]));
          exNaives = olds.filter(o => o.cancelled).map(o => shift(o.orig));
          for (const o of olds) if (!o.cancelled && (o.dev || (!p.typeSwitch && oldEx.has(shift(o.orig))))) writes.push({ naive: shift(o.orig), dev: o.dev });
          if (writes.length > MAX_CARRY) throw stop(TOO_MANY);
        }
      }
      const lines = nextLines(m, p, wanted, { exNaives });
      // 반복을 없애면 화면에 보이던 그 날짜의 일정 하나로 남긴다.
      const at = single ? planTimes(m, inst, body, instOrig) : p;
      const body2: any = { ...fields, ...startEnd(at, m.tz), recurrence: lines, extendedProperties: mark() };
      const saved = need(await patch(ctx, m.id, body2, m.etag));
      const lost = single ? olds.filter(o => o.dev && o.orig !== instOrig).length : await carry(ctx, m.id, writes, base, p, m.tz);
      // 옮겨진 뒤 규칙에서 벗어난 옛 회차(따로 고친 것)는 새 id에 다시 썼으니 지운다. 새 회차와 같은 id(위에서 다시 쓴 것)는 건드리지 않는다.
      if (p.moved && !single && wanted === undefined) {
        const kept = new Set(writes.map(w => R.instanceId(m.id, w.naive, p.allDay, m.tz)));
        for (const o of olds) { const id = R.instanceId(m.id, o.orig, m.allDay, m.tz); if (o.dev && !kept.has(id)) await del(ctx, id); }
      }
      const link: Relink | null = single ? { from: m.id, to: m.id, split: null, delta: 0, fromAllDay: m.allDay, toAllDay: at.allDay, tz: m.tz, one: { from: inst.id, to: m.id } }
        : p.moved ? { from: m.id, to: m.id, split: null, delta: p.delta, fromAllDay: m.allDay, toAllDay: p.allDay, tz: m.tz } : null;
      const linksFailed = link ? await relink(ctx.db, link) : [];
      // 되돌리기: 본 일정을 원래 값으로(읽은 판일 때만) → 새 id에 쓴 것 치우기 → 옛 회차의 따로 고친 것·지운 것 다시.
      const steps: any[] = [{ op: 'patch', id: m.id, etag: saved.etag, body: { ...fullBody(oldBase, null, { naive: m.start, dur: m.dur, allDay: m.allDay, tz: m.tz }), status: undefined, recurrence: m.lines, extendedProperties: { private: { kptu_suborg_ids: oldBase.orgs, won_req: null } } } }];
      if (p.moved && !single) {
        const oldAt = new Map(olds.map(o => [o.orig, o]));
        for (const w of writes) {
          const o = !p.typeSwitch ? oldAt.get(w.naive) : null;
          if (!o) steps.push({ op: 'delete', id: R.instanceId(m.id, w.naive, p.allDay, m.tz) });
          else if (!o.cancelled && !o.dev) steps.push({ op: 'patch', id: R.instanceId(m.id, w.naive, m.allDay, m.tz), body: fullBody(oldBase, null, { naive: w.naive, dur: m.dur, allDay: m.allDay, tz: m.tz }) });
        }
      }
      if (p.moved || single) for (const o of olds) {
        const id = R.instanceId(m.id, o.orig, m.allDay, m.tz);
        if (o.cancelled) steps.push({ op: 'delete', id });
        else if (o.dev) steps.push({ op: 'patch', id, body: fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz }) });
      }
      if (link) steps.push({ op: 'relink', spec: reverse(link) });
      let moved: any = null;
      const target = String(body.target_calendar_id || '').trim();
      if (target && target !== ctx.calendarId) moved = await moveSeries(ctx, m.id, target, saved);
      const shown = await shownEvent({ ...ctx, calendarId: moved?.ok ? target : ctx.calendarId }, single ? null : R.instanceId(m.id, shift(instOrig), p.allDay, m.tz), saved);
      return { ...answer({ ...ctx, calendarId: moved?.ok ? target : ctx.calendarId }, shown, { scope: 'all', undo: moved ? null : undoToken(ctx, steps) }), ...(lost ? { exceptions_lost: lost } : {}), ...(linksFailed.length || moved?.links?.length ? { links_failed: [...linksFailed, ...(moved?.links || [])] } : {}), ...(moved && !moved.ok ? { message: '내용은 저장했어요. 캘린더는 옮기지 못했어요.' } : {}) };
    }

    // 이후 모두: ① 새 묶음 → ② 앞 묶음을 그 회차 바로 앞에서 끝냄.
    const hasCount = !!R.countOf(R.splitLines(m.lines).rrules[0]);
    const splitMs = m.allDay ? instOrig : R.fromNaive(instOrig, m.tz);
    const olds = await instances(ctx, m, hasCount ? {} : { timeMin: splitMs - R.DAY, timeMax: splitMs + WINDOW });
    const after = olds.filter(o => o.orig >= instOrig), shift = shiftOf(p);
    const writes = after.filter(o => o.dev && o.orig !== instOrig).map(o => ({ naive: shift(o.orig), dev: o.dev }));
    if (writes.length > MAX_CARRY) throw stop(TOO_MANY);
    const countBefore = hasCount ? new Set(olds.filter(o => o.orig < instOrig).map(o => o.orig)).size : 0;
    const lines = nextLines(m, p, wanted, { exNaives: after.filter(o => o.cancelled).map(o => shift(o.orig)), countBefore, from: instOrig });
    const newId = await newSeriesId(m, instOrig, requestId);
    const made: any = { id: newId, ...Object.fromEntries(FIELDS.map(f => [f, base[f] ?? undefined])), ...startEnd(p, m.tz), ...(lines ? { recurrence: lines } : {}), extendedProperties: { ...(raw.extendedProperties?.shared ? { shared: raw.extendedProperties.shared } : {}), private: { ...priv(raw), ...(fields.extendedProperties?.private || {}), won_req: requestId || undefined, won_next: undefined, won_split_of: m.id } }, attachments: base.attachments };
    for (const f of ['reminders', 'attendees', 'guestsCanModify', 'guestsCanInviteOthers', 'guestsCanSeeOtherGuests']) if (raw[f] !== undefined) made[f] = raw[f];
    for (const side of ['start', 'end']) for (const k of Object.keys(made[side])) if (made[side][k] === null) delete made[side][k];
    let created = await call(ctx, `${events(ctx)}${write()}`, { method: 'POST', body: made });
    if (created.status === 409) {
      // 같은 요청이 앞서 만들어 둔 것: 지워진 채면 되살리고, 있으면 그대로 쓴다.
      const had = await get(ctx, newId);
      created = had.ok && had.data.status !== 'cancelled' ? had : await call(ctx, `${events(ctx)}/${enc(newId)}${write()}`, { method: 'PUT', body: { ...made, status: 'confirmed' } });
    }
    const fresh = need(created);
    const cutBody = { recurrence: R.endBefore(m.lines, instOrig, m.allDay, m.tz), extendedProperties: { private: { won_req: requestId || null, won_next: newId } } };
    let cut = await patch(ctx, m.id, cutBody, m.etag);
    if (!cut.ok && (cut.status === 0 || cut.status >= 500)) cut = await patch(ctx, m.id, cutBody, m.etag);
    if (!cut.ok) {
      // 앞 묶음을 끝내지 못했다: 새 묶음을 지워 원래대로 둔다. 그것도 안 되면 사실대로 알리고, 같은 요청이 다시 오면 ②부터 잇는다.
      const back = await del(ctx, newId);
      if (back.ok || back.status === 404 || back.status === 410) need(cut);
      return { ok: false, partial_failure: true, failed_stage: 'split', scope: 'following', message: '저장을 끝내지 못해 이후 일정이 두 벌로 보일 수 있어요. 다시 저장하면 이어서 마무리해요.', event: deps.norm(inst, ctx.calendarId) };
    }
    const lost = await carry(ctx, newId, writes, base, p, m.tz);
    // 끝낸 뒤 날짜에 남은 옛 회차(따로 고친 것)는 새 묶음으로 옮겼으니 지운다(끝난 뒤 날짜라 살아 있는 회차와 겹치지 않는다).
    for (const o of after) if (o.dev) await del(ctx, R.instanceId(m.id, o.orig, m.allDay, m.tz));
    const link: Relink = { from: m.id, to: newId, split: instOrig, delta: p.delta, fromAllDay: m.allDay, toAllDay: p.allDay, tz: m.tz };
    const linksFailed = await relink(ctx.db, link);
    const steps: any[] = [{ op: 'patch', id: m.id, etag: cut.data.etag, body: { recurrence: m.lines, extendedProperties: { private: { won_req: null, won_next: null } } } }];
    for (const o of after) {
      const id = R.instanceId(m.id, o.orig, m.allDay, m.tz);
      if (o.cancelled) steps.push({ op: 'delete', id });
      else if (o.dev) steps.push({ op: 'patch', id, body: fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz }) });
    }
    steps.push({ op: 'delete', id: newId }, { op: 'relink', spec: reverse(link) });
    const shown = await shownEvent(ctx, lines ? R.instanceId(newId, p.start, p.allDay, m.tz) : null, fresh);
    return { ...answer(ctx, shown, { scope: 'following', undo: undoToken(ctx, steps) }), ...(lost ? { exceptions_lost: lost } : {}), ...(linksFailed.length ? { links_failed: linksFailed } : {}) };
  }

  // 전체를 다른 캘린더로: 본 일정을 옮기고, 우리 기록의 캘린더 칸도 맞춘다. 실패하면 내용 저장은 그대로 두고 알린다.
  async function moveSeries(ctx: Ctx, masterId: string, target: string, saved: any) {
    const list = await call(ctx, `${API}/users/me/calendarList?minAccessRole=writer`);
    const items = list.ok ? list.data.items || [] : [];
    const to = items.find((c: any) => c.id === target || (target === 'primary' && c.primary));
    if (!to || !['owner', 'writer'].includes(to.accessRole)) return { ok: false };
    const primary = items.find((c: any) => c.primary);
    const moved = await call(ctx, `${events(ctx)}/${enc(masterId)}/move?${new URLSearchParams({ destination: target, sendUpdates: 'none' })}`, { method: 'POST' });
    if (!moved.ok) return { ok: false };
    // 비공개 칸(담당조직 등)은 캘린더 사본마다 따로라 옮긴 곳에 다시 적는다.
    await call(ctx, `${events(ctx, target)}/${enc(masterId)}${write()}`, { method: 'PATCH', body: { extendedProperties: { private: priv(saved) } } });
    const from = [...new Set([ctx.calendarId, ...(ctx.calendarId === 'primary' || ctx.calendarId === primary?.id ? ['primary', primary?.id].filter(Boolean) : [])])];
    return { ok: true, links: await relinkCalendar(ctx.db, masterId, from, target) };
  }

  // ── 지우기 ──
  async function remove(ctx: Ctx, body: any) {
    const scope = ['this', 'following', 'all'].includes(body.scope) ? String(body.scope) : 'this';
    const r = await get(ctx, String(body.event_id));
    const inst = need(r);
    if (inst.status === 'cancelled') throw gone(410);
    const etag = typeof body.etag === 'string' && body.etag ? body.etag : undefined;
    if (!recurring(inst) || scope === 'this') {
      const tz = R.validZone(inst.start?.timeZone) ? inst.start.timeZone : ZONE, t = times(inst, tz);
      need(await del(ctx, inst.id, etag));
      const before = fullBody(baseOf(inst), null, { naive: t.start, dur: t.end - t.start, allDay: t.allDay, tz });
      before.start = whole(inst.start); before.end = whole(inst.end);
      return { ok: true, scope: 'this', undo: undoToken(ctx, [{ op: 'patch', id: inst.id, body: before }]) };
    }
    const raw = inst.recurringEventId ? need(await get(ctx, inst.recurringEventId)) : inst;
    const m = masterOf(raw);
    if (typeof body.series_etag === 'string' && body.series_etag && m.etag && body.series_etag !== m.etag) throw stop(CHANGED, { code: 'changed' });
    const instOrig = original(inst, m);
    if (scope === 'all' || instOrig === m.start) {
      need(await del(ctx, m.id, m.etag));
      return { ok: true, scope: 'all', undo: undoToken(ctx, [{ op: 'patch', id: m.id, body: { status: 'confirmed' } }]) };
    }
    if (raw.organizer && raw.organizer.self === false) throw stop(LOCKED);
    const splitMs = m.allDay ? instOrig : R.fromNaive(instOrig, m.tz);
    const after = (await instances(ctx, m, { timeMin: splitMs - R.DAY, timeMax: splitMs + WINDOW })).filter(o => o.orig >= instOrig);
    const cut = need(await patch(ctx, m.id, { recurrence: R.endBefore(m.lines, instOrig, m.allDay, m.tz), extendedProperties: { private: { won_req: null, won_next: null } } }, m.etag));
    const oldBase = baseOf(raw), steps: any[] = [{ op: 'patch', id: m.id, etag: cut.etag, body: { recurrence: m.lines } }];
    for (const o of after) {
      const id = R.instanceId(m.id, o.orig, m.allDay, m.tz);
      if (o.dev) { await del(ctx, id); steps.push({ op: 'patch', id, body: fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz }) }); }
      else if (o.cancelled) steps.push({ op: 'delete', id });
    }
    return { ok: true, scope: 'following', undo: undoToken(ctx, steps) };
  }

  // ── 되돌리기 ──
  const ID = /^[!-~]{1,1024}$/;
  const LINE = /^(RRULE|EXDATE|RDATE|EXRULE)[;:][ -~]{1,4000}$/;
  const edgeOk = (e: any) => e && typeof e === 'object' && Object.keys(e).every(k => ['date', 'dateTime', 'timeZone'].includes(k)) && Object.values(e).every(v => v === null || (typeof v === 'string' && v.length <= 64));
  function cleanBody(raw: any) {
    if (!raw || typeof raw !== 'object') return null;
    const out: any = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === undefined) continue;
      if (FIELDS.includes(k)) { if (v !== null && (typeof v !== 'string' || v.length > 20000)) return null; out[k] = v; }
      else if (k === 'status') { if (v !== 'confirmed') return null; out.status = v; }
      else if (k === 'start' || k === 'end') { if (!edgeOk(v)) return null; out[k] = v; }
      else if (k === 'recurrence') { if (v !== null && (!Array.isArray(v) || v.length > 30 || v.some(l => typeof l !== 'string' || !LINE.test(l)))) return null; out.recurrence = v; }
      else if (k === 'extendedProperties') {
        const p = (v as any)?.private;
        if (!p || typeof p !== 'object' || Object.keys(v as any).some(x => x !== 'private')) return null;
        const keep: any = {};
        for (const [pk, pv] of Object.entries(p)) { if (!['kptu_suborg_ids', 'won_req', 'won_next'].includes(pk) || (pv !== null && (typeof pv !== 'string' || pv.length > 4000))) return null; keep[pk] = pv; }
        out.extendedProperties = { private: keep };
      } else if (k === 'attachments') {
        if (!Array.isArray(v) || v.length > 25) return null;
        out.attachments = v.map((a: any) => ({ fileId: String(a?.fileId || ''), fileUrl: String(a?.fileUrl || ''), title: String(a?.title || ''), mimeType: String(a?.mimeType || '') })).filter(a => /^[A-Za-z0-9_-]{1,255}$/.test(a.fileId) && /^https:\/\/(drive|docs)\.google\.com\//.test(a.fileUrl));
      } else return null;
    }
    return out;
  }
  function cleanSpec(s: any): Relink | null {
    if (!s || typeof s !== 'object' || !ID.test(String(s.from || '')) || !ID.test(String(s.to || '')) || !R.validZone(s.tz)) return null;
    if (!(s.split === null || Number.isFinite(s.split)) || !Number.isFinite(s.delta) || typeof s.fromAllDay !== 'boolean' || typeof s.toAllDay !== 'boolean') return null;
    const one = s.one ? (ID.test(String(s.one.from || '')) && ID.test(String(s.one.to || '')) ? { from: String(s.one.from), to: String(s.one.to) } : undefined) : null;
    if (one === undefined) return null;
    return { from: String(s.from), to: String(s.to), split: s.split, delta: s.delta, fromAllDay: s.fromAllDay, toAllDay: s.toAllDay, tz: s.tz, one };
  }
  async function undo(ctx: Ctx, token: any) {
    const bad = () => stop('되돌릴 수 없는 요청이에요.');
    if (!token || token.v !== 1 || token.calendar_id !== ctx.calendarId || !Array.isArray(token.steps) || !token.steps.length || token.steps.length > MAX_UNDO_STEPS) throw bad();
    const steps = token.steps.map((s: any) => {
      if (s?.op === 'relink') { const spec = cleanSpec(s.spec); if (!spec) throw bad(); return { op: 'relink', spec }; }
      if (!ID.test(String(s?.id || ''))) throw bad();
      if (s.op === 'delete') return { op: 'delete', id: String(s.id) };
      const body = s.op === 'patch' ? cleanBody(s.body) : null;
      if (!body || (s.etag !== undefined && (typeof s.etag !== 'string' || s.etag.length > 200))) throw bad();
      return { op: 'patch', id: String(s.id), body, etag: s.etag };
    });
    let failed = 0, linksFailed: string[] = [], shown: any = null;
    for (const [i, s] of steps.entries()) {
      if (s.op === 'relink') { linksFailed = await relink(ctx.db, s.spec); continue; }
      const r = s.op === 'delete' ? await del(ctx, s.id) : await patch(ctx, s.id, s.body, s.etag);
      if (i === 0) {
        // 첫 단계가 문이다: 그사이 바뀌었으면(판이 다름) 아무것도 되돌리지 않는다.
        if (r.status === 412) throw stop('그사이 다른 곳에서 바뀌어 되돌리지 않았어요.', { code: 'changed' });
        if (!r.ok) need(r);
        shown = r.data;
      } else if (!r.ok && !(s.op === 'delete' && (r.status === 404 || r.status === 410))) failed++;
    }
    if (failed) return { ok: false, partial_failure: true, message: '일부만 되돌렸어요. 달력에서 확인해 주세요.' };
    return { ok: true, ...(shown?.id && shown.start ? { event: deps.norm(shown, ctx.calendarId) } : {}), ...(linksFailed.length ? { links_failed: linksFailed } : {}) };
  }

  // ── 읽기: 수정 창이 반복 칸을 그리는 데 쓰는 값 ──
  async function info(ctx: Ctx, e: any) {
    if (!recurring(e)) return null;
    const r = e.recurringEventId ? await get(ctx, e.recurringEventId) : { ok: true, data: e };
    if (!r.ok || !r.data?.start || r.data.status === 'cancelled') return null;
    const m = masterOf(r.data);
    if (!m.parsed) return null;
    return { id: m.id, etag: m.etag || null, rule: m.parsed.rule, text: m.parsed.text, complex: m.parsed.complex, first: original(e, m) === m.start, locked: r.data.organizer?.self === false };
  }
  // 새 일정의 반복 줄.
  function createLines(body: any) {
    if (body.recurrence === undefined || body.recurrence === null) return null;
    const rule = R.cleanRule(body.recurrence);
    if (!rule) throw stop('반복 설정을 확인해 주세요.');
    const allDay = !!body.all_day, naive = allDay ? R.parseDateKey(body.start_date) : R.toNaive(Date.parse(String(body.start_iso)), ZONE);
    if (!Number.isFinite(naive)) throw stop('시작·종료 시간을 확인해 주세요.');
    return { recurrence: [R.ruleLine(rule, { naive }, allDay, ZONE)], timeZone: allDay ? null : ZONE };
  }
  return { update, remove, undo, info, createLines };
}
