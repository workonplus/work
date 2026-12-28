// WEEKLY-수기수정본(요청 3661): '내 수정본'을 올린 뒤, 그 파일의 3. 2)·4. 1) 표에 사람이 새로 쓴 줄을 조직 기록으로 채우는 읽기·쓰기(규칙은 weekly-final-fill.mjs).
// 새 저장 길·권한 없음: 읽기는 내 로그인(owner RLS) REST, 쓰기는 주간 보고 → 조직 기록 채우기(PR 3518)와 같은 quick-save.js saveOrganizationUpdate(source_kind 'user').
// 되돌리기는 조직 창 [기록 삭제]와 같은 휴지통 길(org-row-delete.js orgRowDeletePath + trash-actions.js deleteManyToTrash — 휴지통에서 다시 되살릴 수 있음).
// 글은 로그에 쓰지 않는다. 브라우저 저장소 없음.
import {finalFillPlan} from './weekly-final-fill.mjs';
import {recordItem, readRange, newRecordFields} from './record-window-model.mjs';
import {selectMyOrganizations} from './my-organizations.js';
import {word} from './brand/brand.mjs';
import {readRows} from './page-reads.mjs';

const enc = encodeURIComponent;
const UPD = '/rest/v1/app_suborganization_updates';
const UPD_COLS = 'id,organization_id,raw_text,occurred_at,end_day,source_kind,created_at';
const dayIso = day => new Date(`${day}T00:00:00+09:00`).toISOString(); // 조직 창(record-window-view.js)과 같은 서울 0시
export const ORG_RECORDS_CHANGED = 'kptu:org-records-changed';
const changed = () => { try { window.dispatchEvent(new Event(ORG_RECORDS_CHANGED)); } catch { /* 다시 그리기만 못 함 */ } };

// 내 담당조직(주간 보고 readContext 와 같은 읽기·같은 고르기). 못 읽으면 던진다(채우지 않음).
async function myOrganizations(rt) {
  const c = rt.context.read(), user = c?.user?.id, workspace = c?.workspace?.id;
  if (!user || !workspace) throw new Error('context');
  const [orgs, assignees] = await Promise.all([
    rt.api(`/rest/v1/app_suborganizations?workspace_id=eq.${enc(workspace)}&select=id,name,aliases,active&order=id.asc`, {singleFlight: false}),
    rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${enc(user)}&select=organization_id`, {singleFlight: false}).catch(() => []),
  ]);
  if (!Array.isArray(orgs)) throw new Error('orgs');
  const mine = selectMyOrganizations(orgs, assignees || []);
  return {user, organizations: mine.failed ? [] : mine.organizations};
}
// 그 주 창 범위(조직 창과 같은 readRange)의 내 조직 기록 — 같은 글이 이미 있는지 보려고.
async function weekRecords(rt, ids, week) {
  const range = readRange(week), out = [];
  if (!range) return out;
  for (let i = 0; i < ids.length; i += 50) {
    const rows = await readRows(rt, `${UPD}?organization_id=in.(${ids.slice(i, i + 50).map(enc).join(',')})&occurred_at=gte.${enc(dayIso(range.from))}&occurred_at=lt.${enc(dayIso(range.to))}&select=${UPD_COLS}&order=occurred_at.asc,id.asc`, {options: {singleFlight: false}});
    for (const r of rows) { const item = recordItem(r); if (item) out.push(item); }
  }
  return out;
}

// report·lines = 수정본을 엔진으로 읽은 것(weekly-final-fill.mjs 설명). issued = 그 주 draft.issued. week = 그 주 월요일.
// 반환 {status, created:[{id, organization_id}], counts, failed}. status: 'ok'(새로 채운 것이 없어도) | 'no_baseline' | 'few_lines' | 'too_different' | 'read_failed'.
export async function fillFromFinal({rt = window.KPTURuntime, week, report, lines, issued}) {
  let plan, user;
  try {
    const mine = await myOrganizations(rt);
    user = mine.user;
    const ids = mine.organizations.map(o => String(o.id));
    const records = ids.length ? await weekRecords(rt, ids, week) : [];
    plan = finalFillPlan({report, lines, issued, orgs: mine.organizations, records, week});
  } catch { return {status: 'read_failed', created: [], counts: null, failed: 0}; }
  if (plan.status !== 'ok' || !plan.plans.length) return {status: plan.status, created: [], counts: plan.counts, failed: 0};
  const {saveOrganizationUpdate} = await import('./quick-save.js');
  const created = [];
  let failed = 0;
  for (const p of plan.plans) {
    try {
      const rows = await saveOrganizationUpdate({organization_id: p.organization_id, raw_text: p.raw_text, created_by: user, ...newRecordFields({day: p.day, end_day: p.end_day, none: p.day_none}), source_kind: 'user'}, rt);
      const id = Array.isArray(rows) ? rows[0]?.id : null;
      if (id) created.push({id: String(id), organization_id: p.organization_id}); else failed++;
    } catch { failed++; }
  }
  if (created.length) changed();
  return {status: 'ok', created, counts: plan.counts, failed};
}

// [되돌리기]: 방금 채운 기록을 휴지통으로(한 번에, 휴지통 알림의 [되돌리기]로 다시 살림). 반환은 deleteManyToTrash 그대로.
export async function undoFill(created, {rt = window.KPTURuntime, notify = () => {}} = {}) {
  const list = (Array.isArray(created) ? created : []).filter(c => c?.id && c?.organization_id);
  const orgOf = new Map(list.map(c => [c.id, c.organization_id]));
  const [{deleteManyToTrash}, {orgRowDeletePath}] = await Promise.all([import('./trash-actions.js'), import('./org-row-delete.js')]);
  return deleteManyToTrash({kind: 'org_record', ids: list.map(c => c.id), rt, notify,
    movedText: n => word(`채운 조직 기록 ${n}줄을 휴지통으로 옮겼어요.`),
    remove: id => rt.api(orgRowDeletePath('app_suborganization_updates', id, orgOf.get(id)), {method: 'DELETE', prefer: 'return=minimal', singleFlight: false}),
    afterChange: async () => changed()});
}
