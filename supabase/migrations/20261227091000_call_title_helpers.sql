begin;
-- 통화 제목의 사람을 상대 칸과 맞추는 규칙을 DB에서도 쓸 수 있게 하는 글자 함수 일곱(요청 #4723의 남은 것 — 이미 저장된 통화·원장 바로잡기의 재료).
-- 서버 collector-feed의 규칙(supabase/functions/_shared/call-counterpart.mjs personPart·callTitlePerson)을 그대로 옮긴 것이고, 낱말 목록도 같은 순서다.
-- 시험(tests/auth-handoff/call-title-person-fix-db.test.mjs)이 서버 함수와 결과가 같은지 여러 글로 견준다.
--
-- 무엇: private 스키마의 순수 글자 함수(표를 읽지 않음, IMMUTABLE, SECURITY INVOKER, search_path 빈칸). 모든 API 역할의 실행권 회수 — DB 주인(SQL Editor·승인형 workflow)만 쓴다.
--   app_call_name_roles()                직책·호칭 낱말 목록
--   app_call_name_clean(text, integer)   글 다듬기(제어 문자·굵게 표시·겹친 빈칸)
--   app_call_name_is_person(text)        낱말이 사람 이름인가
--   app_call_name_glued(text)            '이름+직책' 한 낱말 → array[이름, 직책]
--   app_call_name_of(text)               제목 낱말이 가리키는 사람 이름
--   app_call_person_part(text)           상대 표기 글 → array[이름, 직책]
--   app_call_title_person(text, text, text) 제목의 사람을 주어진 이름·직책으로 맞춘 제목
--     서버 규칙의 '분석이 상대로 잘못 본 이름'은 저장돼 있지 않아 쓰지 않는다(= 서버보다 덜 바꾼다).
-- 지울 때: 뒤의 두 바로잡기(20261227092000·20261227093000)를 넣고 확인이 끝나면 쓸 곳이 없다 → 짝 rollback으로 지운다.
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·권한·행 변경, rtw_* 객체.
-- 짝: docs/20261227091000_call_title_helpers.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261227091000')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
                 and p.proname in ('app_call_name_roles', 'app_call_name_clean', 'app_call_name_is_person', 'app_call_name_glued', 'app_call_name_of', 'app_call_person_part', 'app_call_title_person')) then
    raise exception 'CALL_TITLE_HELPERS_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create function private.app_call_name_roles() returns text[]
language sql
immutable
security invoker
set search_path = ''
as $f$
  select array['사무처장', '사무국장', '정책국장', '조직국장', '교육국장', '선전국장', '총무국장', '수석부위원장', '부위원장', '위원장', '부지부장', '지부장', '부지회장', '지회장', '분회장', '본부장', '사무총장', '사무장', '부장', '국장', '실장', '팀장', '과장', '차장', '대리', '주임', '계장', '센터장', '원장', '소장', '단장', '처장', '회장', '대표', '이사', '상무', '전무', '사장', '의원', '보좌관', '비서관', '비서', '기자', '주무관', '사무관', '서기관', '장관', '차관', '교수', '변호사', '노무사', '간사', '위원', '선생님', '선생', '님']::text[]
$f$;
create function private.app_call_name_clean(p_v text, p_max integer) returns text
language sql
immutable
security invoker
set search_path = ''
as $f$
  select btrim(left(btrim(regexp_replace(replace(replace(regexp_replace(normalize(coalesce(p_v, ''), NFC), '[[:cntrl:]]', ' ', 'g'), '**', ''), '__', ''), '\s+', ' ', 'g')), p_max))
$f$;
-- 낱말 하나가 사람 이름인가(한글 2~4자, 호칭·관계·직책·소속 꼬리 낱말이 아님).
create function private.app_call_name_is_person(p_w text) returns boolean
language sql
immutable
security invoker
set search_path = ''
as $f$
  select coalesce(x.w ~ '^[가-힣]{2,4}$'
    and x.w !~ '^(엄마|아빠|어머니|아버지|어머님|아버님|장모님|장인어른|시어머니|시아버지|형|형님|누나|언니|오빠|동생|여보|자기|남편|아내|와이프|할머니|할아버지|이모|삼촌|고모|외삼촌|큰아버지|작은아버지|선배|후배|친구|사장님|택배|배달|고객센터|대표번호|상대방|화자|미상|불명|모름|없음|확인필요|확인|필요)$'
    and not (x.w = any (private.app_call_name_roles()))
    and x.w !~ '(의원실|노동조합|노조|지부|지회|분회|본부|연맹|협의회|고용노동부|노동부|국회|대통령실|시청|도청|군청|구청|공단|공사|회사|주식회사|센터|재단|협회|학교|대학교|병원|신문|방송|일보|뉴스)$', false) from (select private.app_call_name_clean(p_w, 10) as w) x
$f$;
-- '홍길동위원장'처럼 이름에 직책이 붙은 낱말 → array[이름, 직책]. 가장 짧은 이름 조각부터 본다(아니면 null).
create function private.app_call_name_glued(p_w text) returns text[]
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  i integer;
begin
  if p_w is null then return null; end if;
  for i in 2..4 loop
    if char_length(p_w) > i and left(p_w, i) ~ '^[가-힣]+$' and substr(p_w, i + 1) <> '님' and substr(p_w, i + 1) = any (private.app_call_name_roles()) then
      return array[left(p_w, i), substr(p_w, i + 1)];
    end if;
  end loop;
  return null;
