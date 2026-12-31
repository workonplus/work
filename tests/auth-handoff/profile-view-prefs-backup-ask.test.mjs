// Fresh local PostgreSQL only. No Supabase or production credentials. All data synthetic.
// 기록 받기 안내(20270207000000_profile_view_prefs_backup_ask, 이슈 5561): app_profiles_view_prefs_check의 record_backup이 날짜 둘(later·got)을 더 받는다.
// - 고치기 전 실패: later·got 저장이 23514(검사 위반)로 거절된다. 고친 뒤: 'YYYY-MM-DD' 글자만 받고, 다른 칸 규칙·한도 16000은 앞 판(photo_place) 그대로.
// - 권한 그대로: 프로필은 내 행만. 표 권한·정책 수 그대로. rollback은 날짜가 저장돼 있으면 멈추고, 없으면 앞 판 검사와 글자 그대로 같은 모양으로 돌아간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {trackPool,closePool} from './pg-close.mjs';
import {fixture,OWNER,STRANGER,WS_A,WS_B} from './basket4-fixture.mjs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {runMigrationPlan} from '../../scripts/ops/db-migration-run.mjs';
const version='20270207000000',name='profile_view_prefs_backup_ask',stem=version+'_'+name;
const read=path=>readFile(new URL('../../'+path,import.meta.url),'utf8');
const root=new URL('../../',import.meta.url).pathname;
const OUTSIDER='20000000-0000-4000-8000-000000000003';
for(const key of Object.keys(process.env))if(key.startsWith('PG'))delete process.env[key];

// 프로필 표·운영자 허용 표는 org_order 시험(profile-view-prefs-org-order.test.mjs)과 같은 합성 모양이다.
const profiles=`
  create role supabase_read_only_user login bypassrls;
  grant pg_read_all_data to supabase_read_only_user;
  grant authenticated to postgres;
  grant service_role to postgres;
  create function private.app_is_owner_profile(p_user uuid)
  returns boolean language sql stable security definer
  set search_path = pg_catalog, public
  as $$
    select exists (
      select 1
      from public.app_workspace_members subject
      join public.app_workspace_members owner
        on owner.workspace_id = subject.workspace_id
       and owner.role = 'owner'
       and owner.user_id = (select auth.uid())
      where subject.user_id = p_user
    )
  $$;
  revoke all on function private.app_is_owner_profile(uuid) from public, anon, authenticated;
  grant execute on function private.app_is_owner_profile(uuid) to authenticated, service_role;
  create table public.app_profiles(user_id uuid primary key,display_name text,job_title text,created_at timestamptz default now(),updated_at timestamptz default now());
  alter table public.app_profiles enable row level security;
  create policy task12a_owner_all on public.app_profiles for all to authenticated
    using (private.app_is_owner_profile(user_id)) with check (private.app_is_owner_profile(user_id));
  create policy task12a_profile_self_select on public.app_profiles for select to authenticated
    using (user_id = (select auth.uid()));
  revoke all on public.app_profiles from public, anon, authenticated;
  grant select, update on public.app_profiles to authenticated;
  insert into public.app_workspace_members values ('${WS_A}', '${OUTSIDER}', 'viewer');
  insert into public.app_profiles(user_id,display_name) values ('${OWNER}','소유자'),('${STRANGER}','남'),('${OUTSIDER}','다른 구성원');
  create table public.app_operator_features(workspace_id uuid not null, feature text not null);
  alter table public.app_operator_features enable row level security;
  revoke all on public.app_operator_features from public, anon, authenticated;
  insert into public.app_operator_features values ('${WS_A}','calls'),('${WS_B}','family');
  insert into supabase_migrations.schema_migrations(version,name) values('20261018112943','doc_categories_profile'),('20261022163000','profile_quick_links'),('20261023150000','profile_library_view');
`;
// 사회운동 글·뉴스 기사 표는 이 migration이 가리키는 칸(id·workspace_id)만 갖춘 합성 모양이다(운영과 같은 소유자 정책·화면 읽기 권한).
const items=`
  create table public.app_outside_posts(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade, title text not null default '합성 성명');
  create table public.app_news_items(id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.app_workspaces(id) on delete cascade, title text);
  alter table public.app_outside_posts enable row level security;
  alter table public.app_news_items enable row level security;
  revoke all on table public.app_outside_posts, public.app_news_items from public, anon, authenticated, service_role;
  grant select on table public.app_outside_posts, public.app_news_items to authenticated;
  grant select, insert, update, delete on table public.app_outside_posts, public.app_news_items to service_role;
  create policy outside_posts_owner_select on public.app_outside_posts for select to authenticated using (private.app_is_workspace_owner(workspace_id));
  create policy news_items_owner_all on public.app_news_items for all to authenticated
    using (private.app_is_workspace_owner(workspace_id)) with check (private.app_is_workspace_owner(workspace_id));
  revoke usage on schema private from service_role;`;
