begin;
-- 통화 제목의 사람을 상대 칸과 맞추는 규칙을 DB에서도 쓸 수 있게 하는 글자 함수 열(요청 #4723의 남은 것 — 이미 저장된 통화·원장 바로잡기의 재료).
-- 낱말 목록(직책·이름 아닌 낱말)은 서버 collector-feed(supabase/functions/_shared/call-counterpart.mjs)와 같고, 읽는 법은 서버보다 좁다:
-- 서버는 새 통화를 한 건씩 다루지만 이 바로잡기는 이미 맞는 것이 섞인 자료를 한 번에 고치므로, 확실할 때만 이름으로 보고 애매하면 바꾸지 않는다.
-- 시험(tests/auth-handoff/call-ledger-fix-db.test.mjs)이 '바꾼 것은 모두 서버 규칙(parseContact·callTitlePerson)과 같은 결과'임을 여러 글로 견준다.
--
-- 무엇: private 스키마의 순수 글자 함수(표를 읽지 않음, IMMUTABLE, SECURITY INVOKER, search_path 빈칸). 모든 API 역할의 실행권 회수 — DB 주인(SQL Editor·승인형 workflow)만 쓴다.
--   app_call_name_roles()                직책·호칭 낱말 목록
--   app_call_name_clean(text, integer)   글 다듬기(제어 문자·굵게 표시·겹친 빈칸)
--   app_call_name_is_person(text)        낱말이 사람 이름 모양인가(서버 isPersonName과 같음)
--   app_call_name_glued(text)            '이름+직책' 한 낱말 → array[이름, 직책]
--   app_call_name_is_label(text)         소속·부서·일감 낱말인가
--   app_call_name_sure(text)             낱말이 가리키는 확실한 사람 이름(아니면 '')
--   app_call_name_maybe(text)            다른 사람 이름일지도 모르는 낱말인가
--   app_call_name_noun(text, text)       이름처럼 생긴 보통 낱말일 수 있는가
--   app_call_person_part(text)           상대 표기 글 → array[이름, 직책](뒤에서부터 읽음, 확실하지 않으면 빈칸)
--   app_call_title_person(text, text, text) 제목의 사람을 주어진 이름·직책으로 맞춘 글 → array[제목, 규칙]
-- 지울 때: 뒤의 두 바로잡기(20261228210000·20261228220000)를 넣고 확인이 끝나면 쓸 곳이 없다 → 짝 rollback으로 지운다.
-- 안 하는 것: 표·칸·색인·정책·RLS·트리거·권한·행 변경, rtw_* 객체.
-- 짝: docs/20261228200000_call_title_helpers.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261228200000')
     or exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
                 and p.proname in ('app_call_name_roles', 'app_call_name_clean', 'app_call_name_is_person', 'app_call_name_glued', 'app_call_name_is_label', 'app_call_name_sure', 'app_call_name_maybe', 'app_call_name_noun', 'app_call_person_part', 'app_call_title_person')) then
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
-- 소속·부서·일감 낱말로 시작하는가(사람 이름으로도, '이름일지 모르는 낱말'로도 보지 않는다). 소속 꼬리('노조'·'지부'·'부'·'실' 등)로 끝나는 낱말도 같다.
-- 실제 이름이 여기에 걸리면(예: 앞 두 글자가 '조정'인 이름) 그 통화·약속은 바뀌지 않을 뿐이다.
create function private.app_call_name_is_label(p_w text) returns boolean
language sql
immutable
security invoker
set search_path = ''
as $f$
  select coalesce(p_w ~ '^(교섭|정책|조직|교육|선전|총무|법률|법규|노무|사무|기획|홍보|대외|협력|노동|노안|안전|보건|여성|청년|미조직|비정규|쟁의|조사|연구|재정|회계|문화|복지|상황|대변|총괄|전략|운영|집행|행정|지원|인사|감사|정보|전산|민주|공공|전국|한국|중앙|지역|지방|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|수도권|영남|호남|조합|노조|이사장|이사회|대의원|전교조|지도|전문|담당|책임|부서|본사|현장|정부|정당|진보|정의당|민원|공무|우체국|전화|통화|회의|일정|면담|간담|협의|협약|단체|임금|임단협|단협|집회|파업|투쟁|선거|총회|대회|행사|자료|요청|안내|문의|보고|점검|상담|신규|신임|전임|현직|전직|고문|서기|상임|대행|직대|직무|노사|사측|사용자|원청|하청|용역|위탁|자회사|지하철|철도|의료|요양|보육|방송|언론|성명|서명|소송|고소|고발|고용|구조|구급|소방|경찰|검찰|법원|공항|항공|화물|택시|버스|운수|주민|주거|장애|기후|환경|정년|연금|연대|연합|위원|임원|조정|중재|심판|지노위|중노위|기자회견|이번|지난|다음|우리|가족|박사|농협|수협|신협|은행|유가족|정규직|이용자|장애인|기간제|계약직|하도급|신청|서비스|이주민|지자체|고객|구의원|도의원|시의원|손해)'
    or p_w ~ '(의원실|노동조합|노조|노총|지부|지회|분회|본부|연맹|협의회|노동부|국회|대통령실|[시도군구]청|공단|공사|회사|센터|재단|협회|학교|병원|신문|방송|일보|뉴스|부|실|팀|처|과|국|측|쪽|단|당)$', false)
