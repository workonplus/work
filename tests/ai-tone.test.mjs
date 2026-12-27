import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

// AI-말투통일 (docs/design/ai-tone.md): Web2 서버 AI가 새로 쓰는 요약은 문장 끝을 '~함.'·'~임.' 식으로 맺는다.
// 말투 규칙은 _shared/ai-model.ts의 AI_TONE_RULE 한 줄이 유일한 출처이고, 요약을 쓰는 지시문이 그 한 줄을 그대로 넣는다.
// 바깥에 내보내는 글(주간보고 한글·성명·보도자료)의 재료를 만드는 지시문은 주간보고 문체(명사형, '~함' 금지)를 따로 가지므로 이 규칙을 넣지 않는다.
const FUNCTIONS = new URL('../supabase/functions/', import.meta.url);
const model = await import('../supabase/functions/_shared/ai-model.ts');
const telegram = await import('../supabase/functions/collector-feed/telegram.ts');
const auto = await import('../supabase/functions/ai-assist/ledger-auto.ts');
const candidates = await import('../supabase/functions/ai-assist/ledger-candidates.ts');
const fix = await import('../supabase/functions/ai-assist/ledger-fix.ts');
const handler = await import('../supabase/functions/ai-assist/handler.ts');
const library = await import('../supabase/functions/ai-assist/library-fill.ts');
const org = await import('../supabase/functions/ai-assist/org-summary.ts');
const schedule = await import('../supabase/functions/ai-assist/schedule-titles.ts');
const journal = await import('../supabase/functions/ai-assist/journal-draft.ts');
const memorable = await import('../supabase/functions/ai-assist/journal-memorable.ts');
const read = file => readFileSync(new URL(file, FUNCTIONS), 'utf8');

const RULE = model.AI_TONE_RULE;

test('the tone rule names the ending style, the forbidden endings and the three examples from the request', () => {
  assert.equal(typeof RULE, 'string');
  for (const word of ["'~함.'", "'~임.'", "'~필요함.'", "'~했다'", "'~합니다'", "'~입니다'"]) assert.ok(RULE.includes(word), word);
  for (const pair of ["'제작하기로 했다' → '제작하기로 함'", "'확인해야 한다' → '확인 필요함'", "'목표이다' → '목표임'"]) assert.ok(RULE.includes(pair), pair);
  assert.ok(!RULE.includes('\n'), 'one line so every instruction list can hold it as one entry');
});

test('summary-writing instructions carry the one shared rule: telegram news, ledger auto/candidates/fix, meeting draft', () => {
  for (const [name, text] of [['telegram', telegram.TELEGRAM_INSTRUCTIONS], ['ledger_auto', auto.LEDGER_AUTO_INSTRUCTIONS], ['ledger_candidates', candidates.LEDGER_CANDIDATES_INSTRUCTIONS], ['ledger_fix', fix.LEDGER_FIX_INSTRUCTIONS], ['journal_draft', journal.JOURNAL_DRAFT_INSTRUCTIONS], ['journal_memorable', memorable.MEMORABLE_INSTRUCTIONS]]) {
    assert.equal(text.split(RULE).length - 1, 1, `${name}: rule appears exactly once, as the shared text`);
  }
  // S49-2: 회의 초안 지시문은 _shared/meeting-draft-prompt.mjs 한 곳(화면 요약·서버 정리 공용). 말투 규칙은 부르는 쪽이 넘긴다.
  assert.ok(read('_shared/meeting-draft-prompt.mjs').includes('${toneRule}'), 'meeting draft puts the shared rule into its developer text');
  assert.ok(read('meeting-ai-draft/index.ts').includes('meetingDraftDeveloper(AI_TONE_RULE,'), 'meeting draft passes the shared rule');
  assert.ok(read('meeting-transcribe/index.ts').includes('meetingDraftDeveloper(AI_TONE_RULE, role)'), 'server summary passes the shared rule');
  assert.match(read('meeting-ai-draft/index.ts'), /import \{[^}]*AI_TONE_RULE[^}]*\} from '\.\.\/_shared\/ai-model\.ts'/);
});

