begin;
-- 화면이 없어진 기능의 DB 함수 12개에서 로그인 사용자(authenticated) 실행권을 거둔다(앱 점검 09 — 접근 회수까지만, 함수·표·자료는 그대로).
--   옛 원장 화면 8(가져오기 4·후보 3·수정 되돌리기 1) · 한 번 쓰고 끝난 자료실 정리 되돌리기 2 · 자료 요약 화면 2.
--   부르는 곳 없음: 앱(닿는 파일)·Edge Function·폰 앱·PC 도우미·scripts·workflow·다른 DB 함수(이 12개끼리만 부름).
--   멈춤: 12개 중 없는 것 · anon에 열린 것 · 로그인 사용자에게 이미 닫힌 것(되돌리기가 앞 상태보다 넓게 열지 않게) · 같은 이름의 다른 인자 모양 · 12개 밖 함수의 호출.
--   service_role·소유자 실행권, 함수 원문, 표·자료는 바꾸지 않는다. 함수 지우기는 따로 결정한다.
-- 안 하는 것: 함수·표 삭제, 정책·RLS·자료 변경, 권한 넓히기, rtw_* 객체.
-- 짝: docs/20261227110000_unused_fns_close.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227110000')
     or (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where to_regprocedure(f) is not null) <> 12
     or (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where has_function_privilege('anon',to_regprocedure(f),'execute')) <> 0
     or (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where has_function_privilege('authenticated',to_regprocedure(f),'execute')) <> 12
     or (select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname = any(array['app_import_ledger_apply','app_import_ledger_confirm','app_import_ledger_counts','app_import_ledger_revert','app_confirm_ledger_candidate','app_queue_ledger_candidates','app_unconfirm_ledger_candidate','app_undo_ledger_fix','app_library_auto_tidy_revert','app_library_classify_revert_since','app_document_brief_delete','app_document_brief_edit'])) <> 12
     or (select count(*) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where p.prokind='f' and ns.nspname in ('public','private') and p.prosrc ~ '(app_import_ledger_apply|app_import_ledger_confirm|app_import_ledger_counts|app_import_ledger_revert|app_confirm_ledger_candidate|app_queue_ledger_candidates|app_unconfirm_ledger_candidate|app_undo_ledger_fix|app_library_auto_tidy_revert|app_library_classify_revert_since|app_document_brief_delete|app_document_brief_edit)' and not (p.oid = any(select to_regprocedure(f)::oid from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f))) <> 0 then
    raise exception 'UNUSED_FNS_CLOSE_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

revoke execute on function public.app_import_ledger_apply(uuid, jsonb, boolean) from authenticated;
revoke execute on function public.app_import_ledger_confirm(uuid) from authenticated;
revoke execute on function public.app_import_ledger_counts(uuid) from authenticated;
revoke execute on function public.app_import_ledger_revert(uuid) from authenticated;
revoke execute on function public.app_confirm_ledger_candidate(uuid, jsonb) from authenticated;
revoke execute on function public.app_queue_ledger_candidates(uuid, jsonb, boolean) from authenticated;
revoke execute on function public.app_unconfirm_ledger_candidate(uuid) from authenticated;
revoke execute on function public.app_undo_ledger_fix(uuid) from authenticated;
revoke execute on function public.app_library_auto_tidy_revert(uuid) from authenticated;
revoke execute on function public.app_library_classify_revert_since(timestamptz) from authenticated;
revoke execute on function public.app_document_brief_delete(uuid) from authenticated;
revoke execute on function public.app_document_brief_edit(uuid, jsonb) from authenticated;

do $$
begin
  if (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where to_regprocedure(f) is not null) <> 12
     or (select count(*) from unnest(array['public.app_import_ledger_apply(uuid, jsonb, boolean)','public.app_import_ledger_confirm(uuid)','public.app_import_ledger_counts(uuid)','public.app_import_ledger_revert(uuid)','public.app_confirm_ledger_candidate(uuid, jsonb)','public.app_queue_ledger_candidates(uuid, jsonb, boolean)','public.app_unconfirm_ledger_candidate(uuid)','public.app_undo_ledger_fix(uuid)','public.app_library_auto_tidy_revert(uuid)','public.app_library_classify_revert_since(timestamptz)','public.app_document_brief_delete(uuid)','public.app_document_brief_edit(uuid, jsonb)']) f where has_function_privilege('authenticated',to_regprocedure(f),'execute')) <> 0 then
    raise exception 'UNUSED_FNS_CLOSE_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227110000', 'unused_fns_close', array['execute revoked from authenticated on 12 functions with no caller (old ledger screen 8, one-time library tidy revert 2, document brief 2); function bodies, tables and rows unchanged']);
commit;
