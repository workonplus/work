begin;
-- OCCASIONS DB(설계 docs/design/occasions.md 5절, 사용자 결정 docs/design/approved/occasions.md). '생활 › 경조사' 칸의 저장 자리.
-- 새 기능은 전체 기능 작업공간 전용(이슈 #5071, 설계 docs/design/slim-users.md): 허용 표에 'full_app' 줄이 없는 작업공간은 서버가 읽기·쓰기 모두 거절한다.
-- 앞 단계: 20261225020000_slim_users_ai_off(허용 키 'full_app')의 기록이 있어야 한다(없으면 멈춘다). 허용 키 목록은 건드리지 않는다.
-- 무엇: 새 표 셋 + 함수 둘(숫자 묶음 지우기·지키기 트리거). 숫자 묶음 지우기는 글자만 다루는 순수 함수라 로그인한 사람(authenticated)에게만 실행을 준다(트리거가 INVOKER라서). 화면은 다음 PR(이 파일만으로는 아무것도 보이지 않음).
--   app_occasion_people 한 줄 = 사람 하나. 이름·관계 두 칸뿐(전화·주소·생년·계좌·메일·사진 칸은 일부러 두지 않는다).
--   app_occasions 한 줄 = 경조사 하나. 누구 것(theirs·mine)·종류·날짜·시간·해마다·음력 월·일·장소·메모·알림 고른 것·이어 둔 구글 일정 번호(cal_id·event_id).
--     일정의 제목·내용은 복사하지 않는다(원본은 Google, 여기에는 번호만). 붙여 넣은 글 원문·청첩장 주소 칸은 없다.
--   app_occasion_money 한 줄 = 낸 돈(out) 또는 받은 돈(in) 하나. 금액(0 이상 정수)뿐 — 은행·계좌·보낸 방법 칸은 없다.
-- 계좌번호는 어디에도 저장하지 않는다: 글자 칸(이름·관계·장소·메모)은 넣거나 고칠 때 서버가 계좌·전화 모양 숫자 묶음을 지우고 저장한다
--   (private.app_occasion_clean — ① 하이픈으로 이은 숫자 9개 이상·붙은 숫자 10개 이상은 어디서나, ② 은행·계좌·예금주 같은 말이 같은 줄이나 앞뒤 줄에 있으면
--    빈칸·점으로 끊은 숫자 묶음(합 9개 이상)도 지운다. 날짜·시각·금액은 남는다).
--   화면도 같은 규칙으로 미리 지우지만, 화면을 거치지 않은 요청도 여기서 걸린다.
-- 권한: 세 표 모두 RLS 켬. 주인이면서 'full_app' 허용이 있는 작업공간만(읽기 조건은 private.app_my_feature_workspaces 한 번 확인,
--   쓰는 줄은 private.app_workspace_has_feature — 둘 다 안에서 주인을 먼저 본다).
--   바깥 앱에 내준 위임 열쇠(AI 연결)는 restrictive 정책으로 모두 거절(1판은 AI 연결 길 없음). anon·PUBLIC·service_role 권한 없음.
--   authenticated는 select·delete와 정한 칸만 insert·update. 작업공간·id·누구 것·이은 사람·만든 때는 못 고친다. SECURITY DEFINER 없음.
-- 지키기(트리거 private.app_occasion_guard, INVOKER — 부른 사람 권한이라 RLS가 그대로 걸린다):
--   넣을 때: 판 1·휴지통 아님·시각은 서버 값. 작업공간마다 사람 2000·경조사 5000·돈 20000줄까지(넘으면 OCCASION_FULL). 글자 칸 숫자 묶음 지우기.
--   고칠 때: 판 번호는 꼭 하나씩만 오른다(아니면 OCCASION_STALE) — 화면은 '내가 본 판'을 조건으로 고치므로 다른 기기가 먼저 고쳤으면 0줄이 되어 덮어쓰지 않는다.
--            휴지통에 든 사람·경조사는 꺼내기(deleted_at → null) 말고는 못 고친다(OCCASION_IN_TRASH). 휴지통 시각·고친 시각은 서버 값.
--   돈: 낸 돈은 남의 경조사에 그 사람 이름으로만, 받은 돈은 내 경조사에만(아니면 OCCASION_MONEY_SIDE).
--   지울 때: 사람·경조사는 휴지통에 든 줄만(restrictive 정책). 그래서 화면의 [삭제]는 휴지통 표시다. 돈 줄은 값 하나라 바로 지운다(경조사가 영구 삭제되면 함께).
-- 같은 작업공간 안에서만 잇는다: 경조사→사람, 돈→경조사·사람은 (workspace_id, id) 두 칸 외래 키.
-- 정리: 작업공간을 지우면(계정 삭제) 외래 키 cascade로 함께 사라진다.
-- 안 하는 것: 기존 표·칸·정책·권한·함수·트리거·예약·행 변경, 공유(app_collab_*)·공용 휴지통 함수(app_trash_*)·찾기·서버 AI·주간 보고·하루 타임라인·백업 읽기 길,
--   알림(폰 알림 종류·예약은 뒤 단계), 30일 자동 비우기, rtw 객체.
-- 짝: docs/20261226160000_occasions.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 사전 조건이 다르면 아무것도 바꾸지 않고 멈춘다.
do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261226160000')
     or exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname in ('public', 'private') and (c.relname = 'app_occasions' or c.relname like 'app\_occasions\_%' or c.relname like 'app\_occasion\_%'))
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') and (p.proname like 'app\_occasions\_%' or p.proname like 'app\_occasion\_%'))
     or (select count(*) from supabase_migrations.schema_migrations where version = '20261225020000' and name = 'slim_users_ai_off') <> 1
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_my_feature_workspaces(text)') and prosecdef and proretset)
     or not exists (select 1 from pg_proc where oid = to_regprocedure('private.app_workspace_has_feature(uuid,text)') and prosecdef)
     or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.app_operator_features')
         and conname = 'app_operator_features_feature_check' and pg_get_constraintdef(oid) ~ '''full_app''')
     or to_regprocedure('auth.jwt()') is null
     or to_regprocedure('auth.uid()') is null
     or to_regclass('public.app_workspaces') is null then
    raise exception 'OCCASIONS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create table public.app_occasion_people (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  relation text not null default '',
  rev integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_occasion_people_pkey primary key (id),
  constraint app_occasion_people_workspace_id_key unique (workspace_id, id),
  constraint app_occasion_people_text_check check (
    char_length(name) between 1 and 40 and name = btrim(name)
    and char_length(relation) <= 40 and relation = btrim(relation)),
  constraint app_occasion_people_rev_check check (rev >= 1)
);

