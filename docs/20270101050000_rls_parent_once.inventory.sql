-- SELECT only. 운영에서 줄마다 도우미 함수를 부르는 app_* 정책이 더 있는지 본다(정책 이름·명령·역할·식의 해시와 부르는 함수 이름만. 식 글·행 값 없음).
-- 적용에는 쓰지 않는 조사용이다. unwrapped = USING에서 '(select 함수())' 꼴로 감싸지 않은 private.app_* 도우미 이름들. 비어 있으면 줄마다 묻지 않는다.
-- 저장소에 정책 글이 없는 표(app_project_progress_updates·app_project_workstreams 등)는 이 결과로만 알 수 있다.
select p.tablename, p.policyname, p.cmd, p.permissive, array_to_string(p.roles, ',') as roles,
       md5(replace(p.qual, 'public.', '')) as qual_md5, md5(replace(p.with_check, 'public.', '')) as check_md5,
       (select string_agg(distinct m[1], ', ') from regexp_matches(regexp_replace(coalesce(p.qual, ''), 'SELECT private\.app_\w+\([^()]*\)', '', 'g'), 'private\.(app_\w+)\(', 'g') m) as unwrapped,
       (select c.reltuples::bigint from pg_class c where c.oid = to_regclass('public.'||quote_ident(p.tablename))) as about_rows
  from pg_policies p
 where p.schemaname = 'public' and p.tablename like 'app\_%'
 order by (p.qual ~ 'private\.app_') desc nulls last, about_rows desc nulls last, p.tablename, p.policyname;