const ITEM_STEPS=`insert into supabase_migrations.schema_migrations(version,name) values ('20261031230000','outside_statements'),('20261101233000','news_clipping');`;

const EARLIER=['20261023180000_profile_view_prefs','20261027020000_profile_view_prefs_report_view','20261027040000_profile_view_prefs_theme10',
 '20261027070000_profile_view_prefs_theme_refresh','20261028020000_profile_view_prefs_menu_home','20261028090000_profile_view_prefs_photo_cols',
 '20261028100000_profile_view_prefs_diary_view','20261028150000_profile_view_prefs_diary_onedrive','20261026140000_diary_onedrive_db','20261028010000_onedrive_photo_index',
 '20261028220000_photo_menu_index','20261029010000_profile_view_prefs_split_screens','20261029103000_profile_view_prefs_quiet_weeks','20261029183000_profile_view_prefs_note_view',
 '20261030091000_profile_view_prefs_note_boards','20261030150000_photo_sort','20261029150000_photo_tags','20261030190000_profile_view_prefs_photo_hint','20261030230000_photo_sources','20261030233000_profile_view_prefs_org_tab','20261031010000_profile_view_prefs_tg_view','20261031030000_profile_view_prefs_split_more','20261031060000_profile_view_prefs_phone_folders','20261031235000_profile_view_prefs_album_view','20261102141000_profile_view_prefs_now_tab','20261102170000_profile_view_prefs_link_hidden','20261102190000_profile_view_prefs_ed_more','20261102213000_profile_view_prefs_phone_known','20261103160000_profile_view_prefs_files_cols','20261103190000_profile_view_prefs_photo_device','20261103200000_profile_view_prefs_report_period','20261104090000_profile_view_prefs_files_sources','20261104130000_profile_view_prefs_files_dest','20261104190000_profile_view_prefs_files_two','20261104201000_profile_view_prefs_note_sort','20261104221000_profile_view_prefs_photo_zoom'];
const ORG_ORDER='20261105131500_profile_view_prefs_org_order';

