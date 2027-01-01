// 형광펜·댓글 AI 도구 DB 시험 둘(mcp-marks-db·mcp-marks-study-db)이 함께 쓰는 바탕: 댓글·형광펜·연결 표와 쓰기 입구를 저장소 migration 원문으로 세운다. 모두 가짜 자료.
import {WS_A,WS_B} from './basket4-fixture.mjs';
import {F,last,cut,part} from './mcp-life-db-base.mjs';
const version='20270211000000',OUTFIT='20270201001000_mcp_outfit_add.sql',HL='20261108070000_news_highlights.sql';
export const NOTE=F(60),OTHER=F(61),THEIRS=F(62),LOCKED=F(63),GONE=F(64),FOLDER=F(65);
const add=(f,c)=>`alter table public.app_news_highlights drop constraint if exists ${c}; ${cut(f,`alter table public.app_news_highlights add constraint ${c}`,';')}`;
// 댓글·형광펜 표는 그 migration들의 원문(표·색인·RLS·칸 권한·정책)으로 세운다. 연결 표는 옮기기만 보는 작은 모양.
export const before=`
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_tool_check; ${cut(OUTFIT,'alter table public.app_mcp_write_log add constraint app_mcp_write_log_tool_check',';')}
  alter table public.app_mcp_write_log drop constraint app_mcp_write_log_kind_check; ${cut(OUTFIT,'alter table public.app_mcp_write_log add constraint app_mcp_write_log_kind_check',';')}
  ${[['private.app_mcp_write_ext_tools','()'],['private.app_mcp_write_ext','(text, jsonb)'],['public.app_mcp_write','(text, jsonb)'],['private.app_mcp_write_gate','(text)'],['public.app_mcp_write_undo_ext','(uuid)']].map(a=>last(...a,version)).join('\n')}
  ${part('20261125030000_memos.sql','create table public.app_memos (','-- 옛 노트 댓글을 새 표로')}
  ${part(HL,'create table public.app_news_highlights (','-- 사후 확인')}
  ${add('20261125010000_news_highlights_brief.sql','app_news_highlights_type_check')}
  alter table public.app_news_highlights add column mark_kind text, add column mark_color text, add column source_part text, add column mark_style text;
  ${add('20261208170000_news_highlights_eight_colors.sql','app_news_highlights_mark_check')} ${add('20270206000000_news_highlights_underline.sql','app_news_highlights_style_check')}
  grant insert (mark_kind, mark_color, source_part, mark_style), update (mark_color, mark_style) on table public.app_news_highlights to authenticated;
  create table public.app_record_ties(id uuid primary key default gen_random_uuid(), workspace_id uuid not null, a_type text, a_ref text, b_type text, b_ref text);
  grant select on public.app_record_ties to authenticated;
  create function public.app_tie_move(p_type text, p_from uuid, p_to uuid) returns jsonb language plpgsql security definer set search_path = '' as $$ begin
    update public.app_record_ties t set a_ref = p_to::text where t.a_type = p_type and t.a_ref = p_from::text; return '{}'::jsonb; end $$;
  insert into supabase_migrations.schema_migrations(version,name) values ('20270201001000','mcp_outfit_add'),('20270206000000','news_highlights_underline');
  insert into public.app_note_folders(id, workspace_id, name) values ('${FOLDER}','${WS_A}','잠근 폴더');
  insert into public.app_notes(id, workspace_id, title, raw_text, metadata, deleted_at) values ('${NOTE}','${WS_A}','가상 공부','물을 준다. 잎을 본다. 뿌리를 본다.','{}',null),('${OTHER}','${WS_A}','다른 노트','물을 준다.','{}',null),
    ('${THEIRS}','${WS_B}','남의 노트','물을 준다.','{}',null),('${LOCKED}','${WS_A}','잠긴 노트','물','{"folder_id":"${FOLDER}"}',null),('${GONE}','${WS_A}','지운 노트','물','{}',now());`;
