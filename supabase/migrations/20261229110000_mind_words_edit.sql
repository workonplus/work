begin;
-- MIND-고치기 ① DB(이슈 #5215 '마음챙김' 줄, 2026-12-25 사용자 결정: 오늘 마음 예시를 추가·수정·삭제, '이렇게 말해보기' 예시를 상황마다 여러 개로).
-- 무엇: 있는 두 표(app_mind_texts·app_mind_moods)의 글 모양 검사를 넓히고 부분 유일 색인 하나를 더한다. 새 표·칸·정책·권한·함수·트리거 없음, 기존 줄은 고쳐 쓰지 않는다.
--   app_mind_texts  · 새 종류 word = 오늘 마음 낱말(글 1~20자). slot = 기본 낱말 자리(고친 것·지운 것), null = 내가 더한 낱말.
--                   · word·phrase에서 slot이 있고 글(body)이 비면(null) '지운 기본 예시' — 줄이 남아 있어 다른 기기·다음 판에서도 되살아나지 않는다.
--                   · phrase의 자리(slot)를 0~9에서 0~999로(문장 예시를 늘려도 번호를 다시 쓰지 않게).
--   app_mind_moods  · 하루 낱말이 정한 열둘(calm …)만이던 것을 짧은 글이면 받게: 30개까지, 합쳐 600자까지, 빈 글·null 없음(적은 날의 낱말은 그때 글 그대로 남는다).
-- 넓히기만 한다: 지금 있는 모든 줄이 새 검사도 지나고, 지금 화면(이 종류를 모르는 판)은 그대로 돈다.
-- 권한·RLS: 그대로(주인 + 'full_app' 허용 작업공간만, 위임 열쇠 거절, 줄 수 상한 600 안에서 함께 센다). 내 기록 백업은 두 표를 이미 통째로 담아 새 줄도 함께 담긴다.
-- 앞 단계: 20261226130000_mind_tab 기록이 있어야 한다(없으면 멈춘다).
-- 짝: docs/20261229110000_mind_words_edit.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261229110000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261226130000' and name = 'mind_tab') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_mind_texts') and conname = 'app_mind_texts_shape_check'
         and contype = 'c' and convalidated and pg_get_constraintdef(oid) !~ '''word''') <> 1
     or (select count(*) from pg_constraint where conrelid = to_regclass('public.app_mind_moods') and conname = 'app_mind_moods_check'
         and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ '''lonely''') <> 1
     or to_regclass('public.app_mind_texts_word_unique') is not null then
    raise exception 'MIND_WORDS_EDIT_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_mind_texts drop constraint app_mind_texts_shape_check;
alter table public.app_mind_texts add constraint app_mind_texts_shape_check check (
  (kind = 'phrase' and tag is not null and tag in ('ask', 'request', 'refuse', 'pause', 'repair', 'boundary')
     and (slot is null or slot between 0 and 999) and line_id is null and source is null
     and ((body is not null and char_length(body) between 1 and 200) or (body is null and slot is not null)))
  or (kind = 'word' and tag is null
     and (slot is null or slot between 0 and 999) and line_id is null and source is null
     and ((body is not null and char_length(body) between 1 and 20) or (body is null and slot is not null)))
  or (kind = 'line' and line_id is not null and line_id between 1 and 100000 and tag is null and slot is null and body is null and source is null)
  or (kind = 'own' and tag is null and slot is null and line_id is null
     and body is not null and char_length(body) between 1 and 300
     and (source is null or char_length(source) between 1 and 200)));
create unique index app_mind_texts_word_unique on public.app_mind_texts (workspace_id, slot) where kind = 'word' and slot is not null;

alter table public.app_mind_moods drop constraint app_mind_moods_check;
alter table public.app_mind_moods add constraint app_mind_moods_check check (
  char_length(line) <= 200 and cardinality(words) <= 30
  and array_position(words, null) is null and array_position(words, '') is null
  and char_length(array_to_string(words, '')) <= 600
  and (cardinality(words) > 0 or line <> ''));

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_constraint where conrelid = 'public.app_mind_texts'::regclass and conname = 'app_mind_texts_shape_check'
        and contype = 'c' and convalidated and pg_get_constraintdef(oid) ~ '''word''' and pg_get_constraintdef(oid) ~ '999') <> 1
     or (select count(*) from pg_constraint where conrelid = 'public.app_mind_moods'::regclass and conname = 'app_mind_moods_check'
        and contype = 'c' and convalidated and pg_get_constraintdef(oid) !~ '''lonely''' and pg_get_constraintdef(oid) ~ '600') <> 1
     or (select count(*) from pg_index where indexrelid = to_regclass('public.app_mind_texts_word_unique') and indisunique and indisvalid and indpred is not null) <> 1
     or (select count(*) from pg_policy where polrelid in ('public.app_mind_texts'::regclass, 'public.app_mind_moods'::regclass)) <> 4
     or (select count(*) from pg_class where oid in ('public.app_mind_texts'::regclass, 'public.app_mind_moods'::regclass) and relrowsecurity) <> 2 then
    raise exception 'MIND_WORDS_EDIT_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261229110000', 'mind_words_edit', array['MIND edit step 1: widen two check constraints only. app_mind_texts_shape_check accepts kind word (mood words, 1-20 chars), an emptied body for a removed built-in example (word or phrase with a slot) and slots 0-999; app_mind_moods_check accepts up to 30 short words (600 chars total) instead of the fixed twelve keys. One partial unique index app_mind_texts_word_unique. Requires 20261226130000 mind_tab. No new table, column, policy, grant, function or trigger; no row change.']);
commit;