create table public.app_occasions (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  person_id uuid,
  whose text not null default 'theirs',
  kind text not null,
  on_date date,
  at_time time,
  yearly boolean not null default false,
  lunar_month smallint,
  lunar_day smallint,
  place text not null default '',
  memo text not null default '',
  alerts text[] not null default '{}',
  cal_id text,
  event_id text,
  rev integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_occasions_pkey primary key (id),
  constraint app_occasions_workspace_id_key unique (workspace_id, id),
  constraint app_occasions_person_fkey foreign key (workspace_id, person_id) references public.app_occasion_people (workspace_id, id),
  constraint app_occasions_pick_check check (
    whose in ('theirs', 'mine')
    and kind in ('wedding', 'funeral', 'birthday', 'first_birthday', 'opening', 'other')
    and (whose = 'theirs') = (person_id is not null)),
  constraint app_occasions_date_check check (
    (lunar_month is null) = (lunar_day is null)
    and (lunar_month is null or (lunar_month between 1 and 12 and lunar_day between 1 and 30 and kind = 'birthday' and yearly))
    and (on_date is not null or lunar_month is not null)
    and (on_date is null or on_date between date '1900-01-01' and date '2200-12-31')
    and (at_time is null or on_date is not null)),
  constraint app_occasions_text_check check (
    char_length(place) <= 120 and place = btrim(place)
    and char_length(memo) <= 500 and memo = btrim(memo)),
  constraint app_occasions_alerts_check check (
    alerts <@ array['d7', 'd3', 'd1', 'd0', 'now', 'burial']::text[] and cardinality(alerts) <= 6),
  constraint app_occasions_event_check check (
    (cal_id is null) = (event_id is null)
    and (cal_id is null or (char_length(cal_id) between 1 and 300 and char_length(event_id) between 1 and 1024))),
  constraint app_occasions_rev_check check (rev >= 1)
);
create index app_occasions_workspace_date_idx on public.app_occasions (workspace_id, on_date);
create index app_occasions_person_idx on public.app_occasions (workspace_id, person_id);

