-- SELECT only. 내용 없이 개수만 센다(AGENTS.md 3절). AI 연결의 한 줄 더하기가 2026-12-12 뒤 옛 자리(app_notes kind='work')에 적어
-- 홈 '오늘 한 일'·일기에 보이지 않는 줄이 몇 날·몇 줄 있는지. 자료는 바꾸지 않는다. 20270110001000 적용 앞뒤 어느 때나 실행한다.
--   old_days_never_moved / old_lines_never_moved : 일기로 옮긴 적이 없는 옛 행(20261213020000 뒤 새로 생김)의 날 수·줄 수
--   old_days_added_after / old_lines_added_after : 옮긴 뒤 같은 옛 행 뒤에 더 붙은 날 수·줄 수(옮길 때 줄 수보다 많은 만큼)
--   old_days_diary_gone : 옮겨 간 일기를 찾을 수 없는 날 수(사용자가 그 일기를 지움 — 옮기지 않는다)
with w as (
  select n.id, n.workspace_id, cardinality(string_to_array(n.raw_text, E'\n')) as lines, n.metadata ->> 'merged_to_diary' as moved_to
    from public.app_notes n where n.kind = 'work' and n.deleted_at is null
), x as (
  select w.lines, w.moved_to, d.id as diary_id, coalesce((d.metadata -> 'day_merge' ->> 'lines')::integer, 0) as moved_lines
    from w left join public.app_notes d on d.id::text = w.moved_to and d.workspace_id = w.workspace_id and d.kind = 'diary'
)
select count(*) filter (where moved_to is null) as old_days_never_moved,
       coalesce(sum(lines) filter (where moved_to is null), 0) as old_lines_never_moved,
       count(*) filter (where diary_id is not null and lines > moved_lines) as old_days_added_after,
       coalesce(sum(lines - moved_lines) filter (where diary_id is not null and lines > moved_lines), 0) as old_lines_added_after,
       count(*) filter (where moved_to is not null and diary_id is null) as old_days_diary_gone
  from x;
