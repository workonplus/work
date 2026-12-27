-- SELECT only. 숫자만 센다(제목·본문·이름·id 없음). 요청 #4991: 20261227090000_ledger_auto_unseen_first를 넣기 전에 '그동안 빠져 있던 글'이 몇 줄인지 본다.
-- 넣은 뒤에는 이 수만큼이 며칠에 걸쳐 자동 기록 재료가 된다(하루 16번, 한 번에 150줄·6만 자까지). 수가 크면 넣는 때를 고른다.
-- 자동 기록을 켠 작업공간(실행 표에 줄이 있는 곳)마다 한 줄. 켠 때 = 그 작업공간의 가장 이른 실행 30분 전(서버와 같은 기준). 통화·개인본은 서버가 정한 시작 날짜(CALL_FROM_ISO·WEEKLY_FROM_ISO)가 더 늦으면
-- 실제로는 이보다 적다(여기서는 켠 때만 본다 = 위쪽 어림).
with floors as (
  select workspace_id, min(started_at) - interval '30 minutes' as since from public.app_ledger_auto_runs group by workspace_id
), cand as (
  select f.workspace_id, 'notes' as grp, case n.kind when 'diary' then 'work' else n.kind end as kind, n.id, n.updated_at as stamp
    from floors f join public.app_notes n on n.workspace_id = f.workspace_id
   where n.kind in ('basket','note','diary') and n.archived_at is null and n.ai_export_allowed is true and n.deleted_at is null and n.updated_at >= f.since
     and octet_length(coalesce(n.title,'')) + octet_length(coalesce(n.raw_text,'')) > 0
  union all
  select f.workspace_id, 'meeting', 'meeting', m.id, m.updated_at
    from floors f join public.app_meetings m on m.workspace_id = f.workspace_id
   where m.updated_at >= f.since and octet_length(coalesce(m.transcript_text,'')) > 0
  union all
  select f.workspace_id, 'call', 'call', c.id, greatest(c.created_at, c.moved_at)
    from floors f join public.app_feed_items c on c.workspace_id = f.workspace_id
   where c.source = 'call' and c.hidden_at is null and (c.created_at >= f.since or c.moved_at >= f.since)
  union all
  select f.workspace_id, 'weekly_personal', 'weekly_personal', d.id, d.extracted_at
    from floors f join public.app_documents d on d.workspace_id = f.workspace_id
   where d.extraction_status = 'ready' and d.extracted_at >= f.since and d.category in ('주간보고›개인 확정본','주간보고›개인본','주간보고 개인본') -- 사람이 이름을 바꾼 분류(프로필 표식)는 세지 않는다
), fresh as (
  select c.workspace_id, c.grp
    from cand c left join public.app_ledger_auto_sources s on s.workspace_id = c.workspace_id and s.source_kind = c.kind and s.source_id = c.id
   where s.source_id is null or c.stamp > s.seen_updated_at
)
select dense_rank() over (order by workspace_id) as workspace_no, grp, count(*) as unseen_rows
  from fresh group by workspace_id, grp order by 1, 2;
