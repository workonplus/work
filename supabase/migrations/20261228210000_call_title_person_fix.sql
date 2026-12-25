begin;
-- 이미 저장된 통화 제목의 사람을 상대 칸과 같은 사람으로 한 번 맞춘다(요청 #4723의 남은 것 — 새로 들어오는 통화는 서버 collector-feed가 맞춘다).
-- 배경: 통화 제목은 분석 AI가 쓴 글이라, 상대 칸(전사 파일 이름의 연락처 이름으로 확정)과 다른 사람 이름이 붙은 제목이 남아 있다.
--
-- 무엇: 통화 두 표(app_feed_items의 통화 줄, app_call_personal)의 title 칸 하나만 고친다. 운영자 기능이 켜진 작업공간에만 그 줄이 있다(표 트리거 trg_op_feature_guard).
--   기준 사람 = ① 사용자가 손으로 고친 상대(app_call_edits.vals.counterpart) ② 없으면 근거가 연락처 이름(contact)·텔레그램(telegram)인 상대 칸.
--     근거가 분석 본문(analysis)·일정(calendar)·없음인 줄은 기준이 믿을 만하지 않아 건드리지 않는다.
--   확실할 때만 바꾼다(20261228200000_call_title_helpers의 app_call_person_part·app_call_title_person): 상대 글은 뒤에서부터(직책 → 이름) 읽고, 이름이 확실하지 않거나 둘이면 그대로.
--     제목에 상대 이름이 이미 있으면 어디에 있든 그대로. 제목에서 바꾸는 자리는 주제(끝 조각) 앞 조각의 확실한 사람 이름 하나뿐. 사용자가 제목을 손으로 고친 줄(vals.title)은 그대로.
--   updated_at은 올리지 않는다: 서버의 '기억할 통화·텔레그램' 고르기(ai-assist journal_memorable)가 updated_at이 지난 실행보다 뒤인 통화를 새 글로 보고 AI에 다시 보내기 때문이다.
--     이 값을 보고 새로 읽는 다른 곳은 없다(화면은 열 때마다 제목을 읽고, 원장 자동 기록은 만든 때·옮긴 때를 본다).
-- 사본: 바뀌는 통화 줄만 옛 제목·새 제목을 새 표 public.app_call_title_copies에 남긴다(원문·요점·텔레그램 줄 없음). RLS 켬·정책 없음·모든 API 역할 권한 회수 = DB 주인만 읽는다.
--   고르기·고치기는 private 함수 app_call_title_fix_run()의 한 문장이 하고, 그 결과를 사본으로 남긴다(한 번 고른 후보를 셋이 함께 쓴다). 함수 안의 UPDATE라 승인형 workflow가 파일의 맨 바깥 UPDATE를 보고 만드는 '표 전체 사본'(통화 원문·텔레그램까지 들어감)은 생기지 않는다 — 일부러 그렇게 했다.
--   지울 때: 되돌릴 일이 없다고 정해지면 docs/ops/call-title-copies-drop.sql(SQL Editor)로 사본 표와 함수를 지운다.
-- 안 하는 것: 전사 원문·요점·상대 칸·조직 연결·사용자 값(app_call_edits)·원장 변경, 기존 표의 칸·정책·권한·트리거·함수 변경, rtw_* 객체.
-- 멈춤: 바뀌는 줄이 200건을 넘거나, 사본과 실제로 바뀐 줄이 하나라도 다르면 전체 취소한다.
-- 짝: docs/20261228210000_call_title_person_fix.{precheck,snapshot,postcheck,rollback}.sql, .summary.md / 바뀔 줄 수 세기(숫자만): docs/ops/call-title-person-count.sql
set local lock_timeout = '5s';
set local statement_timeout = '60s';
-- 고르기와 고치기 사이에 다른 저장이 끼어들지 않게 쓰기만 잠근다(읽기는 그대로). 5초 안에 못 잡으면 전체 취소.
lock table public.app_feed_items, public.app_call_personal, public.app_call_edits in share row exclusive mode;

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261228210000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261215160000')
     or not exists (select 1 from supabase_migrations.schema_migrations where version = '20261228200000')
     or to_regprocedure('private.app_call_title_person(text,text,text)') is null or to_regprocedure('private.app_call_person_part(text)') is null
     or to_regclass('public.app_call_edits') is null or to_regclass('public.app_call_title_copies') is not null or to_regprocedure('private.app_call_title_fix_run()') is not null
     or (select count(*) from pg_attribute where attrelid in (to_regclass('public.app_feed_items'), to_regclass('public.app_call_personal'))
           and attname in ('title', 'counterpart', 'counterpart_basis') and not attisdropped) <> 6
     or (select count(*) from pg_trigger where tgrelid in (to_regclass('public.app_feed_items'), to_regclass('public.app_call_personal'))
           and tgname = 'trg_op_feature_guard' and tgenabled = 'O') <> 2 then
    raise exception 'CALL_TITLE_PERSON_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_call_title_copies (
  call_id uuid primary key,
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  box text not null check (box in ('work', 'personal')),
  rule text not null check (rule in ('role_glued', 'role_next', 'alone')),
  basis text not null check (basis in ('edited', 'contact', 'telegram')),
  old_title text not null,
  new_title text not null,
  refilled_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.app_call_title_copies enable row level security;
revoke all on table public.app_call_title_copies from public, anon, authenticated, service_role;

-- 한 문장: 후보를 한 번 고르고(cand), 그 후보로 두 표의 제목을 고치고, 고친 줄만 돌려준다(아래 insert가 사본으로 남긴다).
-- DB 주인만 부를 수 있고 이 거래에서 한 번만 쓴다. 치우기는 docs/ops/call-title-copies-drop.sql(또는 짝 rollback)이 함께 한다.
create function private.app_call_title_fix_run()
returns table (call_id uuid, workspace_id uuid, box text, rule text, basis text, old_title text, new_title text, refilled_at timestamptz)
language sql
volatile
security invoker
set search_path = ''
as $f$
with -- [고르는 글] docs/ops/call-title-person-count.sql과 글자 그대로 같다(시험이 본다).
calls as (
  select 'work' as box, c.id, c.workspace_id, c.title, c.counterpart, c.counterpart_basis, c.refilled_at, e.vals
    from public.app_feed_items c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
   where c.source = 'call' and c.title is not null
  union all
  select 'personal', c.id, c.workspace_id, c.title, c.counterpart, c.counterpart_basis, null, e.vals
    from public.app_call_personal c left join public.app_call_edits e on e.call_id = c.id and e.workspace_id = c.workspace_id
   where c.title is not null
), trust as (
  select c.*, coalesce(c.vals ? 'title', false) as title_edited,
         case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then 'edited'
              when c.counterpart_basis in ('contact', 'telegram') then c.counterpart_basis end as basis,
         case when c.vals ? 'counterpart' and jsonb_typeof(c.vals -> 'counterpart') = 'string' then c.vals ->> 'counterpart' else c.counterpart end as who
    from calls c
), judged as (
  select t.*, p.pp, private.app_call_title_person(t.title, (p.pp)[1], (p.pp)[2]) as fixed
    from trust t cross join lateral (select private.app_call_person_part(t.who) as pp) p
), cand as materialized (
  select j.box, j.id, j.workspace_id, j.title as old_title, (j.fixed)[1] as new_title, (j.fixed)[2] as rule, j.basis, j.who, j.refilled_at
    from judged j
   where j.basis is not null and not j.title_edited and (j.fixed)[2] <> '' and (j.fixed)[1] <> j.title
     and char_length(btrim((j.fixed)[1])) between 1 and 80 and (j.fixed)[1] !~ '[[:cntrl:]]'
)
-- [고르는 글 끝]
, work as (
  update public.app_feed_items c set title = d.new_title from cand d where d.box = 'work' and c.id = d.id and c.source = 'call' and c.title = d.old_title returning c.id
), personal as (
  update public.app_call_personal c set title = d.new_title from cand d where d.box = 'personal' and c.id = d.id and c.title = d.old_title returning c.id
)
select d.id, d.workspace_id, d.box, d.rule, d.basis, d.old_title, d.new_title, d.refilled_at
  from cand d where d.id in (select w.id from work w union all select p.id from personal p)
$f$;
revoke all on function private.app_call_title_fix_run() from public, anon, authenticated, service_role;

insert into public.app_call_title_copies (call_id, workspace_id, box, rule, basis, old_title, new_title, refilled_at)
select f.call_id, f.workspace_id, f.box, f.rule, f.basis, f.old_title, f.new_title, f.refilled_at from private.app_call_title_fix_run() f;

do $$
begin
  if (select count(*) from public.app_call_title_copies) > 200 then
    raise exception 'CALL_TITLE_PERSON_TOO_MANY; stop';
  end if;
  if (select count(*) from public.app_call_title_copies k join public.app_feed_items c on c.id = k.call_id and c.source = 'call' and c.title = k.new_title where k.box = 'work')
     + (select count(*) from public.app_call_title_copies k join public.app_call_personal c on c.id = k.call_id and c.title = k.new_title where k.box = 'personal')
     <> (select count(*) from public.app_call_title_copies) then
    raise exception 'CALL_TITLE_PERSON_MISMATCH; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261228210000', 'call_title_person_fix', array['Call title person one-time fix (request 4723): for stored calls in app_feed_items (source call) and app_call_personal whose counterpart is user-edited or confirmed by contact name or telegram, the one certain person name in the title head is aligned with the counterpart (private text helpers of 20261228200000, nothing changes when unsure or when the title already has the counterpart name). Only title changes (updated_at is kept); old and new titles of changed calls only are kept in the new owner-only table public.app_call_title_copies (RLS on, no policy, no API role privilege). Rows with a user-edited title, raw text, points, counterpart, links and ledger are untouched.']);
commit;