end
$f$;
-- 제목 낱말이 가리키는 사람 이름(붙은 직책은 뗀다). 없으면 ''.
create function private.app_call_name_of(p_w text) returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  g text[] := private.app_call_name_glued(p_w);
begin
  if g is not null and private.app_call_name_is_person(g[1]) then return g[1]; end if;
  if private.app_call_name_is_person(p_w) then return p_w; end if;
  return '';
end
$f$;
-- 상대 표기 글('소속 이름 직책') → array[이름, 직책]. 사람 이름이 없으면 이름 ''.
create function private.app_call_person_part(p_text text) returns text[]
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  w text;
  g text[];
  v_name text := '';
  v_role text := '';
begin
  foreach w in array regexp_split_to_array(private.app_call_name_clean(p_text, 80), '\s+') loop
    if w = '' then continue; end if;
    if v_name = '' then
      if private.app_call_name_is_person(w) then v_name := w; continue; end if;
      g := private.app_call_name_glued(w);
      if g is not null and private.app_call_name_is_person(g[1]) then v_name := g[1]; v_role := g[2]; continue; end if;
    elsif v_role = '' and w <> '님' and w = any (private.app_call_name_roles()) then
      v_role := w;
    end if;
  end loop;
  return array[v_name, v_role];
end
$f$;
-- 통화 제목('조직 · 사람 직함 · 주제')의 사람을 상대 칸 사람으로 맞춘다. 바꾸는 자리는 주제(끝 조각) 앞 조각 안의 사람 이름 하나뿐:
-- 바로 뒤에 직책이 붙은 이름, 또는 세 조각 제목의 사람 조각이 이름 한 낱말일 때. 이름이 이미 앞 조각에 있거나 바꿀 자리가 없으면 그대로.
-- (서버 규칙의 '분석이 상대로 잘못 본 이름'은 저장돼 있지 않아 쓰지 않는다 = 서버보다 덜 바꾼다.)
create function private.app_call_title_person(p_title text, p_name text, p_role text) returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  v_name text := private.app_call_name_clean(p_name, 10);
  v_role text := private.app_call_name_clean(p_role, 30);
  parts text[] := '{}';
  p text;
  ws text[];
  n integer;
  i integer;
  j integer;
  k integer;
  v_found text;
  v_glued boolean;
  v_role_next boolean;
  v_new text[];
begin
  if v_name = '' or p_title is null then return p_title; end if;
  foreach p in array regexp_split_to_array(p_title, '\s+·\s+') loop
    p := btrim(p, E' \t\n\r\f\v');
    if p <> '' then parts := parts || p; end if;
  end loop;
  n := coalesce(array_length(parts, 1), 0);
  if n < 2 then return p_title; end if;
  for i in 1..n - 1 loop
    foreach p in array regexp_split_to_array(parts[i], '\s+') loop
      if p = v_name or private.app_call_name_of(p) = v_name then return p_title; end if;
    end loop;
  end loop;
  for i in reverse n - 1..1 loop
    ws := regexp_split_to_array(parts[i], '\s+');
    for j in 1..array_length(ws, 1) loop
      v_found := private.app_call_name_of(ws[j]);
      if v_found = '' then continue; end if;
      v_glued := v_found <> ws[j];
      v_role_next := not v_glued and j < array_length(ws, 1) and ws[j + 1] = any (private.app_call_name_roles());
      if not (v_glued or v_role_next or (n >= 3 and i = n - 1 and array_length(ws, 1) = 1)) then continue; end if;
      v_new := ws[1:j - 1] || v_name;
      if v_role <> '' then v_new := v_new || v_role; end if;
      v_new := v_new || ws[j + (case when v_role_next then 2 else 1 end):];
      parts[i] := array_to_string(v_new, ' ');
      -- 서버 규칙과 같이, 바꿀 때는 앞 조각들의 겹친 빈칸도 하나로 줄인다.
      for k in 1..n - 1 loop
        if k <> i then parts[k] := array_to_string(regexp_split_to_array(parts[k], '\s+'), ' '); end if;
      end loop;
      return array_to_string(parts, ' · ');
    end loop;
  end loop;
  return p_title;
end
$f$;

revoke all on function private.app_call_name_roles() from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_clean(text, integer) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_is_person(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_glued(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_of(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_person_part(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_title_person(text, text, text) from public, anon, authenticated, service_role;

do $$
begin
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_call_name_roles()'),to_regprocedure('private.app_call_name_clean(text,integer)'),to_regprocedure('private.app_call_name_is_person(text)'),to_regprocedure('private.app_call_name_glued(text)'),to_regprocedure('private.app_call_name_of(text)'),to_regprocedure('private.app_call_person_part(text)'),to_regprocedure('private.app_call_title_person(text,text,text)'))
        and not p.prosecdef and p.provolatile = 'i' and p.proconfig = array['search_path=""']
        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('service_role', p.oid, 'execute')) <> 7 then
    raise exception 'CALL_TITLE_HELPERS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261227091000', 'call_title_helpers', array['Call title helpers (request 4723): seven pure text functions in schema private (app_call_name_roles, app_call_name_clean, app_call_name_is_person, app_call_name_glued, app_call_name_of, app_call_person_part, app_call_title_person) that mirror the collector rule for aligning the person in a call title with the counterpart. IMMUTABLE, SECURITY INVOKER, empty search_path, no execute for PUBLIC, anon, authenticated or service_role. No table, column, index, policy, RLS, trigger, grant or row change.']);
commit;
