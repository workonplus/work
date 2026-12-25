// CAL-반복일정수정(요청 #5206): 반복 일정을 [이 일정만 / 이후 모두 / 전체]로 고치고 지우고 되돌린다.
// Google 규칙 그대로: 전체 = 본 일정(recurringEventId)을 고친다 · 이후 모두 = 앞 묶음을 그 회차 바로 앞에서 끝내고(UNTIL) 새 묶음을 만든다 ·
// 이 일정만 = 그 회차를 고친다. 첫 회차의 '이후 모두'는 전체와 같다.
// - 시각·날짜는 화면이 보낸 값과 그 회차의 차이만 본 일정에 더한다(회차 날짜를 본 일정에 덮지 않는다). 시간대는 본 일정 것 그대로.
// - 규칙을 바꾸지 않고 날짜도 옮기지 않았으면 규칙 줄(RRULE)은 글자 그대로 둔다.
// - 받은 id가 회차가 아니라 본 일정이면 '이 일정만'·'이후 모두'는 하지 않는다(어느 날인지 모르는 채 묶음 전체를 바꾸거나 지우지 않는다).
// - 여러 번 쓰는 길은 "쓰였는데 답만 못 받음"을 단계마다 본다: 쓰기마다 표시(won_op)를 같이 적고, 답이 없으면 다시 읽어
//   표시가 있으면 쓰인 것으로 잇는다. 다시 읽지도 못하면 아무것도 지우지 않는다(두 벌이 사라짐보다 낫다).
// - 이후 모두: ① 새 묶음 만들기(요청마다 정해지는 id) → ② 앞 묶음 끝내기(읽은 판일 때만). ②가 쓰이지 않은 것이 확인됐을 때만 ①을 지운다.
//   같은 요청(request_id)이 다시 오면 본 일정의 표시(won_req)로 알아보고 다시 쓰지 않는다.
// - 초대 메일은 지금처럼 보내지 않는다(sendUpdates=none). 참석자 목록은 새 묶음에 그대로 옮기되 화면에는 주지 않는다(되돌리기 표에도 넣지 않는다).
// - 권한: 부른 사람 자기 Google 토큰으로만 부른다(남의 캘린더·읽기 전용 캘린더는 Google이 거절). 초대받은 일정은 묶음째 고치거나 지우지 않는다.
import * as R from '../_shared/calendar-recurrence.mjs';

const API = 'https://www.googleapis.com/calendar/v3';
const enc = encodeURIComponent;
const ZONE = 'Asia/Seoul';
const MAX_PAGES = 10, MAX_CARRY = 40, MAX_UNDO_STEPS = 200;
const FIELDS = ['summary', 'description', 'location', 'colorId', 'transparency', 'visibility'];
const CHANGED = '다른 곳에서 바뀐 일정이에요. 다시 열어 확인해 주세요.';
const LOCKED = '초대받은 일정은 이 일정만 수정할 수 있어요.';
const TOO_MANY = '따로 수정한 회차가 많아 한 번에 바꿀 수 없어요. Google 캘린더에서 수정해 주세요.';
const NEED_DAY = '반복 일정의 날짜를 달력에서 선택해 주세요.';
const NO_SHIFT = '이 반복 규칙은 날짜를 옮길 수 없어요. 시간만 바꾸거나 이 일정만 옮겨 주세요.';
const UNSURE = '저장 결과를 확인하지 못했어요. 다시 저장하면 이어서 마무리해요.';
const TWICE = '저장을 끝내지 못해 이후 일정이 두 벌로 보일 수 있어요. 다시 저장하면 이어서 마무리해요.';
const DELETE_UNSURE = '삭제 결과를 확인하지 못했어요. 달력에서 확인해 주세요.';
// 예외 일정 목록에서 받을 칸: 묶음 가리기(recurringEventId·originalStartTime·status)와 본 일정과 견줄 칸만.
const EX_FIELDS = 'nextPageToken,items(id,status,recurringEventId,originalStartTime,start,end,summary,description,location,colorId,transparency,visibility,extendedProperties/private,attachments,reminders,attendees)';
const stop = (message: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(message), extra);
const priv = (e: any) => e?.extendedProperties?.private || {};
const recurring = (e: any) => !!(e?.recurringEventId || e?.recurrence?.length);
const isMaster = (e: any) => !!e?.recurrence?.length && !e?.recurringEventId;
const fileIds = (e: any) => (Array.isArray(e?.attachments) ? e.attachments : []).map((a: any) => a?.fileId).join(',');
const guests = (e: any) => JSON.stringify((Array.isArray(e?.attendees) ? e.attendees : []).map((a: any) => [a?.email || a?.id || '', a?.responseStatus || '', !!a?.optional]).sort());
const alarms = (e: any) => JSON.stringify(e?.reminders ? [!!e.reminders.useDefault, (e.reminders.overrides || []).map((o: any) => [o?.method, o?.minutes])] : null);
const unsure = (r: any) => r.status === 0 || r.status >= 500;
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

type Ctx = { token: string; calendarId: string; db: any };
type Deps = { fetch?: typeof fetch; norm: (e: any, calendarId: string) => any; randomId?: () => string };

