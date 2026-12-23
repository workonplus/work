// DB 함수 app_auto_ledger_unseen(20261223090000)의 가짜: 같은 범위(최근 200·50·20줄, 50곳 묶음마다 200줄)·같은 조건으로 '안 본 글'의 id만 돌려준다.
// 진짜 SQL은 tests/auth-handoff/ledger-auto-unseen-db.test.mjs가 실제 PostgreSQL에서 같은 규칙으로 확인한다.
// see(table) = 부른 사람의 RLS로 보이는 줄들. 통화 기능 꺼짐은 일부러 흉내 내지 않는다(Edge의 두 번째 확인을 시험이 지키게).
const at = v => (v == null ? NaN : Date.parse(v));
const newest = key => (a, b) => at(b[key]) - at(a[key]);
export function unseenFake(see, a, uid) {
  const ws = a.p_workspace_id, since = at(a.p_since), full = [];
  const top = (rows, n) => { if (rows.length >= n) full.push(1); return rows.slice(0, n); };
  const parts = ids => Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => new Set(ids.slice(i * 50, i * 50 + 50)));
  const mine = table => see(table).filter(r => r.workspace_id === ws);
  const idsOf = rows => rows.map(r => r.id).sort().slice(0, 500);
  const looked = [];
  const add = (kind, rows, stamp) => looked.push(...rows.map(r => ({ kind, id: r.id, stamp: stamp(r) })));
  for (const n of top(mine('app_notes').filter(r => ['basket', 'note', 'diary'].includes(r.kind) && r.archived_at == null && r.ai_export_allowed === true && at(r.updated_at) >= since).sort(newest('updated_at')), 200))
    if (n.title || n.raw_text) add(n.kind === 'diary' ? 'work' : n.kind, [n], r => r.updated_at);
  add('meeting', top(mine('app_meetings').filter(r => at(r.updated_at) >= since).sort(newest('updated_at')), 50).filter(r => r.transcript_text), r => r.updated_at);
  for (const p of parts(idsOf(mine('app_suborganizations'))))
    add('org_update', top(see('app_suborganization_updates').filter(r => p.has(r.organization_id) && at(r.occurred_at) >= since && !['status_row', 'weekly_line'].includes(r.source_kind)).sort(newest('occurred_at')), 200), r => r.occurred_at);
  for (const p of parts(idsOf(mine('app_spaces').filter(r => r.owner_id === uid)))) {
    add('project_update', top(see('app_project_progress_updates').filter(r => p.has(r.project_id) && at(r.created_at) >= since).sort(newest('created_at')), 200), r => r.created_at);
    add('biz_record', top(mine('app_business_records').filter(r => p.has(r.space_id) && at(r.updated_at) >= since && r.source_kind != null && r.source_kind !== 'progress').sort(newest('updated_at')), 200), r => r.updated_at);
  }
  const cs = at(a.p_call_since);
  add('call', top(mine('app_feed_items').filter(r => r.source === 'call' && r.hidden_at == null && (at(r.created_at) >= cs || at(r.moved_at) >= cs)).sort(newest('created_at')), 200), r => (at(r.moved_at) > at(r.created_at) ? r.moved_at : r.created_at));
  const cats = [...a.p_weekly_categories, see('app_profiles').find(r => r.user_id === uid)?.view_prefs?.category_roles?.weekly_personal];
  add('weekly_personal', top(mine('app_documents').filter(r => cats.includes(r.category) && r.extraction_status === 'ready' && at(r.extracted_at) >= at(a.p_weekly_since)).sort((x, y) => at(x.extracted_at) - at(y.extracted_at)), 20), r => r.extracted_at);
  const seen = new Map(mine('app_ledger_auto_sources').map(r => [r.source_kind + ':' + r.source_id, at(r.seen_updated_at)]));
  const unseen = {};
  for (const l of looked) { const s = seen.get(l.kind + ':' + l.id); if (s === undefined || at(l.stamp) > s) (unseen[l.kind] ??= []).push(l.id); }
  return { unseen, partial: full.length > 0 };
}
