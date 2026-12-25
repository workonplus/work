-- SELECT only. 적용 뒤 기대: 모두 예(개수 줄은 기록). 바뀐 줄 수는 적용 전후 docs/ops/call-title-person-count.sql의 'would change' 차이로 본다(적용 뒤 0).
-- expect: calls touched in the last hour = 기록
select 'operator feature guards on both call tables' as item,case when (select count(*) from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'),to_regclass('public.app_call_personal')) and tgname='trg_op_feature_guard' and tgenabled='O')=2 then '예' else '아니오' end as value
union all select 'no call title is empty or over 80 characters',case when not exists(select 1 from public.app_feed_items where source='call' and title is not null and char_length(btrim(title)) not between 1 and 80)
  and not exists(select 1 from public.app_call_personal where char_length(btrim(title)) not between 1 and 80) then '예' else '아니오' end
union all select 'calls touched in the last hour',((select count(*) from public.app_feed_items where source='call' and updated_at>now()-interval '1 hour')+(select count(*) from public.app_call_personal where updated_at>now()-interval '1 hour'))::text
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228020000' and name='call_title_person_fix') then '예' else '아니오' end;
