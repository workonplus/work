begin;
-- PHOTO-사람 작은 저장 ②(요청 #5404 2번): 이미 있는 얼굴 숫자값을 작은 모양(512바이트 → 128바이트)으로 바꾼다. 설계 docs/design/photo-people-small.md 3절.
-- ★되돌릴 수 없다(소수점 아래가 잘린다). 게다가 이것을 적용하면 폰의 다음 실행부터 20270113000000의 정리 규칙이 있던 자료에도 든다
--   (사람마다 30개·묶음마다 6개를 넘는 숫자값 비우기, 줄 상한). 무엇이 얼마나 비워지는지는 docs/design/photo-people-small.md 4절의 개수 SELECT로 먼저 본다.
-- 적용은 커맨드센터가 docs/ops-db-workflow.md "승인 한 번 흐름"(시험 적용 먼저)으로만 한다. 이 브랜치는 적용 직전 정지.
-- 순서: 20270113000000 적용 → 폰 앱 새 판 설치 확인 → 이것. 옛 앱은 작은 모양을 읽지 못한다(견주지 못해 새 묶음을 만든다).
-- 무엇: app_photo_faces.embedding이 512바이트(소수 128개)인 줄만. 값마다 그 얼굴에서 가장 큰 크기를 127로 놓고 반올림한 정수 한 바이트로(폰의 PhotoPeopleRules.small과 같은 셈).
--   사람·묶음·상태·사진 번호·상자는 그대로다. 줄을 지우지 않는다.
-- 안 하는 것: 표·칸·정책·권한·함수 변경, rtw_* 객체.
-- 짝 파일: docs/20270113001000_photo_people_small_old.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '120s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20270113001000')
     or (select count(*) from supabase_migrations.schema_migrations where version = '20270113000000' and name = 'photo_people_small') <> 1 then
    raise exception 'PHOTO_PEOPLE_SMALL_OLD_PREREQUISITE_CHANGED; stop';
  end if;
end
$$;

-- 줄마다 제 숫자값만 풀어 셈한다(표를 다시 잇지 않는다 — 이으면 줄 수의 제곱으로 느려진다).
update public.app_photo_faces f set embedding = (
    select string_agg(decode(lpad(to_hex(round(w.x / w.m * 127)::integer & 255), 2, '0'), 'hex'), ''::bytea order by w.i)
      from (
        select v.i, v.x, max(abs(v.x)) over () as m
          from (
            select b.i,
                   case when (b.w >> 23) & 255 = 0 then 0::double precision
                        else (case when b.w < 0 then -1 else 1 end) * (1 + (b.w & 8388607) / 8388608::double precision) * power(2::double precision, ((b.w >> 23) & 255) - 127) end as x
              from (
                select g.i, (get_byte(f.embedding, g.i * 4 + 3) << 24) | (get_byte(f.embedding, g.i * 4 + 2) << 16) | (get_byte(f.embedding, g.i * 4 + 1) << 8) | get_byte(f.embedding, g.i * 4) as w
                  from generate_series(0, 127) g(i)) b) v) w)
 where octet_length(f.embedding) = 512 and f.embedding <> decode(repeat('00', 512), 'hex');

insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20270113001000', 'photo_people_small_old', array['PHOTO-people small store 2: existing 512-byte float vectors in app_photo_faces become 128-byte integers (irreversible rounding); no row is deleted and no link or state changes']);
commit;