$f$;
-- 낱말이 확실히 사람 이름인가. 확실한 것만 이름을 돌려주고(붙은 직책은 뗀다) 아니면 ''.
-- 확실함 = 흔한 성으로 시작하는 세 글자, 또는 두 글자 성으로 시작하는 네 글자. 직책 낱말·소속/부서 낱말은 아님. 두 글자 이름은 '교섭'·'정책' 같은 낱말과 가를 수 없어 확실하지 않은 것으로 본다.
-- '○○지부장'처럼 붙여 쓴 조직 대표 직책은 앞 글이 조직 이름일 수 있어 확실하지 않은 것으로 본다.
create function private.app_call_name_sure(p_w text) returns text
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  g text[];
  w text := p_w;
begin
  if w is null or w = any (private.app_call_name_roles()) then return ''; end if;
  g := private.app_call_name_glued(w);
  if g is not null and private.app_call_name_is_person(g[1]) then
    if g[2] = any (array['지부장', '부지부장', '지회장', '부지회장', '분회장', '본부장', '센터장']) then return ''; end if;
    w := g[1];
  end if;
  if private.app_call_name_is_person(w) and not private.app_call_name_is_label(w)
     and (w ~ '^[김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길탁제][가-힣]{2}$'
          or w ~ '^(남궁|황보|제갈|선우|사공|독고|서문|동방)[가-힣]{2}$') then
    return w;
  end if;
  return '';
end
$f$;
-- 낱말이 다른 사람 이름일지도 모르는가(성으로 시작하는 두세 글자, 이름 뒤에 조사·호칭이 붙은 글, 이름+직책). 이런 낱말이 함께 있으면 '이름이 둘'로 보고 바꾸지 않는다.
create function private.app_call_name_maybe(p_w text) returns boolean
language sql
immutable
security invoker
set search_path = ''
as $f$
  select coalesce(private.app_call_name_sure(p_w) <> ''
    or (not (p_w = any (private.app_call_name_roles()))
        -- '과'는 부서 꼬리이기도 하다: 네 글자 '이름+과'는 앞 세 글자로 본다.
        and not private.app_call_name_is_label(case when p_w ~ '^[가-힣]{3}과$' then left(p_w, 3) else p_w end)
        and (coalesce((private.app_call_name_glued(p_w))[1], p_w) ~ '^[김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길탁제연위표명기반왕금옥육인맹모국어은편용예봉경사부태목형피두감음빈온호범좌팽승간견당][가-힣]{1,2}(님|씨|과|와|랑|및|이|외|등)?$'
             or coalesce((private.app_call_name_glued(p_w))[1], p_w) ~ '^(남궁|황보|제갈|선우|사공|독고|서문|동방)[가-힣]{1,2}(님|씨|과|와|랑|및|이|외|등)?$')), false)
$f$;
-- 이름처럼 생겼지만 보통 낱말일 수 있는가: 직책이 없거나 '○○ 대표'처럼 무리 뒤에도 붙는 직책인데, 끝 글자가 보통 낱말의 끝('…자'·'…원'·'…서' 등)이면 그렇다고 본다.
create function private.app_call_name_noun(p_name text, p_role text) returns boolean
language sql
immutable
security invoker
set search_path = ''
as $f$
  select coalesce(p_role, '') in ('', '대표', '위원', '간사')
    and coalesce(p_name ~ '(자|족|장|서|문|금|비|율|률|표|안|건|회|소|관|권|력|법|사|점|증|물|품|차|간|터|체|제|화|론|집|록|가|원|인|료|직|측|날|때)$', false)