const NEWS_PREFS='20261106080000_feed_reads_news_prefs';
const FILES_LOOK='20261106200000_profile_view_prefs_files_look';
const RECENT_FOLDED='20261106233000_profile_view_prefs_recent_folded';
const FILES_PANES='20261107110000_profile_view_prefs_files_panes';
const BOX_SHUT='20261107130000_profile_view_prefs_box_shut';
const TREE_PINS='20261108030000_profile_view_prefs_files_tree_pins';
const FILES_LAST='20261108060000_profile_view_prefs_files_last';
const CATEGORY_ROLES='20261108080000_profile_view_prefs_category_roles';
const ORG_ROW_ORDER='20261109150000_profile_view_prefs_org_row_order';
const LIBRARY_TWO='20261109193000_profile_view_prefs_library_two';
const BIZ_WEEK_OPEN='20261110170000_profile_view_prefs_biz_week_open';
const NOTE_ZOOM='20261113110000_profile_view_prefs_note_zoom';
const RECORD_BACKUP='20261118100000_profile_view_prefs_record_backup';
const HOME_OFF='20261120230000_profile_view_prefs_home_off';
const NEWS_FONT5='20261123010000_profile_view_prefs_news_font5';
const DRIVE_IMPORT='20261124110000_profile_view_prefs_drive_import';
const FILES_SORT='20261124170000_profile_view_prefs_files_sort';
const NOTE_BLOCKS='20261125080000_profile_view_prefs_note_blocks';
const ROW_SIZE='20261125090000_profile_view_prefs_row_size'; // S70-49: #3030이 먼저 merge되어 note_list_sort가 그 뒤로 줄 섬
const NOTE_LIST_SORT='20261125100000_profile_view_prefs_note_list_sort';
const NOTE_COLS='20261125110000_profile_view_prefs_note_cols';
const READING_SPLIT='20261126063000_profile_view_prefs_reading_split'; // S70-58 #3124
const FILES_PREV_SHUT='20261126090000_profile_view_prefs_files_prev_shut'; // S70-72 #3138
const BRIEF_ROOM='20261126120000_profile_view_prefs_brief_room'; // S70-84
const NOTE_BOARD_BG='20261126220000_profile_view_prefs_note_board_bg'; // S71-50 — 이 migration이 그 뒤로 줄 섬
const BRIEF_LENS='20261128130100_profile_view_prefs_brief_lens'; // BRIEF-품질올리기
const SHARE_FOLDER='20261128190000_profile_view_prefs_share_folder'; // SHARE-노트로
const PICK_TONE='20261128230000_profile_view_prefs_pick_tone'; // VIEW-탭거르기통일
const NOTE_OPEN='20261130110000_profile_view_prefs_note_open'; // NOTE-펼침기억(#3400)
const THEME_EARTHY='20261130130000_profile_view_prefs_theme_earthy'; // THEME-흙빛·탭색
const REC_SIZE='20261201170100_profile_view_prefs_rec_size'; // READ-추천 ①
const SPLIT_SHUT='20261202020000_profile_view_prefs_split_shut'; // UI-칸접기
const PHOTO_BURST='20261205030000_profile_view_prefs_photo_burst'; // PHOTO-연속묶기
const FORGET_SHUT='20261208160000_profile_view_prefs_forget_shut'; // FORGET-두묶음
const ORG_EMPTY='20261211110000_profile_view_prefs_org_empty_group'; // NRI2 C-1
const PHONE_NEW='20261212145000_profile_view_prefs_phone_folders_new'; // PHOTO-빈폰폴더
const VOICE_STEP='20261212190000_profile_view_prefs_voice'; // REC-말로남기기
const ED_GRIPS='20261213110000_profile_view_prefs_ed_grips_off'; // EDGRIP2 — 이 migration이 그 뒤로 줄 섬
const RESURFACE='20261212170000_profile_view_prefs_resurface'; // READ-밑줄다시보기
const UPCOMING='20261214180000_profile_view_prefs_upcoming_done'; // FW112
const SIZE_LIMIT='20261217190000_profile_view_prefs_size_limit'; // FORGET
const SPLIT_LIFE='20261221150000_profile_view_prefs_split_life'; // 생활 두 칸
const FORGET_SEEN='20261221170000_profile_view_prefs_forget_seen'; // 잊지 말기 본 기록
const DAY_PLAN='20261226140000_profile_view_prefs_day_plan'; // 하루 준비
const PHOTO_ALIKE='20261227120000_profile_view_prefs_photo_alike'; // 비슷한 사진
const APP_ICON='20270109000000_profile_view_prefs_app_icon'; // 앱 아이콘
const VOICE_FAMILY='20270126000000_profile_view_prefs_voice_family'; // 말로 남기기 가족노트
const PHOTO_PLACE='20270127000000_profile_view_prefs_photo_place'; // 사진 달력 보기 — 이 migration이 그 뒤로 줄 섬

