-- 텔레그램 찾기 사본(Cloudflare D1). 설계: docs/design/tg-search-d1.md 3절. 되풀이해 실행해도 안전하다(있으면 그대로).
-- 원본은 구글 드라이브다. 이 저장은 지워도 다시 채울 수 있는 찾기용 사본이다.
create table if not exists rooms (
  id integer primary key,
  key text not null unique,
  label text not null
);
-- id = 날 번호 × 131072 + 그날 순번. 새 글이 큰 번호라 '최근 것부터'를 정렬 없이 읽고, 번호가 촘촘해 찾기 색인이 작다.
create table if not exists msgs (
  id integer primary key,
  room integer not null,
  mid integer not null,
  at integer not null,
  who text not null default '',
  body text not null default '',
  fname text not null default '',
  fkind text not null default '',
  fid text not null default ''
);
create unique index if not exists msgs_room_mid on msgs (room, mid);
-- 두 글자 조각 색인. 글은 msgs에만 있고 여기에는 조각이 어느 줄에 있는지만 있다(content='', detail=none).
create virtual table if not exists msgs_fts using fts5(g, content='', contentless_delete=1, detail=none, tokenize='ascii');

-- 문서 첨부 한 가지 = 한 줄(같은 파일이 여러 방에 있어도 key = md5로 하나). state 0 = 글자 아직, 1 = 있음, 2 = 못 읽음.
create table if not exists docs (
  id integer primary key,
  key text not null unique,
  msg integer not null,
  fid text not null,
  fname text not null,
  state integer not null default 0,
  tries integer not null default 0
);
create index if not exists docs_todo on docs (id) where state = 0;
create index if not exists docs_msg on docs (msg);
-- id = docs.id × 64 + 조각 번호.
create table if not exists parts (
  id integer primary key,
  body text not null
);
create virtual table if not exists parts_fts using fts5(g, content='', contentless_delete=1, detail=none, tokenize='ascii');

-- 하루 쓴 줄·찾은 횟수(UTC 날짜 = Cloudflare가 무료 한도를 새로 세는 때).
create table if not exists days (
  day text primary key,
  written integer not null default 0,
  searches integer not null default 0
);
