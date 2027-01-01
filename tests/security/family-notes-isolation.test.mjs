// FAMILY-잊지말기: 가족 1명 '잊지 말기' 표(app_family_notes)는 허용된 파일 밖에서 이름이 나오면 안 된다.
// 원장 자동 기록·주간보고·업무일지·정리함 AI·전체 검색·업무 소식이 읽는 길에 이 표가 들어가지 않게 하는 고정 장치(docs/design/tg-personal.md 7절).
// 뒤 PR(서버 collector-feed 넣기, phone-push 알림, 화면 family-notes-data.js)이 허용 목록에 한 줄씩 더한다. 이번 DB PR에는 이 표를 부르는 앱·Edge 코드가 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
const root=new URL('../../',import.meta.url).pathname;
const ALLOWED=new Set([
 'supabase/migrations/20261105100000_family_notes.sql',
 'docs/20261105100000_family_notes.precheck.sql','docs/20261105100000_family_notes.snapshot.sql',
 'docs/20261105100000_family_notes.postcheck.sql','docs/20261105100000_family_notes.rollback.sql','docs/20261105100000_family_notes.summary.md',
 'docs/migration-history.md','docs/design/tg-personal.md',
 // MCP-Claude읽기 3판(D5): Claude 읽기 연결이 가족 영역 스위치(기본 꺼짐)·운영자 기능 family 뒤에서만 가족 줄을 읽는 DB 함수와 짝 파일·DB 시험.
 'supabase/migrations/20261127120000_mcp_claude_read_areas.sql','docs/20261127120000_mcp_claude_read_areas.precheck.sql',
 'docs/20261127120000_mcp_claude_read_areas.snapshot.sql','docs/20261127120000_mcp_claude_read_areas.postcheck.sql',
 'tests/auth-handoff/mcp-claude-read-areas-db.test.mjs',
 'tests/auth-handoff/family-notes-db.test.mjs','tests/security/family-notes-isolation.test.mjs',
 // 3단계(수집·서버): collector-feed가 뽑은 줄을 넣고(칸별 grant), 중복·최근 줄·가족 방 거름을 위해 읽는다. 시험 하나.
 'supabase/functions/collector-feed/handler.ts','tests/security/collector-feed-family.test.mjs',
 // S51-26 ⑩: 이미 뽑힌 줄의 주어 '상대' → 가족 이름 한 번 고치기 운영 SQL(커맨드센터가 이름을 넣어 실행, 건수만 출력).
 'docs/ops/family-subject-name.sql',
 // 4단계(화면·폰 알림): phone-push는 새 제안 수·시각만 읽고(내용 칸 없음), 화면은 데이터 모듈 하나만 부른다.
 'supabase/functions/phone-push/handler.ts','app/family-notes-data.js','tests/app-e2e/home-family.spec.mjs',
 // S51-26 FAMILY-노트로: 옛 [기억만] 줄을 노트로 한 번 옮기는 운영 SQL(커맨드센터가 실행, 건수만 출력).
 'docs/ops/family-kept-to-note.sql',
 // S52-20 HOME-잊지말기한목록: 정리함 한 목록에 가족 줄이 같은 줄로 보이는지 보는 화면 시험(지어낸 줄을 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/forget-one-list.spec.mjs',
 // S53-9 CAL-다른화면일정등록: 달력을 안 연 채 잊지 말기 가족 줄 [일정으로]를 보는 화면 시험(지어낸 줄을 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/event-create-elsewhere.spec.mjs',
 // FORGET-노트고르기: 잊지 말기 가족 줄 [노트]가 업무 줄과 같은 노트 창으로 열리는지 보는 화면 시험(지어낸 줄을 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/forget-note-pick.spec.mjs',
 // FORGET-노트작은창: 잊지 말기 [노트로] 작은 창(가족 줄 포함)을 보는 화면 시험(지어낸 줄을 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/forget-note-small.spec.mjs',
 // FORGET-노트새어나옴(#3816): 잊지 말기 ↔ 노트를 오가도 노트 쪽에 잊지 말기 줄이 남지 않는지 보는 화면 시험(지어낸 가족 줄을 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/forget-note-leak.spec.mjs',
 // FORGET-원문열기·뒤로가기(#2283): 잊지 말기 줄 원문 열기·뒤로가기 화면 시험(가족 표는 빈 목록 흉내만).
 'tests/app-e2e/forget-source-back.spec.mjs',
 // FORGET-업무노트(#3306): 잊지 말기 [업무 노트에 추가] 화면 시험(가족 표는 빈 목록 흉내만).
 'tests/app-e2e/forget-work-note.spec.mjs',
 // FORGET-두묶음(V89-HM2): 잊지 말기 업무·가족 두 묶음 화면 시험(지어낸 가족 줄 하나를 흉내 낸 서버로만 돌려줌).
 'tests/app-e2e/forget-two-groups.spec.mjs',
 'tests/app-e2e/forget-push-open.spec.mjs', // 잊지 말기 알림을 누르면 새 가족 제안이 보이는지(가짜 자료)
 // FORGETWORK(요청 4411): 업무 제안 줄이 없어져 줄 단추·줄 메뉴 화면 시험은 지어낸 가족 줄(흉내 낸 서버)로 본다.
 'tests/app-e2e/forget-btn-slim.spec.mjs','tests/app-e2e/helpers/row-menu-screens.mjs',
 'tests/app-e2e/forget-color-groups.spec.mjs', // V90-HM5(#3783): 가짜 서버 응답 흉내(시험 파일)
 'tests/app-e2e/date-prefill.spec.mjs', // 요청 #4814(글 속 날짜로 창 열기): 가짜 서버 응답 흉내(시험 파일)
 'tests/app-e2e/forget-family-clear.spec.mjs', // 이슈 5555(가족 묶음 [모두 삭제]): 가짜 서버 응답 흉내(시험 파일)
 'tests/app-e2e/forget-send-clears.spec.mjs', // #4919(잊지 말기 보낸 줄 빠짐): 가짜 서버 응답 흉내(시험 파일)
 // S62-12 NEWS-모두에게열기 ① DB: 뉴스방 함수 둘(DEFINER)이 가족 방을 거절하려고 방 표(source_ref 앞머리)가 있는지만 본다(내용 칸은 읽지 않음). DB 시험 하나.
 'supabase/migrations/20261115100000_news_for_all.sql','tests/auth-handoff/news-for-all-db.test.mjs',
 // 정한 방 기본 모으기(이슈 5430): 뉴스방이 될 수 없는 방 판정 함수가 위와 같은 방식으로 방 표가 있는지만 본다(내용 칸은 읽지 않음). 되돌리기는 앞 판 함수 원문.
 'supabase/migrations/20270120000000_news_rooms.sql','docs/20270120000000_news_rooms.rollback.sql','tests/auth-handoff/news-rooms-db.test.mjs',
 // FORGET-참고함: 가족 줄 상태 검사식에 noted(참고함) 한 값만 더하는 DB 변경과 그 짝 파일(행 개수·카탈로그만 읽음, 내용 칸은 읽지 않음).
 'supabase/migrations/20261129120000_forget_noted.sql','docs/20261129120000_forget_noted.precheck.sql','docs/20261129120000_forget_noted.snapshot.sql',
 'docs/20261129120000_forget_noted.postcheck.sql','docs/20261129120000_forget_noted.rollback.sql',
 // 요청 #3648 B2(2026-12-11 사용자 결정 '가족 기록 넣음, 기본 꺼짐'): 내 기록 백업이 본인 토큰으로 이 표를 읽어 본인 드라이브에만 담는다(종류 목록 한 줄).
 // 시험: tests/security/record-backup.test.mjs B2. 공유·업무 화면·AI 길은 여전히 이 표를 부르지 않는다(아래 시험).
 'supabase/functions/record-backup/model.mjs','tests/security/record-backup.test.mjs',
 // MCX 0·열기(요청 #4189, 2026-12-12 사용자 결정 "모든 곳 / 다 열어"): Claude 연결 설계 표(입력하는 곳 전수 12.2·13절)와,
 // 사용자 본인 Claude 연결이 운영자 기능 family·가족 영역 스위치 뒤에서 가족 줄 상태(status·decided_at)만 바꾸는 DB 함수와 짝 사전 확인(칸 이름만 봄).
 // 시험: tests/auth-handoff/mcp-claude-write-db.test.mjs MCX 절·tests/security/mcp-claude-open-all-migration.test.mjs(표 이름을 이어 붙여 씀). 공유·업무 화면·서버 AI 길은 여전히 부르지 않는다.
 // 옷장 관리법(요청 #4185): 화면 전용 되돌리기 함수(app_mcp_write_undo_ext)를 앞 판 원문 그대로 다시 만들며 옷 갈래만 더한다 — 가족 줄 갈래는 한 글자도 바뀌지 않는다(적용 전 원문 해시 확인).
 'supabase/migrations/20261229090000_cloth_care_mcp.sql','docs/20261229090000_cloth_care_mcp.rollback.sql',
 // 업무 자료에 바로 올리기(2026-12-29): 같은 되돌리기 함수를 앞 판 원문 그대로 다시 만들며 자료 갈래만 더한다(적용 전 원문 해시 확인).
 'supabase/migrations/20270110000000_mcp_library_add.sql','docs/20270110000000_mcp_library_add.rollback.sql',
 // 식사·식물 사진 기록(2026-12-29): 같은 되돌리기 함수를 앞 판 원문 그대로 다시 만들며 식사·식물 갈래만 더한다(적용 전 원문 해시 확인).
 'supabase/migrations/20270115000000_mcp_life_add.sql','docs/20270115000000_mcp_life_add.rollback.sql',
 // 식사 기록 고치기(2026-12-31): 같은 되돌리기 함수를 앞 판 원문 그대로 다시 만들며 식사 고침·휴지통 갈래만 더한다(적용 전 원문 해시 확인).
 'supabase/migrations/20270131006000_mcp_meal_edit.sql','docs/20270131006000_mcp_meal_edit.rollback.sql',
 // 입은 옷 사진 올리기(2026-12-31): 같은 되돌리기 함수를 앞 판 원문 그대로 다시 만들며 입은 옷 갈래만 더한다(적용 전 원문 해시 확인).
 'supabase/migrations/20270201001000_mcp_outfit_add.sql','docs/20270201001000_mcp_outfit_add.rollback.sql',
 // 형광펜·댓글(2027-01-01): 같은 되돌리기 함수를 앞 판 원문 그대로 다시 만들며 형광펜·댓글 갈래만 더한다(적용 전 원문 해시 확인).
 'supabase/migrations/20270211000000_mcp_marks.sql','docs/20270211000000_mcp_marks.rollback.sql',
 'docs/design/mcp-claude-write.md','supabase/migrations/20261212130000_mcp_claude_open_all.sql','docs/20261212130000_mcp_claude_open_all.precheck.sql',
 // RLS-주인확인한번 ①(2026-12-20): 이 표 정책 3개를 같은 뜻으로 다시 만드는 파일과 짝(정책 정의만 다룸, 줄은 읽지 않음).
 'supabase/migrations/20261220070000_rls_owner_once_main.sql','docs/20261220070000_rls_owner_once_main.precheck.sql','docs/20261220070000_rls_owner_once_main.snapshot.sql',
 'docs/20261220070000_rls_owner_once_main.postcheck.sql','docs/20261220070000_rls_owner_once_main.rollback.sql',
 // 요청 5420: 텔레그램 새 날 한 줄 읽기가 가족 방을 빼려고 '잊지 말기 줄이 있는 방인가'만 본다(글·내용은 읽지 않음, 주인 RLS 그대로).
 'supabase/migrations/20270119000000_tg_archive_day_lines.sql','docs/20270119000000_tg_archive_day_lines.precheck.sql',
 'docs/20270119000000_tg_archive_day_lines.postcheck.sql','tests/auth-handoff/tg-archive-lines-db.test.mjs',
]);
const SKIP=new Set(['.git','node_modules','.claude']);
function walk(dir,out=[]){
 for(const n of readdirSync(dir)){
  if(SKIP.has(n))continue;
  const p=join(dir,n),s=statSync(p);
  if(s.isDirectory())walk(p,out);else if(s.size<2_000_000&&/\.(sql|md|mjs|js|ts|json|html|yml|yaml|gs|css)$/.test(n))out.push(p);
 }
 return out;
}
test('app_family_notes is named only in the allowed files',()=>{
 const hits=walk(root).map(p=>relative(root,p)).filter(f=>!ALLOWED.has(f)&&/app_family_notes/.test(readFileSync(join(root,f),'utf8')));
 assert.deepEqual(hits,[],`잊지 말기 표를 부르는 허용되지 않은 파일: ${hits.join(', ')}`);
});
test('no work-side reader names the table (ai-assist, weekly, journal, search, feed screens)',()=>{
 const readers=walk(join(root,'supabase/functions')).concat(walk(join(root,'app'))).map(p=>relative(root,p));
 const hits=readers.filter(f=>/app_family_notes|app_family_feature_guard/.test(readFileSync(join(root,f),'utf8')));
 // Edge에서는 collector-feed handler 하나만(넣기·중복 확인). 원장·주간보고·업무일지·정리함 AI(ai-assist)·검색은 이 표를 부르지 않는다.
 // 화면은 family-notes-data.js 하나, phone-push는 알림 건수 세기만, record-backup은 본인 드라이브 백업의 종류 목록(요청 #3648 B2)만.
 assert.deepEqual(hits.sort(),['app/family-notes-data.js','supabase/functions/collector-feed/handler.ts','supabase/functions/phone-push/handler.ts','supabase/functions/record-backup/model.mjs'],`이 표를 부르는 앱·Edge 파일: ${hits.join(', ')}`);
});
// S52-20 HOME-잊지말기한목록(사용자 11/07 14:43 '가족 얘기든 업무 얘기든 … 구분해서 보여 줄 필요가 없다'): 정리함 화면의 '잊지 말기' 한 목록(forget-list.js)도
// 가족 줄을 보인다. 그 목록은 줄을 보이고 상태만 바꾸며(데이터 모듈 하나), 업데이트·원장·주간보고·업무일지·AI 길(basket.js 등)에는 넘기지 않는다.
test('잊지 말기 자료는 홈 한 줄(숫자만)과 잊지 말기 한 목록에서만 부르고, 업무 화면(원장·주간보고·검색·정리함 본체·업무 소식)은 부르지 않는다',()=>{
 const app=walk(join(root,'app')).map(p=>relative(root,p));
 const users=app.filter(f=>/\.m?js$/.test(f)&&/family-notes-data|home-family|family-notes-model/.test(readFileSync(join(root,f),'utf8'))).sort();
 assert.deepEqual(users,['app/family-notes-data.js','app/family-notes-model.mjs','app/forget-list.js','app/home-summary.js'],users.join(', '));
 // S52-20 ②: 홈은 '잊지 말기' 한 줄의 숫자만 센다(내용은 그리지 않음). 옛 홈 칸(home-family.js)은 지웠다.
 const hs=readFileSync(join(root,'app/home-summary.js'),'utf8');
 assert.match(hs,/return await readNotes\(rt, ws\);/);
 // HOME-점잊지말기만: 가족 줄은 공용 셈(inbox-count.js forgetOpenCount)으로 넘겨 줄 수만 센다 — 내용은 읽지 않는다.
 const ic=readFileSync(join(root,'app/inbox-count.js'),'utf8');
 assert.match(ic,/freshCount\(\{family, updates, upcoming, waiting\}, seen\)/);
 assert.doesNotMatch(ic,/family\.(?!length)|\.body\b|metaLine|noteLine/,'셈 함수는 가족 줄 내용을 보지 않는다');
 // 잊지 말기 숫자 '새 것만': 셈(forget-seen-model.mjs)은 가족 줄의 만든 때(at)와 줄 수만 본다.
 const fs=readFileSync(join(root,'app/forget-seen-model.mjs'),'utf8');
 assert.match(fs,/list\(family\)\.filter\(n => after\(ms\(n\?\.at\)\)\)/);
 assert.doesNotMatch(fs,/\.body\b|metaLine|noteLine|said_when|firmness/,'셈은 가족 줄 내용을 보지 않는다');
 assert.doesNotMatch(hs,/n\.body|\.body\b|metaLine|noteLine/,'홈 한 줄은 가족 줄 내용을 그리지 않는다');
 const list=readFileSync(join(root,'app/forget-list.js'),'utf8');
 assert.doesNotMatch(list,/ai-assist|basket-ai|weekly|ledger-|journal-data|journal-hwpx|\/export|ai_export/i,'잊지 말기 한 목록은 가족 줄을 AI·원장·주간보고·내보내기 길에 넘기지 않는다');
 assert.doesNotMatch(readFileSync(join(root,'app/basket.js'),'utf8'),/family-notes/,'정리함 본체(업데이트 길)는 가족 자료를 직접 읽지 않는다');
 const journal=readFileSync(join(root,'app/journal.js'),'utf8');
 assert.doesNotMatch(journal,/family-notes-data|family-notes-model|home-family/,'업무일지 본체는 잊지 말기 자료를 읽지 않는다');
});
