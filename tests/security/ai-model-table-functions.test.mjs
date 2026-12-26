import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// AI-모델6luna 나머지: 설정 표(app_ai_workspace_settings)의 모델을 따르는 Edge 6개가 새 모델(gpt-6-luna)에서도
// 빈 답 없이 동작하도록 요청 몸통에 생각 수준을 붙이고, 생각 토큰만큼 출력 상한에 여유를 두며, incomplete 답을 실패로 다룬다.
const ROOT=fileURLToPath(new URL('../../supabase/functions/',import.meta.url));
const FUNCTIONS=['library-files','meeting-ai-ingest','document-ai-index','meeting-ai-draft','page-ai-draft'];  // team-ai는 SEC-정리묶음(2026-10-30)에서 원본 삭제
const src=fn=>readFileSync(ROOT+fn+'/index.ts','utf8');
const {outputText}=await import('../../supabase/functions/_shared/openai-responses.ts');
const {withReasoning,AI_REASONING_TOKEN_HEADROOM}=await import('../../supabase/functions/_shared/ai-model.ts');

test('다섯 함수 모두 OpenAI 요청 몸통을 withReasoning으로 보낸다(직접 JSON.stringify(body) 없음)',()=>{
  for(const fn of FUNCTIONS){
    const t=src(fn);
    assert.match(t,/JSON\.stringify\(withReasoning\(/,fn);
    assert.doesNotMatch(t,/body:JSON\.stringify\(body\)/,fn);
  }
});

test('다섯 함수 모두 공용 outputText를 쓰고 자체 outputText를 두지 않는다',()=>{
  for(const fn of FUNCTIONS){
    const t=src(fn);
    assert.match(t,/import \{ outputText \} from '\.\.\/_shared\/openai-responses\.ts'/,fn);
    assert.doesNotMatch(t,/function outputText/,fn);
  }
});

test('모든 max_output_tokens에 생각 토큰 여유가 더해진다',()=>{
  for(const fn of FUNCTIONS){
    const t=src(fn);
    const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+110));
    // S49-2: 회의 초안 요청 몸통은 _shared/meeting-draft-prompt.mjs meetingDraftRequest 한 곳(여유는 headroom으로 받음).
    if(fn==='meeting-ai-draft'){assert.equal(at.length,0,fn);assert.match(t,/meetingDraftRequest\(\{[^}]*headroom:AI_REASONING_TOKEN_HEADROOM/,fn);continue}
    assert.ok(at.length>0,fn);
    for(const c of at)assert.match(c,/AI_REASONING_TOKEN_HEADROOM/,fn+' '+c);
  }
  const shared=readFileSync(ROOT+'_shared/meeting-draft-prompt.mjs','utf8');
  assert.match(shared,/max_output_tokens: Math\.min\(Number\(maxOutput \|\| 3000\), 3500\) \+ headroom/);
  // 서버 정리(meeting-transcribe, S49-2)도 같은 몸통·여유·생각 수준·공용 outputText를 쓴다.
  const server=src('meeting-transcribe');
  assert.match(server,/meetingDraftRequest\(\{[^}]*headroom: AI_REASONING_TOKEN_HEADROOM/);
  assert.match(server,/JSON\.stringify\(withReasoning\(body\)\)/);
  assert.match(server,/import \{ outputText \} from '\.\.\/_shared\/openai-responses\.ts'/);
  assert.match(server,/set\.default_model \|\| DEFAULT_AI_MODEL/);
  assert.ok(AI_REASONING_TOKEN_HEADROOM>=1000);
});

test('요청 몸통에 생각 수준(low)이 들어가고 부른 쪽이 정한 값은 그대로 둔다',()=>{
  assert.deepEqual(withReasoning({model:'gpt-6-luna'}).reasoning,{effort:'low'});
  assert.deepEqual(withReasoning({reasoning:{effort:'high'}}).reasoning,{effort:'high'});
});

test('status가 incomplete인 답은 부분 글이 있어도 null(실패)이다',()=>{
  const part={type:'message',content:[{type:'output_text',text:'{"title":"잘린'}]};
  assert.equal(outputText({status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[part]}),null);
  assert.equal(outputText({status:'incomplete',output:[]}),null);
  assert.equal(outputText({status:'completed',output:[{type:'reasoning'}]}),null);
  assert.equal(outputText({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"a":1}'}]}]}),'{"a":1}');
});

test('incomplete(null) 답을 성공으로 저장하지 않는다: 호출부가 null을 실패·대체 경로로 보낸다',()=>{
  // 본문 읽기 두 곳은 빈 값이면 던져서 문서를 error 상태로 둔다.
  assert.match(src('meeting-ai-ingest'),/const text=outputText\(d,256\*1024\);if\(!text\)throw/);
  assert.match(src('document-ai-index'),/const text=outputText\(r,256\*1024\);if\(!text\)throw/);
  // 요약·제목·JSON 답은 null을 빈 글자로 바꿔 파싱 실패 경로(기존 대체값 또는 오류)로 간다. JSON.parse(null)이 null을 성공처럼 돌려주지 못하게 한다.
  assert.match(src('library-files'),/JSON\.parse\(outputText\(r\)\?\?''\)/);
  assert.match(src('document-ai-index'),/JSON\.parse\(outputText\(r\)\?\?''\)/);
  assert.match(src('page-ai-draft'),/JSON\.parse\(outputText\(r\)\?\?''\)/);
  assert.match(src('meeting-ai-draft'),/const text=outputText\(r,256\*1024\);if\(!text\)throw new Error\('AI 응답이 중단되었습니다/);
  assert.throws(()=>JSON.parse(outputText({status:'incomplete',output:[]})??''));
});

// ai-assist·collector-feed는 설정 표가 아니라 공용 호출 모듈(callOpenAi)을 쓴다. 새 쓰임이 여유를 빠뜨리지 않게 길을 검사한다.
const AI_ASSIST_DIR=ROOT+'ai-assist/';
const read=p=>readFileSync(p,'utf8');

test('ai-assist: 모든 OpenAI 호출이 여유를 더하는 한 곳(자체 callOpenAi)을 지난다',()=>{
  const h=read(AI_ASSIST_DIR+'handler.ts');
  // 공용 호출을 직접 부르는 곳은 자체 callOpenAi 래퍼 하나뿐이다.
  assert.equal([...h.matchAll(/callSharedOpenAi\(/g)].length,1);
  const wrapper=h.slice(h.indexOf('async function callOpenAi('),h.indexOf('async function callOpenAi(')+1200);
  assert.match(wrapper,/limit \+ AI_REASONING_TOKEN_HEADROOM/);
  assert.match(wrapper,/deps\.log\("ai_incomplete"/);
  // 쓰임마다 max_output_tokens가 있는 호출은 모두 래퍼를 지난다(OPENAI_URL을 직접 fetch하는 곳이 없다).
  assert.doesNotMatch(h,/doFetch\(OPENAI_URL/);
  assert.doesNotMatch(h,/fetch\(OPENAI_URL/);
  const calls=[...h.matchAll(/max_output_tokens: [A-Z_]+/g)].length;
  const viaWrapper=[...h.matchAll(/await callOpenAi\(/g)].length;
  assert.equal(calls,30);assert.equal(viaWrapper,33);assert.match(h,/max_output_tokens: maxTokens,/);assert.match(h,/max_output_tokens: tokens,/); // 옷장 스타일 wardrobe_style(일주일에 한 번) 하나 더. 요청 #5186 wear_photo(입은 옷 사진) 하나 더. 돌아보기 보고서 review_report는 두 단계가 한 길(상한은 인자 tokens)로 부른다(요청 #4182). HAB-식사음주 meal_photo(식사 사진) 하나 더. S70-67 SEARCH-비슷한것찾기 find_expand(찾기 풀이) 하나 더. S70-29: journal_memorable_recheck(옛 소식 한 번 다시 판정) 하나를 지워 하나씩 줄었다. S62-27: next_week_sheet·pre_meeting_sheet 두 호출을 지워 둘씩 줄었다. ORG-기록하나로 O-6: org_week_lines(주별 조직보고 제안) 하나를 지워 하나씩 줄었다. WEEKLY-환류학습 weekly_draft·weekly_review는 한 래퍼(callWeeklyAi, 상한은 WL_*_OUTPUT_TOKENS 인자)로 하나 더, TODO-내일만 todo_recheck, ORG-주요인물 org_people_brief, JOURNAL-다음주준비 next_week_sheet, FEAT-1029묶음 ① ask_web2, FEAT-1029② pre_meeting_sheet, (FEAT-1029 ④ press_draft는 11/09 삭제), 빠짐32 share_draft, DESK-현황표 org_status_rows, ATT-이름고치기 file_name, TODO-이미함·환류 todo_rules_review, JOURNAL-오늘한일업무개인 work_scope, S49-13 journal_memorable, WEEKLY-메뉴짝짓기 org_week_lines 하나씩 더(WEEKLY-메뉴짝짓기 P7: org_summary·org_status_rows 둘 빠짐), HOME-하루채우기 home_day_picks 한 래퍼(callDayAi, 상한은 DAY_*_OUTPUT_TOKENS 인자) 하나 더, RECORD-한줄AI요약 record_one_line 하나 더, LIB-받는폴더나누기 library_sort 하나 더, NTK1 report_group 하나 더, ORGNOW ③ org_now 하나 더
  // ai-assist 폴더의 다른 파일이 OpenAI를 직접 부르지 않는다.
  for(const f of ['call-refill','ledger-auto','ledger-candidates','ledger-fix','library-fill','org-summary','overlap','schedule-titles','todo-radar','note-title','business-area','journal-draft','org-people-brief','share-draft','evidence','web2-ask','weekly-learn','org-status-rows','file-name','todo-rules','work-scope','home-day-picks','record-one-line','library-sort','find-expand','report-group','meal-photo','wear-photo','wardrobe-style','meal-parse','org-now','review-report']){
    assert.doesNotMatch(read(AI_ASSIST_DIR+f+'.ts'),/api\.openai\.com|max_output_tokens:/,f);
  }
});

test('collector-feed: 텔레그램 호출 상한에 생각 여유가 더해져 있다',()=>{
  const t=read(ROOT+'collector-feed/handler.ts');
  assert.match(t,/TG_MAX_OUTPUT_TOKENS = TG_LIMITS\.maxOutputTokens \+ AI_REASONING_TOKEN_HEADROOM/);
  // FAMILY-잊지말기: 가족 잊지 말기 뽑기도 같은 여유를 더한다.
  assert.match(t,/FAMILY_MAX_OUTPUT_TOKENS = FAMILY_LIMITS\.maxOutputTokens \+ AI_REASONING_TOKEN_HEADROOM/);
  const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+60));
  assert.ok(at.length>0);
  for(const c of at)assert.match(c,/TG_MAX_OUTPUT_TOKENS|FAMILY_MAX_OUTPUT_TOKENS/,c);
});

test('새 Edge 함수가 OpenAI를 부르면서 여유·공용 길을 빠뜨리지 못한다(전체 함수 폴더 검사)',async()=>{
  const {readdirSync,statSync,existsSync}=await import('node:fs');
  const known=new Set([...FUNCTIONS,'ai-assist','collector-feed','outside-feed','news-feed','meeting-transcribe','document-actions','plant-info']);  // plant-info: 아래 식물 정보 시험  // document-actions: 아래 브리핑 길 시험(BRIEF-브리핑룸)  // meeting-transcribe: 위 '여유' 시험에서 따로 본다(S49-2)
  const missing=[];
  for(const d of readdirSync(ROOT)){
    if(d.startsWith('_')||!statSync(ROOT+d).isDirectory()||known.has(d))continue;
    for(const f of readdirSync(ROOT+d)){
      if(!/\.(ts|mjs)$/.test(f))continue;
      if(/api\.openai\.com\/v1\/responses|max_output_tokens:/.test(read(ROOT+d+'/'+f)))missing.push(d+'/'+f);
    }
  }
  assert.deepEqual(missing,[],'OpenAI를 부르는 새 함수는 위 목록에 넣고 withReasoning·여유를 적용해야 한다');
});

test('plant-info: 공용 callOpenAi(생각 수준)만 쓰고 출력 상한에 생각 여유가 더해져 있다',()=>{
  const t=read(ROOT+'plant-info/handler.ts');
  assert.match(t,/from "\.\.\/_shared\/openai-responses\.ts"/);
  assert.equal([...t.matchAll(/callOpenAi\(/g)].length,1,'한 곳(ask)만 OpenAI를 부른다');
  const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+70));
  assert.equal(at.length,1);
  for(const c of at)assert.match(c,/MAX_OUTPUT_TOKENS \+ AI_REASONING_TOKEN_HEADROOM/,c);
  assert.doesNotMatch(t,/fetch\(OPENAI_URL/);
  for(const f of ['model.mjs','index.ts'])assert.doesNotMatch(read(ROOT+'plant-info/'+f),/api\.openai\.com|max_output_tokens:/,f);
});

test('news-feed: 공용 callOpenAi(생각 수준)만 쓰고 출력 상한에 생각 여유가 더해져 있다',()=>{
  const t=read(ROOT+'news-feed/handler.ts');
  assert.match(t,/callOpenAi\(/);
  const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+80));
  assert.equal(at.length,1);
  for(const c of at)assert.match(c,/\+ AI_REASONING_TOKEN_HEADROOM/,c);
  for(const f of ['page.ts','index.ts'])assert.doesNotMatch(read(ROOT+'news-feed/'+f),/api\.openai\.com|max_output_tokens:/,f);
});

test('outside-feed: 공용 callOpenAi(생각 수준)만 쓰고 모든 출력 상한에 생각 여유가 더해져 있다',()=>{
  const t=read(ROOT+'outside-feed/handler.ts');
  assert.match(t,/import \{ aiConfigFrom, callOpenAi, outputText, tokenCount, type Env, type Log \} from "\.\.\/_shared\/openai-responses\.ts"/);
  assert.equal([...t.matchAll(/await callOpenAi\(/g)].length,1,'한 곳(askAi)만 OpenAI를 부른다');
  const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+70));
  assert.equal(at.length,1);
  for(const c of at)assert.match(c,/maxOut \+ AI_REASONING_TOKEN_HEADROOM/,c);
  assert.doesNotMatch(t,/fetch\(OPENAI_URL/);
  for(const f of ['parse.ts','index.ts'])assert.doesNotMatch(read(ROOT+'outside-feed/'+f),/api\.openai\.com|max_output_tokens:/,f);
});

test('document-actions 브리핑 길(BRIEF-브리핑룸): 공용 callOpenAi(생각 수준)·공용 outputText만 쓰고 출력 상한에 생각 여유가 더해져 있다',()=>{
  const t=read(ROOT+'document-actions/brief.ts');
  assert.match(t,/import \{ aiConfigFrom, callOpenAi, estimateKrw, outputText, tokenCount \} from "\.\.\/_shared\/openai-responses\.ts"/);
  assert.doesNotMatch(t,/function outputText|JSON\.stringify\(body\)/);
  const at=[...t.matchAll(/max_output_tokens:/g)].map(m=>t.slice(m.index,m.index+80));
  assert.equal(at.length,1);
  for(const c of at)assert.match(c,/\+ AI_REASONING_TOKEN_HEADROOM/,c);
  for(const f of ['index.ts','brief-run.mjs','dev-inbox.ts','file-rename.ts','file-trash.ts'])assert.doesNotMatch(read(ROOT+'document-actions/'+f),/api\.openai\.com|max_output_tokens:/,f);
});
