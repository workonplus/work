// DB 함수 app_auto_ledger_unseen(20261227090000_ledger_auto_unseen_first)의 가짜: 같은 조건으로 '안 본 글'을 먼저 고르고, 종류마다 오래된 것부터 200·50·20줄의 id만 돌려준다.
// (요청 #4991: 앞 판 20261223090000은 최근 200줄·오래된 20건 '안'에서만 안 본 글을 골라, 그 밖으로 밀린 글이 끝내 빠졌다.)
// 진짜 SQL은 tests/auth-handoff/ledger-auto-unseen-first-db.test.mjs가 실제 PostgreSQL에서 같은 규칙으로 확인한다.
// see(table) = 부른 사람의 RLS로 보이는 줄들. 통화 기능 꺼짐은 일부러 흉내 내지 않는다(Edge의 두 번째 확인을 시험이 지키게).
const at = v => (v == null ? NaN : Date.parse(v));
export const UNSEEN_LIMITS = Object.freeze({ basket: 200, note: 200, work: 200, meeting: 50, org_update: 200, project_update: 200, biz_record: 200, call: 200, weekly_personal: 20 });
export function unseenFake(see, a, uid) {
  const ws = a.p_workspace_id, since = at(a.p_since);
  const mine = table => see(table).filter(r => r.workspace_id === ws);
  const idsOf = rows => new Set(rows.map(r => r.id).sort().slice(0, 500));
  const seen = new Map(mine('app_ledger_auto_sources').map(r => [r.source_kind + ':' + r.source_id, at(r.seen_updated_at)]));
  const unseen = {};
  let partial = false;
  // group = 상한을 함께 쓰는 묶음(노트 셋은 한 묶음 200줄). rows = [{kind,id,stamp}]
  const add = (limit, rows) => {
    const fresh = rows.filter(r => { const s = seen.get(r.kind + ':' + r.id); return s === undefined || at(r.stamp) > s; })
      .sort((x, y) => at(x.stamp) - at(y.stamp) || (x.id < y.id ? -1 : 1));
    if (fresh.length > limit) partial = true;
    for (const r of fresh.slice(0, limit)) (unseen[r.kind] ??= []).push(r.id);
  };
  add(200, mine('app_notes').filter(r => ['basket', 'note', 'diary'].includes(r.kind) && r.archived_at == null && r.ai_export_allowed === true && at(r.updated_at) >= since && (r.title || r.raw_text))
    .map(r => ({ kind: r.kind === 'diary' ? 'work' : r.kind, id: r.id, stamp: r.updated_at })));
  add(50, mine('app_meetings').filter(r => at(r.updated_at) >= since && r.transcript_text).map(r => ({ kind: 'meeting', id: r.id, stamp: r.updated_at })));
  const orgs = idsOf(mine('app_suborganizations')), projects = idsOf(mine('app_spaces').filter(r => r.owner_id === uid));
  add(200, see('app_suborganization_updates').filter(r => orgs.has(r.organization_id) && at(r.occurred_at) >= since && r.deleted_at == null && !['status_row', 'weekly_line'].includes(r.source_kind))
    .map(r => ({ kind: 'org_update', id: r.id, stamp: r.occurred_at })));
  add(200, see('app_project_progress_updates').filter(r => projects.has(r.project_id) && at(r.created_at) >= since && r.deleted_at == null).map(r => ({ kind: 'project_update', id: r.id, stamp: r.created_at })));
  add(200, mine('app_business_records').filter(r => projects.has(r.space_id) && at(r.updated_at) >= since && r.deleted_at == null && r.source_kind != null && r.source_kind !== 'progress')
    .map(r => ({ kind: 'biz_record', id: r.id, stamp: r.updated_at })));
  const cs = at(a.p_call_since);
  add(200, mine('app_feed_items').filter(r => r.source === 'call' && r.hidden_at == null && (at(r.created_at) >= cs || at(r.moved_at) >= cs))
    .map(r => ({ kind: 'call', id: r.id, stamp: at(r.moved_at) > at(r.created_at) ? r.moved_at : r.created_at })));
  const cats = [...a.p_weekly_categories, see('app_profiles').find(r => r.user_id === uid)?.view_prefs?.category_roles?.weekly_personal];
  add(20, mine('app_documents').filter(r => cats.includes(r.category) && r.extraction_status === 'ready' && at(r.extracted_at) >= at(a.p_weekly_since))
    .map(r => ({ kind: 'weekly_personal', id: r.id, stamp: r.extracted_at })));
  return { unseen, partial };
}
