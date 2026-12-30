begin;
-- 함수가 돌려주는 안내 글 세 곳의 옛 앱 이름을 '복둥닷컴'으로(2026-12-30 사용자 결정, 요청 #5424).
--
-- 무엇: 함수 셋을 같은 이름·같은 서명·SECURITY INVOKER·search_path ''·같은 실행권(authenticated만)으로 다시 만든다. 본문은 저장소의 마지막 정의 그대로이고 이름 글자 하나만 다르다.
--   public.app_mcp_google_where() — 마지막 정의 20261120090000_mcp_claude_read. '일정과 할 일을 복사해 두지 않습니다' 안내의 이름.
--   public.app_mcp_day_get(date, integer) — 마지막 정의 20270110001000_mcp_day_line_to_diary(처음 20261127120000). '그날 끝낸 할 일을 저장하지 않습니다' 안내의 이름.
--   private.app_tg_send_preview_text(uuid) — 마지막 정의 20261218190000_tg_send_files_db(처음 20261217140000). 엄격 확인 초안의 '확인: … → 텔레그램 보내기' 안내의 이름.
-- 바꾸지 않는 것: 문지기·검사·조건·돌려주는 칸·권한·표·칸·정책·RLS·트리거·행. 미리 보기 글은 초안 해시(content_hash) 재료가 아니라서 이미 만든 초안에도 영향이 없다.
-- 차례: Edge와 앞뒤 상관없음(주고받는 모양이 같음). 앱·서버는 이 글자를 견주지 않는다.
-- 안전: 셋의 지금 운영 원문 해시가 저장소 마지막 정의와 다르면 멈춘다.
-- 짝: docs/20270128000000_brand_name_words.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270128000000')
     or (select count(*) from (values ('public.app_mcp_google_where()', '141acea69bac7166cfdc9ea6cb9d828b'), ('public.app_mcp_day_get(date,integer)', '7243d031704b081ded21deff4557572b'), ('private.app_tg_send_preview_text(uuid)', 'ed93212dcfdcb766dbf13121ec47ea0f')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f)
           where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) <> 3 then
    raise exception 'BRAND_NAME_WORDS_PREREQUISITE_CHANGED: function differs; stop';
  end if;
end
$$;

create or replace function public.app_mcp_google_where()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_calendar text;
  v_records jsonb;
begin
  v_ws := private.app_mcp_gate('google_where');
  select private.app_mcp_clip(p.view_prefs ->> 'report_calendar', 60) into v_calendar
    from public.app_profiles p where p.user_id = (select auth.uid());
  v_records := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'type', 'google_where',
    'calendars', case when v_calendar is null then '[]'::jsonb else pg_catalog.jsonb_build_array(v_calendar) end,
    'guide', '복둥닷컴은 일정과 할 일을 복사해 두지 않습니다. 일정은 Claude의 Google Calendar 커넥터에서 위 캘린더 이름으로, 할 일은 Google Tasks에서 보세요.'));
  perform private.app_mcp_gate_done('google_where', 1, 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object());
end
$$;
revoke all on function public.app_mcp_google_where() from public, anon, service_role;
grant execute on function public.app_mcp_google_where() to authenticated;

create or replace function public.app_mcp_day_get(p_day date, p_page integer default 1)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_page integer := coalesce(p_page, 1);
  v_ws uuid;
  v_has_diary boolean := false;
  v_diary text;
  v_photos jsonb := '[]'::jsonb;
  v_records jsonb := '[]'::jsonb;
begin
  if p_day is null or p_day < date '2000-01-01' or p_day > date '2100-12-31' or v_page < 1 or v_page > 200 then
    raise exception using errcode = '22023', message = 'BAD_INPUT';
  end if;
  v_ws := private.app_mcp_gate('web2_day_get');
  select n.raw_text, case when pg_catalog.jsonb_typeof(n.attachments) = 'array' then n.attachments else '[]'::jsonb end
    into v_diary, v_photos from public.app_notes n
   where n.workspace_id = v_ws and n.kind = 'diary' and n.journal_day = p_day and n.deleted_at is null limit 1;
  v_has_diary := found;
  v_photos := coalesce(v_photos, '[]'::jsonb);
  if v_has_diary then
    v_records := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'type', 'day', 'date', p_day,
      'diary', private.app_mcp_page(v_diary, v_page),
      'photo_count', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_photos) a
                       where coalesce(a ->> 'mime_type', '') like 'image/%'),
      'photo_names', coalesce((select pg_catalog.jsonb_agg(private.app_mcp_clip(a.v ->> 'file_name', 120) order by a.ord)
                                 from (select e.v, e.ord from pg_catalog.jsonb_array_elements(v_photos) with ordinality e(v, ord)
                                        where coalesce(e.v ->> 'mime_type', '') like 'image/%' order by e.ord limit 20) a), '[]'::jsonb),
      'done_tasks', '복둥닷컴은 그날 끝낸 할 일을 저장하지 않습니다. Google Tasks 커넥터에서 그날 완료한 할 일을 보세요.'));
  end if;
  perform private.app_mcp_gate_done('web2_day_get', pg_catalog.jsonb_array_length(v_records), 0);
  return pg_catalog.jsonb_build_object('records', v_records, 'truncated', false, 'withheld', pg_catalog.jsonb_build_object(), 'untrusted_text', true);
