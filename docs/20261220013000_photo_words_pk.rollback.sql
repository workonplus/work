begin;
-- 20261220013000_photo_words_pk의 짝 되돌리기. SQL Editor(폰 경로 C) 전용. id 칸을 다시 만들어 줄마다 새 번호를 채우고, 기본 키(id)·유일 제약·낱말 색인을 옛 정의로 되돌린 뒤 기록 1행을 지운다.
-- 번호는 새 값이다(옛 값을 쓰는 곳은 없다). 낱말·권한·정책은 그대로. 표를 새로 쓰므로 몇 초 동안 읽기·쓰기가 기다리고 DB가 약 18MB 다시 커진다 — 용량을 먼저 본다.
set local lock_timeout = '5s';
set local statement_timeout = '300s';
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261220013000' and name = 'photo_words_pk') <> 1
     or exists (select 1 from pg_catalog.pg_attribute where attrelid = 'public.app_photo_words'::regclass and attname = 'id' and not attisdropped) then
    raise exception 'PHOTO_WORDS_PK_ROLLBACK_PREREQUISITE_CHANGED: not applied or id already back; stop';
  end if;
end
$$;
alter table public.app_photo_words drop constraint app_photo_words_pkey;
alter table public.app_photo_words add column id uuid not null default gen_random_uuid();
alter table public.app_photo_words add constraint app_photo_words_pkey primary key (id);
alter table public.app_photo_words add constraint app_photo_words_unique unique (workspace_id, source, item_key, word);
create index app_photo_words_word_idx on public.app_photo_words(workspace_id, lower(word) text_pattern_ops) where hidden_at is null;
delete from supabase_migrations.schema_migrations where version = '20261220013000' and name = 'photo_words_pk';
commit;
