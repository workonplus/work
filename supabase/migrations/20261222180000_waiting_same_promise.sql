begin;
-- 잊지 말기 '기다리는 것'에 같은 약속이 두 줄 뜨는 것(요청 #4960, 표 app_waiting_items는 20261216200000).
-- 원인: 겹침 막기가 unique(workspace_id, source_ref) 하나뿐이라, 다른 묶음(메시지)에서 같은 약속이 다시 뽑히면 출처가 달라 새 줄이 됐다.
--
-- 무엇:
--   1) 칸 둘: said_at(약속을 말한 메시지 시각 — 옛 메시지가 늦게 오거나 다시 처리된 것을 가림), merged_into(겹쳐서 치운 줄이면 남긴 줄의 id).
--   2) private.app_waiting_same_text(text): 공백·문장부호·끝말('보내 주기'='보내기'='보내 줌')만 맞춘 글. 숫자 사이 구분은 남긴다(1/23 ≠ 12/3).
--      private.app_waiting_person(origin, who_key, who_name): 같은 사람 열쇠. 이름표 열쇠, 없으면 같은 출처 안 표시 이름. 이름을 모르는 라벨('A')은 비움 = 합치지 않음.
--   3) public.app_waiting_save(uuid, jsonb): 수집(collector-feed)이 약속을 넣는 한 곳. 작업공간마다 한 번에 하나씩(잠금) 처리한다.
--      같은 사람·같은 글이 기다리는 중 → 새 메시지면 그 줄의 기한(없으면 있던 기한 유지)·말한 날·출처를 고침, 옛 메시지면 그대로.
--      사용자가 [받음]·[됐어] 한 때보다 앞서 말한 것, 저절로 받음이 된 약속을 말한 때보다 앞선 것 → 다시 넣지 않음. 그 뒤에 말한 것 → 새 줄.
--   4) 이미 있는 겹친 줄 한 번 정리: 기다리는 중인 겹친 줄 가운데 가장 새로 말한 줄만 남기고 나머지는 지우지 않고 상태 dropped + merged_into.
-- 권한: 3)은 SECURITY DEFINER·search_path 빈칸·service_role만 실행(PUBLIC·anon·authenticated 회수). 표·칸 권한은 늘리지 않는다
--   (service_role에 what·due_day 고치기를 주지 않으려고 좁은 함수로). 운영자 기능 길목 트리거(app_waiting_feature_guard)는 그대로 걸린다.
-- 안 하는 것: 정책·RLS·트리거·기존 함수·기존 권한 변경, 줄 지우기, rtw_* 객체.
-- 짝: docs/20261222180000_waiting_same_promise.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261222180000')
     or to_regclass('public.app_waiting_items') is null
     or to_regprocedure('public.app_waiting_save(uuid,jsonb)') is not null
     or to_regprocedure('private.app_waiting_same_text(text)') is not null
     or to_regprocedure('private.app_waiting_person(text,text,text)') is not null
     or exists (select 1 from pg_attribute where attrelid = to_regclass('public.app_waiting_items') and attname in ('said_at', 'merged_into') and not attisdropped)
     or (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_waiting_items') and tgname = 'trg_waiting_feature_guard' and tgenabled = 'O') <> 1
     or not (select relrowsecurity from pg_class where oid = to_regclass('public.app_waiting_items')) then
    raise exception 'WAITING_SAME_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

alter table public.app_waiting_items add column said_at timestamptz;
alter table public.app_waiting_items add column merged_into uuid references public.app_waiting_items(id) on delete set null;
alter table public.app_waiting_items add constraint app_waiting_items_merged_check check (merged_into is null or status = 'dropped');

create function private.app_waiting_same_text(p_what text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select coalesce(nullif(regexp_replace(regexp_replace(replace(regexp_replace(regexp_replace(lower(normalize(p_what, NFC)), '[][[:space:].,!?~…·''"‘’“”(){}<>「」『』:;_/|–—-]+', ' ', 'g'), '([0-9]) (?=[0-9])', '\1|', 'g'), ' ', ''), '(기로함|기로했음|기로하였음)$', '기'), '^(..+?)(해주기|해드리기|하기|해줌|해드림|해줄것|할것|함|해드리겠습니다|하겠습니다|해드릴게요|해줄게요|할게요|주기|드리기|줌|드림|줄것|드릴것|드리겠습니다|주겠습니다|드릴게요|줄게요|기)$', '\1'), ''), p_what)
$$;

create function private.app_waiting_person(p_origin text, p_who_key text, p_who_name text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case when p_who_key is not null then 'k:' || p_who_key when btrim(p_who_name) !~ '^[A-Z]{1,3}$' then 'n:' || p_origin || ':' || btrim(p_who_name) end
$$;

create function public.app_waiting_save(p_workspace uuid, p_rows jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r record;
  w public.app_waiting_items%rowtype;
  v_person text;
  v_text text;
  v_added integer := 0;
  v_renewed integer := 0;
  v_skipped integer := 0;
begin
  if p_workspace is null or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception using errcode = '22023', message = 'WAITING_BAD_INPUT';
  end if;
  -- 같은 작업공간의 두 묶음이 동시에 와도 한 번에 하나씩: 뒤에 온 쪽은 앞 쪽이 끝난 뒤의 줄을 본다.
  perform pg_advisory_xact_lock(hashtextextended('app_waiting_save:' || p_workspace::text, 0));
  for r in
    select e.value ->> 'origin' as origin, e.value ->> 'who_key' as who_key, e.value ->> 'who_name' as who_name, e.value ->> 'what' as what,
           (e.value ->> 'due_day')::date as due_day, (e.value ->> 'said_day')::date as said_day, (e.value ->> 'said_at')::timestamptz as said_at,
           e.value ->> 'source_ref' as source_ref
      from jsonb_array_elements(p_rows) e(value)
     order by 7, 8
  loop
    if r.said_at is null then
      raise exception using errcode = '22023', message = 'WAITING_BAD_INPUT';
    end if;
    if exists (select 1 from public.app_waiting_items x where x.workspace_id = p_workspace and x.source_ref = r.source_ref) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_person := private.app_waiting_person(r.origin, r.who_key, r.who_name);
    v_text := private.app_waiting_same_text(r.what);
    if v_person is not null then
      -- 기다리는 중인 같은 약속(말한 시각을 모르는 옛 줄은 넣은 때로 본다).
      select * into w from public.app_waiting_items x
       where x.workspace_id = p_workspace and x.status = 'waiting'
         and private.app_waiting_person(x.origin, x.who_key, x.who_name) = v_person and private.app_waiting_same_text(x.what) = v_text
       order by coalesce(x.said_at, x.created_at) desc, x.id
       limit 1
       for update;
      if found then
        if r.said_at > coalesce(w.said_at, w.created_at) then
          update public.app_waiting_items x
             set due_day = coalesce(r.due_day, x.due_day), said_day = r.said_day, said_at = r.said_at, source_ref = r.source_ref, updated_at = now()
           where x.id = w.id;
          v_renewed := v_renewed + 1;
        else
          v_skipped := v_skipped + 1;
        end if;
        continue;
      end if;
      -- 이미 닫은 같은 약속: 사용자가 닫은 때(저절로 받음이면 그 약속을 말한 때)까지의 메시지는 다시 넣지 않는다. 겹쳐서 치운 줄은 보지 않는다.
      if exists (select 1 from public.app_waiting_items x
                  where x.workspace_id = p_workspace and x.status <> 'waiting' and x.merged_into is null
                    and r.said_at <= case when x.auto_closed then coalesce(x.said_at, x.created_at) else x.decided_at end
                    and private.app_waiting_person(x.origin, x.who_key, x.who_name) = v_person and private.app_waiting_same_text(x.what) = v_text) then
        v_skipped := v_skipped + 1;
        continue;
      end if;
    end if;
    insert into public.app_waiting_items (workspace_id, origin, who_key, who_name, what, due_day, said_day, said_at, source_ref)
    values (p_workspace, r.origin, r.who_key, r.who_name, r.what, r.due_day, r.said_day, r.said_at, r.source_ref);
    v_added := v_added + 1;
  end loop;
  return jsonb_build_object('added', v_added, 'renewed', v_renewed, 'skipped', v_skipped);
end
$$;

revoke all on function private.app_waiting_same_text(text) from public, anon, authenticated, service_role;
revoke all on function private.app_waiting_person(text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.app_waiting_save(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.app_waiting_save(uuid, jsonb) to service_role;

-- 한 번 정리 ①: 겹친 줄은 지우지 않고 '됐어' + 남긴 줄 표시. 남기는 줄 = 가장 새로 말한 줄. 운영자 기능이 꺼진 작업공간은 길목 트리거가 막으므로 건너뛴다.
update public.app_waiting_items t
   set status = 'dropped', decided_at = now(), updated_at = now(), merged_into = d.keep_id
  from (select x.id, first_value(x.id) over (partition by x.workspace_id, private.app_waiting_person(x.origin, x.who_key, x.who_name), private.app_waiting_same_text(x.what)
                                             order by x.said_day desc, x.created_at desc, x.id) as keep_id
          from public.app_waiting_items x
         where x.status = 'waiting' and private.app_waiting_person(x.origin, x.who_key, x.who_name) is not null
           and exists (select 1 from public.app_operator_features f
                        where f.workspace_id = x.workspace_id and f.feature = case x.origin when 'call' then 'calls' else 'telegram' end)) d
 where t.id = d.id and d.keep_id <> d.id;

-- 한 번 정리 ②: 남긴 줄에 기한·다시 알림이 없으면 치운 줄 가운데 가장 새로 말한 것에서 이어받는다(새 메시지에 기한이 없으면 있던 기한 유지와 같은 규칙).
update public.app_waiting_items k
   set due_day = coalesce(k.due_day, (select m.due_day from public.app_waiting_items m where m.merged_into = k.id and m.due_day is not null order by m.said_day desc, m.created_at desc, m.id limit 1)),
       remind_at = coalesce(k.remind_at, (select max(m.remind_at) from public.app_waiting_items m where m.merged_into = k.id)),
       updated_at = now()
 where k.status = 'waiting' and (k.due_day is null or k.remind_at is null)
   and exists (select 1 from public.app_waiting_items m where m.merged_into = k.id
                and (k.due_day is null and m.due_day is not null or k.remind_at is null and m.remind_at is not null));

-- 마지막 확인: 어긋나면 전체 취소.
do $$
begin
  if (select count(*) from pg_proc where oid = to_regprocedure('public.app_waiting_save(uuid,jsonb)') and prosecdef and proconfig = array['search_path=""']
         and has_function_privilege('service_role', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
         and not has_function_privilege('authenticated', oid, 'execute') and coalesce(proacl::text, '') !~ '(^|[{,])=') <> 1
     or has_function_privilege('authenticated', to_regprocedure('private.app_waiting_same_text(text)'), 'execute')
     or has_function_privilege('authenticated', to_regprocedure('private.app_waiting_person(text,text,text)'), 'execute')
     or has_column_privilege('authenticated', 'public.app_waiting_items', 'merged_into', 'update')
     or has_column_privilege('authenticated', 'public.app_waiting_items', 'said_at', 'update')
     or has_column_privilege('service_role', 'public.app_waiting_items', 'due_day', 'update')
     or has_any_column_privilege('anon', 'public.app_waiting_items', 'select,insert,update') then
    raise exception 'WAITING_SAME_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261222180000', 'waiting_same_promise', array['Waiting list same promise (request 4960): app_waiting_items gains said_at and merged_into; private.app_waiting_same_text/app_waiting_person (nobody executes) normalise text and person; public.app_waiting_save(uuid,jsonb) SECURITY DEFINER, empty search_path, service_role only, per-workspace advisory lock, renews due/said of the same waiting promise instead of adding a row, ignores older or already-closed messages. One-time merge: older duplicate waiting rows become dropped with merged_into (no delete). No table grant, policy, RLS or trigger change.']);
commit;
