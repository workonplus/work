// OCCASIONS: 경조사 칸의 표 셋(app_occasion_people·app_occasions·app_occasion_money)는 허용된 파일 밖에서 이름이 나오면 안 된다(설계 docs/design/occasions.md 5-2절).
// 공유(app_collab_*)·함께 쓰기·주간 보고·하루 타임라인·사업 보고·결산·원장 자동 기록·서버 AI·전체 찾기·공용 휴지통·AI 연결이
// 읽는 길에 이 표가 들어가지 않게 하는 고정 장치다. 화면 스위치가 아니라 '읽는 곳이 없음'으로 지킨다.
// 화면 쪽은 app/occasion-*.js·mjs와 그 시험만 부른다(아래 규칙). 다른 파일이 부르게 되면 여기에 까닭과 함께 한 줄을 더한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=new URL('../../',import.meta.url).pathname;
// 날짜 검사만 넓힌 뒤 단계(음력 한 번만, 이슈 #5215).
const LUNAR='20261229100000_occasion_lunar_once';
const STEM='20261226160000_occasions',MIGRATION='supabase/migrations/'+STEM+'.sql',BACKUP='supabase/functions/record-backup/model.mjs';
const ALLOWED=new Set([
 MIGRATION,
 ...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/'+STEM+'.'+k),
 'supabase/migrations/'+LUNAR+'.sql',...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/'+LUNAR+'.'+k),
 'docs/migration-history.md','docs/design/occasions.md','docs/design/approved/occasions.md',
 'tests/auth-handoff/occasions-db.test.mjs','tests/auth-handoff/occasion-lunar-once-db.test.mjs','tests/security/occasions-isolation.test.mjs',
 // 내 기록 백업: '담지 않는 표' 목록에 까닭과 함께 이름만 적는다(읽지 않음).
 BACKUP,
]);
// 화면 쪽: 경조사 칸 자료 모듈과 그 시험만(가짜 서버 흉내 포함).
const ALLOWED_RE=[/^app\/occasion-[a-z0-9-]+\.(js|mjs)$/,/^tests\/occasion-[a-z0-9-]+\.test\.mjs$/,/^tests\/app-e2e\/occasion-[a-z0-9-]+\.spec\.mjs$/,/^tests\/app-e2e\/helpers\/occasion-[a-z0-9-]+\.mjs$/];
const SKIP=new Set(['.git','node_modules','.claude']);
function walk(dir,out=[]){
 for(const n of readdirSync(dir)){
  if(SKIP.has(n))continue;
  const p=join(dir,n),s=lstatSync(p);
  if(s.isSymbolicLink())continue;
  if(s.isDirectory())walk(p,out);else if(s.size<2_000_000&&/\.(sql|md|mjs|js|ts|json|html|yml|yaml|gs|css|kt)$/.test(n))out.push(p);
 }
 return out;
}
const files=walk(root).map(p=>relative(root,p));
const text=f=>readFileSync(join(root,f),'utf8');
const NAME=/\bapp_occasions\b|app_occasion_(people|money|guard|clean)/;
test('the occasion tables are named only in the allowed files',()=>{
 const hits=files.filter(f=>!ALLOWED.has(f)&&!ALLOWED_RE.some(re=>re.test(f))&&NAME.test(text(f)));
 assert.deepEqual(hits,[],`경조사 칸 표를 부르는 허용되지 않은 파일: ${hits.join(', ')}`);
});
test('no Edge function and no other migration (sharing, trash, search, ledger, weekly report, AI) names the table',()=>{
 const server=files.filter(f=>f.startsWith('supabase/')&&f!==MIGRATION&&f!=='supabase/migrations/'+LUNAR+'.sql'&&f!==BACKUP);
 assert.ok(server.length>100);
 assert.deepEqual(server.filter(f=>NAME.test(text(f))),[]);
});
test('sharing has no occasion kind: no migration adds it to the share kinds',()=>{
 const collab=files.filter(f=>f.startsWith('supabase/migrations/')&&/app_collab_share/.test(text(f)));
 assert.ok(collab.length>0);
 for(const f of collab)assert.doesNotMatch(text(f),/'occasions?'/,f);
});
test('record backup lists the tables as not backed, never as a category',async()=>{
 const M=await import('../../supabase/functions/record-backup/model.mjs');
 const listed=new Set(M.CATEGORIES.flatMap(c=>c.tables.map(t=>t.name)));
 for(const t of ['app_occasion_people','app_occasions','app_occasion_money']){assert.ok(M.NOT_BACKED[t],t);assert.ok(!listed.has(t),t);}
});
test('the migration: no SECURITY DEFINER, no anon, PUBLIC or service_role grant, full_app only, removed with the workspace',()=>{
 const sql=text(MIGRATION).replace(/--.*$/gm,'');
 assert.doesNotMatch(sql,/security\s+definer/i);
 assert.doesNotMatch(sql,/grant[^;]*\bto\s+[^;]*\b(anon|public|service_role)\b/i);
 assert.equal((sql.match(/references public\.app_workspaces\(id\) on delete cascade/g)||[]).length,3);
 assert.equal((sql.match(/enable row level security/g)||[]).length,3);
 assert.doesNotMatch(sql,/app_collab_|app_trash_|app_day_lines|app_ledger|cron\./);
 assert.equal((sql.match(/app_my_feature_workspaces\('full_app'\)/g)||[]).length,3);
 assert.equal((sql.match(/app_workspace_has_feature\(workspace_id, 'full_app'\)/g)||[]).length,3);
 assert.doesNotMatch(sql,/alter table public\.app_operator_features|insert into public\.app_operator_features/);
});
test('the later step only swaps the date check: no privilege, policy, function, trigger, column or row change',()=>{
 const sql=text('supabase/migrations/'+LUNAR+'.sql').replace(/--.*$/gm,'');
 assert.deepEqual([...sql.matchAll(/^(alter table|create|drop|grant|revoke|update|delete|insert into)\b[^\n]*/gm)].map(m=>m[0].slice(0,60)),['alter table public.app_occasions drop constraint app_occasions','alter table public.app_occasions add constraint app_occasions','insert into supabase_migrations.schema_migrations (version, n'].map(x=>x.slice(0,60)));
});
test('no column can hold an account number, a phone number, an address, a birth date or pasted text; text columns are cleaned by the trigger',()=>{
 const sql=text(MIGRATION).replace(/--.*$/gm,'');
 const tables=[...sql.matchAll(/create table public\.(app_occasion\w*) \(([\s\S]*?)\n\);/g)];
 assert.equal(tables.length,3);
 for(const [,name,body] of tables){
  const cols=body.split('\n').map(l=>l.trim()).filter(l=>l&&!/^constraint\b/.test(l)&&!/^[a-z_ ]*\(/.test(l)).map(l=>l.split(/\s+/)[0]);
  assert.deepEqual(cols.filter(c=>/account|bank|phone|tel|address|birth|email|url|link|raw|paste/.test(c)),[],name);
 }
 for(const col of ['name','relation','place','memo'])assert.match(sql,new RegExp('new\\.'+col+' := (coalesce\\()?private\\.app_occasion_clean\\(new\\.'+col+'\\)'),col);
});
