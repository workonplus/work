begin;
-- 20261227110000_unused_fns_close의 짝 되돌리기. 거둔 실행권(authenticated)을 앞 상태로 돌린다. 함수 원문·표·자료는 건드리지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261227110000' and name = 'unused_fns_close') <> 1
     or (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where to_regprocedure(f) is not null) <> 12 then
    raise exception 'UNUSED_FNS_CLOSE_ROLLBACK_BLOCKED: migration record or functions differ';
  end if;
end
$$;

grant execute on function public.app_import_ledger_apply(uuid, jsonb, boolean) to authenticated;
grant execute on function public.app_import_ledger_confirm(uuid) to authenticated;
grant execute on function public.app_import_ledger_counts(uuid) to authenticated;
grant execute on function public.app_import_ledger_revert(uuid) to authenticated;
grant execute on function public.app_confirm_ledger_candidate(uuid, jsonb) to authenticated;
grant execute on function public.app_queue_ledger_candidates(uuid, jsonb, boolean) to authenticated;
grant execute on function public.app_unconfirm_ledger_candidate(uuid) to authenticated;
grant execute on function public.app_undo_ledger_fix(uuid) to authenticated;
grant execute on function public.app_library_auto_tidy_revert(uuid) to authenticated;
grant execute on function public.app_library_classify_revert_since(timestamptz) to authenticated;
grant execute on function public.app_document_brief_delete(uuid) to authenticated;
grant execute on function public.app_document_brief_edit(uuid, jsonb) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261227110000' and name = 'unused_fns_close';
commit;