test('view prefs backup days: plan, dry-run, apply, own-row writes, CHECK and guarded rollback',{timeout:200000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'view-prefs-backup-ask-pg-')),sock=createServer();await new Promise(r=>sock.listen(0,'127.0.0.1',r));const port=sock.address().port;await new Promise(r=>sock.close(r));
 const password=randomBytes(24).toString('hex'),cluster=new EmbeddedPostgres({databaseDir:directory,user:'postgres',password,port,persistent:false,createPostgresUser:false,initdbFlags:['--encoding=UTF8','--locale=C'],postgresFlags:['-h','127.0.0.1','-c','log_statement=none','-c','log_min_error_statement=panic'],onLog:()=>{},onError:()=>{}});
 let pool;
 try{
  await cluster.initialise();await cluster.start();pool=trackPool(new pg.Pool({host:'127.0.0.1',port,user:'postgres',password,database:'postgres',ssl:false}));
  await pool.query(fixture);await pool.query(profiles);await pool.query(items);
  for(const f of EARLIER)await pool.query(await read('supabase/migrations/'+f+'.sql'));
  await pool.query(ITEM_STEPS);
  await pool.query(await read('supabase/migrations/'+ORG_ORDER+'.sql'));
  const migration=await read('supabase/migrations/'+stem+'.sql');
  const readOnly=async sql=>{const c=await pool.connect();try{await c.query('begin read only');await c.query('set local role supabase_read_only_user');const r=await c.query(sql);await c.query('commit');return r.rows;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
  const query=async(sql,options={})=>{if(options.readOnly)return readOnly(sql);const c=await pool.connect();try{const r=await c.query(sql);return Array.isArray(r)?[]:r.rows;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}};
  const plan=(mode,id)=>prepareMigration({mode,version,runId:id,root});
  const run=(mode,id)=>runMigrationPlan(plan(mode,id),query,{saveSnapshot:async()=>{}});
  async function as(role,sub,fn){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub||'']);await c.query('set local role '+role);const r=await fn(c);await c.query('commit');return r;}catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();}}
  const write=(sub,user,value)=>as('authenticated',sub,c=>c.query('update public.app_profiles set view_prefs=$1::jsonb where user_id=$2',[value===null?null:JSON.stringify(value),user]));
  const saved_=async user=>(await pool.query('select view_prefs from public.app_profiles where user_id=$1',[user])).rows[0].view_prefs;
  const checkDef=async()=>(await pool.query("select pg_get_constraintdef(oid) d from pg_constraint where conrelid='public.app_profiles'::regclass and conname='app_profiles_view_prefs_check'")).rows[0].d;
  const guardFails=async pattern=>{const c=await pool.connect();try{await assert.rejects(c.query(migration),pattern);await c.query('rollback');}finally{c.release();}};
  const [precheck,postcheck,snapshot,rollbackSQL,summary]=await Promise.all(['precheck.sql','postcheck.sql','snapshot.sql','rollback.sql','summary.md'].map(k=>read('docs/'+stem+'.'+k)));

  // 앞 판(files_prev_shut)까지 받던 예순네 칸(split_ratio.reading 포함)을 모두 담은 값(시험용 가짜 이름): 적용 뒤에도 통째로 받아야 한다.
  const ALL_OLD={theme:'lemon',split_ratio:{tasks:0.4,telegram:0.3,reports3:0.25,photos:0.3,noteboard:0.2,now:0.35,files:0.3,library:0.42,reading:0.4},home_cards:['quiet','todo'],diary_view:'list',photo_view:{filter:'star',cols:4,sort:'name_asc'},quiet_weeks:3,note_view:'board',note_boards:[{id:'b1a2b3c4',name:'보드'}],note_board:'b1a2b3c4',photo_hint:2,photo_sources:{onedrive:true,phone:false},org_tab:'table',tg_view:'room',phone_folders_off:['DCIM/Camera/'],album_view:'thumb',now_tab:'news',collect_hidden_on:'2026-11-01',link_hidden_on:'2026-11-01',ed_more:true,
   nav_collapsed:true,calendar_view:'week',home_quick_mode:'task',note_folder:'all',report_view:'calendar',menu_layout:{bar:['home','tasks'],rest:['notes']},photo_cols:4,photo_cols_wide:8,diary_onedrive:false,
   phone_folders_known:['0123abcd'],col_widths:{files:{name:240,day:90}},photo_sources_phone:{phone:true,onedrive:false},photo_sources_pc:{onedrive:true,gdrive:false},photo_level:'month',report_period:{mode:'range',from:'2026-10-01',to:'2026-10-31'},files_sources:{app:{od:true,gd:false},pc:{gd:true}},files_dest_recent:[{source:'gd',id:'gdFolder1',name:'가짜 업무 공간'}],files_two:{pc:{fold:true}},note_sort:'manual',photo_zoom:{app:'day',pc:'year'},
   org_order:{groups:[{name:'가묶음',orgs:['가짜노조']}],hidden:['옛 가짜 조직']},report_calendar:'가짜 업무 달력',news_tab:'media',news_font:'l',
   files_look:{app:{narrow:'grid'},pc:{wide:'big'}},recent_folded:['files'],files_panes:{app:['od','ph'],pc:['pc','gd']},box_shut:{pc:{files:['od']}},
   files_tree:{app:{fold:true},pc:{wide:false}},files_pins:['od:F1','gd:x'],files_last:[{od:'F1'},{gd:'x'}],category_roles:{weekly_team:'가짜보고›팀 판'},org_row_order:'desc',library_two:true,biz_week_open:{pc:false,app:true},note_zoom:110,row_size:'l',record_backup:{auto:true,intro:false},home_off:['suggests'],drive_import_folder:'1FakeDriveFolder_Id-01',files_sort:{key:'modified',dir:'desc'},note_blocks:true,note_list_sort:{key:'title',dir:'asc'},note_cols:['folder','made'],files_prev_shut:true,brief_sort:{key:'name',dir:'desc'}};
  ALL_OLD.split_ratio.brief=0.4;
  ALL_OLD.note_board_bg={b1a2b3c4:'sand'};
  ALL_OLD.brief_lens='가짜 관점 글';
  ALL_OLD.share_folder='0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  ALL_OLD.pick_tone='sage';
  ALL_OLD.note_open={tree:['0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d']};
  ALL_OLD.rec_size=12;
  ALL_OLD.split_shut=['brief'];
  ALL_OLD.photo_view={filter:'star',cols:4,sort:'name_asc',burst:false};
  ALL_OLD.forget_shut=['family'];
  ALL_OLD.phone_folders_new=['DCIM/여름/'];
  ALL_OLD.resurface={seen:{'2026-12-12':['ab12cd34']},skip:['cd34ef56']};
  ALL_OLD.voice_dest='work';
  ALL_OLD.voice_auto=true;
  ALL_OLD.ed_grips_off=['left'];
  await t.test('guard: stops without changes until the photo_place step is recorded',async()=>{
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NEWS_PREFS+'.sql'));
   await pool.query(await read('supabase/migrations/'+FILES_LOOK+'.sql'));
   await pool.query(await read('supabase/migrations/'+RECENT_FOLDED+'.sql'));
   await pool.query(await read('supabase/migrations/'+FILES_PANES+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+BOX_SHUT+'.sql'));
   await pool.query(await read('supabase/migrations/'+TREE_PINS+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+FILES_LAST+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+CATEGORY_ROLES+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+ORG_ROW_ORDER+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+LIBRARY_TWO+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+BIZ_WEEK_OPEN+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_ZOOM+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+RECORD_BACKUP+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+HOME_OFF+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NEWS_FONT5+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+DRIVE_IMPORT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+FILES_SORT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_BLOCKS+'.sql'));
   await pool.query(await read('supabase/migrations/'+ROW_SIZE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_LIST_SORT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_COLS+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+READING_SPLIT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+FILES_PREV_SHUT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+BRIEF_ROOM+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_BOARD_BG+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+BRIEF_LENS+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+SHARE_FOLDER+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+PICK_TONE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+NOTE_OPEN+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+THEME_EARTHY+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+REC_SIZE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+SPLIT_SHUT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+PHOTO_BURST+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+FORGET_SHUT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+ORG_EMPTY+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+PHONE_NEW+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+RESURFACE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+VOICE_STEP+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+ED_GRIPS+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+UPCOMING+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+SIZE_LIMIT+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+SPLIT_LIFE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+FORGET_SEEN+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+DAY_PLAN+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+PHOTO_ALIKE+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+APP_ICON+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+VOICE_FAMILY+'.sql'));
   await guardFails(/PROFILE_VIEW_PREFS_BACKUP_ASK_PREREQUISITE_CHANGED/);
   await pool.query(await read('supabase/migrations/'+PHOTO_PLACE+'.sql'));
  });
  ALL_OLD.upcoming_done=['o:ab12cd34:2026-12-17'];
  ALL_OLD.split_ratio={...ALL_OLD.split_ratio,plants:0.38};ALL_OLD.split_shut=['wardrobe'];
  ALL_OLD.forget_seen={at:'2026-12-21T01:02:03.456Z',keys:['ab12cd34:2026-12-22']};
  const prevDef=await checkDef();
  const before=(await pool.query(snapshot)).rows;let beforeCheck=(await pool.query(precheck)).rows;
  ALL_OLD.photo_view={filter:'alike',cols:4,sort:'name_asc',burst:false,cal:'place'};
  ALL_OLD.record_backup={auto:true,intro:true};
  ALL_OLD.app_icon={face:'04',bg:'own'};
  ALL_OLD.voice_dest='family';
  const DAYS={record_backup:{auto:false,intro:true,later:'2027-01-02',got:'2027-01-03'}};

  await t.test('before apply: record_backup.later and got are refused; every older key is accepted',async()=>{
   const v=Object.fromEntries(beforeCheck.map(r=>[r.item,r.value]));
   assert.equal(v['prerequisite recorded'],'예');assert.equal(v['new migration absent'],'예');
   assert.equal(v['view prefs check with 16000 limit and photo calendar view and without backup days'],'예');assert.equal(v['backup days saved'],'0');
   await assert.rejects(write(OWNER,OWNER,DAYS),{code:'23514'});
   assert.equal((await write(OWNER,OWNER,ALL_OLD)).rowCount,1);
   assert.deepEqual((await pool.query(precheck)).rows,beforeCheck,'a value without the new key changes no precheck item');
   beforeCheck=(await pool.query(precheck)).rows;
  });
  await t.test('plan accepts the migration and its companion files; summary has three lines',()=>{
   const p=plan('apply','9980');assert.ok(p&&!p.rejected,JSON.stringify(p).slice(0,300));
   assert.ok(plan('rollback','9981'));
   assert.equal(summary.trim().split('\n').length,3);
  });
  await t.test('dry-run leaves schema, rows and history unchanged',async()=>{
   const dry=await run('dry-run','9982');assert.equal(dry.ok,true,dry.summary);
   assert.deepEqual((await pool.query(snapshot)).rows,before);assert.deepEqual((await pool.query(precheck)).rows,beforeCheck);
  });
  await t.test('apply passes postcheck; grants, policies and rows unchanged; only the record_backup rule changes',async()=>{
   const apply=await run('apply','9983');assert.equal(apply.ok,true,apply.summary);
   assert.ok((await pool.query(postcheck)).rows.filter(r=>/^(예|아니오)$/.test(r.value)).every(r=>r.value==='예'));
   assert.equal((await pool.query("select relacl::text acl from pg_class where oid='public.app_profiles'::regclass")).rows[0].acl.match(/authenticated=[a-z]*/)[0],'authenticated=rw');
   assert.equal((await pool.query("select count(*)::int n from pg_policy where polrelid='public.app_profiles'::regclass")).rows[0].n,2);
   assert.deepEqual(await saved_(OWNER),ALL_OLD,'existing row untouched');
   // 검사 원문 비교: 앞 판(photo_place) 검사 글에서 record_backup 규칙 한 덩어리만 바뀐 것과 같다(주석 빼고).
   const block=sql=>{const from=sql.indexOf('  add constraint app_profiles_view_prefs_check check (');return sql.slice(from,sql.indexOf('\n  );',from)).split('\n').filter(l=>!/^\s*--/.test(l)).join('\n');};
   const prevBlock=block(await read('supabase/migrations/'+PHOTO_PLACE+'.sql')),mine=block(migration);
   const rule=/when not \(view_prefs \? 'record_backup'\) then true[\s\S]*? end(?=\n)/;
   assert.match(mine,rule);assert.equal(mine.replace(rule,'')===prevBlock.replace(rule,''),true,'every other rule is kept word for word');
   assert.equal(mine.match(rule)[0].split('\n').length,5);assert.equal(block(rollbackSQL),prevBlock,'the rollback carries the previous check word for word');
  });
  await t.test('after apply: the owner saves the days next to every older key; other rows, outsiders and anon cannot',async()=>{
   for(const record_backup of [{later:'2027-01-02'},{got:'2027-01-03'},{auto:true,later:'2027-01-02'},DAYS.record_backup,{auto:true,intro:false},{}])assert.equal((await write(OWNER,OWNER,{...ALL_OLD,record_backup})).rowCount,1,JSON.stringify(record_backup));
   for(const voice_dest of ['note','family','work'])assert.equal((await write(OWNER,OWNER,{...ALL_OLD,voice_dest,...DAYS})).rowCount,1,voice_dest);
   assert.equal((await write(OWNER,STRANGER,DAYS)).rowCount,0,'another profile row is not writable');
   assert.equal((await write(OUTSIDER,OUTSIDER,DAYS)).rowCount,0,'a non-owner member cannot write even the own row');
   await assert.rejects(as('anon','',c=>c.query('select view_prefs from public.app_profiles limit 1')),{code:'42501'});
  });
  await t.test('the CHECK refuses other values and every shape it refused before',async()=>{
   for(const day of ['2027-1-2','2027-01-02T00:00:00Z','오늘','',1,true,null,['2027-01-02'],{a:1}])for(const key of ['later','got'])await assert.rejects(write(OWNER,OWNER,{record_backup:{[key]:day}}),{code:'23514'},key+JSON.stringify(day));
   for(const record_backup of [{auto:'2027-01-02'},{intro:1},{auto:null},{seen:'2027-01-02'},[],'x'])await assert.rejects(write(OWNER,OWNER,{record_backup}),{code:'23514'},JSON.stringify(record_backup));
   for(const v of [{photo_view:{filter:'similar'}},{photo_view:{lat:1}},{photo_view:{cal:'map'}},{photo_view:[]},{split_ratio:{closet:0.3}},{app_icon:{face:'07',bg:'own'}},{voice_dest:'diary'},{theme:'dark'},{extra:'x'},[],'x'])
    await assert.rejects(write(OWNER,OWNER,v),{code:'23514'},JSON.stringify(v));
   const tooBig={phone_folders_off:Array.from({length:80},(_,i)=>'DCIM/'+String(i).padStart(2,'0')+'가'.repeat(70)+'/')};
   await assert.rejects(write(OWNER,OWNER,tooBig),{code:'23514'},'the 16000-byte limit stays');
  });
  await t.test('rollback refuses while a day is saved, then restores the previous check word for word; re-apply works',async()=>{
   await write(OWNER,OWNER,DAYS);
   const c=await pool.connect();try{await assert.rejects(c.query(rollbackSQL),/ROLLBACK_BLOCKED: backup days saved/);await c.query('rollback');}finally{c.release();}
   assert.deepEqual(await saved_(OWNER),DAYS);
   await write(OWNER,OWNER,ALL_OLD);await pool.query(rollbackSQL);
   assert.equal(await checkDef(),prevDef);assert.deepEqual((await pool.query(snapshot)).rows,before);
   await assert.rejects(write(OWNER,OWNER,DAYS),{code:'23514'});assert.deepEqual(await saved_(OWNER),ALL_OLD);
   assert.equal((await write(OWNER,OWNER,ALL_OLD)).rowCount,1,'the photo calendar view stays allowed after the rollback');
   const again=await run('apply','9985');assert.equal(again.ok,true,again.summary);
  });
 }finally{
  await closePool(pool);await cluster.stop().catch(()=>{});
 }
});
