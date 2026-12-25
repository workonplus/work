begin;
-- 20261229110000_mind_words_edit의 짝 되돌리기(SQL Editor·폰 경로 C 전용). 새 쿼리 창(+)에서 실행한다. 화면 PR이 나간 뒤라면 화면을 먼저 되돌린다.
-- 하는 것: 두 검사를 20261226130000 판 그대로 다시 만들고, 색인 하나와 기록 1행을 지운다. 줄은 하나도 지우거나 고치지 않는다.
-- 그 사이 새 꼴의 줄(내 낱말, 지운 기본 예시, 10번 넘는 문장 자리, 정한 열둘이 아닌 하루 낱말)이 생겼으면 멈춘다(있는지만 본다, 내용은 읽지 않는다).
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229110000' and name = 'mind_words_edit') <> 1 then
    raise exception 'MIND_WORDS_EDIT_ROLLBACK_BLOCKED: migration record differs';
  end if;
  -- 확인과 되돌리기 사이에 새 줄이 들어오지 않게 먼저 잠근다.
  lock table public.app_mind_texts, public.app_mind_moods in access exclusive mode;
  if exists (select 1 from public.app_mind_texts where kind = 'word' or (kind = 'phrase' and (body is null or slot > 9)))
     or exists (select 1 from public.app_mind_moods where cardinality(words) > 12
       or not words <@ array['calm', 'proud', 'grateful', 'excited', 'soso', 'tired', 'stuffy', 'hurt', 'anxious', 'angry', 'low', 'lonely']::text[]) then
    raise exception 'MIND_WORDS_EDIT_ROLLBACK_BLOCKED: rows of the new shape exist';
  end if;
end
$$;

drop index public.app_mind_texts_word_unique;
alter table public.app_mind_texts drop constraint app_mind_texts_shape_check;
alter table public.app_mind_texts add constraint app_mind_texts_shape_check check (
    (kind = 'phrase' and tag in ('ask', 'request', 'refuse', 'pause', 'repair', 'boundary')
       and (slot is null or slot between 0 and 9) and line_id is null and source is null
       and body is not null and char_length(body) between 1 and 200)
    or (kind = 'line' and line_id between 1 and 100000 and tag is null and slot is null and body is null and source is null)
    or (kind = 'own' and tag is null and slot is null and line_id is null
       and body is not null and char_length(body) between 1 and 300
       and (source is null or char_length(source) between 1 and 200)));
alter table public.app_mind_moods drop constraint app_mind_moods_check;
alter table public.app_mind_moods add constraint app_mind_moods_check check (
    char_length(line) <= 200 and cardinality(words) <= 12
    and words <@ array['calm', 'proud', 'grateful', 'excited', 'soso', 'tired', 'stuffy', 'hurt', 'anxious', 'angry', 'low', 'lonely']::text[]
    and (cardinality(words) > 0 or line <> ''));
delete from supabase_migrations.schema_migrations where version = '20261229110000' and name = 'mind_words_edit';
commit;
