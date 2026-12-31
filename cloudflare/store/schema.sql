-- 큰 자료 저장(Cloudflare D1). 설계: docs/design/big-data-off-supabase.md 9절. 되풀이해 실행해도 안전하다(있으면 그대로).
-- 여기 있는 것은 원본에서 다시 만들 수 있는 사본뿐이다. 사용자가 적은 값은 넣지 않는다.
-- 주인 ↔ 작업공간: Edge store-copy가 Supabase에서 확인한 짝만 적는다. 읽기는 이 표의 작업공간으로만 묶는다(화면이 보낸 값을 쓰지 않음).
create table if not exists owners (
  user_id text primary key,
  ws text not null
) without rowid;
-- 작은 사진(옷장·식물 목록). key = '파일 번호--내용 지문'이라 내용이 바뀌면 이름이 바뀐다.
create table if not exists thumbs (
  ws text not null,
  key text not null,
  image text not null,
  at integer not null,
  primary key (ws, key)
);