test('no instruction still asks for the old noun ending on a summary it now tells to use the tone rule', () => {
  for (const [name, text] of [['ledger_auto', auto.LEDGER_AUTO_INSTRUCTIONS], ['ledger_candidates', candidates.LEDGER_CANDIDATES_INSTRUCTIONS], ['ledger_fix', fix.LEDGER_FIX_INSTRUCTIONS]]) {
    assert.ok(!/summary는[^\n]*명사형/.test(text), `${name}: summary line must not ask for the old ending`);
    assert.match(text, /title은[^\n]*명사형으로 맺는다/, `${name}: titles stay noun phrases`);
  }
  // 텔레그램: 예시가 새 말투와 같은 꼴이고 옛 '~했다' 예시가 남지 않는다.
  assert.ok(!telegram.TELEGRAM_INSTRUCTIONS.includes("'가기로 했다'"));
  assert.ok(telegram.TELEGRAM_INSTRUCTIONS.includes("'가기로 함'"));
});

test('instructions that feed the outward weekly report keep their own style and do not get the rule', () => {
  const weekly = [['link_summary', handler.LINK_SUMMARY_INSTRUCTIONS], ['org_summary', org.ORG_SUMMARY_INSTRUCTIONS], ['library_fill', library.LIBRARY_FILL_INSTRUCTIONS], ['schedule_titles', schedule.SCHEDULE_TITLES_INSTRUCTIONS]];
  for (const [name, text] of weekly) {
    assert.ok(!text.includes(RULE), `${name}: weekly-report style stays`);
    assert.match(text, /명사형/, `${name}: still asks for the noun ending`);
  }
  assert.match(handler.LINK_SUMMARY_INSTRUCTIONS, /"~함"으로 끝내지 않는다/);
  assert.match(org.ORG_SUMMARY_INSTRUCTIONS, /"~함", "~임"으로 끝내지 않는다/);
  assert.match(library.LIBRARY_FILL_INSTRUCTIONS, /"~함", "~임"으로 끝내지 않는다/);
});

// OUTSIDE-읽기고침·요약·순서(11/01): 말투 규칙 탓에 '…없음'·'…불가함'으로 맺힌 '재료 없음' 안내 문장 검사 목록.
// 요약 칸에 이런 문장이 오면 요약이 아니라서 비운다(바깥 성명 수집기). 실제 요약 속 '내용이 없어 비판함' 같은 말은 건드리지 않는다.
test('AI 요약 실패 문구 검사 목록: 재료 없음 안내 문장은 잡고, 실제 요약은 그대로 둔다', () => {
  assert.ok(Array.isArray(model.AI_NO_MATERIAL_PATTERNS) && Object.isFrozen(model.AI_NO_MATERIAL_PATTERNS));
  for (const bad of ['요약할 수 없음.', '본문이 제공되지 않아 요약할 수 없음.', '요약 불가함.', '요약이 어려움.', '기사 본문이 없음.', '본문 내용이 확인되지 않음.',
    '원문이 제공되지 않음.', '제목만으로는 내용 파악 어려움.', '요약할 내용이 없음.', 'The article body was not provided, so it cannot be summarized.', 'No content provided.'])
    assert.equal(model.aiSaysNoMaterial(bad), true, bad);
  for (const ok of ['가상 정부 대책에 실질 내용이 없어 비판함.', '노동법 개악 규탄 입장 밝힘.', '단체가 기사 내용을 반박함.', '교섭 결과 확인 필요함.', '', null])
    assert.equal(model.aiSaysNoMaterial(ok), false, String(ok));
  // 바깥 성명 요약 지시문은 빈 글자로 두라고 말하고, 그 안내 문장을 쓰지 말라고 한다.
  const src = read('outside-feed/handler.ts');
  assert.match(src, /요약할 재료가 없으면 summary를 빈 글자/);
  assert.match(src, /요약할 재료가 없으면 summary_ko를 빈 글자/);
  assert.match(src, /aiSaysNoMaterial/);
});