create table public.app_occasion_money (
  workspace_id uuid not null references public.app_workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  occasion_id uuid not null,
  person_id uuid not null,
  dir text not null,
  amount integer not null,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_occasion_money_pkey primary key (id),
  constraint app_occasion_money_one_key unique (occasion_id, person_id, dir),
  constraint app_occasion_money_occasion_fkey foreign key (workspace_id, occasion_id) references public.app_occasions (workspace_id, id) on delete cascade,
  constraint app_occasion_money_person_fkey foreign key (workspace_id, person_id) references public.app_occasion_people (workspace_id, id),
  constraint app_occasion_money_value_check check (dir in ('out', 'in') and amount between 0 and 1000000000),
  constraint app_occasion_money_rev_check check (rev >= 1)
);
create index app_occasion_money_person_idx on public.app_occasion_money (workspace_id, person_id);

alter table public.app_occasion_people enable row level security;
alter table public.app_occasions enable row level security;
alter table public.app_occasion_money enable row level security;
revoke all on table public.app_occasion_people, public.app_occasions, public.app_occasion_money from public, anon, authenticated, service_role;
grant select, delete on table public.app_occasion_people, public.app_occasions, public.app_occasion_money to authenticated;
grant insert (workspace_id, id, name, relation) on table public.app_occasion_people to authenticated;
grant update (name, relation, rev, deleted_at) on table public.app_occasion_people to authenticated;
grant insert (workspace_id, id, person_id, whose, kind, on_date, at_time, yearly, lunar_month, lunar_day, place, memo, alerts, cal_id, event_id) on table public.app_occasions to authenticated;
grant update (kind, on_date, at_time, yearly, lunar_month, lunar_day, place, memo, alerts, cal_id, event_id, rev, deleted_at) on table public.app_occasions to authenticated;
grant insert (workspace_id, id, occasion_id, person_id, dir, amount) on table public.app_occasion_money to authenticated;
grant update (amount, rev) on table public.app_occasion_money to authenticated;

-- 주인이면서 전체 기능('full_app') 작업공간만. 읽는 조건은 질의마다 한 번 확인, 쓰는 줄은 줄마다 확인.
create policy app_occasion_people_owner on public.app_occasion_people for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_occasions_owner on public.app_occasions for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
create policy app_occasion_money_owner on public.app_occasion_money for all to authenticated
  using (workspace_id = any (array(select private.app_my_feature_workspaces('full_app'))))
  with check (private.app_workspace_has_feature(workspace_id, 'full_app'));
-- 바깥 앱에 내준 위임 열쇠(client_id가 든 로그인)는 읽지도 쓰지도 못한다(좁히기만 하는 정책).
create policy app_occasion_people_no_delegate on public.app_occasion_people as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_occasions_no_delegate on public.app_occasions as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
create policy app_occasion_money_no_delegate on public.app_occasion_money as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
-- 사람·경조사 지우기는 휴지통에 든 줄만(좁히기만 하는 정책). 살아 있는 줄을 지우라는 요청은 0줄이 된다.
create policy app_occasion_people_delete_trash_only on public.app_occasion_people as restrictive for delete to authenticated
  using (deleted_at is not null);
create policy app_occasions_delete_trash_only on public.app_occasions as restrictive for delete to authenticated
  using (deleted_at is not null);