end
$$;
revoke all on function public.app_mcp_day_get(date, integer) from public, anon, service_role;
grant execute on function public.app_mcp_day_get(date, integer) to authenticated;

create or replace function private.app_tg_send_preview_text(p_job uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select '텔레그램에서는 이렇게 보입니다' || pg_catalog.chr(10)
      || '받는 곳(' || (select pg_catalog.count(*) from public.app_tg_send_items i where i.job_id = s.id and i.status = 'draft') || '):' || pg_catalog.chr(10)
      || coalesce((select pg_catalog.string_agg('- ' || case when i.peer_kind = 'user' then '' else '[단체방] ' end || i.name
                     || coalesce(' · ' || (select pg_catalog.string_agg(coalesce(o.name || ' ', '') || coalesce(e ->> 'title', ''), ', ')
                                             from public.app_tg_contacts c cross join lateral pg_catalog.jsonb_array_elements(c.roles) je(e)
                                             left join public.app_suborganizations o on o.workspace_id = c.workspace_id and o.id::text = (e ->> 'org_id')
                                            where c.id = i.contact_id and (e ->> 'until') is null), '')
                     || coalesce(' · ' || (p.e ->> 'member_count') || '명', '')
                     || ' (텔레그램: ' || pg_catalog.regexp_replace(coalesce(p.e ->> 'tg_name', i.name), '[\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]', '', 'g')
                     || ' · …' || pg_catalog.right(i.tg_user_id::text, 4) || ')'
                     || case when c2.id is null then ' — 주소록에 없음' when c2.trusted_at > pg_catalog.now() then ' — 주소록 새 줄(24시간 안)' else '' end,
                     pg_catalog.chr(10) order by i.position)
                     from public.app_tg_send_items i
                     left join public.app_tg_contacts c2 on c2.id = i.contact_id and c2.workspace_id = i.workspace_id and c2.deleted_at is null
                     left join lateral (select e from pg_catalog.jsonb_array_elements(coalesce(s.preview -> 'recipients', '[]'::jsonb)) je(e)
                                         where e ->> 'item_id' = i.id::text limit 1) p on true
                    where i.job_id = s.id and i.status = 'draft'), '')
      || coalesce(pg_catalog.chr(10) || '(10분 안에 같은 글을 받은 ' || nullif((select pg_catalog.count(*) from public.app_tg_send_items i
                    where i.job_id = s.id and i.status = 'skipped' and i.reason = 'DUPLICATE'), 0) || '명은 뺍니다)', '')
      || pg_catalog.chr(10) || '────────' || pg_catalog.chr(10) || case when s.text = '' then '(글 없이 파일만)' else s.text end || pg_catalog.chr(10) || '────────' || pg_catalog.chr(10)
      || coalesce((select pg_catalog.string_agg(case when e ? 'pending' then '📎 (파일 확인 전)' else
                     case e ->> 'as' when 'photo' then '🖼 ' else '📎 ' end
                     || pg_catalog.regexp_replace(e ->> 'name', '[\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]', '', 'g')
                     || ' · ' || private.app_tg_file_size(e -> 'size') || case e ->> 'as' when 'photo' then ' (사진)' else ' (파일)' end end, pg_catalog.chr(10) order by o)
                     from pg_catalog.jsonb_array_elements(s.files) with ordinality x(e, o)) || pg_catalog.chr(10), '')
      || case s.confirm_level when 'strict' then '확인: 복둥닷컴 → 텔레그램 보내기 → 보낼 글 확인에서 [보내기]를 눌러야 보내집니다(대화의 "예"로는 보내지 않음).'
                              else '확인: 사용자가 "예"라고 하면 보냅니다(10분 안, 한 번만).' end
    from public.app_tg_sends s
   where s.id = p_job
$$;
revoke all on function private.app_tg_send_preview_text(uuid) from public, anon, service_role;
grant execute on function private.app_tg_send_preview_text(uuid) to authenticated;

do $$
begin
  if (select count(*) from (values ('public.app_mcp_google_where()', 'e2057b399daceb503078ade0e1b06b09'), ('public.app_mcp_day_get(date,integer)', 'b6bea6714ae3de5546533cdb0a159798'), ('private.app_tg_send_preview_text(uuid)', '8a913d36aad1e78221677a94a913d2a7')) v(f, h) join pg_proc p on p.oid = to_regprocedure(v.f)
           where not p.prosecdef and p.proconfig = array['search_path=""'] and md5(p.prosrc) = v.h) <> 3 then
    raise exception 'BRAND_NAME_WORDS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270128000000', 'brand_name_words', array['App name wording: public.app_mcp_google_where, public.app_mcp_day_get and private.app_tg_send_preview_text recreated with the same names, signatures, SECURITY INVOKER, empty search_path and authenticated-only execute; only the app name inside one returned guide sentence of each changed; no table, column, policy, grant or row change']);
commit;
