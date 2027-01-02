begin;
-- 이슈 #5626 고침: 옛 인식기(mlkit:) 말을 통째로 뺀 것이 잘못이었다(운영 51,029줄). 하늘·바다·음식 같은 큰 말은 옛 인식기만 붙여 와서 찾기 결과가 거의 사라졌다.
-- 설계 docs/design/photo-clip-words.md 15-5절. 낱말 목록의 기준은 app/photo-labels/words-shown.tsv(시험이 대조).
-- 무엇:
--  1) public.app_photo_word_shown 본문만 바꾼다(서명·immutable·INVOKER·권한 그대로).
--     ㄱ. 옛 인식기 줄은 '살릴 낱말'(67개)이면 쓴다. 나머지 옛 인식기 줄은 지금처럼 쓰지 않는다.
--     ㄴ. 얼굴에 걸친 낱말(3개)을 훑기 판 1이 사진 전체로 붙인 줄(clip:1:…)은 쓰지 않는다. 판 2부터는 다른 clip 줄과 같다.
--  2) private.app_photo_words_auto_fix: 새 결과가 규칙이 쓰는 것일 때만 옛 줄을 바꾼다(점수 낮은 새 결과가 살린 옛 줄을 덮어 사라지게 하지 않음).
--     규칙이 쓰지 않는 clip 줄도 바꿀 수 있게 한다(판 1의 얼굴 낱말 줄이 남아 판 2의 결과가 겹침 무시로 버려지지 않음).
-- 안 하는 것: 줄·표·색인·정책·RLS·찾기 함수 변경 없음, rtw 객체 없음.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다.
-- 짝: docs/20270222000000_photo_words_keep.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if not (not exists (select 1 from supabase_migrations.schema_migrations where version = '20270222000000'))
     or not ((select count(*) from supabase_migrations.schema_migrations where version = '20270217000000' and name = 'photo_words_shown') = 1)
     or not ((select relrowsecurity from pg_class where oid = to_regclass('public.app_photo_words')) and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_words')) = 1
         and (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and tgenabled = 'O' and tgname in ('app_photo_words_auto_fix', 'app_photo_words_hide_count')) = 2)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '77f3364d7b3c245b464b5c049344e95c' and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_word_shown(public.app_photo_words)') and md5(p.prosrc) = 'dcb406b18ef35d75643aab1fa0fae362' and not p.prosecdef and p.provolatile = 'i' and p.proconfig is null and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = '3d21bddd7e740767e834bf442521433b' and p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')) then
    raise exception 'PHOTO_WORDS_KEEP_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

create or replace function public.app_photo_word_shown(w public.app_photo_words) returns boolean
language sql
immutable
security invoker
as $$
  select w.origin = 'me' or not coalesce((w.label like 'mlkit:%' and w.word <> all (array[
    '하늘','구름','노을','달','눈','무지개','밤','바다','해변','강','호수','폭포','산','숲','사막','나무','나뭇잎','식물','꽃','풀','정원','공원','도로','다리','건물','고층 건물','탑','성','개','고양이','새',
    '물고기','나비','반려동물','음식','채소','과일','빵','피자','케이크','초밥','국수','디저트','와인','커피','자동차','버스','기차','자전거','오토바이','비행기','배','방','부엌','침실','욕실','책상','의자','소파',
    '수영장','수족관','불꽃놀이','모닥불','셀카','사람들','아기','화면 캡처']))
   or w.label = any (array['clip:1:clothing-0153','clip:1:person-0049','clip:1:clothing-0152'])
   or (w.label like 'clip:%' and (w.score < 0.01 or pg_catalog.split_part(w.label, ':', 3) = any (array[
    'weather-0044','weather-0045','weather-0050','weather-0051','weather-0052','weather-0053','weather-0054','weather-0055','weather-0043','weather-0040','weather-0007','weather-0010',
    'weather-0018','weather-0019','event-0092','scene-0199','weather-0021','food-0002','food-0003','food-0004','food-0005','food-0006','food-0007','scene-0004','scene-0005','scene-0006',
    'scene-0240','scene-0258','scene-0257','scene-0259','scene-0260','scene-0261','scene-0262','scene-0263','scene-0264','scene-0265','scene-0266','scene-0267','scene-0268','scene-0269',
    'scene-0270','scene-0272','person-0009','scene-0312','scene-0313','scene-0245','scene-0243','scene-0244','event-0180','scene-0242','event-0164','scene-0246','event-0045','event-0016',
    'animal-0037','animal-0038','scene-0332','scene-0330','scene-0333','scene-0334','scene-0326','scene-0327','scene-0328','scene-0315','scene-0339','scene-0340','scene-0341','scene-0343',
    'person-0005','person-0007','person-0006','event-0002','event-0019','event-0020','event-0021','event-0022','event-0018','event-0028','event-0029','event-0030','event-0031','event-0036',
    'event-0044','event-0047','event-0048','event-0049','event-0050','event-0051','event-0052','event-0053','event-0054','event-0057','event-0059','event-0060','event-0061','event-0062',
    'event-0063','event-0076','event-0083','event-0081','event-0084','event-0085','event-0086','event-0087','event-0088','event-0038','event-0096','event-0123','event-0147','event-0148',
    'event-0149','event-0152','event-0153','event-0155','event-0156','event-0157','sport-0161','event-0160','event-0161','event-0163','event-0165','event-0166','event-0167','event-0168',
    'event-0173','event-0172','event-0174','event-0175','event-0176','event-0177','event-0178','event-0179','event-0181','event-0183','event-0184','event-0185','scene-0029','scene-0030',
    'scene-0031','scene-0034','scene-0247','scene-0248','scene-0249','scene-0250','scene-0251','scene-0252','scene-0253','scene-0045','scene-0047','scene-0048','scene-0115','scene-0116',
    'scene-0113','scene-0112','scene-0109','scene-0276','scene-0275','scene-0278','scene-0279','scene-0346','scene-0349','scene-0172','scene-0171','scene-0169','scene-0170','scene-0178',
    'scene-0152','scene-0165','food-0986','food-0975','food-1005','food-1006','food-0962','object-0712','object-0713','place-0167','place-0168','place-0169','place-0170','place-0197',
    'place-0230','place-0229','place-0207','place-0208','place-0199','place-0209','place-0211','place-0213','place-0214','place-0328','place-0329','place-0330','place-0331','place-0332',
    'place-0333','place-0334','place-0215','place-0158','place-0396','place-0287','place-0288','place-0252','place-0407','place-0289','place-0420','place-0421','place-0423','place-0378',
    'color-0054','color-0055','color-0056','color-0057','color-0068','color-0026','color-0028','color-0033','color-0029','color-0030','color-0075','color-0074','color-0071','weather-0020',
    'scene-0290']))), false)
