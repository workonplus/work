-- SELECT only. pg_catalog·migration 기록만 읽는다(행 값 없음). 정책은 개수만 센다 — 정책 식은 어떤 결과·파일에도 싣지 않는다.
-- Save before apply. 되돌릴 때 이 결과의 'table grant'·'column grant' 줄을 보고 짝 rollback의 빈칸을 채운다.
select 'table grant' as kind, c.relname || ' / ' || case when a.grantee = 0 then 'PUBLIC' else r.rolname end as name,
       string_agg(a.privilege_type || case when a.is_grantable then ' (grantable)' else '' end, ', ' order by a.privilege_type) as definition
  from pg_class c, aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
 where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared')
 group by 1, 2
union all select 'column grant', c.relname || '.' || t.attname || ' / ' || case when a.grantee = 0 then 'PUBLIC' else r.rolname end, string_agg(a.privilege_type, ', ' order by a.privilege_type)
  from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a left join pg_roles r on r.oid = a.grantee
 where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared')
 group by 1, 2
union all select 'row level security', c.relname::text, c.relrowsecurity::text || ':' || c.relforcerowsecurity::text from pg_class c where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared')
union all select 'policy count', c.relname::text, (select count(*) from pg_policy p where p.polrelid = c.oid)::text from pg_class c where c.relnamespace = to_regnamespace('public') and c.relname in ('checklist_state', 'private_rail_bargaining_summary', 'private_rail_bargaining_updates', 'rail_declaration_content', 'wedding_mc_shared')
union all select 'history', version, name from supabase_migrations.schema_migrations where version = '20261223150000'
order by 1, 2, 3;
