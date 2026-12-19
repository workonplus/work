begin;
-- CC130(요청 #3646, 설계 docs/design/photo-looks-drive.md 1절 3단계, 사용자 결정 12/17): 사진 뜻 숫자(app_photo_looks, 약 44MB)를 비운다.
-- 같은 숫자는 폰 사본과 본인 드라이브 '사진 뜻 숫자' 폴더에 있다. 폰 앱 0.5.60부터 이 표에 넣지도 읽지도 않는다.
-- ★ 실행 전 CC가 할 것 ★ precheck의 'part count'·'row count'와 드라이브 조각 수·조각에 든 사진 수를 대조한다(SQL은 드라이브를 볼 수 없다). 모자라면 실행하지 않는다.
-- 표·칸·정책·RLS·권한은 그대로 둔다(옛 폰 앱이 새 사진 숫자를 넣어도 막히지 않게 — 그 양은 작다). 닮은 사진 줄(app_photo_alikes)은 건드리지 않는다.
-- ★ SQL Editor(폰 경로 C) 전용 ★ truncate는 승인형 DB workflow가 거절한다.
-- ★ 되돌릴 수 없는 부분 ★ 지운 줄은 rollback으로 돌아오지 않는다(드라이브 조각·DB 전체 백업에 남음).
-- 짝: docs/20261219220000_photo_looks_empty.{precheck,snapshot,postcheck,rollback}.sql, .summary.md
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261219220000')
     or to_regclass('public.app_photo_looks') is null
     or exists (select 1 from pg_catalog.pg_constraint c where c.contype = 'f' and c.confrelid = to_regclass('public.app_photo_looks'))
     or (select pg_catalog.count(distinct l.workspace_id) from public.app_photo_looks l) > 1
     or (select pg_catalog.count(*) from public.app_photo_looks) > 60000 then
    raise exception 'PHOTO_LOOKS_EMPTY_PREREQUISITE_CHANGED: already recorded, table missing or referenced, more than one workspace, or too many rows; stop';
  end if;
end
$$;

truncate table public.app_photo_looks;

do $$
begin
  if exists (select 1 from public.app_photo_looks)
     or not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.app_photo_looks'::regclass) then
    raise exception 'PHOTO_LOOKS_EMPTY_POSTCHECK_FAILED; stop';
  end if;
end
$$;
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261219220000', 'photo_looks_empty', array['CC130 #3646: truncate public.app_photo_looks after its copy was confirmed in the owner Drive folder; table, columns, policies, RLS and privileges unchanged']);
commit;