// 새 AI 지시문이 생기면 아래 목록에 '적용' 또는 '제외(이유)'로 올려야 한다. 말투를 빠뜨린 채 새 요약이 생기는 일을 막는다.
const APPLIED = new Set(['document-actions/brief.ts', 'library-files/record-line.ts', 'library-files/photo-brief.ts', 'collector-feed/telegram.ts', 'collector-feed/family.ts', 'ai-assist/org-people-brief.ts', 'ai-assist/org-now.ts', 'ai-assist/ledger-auto.ts', 'ai-assist/ledger-candidates.ts', 'ai-assist/ledger-fix.ts', 'ai-assist/journal-draft.ts', 'ai-assist/journal-memorable.ts', 'ai-assist/home-day-picks.ts', 'ai-assist/web2-ask.ts', 'meeting-ai-draft/index.ts', 'outside-feed/handler.ts', '_shared/now-detail-build.ts']);
const EXCLUDED = new Map([
  ['plant-info/handler.ts', '식물 정보 카드 칸 채우기(이름으로 물 주기·빛·온도 같은 정해진 칸을 JSON 틀로 받음, 요약 문장이 아님 — 요청 4910번)'],
  ['ai-assist/now-detail.ts', '관심 주제 후보 지시만 남음(30자 쟁점 이름과 근거 한 줄, 요약 문장 아님). 글 상세 요약·시사점 지시는 _shared/now-detail-build.ts(적용, NEWS-전면개편 P3b)'],
  ['ai-assist/read-recs-learn.ts', '관심 주제 후보 지시(now-detail.ts)에 덧붙이는 재료 설명 두 줄(좋아요·별로예요·의견 글을 읽는 법, 30자 쟁점 이름 후보 — 요약 문장 아님, READ-추천 ④)'],
  ['collector-feed/handler.ts', '부르기만 한다. 텔레그램 지시문은 telegram.ts, 가족 잊지 말기 지시문은 family.ts(둘 다 적용)에 있다'],
  ['ai-assist/handler.ts', '연결 요약(주간보고 업무보고형)·챙길 것·겹침 판정이 한 파일에 있다. 연결 요약은 주간보고 문체라 제외'],
  ['ai-assist/org-status-rows.ts', '담당조직 현황 표 줄(주간보고 투쟁 사업장 칸에 그대로 들어가는 보고서 명사형 끝맺음 \'승인\'·\'개최\', DESK-전체현황표 ⑨ 11/03 사용자 결정 — \'~함\' 금지)'],
  ['ai-assist/org-summary.ts', '주간보고 산하 조직 현황 요약 칸의 재료(주간보고 문체)'],
  ['ai-assist/library-fill.ts', '자료 한두 줄 요약은 주간보고 줄의 재료(주간보고 문체), 나머지 칸은 제목·값'],
  ['ai-assist/schedule-titles.ts', '주간보고 일정 제목(제목, 문장 아님)'],
  ['ai-assist/meal-parse.ts', '붙여 넣은 식사 글 → 음식 이름·양 글자·숫자 칸(MEALPASTE3, 요약 문장 아님)'],
  ['ai-assist/wardrobe-style.ts', '옷 입는 법 단계(따라 하는 동작 문장)와 살 것 칸(옷장 스타일, 기록 요약 문장 아님)'],
  ['ai-assist/wear-photo.ts', '입은 옷 사진 → 옷 이름·정해진 낱말·번호 칸(요청 5186번, 요약 문장 아님)'],
  ['ai-assist/meal-photo.ts', '식사 사진 → 음식 이름·양 글자·숫자 칸(HAB-식사음주, 요약 문장 아님)'],
  ['ai-assist/todo-radar.ts', '챙길 것 한 줄은 할 일 이름(명사형)이고 요약이 아님'],
  ['ai-assist/todo-rules.ts', '챙길 것 거르기 규칙 후보 한 줄(명사형 규칙 목록, 문장 요약 아님 — TODO-이미함·환류)'],
  ['ai-assist/overlap.ts', '두 기록이 같은 활동인지 가리는 판정 이유 한 문장(요약이 아님)'],
  ['ai-assist/call-refill.ts', '통화 제목·조직·상대 칸 채우기(핵심내용 요약은 쓰지 않음)'],
  ['ai-assist/business-area.ts', '사업영역 추천(참조만 답함) — 문장 말투 규칙과 무관(사업요약표 진행 칸 한 줄은 S49-39에서 없앰)'],
  ['ai-assist/find-expand.ts', '검색 글을 찾을 낱말·기간으로만 바꿈(낱말 목록과 날짜만 답함, 문장 아님 — SEARCH-비슷한것찾기)'],
  ['ai-assist/report-group.ts', '사업 보고 종류 고르기(종류 값 + 짧은 이유 한 줄, 문장 글이 아님 — 말투 규칙과 무관, NTK1)'],
  ['ai-assist/note-title.ts', '노트 목록의 짧은 명사형 제목(제목, 문장 아님 — 10/28 09:24 말투 규칙과 무관)'],
  ['ai-assist/record-one-line.ts', '조직 기록 표의 개조식 한 줄(명사형 요약, 문장 아님 — 말투 규칙과 무관, RECORD-한줄AI요약)'],
  ['ai-assist/library-sort.ts', '받는 폴더 자료를 나눌 폴더 번호·새 폴더 이름과 짧은 까닭(폴더 고르기, 요약 문장 아님 — LIB-받는폴더나누기)'],
  ['ai-assist/file-name.ts', '첨부 파일 이름 추천(명사형 파일 이름, 문장 아님 — ATT-이름고치기)'],
  ['ai-assist/work-scope.ts', '오늘 한 일 줄마다 업무·개인 판정(ref·work|personal만 답함, 문장 아님 — JOURNAL-오늘한일업무개인)'],
  ['library-files/index.ts', '자료 제목 찾기(제목, 문장 아님)'],
  ['document-ai-index/index.ts', '검색용 색인 요약: 화면에 보이지 않고 AI 재료로만 쓰임. 화면에 보이게 되면 적용으로 옮길 것'],
  ['news-feed/handler.ts', '뉴스 클리핑 기사 한 줄 요약은 기사와 같은 언어(영어 기사는 영어)로 쓰고, [번역]은 요약 없이 원문 그대로 옮긴다 — 한국어 문장 말투 규칙과 무관(NEWS-클리핑)'],
  ['meeting-ai-ingest/index.ts', '문서에서 사실을 추출해 두는 재료 글(회의 요약 아님)'],
  ['page-ai-draft/index.ts', '현장 공유 페이지 초안(바깥에 내보내는 글)'],
  ['ai-assist/weekly-learn.ts', '주간보고 본문 칸 초안(바깥에 내는 주간보고 문체, 명사형 끝맺음)과 환류 보고 규칙·개선 제안(규칙 목록, 문장 요약 아님)'],
  ['ai-assist/hwp-convert.ts', '노조 서식 한글 문서(바깥에 내는 공식 문서, 명사형 문체 유지)'],
  ['news-feed/handler.ts', '뉴스 클리핑: 기사와 같은 언어로 쓰는 한 줄 요약(외신은 원어)과 [번역] 전문 번역 — 원문에 충실해야 하고 말투를 바꾸면 안 됨(NEWS-클리핑)'],
  ['ai-assist/review-report.ts', '돌아보기 보고서: 사용자 혼자 읽는 이야기 글(일기체 \'~했다\', 사용자 결정 2026-12-20) — 요약 말투와 무관'],
  ['ai-assist/review-themes.ts', '돌아보기 웹진: 제목 후보와 주제 기사(사용자 혼자 읽는 일기체 \'~했다\', 요청 4878) — 요약 말투와 무관'],
  ['ai-assist/share-draft.ts', '현장 공유 페이지 칸 초안(바깥 사람이 읽는 글, 평서문 \'~했다\', 빠짐32)'],
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out); else if (/\.(ts|mjs)$/.test(name)) out.push(full);
  }
  return out;
}

test('every server file that sends a developer/system instruction to the model is listed as applied or excluded', () => {
  const root = FUNCTIONS.pathname;
  const found = [];
  for (const file of walk(root)) {
    const rel = relative(root, file).split('\\').join('/');
    if (rel.startsWith('_shared/')) continue;
    const text = readFileSync(file, 'utf8');
    if (/role\s*:\s*['"](developer|system)['"]/.test(text) || /export const [A-Z_]+_INSTRUCTIONS\s*=/.test(text)) found.push(rel);
  }
  assert.ok(found.length >= 10, 'the scan finds the AI call sites');
  for (const rel of found) assert.ok(APPLIED.has(rel) || EXCLUDED.has(rel), `${rel} is a new AI instruction site: add it to APPLIED or EXCLUDED with a reason`);
  for (const rel of APPLIED) assert.ok(readFileSync(join(root, rel), 'utf8').includes('AI_TONE_RULE'), `${rel} uses the shared rule`);
  for (const rel of EXCLUDED.keys()) assert.ok(!readFileSync(join(root, rel), 'utf8').includes('AI_TONE_RULE'), `${rel} is excluded and must not use the rule`);
});
