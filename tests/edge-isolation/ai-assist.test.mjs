import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,rm,realpath,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

// Analyze and bundle the actual deployment artifact; never serve/run or deploy it.
test('real ai-assist graph checks/bundles with functions-only sources',{timeout:120000},async()=>{
 const isolated=await mkdtemp(join(tmpdir(),'ai-assist-isolation-'));
 try{
  const functions=join(isolated,'supabase','functions');await mkdir(dirname(functions),{recursive:true});
  await cp(new URL('../../supabase/functions',import.meta.url),functions,{recursive:true,verbatimSymlinks:true});
  const entry=join(functions,'ai-assist','index.ts');
  const run=args=>{const r=spawnSync(process.env.DENO_BIN||'deno',args,{cwd:isolated,encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return r.stdout;};
  const graph=JSON.parse(run(['info','--no-config','--json',entry])),local=[];
  for(const module of graph.modules){
   if(!module.specifier.startsWith('file:'))continue;
   const file=fileURLToPath(module.specifier),path=relative(functions,await realpath(file));
   assert.ok(path!=='..'&&!path.startsWith('..'+sep)&&!isAbsolute(path),'import outside deployment artifact');
   local.push(relative(functions,file).split(sep).join('/'));
  }
  // ORG-기록하나로 O-6: org-week-lines.ts를 지워 그것만 부르던 org-status-rows.ts(옛 현황 표 같은 줄 판정)도 배포 묶음에서 빠졌다.
  // Now 글 상세(now-detail.ts → 공용 _shared/now-detail-build.ts, P3b): 외국 글 원문 한 번 읽기에 공용 안전 GET(feed-fetch)·카탈로그 허용 호스트·본문 뽑기(outside-feed/parse)를 쓴다.
  // SEARCH-비슷한것찾기(S70-67): 찾기 풀이 ai-assist/find-expand.ts 하나 더.
  // READ-추천 ④: 관심 주제 후보 재료(now-detail.ts → ai-assist/read-recs-learn.ts) 하나 더.
  // WEEKLY-개인본대조 W-3: 원장 자동 기록이 개인본 줄을 나누려고 앱과 같은 사본(_shared/weekly-lines.mjs·weekly-form-profile.mjs)과 ledger-weekly.ts를 부른다.
  // 돌아보기 웹진(요청 4878): 요청 칸 검사 review-webzine-request.ts와 기사 글쓰기 review-themes.ts.
  // 입은 옷 사진 읽기(요청 5186번): wear-photo.ts 하나 더.
  // 말로 남기기 [다듬기](요청 5457): voice-polish.ts 하나 더.
  // 옷장 스타일: wardrobe-style.ts(고른 이유 검사 wardrobe-style-why.ts)와 옷차림 글 거르기 _shared/style-read.ts 셋 더.
  // STUDY-TAB: 공부 칸 study.ts와 받아쓰기 부르기 _shared/openai-transcribe.ts 둘 더.
  assert.deepEqual(local.sort(),['_shared/ai-daily-usage.mjs','_shared/ai-features.mjs','_shared/ai-model.ts','_shared/ai-prices.mjs','_shared/ai-user-cap.mjs','_shared/bot-wall.mjs','_shared/bounded-json.mjs','_shared/brand-folders.mjs','_shared/delegated-token-guard.mjs','_shared/feed-fetch.ts','_shared/file-rename-name.mjs','_shared/html-entities.ts','_shared/library-file-name.mjs','_shared/news-catalog.ts','_shared/news-url.ts','_shared/now-detail-build.ts','_shared/openai-responses.ts','_shared/openai-transcribe.ts','_shared/org-name-match.mjs','_shared/outside-catalog.ts','_shared/outside-tidy.ts','_shared/owner-role.mjs','_shared/read-rank.ts','_shared/reader-headers.ts','_shared/review-private.mjs','_shared/shared-article.ts','_shared/style-read.ts','_shared/url-title.mjs','_shared/web-cors.ts','_shared/weekly-form-profile.mjs','_shared/weekly-group-names.mjs','_shared/weekly-lines.mjs','ai-assist/business-area.ts','ai-assist/call-refill.ts','ai-assist/evidence.ts','ai-assist/file-name.ts','ai-assist/find-expand.ts','ai-assist/form-names.ts','ai-assist/handler.ts','ai-assist/home-day-picks.ts','ai-assist/hwp-convert.ts','ai-assist/index.ts','ai-assist/journal-draft.ts','ai-assist/journal-memorable.ts','ai-assist/ledger-auto.ts','ai-assist/ledger-candidates.ts','ai-assist/ledger-fix.ts','ai-assist/ledger-match.ts','ai-assist/ledger-weekly.ts','ai-assist/library-fill.ts','ai-assist/library-sort.ts','ai-assist/meal-parse.ts','ai-assist/meal-photo.ts','ai-assist/note-secret.ts','ai-assist/note-title.ts','ai-assist/now-detail.ts','ai-assist/org-now.ts','ai-assist/org-people-brief.ts','ai-assist/org-summary.ts','ai-assist/overlap.ts','ai-assist/owner-role.ts','ai-assist/read-recs-learn.ts','ai-assist/read-recs.ts','ai-assist/record-one-line.ts','ai-assist/report-group.ts','ai-assist/review-dates.ts','ai-assist/review-lanes.ts','ai-assist/review-report.ts','ai-assist/review-rules.ts','ai-assist/review-themes.ts','ai-assist/review-webzine-request.ts','ai-assist/schedule-titles.ts','ai-assist/share-draft.ts','ai-assist/study.ts','ai-assist/tg-raw.ts','ai-assist/todo-radar.ts','ai-assist/todo-recheck.ts','ai-assist/todo-rules.ts','ai-assist/voice-polish.ts','ai-assist/wardrobe-style-why.ts','ai-assist/wardrobe-style.ts','ai-assist/wear-photo.ts','ai-assist/web2-ask.ts','ai-assist/weekly-learn.ts','ai-assist/work-scope.ts','outside-feed/parse.ts']);
  run(['check','--no-config',entry]);const bundle=join(isolated,'ai-assist.bundle.js');run(['bundle','--no-config',entry,'--output',bundle]);assert.ok((await stat(bundle)).size>0);
 }finally{await rm(isolated,{recursive:true,force:true});}
});
