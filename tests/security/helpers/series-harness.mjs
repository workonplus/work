import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { withOwner } from './owner-member.mjs';
import { withEdgeShared } from './edge-shared.mjs';
import { createFakeGoogle, createFakeDb } from './fake-google-series.mjs';
import { createSeries } from '../../../supabase/functions/google-calendar/series.ts';

// CAL-반복일정수정(요청 #5206) 서버 시험 틀: 운영 handler(index.ts)와 series.ts를 그대로 돌리고 Google·표만 가짜다. 값은 모두 지어낸 것이다.
const source = stripTypeScriptTypes(withEdgeShared(readFileSync(new URL('../../../supabase/functions/google-calendar/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, ''), { mode: 'strip' });
export function harness(seed, tables = {}, options = {}) {
  let handler;
  const google = createFakeGoogle(seed, options), db = createFakeDb(tables, options);
  const admin = { auth: { getUser: async () => ({ data: { user: { id: 'user-a' } }, error: null }) }, from: () => { const b = { select: () => b, eq: () => b, in: () => b, update: () => b, maybeSingle: async () => ({ data: { access_token: 'synthetic', token_expires_at: new Date(Date.now() + 3600000).toISOString() }, error: null }), then: r => r({ data: [], error: null }) }; return b; } };
  const createClient = (_url, _key, opts) => opts?.global?.headers?.Authorization ? db : admin;
  new Function('Deno', 'createClient', 'fetch', 'createSeries', 'createEventFiles', 'console', source)({ env: { get: key => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', SUPABASE_ANON_KEY: 'synthetic-public' }[key]) }, serve: fn => handler = fn }, withOwner(createClient), google.fetch, deps => createSeries({ ...deps, fetch: google.fetch }), () => ({}), { ...console, error: () => {} });
  const send = async (method, query, body) => { const r = await handler(new Request('https://sb.example/functions/v1/google-calendar' + query, { method, headers: { Authorization: 'Bearer user-token' }, body: body ? JSON.stringify(body) : undefined })); return { status: r.status, body: await r.json() }; };
  return { google, db, post: body => send('POST', '', { calendar_id: 'cal', ...body }), event: id => send('GET', `?action=event&calendarId=cal&eventId=${encodeURIComponent(id)}`), writes: () => google.calls.filter(c => c.method !== 'GET') };
}
// 매주 수요일 10:00~11:00(서울), 2027-01-06부터. 회차 id의 원래 시작은 UTC(01:00Z).
export const weekly = (extra = {}) => ({ id: 'ser', summary: '합성 회의', location: '가상 회의실', description: '', start: { dateTime: '2027-01-06T10:00:00+09:00', timeZone: 'Asia/Seoul' }, end: { dateTime: '2027-01-06T11:00:00+09:00', timeZone: 'Asia/Seoul' }, recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE'], organizer: { self: true }, ...extra });
export const inst = day => `ser_202701${day}T010000Z`;
export const edit = (day, extra = {}) => ({ action: 'update-event', event_id: inst(day), title: '합성 회의', memo: '', location: '가상 회의실', all_day: false, start_iso: `2027-01-${day}T01:00:00.000Z`, end_iso: `2027-01-${day}T02:00:00.000Z`, ...extra });
export const starts = (h, n = 8) => h.google.visible().slice(0, n).map(e => e.start);
export const titles = (h, n = 8) => h.google.visible().slice(0, n).map(e => e.title);