export function createSeries(deps: Deps) {
  const doFetch = deps.fetch || fetch;
  const randomId = () => (deps.randomId?.() || crypto.randomUUID()).replace(/-/g, '');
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
  const absent = (r: any) => r.status === 404 || r.status === 410;
  const gone = (status: number) => stop(`Google Calendar 요청 실패 (${status === 404 ? 404 : 410})`, { status: 404 });
  function need(r: any) {
    if (r.ok) return r.data;
    if (r.status === 412) throw stop(CHANGED, { code: 'changed' });
    if (absent(r)) throw gone(r.status);
    if (r.status === 403) throw stop('이 일정은 수정할 수 없어요. 내 캘린더의 일정만 수정할 수 있어요.');
    throw stop(r.status === 401 ? 'Google 재인증이 필요합니다. (401)' : `Google Calendar 요청 실패 (${r.status})`, { status: r.status });
  }

  // ── 답을 못 받아도 쓰였는지 확인하는 쓰기 ──
  // 일정 하나를 고친다. 쓸 때 표시(won_op)를 같이 적고, 답이 없거나 판이 다르다는 답이면 다시 읽어 표시가 있으면 쓰인 것으로 본다.
  // 반환: {ok, data} | {ok:false, status, unknown} — unknown = 쓰였는지 모름(다시 읽기도 실패).
  async function patchSure(ctx: Ctx, id: string, body: any, etag: string | undefined, op: string) {
    const marked = { ...body, extendedProperties: { ...(body.extendedProperties || {}), private: { ...(body.extendedProperties?.private || {}), won_op: op } } };
    let r: any = await patch(ctx, id, marked, etag);
    for (let attempt = 0; !r.ok && (unsure(r) || r.status === 412) && attempt < 2; attempt++) {
      const now = await get(ctx, id);
      if (now.ok && priv(now.data).won_op === op) return { ok: true, status: 200, data: now.data };
      if (!now.ok && !absent(now)) return { ok: false, status: r.status, data: {}, unknown: true };
      if (r.status === 412 || attempt === 1) break;
      r = await patch(ctx, id, marked, etag);
    }
    return r;
  }
  // 표시 없이 고친다(같은 값을 다시 써도 되는 쓰기): 답이 없으면 한 번 더 쓴다.
  async function patchAgain(ctx: Ctx, id: string, body: unknown, etag?: string) {
    let r: any = await patch(ctx, id, body, etag);
    if (!r.ok && unsure(r)) r = await patch(ctx, id, body, etag);
    return r;
  }
  // 지운다. 이미 지워져 있으면 지운 것으로 본다. 반환: {ok} | {ok:false, status, unknown}.
  async function delSure(ctx: Ctx, id: string, etag?: string) {
    let r: any = await del(ctx, id, etag);
    if (r.ok || absent(r)) return { ok: true, status: 204 };
    if (!unsure(r)) return { ok: false, status: r.status };
    r = await del(ctx, id, etag);
    if (r.ok || absent(r)) return { ok: true, status: 204 };
    const now = await get(ctx, id);
    if (absent(now) || (now.ok && now.data.status === 'cancelled')) return { ok: true, status: 204 };
    return { ok: false, status: r.status, unknown: !now.ok };
  }
  // 정한 id로 만든다. 답을 못 받았거나 이미 있으면 읽어 잇고, 지워진 채면 되살리고, 그것도 안 되면 새 id로 만든다.
  // 화상 회의 정보 때문에 거절되면 그것만 빼고 만든다(conferenceLost).
  async function insertSure(ctx: Ctx, made: any): Promise<any> {
    const query = write(made.conferenceData ? { conferenceDataVersion: '1' } : {});
    let r: any = await call(ctx, `${events(ctx)}${query}`, { method: 'POST', body: made });
    if (unsure(r)) {
      const had = await get(ctx, made.id);
      if (had.ok && had.data.status !== 'cancelled') return { ok: true, status: 200, data: had.data };
      if (had.ok) r = { ok: false, status: 409, data: {} };
      else if (!absent(had)) return { ok: false, status: r.status, data: {}, unknown: true };
      else {
        r = await call(ctx, `${events(ctx)}${query}`, { method: 'POST', body: made });
        if (unsure(r)) { const again = await get(ctx, made.id); return again.ok && again.data.status !== 'cancelled' ? { ok: true, status: 200, data: again.data } : { ok: false, status: r.status, data: {}, unknown: !absent(again) }; }
      }
    }
    if (r.status === 409) {
      const had = await get(ctx, made.id);
      if (had.ok && had.data.status !== 'cancelled') return { ok: true, status: 200, data: had.data };
      const put = await call(ctx, `${events(ctx)}/${enc(made.id)}${query}`, { method: 'PUT', body: { ...made, status: 'confirmed' } });
      if (put.ok && put.data.status !== 'cancelled') return put;
      return insertSure(ctx, { ...made, id: randomId() });
    }
    if (!r.ok && r.status === 400 && made.conferenceData) { const { conferenceData: _drop, ...rest } = made; return { ...(await insertSure(ctx, rest)), conferenceLost: true }; }
    return r;
  }

  function masterOf(raw: any) {
    const tz = R.validZone(raw.start?.timeZone) ? raw.start.timeZone : ZONE;
    const s = R.edge(raw.start, tz), e = R.edge(raw.end, tz);
    return { raw, id: raw.id as string, etag: raw.etag as string | undefined, tz, allDay: s.allDay, start: s.naive, dur: e.naive - s.naive, lines: (raw.recurrence || []) as string[], parsed: R.readRule(raw.recurrence, { naive: s.naive }, tz) };
  }
  type Master = ReturnType<typeof masterOf>;
  const times = (e: any, tz: string) => { const s = R.edge(e.start, tz), en = R.edge(e.end, tz); return { allDay: s.allDay, start: s.naive, end: en.naive }; };
  const original = (inst: any, m: Master) => R.edge(inst.originalStartTime || inst.start, m.tz).naive;
  const idAt = (m: Master, naive: number) => R.instanceId(m.id, naive, m.allDay, m.tz);

  // 일정을 읽는다. 회차가 이미 없어졌어도(앞선 같은 요청이 끝낸 뒤) 본 일정의 표시가 같은 요청이면 이어서 답한다.
  async function load(ctx: Ctx, eventId: string, requestId: string) {
    const r = await get(ctx, eventId);
    if (!r.ok && !absent(r)) need(r);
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

  // 그 묶음의 따로 고친 회차·지운 회차를 모두 찾는다. 회차를 펼쳐 읽지 않고 캘린더의 예외 일정만 쪽을 나눠 읽으므로 기간에 상관없다.
  async function exceptions(ctx: Ctx, m: Master) {
    const out: any[] = [];
    let pageToken = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      // 필요한 칸만 받는다(캘린더 전체를 쪽 나눠 읽으므로 가볍게).
      const q = new URLSearchParams({ showDeleted: 'true', singleEvents: 'false', maxResults: '2500', fields: EX_FIELDS });
      if (pageToken) q.set('pageToken', pageToken);
      const d = need(await call(ctx, `${events(ctx)}?${q}`));
      for (const it of d.items || []) {
        if (it?.recurringEventId !== m.id || !it.originalStartTime) continue;
        const cancelled = it.status === 'cancelled', dev = cancelled ? null : deviation(it, m);
        if (cancelled || dev) out.push({ orig: original(it, m), cancelled, dev });
      }
      pageToken = d.nextPageToken || '';
      if (!pageToken) return out;
    }
    throw stop('캘린더에 일정이 너무 많아 반복 일정을 묶음째 바꿀 수 없어요. Google 캘린더에서 수정해 주세요.');
  }
  // 그 회차 앞에 규칙이 만든 회차 수(횟수로 끝나는 규칙을 나눌 때). 지운 회차·제외 날짜(EXDATE)도 횟수에 든다.
  async function countBefore(ctx: Ctx, m: Master, instOrig: number) {
    const seen = new Set<number>();
    let pageToken = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const q = new URLSearchParams({ showDeleted: 'true', maxResults: '250', timeMax: new Date((m.allDay ? instOrig : R.fromNaive(instOrig, m.tz)) + R.DAY).toISOString() });
      if (pageToken) q.set('pageToken', pageToken);
      const d = need(await call(ctx, `${events(ctx)}/${enc(m.id)}/instances?${q}`));
      for (const it of d.items || []) { const o = original(it, m); if (o < instOrig) seen.add(o); }
      pageToken = d.nextPageToken || '';
      if (!pageToken) { for (const n of R.readDates(R.splitLines(m.lines).exdates, m.tz) || []) if (n < instOrig && n >= m.start) seen.add(n); return seen.size; }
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
    if (alarms(inst) !== alarms(m.raw)) d.reminders = inst.reminders ?? { useDefault: true };
    if (guests(inst) !== guests(m.raw)) d.attendees = Array.isArray(inst.attendees) ? inst.attendees : [];
    return Object.keys(d).length ? d : null;
  }
  const whole = (edge: any) => edge?.date ? { date: edge.date, dateTime: null, timeZone: null } : { dateTime: edge?.dateTime, timeZone: edge?.timeZone ?? null, date: null };
  const baseOf = (raw: any, fields: any = {}) => {
    const b: any = { orgs: priv(raw).kptu_suborg_ids ?? '[]', attachments: Array.isArray(raw.attachments) ? raw.attachments : [], reminders: raw.reminders, attendees: raw.attendees };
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
    const reminders = dev?.reminders ?? base.reminders, attendees = dev?.attendees ?? base.attendees;
    if (reminders !== undefined) body.reminders = reminders;
    if (attendees !== undefined) body.attendees = attendees;
    return body;
  }
  // 본 일정의 내용이 같은가(판 etag만 바뀌었는지 가릴 때): 제목·메모·장소·색·시각·규칙·담당조직·첨부·알림·참석자·상태.
  const sameContent = (a: any, b: any) => { const key = (e: any) => JSON.stringify([FIELDS.map(f => e[f] ?? null), e.start, e.end, e.recurrence || [], priv(e).kptu_suborg_ids || '', fileIds(e), alarms(e), guests(e), e.status]); return key(a) === key(b); };
  // 되돌리기 표에는 참석자(남의 주소)를 넣지 않는다.
  const forToken = (body: any) => { const { attendees: _drop, ...rest } = body; return rest; };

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

  // 새 규칙 줄들. wanted: undefined = 규칙 그대로 · null = 반복 안 함 · 객체 = 화면에서 고른 규칙.
  // 반환 undefined = 줄을 건드리지 않는다(전체인데 규칙도 날짜도 그대로).
  function nextLines(m: Master, p: Plan, wanted: any, { exNaives = [] as number[], before = 0, from = null as number | null } = {}) {
    if (wanted === null) return null;
    const start = { naive: p.start }, s = R.splitLines(m.lines), shift = shiftOf(p);
    const keep = (lines: string[]) => { const v = R.readDates(lines, m.tz); return v ? v.filter((n: number) => from === null || n >= from).map(shift) : null; };
    const ex = keep(s.exdates), rd = keep(s.rdates);
    const dates = (name: string, list: number[]) => { const l = R.dateLine(name, list, p.allDay, m.tz); return l ? [l] : []; };
    if (wanted) return [R.ruleLine(wanted, start, p.allDay, m.tz), ...dates('EXDATE', [...(ex || []), ...exNaives])];
    const counted = (l: string) => before && R.countOf(l) ? R.withEnd(l, { count: Math.max(1, R.countOf(l)! - before) }) : l;
    if (!p.moved) {
      if (from === null && !exNaives.length) return undefined;
      // 날짜를 옮기지 않았으면 규칙 줄은 글자 그대로(횟수만 앞쪽 회차만큼 줄인다). 제외 날짜·따로 더한 날은 가르는 날 뒤쪽 것만.
      if (!ex || !rd) throw stop(NO_SHIFT);
      return [...s.rrules.map(counted), ...s.others, ...dates('RDATE', rd), ...dates('EXDATE', [...ex, ...exNaives])];
    }
    if (!ex || !rd) throw stop(NO_SHIFT);
    if (m.parsed?.rule) {
      let rule = R.shiftRule(m.parsed.rule, p.dayShift);
      if (rule.count && before) rule = { ...rule, count: Math.max(1, rule.count - before) };
      return [R.ruleLine(rule, start, p.allDay, m.tz), ...dates('EXDATE', [...ex, ...exNaives])];
    }
    if (p.dayShift || p.typeSwitch) throw stop(NO_SHIFT);
    return [...s.rrules.map(counted), ...s.others, ...dates('RDATE', rd), ...dates('EXDATE', [...ex, ...exNaives])];
  }
  // 앞 묶음을 그 회차 바로 앞에서 끝낸 줄들: 규칙은 UNTIL만 바꾸고, 따로 더한 날(RDATE)은 앞쪽 것만 남긴다.
  function cutLines(m: Master, instOrig: number) {
    const s = R.splitLines(m.lines), rd = R.readDates(s.rdates, m.tz);
    if (!rd) throw stop(NO_SHIFT);
    const until = R.untilBefore(instOrig, m.allDay, m.tz), keep = R.dateLine('RDATE', rd.filter((n: number) => n < instOrig), m.allDay, m.tz);
    return [...s.rrules.map((l: string) => R.withEnd(l, { until })), ...s.others, ...(keep ? [keep] : []), ...s.exdates];
  }
  const startEnd = (p: Plan, tz: string) => ({ start: R.edgeOut(p.start, p.allDay, tz), end: R.edgeOut(p.start + p.dur, p.allDay, tz) });

  // ── 우리 기록의 일정 id 잇기: 회차 id가 바뀌면 그 id로 이어 둔 줄을 새 id로 옮긴다(부른 사람 자기 권한으로만 — 주인 RLS 그대로). ──
  type Relink = { from: string; to: string; split: number | null; delta: number; fromAllDay: boolean; toAllDay: boolean; tz: string; one?: { from: string; to: string } | null };
  const reverse = (s: Relink): Relink => ({ from: s.to, to: s.from, split: s.split === null ? null : (s.toAllDay ? R.dayOf(s.split + s.delta) : s.split + s.delta), delta: -s.delta, fromAllDay: s.toAllDay, toAllDay: s.fromAllDay, tz: s.tz, one: s.one ? { from: s.one.to, to: s.one.from } : null });
  async function relink(db: any, s: Relink) {
    const failed: string[] = [];
    if (!db) return failed;
    const like = s.from.replace(/[\\%_]/g, '\\$&') + '\\_%';
    const at = (id: string) => R.parseInstanceId(id, s.tz)?.naive ?? 0;
    const map = (id: string) => {
      if (s.one) return id === s.one.from ? s.one.to : null;
      const p = R.parseInstanceId(id, s.tz);
      if (!p || p.master !== s.from || p.allDay !== s.fromAllDay || (s.split !== null && p.naive < s.split)) return null;
      return R.instanceId(s.to, s.toAllDay ? R.dayOf(p.naive + s.delta) : p.naive + s.delta, s.toAllDay, s.tz);
    };
    const find = (table: string, col: string, select: string) => { const q = db.from(table).select(select); return s.one ? q.eq(col, s.one.from) : q.like(col, like); };
    // 같은 묶음 안에서 날짜만 밀릴 때 새 id가 아직 옮기지 않은 줄의 옛 id와 겹치지 않게, 미는 쪽 끝에서부터 옮긴다.
    const ordered = (moves: any[], col: string) => moves.sort((a, b) => (at(b.row[col]) - at(a.row[col])) * (s.delta >= 0 ? 1 : -1));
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
    // 일정 id 칸을 고칠 권한이 없는 표(넣기·지우기만): 같은 줄을 새 id로 먼저 넣고, 들어간 뒤에 옛 줄을 지운다(넣기가 실패하면 옛 줄이 남는다).
    for (const t of [{ table: 'app_calendar_report_plans', col: 'google_event_id', drop: ['id', 'created_at'] }, { table: 'app_report_line_marks', col: 'ref_key', drop: ['id', 'created_at', 'updated_at'] }]) {
      try {
        let q = find(t.table, t.col, '*');
        if (t.table === 'app_report_line_marks') q = q.eq('ref_kind', 'event');
        const { data, error } = await q;
        if (error) throw error;
        const moves = ordered((data || []).map((row: any) => ({ row, to: map(row[t.col]) })).filter((x: any) => x.to && x.to !== x.row[t.col]), t.col);
        for (const x of moves) {
          const copy = { ...x.row, [t.col]: x.to };
          for (const k of t.drop) delete copy[k];
          const { error: put } = await db.from(t.table).insert(copy);
          if (put) throw put;
          const { error: out } = await db.from(t.table).delete().eq('id', x.row.id);
          if (out) throw out;
        }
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

  // 회차를 쓰고 지우는 사이 본 일정의 판(etag)만 바뀌었을 수 있다: 다시 읽어 내용이 우리가 쓴 그대로면 그 판을 되돌리기 표에 적는다.
  // 내용이 달라졌으면(그사이 다른 곳에서 고침) null — 되돌리기를 주지 않는다.
  async function settledEtag(ctx: Ctx, written: any) {
    const now = await get(ctx, written.id);
    return now.ok && sameContent(now.data, written) ? (now.data.etag as string) : null;
  }
  // 되돌리기 표: 서버가 만들어 화면에 주고, [되돌리기]를 누르면 화면이 그대로 돌려보낸다. 부른 사람 자기 Google 일정에만 쓰인다.
  const undoToken = (ctx: Ctx, steps: any[]) => {
    const token = { v: 1, calendar_id: ctx.calendarId, steps };
    return steps.length && steps.length <= MAX_UNDO_STEPS && JSON.stringify(token).length <= 150000 ? token : null;
  };
  const answer = (ctx: Ctx, event: any, extra: Record<string, unknown>) => ({ ok: true, event: deps.norm(event, ctx.calendarId), ...extra });
  const partial = (ctx: Ctx, scope: string, stage: string, message: string, event: any) => ({ ok: false, partial_failure: true, failed_stage: stage, scope, message, event: deps.norm(event, ctx.calendarId) });
  async function shownEvent(ctx: Ctx, instId: string | null, fallback: any) {
    if (instId) { const r = await get(ctx, instId); if (r.ok && r.data.status !== 'cancelled') return r.data; }
    return fallback;
  }
  const opId = async (requestId: string, stage: string, m: { id: string; etag?: string }) => (await sha(`${requestId || randomId()}|${stage}|${m.id}|${m.etag || ''}`)).slice(0, 32);
  // 지운 일정을 되살린다: 먼저 그 일정을 다시 살리고(PATCH), 안 되면 원래 내용으로 새로 만든다. 반환: {ok, id, made, data}.
  // 잠깐의 막힘(한도 403·429, 서버 5xx, 끊김)은 짧게 다시 해 본다. 그래도 안 되면 새로 만들지 않고 실패로 알린다(잠깐 막힌 것을 두 벌로 만들지 않는다).
  // 새로 만들기는 되살리기가 규칙상 안 될 때(없음 404·410, 거절 400류, 살렸다는데 여전히 지워진 채)만 한다.
  async function revive(ctx: Ctx, id: string, body: any) {
    const busy = (r: any) => unsure(r) || r.status === 403 || r.status === 429;
    let r: any = await patch(ctx, id, { ...body, status: 'confirmed' });
    for (let attempt = 1; !r.ok && busy(r) && attempt <= 2; attempt++) {
      await new Promise(done => setTimeout(done, 150 * attempt));
      const now = await get(ctx, id);
      if (now.ok && now.data.status !== 'cancelled') return { ok: true, id, made: false, data: now.data };
      r = await patch(ctx, id, { ...body, status: 'confirmed' });
    }
    if (r.ok && r.data.status !== 'cancelled') return { ok: true, id, made: false, data: r.data };
    if (!r.ok && busy(r)) return { ok: false, id, made: false, data: null };
    const copy: any = { ...body, status: 'confirmed', id: (await sha(`revive|${id}|${JSON.stringify(body)}`)).slice(0, 40) };
    for (const side of ['start', 'end']) { copy[side] = { ...(copy[side] || {}) }; for (const k of Object.keys(copy[side])) if (copy[side][k] === null) delete copy[side][k]; }
    for (const k of Object.keys(copy)) if (copy[k] === null) delete copy[k];
    if (!copy.start?.date && !copy.start?.dateTime) return { ok: false, id, made: false, data: null };
    const made = await insertSure(ctx, copy);
    return made.ok ? { ok: true, id: made.data.id as string, made: true, data: made.data } : { ok: false, id, made: false, data: null };
  }

  // ── 고치기 ──
  async function update(ctx: Ctx, body: any, sent: any) {
    const scope = ['this', 'following', 'all'].includes(body.scope) ? String(body.scope) : 'this';
    const requestId = /^[A-Za-z0-9-]{8,64}$/.test(String(body.request_id || '')) ? String(body.request_id) : '';
    let wanted = body.recurrence === undefined ? undefined : R.cleanRule(body.recurrence);
    if (body.recurrence !== undefined && wanted === undefined) throw stop('반복 설정을 확인해 주세요.');
    const { start: sentStart, end: sentEnd, ...fields } = sent;
    const { inst, raw, repeated } = await load(ctx, String(body.event_id), requestId);
    const etag = typeof body.etag === 'string' && body.etag ? body.etag : undefined;
    // 받은 id가 본 일정 자신이면 어느 날의 회차인지 모른다: 전체만 한다.
    if (inst && isMaster(inst) && scope !== 'all') throw stop(NEED_DAY);

    // 반복이 아닌 일정(반복을 새로 넣을 때) · 이 일정만
    if (inst && (!recurring(raw) || scope === 'this')) {
      const plain = !recurring(raw), tz = R.validZone(inst.start?.timeZone) ? inst.start.timeZone : ZONE;
      const body2: any = { ...sent };
      if (plain && wanted) {
        const allDay = !!body.all_day, naive = allDay ? R.parseDateKey(body.start_date) : R.toNaive(Date.parse(String(body.start_iso)), ZONE);
        body2.recurrence = [R.ruleLine(wanted, { naive }, allDay, ZONE)];
        if (!allDay) { body2.start = { ...sentStart, timeZone: ZONE }; body2.end = { ...sentEnd, timeZone: ZONE }; }
      }
      const done = await patchSure(ctx, inst.id, body2, etag, await opId(requestId, 'this', inst));
      if (!done.ok && done.unknown) return partial(ctx, 'this', 'write', UNSURE, inst);
      const saved = need(done);
      const t = times(inst, tz);
      const before = forToken(fullBody(baseOf(inst), null, { naive: t.start, dur: t.end - t.start, allDay: t.allDay, tz }));
      before.start = whole(inst.start); before.end = whole(inst.end);
      if (plain) before.recurrence = null;
      return answer(ctx, saved, { scope: 'this', undo: undoToken(ctx, [{ op: 'patch', id: inst.id, etag: saved.etag, body: before }]) });
    }

    const m = masterOf(raw);
    if (raw.organizer && raw.organizer.self === false) throw stop(LOCKED);
    if (raw.eventType && raw.eventType !== 'default') throw stop('이 종류의 일정은 Google 캘린더에서 수정해 주세요.');
    if (repeated) return await again(ctx, scope, raw, requestId);
    if (!inst) throw gone(410);
    if (typeof body.series_etag === 'string' && body.series_etag && m.etag && body.series_etag !== m.etag) throw stop(CHANGED, { code: 'changed' });
    const instOrig = original(inst, m), first = instOrig === m.start;
    const all = scope === 'all' || first;
    const p = planTimes(m, inst, body, all ? m.start : instOrig);
    if (wanted && wanted.freq === 'weekly' && m.parsed?.rule?.wkst) wanted = { ...wanted, wkst: m.parsed.rule.wkst };
    const base = baseOf(raw, fields), oldBase = baseOf(raw), shift = shiftOf(p);
    // 전체 수정의 표시. 예전에 이 묶음을 나눴을 때 남은 칸(won_next·won_at·won_delta)은 비운다 — 같은 요청이 다시 왔을 때 옛 뒤 묶음을 따라가지 않게.
    const mark = (extra: Record<string, unknown> = {}) => ({ private: { ...(fields.extendedProperties?.private || {}), won_req: requestId || null, won_next: null, won_at: null, won_delta: null, ...extra } });

    if (all) {
      // 전체: 본 일정 하나를 고친다. 시각이 옮겨지면 회차 id가 모두 바뀌므로 지운 회차는 규칙(EXDATE)으로, 따로 고친 회차는 새 id에 다시 쓴다.
      const single = wanted === null, reshape = p.moved || single || wanted !== undefined;
      const ex = reshape ? await exceptions(ctx, m) : [];
      const exAt = new Map<number, any>(ex.map(o => [o.orig, o]));
      const modified = ex.filter(o => o.dev);
      const carries = !single && p.moved ? modified.map(o => ({ o, naive: shift(o.orig) })) : [];
      // 옮기기 전에 본다: ① 새로 쓸 id가 옛 묶음의 회차였나(되돌릴 때 지울지 원래 값으로 돌릴지) ② 옛 예외 id 자리로 옮겨 오는 옛 회차가 무엇인가(살아 있는 새 회차가 되나).
      const srcOf = new Map<number, string>(), wasOld = new Map<number, boolean>();
      if (!single && p.moved && !p.typeSwitch) {
        if (ex.length + carries.length > MAX_CARRY * 2) throw stop(TOO_MANY);
        const live = async (naive: number) => { const r = await get(ctx, idAt(m, naive)); if (!r.ok && !absent(r)) need(r); return r.ok && r.data.status !== 'cancelled' && r.data.recurringEventId === m.id; };
        for (const c of carries) if (!exAt.has(c.naive)) wasOld.set(c.naive, await live(c.naive));
        if (wanted === undefined) for (const o of ex) {
          const src = o.orig - p.delta, known = exAt.get(src);
          srcOf.set(o.orig, known ? (known.cancelled ? 'cancelled' : 'modified') : (await live(src)) ? 'plain' : 'none');
        }
      }
      const resets = [...srcOf].filter(([, kind]) => kind === 'plain').map(([naive]) => naive);
      if (carries.length + resets.length > MAX_CARRY) throw stop(TOO_MANY);
      const exNaives = single || !p.moved ? [] : ex.filter(o => o.cancelled).map(o => shift(o.orig));
      const lines = nextLines(m, p, wanted, { exNaives });
      // 반복을 없애면 화면에 보이던 그 날짜의 일정 하나로 남긴다.
      const at = single ? planTimes(m, inst, body, instOrig) : p;
      // 본 일정을 고친 뒤 회차에 다시 쓸 것이 있으면 그 수를 표시해 두고(won_todo), 다 쓴 뒤 지운다 — 중간에 끊긴 채 같은 요청이 다시 오면 사실대로 알린다.
      const todo = carries.length + resets.length;
      const body2: any = { ...fields, ...startEnd(at, m.tz), extendedProperties: mark({ won_todo: todo ? String(todo) : null }) };
      if (lines !== undefined) body2.recurrence = lines;
      const done = await patchSure(ctx, m.id, body2, m.etag, await opId(requestId, 'all', m));
      if (!done.ok && done.unknown) return partial(ctx, 'all', 'write', UNSURE, inst);
      const saved = need(done);
      // 따로 고친 회차를 새 id에 다시 쓴다. 쓰지 못한 회차는 세고, 그 옛 것은 지우지 않는다.
      let lost = 0, stale = 0;
      const carried = new Set<number>(), written = new Set<string>();
      const newId = (naive: number) => R.instanceId(m.id, naive, p.allDay, m.tz);
      for (const c of carries) {
        const r = await patchAgain(ctx, newId(c.naive), fullBody(base, c.o.dev, { naive: c.naive, dur: p.dur, allDay: p.allDay, tz: m.tz }));
        if (r.ok) { carried.add(c.o.orig); written.add(newId(c.naive)); } else lost++;
      }
      for (const naive of resets) if (!written.has(newId(naive))) { const r = await patchAgain(ctx, newId(naive), fullBody(base, null, { naive, dur: p.dur, allDay: p.allDay, tz: m.tz })); if (r.ok) written.add(newId(naive)); else stale++; }
      if (single) lost = modified.filter(o => o.orig !== instOrig).length;
      else if (!p.moved && wanted !== undefined) { for (const o of modified) { const r = await get(ctx, idAt(m, o.orig)); if (!r.ok || r.data.status === 'cancelled') lost++; } }
      // 옮겨진 뒤 규칙에서 벗어난 옛 회차(따로 고친 것)는 새 id에 다시 썼을 때만 지운다. 살아 있는 새 회차와 같은 id는 건드리지 않는다.
      if (!single && p.moved && (wanted === undefined || p.typeSwitch)) for (const o of modified) {
        const id = idAt(m, o.orig), alive = !p.typeSwitch && ['modified', 'plain'].includes(srcOf.get(o.orig) || '');
        if (carried.has(o.orig) && !alive && !written.has(id) && !(await delSure(ctx, id)).ok) stale++;
      }
      let lastEtag: string | null = saved.etag;
      if (todo || modified.length) {
        const fin = todo && !lost && !stale ? await patchAgain(ctx, m.id, { extendedProperties: { private: { won_todo: null } } }) : null;
        lastEtag = fin && !fin.ok ? null : await settledEtag(ctx, fin?.ok ? fin.data : saved);
      }
      const link: Relink | null = single ? { from: m.id, to: m.id, split: null, delta: 0, fromAllDay: m.allDay, toAllDay: at.allDay, tz: m.tz, one: { from: inst.id, to: m.id } }
        : p.moved ? { from: m.id, to: m.id, split: null, delta: p.delta, fromAllDay: m.allDay, toAllDay: p.allDay, tz: m.tz } : null;
      const linksFailed = link ? await relink(ctx.db, link) : [];
      // 되돌리기: 본 일정을 원래 값으로(읽은 판일 때만) → 새 id에 쓴 것 치우기 → 옛 회차의 따로 고친 것·지운 것 다시.
      const steps: any[] = [{ op: 'patch', id: m.id, etag: lastEtag || undefined, body: { ...forToken(fullBody(oldBase, null, { naive: m.start, dur: m.dur, allDay: m.allDay, tz: m.tz })), status: undefined, recurrence: m.lines.length ? m.lines : null, extendedProperties: { private: { kptu_suborg_ids: oldBase.orgs, won_req: null } } } }];
      for (const id of written) {
        const naive = R.parseInstanceId(id, m.tz)!.naive;
        if (p.typeSwitch || (!exAt.has(naive) && !wasOld.get(naive) && srcOf.get(naive) === undefined)) steps.push({ op: 'delete', id });
        else if (!exAt.has(naive)) steps.push({ op: 'patch', id, body: forToken(fullBody(oldBase, null, { naive, dur: m.dur, allDay: m.allDay, tz: m.tz })) });
      }
      for (const o of ex) {
        if (o.cancelled) steps.push({ op: 'delete', id: idAt(m, o.orig) });
        else steps.push({ op: 'patch', id: idAt(m, o.orig), body: forToken(fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz })) });
      }
      if (link) steps.push({ op: 'relink', spec: reverse(link) });
      let moved: any = null;
      const target = String(body.target_calendar_id || '').trim();
      if (target && target !== ctx.calendarId) moved = await moveSeries(ctx, m.id, target, saved);
      const there = { ...ctx, calendarId: moved?.ok ? target : ctx.calendarId };
      const shown = await shownEvent(there, single || isMaster(inst) ? null : newId(shift(instOrig)), saved);
      return { ...answer(there, shown, { scope: 'all', undo: moved || !lastEtag ? null : undoToken(ctx, steps) }), ...(lost ? { exceptions_lost: lost } : {}), ...(stale ? { cleanup_failed: stale } : {}), ...(linksFailed.length || moved?.links?.length ? { links_failed: [...linksFailed, ...(moved?.links || [])] } : {}), ...(moved && !moved.ok ? { message: '내용은 저장했어요. 캘린더는 옮기지 못했어요.' } : {}) };
    }

    // 이후 모두: ① 새 묶음 → ② 앞 묶음을 그 회차 바로 앞에서 끝냄.
    const hasCount = R.splitLines(m.lines).rrules.some((l: string) => R.countOf(l));
    const after = (await exceptions(ctx, m)).filter(o => o.orig >= instOrig);
    const carries = after.filter(o => o.dev && o.orig !== instOrig).map(o => ({ o, naive: shift(o.orig) }));
    if (carries.length > MAX_CARRY) throw stop(TOO_MANY);
    const before = hasCount ? await countBefore(ctx, m, instOrig) : 0;
    const lines = nextLines(m, p, wanted, { exNaives: after.filter(o => o.cancelled).map(o => shift(o.orig)), before, from: instOrig });
    const oldLines = cutLines(m, instOrig);
    const newId = requestId ? await sha(`${m.id}|${instOrig}|${requestId}`) : randomId();
    const made: any = { id: newId, ...Object.fromEntries(FIELDS.map(f => [f, base[f] ?? undefined])), ...startEnd(p, m.tz), ...(lines ? { recurrence: lines } : {}), extendedProperties: { ...(raw.extendedProperties?.shared ? { shared: raw.extendedProperties.shared } : {}), private: { ...priv(raw), ...(fields.extendedProperties?.private || {}), won_req: requestId || undefined, won_op: undefined, won_next: undefined, won_at: undefined, won_delta: undefined, won_todo: undefined, won_split: undefined, won_split_of: m.id } }, attachments: base.attachments };
    for (const f of ['reminders', 'attendees', 'guestsCanModify', 'guestsCanInviteOthers', 'guestsCanSeeOtherGuests', 'conferenceData', 'source']) if (raw[f] !== undefined) made[f] = raw[f];
    for (const side of ['start', 'end']) for (const k of Object.keys(made[side])) if (made[side][k] === null) delete made[side][k];
    const created = await insertSure(ctx, made);
    if (!created.ok && created.unknown) return partial(ctx, 'following', 'create', UNSURE, inst);
    const fresh = need(created), freshId = fresh.id as string;
    const cut = await patchSure(ctx, m.id, { recurrence: oldLines, extendedProperties: { private: { won_req: requestId || null, won_next: freshId, won_at: String(instOrig), won_delta: String(p.delta), won_split: requestId || null } } }, m.etag, await opId(requestId, 'cut', m));
    if (!cut.ok) {
      // 앞 묶음을 끝냈는지 모르면 새 묶음을 지우지 않는다. 끝내지 못한 것이 확인됐을 때만 새 묶음을 지워 원래대로 둔다.
      if (cut.unknown) return partial(ctx, 'following', 'split', TWICE, inst);
      const back = await delSure(ctx, freshId);
      if (back.ok) need(cut);
      return partial(ctx, 'following', 'split', TWICE, inst);
    }
    const { lost, stale, linksFailed, link } = await finishSplit(ctx, m, fresh, instOrig, p.delta, after);
    const cutEtag = after.some(o => o.dev) ? await settledEtag(ctx, cut.data) : cut.data.etag;
    const steps: any[] = [{ op: 'patch', id: m.id, etag: cutEtag || undefined, body: { recurrence: m.lines, extendedProperties: { private: { won_req: null, won_next: null, won_at: null, won_delta: null, won_split: null } } } }];
    for (const o of after) {
      if (o.cancelled) steps.push({ op: 'delete', id: idAt(m, o.orig) });
      else steps.push({ op: 'patch', id: idAt(m, o.orig), body: forToken(fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz })) });
    }
    steps.push({ op: 'delete', id: freshId }, { op: 'relink', spec: reverse(link) });
    const shown = await shownEvent(ctx, lines ? R.instanceId(freshId, p.start, p.allDay, m.tz) : null, fresh);
    return { ...answer(ctx, shown, { scope: 'following', undo: cutEtag ? undoToken(ctx, steps) : null }), ...(lost ? { exceptions_lost: lost } : {}), ...(stale ? { cleanup_failed: stale } : {}), ...(linksFailed.length ? { links_failed: linksFailed } : {}), ...(created.conferenceLost ? { conference_lost: true } : {}) };
  }
  // 이후 모두의 뒤처리: 가르는 회차 뒤에 남은 옛 회차(따로 고친 것)를 새 묶음의 같은 회차에 다시 쓰고, 쓰였을 때만 옛 것을 지운다(끝난 뒤 날짜라
  // 살아 있는 회차와 겹치지 않는다). 우리 기록의 id도 새 묶음으로 옮긴다. 여러 번 해도 같은 결과라, 중간에 끊긴 요청이 다시 와도 여기서 마저 한다.
  async function finishSplit(ctx: Ctx, m: Master, fresh: any, instOrig: number, delta: number, after: any[]) {
    const t = times(fresh, m.tz), base = baseOf(fresh), shift = (orig: number) => t.allDay ? R.dayOf(orig + delta) : orig + delta;
    let lost = 0, stale = 0;
    for (const o of after) {
      if (!o.dev) continue;
      if (o.orig !== instOrig) {
        const naive = shift(o.orig);
        const r = await patchAgain(ctx, R.instanceId(fresh.id, naive, t.allDay, m.tz), fullBody(base, o.dev, { naive, dur: t.end - t.start, allDay: t.allDay, tz: m.tz }));
        if (!r.ok) { lost++; continue; }
      }
      if (!(await delSure(ctx, idAt(m, o.orig))).ok) stale++;
    }
    const link: Relink = { from: m.id, to: fresh.id, split: instOrig, delta, fromAllDay: m.allDay, toAllDay: t.allDay, tz: m.tz };
    return { lost, stale, link, linksFailed: await relink(ctx.db, link) };
  }
  // 같은 요청이 이미 본 일정에 쓰였다: 다시 쓰지 않는다. 뒤처리가 끊겼을 수 있으니 이후 모두는 뒤처리를 마저 하고,
  // 전체는 회차에 다시 쓰지 못한 수를 사실대로 알린다. 만든 새 묶음이 지워져 있으면 되살리고, 못 살리면 실패로 알린다.
  // 뒤 묶음(won_next)은 이 요청이 '이후 모두'로 만든 것일 때만(won_split이 같은 요청) 따라간다 — 다른 때 남은 칸을 따라가 일부러 지운 묶음을 되살리지 않는다.
  async function again(ctx: Ctx, scope: string, raw: any, requestId: string) {
    const mine = !!requestId && priv(raw).won_split === requestId;
    const nextId = mine && priv(raw).won_next ? String(priv(raw).won_next) : '', todo = Number(priv(raw).won_todo) || 0;
    if (!nextId) return answer(ctx, raw, { scope, repeated: true, undo: null, ...(todo ? { exceptions_lost: todo } : {}) });
    let made = await get(ctx, nextId);
    if (!made.ok && !absent(made)) return partial(ctx, scope, 'read', UNSURE, raw);
    if (!made.ok || made.data.status === 'cancelled') {
      const back = made.ok ? await patch(ctx, nextId, { status: 'confirmed' }) : made;
      if (!back.ok || back.data.status === 'cancelled') return partial(ctx, scope, 'revive', '이후 일정이 지워져 있고 되살리지 못했어요. Google 캘린더 휴지통에서 되살려 주세요.', raw);
      made = back;
    }
    const at = Number(priv(raw).won_at), delta = Number(priv(raw).won_delta);
    let extra: Record<string, unknown> = {};
    if (priv(raw).won_at !== undefined && Number.isFinite(at) && Number.isFinite(delta)) {
      const m = masterOf(raw);
      const done = await finishSplit(ctx, m, made.data, at, delta, (await exceptions(ctx, m)).filter(o => o.orig >= at));
      extra = { ...(done.lost ? { exceptions_lost: done.lost } : {}), ...(done.stale ? { cleanup_failed: done.stale } : {}), ...(done.linksFailed.length ? { links_failed: done.linksFailed } : {}) };
    }
    return answer(ctx, made.data, { scope, repeated: true, undo: null, ...extra });
  }

  // 전체를 다른 캘린더로: 본 일정을 옮기고, 우리 기록의 캘린더 칸도 맞춘다. 실패하면 내용 저장은 그대로 두고 알린다.
  async function moveSeries(ctx: Ctx, masterId: string, target: string, saved: any) {
    const list = await call(ctx, `${API}/users/me/calendarList?minAccessRole=writer`);
    const items = list.ok ? list.data.items || [] : [];
    const to = items.find((c: any) => c.id === target || (target === 'primary' && c.primary));
    if (!to || !['owner', 'writer'].includes(to.accessRole)) return { ok: false };
    const primary = items.find((c: any) => c.primary);
    let moved = await call(ctx, `${events(ctx)}/${enc(masterId)}/move?${new URLSearchParams({ destination: target, sendUpdates: 'none' })}`, { method: 'POST' });
    // 옮겼는데 답만 못 받았으면 옮긴 곳에서 읽어 확인한다.
    if (!moved.ok && (unsure(moved) || absent(moved))) { const there = await call(ctx, `${events(ctx, target)}/${enc(masterId)}`); if (there.ok && there.data.status !== 'cancelled') moved = there; }
    if (!moved.ok) return { ok: false };
    // 비공개 칸(담당조직 등)은 캘린더 사본마다 따로라 옮긴 곳에 다시 적는다.
    await call(ctx, `${events(ctx, target)}/${enc(masterId)}${write()}`, { method: 'PATCH', body: { extendedProperties: { private: priv(saved) } } });
    const from = [...new Set([ctx.calendarId, ...(ctx.calendarId === 'primary' || ctx.calendarId === primary?.id ? ['primary', primary?.id].filter(Boolean) : [])])];
    return { ok: true, links: await relinkCalendar(ctx.db, masterId, from, target) };
  }

  // ── 지우기 ──
  // 되살릴 때 쓸 원래 내용(참석자는 넣지 않는다).
  const snapshot = (e: any) => {
    const tz = R.validZone(e.start?.timeZone) ? e.start.timeZone : ZONE, t = times(e, tz);
    const body = forToken(fullBody(baseOf(e), null, { naive: t.start, dur: t.end - t.start, allDay: t.allDay, tz }));
    body.start = whole(e.start); body.end = whole(e.end);
    if (isMaster(e)) body.recurrence = e.recurrence;
    return body;
  };
  const lostParts = (e: any) => !!(e?.attendees?.length || e?.conferenceData);
  const unsureDelete = (scope: string) => ({ ok: false, partial_failure: true, failed_stage: 'write', scope, message: DELETE_UNSURE });
  async function remove(ctx: Ctx, body: any) {
    const scope = ['this', 'following', 'all'].includes(body.scope) ? String(body.scope) : 'this';
    const inst = need(await get(ctx, String(body.event_id)));
    if (inst.status === 'cancelled') throw gone(410);
    const etag = typeof body.etag === 'string' && body.etag ? body.etag : undefined;
    // 받은 id가 본 일정 자신이면 '이 일정만'·'이후 모두'로 지우지 않는다(묶음 전체가 지워진다).
    if (isMaster(inst) && scope !== 'all') throw stop(NEED_DAY);
    if (!recurring(inst) || scope === 'this') {
      const out = await delSure(ctx, inst.id, etag);
      if (!out.ok) { if (out.unknown) return unsureDelete('this'); need(out); }
      return { ok: true, scope: 'this', undo: undoToken(ctx, [{ op: 'revive', id: inst.id, body: snapshot(inst), guests: lostParts(inst) }]) };
    }
    const raw = inst.recurringEventId ? need(await get(ctx, inst.recurringEventId)) : inst;
    const m = masterOf(raw);
    // 초대받은 일정(남이 만든 묶음)은 묶음째 지우지 않는다 — 앱이 다루는 것은 내 캘린더에 놓인 그 한 회차뿐이다.
    if (raw.organizer && raw.organizer.self === false) throw stop(LOCKED);
    if (typeof body.series_etag === 'string' && body.series_etag && m.etag && body.series_etag !== m.etag) throw stop(CHANGED, { code: 'changed' });
    const instOrig = original(inst, m), oldBase = baseOf(raw);
    if (scope === 'all' || instOrig === m.start) {
      const ex = await exceptions(ctx, m);
      const out = await delSure(ctx, m.id, m.etag);
      if (!out.ok) { if (out.unknown) return unsureDelete('all'); need(out); }
      const steps: any[] = [{ op: 'revive', id: m.id, body: snapshot(raw), master: { allDay: m.allDay, tz: m.tz }, guests: lostParts(raw) }];
      for (const o of ex) steps.push(o.cancelled ? { op: 'delete', id: idAt(m, o.orig), at: o.orig } : { op: 'patch', id: idAt(m, o.orig), at: o.orig, body: forToken(fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz })) });
      return { ok: true, scope: 'all', undo: undoToken(ctx, steps) };
    }
    const after = (await exceptions(ctx, m)).filter(o => o.orig >= instOrig);
    const cut = await patchSure(ctx, m.id, { recurrence: cutLines(m, instOrig), extendedProperties: { private: { won_req: null, won_next: null } } }, m.etag, await opId('', 'cut', m));
    if (!cut.ok && cut.unknown) return unsureDelete('following');
    const done = need(cut);
    const steps: any[] = [{ op: 'patch', id: m.id, etag: done.etag, body: { recurrence: m.lines } }];
    let stale = 0;
    for (const o of after) {
      const id = idAt(m, o.orig);
      if (o.dev) { if (!(await delSure(ctx, id)).ok) stale++; steps.push({ op: 'patch', id, body: forToken(fullBody(oldBase, o.dev, { naive: o.orig, dur: m.dur, allDay: m.allDay, tz: m.tz })) }); }
      else steps.push({ op: 'delete', id });
    }
    if (after.some(o => o.dev)) { const e = await settledEtag(ctx, done); if (e) steps[0].etag = e; else return { ok: true, scope: 'following', undo: null, ...(stale ? { cleanup_failed: stale } : {}) }; }
    return { ok: true, scope: 'following', undo: undoToken(ctx, steps), ...(stale ? { cleanup_failed: stale } : {}) };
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
      else if (k === 'reminders') {
        const r = v as any;
        if (!r || typeof r !== 'object' || Object.keys(r).some(x => !['useDefault', 'overrides'].includes(x)) || (r.overrides !== undefined && (!Array.isArray(r.overrides) || r.overrides.length > 5 || r.overrides.some((o: any) => !['email', 'popup'].includes(o?.method) || !Number.isInteger(o?.minutes) || o.minutes < 0 || o.minutes > 40320)))) return null;
        out.reminders = { useDefault: !!r.useDefault, ...(r.overrides ? { overrides: r.overrides.map((o: any) => ({ method: o.method, minutes: o.minutes })) } : {}) };
      } else if (k === 'extendedProperties') {
        const p = (v as any)?.private;
        if (!p || typeof p !== 'object' || Object.keys(v as any).some(x => x !== 'private')) return null;
        const keep: any = {};
        for (const [pk, pv] of Object.entries(p)) { if (!['kptu_suborg_ids', 'won_req', 'won_next', 'won_at', 'won_delta', 'won_split'].includes(pk) || (pv !== null && (typeof pv !== 'string' || pv.length > 4000))) return null; keep[pk] = pv; }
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
      const at = Number.isFinite(s.at) ? Number(s.at) : null;
      if (s.op === 'delete') return { op: 'delete', id: String(s.id), at };
      const body = s.op === 'patch' || s.op === 'revive' ? cleanBody(s.body) : null;
      if (!body || (s.etag !== undefined && (typeof s.etag !== 'string' || s.etag.length > 200))) throw bad();
      if (s.op === 'patch') return { op: 'patch', id: String(s.id), body, etag: s.etag, at };
      const master = s.master ? (typeof s.master.allDay === 'boolean' && R.validZone(s.master.tz) ? { allDay: s.master.allDay as boolean, tz: String(s.master.tz) } : undefined) : null;
      if (master === undefined) throw bad();
      return { op: 'revive', id: String(s.id), body, master, guests: !!s.guests };
    });
    const op = (await sha('undo|' + JSON.stringify(token))).slice(0, 32);
    let failed = 0, linksFailed: string[] = [], shown: any = null, note = '';
    // 지운 묶음을 새로 만들어 되살렸으면 뒤 단계의 회차 id는 새 묶음 것으로 바꿔 쓴다.
    let remap: { from: string; to: string; allDay: boolean; tz: string } | null = null;
    const idOf = (s: any) => remap && s.at !== null && s.id.startsWith(remap.from + '_') ? R.instanceId(remap.to, s.at, remap.allDay, remap.tz) : s.id;
    const [head, ...rest] = steps;
    const restores = rest.filter((s: any) => s.op === 'patch'), cleanups = rest.filter((s: any) => s.op === 'delete'), links = rest.filter((s: any) => s.op === 'relink');
    if (head.op === 'revive') {
      // 지운 것 되돌리기: 먼저 그 일정을 되살린다(안 되면 원래 내용으로 새로 만든다).
      const back = await revive(ctx, head.id, head.body);
      if (!back.ok) throw stop('되돌리지 못했어요. Google 캘린더 휴지통에서 되살려 주세요.');
      shown = back.data;
      if (back.made) {
        note = head.guests ? '지운 일정을 새로 만들어 되돌렸어요. 참석자·화상 회의는 다시 넣어 주세요.' : '지운 일정을 새로 만들어 되돌렸어요.';
        if (head.master) { remap = { from: head.id, to: back.id, allDay: head.master.allDay, tz: head.master.tz }; linksFailed = await relink(ctx.db, { from: head.id, to: back.id, split: null, delta: 0, fromAllDay: head.master.allDay, toAllDay: head.master.allDay, tz: head.master.tz }); }
        else linksFailed = await relink(ctx.db, { from: head.id, to: back.id, split: null, delta: 0, fromAllDay: false, toAllDay: false, tz: ZONE, one: { from: head.id, to: back.id } });
      }
      for (const s of restores) { const r = await patchAgain(ctx, idOf(s), s.body, s.etag); if (!r.ok) failed++; }
    } else if (head.op === 'patch') {
      // 고친 것 되돌리기. 차례: ① 그사이 바뀌었나 읽어 본다 ② 옛 회차의 따로 고친 것부터 되살린다 ③ 본 일정을 원래 값으로(읽은 판일 때만)
      // ④ 새로 만든 것을 치운다. ②가 하나라도 안 되면 ③으로 가지 않는다(본 일정만 돌아가면 그 회차가 빈다). ④는 앞이 다 됐을 때만.
      let applied = false, seen: any = null;
      if (head.etag) {
        const now = await get(ctx, head.id);
        if (!now.ok) { if (absent(now)) throw gone(now.status); throw stop('되돌리기 결과를 확인하지 못했어요. 달력에서 확인해 주세요.'); }
        applied = priv(now.data).won_op === op;
        if (!applied && now.data.etag !== head.etag) throw stop('그사이 다른 곳에서 바뀌어 되돌리지 않았어요.', { code: 'changed' });
        shown = seen = now.data;
      }
      // ② 옛 회차 되살리기. 되살리기 전 모양을 적어 둔다 — ③에서 정말 바뀐 것으로 드러나면 도로 돌려 두 벌이 남지 않게 한다.
      const undone: { id: string; was: any }[] = [];
      const rollback = async () => { for (const u of undone.reverse()) { if (u.was === null) await delSure(ctx, u.id); else await patchAgain(ctx, u.id, u.was); } };
      for (const s of restores) {
        const pre = await get(ctx, s.id);
        const was = pre.ok && pre.data.status !== 'cancelled' ? forToken(fullBody(baseOf(pre.data), null, { naive: 0, dur: 0, allDay: false, tz: ZONE })) : null;
        if (was) { was.start = whole(pre.data.start); was.end = whole(pre.data.end); }
        const r = await patchAgain(ctx, s.id, s.body, s.etag);
        if (!r.ok) { await rollback(); throw stop('되돌리지 못했어요. 달력에서 확인해 주세요.'); }
        undone.push({ id: s.id, was });
      }
      if (!applied) {
        let r: any = await patchSure(ctx, head.id, head.body, head.etag, op);
        if (!r.ok && r.status === 412 && seen) {
          // 회차를 되살리면서 본 일정의 판만 바뀌었을 수 있다: 다시 읽어 내용이 ①에서 본 그대로면 새 판으로 이어서 하고, 정말 바뀌었으면 되살린 회차를 도로 치운다.
          const now = await get(ctx, head.id);
          if (now.ok && sameContent(now.data, seen)) r = await patchSure(ctx, head.id, head.body, now.data.etag, op);
        }
        if (!r.ok && r.unknown) throw stop('되돌리기 결과를 확인하지 못했어요. 달력에서 확인해 주세요.');
        if (!r.ok) await rollback();
        if (r.status === 412) throw stop('그사이 다른 곳에서 바뀌어 되돌리지 않았어요.', { code: 'changed' });
        shown = need(r);
      }
    } else throw bad();
    // 치우기(새로 만든 묶음·새 id에 쓴 회차 지우기, 지웠던 회차 다시 지우기)는 앞 단계가 모두 됐을 때만 한다 — 안 그러면 두 벌로 남기고 알린다.
    if (!failed) for (const s of cleanups) { const r = await delSure(ctx, idOf(s)); if (!r.ok) failed++; }
    if (!failed) for (const s of links) linksFailed = [...linksFailed, ...(await relink(ctx.db, s.spec))];
    if (failed) return { ok: false, partial_failure: true, message: '일부만 되돌렸어요. 달력에서 확인해 주세요.' };
    return { ok: true, ...(note ? { message: note } : {}), ...(shown?.id && shown.start ? { event: deps.norm(shown, ctx.calendarId) } : {}), ...(linksFailed.length ? { links_failed: linksFailed } : {}) };
  }

  // ── 읽기: 수정 창이 반복 칸을 그리는 데 쓰는 값 ──
  async function info(ctx: Ctx, e: any) {
    if (!recurring(e)) return null;
    const r = e.recurringEventId ? await get(ctx, e.recurringEventId) : { ok: true, data: e };
    if (!r.ok || !r.data?.start || r.data.status === 'cancelled') return null;
    const m = masterOf(r.data);
    if (!m.parsed) return null;
    const rule = m.parsed.rule;
    // master = 받은 일정이 회차가 아니라 본 일정 자신(어느 날인지 모름 — 화면은 전체만 고르게 한다).
    return { id: m.id, etag: m.etag || null, rule: rule ? { freq: rule.freq, interval: rule.interval, days: rule.days, until: rule.until, count: rule.count } : null, text: m.parsed.text, complex: m.parsed.complex, first: original(e, m) === m.start, locked: r.data.organizer?.self === false, master: isMaster(e) };
  }
  // 새 일정의 반복 줄. first = 만들어진 본 일정 id → 첫 회차 id.
  function createLines(body: any) {
    if (body.recurrence === undefined || body.recurrence === null) return null;
    const rule = R.cleanRule(body.recurrence);
    if (!rule) throw stop('반복 설정을 확인해 주세요.');
    const allDay = !!body.all_day, naive = allDay ? R.parseDateKey(body.start_date) : R.toNaive(Date.parse(String(body.start_iso)), ZONE);
    if (!Number.isFinite(naive)) throw stop('시작·종료 시간을 확인해 주세요.');
    return { recurrence: [R.ruleLine(rule, { naive }, allDay, ZONE)], timeZone: allDay ? null : ZONE, first: (id: string) => R.instanceId(id, naive, allDay, ZONE) };
  }
  // 범위 없이 온 옛 요청(그 일정 하나만 고치거나 지움)이 본 일정 id를 가리키면 묶음 전체가 바뀌거나 지워진다: 쓰기 전에 읽어 막는다.
  async function refuseMaster(ctx: Ctx, eventId: string) {
    const r = await get(ctx, eventId);
    if (r.ok && r.data.status !== 'cancelled' && isMaster(r.data)) throw stop(NEED_DAY);
  }
  // 일정 하나 읽기(새로 만든 반복 일정의 첫 회차를 화면에 주려고). 없으면 null.
  async function read(ctx: Ctx, id: string) {
    const r = await get(ctx, id);
    return r.ok && r.data.status !== 'cancelled' ? r.data : null;
  }
  return { update, remove, undo, info, createLines, refuseMaster, read };
}
