// GOALS-TAB: 준비 칸의 표(app_goals)는 허용된 파일 밖에서 이름이 나오면 안 된다(설계 docs/design/goals-tab.md 5절 '지킬 것' 2·3).
// 공유(app_collab_*)·함께 쓰기·주간 보고·하루 타임라인·사업 보고·결산·원장 자동 기록·서버 AI·전체 찾기·공용 휴지통·AI 연결이
// 읽는 길에 이 표가 들어가지 않게 하는 고정 장치다. 화면 스위치가 아니라 '읽는 곳이 없음'으로 지킨다.
// 화면 쪽은 app/goal-*.js·mjs와 그 시험만 부른다(아래 규칙). 다른 파일이 부르게 되면 여기에 까닭과 함께 한 줄을 더한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=new URL('../../',import.meta.url).pathname;
const STEM='20261226150000_goals_tab',MIGRATION='supabase/migrations/'+STEM+'.sql',BACKUP='supabase/functions/record-backup/model.mjs';
const ALLOWED=new Set([
 MIGRATION,
 ...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/'+STEM+'.'+k),
 'docs/migration-history.md','docs/design/goals-tab.md','docs/design/approved/goals-tab.md',
 'tests/auth-handoff/goals-tab-db.test.mjs','tests/security/goals-tab-isolation.test.mjs',
 // 내 기록 백업: '담지 않는 표' 목록에 까닭과 함께 이름만 적는다(읽지 않음).
 BACKUP,
]);
// 화면 쪽: 준비 칸 자료 모듈과 그 시험만(가짜 서버 흉내 포함).
const ALLOWED_RE=[/^app\/goal-[a-z0-9-]+\.(js|mjs)$/,/^tests\/goal-[a-z0-9-]+\.test\.mjs$/,/^tests\/app-e2e\/goal-[a-z0-9-]+\.spec\.mjs$/,/^tests\/app-e2e\/helpers\/goal-[a-z0-9-]+\.mjs$/];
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
const NAME=/\bapp_goals\b|app_goal_guard/;
test('the app_goals table is named only in the allowed files',()=>{
 const hits=files.filter(f=>!ALLOWED.has(f)&&!ALLOWED_RE.some(re=>re.test(f))&&NAME.test(text(f)));
 assert.deepEqual(hits,[],`준비 칸 표를 부르는 허용되지 않은 파일: ${hits.join(', ')}`);
});
test('no Edge function and no other migration (sharing, trash, search, ledger, weekly report, AI) names the table',()=>{
 const server=files.filter(f=>f.startsWith('supabase/')&&f!==MIGRATION&&f!==BACKUP);
 assert.ok(server.length>100);
 assert.deepEqual(server.filter(f=>NAME.test(text(f))),[]);
});
test('sharing has no goal kind: no migration adds it to the share kinds',()=>{
 const collab=files.filter(f=>f.startsWith('supabase/migrations/')&&/app_collab_share/.test(text(f)));
 assert.ok(collab.length>0);
 for(const f of collab)assert.doesNotMatch(text(f),/'goals?'/,f);
});
test('record backup lists the table as not backed, never as a category',async()=>{
 const M=await import('../../supabase/functions/record-backup/model.mjs');
 const listed=new Set(M.CATEGORIES.flatMap(c=>c.tables.map(t=>t.name)));
 assert.ok(M.NOT_BACKED.app_goals);assert.ok(!listed.has('app_goals'));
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