$f$;
-- 상대 표기 글('소속 이름 직책') → array[이름, 직책]. 확실하지 않으면 array['', ''].
-- 서버 parseContact처럼 뒤에서부터 읽는다: 직책 낱말 하나 → 이름. 그 자리에 다른 낱말이 있으면 멈춘다. 앞쪽에 다른 이름일지 모르는 낱말이나 직책이 또 있으면(이름이 둘) 확실하지 않은 것으로 본다.
-- (돌려준 이름·직책은 언제나 서버 parseContact와 같다. 서버보다 덜 읽을 뿐이다.)
create function private.app_call_person_part(p_text text) returns text[]
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  ws text[] := array_remove(regexp_split_to_array(private.app_call_name_clean(p_text, 100), '[\s_·,/()\[\]]+'), '');
  i integer := coalesce(array_length(ws, 1), 0);
  k integer;
  v_name text;
  v_role text := '';
begin
  while i > 0 and ws[i] = any (private.app_call_name_roles()) loop
    if v_role <> '' then return array['', '']; end if;
    if ws[i] <> '님' then v_role := ws[i]; end if;
    i := i - 1;
  end loop;
  if i < 1 then return array['', '']; end if;
  v_name := private.app_call_name_sure(ws[i]);
  if v_name = '' then return array['', '']; end if;
  if v_role = '' and v_name <> ws[i] then v_role := (private.app_call_name_glued(ws[i]))[2]; end if;
  if private.app_call_name_noun(v_name, v_role) then return array['', '']; end if;
  for k in 1..i - 1 loop
    if ws[k] = any (private.app_call_name_roles()) or private.app_call_name_maybe(ws[k]) then return array['', '']; end if;
  end loop;
  return array[v_name, v_role];
end
$f$;
-- 통화 제목('조직 · 사람 직함 · 주제')의 사람을 상대 칸 사람으로 맞춘다 → array[제목, 규칙]. 바꾸지 않으면 array[원래 제목, ''].
-- 규칙: 'role_glued' 이름에 직책이 붙음 / 'role_next' 이름 바로 뒤가 직책 / 'alone' 세 조각 제목의 사람 조각이 이름 한 낱말.
-- 그대로 두는 것: 제목 어디에든(띄어쓰기 무시) 상대 이름이 이미 있음 / 앞 조각들에 확실한 사람 이름이 하나가 아님 / 그 조각에 다른 이름일지 모르는 낱말이 있음 / 다른 앞 조각에 직책·이름일지 모르는 낱말이 있음
--   / 이름·직책 뒤에 글이 더 있음 / 바꾼 제목이 80자를 넘거나 제어 문자가 있음. 주제(끝 조각)는 건드리지 않는다.
create function private.app_call_title_person(p_title text, p_name text, p_role text) returns text[]
language plpgsql
immutable
security invoker
set search_path = ''
as $f$
declare
  v_keep text[] := array[p_title, ''];
  v_role text := private.app_call_name_clean(p_role, 30);
  parts text[] := '{}';
  p text;
  w text;
  ws text[];
  n integer;
  i integer;
  j integer := 0;
  k integer;
  at_part integer := 0;
  sure_n integer := 0;
  v_rule text;
  v_new text;
