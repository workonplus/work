// 펼친 폴드(CSS 폭 약 690px, 폰 틀·손가락) 시험 자료: 두 칸이 모두 화면보다 길어지는 조직·기록·보고·할 일(이름·글은 모두 지어낸 것, 서버는 흉내).
// 짧은 자료로는 칸 스크롤·가림·자리 튐이 드러나지 않는다(이슈 5553).
import { openHome } from './home-entry.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', NOW = '2026-10-06T01:00:00Z', ME = 'home-test';
export const FOLD = { viewport: { width: 690, height: 770 }, hasTouch: true, isMobile: true };
const two = n => String(n).padStart(2, '0');
const day = n => new Date(Date.parse(NOW) + n * 86400e3).toISOString().slice(0, 10);
export async function openFold(page) {
  const orgs = Array.from({ length: 30 }, (_, i) => ({ id: 'o' + i, workspace_id: 'w', name: `가상 ${two(i)} 지부`, active: true, created_by: ME, updated_at: NOW }));
  const updates = Array.from({ length: 25 }, (_, i) => ({ id: 'u' + i, organization_id: 'o0', raw_text: `가상 기록 ${i}`, detail_text: null, occurred_at: new Date(Date.parse(NOW) - i * 86400e3).toISOString(), created_at: NOW }));
  const meetings = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, workspace_id: 'w', title: `가상 회의 ${two(i)}`, series_name: '가상 상집', round_no: 40 - i, meeting_at: NOW, transcript_text: `가상 결과 ${i}\n`.repeat(50), activity_kind: 'meeting', created_by: ME, created_at: NOW, updated_at: NOW, notes: '', decisions: '' }));
  const tasks = Array.from({ length: 40 }, (_, i) => ({ id: 't' + i, title: `가상 할 일 ${two(i)}`, due: day(i < 15 ? 0 : i % 6 + 1), status: 'needsAction', notes: '', taskListId: 'default', taskListTitle: '내 할 일' }));
  const errors = [], updated = [], reads = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { beforeLoad: async () => {
    const q = r => new URL(r.request().url()).searchParams, table = (name, fn) => page.route(`${SB}/rest/v1/${name}?**`, r => r.request().method() === 'GET' ? r.fulfill({ json: fn(q(r)) }) : r.fallback());
    const one = (rows, p) => p.get('id')?.startsWith('eq.') ? rows.filter(x => 'eq.' + x.id === p.get('id')) : rows;
    await table('app_suborganizations', p => one(orgs, p));
    await table('app_suborganization_assignees', p => p.get('user_id') ? [{ user_id: ME }] : orgs.map(o => ({ organization_id: o.id, user_id: ME })));
    await table('app_suborganization_updates', p => updates.filter(u => (p.get('organization_id') || 'o0').includes(u.organization_id)));
    await table('app_meetings', p => one(meetings, p));
    await page.route('**/functions/v1/google-tasks**', r => {
      const action = q(r).get('action'), body = r.request().postDataJSON?.() || null;
      if (action === 'links') return r.fulfill({ json: { links: [], meeting_links: [] } });
      if (action === 'update') { const t = tasks.find(x => x.id === body.task_id); Object.assign(t, { title: body.title, notes: body.notes, due: body.due }); updated.push(body); return r.fulfill({ json: { ok: true, task: t } }); }
      reads.push(action);
      return r.fulfill({ json: { connected: true, authorized: true, needs_reconnect: false, tasks, pending_scope: 'all' } });
    });
  } });
  return { errors, updated, reads };
}
