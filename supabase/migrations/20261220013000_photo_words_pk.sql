begin;
-- DBSIZE130(요청 #3646 'DB 용량 정리', 조사 docs/qa/db-size-20261217.md 7절 ⑦): 사진 '찾는 말' 표에서 줄 번호(id)와 겹친 색인을 없앤다.
-- ★ 앞 PR(화면이 id를 읽지 않게)이 배포되고 옛 화면이 새 판으로 바뀐 뒤에만 적용한다 ★ 먼저 적용하면 열어 둔 옛 화면의 '찾는 말' 칩이 새로 고칠 때까지 안 보인다.
-- 하는 것:
--  1) 기본 키를 id에서 (workspace_id, source, item_key, word)로 바꾼다. 지금 유일 색인은 유일 '제약'의 것이라 PRIMARY KEY USING INDEX로 옮길 수 없다
--     (PostgreSQL이 'index is already associated with a constraint'로 거절) → 제약 둘을 지우고 같은 칸의 기본 키를 한 번 새로 만든다.
--  2) id 칸을 지운다. 이 칸을 쓰는 화면·폰 앱·함수·정책·외래 키는 없다(앞 PR 본문의 전수 확인, 아래 사전 확인이 운영에서 다시 본다).
--  3) app_photo_words_word_idx(lower(word))를 지운다. 이 색인을 타던 옛 찾기 함수는 20261209010000에서 word_key 색인으로 바뀌었고, 지금 함수 중 이 색인을 탈 수 있는 질의가 없다.
-- 안 하는 것: 줄·낱말·RLS·정책·권한·트리거·함수·예약 변경 없음, rtw 객체 없음.
-- ★ SQL Editor(폰 경로 C) 전용 ★ 승인형 DB workflow는 쓰지 않는다: drop index·칸 지우기를 거절하고, 자동 백업이 이 표 사본(약 37MB)을 새로 만들어 한도(500MB)를 넘긴다.
-- 적용하는 1~3초 동안 이 표의 읽기·쓰기가 기다린다. 중간에 실패하면 통째로 취소된다.
-- 표 파일은 이 파일만으로 줄지 않는다(색인만 바로 줆). 다음에 docs/20261220013000_photo_words_pk.vacuum.sql 한 줄을 따로 실행한다.
-- 짝: docs/20261220013000_photo_words_pk.{precheck,snapshot,postcheck,rollback}.sql, .summary.md + .vacuum.sql
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
declare
  t regclass := to_regclass('public.app_photo_words');
  id_att smallint;
begin
  select attnum into id_att from pg_catalog.pg_attribute where attrelid = t and attname = 'id' and not attisdropped;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261220013000')
     or t is null or id_att is null
     or (select pg_catalog.pg_get_constraintdef(oid) from pg_catalog.pg_constraint where conrelid = t and conname = 'app_photo_words_pkey') is distinct from 'PRIMARY KEY (id)'
     or (select pg_catalog.pg_get_constraintdef(oid) from pg_catalog.pg_constraint where conrelid = t and conname = 'app_photo_words_unique') is distinct from 'UNIQUE (workspace_id, source, item_key, word)'
     or pg_catalog.pg_get_indexdef(to_regclass('public.app_photo_words_word_idx')) is distinct from 'CREATE INDEX app_photo_words_word_idx ON public.app_photo_words USING btree (workspace_id, lower(word) text_pattern_ops) WHERE (hidden_at IS NULL)'
     or pg_catalog.pg_get_indexdef(to_regclass('public.app_photo_words_key_idx')) is distinct from 'CREATE INDEX app_photo_words_key_idx ON public.app_photo_words USING btree (workspace_id, word_key text_pattern_ops) WHERE (hidden_at IS NULL)'
     or exists (select 1 from pg_catalog.pg_constraint where confrelid = t)
     or exists (select 1 from pg_catalog.pg_depend d where d.refclassid = 'pg_catalog.pg_class'::regclass and d.refobjid = t and d.refobjsubid = id_att
         and not (d.classid = 'pg_catalog.pg_constraint'::regclass and d.objid = (select oid from pg_catalog.pg_constraint where conrelid = t and conname = 'app_photo_words_pkey'))
         and not (d.classid = 'pg_catalog.pg_attrdef'::regclass and d.objid = (select oid from pg_catalog.pg_attrdef where adrelid = t and adnum = id_att)))
     or (select coalesce(string_agg(p.oid::regprocedure::text, ',' order by p.proname), '') from pg_catalog.pg_proc p
          where p.prosrc ~ '\mapp_photo_words\M' and p.proname <> all (array['app_photo_find', 'app_photo_words_auto_fix', 'app_photo_words_hide_count'])) <> ''
     or (select prosrc from pg_catalog.pg_proc where oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)')) not like '%x.word_key ~>=~ q.w%'
     or not (select relrowsecurity from pg_catalog.pg_class where oid = t)
     or pg_catalog.pg_total_relation_size(t) > 200 * 1048576 then
    raise exception 'PHOTO_WORDS_PK_PREREQUISITE_CHANGED: already applied, keys or indexes changed, id used somewhere, or table much larger; stop';
  end if;
end
$$;

drop index public.app_photo_words_word_idx;
alter table public.app_photo_words drop constraint app_photo_words_pkey, drop constraint app_photo_words_unique, drop column id;
alter table public.app_photo_words add constraint app_photo_words_pkey primary key (workspace_id, source, item_key, word);

-- 사후 확인: 새 기본 키·남은 색인 둘·id 없음·RLS 켜짐·정책 하나·트리거 둘·권한 경계 그대로. 다르면 전체 취소.
do $$
declare t regclass := 'public.app_photo_words'::regclass;
begin
  if exists (select 1 from pg_catalog.pg_attribute where attrelid = t and attname = 'id' and not attisdropped)
     or (select pg_catalog.pg_get_constraintdef(oid) from pg_catalog.pg_constraint where conrelid = t and contype = 'p') is distinct from 'PRIMARY KEY (workspace_id, source, item_key, word)'
     or (select string_agg(i.indexrelid::regclass::text, ',' order by i.indexrelid::regclass::text) from pg_catalog.pg_index i where i.indrelid = t and i.indisvalid)
          not in ('app_photo_words_key_idx,app_photo_words_pkey', 'public.app_photo_words_key_idx,public.app_photo_words_pkey')
     or not (select relrowsecurity from pg_catalog.pg_class where oid = t)
     or (select count(*) from pg_catalog.pg_policy where polrelid = t) <> 1
     or (select count(*) from pg_catalog.pg_trigger where tgrelid = t and tgenabled = 'O' and tgname in ('app_photo_words_auto_fix', 'app_photo_words_hide_count')) <> 2
     or has_table_privilege('anon', t, 'select,insert,update,delete')
     or has_table_privilege('service_role', t, 'select,insert,update,delete')
     or not has_table_privilege('authenticated', t, 'select')
     or not has_table_privilege('authenticated', t, 'delete')
     or has_table_privilege('authenticated', t, 'insert,update')
     or not has_column_privilege('authenticated', t, 'word', 'insert')
     or not has_column_privilege('authenticated', t, 'word', 'update')
     or has_column_privilege('authenticated', t, 'item_key', 'update') then
    raise exception 'PHOTO_WORDS_PK_POSTCHECK_FAILED; stop';
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261220013000', 'photo_words_pk', array['DBSIZE130 #3646: app_photo_words primary key moves from id to (workspace_id, source, item_key, word), drop column id, duplicate unique constraint and unused app_photo_words_word_idx; no row, policy, RLS, privilege, trigger or function change']);
commit;