$$;
revoke all on function public.app_photo_word_shown(public.app_photo_words) from public, anon, authenticated, service_role;
grant execute on function public.app_photo_word_shown(public.app_photo_words) to authenticated;

create or replace function private.app_photo_words_auto_fix()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fix record;
  w text := new.word;
begin
  if new.origin is distinct from 'auto' or new.word is null or not private.app_is_workspace_owner(new.workspace_id) then
    return new;
  end if;
  if exists (select 1 from public.app_photo_words p
              where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
                and pg_catalog.lower(p.word) = pg_catalog.lower(new.word) and p.hidden_at is not null) then
    return null;
  end if;
  select x.to_word, x.hides into fix from public.app_photo_word_fixes x
   where x.workspace_id = new.workspace_id and x.from_word = pg_catalog.lower(new.word);
  if found and fix.to_word is not null then
    w := fix.to_word;
  elsif found and fix.hides >= 3 then
    return null;
  end if;
  -- 옛 인식기(mlkit)가 붙인 같은 말이나 규칙이 쓰지 않는 같은 말이 있으면 새 줄 대신 그 줄을 이번 인식 결과로 바꾼다(겹침 무시로 새 결과가 버려지지 않게).
  -- 이번 결과도 규칙이 쓰는 것일 때만: 점수 낮은 새 결과가 지금 쓰는 옛 줄을 덮어 찾기에서 사라지지 않게.
  if new.label like 'clip:%' and public.app_photo_word_shown(new) then
    update public.app_photo_words p set label = new.label, score = new.score, updated_at = pg_catalog.now()
     where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
       and pg_catalog.lower(p.word) = pg_catalog.lower(w) and p.origin = 'auto' and p.hidden_at is null and (p.label like 'mlkit:%' or not public.app_photo_word_shown(p));
    if found then
      return null;
    end if;
  end if;
  if w is distinct from new.word then
    if exists (select 1 from public.app_photo_words p
                where p.workspace_id = new.workspace_id and p.source = new.source and p.item_key = new.item_key
                  and pg_catalog.lower(p.word) = pg_catalog.lower(w)) then
      return null;
    end if;
    new.word := w;
  end if;
  return new;
end
$$;
revoke all on function private.app_photo_words_auto_fix() from public, anon, authenticated, service_role;

do $$
begin
  if not ((select relrowsecurity from pg_class where oid = to_regclass('public.app_photo_words')) and (select count(*) from pg_policy where polrelid = to_regclass('public.app_photo_words')) = 1
         and (select count(*) from pg_trigger where tgrelid = to_regclass('public.app_photo_words') and tgenabled = 'O' and tgname in ('app_photo_words_auto_fix', 'app_photo_words_hide_count')) = 2)
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_find(text[],date,date,integer)') and md5(p.prosrc) = '77f3364d7b3c245b464b5c049344e95c' and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_photo_word_shown(public.app_photo_words)') and md5(p.prosrc) = '677da70e9dc4930d8d76e1d36779a54f' and not p.prosecdef and p.provolatile = 'i' and p.proconfig is null and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])='))
     or not (exists (select 1 from pg_proc p where p.oid = to_regprocedure('private.app_photo_words_auto_fix()') and md5(p.prosrc) = '5f417bc1eb436da8af5d884bf31de8f8' and p.prosecdef and p.proconfig = array['search_path=""'] and not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('service_role', p.oid, 'execute') and p.proacl::text !~ '(^|[{,])=')) then
    raise exception 'PHOTO_WORDS_KEEP_POSTCHECK_FAILED; stop';
  end if;
end
$$;

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270222000000', 'photo_words_keep', array['#5626: app_photo_word_shown keeps 67 whole-photo words from the old recognizer and drops whole-photo face words of scan 1; the auto word trigger replaces an old row only with a result the rule uses; no row, table, index, policy, RLS or privilege change']);
commit;