begin
  if p_title is null or coalesce(p_name, '') = '' or private.app_call_name_sure(p_name) <> p_name then return v_keep; end if;
  if position(p_name in regexp_replace(normalize(p_title, NFC), '\s+', '', 'g')) > 0 then return v_keep; end if;
  foreach p in array regexp_split_to_array(p_title, '\s+·\s+') loop
    p := btrim(p, E' \t\n\r\f\v');
    if p <> '' then parts := parts || p; end if;
  end loop;
  n := coalesce(array_length(parts, 1), 0);
  if n < 2 then return v_keep; end if;
  for i in 1..n - 1 loop
    foreach w in array regexp_split_to_array(parts[i], '[\s_·,/()\[\]]+') loop
      if private.app_call_name_sure(w) <> '' then sure_n := sure_n + 1; at_part := i; end if;
    end loop;
  end loop;
  if sure_n <> 1 then return v_keep; end if;
  -- 다른 앞 조각에 직책 낱말이나 이름일지 모르는 세 글자 이상 낱말이 있으면 사람이 둘일 수 있다(두 글자 낱말은 회사·조직 이름일 때가 많아 보지 않는다).
  for i in 1..n - 1 loop
    if i = at_part then continue; end if;
    foreach w in array regexp_split_to_array(parts[i], '[\s_·,/()\[\]]+') loop
      if w = any (private.app_call_name_roles()) or (char_length(w) >= 3 and private.app_call_name_maybe(w)) then return v_keep; end if;
    end loop;
  end loop;
  ws := regexp_split_to_array(parts[at_part], '\s+');
  for k in 1..array_length(ws, 1) loop
    if private.app_call_name_sure(ws[k]) <> '' then j := k; end if;
  end loop;
  if j = 0 then return v_keep; end if;
  for k in 1..array_length(ws, 1) loop
    if k <> j and private.app_call_name_maybe(ws[k]) then return v_keep; end if;
  end loop;
  if private.app_call_name_sure(ws[j]) <> ws[j] then v_rule := 'role_glued'; k := j;
  elsif j < array_length(ws, 1) and ws[j + 1] = any (private.app_call_name_roles()) then v_rule := 'role_next'; k := j + 1;
  elsif n >= 3 and at_part = n - 1 and array_length(ws, 1) = 1 then v_rule := 'alone'; k := j;
  else return v_keep;
  end if;
  if k <> array_length(ws, 1) then return v_keep; end if;
  if private.app_call_name_noun(private.app_call_name_sure(ws[j]),
       case v_rule when 'role_glued' then (private.app_call_name_glued(ws[j]))[2] when 'role_next' then ws[j + 1] else '' end) then return v_keep; end if;
  -- 다른 사람의 직함은 남기지 않는다. 서버 규칙과 같이 앞 조각들의 겹친 빈칸은 하나로 줄인다.
  parts[at_part] := array_to_string(ws[1:j - 1] || p_name || case when v_role <> '' then array[v_role] else '{}'::text[] end, ' ');
  for k in 1..n - 1 loop
    parts[k] := regexp_replace(parts[k], '\s+', ' ', 'g');
  end loop;
  v_new := array_to_string(parts, ' · ');
  if char_length(btrim(v_new)) not between 1 and 80 or v_new ~ '[[:cntrl:]]' then return v_keep; end if;
  return array[v_new, v_rule];
end
$f$;

revoke all on function private.app_call_name_roles() from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_clean(text, integer) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_is_person(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_glued(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_is_label(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_sure(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_maybe(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_name_noun(text, text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_person_part(text) from public, anon, authenticated, service_role;
revoke all on function private.app_call_title_person(text, text, text) from public, anon, authenticated, service_role;

do $$
begin
  if (select count(*) from pg_proc p where p.oid in (to_regprocedure('private.app_call_name_roles()'),to_regprocedure('private.app_call_name_clean(text,integer)'),to_regprocedure('private.app_call_name_is_person(text)'),to_regprocedure('private.app_call_name_glued(text)'),to_regprocedure('private.app_call_name_is_label(text)'),to_regprocedure('private.app_call_name_sure(text)'),to_regprocedure('private.app_call_name_maybe(text)'),to_regprocedure('private.app_call_name_noun(text,text)'),to_regprocedure('private.app_call_person_part(text)'),to_regprocedure('private.app_call_title_person(text,text,text)'))
        and not p.prosecdef and p.provolatile = 'i' and p.proconfig = array['search_path=""']
        and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
        and not has_function_privilege('service_role', p.oid, 'execute')) <> 10 then
    raise exception 'CALL_TITLE_HELPERS_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261228200000', 'call_title_helpers', array['Call title helpers (request 4723): ten pure text functions in schema private (app_call_name_roles, app_call_name_clean, app_call_name_is_person, app_call_name_glued, app_call_name_is_label, app_call_name_sure, app_call_name_maybe, app_call_name_noun, app_call_person_part, app_call_title_person) that align the person in a call title with the counterpart, a narrower form of the collector rule (reads the counterpart from the end, changes nothing when unsure). IMMUTABLE, SECURITY INVOKER, empty search_path, no execute for PUBLIC, anon, authenticated or service_role. No table, column, index, policy, RLS, trigger, grant or row change.']);
commit;
