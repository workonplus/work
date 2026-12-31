// MIND-TAB: 휴식 칸의 표(app_mind_*)는 허용된 파일 밖에서 이름이 나오면 안 된다(설계 docs/design/mind-tab.md 3-2절).
// 공유(app_collab_*)·함께 쓰기·주간보고·업무일지·사업 보고·결산·원장 자동 기록·서버 AI·전체 찾기·공개 노트·휴지통·AI 연결이
// 읽는 길에 이 표가 들어가지 않게 하는 고정 장치다. 화면 스위치가 아니라 '읽는 곳이 없음'으로 지킨다.
// 뒤 PR(화면)은 app/mind-*.js·mjs와 그 시험만 부른다(아래 규칙). 다른 파일이 부르게 되면 여기에 까닭과 함께 한 줄을 더한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,lstatSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=new URL('../../',import.meta.url).pathname;
const MIGRATION='supabase/migrations/20261226130000_mind_tab.sql',EDIT='supabase/migrations/20261229110000_mind_words_edit.sql',BACKUP='supabase/functions/record-backup/model.mjs';
const ALLOWED=new Set([
 MIGRATION,
 'docs/20261226130000_mind_tab.precheck.sql','docs/20261226130000_mind_tab.snapshot.sql','docs/20261226130000_mind_tab.postcheck.sql',
 // 오늘 마음 낱말·말해보기 예시 고치기(이슈 #5215): 같은 두 표의 글 모양 검사만 넓힌다.
 EDIT,...['precheck.sql','snapshot.sql','postcheck.sql','rollback.sql','summary.md'].map(k=>'docs/20261229110000_mind_words_edit.'+k),'tests/auth-handoff/mind-words-edit-db.test.mjs',
 'docs/20261226130000_mind_tab.rollback.sql','docs/20261226130000_mind_tab.summary.md',
 'docs/migration-history.md','docs/design/mind-tab.md','docs/design/approved/mind-tab.md','app/ARCHITECTURE.md',
 'tests/auth-handoff/mind-tab-db.test.mjs','tests/security/mind-tab-isolation.test.mjs',
 // 내 기록 백업(2026-12-25 사용자 결정): 본인 로그인으로 이 표를 읽어 본인 드라이브에만 담는다(종류 목록 한 줄, 기본 꺼짐). 시험: tests/security/record-backup.test.mjs MINDBAK.
 BACKUP,'tests/security/record-backup.test.mjs','docs/design/record-backup-coverage.md',
 // 받는 양 기준(이슈 #5560): 앱을 켤 때 묻는 곳의 이름 목록이라 표 이름만 있다. 표를 읽거나 쓰는 코드가 아니다.
 'tests/fixtures/egress-budget.json',
]);
// 화면 쪽: 휴식 자료 모듈과 그 시험만(가짜 서버 흉내 포함).
const ALLOWED_RE=[/^app\/mind-[a-z0-9-]+\.(js|mjs)$/,/^tests\/mind-[a-z0-9-]+\.test\.mjs$/,/^tests\/app-e2e\/mind-[a-z0-9-]+\.spec\.mjs$/,/^tests\/app-e2e\/helpers\/mind-[a-z0-9-]+\.mjs$/];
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
test('app_mind_ tables are named only in the allowed files',()=>{
 const hits=files.filter(f=>!ALLOWED.has(f)&&!ALLOWED_RE.some(re=>re.test(f))&&/app_mind_/.test(text(f)));
 assert.deepEqual(hits,[],`휴식 표를 부르는 허용되지 않은 파일: ${hits.join(', ')}`);
});
test('no Edge function and no other migration (sharing, trash, search, ledger, AI) names the tables',()=>{
 const server=files.filter(f=>f.startsWith('supabase/')&&f!==MIGRATION&&f!==EDIT&&f!==BACKUP);
 assert.ok(server.length>100);
 assert.deepEqual(server.filter(f=>/app_mind_/.test(text(f))),[]);
});
test('record backup is the only server reader: one category, off by default, full_app only; the reminder setting stays out',async()=>{
 const M=await import('../../supabase/functions/record-backup/model.mjs');
 const holders=M.CATEGORIES.filter(c=>c.tables.some(t=>/^app_mind_/.test(t.name)));
 assert.deepEqual(holders.map(c=>c.key),['mind']);
 assert.equal(holders[0].defaultOn,false);assert.equal(holders[0].feature,'full_app');
 assert.deepEqual(holders[0].tables.map(t=>[t.name,t.by]),[['app_mind_pauses','workspace'],['app_mind_controls','workspace'],['app_mind_moods','workspace'],['app_mind_texts','workspace']]);
 for(const t of holders[0].tables)assert.equal(M.NOT_BACKED[t.name],undefined,t.name);
 assert.ok(M.NOT_BACKED.app_mind_prefs);
});
test('the migration: no SECURITY DEFINER, no anon, PUBLIC or service_role grant, full_app only, removed with the workspace',()=>{
 const sql=text(MIGRATION).replace(/--.*$/gm,'');
 assert.doesNotMatch(sql,/security\s+definer/i);
 assert.doesNotMatch(sql,/grant[^;]*\bto\s+[^;]*\b(anon|public|service_role)\b/i);
 assert.equal((sql.match(/references public\.app_workspaces\(id\) on delete cascade/g)||[]).length,5);
 assert.equal((sql.match(/enable row level security/g)||[]).length,5);
 assert.doesNotMatch(sql,/app_collab_|app_trash_|deleted_at/);
 // 전체 기능 작업공간 전용: 정책 넷 모두 'full_app'을 묻고, 허용 키 목록은 건드리지 않는다.
 assert.equal((sql.match(/app_my_feature_workspaces\('full_app'\)/g)||[]).length,6);
 assert.equal((sql.match(/app_workspace_has_feature\(workspace_id, 'full_app'\)/g)||[]).length,5);
 assert.doesNotMatch(sql,/alter table public\.app_operator_features|insert into public\.app_operator_features/);
});
test('the edit migration only widens two checks: no table, policy, grant, function, trigger or row change',()=>{
 const sql=text(EDIT).replace(/--.*$/gm,'').replace(/do \$\$[\s\S]*?\$\$;/g,'').replace(/insert into supabase_migrations[\s\S]*?;/,'');
 assert.deepEqual([...sql.matchAll(/^(create|alter|drop|grant|revoke|insert|update|delete|truncate)[^\n(]*/gm)].map(m=>m[0].trim()),[
  'alter table public.app_mind_texts drop constraint app_mind_texts_shape_check;','alter table public.app_mind_texts add constraint app_mind_texts_shape_check check',
  'create unique index app_mind_texts_word_unique on public.app_mind_texts','alter table public.app_mind_moods drop constraint app_mind_moods_check;',
  'alter table public.app_mind_moods add constraint app_mind_moods_check check']);
});
test('two other screens show a day of it (MIND-한장; 돌아보기 그날, 2026-12-27 사용자 결정): the diary and the review day, through mind-day.js, without the received words or replies, never while locked',()=>{
 const readers=files.filter(f=>f.startsWith('app/')&&/\.m?js$/.test(f)&&/mind-(day|data)\.js/.test(text(f).replace(/^\s*\/\/.*$/gm,'')));
 assert.deepEqual(readers.sort(),['app/diary.js','app/mind-day.js','app/mind-remind.js','app/mind.js','app/review-day-data.js','app/review-day-open.js']);
 const data=text('app/mind-data.js'),day=data.slice(data.indexOf('export async function readMindDay'),data.indexOf('export const addRow'));
 assert.equal((day.match(/select=/g)||[]).length,3);
 for(const m of day.matchAll(/select=([a-z_,]+)/g))for(const col of m[1].split(','))assert.ok(['id','place','outcome','created_at','did','day','words','line'].includes(col),col);
 assert.match(text('app/mind-day.js'),/export function readLines\([^)]*\) \{\n  if \(mindShut\(\)\)/);
 // 돌아보기 그날: 전체 기능에서만 읽고, 원본 표를 직접 읽지 않으며, 잠기면 펼친 그날을 접는다.
 assert.match(text('app/review-day-data.js'),/after\('mind', async \(\) => \{ if \(!await fullApp\(rt\)\) return \[\];/);
 for(const f of ['app/review-day-data.js','app/review-day-open.js'])assert.doesNotMatch(text(f),/mind-data\.js|app_mind_/);
 assert.match(text('app/review-report.js'),/'kptu:feature-lock-changed', \(\) => \{ if \(window\.KPTUFeatureLock\?\.anyHidden\?\.\('diary'\)/);
 assert.match(text('app/diary.js'),/const mindSlotHtml = \(\) => \(linesAllowed\(\) \?/);
});