-- 계좌·전화 모양 숫자 묶음을 지운다(읽기만 하는 순수 함수, 표를 읽지 않음). 화면(app/occasion-paste.mjs)과 같은 규칙·같은 본보기 표(tests/occasion-clean-cases.json).
--   ① 어디서나: 하이픈으로 이은 숫자 묶음의 숫자가 9개 이상이거나 붙어 있는 숫자가 10개 이상이면 지운다.
--   ② 같은 줄이나 바로 앞뒤 줄에 은행·계좌·예금주·입금·송금·'마음 전하실 곳' 같은 말이 있으면: 그 줄에서 빈칸·점·하이픈으로 끊은 숫자 묶음(합 9개 이상)과
--      붙은 숫자 9개 이상도 지운다. 날짜(2027.1.16 · 2027년 1월 16일 · 1월 16일)·시각(14:00 · 2시 30분)·금액(100,000원 · 10만 원)은 먼저 떼어 두고 남긴다.
create function private.app_occasion_clean(p_text text)
returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  c_words constant text := '은행|뱅크|농협|수협|신협|축협|우체국|새마을|금고|증권|카카오|토스|계좌|예금주|입금|송금|이체|마음 ?전하실|보내실 ?곳';
  c_keep constant text := '(?:19|20)[0-9]{2} ?[-./년] ?[0-9]{1,2} ?[-./월] ?[0-9]{1,2}(?: ?일)?(?![-–.]?[0-9])|[0-9]{1,2} ?월 ?[0-9]{1,2} ?일|[0-9]{1,2}:[0-9]{2}|[0-9]{1,2} ?시(?: ?[0-9]{1,2} ?분)?|[0-9]{1,3}(?:,[0-9]{3})+(?: ?원)?|[0-9]+ ?(?:만 ?원|천 ?원|원|만)';
  c_group constant text := '[0-9]{1,7}(?:[-–. ][0-9]{1,7}){1,5}|[0-9]{9,}';
  v_text text := p_text;
  v_hit text;
  v_lines text[];
  v_near boolean[];
  v_parts text[];
  v_kept text[];
  v_part text;
  v_line text;
  v_i integer;
  v_k integer;
begin
  if v_text is null then
    return null;
  end if;
  for v_hit in
    select r[1] from pg_catalog.regexp_matches(v_text, '[0-9]{2,6}(?:[-–][ ]?[0-9]{2,7}){1,3}|[0-9]{10,}', 'g') as r
  loop
    if pg_catalog.length(pg_catalog.regexp_replace(v_hit, '[^0-9]', '', 'g')) >= 9 then
      v_text := pg_catalog.replace(v_text, v_hit, '');
    end if;
  end loop;
  v_lines := pg_catalog.string_to_array(v_text, E'\n');
  if v_lines is not null and pg_catalog.cardinality(v_lines) > 0 then
    for v_i in 1 .. pg_catalog.cardinality(v_lines) loop
      v_near[v_i] := v_lines[v_i] ~ c_words;
    end loop;
    for v_i in 1 .. pg_catalog.cardinality(v_lines) loop
      if coalesce(v_near[v_i], false) or coalesce(v_near[v_i - 1], false) or coalesce(v_near[v_i + 1], false) then
        v_parts := pg_catalog.regexp_split_to_array(v_lines[v_i], c_keep);
        v_kept := array(select r[1] from pg_catalog.regexp_matches(v_lines[v_i], '(' || c_keep || ')', 'g') as r);
        v_line := '';
        for v_k in 1 .. pg_catalog.cardinality(v_parts) loop
          v_part := v_parts[v_k];
          for v_hit in select r[1] from pg_catalog.regexp_matches(v_part, c_group, 'g') as r loop
            if pg_catalog.length(pg_catalog.regexp_replace(v_hit, '[^0-9]', '', 'g')) >= 9 then
              v_part := pg_catalog.replace(v_part, v_hit, '');
            end if;
          end loop;
          v_line := v_line || v_part || coalesce(v_kept[v_k], '');
        end loop;
        v_lines[v_i] := v_line;
      end if;
    end loop;
    v_text := pg_catalog.array_to_string(v_lines, E'\n');
  end if;
  v_text := pg_catalog.regexp_replace(v_text, '[ \t]*\n[ \t]*', E'\n', 'g');
  return pg_catalog.btrim(pg_catalog.regexp_replace(v_text, '[ \t]{2,}', ' ', 'g'), E' \t\n');
