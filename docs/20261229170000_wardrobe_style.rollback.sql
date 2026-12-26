begin;
-- 20261229170000_wardrobe_style의 짝 되돌리기. SQL Editor 새 창 전용(승인형 DB workflow는 칸 삭제를 막는다).
-- 먼저 화면과 서버(ai-assist)를 이 칸을 쓰지 않는 판으로 되돌린다.
-- 지우는 것: app_home_day_picks의 style·style_at·style_run_at 칸과 검사, 이번 기록 1행. 의견 표의 곳 이름은 옛 다섯으로.
-- 멈추는 때: 옷장 평가(place wardrobe)가 한 줄이라도 있음. 주마다의 묶음(style)은 다시 만들 수 있는 값이라 멈추지 않는다.
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations where version = '20261229170000' and name = 'wardrobe_style') <> 1 then
    raise exception 'WARDROBE_STYLE_ROLLBACK_BLOCKED: migration record differs';
  end if;
  if exists (select 1 from public.app_ai_feedback where place = 'wardrobe') then
    raise exception 'WARDROBE_STYLE_ROLLBACK_BLOCKED: wardrobe feedback saved; decide it first';
  end if;
end
$$;

alter table public.app_ai_feedback drop constraint app_ai_feedback_place_check;
alter table public.app_ai_feedback add constraint app_ai_feedback_place_check
  check (place in ('read', 'weekly', 'brief', 'basket', 'note_related'));

alter table public.app_home_day_picks drop constraint app_home_day_picks_style_check;
alter table public.app_home_day_picks drop column style_run_at;
alter table public.app_home_day_picks drop column style_at;
alter table public.app_home_day_picks drop column style;

delete from supabase_migrations.schema_migrations where version = '20261229170000' and name = 'wardrobe_style';
commit;
