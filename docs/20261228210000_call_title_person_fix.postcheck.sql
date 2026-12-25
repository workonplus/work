-- SELECT only. 적용 뒤 기대: 예/아니오 줄은 모두 예. 'titles changed' 줄은 적용 전 docs/ops/call-title-person-count.sql의 'would change: trusted'(T)와 같아야 하고, 그 SQL을 다시 돌리면 T는 0이다.
-- expect: titles changed by the fix = 기록
select 'operator feature guards on both call tables' as item,case when (select count(*) from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'),to_regclass('public.app_call_personal')) and tgname='trg_op_feature_guard' and tgenabled='O')=2 then '예' else '아니오' end as value
union all select 'no call title is empty or over 80 characters',case when not exists(select 1 from public.app_feed_items where source='call' and title is not null and char_length(btrim(title)) not between 1 and 80)
  and not exists(select 1 from public.app_call_personal where char_length(btrim(title)) not between 1 and 80) then '예' else '아니오' end
union all select 'copy table: RLS on, no policy, no API role privilege',case when (select relrowsecurity from pg_class where oid=to_regclass('public.app_call_title_copies')) and not exists(select 1 from pg_policy where polrelid=to_regclass('public.app_call_title_copies'))
  and not has_table_privilege('anon','public.app_call_title_copies','select,insert,update,delete') and not has_table_privilege('authenticated','public.app_call_title_copies','select,insert,update,delete')
  and not has_table_privilege('service_role','public.app_call_title_copies','select,insert,update,delete') then '예' else '아니오' end
union all select 'fix function: no API role can run it',case when not has_function_privilege('anon','private.app_call_title_fix_run()','execute') and not has_function_privilege('authenticated','private.app_call_title_fix_run()','execute') and not has_function_privilege('service_role','private.app_call_title_fix_run()','execute') then '예' else '아니오' end
union all select 'every copy is a call whose title is now the new one',case when not exists(select 1 from public.app_call_title_copies k where not exists(select 1 from public.app_feed_items c where c.id=k.call_id and c.source='call' and c.title=k.new_title)
  and not exists(select 1 from public.app_call_personal c where c.id=k.call_id and c.title=k.new_title)) then '예' else '아니오' end
union all select 'titles changed by the fix',(select count(*)::text from public.app_call_title_copies)
union all select 'migration recorded',case when exists(select 1 from supabase_migrations.schema_migrations where version='20261228210000' and name='call_title_person_fix') then '예' else '아니오' end;
