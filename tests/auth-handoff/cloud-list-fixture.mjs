// 드라이브 폴더 목록 DB 시험(cloud-list-fast-db · cloud-folder-sums-db)이 함께 쓰는 가짜 표·가짜 자료. 모두 만든 값이다(실제 파일·폴더·계정 이름 없음).
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
export const WS_A='10000000-0000-4000-8000-000000000001',WS_B='10000000-0000-4000-8000-000000000002',WS_C='10000000-0000-4000-8000-000000000003';
export const OWNER='20000000-0000-4000-8000-000000000001',STRANGER='20000000-0000-4000-8000-000000000002',TWO='20000000-0000-4000-8000-000000000003',NOBODY='20000000-0000-4000-8000-000000000009';
const oldList=(await read('supabase/migrations/20261102160000_cloud_files_index.sql')).match(/create function public\.app_cloud_list\([\s\S]*?\$\$;/)[0];
// 표·정책·색인은 운영 migration과 같은 칸·같은 조건(20261102160000 · 20261104120000 · 20261219060000 · 20261219210000 · 20261220070100)의 필요한 부분만.
export const fixture=`
 create role anon;create role authenticated;create role service_role bypassrls;create role supabase_read_only_user login bypassrls;grant pg_read_all_data to supabase_read_only_user;grant authenticated to postgres;grant service_role to postgres;
 create schema auth;create schema private;create schema supabase_migrations;
 create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into supabase_migrations.schema_migrations values('20261102160000','cloud_files_index',null);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.app_workspace_members(workspace_id uuid,user_id uuid,role text);
 insert into public.app_workspace_members values('${WS_A}','${OWNER}','owner'),('${WS_B}','${STRANGER}','owner'),('${WS_A}','${TWO}','owner'),('${WS_C}','${TWO}','owner');
 create function private.app_my_owner_workspaces() returns setof uuid language sql stable security definer set search_path='' as $$select workspace_id from public.app_workspace_members where user_id=(select auth.uid()) and role='owner'$$;
 revoke all on function private.app_my_owner_workspaces() from public;grant execute on function private.app_my_owner_workspaces() to authenticated,service_role;
 grant usage on schema auth,private to authenticated,service_role;
 create table public.app_cloud_items(workspace_id uuid not null,source text not null,item_id text not null,parent_id text,name text not null,is_folder boolean not null default false,mime text,size_bytes bigint,modified_at timestamptz,created_at timestamptz,hash text,trashed boolean not null default false,seen_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(workspace_id,source,item_id),
  constraint app_cloud_items_name_check check (char_length(name) between 1 and 400));
 create index app_cloud_items_parent_idx on public.app_cloud_items(workspace_id,source,parent_id);
 create index app_cloud_items_seen_idx on public.app_cloud_items(workspace_id,source,seen_at);
 create index app_cloud_items_big_idx on public.app_cloud_items(workspace_id,source,size_bytes desc nulls last) where not is_folder and not trashed;
 create index app_cloud_items_recent_idx on public.app_cloud_items(workspace_id,source,modified_at desc nulls last) where not is_folder and not trashed;
 create table public.app_cloud_stars(workspace_id uuid not null,source text not null,item_id text not null,created_at timestamptz not null default now(),primary key(workspace_id,source,item_id));
 create table public.app_documents(id uuid primary key,workspace_id uuid not null,file_id text,deleted_at timestamptz);
 create index app_documents_workspace_file_idx on public.app_documents(workspace_id,file_id) where file_id is not null;
 alter table public.app_cloud_items enable row level security;alter table public.app_cloud_stars enable row level security;alter table public.app_documents enable row level security;
 revoke all on public.app_cloud_items,public.app_cloud_stars,public.app_documents from public,anon,authenticated,service_role;
 create policy cloud_items_owner_read on public.app_cloud_items for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy cloud_stars_owner_read on public.app_cloud_stars for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy docs_owner on public.app_documents for select to authenticated using(workspace_id=any(array(select private.app_my_owner_workspaces())));
 create policy app_documents_trash_hidden on public.app_documents as restrictive for all to public using(deleted_at is null) with check(deleted_at is null);
 grant select on public.app_cloud_items,public.app_cloud_stars,public.app_documents to authenticated;
 grant select,insert,update,delete on public.app_cloud_items,public.app_cloud_stars to service_role;
 ${oldList}
 revoke all on function public.app_cloud_list(text,text) from public;grant execute on function public.app_cloud_list(text,text) to authenticated;`;

// ── 가짜 자료: 씨앗이 정해진 난수(같은 실행 = 같은 자료) ──
export function dice(seed){let s=seed>>>0;return n=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return Math.floor(s/4294967296*n);};}
const WORDS=['가짜','문서','사진','보고','Report','report','IMG','img','Scan','회의','ㄱ','Zeta','alpha','Ålpha','漢字','かな','🌿','_밑줄','a,b','(1)',"it's",'100%','a&b','x'];
const EXT=['jpg','JPG','jpeg','png','heic','HEIC','gif','pdf','PDF','hwp','hwpx','docx','xlsx','csv','pptx','txt','md','mp4','mov','mp3','zip','html','bin','','tar.gz','7z'];
const MIME=[null,null,'','application/octet-stream','image/jpeg','IMAGE/PNG','image/x-raw','video/mp4','audio/mpeg','text/plain','application/pdf','Application/PDF','application/vnd.google-apps.document','application/vnd.google-apps.folder','application/zip'];
function fakeName(roll){
 const parts=[];
 for(let k=1+roll(3);k>0;k--){
  const kind=roll(10);
  if(kind<4)parts.push(WORDS[roll(WORDS.length)]);
  else if(kind<8){const len=[1,1,2,3,4,6,8,14,19,20,21,27][roll(12)];let d='';for(let i=0;i<len;i++)d+=String(roll(i===0?4:10));parts.push(d);} // 숫자 뭉치(앞자리 0·20자리 안팎 포함)
  else if(kind<9)parts.push(String(roll(30)));
  else parts.push(['_','-',' ','.','  ','\u0001','(',')'][roll(8)]);
  if(roll(3)===0)parts.push([' ','_','-',''][roll(4)]);
 }
 const ext=EXT[roll(EXT.length)];
 return (parts.join('')||'x')+(ext?'.'+ext:'');
}
export function fakeRows(roll,{ws,source,parent,count,prefix}){
 const out=[];
 for(let i=0;i<count;i++){
  const folder=roll(12)===0,locked=!folder&&roll(40)===0;
  const base=Date.UTC(2026,0,1)+(roll(900)-300)*3600000*24,time=[null,new Date(base).toISOString(),new Date(base+roll(1000)).toISOString().replace('Z',String(roll(1000)).padStart(3,'0')+'Z'),'1969-12-31T23:59:59.5Z','2026-03-01T00:00:00Z'][roll(5)];
  out.push({workspace_id:ws,source,item_id:`${prefix}!${String(i).padStart(5,'0')}.${roll(1e6).toString(36)}`,parent_id:parent,name:roll(15)===0?'같은 이름.pdf':fakeName(roll),is_folder:folder,
   mime:locked?['',null][roll(2)]:folder?[null,'application/vnd.google-apps.folder'][roll(2)]:MIME[roll(MIME.length)],
   size_bytes:locked?[0,null][roll(2)]:folder?[null,roll(5000)][roll(2)]:[null,0,roll(100),roll(100),roll(9e9),1234][roll(6)],
   modified_at:time,hash:roll(3)===0?'qx:'+roll(1e9).toString(36):null,trashed:roll(25)===0});
 }
 return out;
}
