begin;
-- 이미 저장된 통화 제목의 사람을 상대 칸과 같은 사람으로 한 번 맞춘다(요청 #4723의 남은 것 — 새로 들어오는 통화는 서버 collector-feed가 같은 규칙으로 맞춘다).
-- 배경: 통화 제목은 분석 AI가 쓴 글이라, 상대 칸(전사 파일 이름의 연락처 이름으로 확정)과 다른 사람 이름이 붙은 제목이 남아 있다.
--
-- 무엇: 통화 두 표(app_feed_items의 통화 줄, app_call_personal)의 title만 고친다. 운영자 기능이 켜진 작업공간에만 그 줄이 있다(표 트리거 trg_op_feature_guard).
--   기준 사람 = ① 사용자가 손으로 고친 상대(app_call_edits.vals.counterpart) ② 없으면 근거가 연락처 이름(contact)·텔레그램(telegram)인 상대 칸.
--     근거가 분석 본문(analysis)·일정(calendar)·없음인 줄은 기준이 믿을 만하지 않아 건드리지 않는다.
--   바꾸는 자리 = 주제(끝 조각) 앞 조각 안의 사람 이름 하나뿐(바로 뒤에 직책이 붙은 이름, 또는 세 조각 제목의 사람 조각이 이름 한 낱말일 때).
--     조직·주제 글은 그대로. 이름이 이미 앞 조각에 있거나 사용자가 제목을 손으로 고친 줄(vals.title)은 그대로. 80자를 넘게 되면 그대로.
--   규칙은 서버 함수(_shared/call-counterpart.mjs)를 옮긴 private 글자 함수(20261228010000_call_title_helpers)가 계산한다.
-- 안 하는 것: 전사 원문·요점·상대 칸·조직 연결·사용자 값(app_call_edits)·원장 변경, 표·칸·정책·권한·트리거·함수 변경, rtw_* 객체.
-- 멈춤: 바뀌는 줄이 200건을 넘으면 예상(20건 안팎)과 달라 전체 취소한다.
-- 짝: docs/20261228020000_call_title_person_fix.{precheck,snapshot,postcheck,rollback}.sql, .summary.md / 바뀔 줄 수 세기(숫자만): docs/ops/call-title-person-count.sql
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261228020000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261215160000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261228010000')
     or to_regprocedure('private.app_call_title_person(text,text,text)') is null or to_regprocedure('private.app_call_person_part(text)') is null
     or to_regclass('public.app_call_edits') is null
     or (select count(*) from pg_attribute where attrelid in (to_regclass('public.app_feed_items'), to_regclass('public.app_call_personal'))
           and attname in ('title', 'counterpart', 'counterpart_basis', 'updated_at') and not attisdropped) <> 8
     or (select count(*) from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'), to_regclass('public.app_call_personal'))
           and tgname = 'trg_op_feature_guard' and tgenabled = 'O') <> 2 then
    raise exception 'CALL_TITLE_PERSON_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;


-- 1) 업무 통화(app_feed_items의 통화 줄)
update public.app_feed_items c
   set title = f.new_title, updated_at = now()
  from (
    select c2.id, private.app_call_title_person(c2.title, (p.pp)[1], (p.pp)[2]) as new_title
      from public.app_feed_items c2
      left join public.app_call_edits e on e.call_id = c2.id and e.workspace_id = c2.workspace_id
      cross join lateral (select private.app_call_person_part(coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                      case when c2.counterpart_basis in ('contact', 'telegram') then c2.counterpart end)) as pp) p
     where c2.source = 'call' and c2.title is not null and not coalesce(e.vals ? 'title', false) and (p.pp)[1] <> ''
  ) f
 where c.id = f.id and c.source = 'call' and f.new_title is not null and f.new_title <> c.title
   and char_length(btrim(f.new_title)) between 1 and 80 and f.new_title !~ '[[:cntrl:]]';

-- 2) 개인 통화함(app_call_personal)
update public.app_call_personal c
   set title = f.new_title, updated_at = now()
  from (
    select c2.id, private.app_call_title_person(c2.title, (p.pp)[1], (p.pp)[2]) as new_title
      from public.app_call_personal c2
      left join public.app_call_edits e on e.call_id = c2.id and e.workspace_id = c2.workspace_id
      cross join lateral (select private.app_call_person_part(coalesce(case when e.vals ? 'counterpart' and jsonb_typeof(e.vals -> 'counterpart') = 'string' then e.vals ->> 'counterpart' end,
                      case when c2.counterpart_basis in ('contact', 'telegram') then c2.counterpart end)) as pp) p
     where c2.title is not null and not coalesce(e.vals ? 'title', false) and (p.pp)[1] <> ''
  ) f
 where c.id = f.id and f.new_title is not null and f.new_title <> c.title
   and char_length(btrim(f.new_title)) between 1 and 80 and f.new_title !~ '[[:cntrl:]]';

-- 멈춤: 이번 실행이 고친 줄(updated_at = 이 거래의 시각)이 200건을 넘으면 예상과 달라 전체 취소.
do $$
begin
  if (select count(*) from public.app_feed_items where source = 'call' and updated_at = now())
     + (select count(*) from public.app_call_personal where updated_at = now()) > 200 then
    raise exception 'CALL_TITLE_PERSON_TOO_MANY; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261228020000', 'call_title_person_fix', array['Call title person one-time fix (request 4723): for stored calls in app_feed_items (source call) and app_call_personal whose counterpart is user-edited or confirmed by contact name or telegram, the person name in the title head is aligned with the counterpart by the same rule as the collector (private text helpers of 20261228010000). Only title and updated_at change; rows with a user-edited title, raw text, points, counterpart, links and ledger are untouched. No table, column, policy, grant, trigger or function change.']);
commit;
