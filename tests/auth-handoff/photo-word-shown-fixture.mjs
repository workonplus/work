// 사람 DB 시험(photo-people-moved·snooze)의 앞 단계: 찾는 말 표와, 먼저 적용되는 20270217000000_photo_words_shown이 만드는 함수·기록 한 줄.
// 함수는 이름·인자·권한이 같고 규칙은 앞의 둘(옛 인식기 말, 점수가 아주 낮은 말)만 담은 짧은 것이다. 빼는 낱말 목록까지의 규칙은 그 migration의 시험이 지키고, 여기서는 사람 찾기가 이 함수를 거치는지만 본다.
export const WORD_SHOWN=`
  create table public.app_photo_words(workspace_id uuid,source text,item_key text,word_key text,origin text not null default 'auto',label text,score real,hidden_at timestamptz);alter table public.app_photo_words enable row level security;
  create function public.app_photo_word_shown(w public.app_photo_words) returns boolean language sql immutable security invoker as
   $$ select w.origin='me' or not coalesce(w.label like 'mlkit:%' or (w.label like 'clip:%' and w.score<0.01),false) $$;
  revoke all on function public.app_photo_word_shown(public.app_photo_words) from public,anon,authenticated,service_role;
  grant execute on function public.app_photo_word_shown(public.app_photo_words) to authenticated;`;
export const WORD_SHOWN_APPLIED="insert into supabase_migrations.schema_migrations(version,name) values ('20270217000000','photo_words_shown');";
