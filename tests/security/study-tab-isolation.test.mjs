// STUDY-TAB: 공부 칸의 표(app_study)는 허용된 파일 밖에서 이름이 나오면 안 된다(설계 docs/design/study-tab.md 4절).
// 공유(app_collab_*)·함께 쓰기·주간 보고·하루 타임라인·사업 보고·결산·원장 자동 기록·서버 AI·전체 찾기·공용 휴지통·AI 연결이
// 읽는 길에 이 표가 들어가지 않게 하는 고정 장치다. 화면 스위치가 아니라 '읽는 곳이 없음'으로 지킨다.
// 화면 쪽은 app/study-*.js·mjs와 그 시험만 부른다(아래 규칙). 다른 파일이 부르게 되면 여기에 까닭과 함께 한 줄을 더한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=new URL('../../',import.meta.url).pathname;
const STEM='20270131000000_study_tab',MIGRATION='supabase/migrations/'+STEM+'.sql',BACKUP='supabase/functions/record-backup/model.mjs',NCS='supabase/migrations/20270131004000_study_ncs.sql',PLANT='supabase/migrations/20270209000000_study_plant.sql',TELE='supabase/migrations/20270212000000_study_tele.sql';
const ALLOWED=new Set([
 MIGRATION,
 ...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/'+STEM+'.'+k),
 // 과목 이름 하나씩(ncs, plant)을 더 받는 뒤 migration과 그 짝.
 NCS,...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/20270131004000_study_ncs.'+k),'tests/auth-handoff/study-ncs-db.test.mjs',
 PLANT,...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/20270209000000_study_plant.'+k),'tests/auth-handoff/study-plant-db.test.mjs',
 TELE,...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/20270212000000_study_tele.'+k),'tests/auth-handoff/study-tele-db.test.mjs',
 'docs/migration-history.md','docs/design/study-tab.md','docs/design-decisions.md',
 'tests/auth-handoff/study-tab-db.test.mjs','tests/security/study-tab-isolation.test.mjs',
 // 내 기록 백업: '담지 않는 표' 목록에 까닭과 함께 이름만 적는다(읽지 않음).
 BACKUP,
]);
// 화면 쪽: 공부 칸 자료 모듈과 그 시험만(가짜 서버 흉내 포함).
const ALLOWED_RE=[/^app\/study-data\.js$/,/^tests\/study-[a-z0-9-]+\.test\.mjs$/,/^tests\/app-e2e\/study-[a-z0-9-]+\.spec\.mjs$/,/^tests\/app-e2e\/helpers\/study-[a-z0-9-]+\.mjs$/];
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
const NAME=/\bapp_study\b|app_study_guard/;
test('the app_study table is named only in the allowed files',()=>{
 const hits=files.filter(f=>!ALLOWED.has(f)&&!ALLOWED_RE.some(re=>re.test(f))&&NAME.test(text(f)));
 assert.deepEqual(hits,[],`공부 칸 표를 부르는 허용되지 않은 파일: ${hits.join(', ')}`);
});
test('no Edge function and no other migration (sharing, trash, search, ledger, weekly report, AI) names the table',()=>{
 const server=files.filter(f=>f.startsWith('supabase/')&&f!==MIGRATION&&f!==NCS&&f!==PLANT&&f!==TELE&&f!==BACKUP);
 assert.ok(server.length>100);
 assert.deepEqual(server.filter(f=>NAME.test(text(f))),[]);
});
test('sharing has no study kind: no migration adds it to the share kinds',()=>{
 const collab=files.filter(f=>f.startsWith('supabase/migrations/')&&/app_collab_share/.test(text(f)));
 assert.ok(collab.length>0);
 for(const f of collab)assert.doesNotMatch(text(f),/'study'/,f);
});
test('record backup lists the table as not backed, never as a category',async()=>{
 const M=await import('../../supabase/functions/record-backup/model.mjs');
 const listed=new Set(M.CATEGORIES.flatMap(c=>c.tables.map(t=>t.name)));
 assert.ok(M.NOT_BACKED.app_study);assert.ok(!listed.has('app_study'));
});
test('the migration: no SECURITY DEFINER, no anon, PUBLIC or service_role grant, full_app only, removed with the workspace',()=>{
 const sql=text(MIGRATION).replace(/--.*$/gm,'');
 assert.doesNotMatch(sql,/security\s+definer/i);
 assert.doesNotMatch(sql,/grant[^;]*\bto\s+[^;]*\b(anon|public|service_role)\b/i);
 assert.equal((sql.match(/references public\.app_workspaces\(id\) on delete cascade/g)||[]).length,1);
 assert.equal((sql.match(/enable row level security/g)||[]).length,1);
 assert.doesNotMatch(sql,/app_collab_|app_trash_|app_day_lines|app_ledger|cron\./);
 assert.equal((sql.match(/app_my_feature_workspaces\('full_app'\)/g)||[]).length,1);
 assert.equal((sql.match(/app_workspace_has_feature\(workspace_id, 'full_app'\)/g)||[]).length,1);
 assert.doesNotMatch(sql,/alter table public\.app_operator_features|insert into public\.app_operator_features/);
});
for(const file of [NCS,PLANT,TELE])test(`${file} changes one check only: no table, column, function, policy, grant or row change`,()=>{
 const sql=text(file).replace(/--.*$/gm,'').replace(/'[^']*'/g,'');
 assert.deepEqual([...sql.matchAll(/alter table [^;]*;/g)].map(m=>m[0].replace(/\s+/g,' ').slice(0,60)),['alter table public.app_study drop constraint app_study_key_c','alter table public.app_study add constraint app_study_key_ch']);
 assert.doesNotMatch(sql,/\b(grant|revoke|create|update public|delete from|insert into public)\b|security\s+definer/i);
});