end
$$;
revoke all on function private.app_occasion_clean(text) from public, anon, authenticated, service_role;
-- 지키기 트리거가 부른 사람 권한(INVOKER)으로 돌기 때문에 로그인한 사람에게만 실행을 준다(글자만 받아 글자만 돌려주는 순수 함수 — 표·권한을 건드리지 않는다).
grant execute on function private.app_occasion_clean(text) to authenticated;

create function private.app_occasion_guard()
returns trigger
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_n bigint;
  v_whose text;
  v_person uuid;
begin
  if tg_table_name = 'app_occasion_people' then
    new.name := private.app_occasion_clean(new.name);
    new.relation := coalesce(private.app_occasion_clean(new.relation), '');
  elsif tg_table_name = 'app_occasions' then
    new.place := coalesce(private.app_occasion_clean(new.place), '');
    new.memo := coalesce(private.app_occasion_clean(new.memo), '');
  else
    select o.whose, o.person_id into v_whose, v_person from public.app_occasions o
      where o.id = new.occasion_id and o.workspace_id = new.workspace_id;
    if v_whose is null
       or (new.dir = 'out' and (v_whose <> 'theirs' or v_person is distinct from new.person_id))
       or (new.dir = 'in' and v_whose <> 'mine') then
      raise exception using errcode = '23514', message = 'OCCASION_MONEY_SIDE';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if tg_table_name = 'app_occasion_people' then
      select pg_catalog.count(*) into v_n from public.app_occasion_people t where t.workspace_id = new.workspace_id;
      if v_n >= 2000 then raise exception using errcode = '54000', message = 'OCCASION_FULL'; end if;
      new.deleted_at := null;
    elsif tg_table_name = 'app_occasions' then
      select pg_catalog.count(*) into v_n from public.app_occasions t where t.workspace_id = new.workspace_id;
      if v_n >= 5000 then raise exception using errcode = '54000', message = 'OCCASION_FULL'; end if;
      new.deleted_at := null;
    else
      select pg_catalog.count(*) into v_n from public.app_occasion_money t where t.workspace_id = new.workspace_id;
      if v_n >= 20000 then raise exception using errcode = '54000', message = 'OCCASION_FULL'; end if;
    end if;
    new.rev := 1;
    new.created_at := pg_catalog.now();
    new.updated_at := new.created_at;
    return new;
  end if;

  if tg_table_name = 'app_occasion_people' then
    if old.deleted_at is not null and (new.deleted_at is not null or new.name is distinct from old.name or new.relation is distinct from old.relation) then
      raise exception using errcode = '55000', message = 'OCCASION_IN_TRASH';
    end if;
    if new.deleted_at is not null then new.deleted_at := pg_catalog.now(); end if;
  elsif tg_table_name = 'app_occasions' then
    if old.deleted_at is not null and (new.deleted_at is not null
       or (new.kind, new.on_date, new.at_time, new.yearly, new.lunar_month, new.lunar_day, new.place, new.memo, new.alerts)
          is distinct from (old.kind, old.on_date, old.at_time, old.yearly, old.lunar_month, old.lunar_day, old.place, old.memo, old.alerts)) then
      raise exception using errcode = '55000', message = 'OCCASION_IN_TRASH';
    end if;
    if new.deleted_at is not null then new.deleted_at := pg_catalog.now(); end if;
  end if;
  if new.rev is distinct from old.rev + 1 then
    raise exception using errcode = '40001', message = 'OCCASION_STALE';
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
revoke all on function private.app_occasion_guard() from public, anon, authenticated, service_role;
create trigger app_occasion_people_guard before insert or update on public.app_occasion_people for each row execute function private.app_occasion_guard();
create trigger app_occasions_guard before insert or update on public.app_occasions for each row execute function private.app_occasion_guard();
create trigger app_occasion_money_guard before insert or update on public.app_occasion_money for each row execute function private.app_occasion_guard();

-- 적용 뒤 모양 확인(읽기만). 다르면 전체 취소.
do $$
begin
  if (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and c.relname in ('app_occasion_people', 'app_occasions', 'app_occasion_money') and c.relrowsecurity
        and c.relacl::text !~ '(^|[{,])(anon|service_role)?='
        and has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'delete')
        and not has_table_privilege('authenticated', c.oid, 'insert') and not has_table_privilege('authenticated', c.oid, 'update')
        and not has_table_privilege('authenticated', c.oid, 'truncate')
        and has_column_privilege('authenticated', c.oid, 'rev', 'update')
        and not has_column_privilege('authenticated', c.oid, 'workspace_id', 'update')
        and not has_column_privilege('authenticated', c.oid, 'id', 'update')
        and not has_column_privilege('authenticated', c.oid, 'rev', 'insert')
        and not has_column_privilege('authenticated', c.oid, 'created_at', 'insert')
        and not has_any_column_privilege('anon', c.oid, 'select,insert,update,references')
        and not has_any_column_privilege('service_role', c.oid, 'select,insert,update,references')) <> 3
     or has_column_privilege('authenticated', 'public.app_occasions', 'person_id', 'update')
     or has_column_privilege('authenticated', 'public.app_occasions', 'whose', 'update')
     or has_column_privilege('authenticated', 'public.app_occasions', 'deleted_at', 'insert')
     or has_column_privilege('authenticated', 'public.app_occasion_money', 'dir', 'update')
     or has_column_privilege('authenticated', 'public.app_occasion_money', 'occasion_id', 'update')
     or (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
          and c.relname in ('app_occasion_people', 'app_occasions', 'app_occasion_money')) <> 8
     or (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
          and c.relname in ('app_occasion_people', 'app_occasions', 'app_occasion_money')
          and p.polroles = array['authenticated'::regrole::oid]) <> 8
     or (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
          and c.relname in ('app_occasion_people', 'app_occasions', 'app_occasion_money') and p.polpermissive) <> 3
     or (select count(*) from pg_proc p where p.oid in ('private.app_occasion_guard()'::regprocedure, 'private.app_occasion_clean(text)'::regprocedure)
          and not p.prosecdef and p.proconfig = array['search_path=""']
          and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute')
          and coalesce(p.proacl::text, '=X') !~ '(^|[{,])(anon|service_role)?=') <> 2
     or has_function_privilege('authenticated', 'private.app_occasion_guard()', 'execute')
     or not has_function_privilege('authenticated', 'private.app_occasion_clean(text)', 'execute')
     or (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace
          and c.relname in ('app_occasion_people', 'app_occasions', 'app_occasion_money') and not t.tgisinternal
          and t.tgfoid = 'private.app_occasion_guard()'::regprocedure and t.tgenabled = 'O') <> 3 then
    raise exception 'OCCASIONS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261226160000', 'occasions', array['OCCASIONS: three owner-only tables app_occasion_people, app_occasions, app_occasion_money (RLS on; per table one permissive policy for the owner of a workspace allowed full_app and one restrictive policy refusing delegated client tokens; people and occasions also one restrictive policy allowing delete only for rows already in the trash; authenticated select/delete and column-level insert/update only; no anon, PUBLIC or service_role privilege; same-workspace composite foreign keys; text, date, alert and amount checks; removed with the workspace by cascade) + private.app_occasion_clean (pure immutable text function removing account-like and phone-like digit groups; SECURITY INVOKER, execute for authenticated only because the invoker trigger calls it) + private.app_occasion_guard trigger function (SECURITY INVOKER: digit groups removed from text columns, row caps, revision must rise by one, trashed rows can only be restored, money side check, server timestamps). Requires 20261225020000 slim_users_ai_off. No definer function, no allow-list key change, no change to existing tables, policies, grants, functions, triggers, jobs or rows.']);
commit;
