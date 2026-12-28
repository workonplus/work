// WEEKLY-한글초안 2단계: 업무일지 [주간 정리]의 [주간보고 한글 파일 만들기] (docs/design/weekly-hwpx-draft.md 8절 2단계).
// 지난주 팀 확정본(자료실 "주간보고 확정본" 최신 또는 기기 파일) → 내 칸 바탕 → 이번 주 기록을 줄 옆에 보여 주고 사람이 붙이기·고치기
// → 아래 칸 [주간보고 초안 받기]하면 .hwp 내려받기 + (수정본이 없으면) 자료실(Drive) 그 주 개인본 .hwp 저장(WEEKLY-기본HWP; 못 바꾸면 .hwpx).
//   [수정본 업로드]·[교체]는 한글에서 고친 파일을 그 주 개인본으로, [수정본 받기]는 그 파일 그대로(WEEKLY-아래칸파일만 — 확정 단계 없음).
// - 파일은 이 기기 안에서만 다룬다(화면 안내문에는 쓰지 않음, WEEKLY-한글파일다듬기 ①). HWP 5 ↔ .hwpx 바꾸기는 HWP 편집기와 같은 칸막이 엔진(hwp-frame.js, sandbox iframe —
//   Web2 창·로그인 정보에 닿지 못함)이 하고, 표 읽기·빈 서식·보고서 만들기는 weekly-hwpx/*.mjs(외부 라이브러리 없음)가 한다.
//   서버로 가는 것은 자료실 확정본 열기(기존 document-actions hwp-open, owner 확인)와 개인본 저장(기존 library-files)뿐이다.
// - 내 담당 조직은 my-organizations.js(내 프로필 → 담당 사업장)에서 받는다. 담당 팀원 칸의 내 이름은 직전 주 확정본에 쓴 표기,
//   그 표기를 찾지 못하면 프로필 이름(JOURNAL-주간정리다듬기 ②, draft.mjs resolveMe — 화면에서 고칠 수 있음). [주간 정리] 화면 요약 표에는
//   담당 팀원 칸이 없고 이 파일에만 서식대로 들어간다. 내 줄의 담당 칸은 확정본 그대로(여러 사람이 함께 맡은 줄도 그대로).
// - 5. 주요 일정 표는 [주간 정리]의 5번 묶음(다음 주 월요일부터 2주, 달력 일정)으로 14일을 한 줄씩 채우고 참석자 칸에 내 이름,
//   휴가는 표 아래 "※ 날짜 이름 연차" 줄로 쓴다(WEEKLY-주요일정, 2026-10-21 사용자 결정 — 금요일 작성·월요일 보고라 "보고 주 + 그다음 주").
//   1. 2) 주요 일정(본부 주요 일정)은 [주간 정리] 2) 표 줄(draft.hq) 그대로 — 기준(weekly-major-schedule.mjs)에 맞는 달력 일정은 그 표에 제안으로 뜨고 사용자가 넣는다.
// - ■ 일시·파일 이름·자료 날짜는 상집 보고일(보고 있는 주의 다음 월요일, journal-data.js reportDay)로 한다(2026-10-21 사용자 결정).
// - 1. 요청사항 표(WEEKLY-임원요청정리, 2026-10-23): 직전 주 확정본을 그대로 옮기지 않는다. 확정본을 읽으면 그 요청 표에서 날짜가
//   기준일(상집 보고일, 늦게 쓰면 오늘) 이후이고 내가 요청한 줄 — 내 '임원 요청' 기록(업데이트 표시·글)이 가리키거나 내 담당 사업장(이름·별칭)·
//   내 사업(진행 중인 프로젝트, 확정본의 내 담당 줄) 이름이 든 줄만
//   골라(weekly-exec-requests.js carryOver) journal.js에 넘기고(onCarry — 그 주에 한 번만 서버에 더함), 파일의 요청 표는 [주간 정리]
//   1. 요청사항 › 1) 표에 저장된 그 주 줄로 채운다(표 준비 전이면 고른 줄만). '지난주에서' 표시는 화면에만 있고 파일에는 없다.
// - 5. 주요 일정 제목 확인(WEEKLY-일정다듬기, 2026-10-23 사용자 요청 12:43 ④⑤): 표 칸은 늘 '시간 / 내용 / 장소'(장소 없으면 '미정').
//   [AI로 다듬기]를 누를 때만 서버 ai-assist(kind=schedule_titles)에 그 주와 일정 줄(날짜·시각·제목·장소)만 보내고, 업무 기록은 서버가 내
//   로그인으로 읽는다. 답은 칸에 넣는 제안이다(칸 값이라 임시저장에 함께 들어가고, 원래 제목은 늘 옆에 보여 칸에서 되돌릴 수 있다). 원래 제목은 늘 옆에 보이고 칸에서 고칠 수 있다.
//   그 모드가 없는 서버면 원래 제목 그대로 만든다. 본문(요약·투쟁 사업장·산하조직 칸)과 일정표가 같은 날 다른 시각이면 '다름' 목록으로만
//   보인다(고치지 않음, weekly-hwpx/schedule.mjs scheduleMismatches).
// - 임시저장(WEEKLY-임시저장, docs/design/weekly-draft-feedback.md 2절): 고친 값(줄 글·일정 제목·이름·일시)은 칸을 고치고 2초 멈추면,
//   상자를 닫거나 화면이 숨을 때 그 주 요청 표 행의 draft 칸에 서버 저장한다(weekly-draft-store.js). 칸 열쇠는 줄 번호가 아니라 칸 이름
//   (요약 '사업영역›세부 과제', 조직 이름, 같은 이름이면 몇 번째). 다시 열면 이름이 맞는 칸만 넣고, 바탕이 바뀌어 못 넣은 칸은 접어서
//   보여 주며 버리지 않는다. 다른 기기가 그사이 저장했으면 칸 단위 3자 비교(마지막으로 같았던 판·이 기기·서버)로 한쪽만 고친 칸은 합치고,
//   같은 칸을 양쪽이 다르게 고쳤으면 그 칸만 묻는다(고를 때까지 그 칸은 서버 값을 둔다). 칸이 아직 없으면 "임시저장은 준비 중" 한 줄.
// - 환류(WEEKLY-환류, 설계 3절, 사용자 결정 Q3~Q7 추천대로): 5. 주요 일정 줄마다 작은 [빼기](이번 주 파일에서 뺌, 임시저장 dropped).
//   주간보고 기억(내 프로필 칸, weekly-schedule-memory.js)이 원래 제목 열쇠로 고친 이름을 먼저 넣고(작은 '기억' 표시 + [이번 주만 원래대로]),
//   기억으로 뺀 일정은 맨 아래 접힌 "기억으로 뺀 일정 N개"에 [이번 주만 넣기](임시저장 kept). 순서: 이번 주 임시저장 > 기억 > 달력.
//   [확정]이 성공하면 "다음 주에도 쓸까요?" 목록(달력 제목과 다르게 확정한 일정·뺀 일정, 체크된 채, 2자 이하 제목은 풀어 둠)에서
//   [기억하기]를 누른 것만 기억한다. 확정하지 않고 받기만 한 주는 기억하지 않는다. 달력 원본은 건드리지 않는다.
// - 같은 draft의 docs 칸(WEEKLY-자료요약 화면 ②, [주간 정리]의 자료 줄 고침)은 이 상자가 고치지 않고 읽은 그대로 다시 실어 보낸다.
// - WEEKLY-주요일정칸(요청함 10/30 13:17·13:38, weekly-schedule-rows.mjs): 5. 주요 일정 줄마다 날짜(달력)·시간('종일' 가능)·제목·장소·참석·[빼기] 칸이
//   따로다(원래: 줄 그대로). 고친 값은 일정 키 열쇠의 칸별 고침(draft.titles)으로 임시저장하고, [주간 정리] 1. 2) 주요 일정 수기 표에서 달력으로 넣은
//   줄도 같은 항목을 고친다(두 곳 같은 자료). 한글 파일에는 지금처럼 '10:30 / 제목 / 장소' 한 줄. 기억은 제목·장소만(날짜·시간·참석은 그 회차 값).
//   1. 2) 주요 일정 칸에는 [주간 정리] 수기 표 줄(draft.hq)을 '- 11.6.(금) 13:00 / 내용 / 장소'로 넣는다(이 상자는 그 줄을 읽은 그대로 다시 실어 보냄).
//   3. 2) 투쟁 사업장 현황: 사업장 줄 ⋯ → [이번 주 보고에서 빼기](위쪽 "○○을 뺐어요 [되돌리기]", 적은 글은 칸에 그대로), 맨 아래 [+ 사업장 추가]
//   (내 담당 조직에서만), ⠿로 끌어 순서. 구성은 draft.site_layout — 그 주에 없으면 가장 가까운 지난주 구성을 이어 쓴다. 파일에는 들어간 사업장만.
// - S46-27(요청함 10/31 00:24): 1. 요청사항 세 칸(1) 임원 배정 요청 · 2) 주요 일정 · 3) 상집 논의 요청)을 이 상자 안에서 바로 입력한다. 상자는 자리
//   (data-hwpx-requests-slot)만 두고 그리기는 journal.js가 [주간 정리]와 같은 부품·같은 자료로 한다(onRequestsSlot). 3) 줄(draft.discuss)은
//   2) 줄처럼 읽은 그대로 다시 실어 보내고, 한글 파일 2) 아래에 '3) 상집 논의 요청' 작은 제목 + 줄(없으면 빈 칸)로 넣는다.
// - 이 상자 하나만 이 모듈이 그린다(journal.js는 자리만 주고 주·자료가 바뀌면 알려 줌). 브라우저 저장소에 아무것도 두지 않는다.
import {MENU_WORDS} from './menu-words.mjs';
import {selectMyOrganizations} from './my-organizations.js';
import {waitHtml, waitInlineHtml, emptyEl} from './wait-state.js'; // UI-기다림표시통일 2차
import {loadDisputeState} from './org-dispute-stage.js';
import {shortDay, reportDay, todayKey} from './journal-data.js';
import {scheduleForm, reportDateText} from './journal-weekly.js';
import {watchLeave} from './leave-save.js';
import {carryOver, carryCutoff, formRequests, mergeCarried} from './weekly-exec-requests.js';
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기
import {dayRowForm} from './weekly-hq-schedule.js'; // S52-31: 5. 주요 일정 줄 제자리 고치기 칸 = 2) 주요 일정과 같은 공용 줄
import {scheduleItems, scheduleMismatches, titleRequest, titleAnswer} from './weekly-hwpx/schedule.mjs';
import {callAiAssist, AI_SUMMARY_TEXT, aiSummaryRetryable} from './basket-ai-summary.js';
import {cellKeys, cellId, parseCellId, summaryKey, orgKey, makeDraft, putIssued, placeDraft, merge3, sameDraft, hasContent, baseDigest, readWeekDraft, writeWeekDraft, watchDraftWrites, putExtras, draftDocs, draftAreaSummaries, draftExtras, draftHq, draftDiscuss, draftHand, draftOwners, draftSiteLayout, readCarriedLayout, readCarriedPlaces, changeWeekDocs, withTitleEdit, draftDrops, withDetailTakes, withRequestTakes} from './weekly-draft-store.js';
import {discussLines, discussFileItems} from './weekly-discuss.mjs';
import {createEngine} from './hwp-engine.js';
import {loadDiscussDocs, embedNote} from './discuss-doc.js'; // S67-29: 상집 논의 요청 줄에 붙인 한글 문서를 파일 안에 그대로
import {eventFields, editFrom, titleFields, hqLines, arrangeSites, missingSites, siteHidden, siteShown, siteMoved, layoutSiteData, readSiteLayout, siteKey} from './weekly-schedule-rows.mjs';
import {sameIssuedLines} from './weekly-lines.mjs';
// LIB-파일이름그대로(2026-10-30 사용자 결정 A): [확정] 자료명은 파일 이름 그대로(주간보고_YYYYMMDD_이름 → "주간보고 YYYYMMDD 이름"). 본문 ■ 일시 글자(손으로 고칠 수 있음)로 정하지 않는다.
import {fileNameTitle} from './library-file-name.mjs';
import {findBase, baseCells, proposedOf} from './weekly-base.js'; // WEEKLY-한흐름확정 ①: 바탕 읽기 공용 모듈
import {engineForm, baseForm, saveBaseForm} from './weekly-engine-form.js';
import {screenTitles} from './weekly-screen-titles.mjs'; import {groupNames} from './weekly-group-names.mjs'; // ⑤-3b: 화면 절 제목 = 같은 profile 제목 // WEEKLY-내양식자유변형 ⑤-2·⑤-3: 엔진 양식은 '내 양식'에서(없으면 바탕 파일에서 읽어 저장 — 사용자 결정 11/17 '나')
import {teamIsNewer, teamChanges, cellList, feedbackRecord, libraryFeedback, readExtras, withPlace, withAreaChange} from './weekly-feedback.mjs';
import {areaLayout, outOfReport} from './weekly-area-layout.mjs'; // S67-30: 주간보고 칸 빼기·다른 칸 안으로
import {notify} from './small-notice.js'; // 환류 보고 답 뒤 성공 알림(사라지는 작은 알림)
import {pickMaterial, draftRequest} from './weekly-draft-request.mjs'; // WEEKLY-자동화 ③: 재료 짝짓기·AI 초안 몸통(금요일 자동 초안과 같은 규칙)
import {isDropped, visibleCalendar, effectiveOverrides, memoryCandidates, withEntries, withUsed, changeMemory} from './weekly-schedule-memory.js';
import {matchOrg} from './org-name-match.mjs';
import {weeklyCategoryLabel, weeklySearchNote} from './document-categories.js'; // S53-16: 분류는 역할(팀·개인 확정본)로 찾기 — 이름이 바뀌어도
import {readStatusRows} from './org-status-table.js'; // DESK-현황표: 담당조직 [현황 표] 줄 → 3. 2) 투쟁 사업장 그 조직 칸
import {siteLinesFromTable} from './org-status-model.mjs';
import {readWeekLines} from './weekly-org-lines.js'; // WEEKLY-메뉴짝짓기 P6: 주별 조직보고 표 → 4. 1) 산하조직·3. 2) 투쟁 사업장 칸
import {reportLines as weekReportLines} from './weekly-org-lines-model.mjs';
import {inSites, SITE_REF_LINE, sameName} from './weekly-cell-names.mjs'; // S52-25: 3장에 든 조직은 4장 '참고' 한 줄
import {isOldWeek} from './record-window-model.mjs'; // ORG-기록하나로 O-6: 전환 주(RECORD_ONE_FROM)부터 4. 1)·3. 2)는 조직보고 창 결과
import {saveReportSnapshot} from './report-snapshot-save.js'; // ORG-기록하나로 O-6: [확정] 성공 직후 그 창 결과 사진
import {fileDetails as detailFileRows, snapshotRows as detailSnapRows} from './weekly-detail-tables.mjs'; // WEEKLY-세부내용표: 2. 2) 회의 결과 표 → 파일 상자·사진
import {sortPicks, droppedOf, keptOf, withPick, pickKey, reviewDue, withReview} from './weekly-picks.mjs'; // S46-22 제안 [×]·학습
import {learnFor} from './weekly-picks.js';
import {word} from './brand/brand.mjs';
import {readMyName, createWeekGroupSource} from './weekly-area-groups.js'; // WEEKLY-요약표사업관리마감: 내 이름 읽기 한 곳 · PF2: 바탕 열기 전 서버 칸 묶음
import {iconNode} from './tree-icons.js'; // WEEKLY-아래칸파일만: 아래 칸 파일 줄 그림(공용 줄 그림)
import {putUploadLabel} from './upload-label.mjs';

// WEEKLY-환류학습 1(docs/design/weekly-draft-feedback.md 10절): 다음 주 바탕은 내가 최종으로 올린 최신 개인 확정본(보고일 앞의 것). 없으면 지금처럼 팀 확정본.
// S53-16: 두 분류는 이름 글자가 아니라 역할로 찾는다(document-categories.js weeklyCategoryOf). 안내 문구도 지금 분류 이름으로.
const encode = encodeURIComponent;
const TEXT = Object.freeze({
  // WEEKLY-한글파일다듬기 ①(2026-10-23 사용자 요청 11:35): 안내문 쉽게, 바탕 확정본이 있을 때·없을 때 따로.
  noBrowser: '이 브라우저는 한글 파일 만들기(압축)를 지원하지 않아요. 최신 크롬·사파리·엣지에서 열어 주세요.',
  // S53-16 ③: 바탕을 못 찾으면 어느 분류를 찾았는지 한 줄(분류 이름이 바뀌었거나 목록에 없을 때 바로 보이게).
  noConfirmed: () => `업무 자료에 바탕이 없어요(찾은 분류: ${weeklySearchNote()}). 지난 팀 확정본을 ‘${weeklyCategoryLabel('confirmed')}’ 분류로 올리거나 아래 파일 칸에서 지난 수정본을 [바꾸기]로 올려 주세요.`,
  readFailed: '업무 자료를 읽지 못했어요. 잠시 뒤 다시 시도하거나 아래 파일 칸에서 지난 수정본을 [바꾸기]로 올려 주세요.',
  // WEEKLY-한글파일다듬기 ②: 자동 변환(칸막이 편집기 엔진)이 안 될 때만. 괄호 안은 다음에 원인을 좁히려는 짧은 이유(시간 초과 등).
  engineFailed: '이 파일은 옛 한글 형식(.hwp)이라 쓸 수 없어요. 한글에서 열어 ‘다른 이름으로 저장’ → 파일 형식 HWPX로 저장한 뒤 다시 선택해 주세요.',
  locked: '암호가 걸린 한글 파일이라 열 수 없어요. 한글에서 암호를 푼 뒤 ‘다른 이름으로 저장’ → 파일 형식 HWPX로 저장해 다시 선택해 주세요.',
  notHwp: 'HWP(.hwp) 또는 한글 파일(.hwpx)만 선택할 수 있어요.',
  tooBig: '30MB가 넘는 파일은 열지 않아요.',
  noMine: '담당 팀원 칸에서 이 이름을 찾지 못했어요. 이름을 확인해 주세요(요약 표는 틀만 들어가요).',
});
// ai-assist schedule_titles 답의 일상어(없는 모드·배포 전이면 원래 제목 그대로 쓴다고 알림).
const TITLE_TEXT = Object.freeze({
  ...AI_SUMMARY_TEXT,
  not_ready: 'AI 제목 다듬기는 아직 준비 중이에요. 원래 제목으로 만들어요.',
  unsupported_kind: 'AI 제목 다듬기는 아직 준비 중이에요. 원래 제목으로 만들어요.',
  daily_limit: '오늘 AI를 쓸 수 있는 횟수를 다 썼어요. 제목은 칸에서 직접 수정해 주세요.',
  monthly_limit: '이번 달 AI 한도에 닿았어요. 제목은 칸에서 직접 수정해 주세요.',
  ai_monthly_cap: '이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.',
});
// WEEKLY-환류학습 3·4·6: ai-assist weekly_draft(AI 초안·학습 시험)·weekly_review(환류 보고) 답의 일상어. 배포 전이면 바탕 그대로.
const LEARN_TEXT = Object.freeze({
  ...AI_SUMMARY_TEXT,
  not_ready: 'AI 초안은 아직 준비 중이에요. 바탕 그대로 시작해요.',
  unsupported_kind: 'AI 초안은 아직 준비 중이에요. 바탕 그대로 시작해요.',
  not_found: '이 주 수정 기록을 서버에서 찾지 못했어요.',
  daily_limit: '오늘 AI를 쓸 수 있는 횟수를 다 썼어요. 바탕 그대로 시작해요.',
  monthly_limit: '이번 달 AI 한도에 닿았어요. 바탕 그대로 시작해요.',
  ai_monthly_cap: '이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.',
});
const MAX_BYTES = 30 * 1024 * 1024;
const DRAFT_DELAY = 2000;
// 저장이 안 되면 간격을 늘려 몇 번만 다시 시도한다(무한 반복 금지). 새로 글을 고치거나 [다시]를 누르면 처음부터.
const RETRY_DELAYS = Object.freeze([3000, 10000, 30000, 60000]);
// 담당 팀원 칸 이름이 어디서 왔나(맨 위 한 줄 이름에 title 로, 프로필 이름을 쓴 때만 바탕 아래 한 줄로도).
const ME_FROM = Object.freeze({confirmed:'담당 팀원 칸 이름은 직전 주 확정본에 쓴 표기 그대로예요.', profile:'직전 주 확정본에서 내 이름 표기를 찾지 못해 프로필 이름을 썼어요.', typed:'담당 팀원 칸 이름을 직접 수정했어요.'});
const SECTION_NAME = Object.freeze({summary:'요약', orgs:word('산하조직'), sites:word('투쟁 사업장')});
// 양식을 아직 모를 때: 절 제목은 비우고, 학습 묶음 이름(groups)은 일반적인 말(weekly-group-names.mjs, ⑤-3d).
const NO_TITLES = Object.freeze({...Object.fromEntries(Object.keys(screenTitles({titles:{}})).map(k => [k, ''])), groups:groupNames(null)});
// 맨 위 줄 날짜 짧게(WEEKLY-일정정돈 C): '2026년 11월 30일(월)' → '11.30.(월)', 'YYYY-MM-DD' → '11.27.'. 모양이 다르면(손으로 고친 일시) 그대로.
const shortReportDate = text => { const m = /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*(\([^)]*\))?/.exec(String(text ?? '')); return m ? `${+m[2]}.${+m[3]}.${m[4] ?? ''}` : String(text ?? ''); };
const shortDocDate = day => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(day ?? '')); return m ? `${+m[1]}.${+m[2]}.` : ''; };
const DRAFT_TEXT = Object.freeze({
  missing: '임시저장은 준비 중이에요. 상자를 닫으면 수정한 내용은 사라져요.',
  saving: '저장 중…',
  failed: '저장 못 함 — ',
  failedSub: '저장하지 못했어요 · 다시 시도 중',
  failedStop: '저장하지 못했어요',
  readFailed: '임시저장본을 읽지 못했어요. 수정하면 서버 것과 맞춰 저장해요.',
});
const seoulParts = iso => {
  try { return Object.fromEntries(new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(new Date(iso)).map(p => [p.type, p.value])); }
  catch { return null; }
};
const hm = iso => { const p = seoulParts(iso); return p ? `${p.hour}:${p.minute}` : ''; };
// 아래 칸 저장 시각: 오늘이면 '17:09', 오늘이 아니면 날짜를 같이 '12.03 17:09'.
const savedLabel = (iso, now = new Date()) => {
  const p = seoulParts(iso), n = seoulParts(now.toISOString());
  if (!p) return '';
  const today = !n || (p.month === n.month && p.day === n.day);
  return today ? `${p.hour}:${p.minute}` : `${p.month.padStart(2, '0')}.${p.day.padStart(2, '0')} ${p.hour}:${p.minute}`;
};
const mdhm = iso => { const p = seoulParts(iso); return p ? `${p.month}/${p.day} ${p.hour}:${p.minute}` : ''; };

// The hidden sandboxed editor (same engine and frame as the HWP editor): hwp-engine.js createEngine (상집 논의 요청 문서와 같이 씀).

const HWP_TYPE = 'application/x-hwp', HWPX_TYPE = 'application/hwp+zip';
function download(bytes, name, type) {
  const url = URL.createObjectURL(new Blob([bytes], {type}));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Reads for the draft: my profile name, my organizations (my-organizations.js), the latest confirmed team report in the library.
async function readContext(rt, week = '') {
  const c = rt.context.read(), user = c?.user?.id, workspace = c?.workspace?.id;
  if (!user || !workspace) throw new Error('context');
  // 서로 기다릴 필요 없는 읽기는 한꺼번에: 쟁의 단계는 처음부터, 현황 표·그 주 조직보고 줄은 내 담당조직을 안 뒤 함께(전에는 넷이 한 줄로 늘어서 왕복이 그만큼 더 걸렸다 — 2. 1) 요약표가 이 읽기가 끝나야 뜬다).
  const stagesP = loadDisputeState({rt, workspaceId:workspace, force:true}).catch(() => ({status:'error', stages:[], histories:new Map()})); // ORG-쟁의단계 ②: 투쟁 사업장 표 자동 채움. 읽지 못해도 보고서는 기존처럼 만든다(stages.status로 한 줄 알림).
  const [myName, orgs, assignees] = await Promise.all([
    readMyName(rt), // 내 이름 읽기는 사업 관리 요약표 묶음(weekly-area-groups.js)과 같은 한 곳
    rt.api(`/rest/v1/app_suborganizations?workspace_id=eq.${encode(workspace)}&select=id,name,aliases,active&order=id.asc`).catch(() => null),
    rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encode(user)}&select=organization_id`).catch(() => []),
  ]);
  const mine = orgs ? selectMyOrganizations(orgs, assignees || []) : {organizations:[], fallback:true, failed:true};
  const orgIds = mine.organizations.map(o => o.id);
  const [stages, statusRows, weekRows] = await Promise.all([
    stagesP,
    // DESK-현황표: 내 담당 조직의 현황 표 줄. 표가 없거나(DB 적용 전) 읽지 못하면 빈 Map — 투쟁 사업장 칸은 예전처럼 직전 확정본 줄.
    readStatusRows({rt, workspaceId:workspace, orgIds}).then(r => r.missing ? new Map() : r.rows).catch(() => new Map()),
    // WEEKLY-메뉴짝짓기 P6: 그 주 주별 조직보고 줄(넣은 줄만 보고에). 표가 없거나 못 읽으면 null — 칸은 예전 길(현황 표·바탕) 그대로.
    week ? readWeekLines({rt, workspaceId:workspace, week, orgIds}).then(r => r.missing ? null : r.rows).catch(() => null) : null,
  ]);
  return {stages, statusRows, weekRows, me:myName, organizations:mine.organizations, orgFallback:mine.fallback, orgFailed:!!mine.failed};
}
// WEEKLY-메뉴짝짓기 P6: 칸 줄(행 번호 → 줄들)에 그 주 주별 조직보고 줄을 얹는다. rows = Map(조직 id → 그 주 줄들) | null.
// 4. 1) 산하조직: 넣은 줄이 있는 조직은 그 줄들. 3. 2) 투쟁 사업장: 같은 줄들(쟁의 단계 줄 없음, 사용자 11/13). 넣은 줄이 없으면 칸 그대로(바탕·현황 표).
function applyWeekRows(s, cells, rows) {
  const orgs = new Map(cells.orgs), sites = new Map(cells.sites);
  const list = s.context.orgFailed || s.context.orgFallback ? [] : s.context.organizations;
  if (!rows || !list.length) return {orgs, sites};
  const linesOf = name => { const org = matchOrg(name, list); return org ? weekReportLines(rows.get(org.id) || []) : []; };
  for (const r of s.orgs) { const lines = linesOf(r.org); if (lines.length) orgs.set(r.index, lines); }
  for (const r of s.sites) { const lines = linesOf(r.org); if (lines.length) sites.set(r.index, [...lines]); }
  return {orgs, sites};
}
// ORG-기록하나로 O-6(설계 docs/design/record-one.md 2-8·4절 '한글 파일'): 전환 주부터 4. 1) 칸 = 그 조직의 조직보고 창 줄(화면에 보이는 그대로,
// 보이는 일정 줄 포함·'일정' 표시 없이, 줄이 없으면 빈 칸), 3. 2) 칸 = 같은 조직의 투쟁 사업장 창 줄(3~7줄, 쟁의 단계 줄 없음 — 사용자 11/13).
// win = {orgs: Map(조직 id → '- 11.2. 글' 줄들), sites: 같은 모양}. 내 담당조직과 이름이 안 맞는 칸은 칸 줄 그대로.
const isRecordWeek = week => /^\d{4}-\d{2}-\d{2}$/.test(String(week ?? '')) && !isOldWeek(week);
function applyWindow(s, cells, win) {
  const orgs = new Map(cells.orgs), sites = new Map(cells.sites);
  const list = s.context.orgFailed || s.context.orgFallback ? [] : s.context.organizations;
  if (!win || !list.length) return {orgs, sites};
  for (const r of s.orgs) { const org = matchOrg(r.org, list); if (org && win.orgs.has(org.id)) orgs.set(r.index, [...win.orgs.get(org.id)]); }
  for (const r of s.sites) { const org = matchOrg(r.org, list); if (org && win.sites.has(org.id)) sites.set(r.index, [...win.sites.get(org.id)]); }
  return {orgs, sites};
}
// 바탕 고르기는 공용 모듈 weekly-base.js findBase(WEEKLY-한흐름확정 ①: [주간 정리]와 같은 코드).
const latestBase = findBase;

// host: the box journal.js gives; getWeek(): {start, model} (model = journal-weekly.js weeklySummary of the shown week).
// draftDelay: how long typing must pause before the draft is saved (tests may pass a shorter one).
// onMemory(list): [기억하기]로 내 프로필의 주간보고 기억을 쓴 뒤 저장된 목록을 알린다(journal.js가 [주간 정리]를 다시 그림).
export function mountWeeklyHwpx(host, {getWeek, onCarry, onMemory, onDraft, onFlow = () => {}, onBase = () => {}, onRequestsSlot = () => {}, onSchedule = () => {}, rt = window.KPTURuntime, draftDelay = DRAFT_DELAY, retryDelays = RETRY_DELAYS}) {
  if (!host) return null;
  const doc = host.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (text, data, cls = 'mini') => { const b = el('button', cls, text); b.type = 'button'; b.dataset[data] = ''; return b; };
  let state = null, engine = null, lib = null, run = 0, confirmed = undefined, sourceRun = 0, weekDraft = null, flight = null;
  let formRetry = null; // ⑤-3: '내 양식'을 읽지 못해 바탕을 열지 않았을 때 상태 줄 [다시 시도]가 부르는 열기(한 번)
  // WEEKLY-한흐름확정 ②(사용자 결정 ①: 위 상자 없앰): 이 모듈은 [주간 정리] 안 두 자리를 그린다.
  //   topLine — 맨 위 한 줄 '11.30.(월) · 이름 · 바탕 … 저장 HH:MM'(읽기만 — WEEKLY-일정정돈 C2, 사용자 11/29 07:19~07:20: ⋮와 이름·일시 수정·바탕 바꾸기·처음부터 없앰)
  //   host    — [주간 정리] 아래 칸: 글자 단추 한 줄(초안 받기·수정본 업로드/받기/교체) + 상태 한 줄, 그 위에 확인이 필요할 때만 보이는 것
  //             (다른 기기와 겹친 칸·양식 자리 고르기·본문과 일정표가 다른 곳·초안 소식).
  // 보고서 칸 줄은 weekly-flow-cells.js 가 그 주 draft 에서 그린다. 바탕 파일은 그 주 처음(칸 만들기)·파일 만들 때·5. 주요 일정 줄 [고치기]·[AI로 다듬기] 때만 연다(ensure).
  // S52-31 WEEKLY-주요일정제자리고치기(요청함 11/08 00:19·00:20): 아래로 따로 빠진 '5. 주요 일정 칸 고치기' 덩어리는 없앴다. 고치기 칸은 [주간 정리] 5. 주요 일정 표의
  //   그 줄 자리에 열리고(scheduleView — 칸 마디는 이 모듈이 만들어 들고 있고 표는 journal-weekly.js 가 그 자리에 놓음), [취소][저장](공용 dayRowForm 줄)으로 끝낸다.
  //   값·저장 길(그 주 임시저장 titles·drops)·기억 동작은 그대로다.
  const topLine = el('div', 'weekly-flow-top'); topLine.dataset.weeklyFlowTop = '';
  // 맨 위 글 한 줄은 한 번만 만든다. 다시 그릴 때는 글만 바꾼다(메뉴 없음 — 이름·일시는 필요하면 한글 파일에서 고친다,
  //   바탕은 아래 파일 칸 [바꾸기], 처음부터는 실시간 저장이라 필요 없음. 저장된 이름·일시·바탕 값은 그대로 읽어 보인다).
  const topText = el('span', 'weekly-flow-top-text');
  // 1. 요청사항 › 1) 위 한 줄: 바탕(지난주 확정본)에서 가져온 요청 줄 안내. [주간 정리]가 그 자리에 붙인다. 바탕을 연 판에서만 보인다.
  const reqNote = el('p', 'journal-muted journal-hwpx-requests-note'); reqNote.dataset.hwpxRequests = ''; reqNote.hidden = true;
  // WEEKLY-아래칸파일만(2026-11-28 22:33·22:37 사용자 결정, docs/design/approved/weekly-tidy.md ④ 절 — ② 3번 확정 막대를 대신함):
  //   "기록 제안 없애 잘 안 씀 / 환류는 나한테 묻지 말고 알아서 학습해서 니가 판단 / 기억도 마찬가지 / 파일만 남겨 즉 탭은 불필요"
  //   "... 안에 메뉴 다 없애. 그냥 확정도 없어 어차피 실시간 저장이니까. 주간보고 초안 다운 / 수정본 업로드 / 수정본 다운 / 수정본 교체"
  //   아래 칸 = 글자 단추 한 줄 [주간보고 초안 받기] · [수정본 업로드] (수정본을 올린 뒤에는 [수정본 받기] · [수정본 교체]). 탭·확정 시각·확정 단추·⋯ 없음.
  //   확정이 하던 일은 저절로: [초안 받기] = .hwp 받기 + (수정본이 없으면) 자료실 개인본에 저장(다음 주 바탕) + 고침 기록·환류 정리·일정 기억(묻지 않음).
  //   [수정본 업로드]·[교체] = 그 파일을 이번 주 개인본(최종본)으로 저장(다음 주 바탕). 칸 위에는 확인이 필요한 것(겹친 칸·자리 고르기·일정표 다름 등)만, 있을 때만.
  let opened = false;
  const fileParts = el('div', 'weekly-confirm-parts');
  const status = el('p', 'journal-hwpx-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.dataset.hwpxStatus = '';
  const body = el('div', 'journal-hwpx-body weekly-confirm-panes'); body.dataset.weeklyChecks = ''; body.hidden = true;
  const draftLine = el('span', 'journal-hwpx-draft'); draftLine.dataset.hwpxDraftStatus = ''; draftLine.setAttribute('aria-live', 'polite');
  // 사업장 빼기 뒤 "○○을 뺐어요 [되돌리기]" 한 줄(위쪽, 다음 바꿈까지).
  const undoLine = el('p', 'journal-hwpx-undo'); undoLine.dataset.hwpxUndo = ''; undoLine.hidden = true; undoLine.setAttribute('role', 'status'); undoLine.setAttribute('aria-live', 'polite');
  // 아래 칸 = 얇은 테두리 카드 안 파일 줄 둘(2026-11-28 22:41 사용자 확정 시안, weekly-tidy.md ④-2):
  //   ① 주간 보고 초안  [파일 그림] 이름 / 아래 '자동 저장 · HH:MM'            … [⤓ 받기]
  //   ② 내 수정본       [연필 그림] 이름 / 아래 '파일이름 · MM/DD HH:MM'(없으면 '아직 없음') … [⤓ 받기][⇄ 바꾸기] (없으면 [📎 업로드])
  //   동작은 그림 + 짧은 글자(공용 ③ row-act — 테두리·바탕 없음, 누르는 범위 44px). 읽기 이름은 무엇을 하는지 끝까지.
  //   폰은 두 줄 위아래, 폴드 펼침·PC는 옆으로 두 칸(가운데 가는 세로 선) — journal.css.
  const act = (glyph, label, data, aria) => {
    const b = button('', data, 'row-act weekly-file-act'); b.setAttribute('aria-label', aria);
    const g = el('span', 'weekly-file-glyph', glyph); g.setAttribute('aria-hidden', 'true');
    b.append(g, el('span', 'weekly-file-act-t', label)); return b;
  };
  const draftGet = act('⤓', MENU_WORDS.download, 'hwpxDraftGet', word('주간 보고 초안 한글 파일 다운로드'));
  const finalPick = putUploadLabel(button('', 'hwpxFinalPick', 'row-act weekly-file-act'), '업로드'); finalPick.setAttribute('aria-label', '수정본 업로드');
  const finalGet = act('⤓', MENU_WORDS.download, 'hwpxFinalGet', '수정본 다운로드');
  const finalSwap = act('⇄', '바꾸기', 'hwpxFinalSwap', '수정본 바꾸기');
  const draftSub = el('span', 'weekly-file-sub'); draftSub.dataset.weeklyFileSub = 'draft';
  const finalSub = el('span', 'weekly-file-sub'); finalSub.dataset.weeklyFileSub = 'final';
  const fileRow = (key, icon, name, sub, acts) => {
    const row = el('div', 'weekly-file'); row.dataset.weeklyFile = key;
    const ico = iconNode(icon, {size:16, className:'weekly-file-ico'});
    const text = el('span', 'weekly-file-text'); text.append(el('b', 'weekly-file-name', name), sub);
    const box = el('span', 'weekly-file-acts'); box.append(...acts);
    row.append(ico, text, box); return row;
  };
  // WEEKLY-사업영역묶음 ①-b: 양식(지난주 확정본)에 자리가 없어 2. 1) 표 끝 새 줄로 넣은 내 사업영역 — 그 이름마다 한 줄 + 칸 고르기(있을 때만).
  const placeLine = el('div', 'journal-hwpx-place'); placeLine.dataset.hwpxPlace = ''; placeLine.hidden = true;
  placeLine.addEventListener('change', e => { const sel = e.target.closest?.('select[data-hwpx-place-pick]'); if (sel) pickPlace(sel.dataset.hwpxPlacePick, sel.value); });
  // 수정본(한글에서 고친 파일): 업로드하면 그 주 자료실 개인본을 그 파일로(같은 자료의 새 판 — 앞 판은 30일 동안 [이전 파일], 다음 주 바탕 = 이 판).
  // 그 주 행 draft.confirmed = {document_id, at, final:{at, file_name}}(서버). 아래 칸은 PC에서 파일을 끌어 놓아도 업로드.
  const finalInput = el('input'); finalInput.type = 'file'; finalInput.accept = '.hwp,.hwpx'; finalInput.hidden = true; finalInput.dataset.hwpxFinalFile = '';
  let finalBusy = false;
  finalInput.addEventListener('change', () => { const f = finalInput.files?.[0]; finalInput.value = ''; if (f) void upFinal(f); });
  body.append(placeLine, undoLine, fileParts);
  host.classList.add('weekly-confirm');
  const bar = el('div', 'weekly-confirm-bar weekly-files'); bar.dataset.weeklyConfirmBar = '';
  bar.append(fileRow('draft', 'doc', word('주간 보고 초안'), draftSub, [draftGet]), fileRow('final', 'edit', '내 수정본', finalSub, [finalGet, finalSwap, finalPick]));
  bar.addEventListener('dragover', e => { if (finalBusy || !e.dataTransfer?.types?.includes?.('Files')) return; e.preventDefault(); bar.classList.add('is-over'); });
  bar.addEventListener('dragleave', () => bar.classList.remove('is-over'));
  bar.addEventListener('drop', e => { bar.classList.remove('is-over'); const f = e.dataTransfer?.files?.[0]; if (!f || finalBusy) return; e.preventDefault(); void upFinal(f); });
  host.replaceChildren(body, status, bar, finalInput);
  // 칸 위 '확인할 것'은 보일 것이 있을 때만(겹친 칸·자리 고르기·일정표 다름·초안 소식 등). 이름은 예전 탭 칸 그리기를 부르던 곳을 그대로 쓰려고 둠.
  const shown = n => !!n && !n.hidden && !!n.textContent.trim();
  function paintTabs() { body.hidden = ![placeLine, undoLine, ...fileParts.children].some(shown); }
  // 5. 주요 일정 줄 제자리 고치기 상태(기기 메모리만): 열린 줄 하나 {start, key, form, focus, saving}, 표 아래 한 줄 {start, text, error}, AI로 다듬기 중.
  let schedEdit = null, schedNote = null, schedAi = false, schedNoteTimer = 0;
  const say = (text, kind = '') => { status.textContent = text || ''; status.dataset.kind = kind; };
  // WEEKLY-내양식자유변형 ⑤-3b: 화면 절 제목의 주인. 엔진과 같은 profile(저장된 '내 양식', 없으면 바탕 파일에서 읽은 양식)을 작업공간마다 하나 둔다.
  // 처음 부르면 '내 양식'을 한 번 읽고(engineForm — 던지지 않음), 없으면 그 주 바탕을 열어(ensure → load 가 바탕에서 읽음) 알게 된다.
  // 알게 되면 onBase 로 [주간 정리]를 다시 그린다. 코드에 박힌 제목은 없다 — 아직 모르면 null.
  let known = {ws:'', profile:null, read:null};
  const workspaceNow = () => rt?.context?.read?.()?.workspace?.id ?? '';
  const knowProfile = (profile, redraw = true) => {
    if (!profile) return;
    const ws = workspaceNow(), was = known.ws === ws ? known.profile : null;
    if (known.ws === ws) known.profile = profile; else known = {ws, profile, read:null};
    if (redraw && was !== profile) onBase(getWeek().start);
  };
  function formTitles() {
    const ws = workspaceNow();
    if (known.ws !== ws) known = {ws, profile:null, read:null};
    if (known.profile) return screenTitles(known.profile);
    if (state?.profile) { known.profile = state.profile; return screenTitles(state.profile); }
    if (!known.read) {
      const mine = known;
      mine.read = engineForm(rt).then(async form => {
        if (known !== mine) return;
        if (form.profile) { knowProfile(form.profile); return; }
        if (form.status === 'readFailed') { mine.read = null; return; } // 다음에 그릴 때 다시
        const week = getWeek().start;
        if (baseState(week) === 'none') return; // 바탕이 없는 사람은 [주간 정리] 대신 백지(journal.js) — 제목이 필요 없다
        const opened = await ensure(); // load 가 바탕에서 읽은 profile 을 알린다(knowProfile)
        if (known === mine && opened?.profile) onBase(getWeek().start);
      }).catch(() => { if (known === mine) mine.read = null; });
    }
    return null;
  }
  // 복사처럼 제목이 꼭 있어야 할 때: 읽기가 끝날 때까지 기다린다. 끝내 모르면 null(부르는 쪽은 하지 않고 한 줄).
  async function readTitles() {
    const now = formTitles();
    if (now) return now;
    await known.read?.catch?.(() => {});
    return formTitles() ?? (await ensure().then(s => (s?.profile ? screenTitles(s.profile) : null), () => null));
  }
  // 상태 줄·알림 글에 쓰는 제목(바탕을 연 뒤라 profile 이 있다). 없으면 빈 글.
  const titles = () => screenTitles(state?.profile ?? known.profile) ?? NO_TITLES;
  const sayRetry = (text, again) => { say(text, 'error'); formRetry = again; status.append(' ', button('다시 시도', 'hwpxFormRetry')); };
  const lazy = () => lib || (lib = Promise.all([import('./weekly-hwpx/draft.mjs'), import('./hwp-drive.js')]).then(([draft, drive]) => ({draft, drive})));

  // 바탕을 닫는다(주가 바뀜). 고치던 것은 닫기와 같이 저장. 맨 위 한 줄·확정 버튼 줄은 그대로(draft 로 다시 그림).
  // 아직 여는 중인 열기도 함께 끝낸다: run(fromLibrary·load 차례)과 sourceRun(ensure 차례)을 올려 옛 열기는 바탕·상태 줄을 건드리지 않는다.
  function close(message = '') {
    if (state?.store?.dirty) void saveDraft(state);
    if (state?.store) { clearTimeout(state.store.timer); clearTimeout(state.store.retryTimer); state.store.retryTimer = null; }
    run++; sourceRun++; state = null; weekDraft = null; flight = null; engine?.close(); engine = null; paintDraft(); undoLine.hidden = true;
    groupsKey = ''; groupsAsked = ''; openFailed.delete(getWeek().start); // S67-31: 다시 연 판의 2. 1) 묶음이 옛 판과 같아도 다시 그리게 알린다
    schedEdit = null; schedNote = null; schedAi = false; clearTimeout(schedNoteTimer);
    opened = false; fileParts.replaceChildren(); say(message); paintTop(); paintConfirm(); renderRequestNote(); paintPlace();
  }
  // WEEKLY-내양식자유변형 핫픽스 ①(11/15 ★급★): 바탕(자료실 개인·팀 확정본) 있는지 주마다 한 번 본다. 없으면 [주간 보고]는 백지 + 올리기 한 줄
  // (journal.js) — 바탕이 없는 새 가입자에게 코드에 박힌 다른 팀 양식(항목 이름·표 칸)을 보이지 않는다. 못 읽으면 'unknown'(지금처럼 그림).
  const baseKnown = new Map(), baseFlight = new Set();
  // 2. 1) 요약표가 '묶음을 아직 기다려야 하나'를 알려면 읽기·열기가 끝났는지(성공이든 실패든)를 알아야 한다 — 실패한 주는 더 기다리지 않고 지금 모양으로 그린다.
  const baseFailed = new Set(), openFailed = new Set();
  // 그 주 바탕 찾기 한 번을 바탕 열기(fromLibrary)와 나눠 쓴다 — 자료실 읽기가 늘지 않게. 열기가 한 번 쓰면 버린다(다음 열기는 새로 읽음).
  const basePick = new Map();
  function pickFor(week) {
    if (basePick.has(week)) return basePick.get(week);
    baseFlight.add(week);
    const p = latestBase(rt, reportDay(week));
    basePick.set(week, p);
    const was = baseKnown.get(week);
    let failedNow = false;
    p.then(pick => { baseKnown.set(week, pick?.doc ? 'some' : 'none'); }, () => { if (basePick.get(week) === p) basePick.delete(week); if (!baseFailed.has(week)) { baseFailed.add(week); failedNow = true; } })
      .finally(() => { baseFlight.delete(week); if ((baseKnown.get(week) !== was || failedNow) && getWeek().start === week) onBase(week); });
    return p;
  }
  const takePick = week => { const p = pickFor(week); basePick.delete(week); return p; };
  function baseState(week) {
    if (state && state.start === week) return 'some';
    return baseKnown.get(week) ?? 'unknown';
  }
  function checkBase(week) {
    if (!week || baseKnown.has(week) || baseFlight.has(week) || (state && state.start === week)) return;
    void pickFor(week).catch(() => {});
  }
  // 그 주 바탕을 연다(이미 열려 있으면 그대로). 그 주 임시저장에 바탕 자료가 적혀 있으면 그것을, 없으면 자료실 최신 개인본(없으면 팀 확정본).
  // 반환: 열렸으면 state, 못 열었으면 null(까닭은 상태 줄).
  function ensure() {
    const week = getWeek().start;
    if (state && state.start === week) return Promise.resolve(state);
    if (flight?.week === week) return flight.promise;
    // 이 열기 차례(ticket): 기다리는 사이 상자가 닫혔거나(주 바뀜) 보이는 주가 바뀌었으면 여기서 멈춘다.
    // 멈추지 않으면 나중에 깨어난 옛 열기가 새 열기를 밀어내고 상태 줄·바탕을 덮는다(S47-58).
    const ticket = sourceRun, stale = () => ticket !== sourceRun || getWeek().start !== week;
    const promise = (async () => {
      const {draft} = await lazy();
      if (stale()) return null;
      if (!draft.canCompress()) { say(TEXT.noBrowser, 'error'); return null; }
      const saved = await readDraftFor(week);
      if (stale()) return null;
      const d = saved?.row?.draft, p = d?.proposed?.base ?? null, b = d?.base ?? null;
      const id = p?.document_id ?? (b?.from === 'library' ? b.document_id : '');
      // 옛 '기기 파일' 바탕(고르는 길은 없앰, 사용자 11/29 07:19)으로 저장된 주는 자료실 최신 바탕을 찾아 연다 — 임시저장 칸 줄은 그대로 얹힌다.
      await fromLibrary(id ? {id, file_name:b?.document_id === id ? b?.file_name ?? '' : '', title:b?.document_id === id ? b?.title ?? '' : '', from:p?.from ?? ''} : null);
      return !stale() && state && state.start === week ? state : null;
    })().finally(() => {
      if (flight?.promise === promise) flight = null; paintTop(); paintConfirm();
      // 열기가 끝났다(열렸든 못 열었든): 2. 1) 요약표가 기다리던 묶음을 알려 준다 — 못 연 주는 openFailed 로 더 기다리지 않게. 닫혀서 멈춘 열기는 알리지 않는다.
      if (ticket === sourceRun) { if (!(state && state.start === week)) openFailed.add(week); onFlow(); }
    });
    flight = {week, promise};
    paintTop();
    return promise;
  }
  // 맨 위 한 줄(읽기만): 일시 · 담당 팀원 칸 이름 · 바탕 · 저장 시각. 바탕을 열기 전에는 그 주 draft 값(이름은 고친 이름만)으로.
  function paintTop() {
    const week = getWeek(), row = week.row ?? null, d = row?.draft ?? null, s = state && state.start === week.start ? state : null;
    const date = s ? s.date : (d?.date || (week.start ? reportDateText(week.start) : ''));
    const me = s ? s.me : (d?.me_from === 'typed' ? d.me : '');
    const from = s ? s.baseKind : (d?.proposed?.base?.from ?? '');
    const base = from === 'personal' ? '개인 확정본' : from === 'file' ? '기기 파일' : from ? '팀 확정본' : '';
    // WEEKLY-일정정돈 C(사용자 11/29 07:18 "맨 윗줄 줄바꿈 거슬리고"): 폰 412에서도 한 줄 — '11.30.(월) · 이름 · 바탕 11.27. 개인 확정본'(길면 바탕 부분부터 말줄임),
    //   '■ 일시'·연도는 화면에서 뺀다(한글 파일 ■ 일시 글은 그대로 s.date). 흐린 작은 글자·굵기 보통, 오른쪽 '저장 HH:MM' 은 잘리지 않는다.
    const piece = (cls, text) => el('span', `weekly-flow-top-part ${cls}`, text);
    const parts = [piece('weekly-flow-top-date', shortReportDate(date) || '—')];
    parts[0].title = date || '';
    if (me) { const name = piece('weekly-flow-top-me', me); const from = s ? s.meFrom : 'typed'; if (ME_FROM[from]) { name.title = ME_FROM[from]; name.dataset.hwpxMe = from; } parts.push(name); }
    const baseText = flight && !s ? '바탕 여는 중…' : base ? `바탕 ${s?.baseDate ? `${shortDocDate(s.baseDate)} ` : ''}${base}` : '';
    if (baseText) { const b = piece('weekly-flow-top-base', baseText); b.title = baseText; parts.push(b); }
    topText.replaceChildren(...parts.flatMap((p, i) => (i ? [el('span', 'weekly-flow-top-sep', '·'), p] : [p])));
    const kids = topLine.children;
    if (kids.length !== 2 || kids[0] !== topText || kids[1] !== draftLine) topLine.replaceChildren(topText, draftLine);
    paintDraft();
  }
  // 그 주 개인본 기록(그 주 행 draft.confirmed): 열린 상자 값이 먼저, 없으면 그 주 행 값.
  function weekConfirmed() {
    const week = getWeek();
    return (state && state.start === week.start ? state.store?.confirmed : null) ?? week.row?.draft?.confirmed ?? null;
  }
  // 아래 칸 단추(WEEKLY-아래칸파일만): 수정본이 있으면 [수정본 받기]·[수정본 교체], 없으면 [수정본 업로드]. 쓰지 않는 단추는 흐리게가 아니라 아예 없다.
  // 만들거나 올리는 동안은 글자로 알리고 누름은 막는다.
  function paintConfirm() {
    const c = weekConfirmed(), has = !!(c?.final && c.document_id), busy = !!state?.building || finalBusy;
    finalPick.hidden = has; finalGet.hidden = !has; finalSwap.hidden = !has;
    finalGet.title = has ? `${c.final.file_name} · ${mdhm(c.final.at)} 업로드` : '';
    finalSub.textContent = finalBusy ? '업로드하는 중…' : has ? `${c.final.file_name} · ${mdhm(c.final.at)}` : '아직 없음';
    finalSub.title = has ? c.final.file_name : '';
    // 초안은 이 화면이 실시간 저장하는 그 주 임시저장 — 마지막 저장 시각(열린 상자 값이 먼저, 없으면 그 주 행).
    paintDraftSub();
    for (const b of [draftGet, finalPick, finalGet, finalSwap]) b.disabled = busy;
    paintTabs();
  }
  // 모든 임시저장 쓰기 소식(weekly-draft-store.js writeWeekDraft)을 한 곳에서 받는다: 진행 중 쓰기 수·마지막 저장 시각·실패.
  const net = {start:'', pending:0, savedAt:null, failed:false};
  watchDraftWrites(e => {
    if (!e?.start) return;
    if (e.state === 'saved') savedGroups.forget(); // 서버 칸(고른 자리·첫 초안)이 바뀌었을 수 있다 — 다음에 물을 때 다시 읽는다(보여 준 묶음은 그대로)
    if (net.start !== e.start) Object.assign(net, {start:e.start, pending:0, savedAt:null, failed:false});
    if (e.state === 'saving') { net.pending++; net.failed = false; }
    else {
      net.pending = Math.max(0, net.pending - 1);
      if (e.state === 'saved') { net.failed = false; if (e.row?.saved_at) net.savedAt = e.row.saved_at; }
      else if (e.state === 'failed') net.failed = true;
    }
    try { if (getWeek().start === e.start) paintDraftSub(); } catch { /* 아직 주를 모름 */ }
  });
  // 아래 칸 초안 줄: 어느 길(상자·칸 바로 쓰기)로 저장했든 가장 나중 저장 시각(상자 값과 그 주 행 값 중 나중 것).
  // 저장 중·못 함은 성공 시각으로 가리지 않고 그대로 보인다(같은 줄, 자리 그대로).
  function paintDraftSub() {
    const week = getWeek(), st = state && state.start === week.start ? state.store : null;
    const w = net.start === week.start ? net : null;
    const saved = [st?.savedAt, week.row?.saved_at, w?.savedAt].filter(Boolean).map(String).sort().pop() ?? null;
    const storeFailed = !!st && st.status === 'failed', failed = storeFailed || !!w?.failed;
    let text;
    if (state?.building) text = '초안 만드는 중…';
    else if (storeFailed && st.retryTimer) text = DRAFT_TEXT.failedSub;
    else if (failed) text = DRAFT_TEXT.failedStop;
    else if ((w?.pending ?? 0) > 0 || (st && st.status !== 'missing' && (st.flight || st.dirty))) text = DRAFT_TEXT.saving;
    else text = saved ? `자동 저장 · ${savedLabel(saved)}` : '자동 저장';
    if (draftSub.textContent !== text) draftSub.textContent = text;
    draftSub.dataset.kind = failed ? 'error' : '';
  }
  // S69-67 WEEKLY-저장폴더: 자료실에 저장된 주간보고 자료를 사람마다 고른 저장 폴더에(weekly-save-folder.js — 처음 한 번 묻기, 안 고르면 지금처럼).
  // 저장·내려받기는 기다리지 않는다(폴더 넣기가 안 돼도 저장은 그대로).
  // 요청 3838 LB4: target = 저장 전에 정한 폴더(weeklyTargetOf — 연도 폴더 포함). 서버가 이미 그 폴더에 만들었으면 'same'(쓰기 없음).
  function toWeeklyFolder(docId, target = '') {
    if (!docId) return;
    void import('./weekly-save-folder.js').then(m => m.fileWeeklyReport({docId:String(docId), rt, target:String(target || '')})).catch(() => { /* 폴더 밖에 남음 */ });
  }
  // 요청 3838 LB4(사용자 결정 12/9 13:58): 내 주간 보고 파일은 처음부터 업무 자료의 '내 주간 보고' 저장 폴더(보고일 해의 연도 폴더)에 만든다 — 드라이브 자리도 그 폴더.
  // 폴더를 정하지 않았으면 null(지금처럼 저장 뒤 한 번 묻는다). 못 읽어도 저장은 그대로.
  const weeklyTargetOf = start => import('./weekly-save-folder.js').then(m => m.weeklyTarget({rt, kind:'personal', day:reportDay(start)})).then(f => f?.id || '').catch(() => '');
  // [수정본 업로드]·[수정본 교체]: 그 파일을 이번 주 개인본(최종본)으로 — 그 주 개인본이 있으면 새 판으로 바꾸고, 없으면 새로 저장한다. 묻지 않는다(앞 판은 30일 [이전 파일]).
  async function upFinal(file) {
    const week = getWeek(), c = weekConfirmed();
    if (finalBusy) return;
    const {draft, drive} = await lazy();
    if (!drive.isHwpName(file.name)) { say(TEXT.notHwp, 'error'); return; }
    if (file.size > MAX_BYTES) { say(TEXT.tooBig, 'error'); return; }
    const bytes = new Uint8Array(await file.arrayBuffer()), kind = draft.hwpKind(bytes);
    if (!kind) { say(TEXT.notHwp, 'error'); return; }
    if (kind !== 'hwpx' && draft.hwp5Header(bytes)?.password) { say(TEXT.locked, 'error'); return; }
    if (getWeek().start !== week.start) return;
    finalBusy = true; paintConfirm(); say('수정본을 업무 자료에 업로드하는 중…');
    try {
      const target = await weeklyTargetOf(week.start);
      let result = c?.document_id ? await drive.replaceWeeklyReport(bytes, {fileName:file.name, documentId:c.document_id}, {rt}) : null;
      if (!result || result.kind === 'gone') result = await drive.saveWeeklyReport(bytes, {fileName:file.name, title:fileNameTitle(file.name), documentDate:reportDay(week.start), folderId:target}, {rt});
      if (result.kind !== 'created' && result.kind !== 'replaced') { say(`업무 자료에 저장하지 못했어요 — ${result.message}`, 'error'); return; }
      const id = String(result.document?.id || c?.document_id || '');
      toWeeklyFolder(result.document?.id || id, target);
      const now = new Date().toISOString(), next = {document_id:id, at:c?.at ?? now, final:{at:now, file_name:String(file.name).slice(0, 200)}};
      const open = state && state.start === week.start ? state : null;
      if (open?.store) { open.store.confirmed = next; afterFinal(open, !!c?.document_id); clearTimeout(open.store.timer); await saveDraft(open); }
      else {
        const r = await changeWeekDocs({start:week.start, known:week.row ?? null, change:d => ({...(d ?? {}), confirmed:next})}, rt);
        if (r.missing) { say('업무 자료에는 저장했지만 임시저장 칸이 아직 준비되지 않아 기록하지 못했어요.', 'error'); return; }
        onDraft?.(week.start, r.row);
      }
      const saved = `"${file.name}"을(를) 이번 주 수정본으로 저장했어요. 다음 주 바탕이 돼요.`;
      say(saved, 'ok');
      // WEEKLY-수기수정본(요청 3661): 3. 2)·4. 1) 칸은 다음 주부터 조직 기록 창에서 다시 만든다 — 수정본에 새로 쓴 그 칸 줄을 조직 기록으로 채운다.
      if (isRecordWeek(week.start)) void fillOrgsFrom(week.start, bytes, kind, file.name, saved);
    } catch { say('업무 자료에 저장하지 못했어요. 잠시 뒤 다시 해 주세요.', 'error'); }
    finally { finalBusy = false; paintConfirm(); }
  }
  // 수정본 → 조직 기록 채우기(weekly-final-fill.js). 기준은 그 주에 Web2가 내준 초안 줄(draft.issued — 원장 자동 기록과 같은 기준).
  // 채운 줄이 있으면 상태 줄 끝에 [되돌리기](채운 기록을 휴지통으로). 못 읽거나 채울 줄이 없으면 저장 안내는 그대로 둔다. 글은 로그에 쓰지 않는다.
  let fillRun = 0, fillUndo = null;
  async function fillOrgsFrom(start, bytes, kind, name, saved) {
    const mine = ++fillRun; fillUndo = null;
    const still = () => mine === fillRun && getWeek().start === start;
    const tell = (text, kind2 = 'ok', undo = null) => {
      if (!still()) return;
      say(`${saved} ${text}`, kind2);
      if (undo) { fillUndo = undo; status.append(' ', button('되돌리기', 'hwpxFillUndo')); }
    };
    let report, lines, issued;
    try {
      const {draft} = await lazy();
      let hwpx = bytes;
      if (kind !== 'hwpx') { engine ||= createEngine(); hwpx = await engine.toHwpx(bytes, name); }
      const pkg = await draft.openConfirmed(hwpx);
      const form = await engineForm(rt);
      const profile = form.profile ?? baseForm(pkg, draft).profile;
      if (!profile) { tell(word('양식을 읽지 못해 조직 기록에는 채우지 않았어요.'), 'error'); return; }
      report = draft.finalReport(pkg, {profile});
      lines = (await draft.issuedFrom(hwpx, new Date().toISOString(), undefined, {profile}))?.lines ?? [];
      const read = await readWeekDraft(start, rt);
      issued = read.missing ? null : read.row?.draft?.issued ?? null;
    } catch { tell(word('수정본의 조직 줄을 읽지 못해 조직 기록에는 채우지 않았어요.'), 'error'); return; }
    if (!still()) return;
    const {fillFromFinal} = await import('./weekly-final-fill.js');
    const r = await fillFromFinal({rt, week:start, report, lines, issued});
    if (r.status === 'read_failed') { tell(word('조직 기록을 읽지 못해 채우지 않았어요.'), 'error'); return; }
    if (r.status === 'no_baseline') { tell(word('받은 초안 기록이 없어 조직 기록에는 채우지 않았어요.')); return; }
    if (r.status !== 'ok') { tell(word('수정본이 받은 초안과 많이 달라 조직 기록에는 채우지 않았어요.')); return; }
    const n = r.created.length, skipped = r.counts?.no_org ?? 0;
    const tail = [skipped ? word(`조직을 찾지 못한 줄 ${skipped}개는 넣지 않았어요.`) : '', r.failed ? `${r.failed}줄은 남기지 못했어요.` : ''].filter(Boolean).join(' ');
    if (!n) { if (tail) tell(tail, r.failed ? 'error' : 'ok'); return; }
    tell(`${word(`새로 쓴 조직 줄 ${n}개를 조직 기록에도 남겼어요.`)}${tail ? ` ${tail}` : ''}`, r.failed ? 'error' : 'ok', r.created);
  }
  // [수정본 받기]: 업로드한 수정본 파일 그대로(자료실 그 주 개인본의 지금 판).
  async function getFinal() {
    const c = weekConfirmed();
    if (!c?.final || !c.document_id || finalBusy) return;
    finalBusy = true; paintConfirm();
    try {
      const {drive} = await lazy();
      const {bytes, info} = await drive.openHwpFromDrive({kind:'library', document:{id:c.document_id}}, {rt});
      const name = c.final.file_name || `주간보고_수정본.${info.format}`;
      download(bytes, name, info.format === 'hwpx' ? HWPX_TYPE : HWP_TYPE);
      say(`"${name}"을(를) 다운로드했어요.`, 'ok');
    } catch (error) { say(error?.kind ? error.message : '수정본을 받지 못했어요. 잠시 뒤 다시 해 주세요.', 'error'); }
    finally { finalBusy = false; paintConfirm(); }
  }

  // pinned: the confirmed report the week's draft was made on ([이어서 고치기] opens the same one again).
  async function fromLibrary(pinned = null) {
    const mine = ++run;
    say('업무 자료에서 확정본을 찾는 중…');
    try {
      const day = reportDay(getWeek().start);
      // [이어서 고치기]는 그때 바탕을 다시 연다. 그것이 지금 고른 개인본이면 팀 확정본 참고 표시도 함께 본다.
      const week = getWeek().start, lookup = () => (reportDay(week) === day ? takePick(week) : latestBase(rt, day));
      const pick = pinned ? (confirmed !== undefined ? confirmed : await lookup().catch(() => null)) : (confirmed !== undefined ? confirmed : await lookup());
      const chosen = pinned ? (pick?.doc?.id === pinned.id ? pick : {doc:pinned, from:pinned.from === 'personal' ? 'personal' : 'confirmed', team:null}) : pick;
      const found = chosen?.doc ?? null;
      if (mine !== run) return;
      if (!found) { say(TEXT.noConfirmed(), 'error'); return; }
      const {drive} = await lazy();
      if (found.file_name && !drive.isHwpName(found.file_name)) { say(TEXT.notHwp, 'error'); return; }
      say('바탕을 여는 중…');
      const {bytes, info} = await drive.openHwpFromDrive({kind:'library', document:{id:found.id}}, {rt});
      if (mine !== run) return;
      const personal = chosen.from === 'personal';
      await load(bytes, found.file_name, info.format, `업무 자료${personal ? ' 개인 확정본' : ''} · ${found.title || found.file_name}`, mine, {from:'library', document_id:String(found.id), file_name:String(found.file_name || ''), title:String(found.title || '')}, personal ? 'personal' : 'confirmed');
      if (mine !== run || !state) return;
      state.baseDate = String(found.document_date ?? ''); paintTop(); // 맨 위 줄 '바탕 11.27. 개인 확정본'(WEEKLY-일정정돈 C)
      if (personal && teamIsNewer(found, chosen.team)) void loadTeamChanges(state, chosen.team);
      if (personal) void learnFromLibrary(state, found);
    } catch (error) {
      if (mine === run) say(error?.kind ? error.message : TEXT.readFailed, 'error');
    }
  }
  async function hwpxPackage(file) {
    const {draft, drive} = await lazy();
    if (!file || !drive.isHwpName(file.name)) return {error:TEXT.notHwp};
    if (file.size > MAX_BYTES) return {error:TEXT.tooBig};
    let bytes = new Uint8Array(await file.arrayBuffer());
    const kind = draft.hwpKind(bytes);
    if (!kind) return {error:TEXT.notHwp};
    if (kind !== 'hwpx') {
      if (draft.hwp5Header(bytes)?.password) return {error:TEXT.locked};
      engine ||= createEngine();
      try { bytes = await engine.toHwpx(bytes, file.name); }
      catch (error) {
        const why = draft.engineReason(error);
        if (why !== '파일을 열지 못함') { engine?.close(); engine = null; }
        return {error:TEXT.engineFailed};
      }
    }
    return {pkg:await draft.openConfirmed(bytes)};
  }
  // Confirmed report bytes → team report + blank template → my base. Nothing is shown from the file but my own rows.
  async function load(bytes, name, format, source, mine, baseInfo, baseKind = baseInfo?.from === 'file' ? 'file' : 'confirmed') {
    const {draft} = await lazy();
    // ⑤-2: 저장된 '내 양식'을 바탕 열기와 함께 읽는다(던지지 않음 — 못 읽으면 바탕을 열지 않고 [다시 시도]).
    const formRead = engineForm(rt);
    try {
      let hwpx = bytes;
      // WEEKLY-한글파일다듬기 ②: 이름이 아니라 내용으로 고른다. 내용이 HWPX(ZIP)면 이름이 .hwp여도 엔진 없이 열고, 암호 걸린 HWP 5는 엔진에
      // 넣지 않는다(숨은 칸막이 안에서 암호 묻는 창이 답을 기다리다 시간 초과로 끝나기 때문). 한글 파일이 아니면 고를 수 있는 파일 안내.
      const kind = draft.hwpKind(bytes);
      if (!kind) { if (mine === run) say(TEXT.notHwp, 'error'); return; }
      if (kind !== 'hwpx') {
        if (draft.hwp5Header(bytes)?.password) { say(TEXT.locked, 'error'); return; }
        say('HWP를 한글 파일(.hwpx)로 바꾸는 중…(처음엔 조금 걸려요)');
        engine ||= createEngine();
        try { hwpx = await engine.toHwpx(bytes, name); }
        catch (error) {
          const why = draft.engineReason(error);
          console.warn('weekly hwpx: HWP conversion failed', why);
          // A converter that did not start or ran out of time is not kept: the next try makes a new one.
          if (why !== '파일을 열지 못함') { engine?.close(); engine = null; }
          if (mine === run) say(`${TEXT.engineFailed} (${why})`, 'error');
          return;
        }
        if (mine !== run) return;
      }
      const pkg = await draft.openConfirmed(hwpx);
      const form = await formRead;
      if (mine !== run) return;
      // ⑤-3(사용자 결정 11/17 '나'): 쓸 '내 양식'이 없으면(none·broken·missing) 바탕 파일에서 양식을 읽어 그것으로 연다(글자는 파일 그대로).
      // 읽기 실패는 기본값 대신 한 줄 + [다시 시도]. 바탕에서 양식을 읽지 못하면 추측해 열지 않고 한 줄.
      if (form.status === 'readFailed') { sayRetry(form.note, () => load(bytes, name, format, source, ++run, baseInfo, baseKind)); return; }
      const fromBase = form.profile ? null : baseForm(pkg, draft);
      if (fromBase && !fromBase.profile) { say(fromBase.note, 'error'); return; }
      const profile = form.profile ?? fromBase.profile;
      const {team, template} = fromBase?.prepared ?? draft.prepareConfirmed(pkg, {profile});
      const week = getWeek();
      const [context, saved, carriedLayout, carriedPlaces] = await Promise.all([readContext(rt, week.start).catch(() => ({me:'', organizations:[], orgFallback:true, orgFailed:true})), readDraftFor(week.start), readCarriedLayout(week.start, rt), readCarriedPlaces(week.start, rt)]);
      if (mine !== run) return;
      const who = draft.resolveMe(team, context.me);
      state = {draft, team, template, source, start:week.start, me:who.me, meFrom:who.from, meResolved:who.me, meResolvedFrom:who.from, date:draft.reportDate(reportDay(week.start)), context,
        myOrgs:draft.orgNames(context.organizations), aliases:new Map(context.organizations.map(o => [o.name, Array.isArray(o.aliases) ? o.aliases : []])), edits:null, built:null, saved:null, titles:new Map(), drops:new Map(), titleRun:0};
      state.defaultDate = state.date;
      state.baseKind = baseKind;
      state.profile = profile; knowProfile(profile, false); // ⑤-3b: 화면 절 제목도 같은 양식(다시 그리기는 여는 쪽이). 같은 양식으로 팀 확정본 참고·[확정] 파일 만들기까지(⑤-2)
      // 3. 2) 투쟁 사업장 구성: 이 주 것 > 지난주에서 이어 쓴 것. 이 주에 구성이 생기면(바꾸면) layoutOwn.
      const ownLayout = draftSiteLayout(saved?.row?.draft);
      state.carriedLayout = carriedLayout; state.layout = ownLayout ?? carriedLayout; state.layoutOwn = !!ownLayout;
      // ①-b 양식에 없는 사업영역의 고른 자리: 이 주 것 > 지난주에서 이어 쓴 것(고르면 이 주 draft.places 로 저장).
      state.places = readExtras(saved?.row?.draft).places ?? carriedPlaces ?? null; state.placeAsk = [];
      state.hq = draftHq(saved?.row?.draft);
      state.discuss = draftDiscuss(saved?.row?.draft);
      state.owners = draftOwners(saved?.row?.draft); // 사업요약표 담당 칸 직접 쓴 값(미리보기가 씀) — 이 상자는 읽은 그대로 다시 실어 보내고 파일 담당 칸에 넣음
      state.hand = draftHand(saved?.row?.draft); // 5. 주요 일정·참고 손으로 더한 줄(weekly-hand.mjs) — 이 상자는 읽은 그대로 다시 실어 보냄(파일 표에는 model.calendar 로 들어감)
      rebase();
      await attachDraft(state, baseInfo, saved);
      if (mine !== run) return;
      carry(week);
      say(form.note);
      // ⑤-3(사용자 결정 11/17 '나'): 자료실 바탕에서 읽은 양식을 '내 양식'에 한 번 저장한다(깨진 양식이면 그 행을 고침).
      // 기기 파일로만 연 경우·표 준비 전·상자 칸 이름을 알 수 없는 주(savable false)는 저장하지 않는다. 실패해도 화면은 그대로, 상태 줄 한 줄.
      if (fromBase?.savable && baseInfo?.from === 'library' && (form.status === 'none' || form.status === 'broken')) {
        const s = state;
        void saveBaseForm({form:fromBase.form, known:form.status === 'broken' ? form.row : null}, rt).then(r => { if (r.note && state === s && !status.textContent) say(r.note); });
      }
      // 환류학습 3: 그 주 처음 초안이 아직 없으면(처음 연 주) AI 초안을 한 번 쓴다(기록을 다 읽은 뒤 — renderMaterial). 있으면 그대로.
      state.ai = {status:state.store?.extras?.proposed ? (state.store.extras.proposed.ai ? 'done' : 'base') : 'wait', note:''};
      if (state.store?.status === 'missing' || state.store?.status === 'readFailed') state.ai.status = 'base';
      renderEdit();
    } catch (error) {
      if (mine === run) say(error?.code ? error.message : '확정본을 읽지 못했어요. 아무것도 만들지 않았어요.', 'error');
    }
  }
  // ---- 환류학습 1: 팀 확정본에서 바뀜(참고용) ----
  // 바탕이 개인본일 때, 그보다 나중에 나온 팀 확정본의 내 칸 글과 다르면 칸 옆에 작은 '확정본에서 바뀜'(눌러 그 글 보기·[이 글로 바꾸기]).
  // 열지 못하면 조용히 표시하지 않는다(바탕은 개인본 그대로).
  const rawCells = (s, team) => baseCells(s.draft, team, {me:s.me, myOrgs:s.myOrgs, orgList:s.context.orgFailed ? null : s.context.organizations, date:s.date});
  async function hwpxBytes(bytes, name) {
    if (state?.draft.hwpKind(bytes) === 'hwpx') return bytes;
    if (state?.draft.hwp5Header(bytes)?.password) throw new Error('locked');
    engine ||= createEngine();
    return engine.toHwpx(bytes, name);
  }
  // ---- S53-16 WEEKLY-환류정교화: 자료실 개인 확정본(앱 밖에서 한글로 더 다듬어 올린 판)에서도 배우기 ----
  // 이번 주 바탕이 지난주 개인 확정본이면, 이미 연 그 판의 칸 글을 지난주 '최종'으로 보고 지난주 처음 초안(proposed)과 다시 견준다(libraryFeedback).
  // 그 결과를 지난주 행 draft.feedback 에 쓴다 — 서버 AI 초안·줄 제안이 앞 주들의 고침 기록을 읽으므로 다음 초안이 손본 꼴을 배운다.
  // 바탕 파일을 다시 열지 않고(이미 연 것), 지난주 행 읽기 한 번 + 쓰기 한 번(바뀔 때만). 화면을 기다리게 하지 않는다. 글은 owner 전용 행에만, 로그는 숫자도 남기지 않는다.
  const weekBefore = start => { const d = new Date(`${start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 7); return d.toISOString().slice(0, 10); };
  async function learnFromLibrary(s, doc) {
    try {
      if (!s?.team || !doc?.id) return;
      const prev = weekBefore(s.start), day = String(doc.document_date ?? '');
      if (day && day !== reportDay(prev)) return; // 바로 앞 주 보고일의 판만(오래된 판으로 기록을 덮지 않게)
      const read = await readWeekDraft(prev, rt);
      if (read.missing || !read.row) return;
      const next = libraryFeedback({extras:readExtras(read.row.draft), week:prev, at:nowIso(), final:rawCells(s, s.team), doc:String(doc.id)});
      if (!next) return;
      await changeWeekDocs({start:prev, known:read.row, change:draft => putExtras({...(draft ?? {})}, {...readExtras(draft), feedback:next})}, rt);
    } catch { /* 배우기는 덤 — 실패해도 바탕·화면은 그대로 */ }
  }

  async function loadTeamChanges(s, teamDoc) {
    try {
      const {drive} = await lazy();
      if (!drive.isHwpName(teamDoc.file_name)) return;
      const {bytes} = await drive.openHwpFromDrive({kind:'library', document:{id:teamDoc.id}}, {rt});
      const {team} = s.draft.prepareConfirmed(await s.draft.openConfirmed(await hwpxBytes(bytes, teamDoc.file_name)), {profile:s.profile});
      if (state !== s) return;
      s.teamDiff = teamChanges(rawCells(s, s.team), rawCells(s, team));
      s.teamTitle = String(teamDoc.title || teamDoc.file_name || '');
      paintTeam();
    } catch { /* 참고 표시만 없음 */ }
  }
  // '확정본에서 바뀜'은 칸 줄을 그리는 weekly-flow-cells.js 가 그 칸 아래에 그린다(team(start)로 읽음). 여기서는 다시 그리라고만 알린다.
  function paintTeam() { if (state?.teamDiff) onFlow(); }
  // 환류학습 2: 그 주 처음 만든 초안 칸 글(proposed). 서버에 따로 쓰지 않고 다음 임시저장·[확정] 때 함께 실린다.
  const nowIso = () => new Date().toISOString();
  function cellsNow(s, from = 'edits') {
    return new Map([...s.cellAt].map(([id, at]) => [id, from === 'initial' ? [...(s.initial.get(id) ?? [])] : [...(s.edits[at.section].get(at.index) ?? [])]]));
  }
  const proposedNow = s => proposedOf({at:nowIso(), baseKind:s.baseKind, baseInfo:s.baseInfo, cells:cellsNow(s, 'initial')});

  // 내 사업영역 이름(사업 목록 1단, 순서대로). 사업 목록을 아직 못 읽었으면 빈 목록(바탕 그대로).
  // S67-30: 주간보고에서 뺀 사업영역·다른 칸 안으로 넣은 사업영역은 자기 줄이 없다(빈 내 줄을 더하지 않음, weekly-area-layout.mjs).
  const areaNames = (s = state) => { const lay = areaLayout(placesOf(s)); return (getWeek().model?.summary?.names ?? []).filter(n => !outOfReport(lay, n)); };
  // 바탕을 연 뒤에 사업 목록이 읽혀 아직 줄이 없는 사업영역이 생겼는지.
  const needAreas = s => !!s?.draft && s.draft.missingAreas(s.rows ?? [], areaNames(s)).length > 0;
  // (Re)build my base from the team report for the current name; edits start from the base lines.
  function rebase() {
    const {draft, team} = state;
    state.base = draft.startDraft(team, {me:state.me, myOrgs:state.myOrgs, orgList:state.context.orgFailed ? null : state.context.organizations, date:state.date});
    // WEEKLY-한흐름확정 ③: 내 사업영역(사업 목록) 가운데 바탕 요약 표에 내 줄이 없는 것은 빈 내 줄을 더한다(이 주 기록이 없어도 칸이 모두 들어감).
    // 바탕에 원래 있던 내 줄 수(0이면 '이 이름을 찾지 못했어요' — 더한 줄과 상관없이 이름 확인을 알린다).
    const own = draft.editableRows(state.base, state.me);
    state.ownRows = own.length;
    state.base = draft.withAreaRows(state.base, draft.missingAreas(own, areaNames(), {places:placesOf(state)}), state.me);
    state.rows = draft.editableRows(state.base, state.me);
    state.orgs = draft.editableOrgs(state.base, 'orgs');
    // ORG-쟁의단계 ②: 투쟁 사업장 표는 쟁의 단계에서 채운다(draft.applySiteStages). 단계를 읽지 못했으면 바탕 그대로.
    const st = state.context.stages, stage = draft.applySiteStages(state.base, {orgs:state.context.orgFailed || state.context.orgFallback ? [] : state.context.organizations, stages:st?.status === 'ready' ? st.stages : [], histories:st?.histories, weekStart:state.start});
    state.base = stage.base; state.stageFixes = stage.fixes;
    // 구성에 넣은 사업장이 바탕에 없으면 빈 칸으로 더한다(내 담당 조직 이름만).
    const add = missingSites(draft.editableOrgs(state.base, 'sites'), state.layout, state.context.organizations.map(o => o.name));
    if (add.length) state.base = {...state.base, sites:[...(state.base.sites ?? []), ...add.map(name => ({org:[name], status:[], paras:[]}))]};
    state.sites = draft.editableOrgs(state.base, 'sites').map(r => stage.starts.has(r.index) ? {...r, lines:stage.starts.get(r.index)} : r);
    // DESK-현황표: 그 조직의 현황 표에 줄이 있으면 칸은 표 줄(표에 보이는 그대로, 쟁의 단계 줄 없음)로 시작한다. 이 칸을 여기서 글로 고치면 그 주 보고에만
    // 남고(임시저장 칸), 표는 바뀌지 않는다. 다음 주 칸은 다시 표에서 시작한다.
    const table = state.context.statusRows, orgs = state.context.orgFailed || state.context.orgFallback ? [] : state.context.organizations;
    if (table?.size && orgs.length) state.sites = state.sites.map(r => { const org = matchOrg(r.org, orgs), lines = org ? siteLinesFromTable([], table.get(org.id)) : null; return lines ? {...r, lines} : r; });
    // WEEKLY-메뉴짝짓기 P6(설계 2절 4·5행): 그 주 주별 조직보고 표에 넣은 줄이 있는 조직은 4. 1) 칸 = 그 줄, 3. 2) 칸 = 그 줄(같은 표 한 벌, 쟁의 단계 줄 없음).
    const week = applyWeekRows(state, {orgs:state.orgs.map(r => [r.index, r.lines]), sites:state.sites.map(r => [r.index, r.lines])}, state.context.weekRows);
    state.orgs = state.orgs.map(r => (week.orgs.has(r.index) ? {...r, lines:week.orgs.get(r.index)} : r));
    state.sites = state.sites.map(r => (week.sites.has(r.index) ? {...r, lines:week.sites.get(r.index)} : r));
    // WEEKLY-한글파일다듬기 ⑤: 바탕 줄 가운데 보고일 기준 지난 날짜의 '…예정'은 '예정'만 뺀 채로 시작한다(바탕과 달라 파란 글씨가 됨).
    // 바뀐 줄은 화면 위쪽 접힌 목록(renderEdit)에서 확인한다. 칸에서 다시 고칠 수 있다.
    const day = reportDay(state.start), plans = [];
    const start = (section, list, label) => new Map(list.map(r => { const p = draft.pastPlanLines(r.lines, day); for (const c of p.changed) plans.push({...c, where:label(r)}); return [r.index, p.lines]; }));
    state.edits = {summary:start('summary', state.rows, r => `${r.area} › ${r.task || '—'}`), orgs:start('orgs', state.orgs, r => r.org), sites:start('sites', state.sites, r => r.org)};
    state.plans = plans;
    state.built = null;
    indexCells(state);
  }

  // Last week's request rows that are still to come and relate to my workplaces or projects (the rest are dropped).
  function carry(week) {
    const s = state, day = reportDay(week.start), cutoff = carryCutoff(day, todayKey());
    const orgs = s.context.orgFallback || s.context.orgFailed ? [] : s.myOrgs;
    const projects = [...(week.projects ?? []), ...s.rows.flatMap(r => [r.area, r.task])];
    const {items} = carryOver(s.team.requests ?? [], {cutoff, near:day, orgs, projects, requested:week.requested ?? []});
    s.carry = {items, status:onCarry ? 'saving' : 'unsaved', added:0};
    if (!onCarry) return;
    const mine = s;
    Promise.resolve(onCarry(week.start, items)).then(result => { if (state !== mine) return; Object.assign(mine.carry, result); renderRequestNote(); })
      .catch(() => { if (state === mine) { mine.carry.status = 'failed'; renderRequestNote(); } });
  }
  // The rows the file's request table gets: the week's saved rows ([주간 정리] 1. 요청사항 › 1)), or the carried rows when the table
  // is not there yet (or could not be read) — never last week's table as it was.
  function requestRows() {
    const r = getWeek().model?.requests, carried = state.carry?.items ?? [];
    if (!r || r.loading || r.failed?.length || r.missing) return {items:carried, from:'carried'};
    // While the carried rows are still being saved, the file already takes them (the same merge the save makes).
    return {items:state.carry?.status === 'saving' ? mergeCarried(r.items, carried) : r.items, from:'saved'};
  }
  // 1) 임원 배정 요청 아래 한 줄은 문제가 있을 때만 보인다(저장 못 함·저장 칸 준비 전). 줄 수·가져온 수·기준 날짜를 알리는 설명은 두지 않는다
  // (2026-12-04 사용자 결정). 가져오는 중·가져옴·이미 가져옴일 때는 자리도 차지하지 않아(hidden) 저장이 끝나도 표 위치가 흔들리지 않는다.
  function renderRequestNote() {
    const note = reqNote, c = state?.carry;
    note.hidden = !c || state.start !== getWeek().start || (c.status !== 'failed' && c.status !== 'unsaved');
    if (note.hidden) { note.textContent = ''; return; }
    note.textContent = word(c.status === 'failed' ? '지난주에서 선택한 줄을 저장하지 못했어요. 파일에는 선택한 줄만 넣어요.' : '저장 칸 준비 전이라 지난주에서 선택한 줄은 이 파일에만 넣어요.');
  }
  // 5. 주요 일정: 기억으로 뺀 일정까지 든 달력(allRows)과 이 주에 실제 들어가는 달력(이번 주 빼기·넣기 반영).
  const fullCalendar = () => { const c = getWeek().model?.calendar; return c && c.allRows ? {...c, rows:c.allRows} : c; };
  const shownCalendar = () => visibleCalendar(getWeek().model?.calendar, state?.drops);
  // 이번 주 기록 후보(draft.weekMaterial). ORG-기록하나로 O-6: 조직 참고 캘린더 추천 줄은 더하지 않는다(조직보고 창의 일정 줄이 대신).
  function rawMaterial(s, model) {
    return s.draft.weekMaterial(model, s.rows, s.orgs, {aliases:s.aliases});
  }
  // ---- S46-22 제안 [×]·학습 (weekly-picks.mjs) ----
  // 이번 주에 뺀 제안·거절해서 안 내는 종류(지난 주들 + 이번 주 picks)는 칸 후보·AI 재료에서 빠지고 칸 아래 접힌 '뺀 제안 n개'에 남는다.
  // 받은 종류는 앞에. 표시는 이 상자 임시저장(store.extras.picks)으로 서버에 — 다른 기기·[주간 정리]와는 picks 열쇠마다 합친다.
  const picksOf = s => s?.store?.extras?.picks ?? null;
  const pickOpts = s => ({dropped:droppedOf(picksOf(s)), kept:keptOf(picksOf(s)), learn:learnFor(s.start, picksOf(s), {rt, redraw:() => { if (state === s && opened) renderMaterial(); }}).learn});
  function cellName(s, key) {
    const [section, index] = key.split(':'), id = s.cellOf?.[section]?.get(Number(index));
    if (!id) return key;
    const c = parseCellId(id);
    return `${c.section}:${c.key}${c.n ? `#${c.n}` : ''}`;
  }
  // 재료 짝짓기·제안 거르기 규칙은 weekly-draft-request.mjs(pickMaterial) 한 곳 — 금요일 자동 초안(서버)과 같다.
  function materialOf(s, model = getWeek().model) {
    return pickMaterial(rawMaterial(s, model), {cellName:key => cellName(s, key), opts:pickOpts(s)});
  }
  // 그린 제안 열쇠 → 제안(누를 때 찾음). 다시 그릴 때마다 새로 채운다.
  const pickIndex = s => (s.pickIndex ??= new Map());
  const indexPick = (s, item) => { pickIndex(s).set(item.key, item); return item.key; };
  function markPick(s, item, act) {
    const st = s?.store;
    if (!st || !item) return false;
    st.extras = {...(st.extras ?? {}), picks:withPick(st.extras?.picks, item, act, new Date().toISOString())};
    touchDraft();
    return true;
  }
  const xButton = (s, item, label) => {
    const x = button('×', 'hwpxPickDrop', 'mini journal-hwpx-pick-x'); x.dataset.hwpxPickKey = indexPick(s, item);
    x.title = '이 제안 빼기'; x.setAttribute('aria-label', `제안 빼기: ${label ?? item.text}`);
    return x;
  };
  // WEEKLY-뺀목록삭제(S48-3b): 칸·목록 아래 '뺀 제안 n개' 접힘은 두지 않는다 — 방금 뺀 것만 [되돌리기](pickUndo), picks 데이터는 그대로.
  const goneFold = () => null;
  function pickUndo(item) {
    undoLine.replaceChildren(doc.createTextNode('제안을 뺐어요 '));
    const back = button('되돌리기', 'hwpxPickUndo'); back.dataset.hwpxPickKey = item.key; back.setAttribute('aria-label', `되돌리기: ${item.text}`);
    undoLine.append(back); undoLine.hidden = false;
  }
  function onPick(b) {
    const s = state, item = s && pickIndex(s).get(b.dataset.hwpxPickKey);
    if (!item) return;
    if (b.matches('[data-hwpx-pick-drop]')) {
      if (!markPick(s, item, 'drop')) { say('임시저장 칸을 아직 못 읽었어요. 잠시 뒤 다시 눌러 주세요.'); return; }
      item.onDrop?.(); pickUndo(item);
    } else { markPick(s, item, 'none'); item.onPut?.(); undoLine.hidden = true; say('다시 넣었어요.'); }
    renderMaterial();
  }
  function append(key, text) {
    const [section, index] = key.split(':');
    if (!state?.edits?.[section]?.has(Number(index))) return;
    const lines = state.edits[section].get(Number(index)).filter(line => line.trim());
    lines.push(text);
    state.edits[section].set(Number(index), lines); state.built = null;
    typed(`row:${state.cellOf[section].get(Number(index))}`);
  }
  // 다 그린 뒤 확정 칸 탭 숫자·빈 줄을 다시 센다(WEEKLY-화면정돈 ③).
  function renderMaterial() { renderMaterialNow(); paintTabs(); }
  function renderMaterialNow() {
    if (!state || !opened) return;
    const {draft} = state, model = getWeek().model;
    const m = materialOf(state, model);
    const fill = (key, list) => {
      const host_ = body.querySelector(`[data-hwpx-material="${key}"]`);
      if (!host_) return;
      const fold = goneFold(state, m.gone.get(key));
      host_.replaceChildren(...list.map(item => {
        const li = el('li');
        li.append(el('span', 'journal-weekly-day', item.orgRef ? '캘린더 추천' : item.day ? shortDay(item.day) : '요약'), doc.createTextNode(item.text + ' '));
        if (item.orgRef) li.dataset.hwpxOrgRef = '';
        const add = button(item.orgRef ? '+' : '붙이기', 'hwpxAppend'); add.dataset.hwpxTarget = key; add.dataset.hwpxText = item.text; add.dataset.hwpxPickKey = indexPick(state, item.pick);
        add.setAttribute('aria-label', `붙이기: ${item.text}`);
        li.append(add, ' ', xButton(state, item.pick));
        return li;
      }), ...(fold ? [(() => { const li = el('li', 'journal-hwpx-gone-row'); li.append(fold); return li; })()] : []));
    };
    for (const row of state.rows) fill(`summary:${row.index}`, m.byRow.get(row.index));
    for (const row of state.orgs) fill(`orgs:${row.index}`, m.byOrg.get(row.index));
    const c = model?.calendar, cal = body.querySelector('[data-hwpx-calendar]');
    // UI-기다림표시통일 2차: 달력 일정을 받는 동안은 글자 대신 회색 칸(wait-state.js).
    const calHead = `${titles().calendar} 표: `;
    if (cal && (!c || c.loading)) { cal.textContent = calHead; cal.insertAdjacentHTML('beforeend', waitInlineHtml()); }
    else if (cal) cal.textContent = c.failed?.length ? `${calHead}달력 일정을 불러오지 못해 날짜만 넣어요. [주간 보고]의 ${titles().calendar}에서 [다시 시도]할 수 있어요.`
      : c.noCalendar ? `${calHead}'${c.calendar}' 달력을 찾지 못해 날짜만 넣어요.`
      : `${calHead}${shortDay(c.days[0])}~${shortDay(c.days.at(-1))} 일정 ${c.rows.reduce((n, r) => n + r.items.length, 0)}개(참석자 = 내 이름)${c.vacations.length ? `, 휴가 ${c.vacations.length}개는 표 아래 ※ 줄` : ''}로 채워요.`;
    syncTitles(fullCalendar());
    renderMismatches();
    const loading = model && ['summary', 'orgs'].some(k => model[k]?.loading);
    const note = body.querySelector('[data-hwpx-loading]');
    if (note) note.hidden = !loading;
    if (model && !loading && state.ai?.status === 'wait') void aiDraft(state, false);
  }
  // 바탕을 연 뒤 확정 버튼 줄 아래에 보이는 것만 그린다(WEEKLY-한흐름확정 ②). 보고서 칸 줄·이름·일시·1. 요청사항은 [주간 정리] 흐름에 있다.
  // WEEKLY-사업영역묶음 ②: 화면 2. 1) 요약표 첫 칸(양식 자리). 바탕·이름·고른 자리가 바뀌어 묶음이 달라졌을 때만 화면에 다시 그리라고 알린다.
  let groupsKey = '', groupsAsked = '';
  const groupsOf = s => (s?.draft?.areaGroups ? s.draft.areaGroups(s.base, s.me, areaNames(s), {places:placesOf(s)}) : null);
  // S67-31: 묶음의 원본은 그 주 바탕(양식) 하나. 바탕을 아직 안 연 주는 같은 바탕 열기(ensure)로 한 번 연다 — 열리면 renderEdit → tellGroups 가
  // 2. 1)을 다시 그리라고 알린다(그리기는 weekly-summary-table.js 하나). 주가 바뀌면(close) 다시 열 수 있게 잊는다. 바탕이 없는 주('none')·
  // 아직 모르는 주('unknown' — 알게 되면 onBase 로 다시 그려 여기 다시 옴)는 열지 않는다. 열기가 실패해도 같은 주에 되풀이하지 않는다.
  // 2. 1) 요약표가 첫 그림 전에 물어보는 것: 양식 묶음을 아직 기다려야 하나(읽는 중·여는 중). 양식이 없는 주·열렸거나 못 연 주는 기다리지 않는다.
  // 기다리는 동안 표는 구조를 그리지 않는다 — 묶음 없이 먼저 그리면 한 칸씩 밀린 모양이 먼저 보였다가 묶음이 오면 바뀌었다.
  // PF2-요약표빠르게: 상자가 그 주 바탕을 열기 전에는 서버에 이미 있는 그 주 첫 초안 칸(weekly-area-groups.js savedOnly)으로 묶음을 먼저 안다 —
  // 드라이브에서 양식 파일을 받아 한글 파일을 풀 때까지 표가 기다리지 않는다. 칸으로 모르는 주('unknown')만 예전처럼 바탕을 연다.
  const savedGroups = createWeekGroupSource({rt, savedOnly:true, onChange:() => onFlow()});
  const savedKnown = week => ['ready', 'none'].includes(savedGroups.status(week));
  const savedNames = week => { const lay = areaLayout(savedGroups.places(week)); return (getWeek().model?.summary?.names ?? []).filter(n => !outOfReport(lay, n)); };
  function groupsPending(week) {
    if (!week || week !== getWeek().start || (state && state.start === week)) return false;
    if (savedGroups.pending(week)) return true;
    if (savedKnown(week) || savedGroups.guess(week)) return false; // 옛 첫 초안 칸이 있으면 그 묶음으로 먼저 그리고, 바탕은 뒤에서 연다
    const b = baseKnown.get(week);
    if (b === 'none') return false;
    if (b === 'some') return !openFailed.has(week);
    return !baseFailed.has(week);
  }
  // 양식 묶음을 읽지 못한 주(바탕 읽기·열기 실패) — 요약표가 '묶음 없이 사업영역별로 보여요' 한 줄을 안내한다.
  const groupsFailed = week => !!week && week === getWeek().start && !(state && state.start === week) && !savedKnown(week) && !savedGroups.guess(week) && (baseFailed.has(week) || openFailed.has(week));
  function areaGroups(week) {
    if (state && state.start === week) return groupsOf(state);
    if (week && week === getWeek().start && savedGroups.status(week) === 'ready') return savedGroups.groups(week, savedNames(week));
    if (week && week === getWeek().start && ['unknown', 'failed'].includes(savedGroups.status(week)) && groupsAsked !== week && baseState(week) === 'some') { groupsAsked = week; void ensure().catch(() => {}); }
    return week && week === getWeek().start ? savedGroups.guess(week, savedNames(week))?.groups ?? null : null;
  }
  function tellGroups() {
    const g = groupsOf(state), key = g ? JSON.stringify([state.start, ...g]) : '';
    if (key !== groupsKey) { groupsKey = key; onFlow(); }
  }
  function renderEdit() {
    const s = state, parts = [];
    opened = true;
    queueMicrotask(tellGroups);
    if (s.store?.conflicts.length) parts.push(conflictBox(s));
    // 바탕에 없는 칸의 임시저장(store.keep)은 화면에 안내하지 않는다(2026-12-05 사용자 결정). 값은 그대로 보존·저장된다.
    // WEEKLY-아래칸파일만: 지난 날짜 '예정' 정리 안내 줄은 없앴다(정리는 그대로 파란 글씨로 파일에 들어감).
    if (!s.me || !s.ownRows) { const p = el('p', 'journal-muted', TEXT.noMine); p.dataset.hwpxNoMine = ''; parts.push(p); }
    // 담당 팀원 칸 이름·담당 조직은 맨 위 한 줄에 보인다. 여기에는 확인이 필요한 때만 한 줄(직전 확정본에서 이름을 못 찾음·담당 사업장을 못 읽음·지정 안 됨).
    if (s.meFrom === 'profile') { const p = el('p', 'journal-muted', ME_FROM.profile); p.dataset.hwpxMeFrom = 'profile'; parts.push(p); }
    const orgNote = s.context.orgFailed ? word('담당 사업장을 읽지 못해 산하조직 표는 비워요.')
      : s.context.orgFallback ? word`담당 사업장이 지정되지 않아 모든 조직(${s.context.organizations.length}곳)을 내 조직으로 봤어요. 내 프로필 → 담당 사업장에서 정할 수 있어요.` : '';
    if (orgNote) { const p = el('p', 'journal-muted', orgNote); p.dataset.hwpxOrgs = ''; parts.push(p); }
    // ORG-쟁의단계 ②: 투쟁 사업장 표를 쟁의 단계로 채웠는지(못 읽었으면 직전 확정본 줄 그대로) + 더는 투쟁 중이 아닌데 확정본에 있던 줄('지울까요?').
    const stageState = s.context.stages?.status;
    if (stageState && stageState !== 'ready') { const n = el('p', 'journal-muted', stageState === 'preparing' ? word('쟁의 단계가 아직 준비 중이라 투쟁 사업장 칸은 직전 확정본 그대로예요.') : word('단계를 불러오지 못했어요. 투쟁 사업장 칸은 직전 확정본 그대로예요.')); n.dataset.hwpxStageNote = stageState; parts.push(n); }
    // WEEKLY-아래칸파일만: '기록 제안'의 '수정할 목록(줄 비우기)'은 없앴다(사용자 '잘 안 씀').
    const ai = el('p', 'journal-muted'); ai.dataset.hwpxAiDraft = ''; ai.setAttribute('role', 'status'); ai.setAttribute('aria-live', 'polite'); parts.unshift(ai); // 초안 소식 = 파일 탭 맨 위 한 줄
    const loading = el('div', 'journal-muted'); loading.innerHTML = waitHtml({rows: 1}); loading.dataset.hwpxLoading = ''; loading.hidden = true; parts.push(loading);
    // 본문·일정표 다름(⑤)은 늘 보인다. 일정 칸 고치기는 [주간 정리] 5. 주요 일정 표 줄 자리(S52-31).
    const diff = el('details', 'journal-hwpx-plans'); diff.dataset.hwpxMismatch = ''; diff.hidden = true; diff.open = true;
    diff.append(el('summary', ''), el('ul', 'journal-hwpx-material'));
    // S48-33(요청함 11/01 23:43 '뺀 것 목록 두지 않기'): '기억으로 뺀 일정 n개 [이번 주만 넣기]' 접힘은 없앴다(기억 칸·draft 값은 그대로).
    parts.push(diff);
    // WEEKLY-아래칸파일만: '기록 제안'(못 붙인 이번 주 기록)·환류 보고·학습 시험·기억 칸은 없앴다. 환류 정리·일정 기억은 묻지 않고 저절로(afterFinal).
    fileParts.replaceChildren(...parts);
    renderMaterial();
    renderRequestNote();
    paintTeam();
    paintAi();
    paintTop();
    paintConfirm();
    paintTabs();
  }

  // 5. 주요 일정 고침 값. 칸 값은 state.titles(일정 키 → {title, place, …}), 뺀 일정은 state.drops(일정 키 → 'drop' | 'keep')에 두고 임시저장한다.
  // 칸의 바탕은 기억(있으면) 아니면 달력 제목. 이 함수는 달력에서 없어진 일정의 값을 버리고, AI로 다듬을 일정 목록(뺀 일정 제외)을 맞춘다.
  function syncTitles(calendar) {
    if (!state) return;
    const items = scheduleItems(calendar);
    // 임시저장의 일정 제목·빼기는 일정 키로 다시 맞춘다. 달력에서 없어진 일정은 조용히 버린다(달력을 다 읽었을 때만).
    if (calendar && !calendar.loading && !calendar.failed?.length && !calendar.noCalendar) {
      const live = new Set(items.map(i => i.key));
      let gone = 0;
      for (const map of [state.titles, state.drops]) for (const key of [...map.keys()]) if (!live.has(key)) { map.delete(key); gone++; }
      if (gone) touchDraft();
      if (schedEdit && !live.has(schedEdit.key)) { schedEdit = null; onSchedule(); }
    }
    state.titleItems = items.filter(i => !isDropped(i, state.drops));
  }
  // ---- 5. 주요 일정 줄 제자리 고치기(S52-31 WEEKLY-주요일정제자리고치기) ----
  // 칸은 2) 주요 일정 고치기와 같은 공용 줄(dayRowForm: 날짜·시간(+종일) / 내용 / 장소·참석 / '원래: …'·'기억' + [취소][저장] — WEEKLY-일정정돈 B).
  // 칸 마디는 열린 동안 이 모듈이 들고 있어 표를 다시 그려도 쓰던 글·초점이 그대로다. [저장] = 그 주 임시저장에 바로 한 번 쓰기 → 줄이 닫히고 표 아래 잠깐 '저장됨'.
  const schedItem = key => scheduleItems(fullCalendar()).find(i => i.key === key) ?? null;
  function schedEditForm(item, titles = state.titles, me = state.me) {
    const f = eventFields(item, titles.get(item.key), me);
    const days = getWeek().model?.calendar?.days ?? [];
    // WEEKLY-일정정돈 B: '원래: …'·'기억'은 칸 위 줄이 아니라 아래 단추 줄 왼쪽 흐린 한 줄(말줄임 — 전체 글은 title).
    const head = el('span', 'journal-muted journal-hwpx-title-head');
    const was = `원래: ${item.title}${item.place ? ` / ${item.place}` : ''}`;
    const origin = el('span', 'journal-hwpx-origin', was); origin.dataset.hwpxOrigin = ''; head.title = was;
    head.append(origin);
    if (item.memo?.title) { const tag = el('span', 'journal-exec-carried', '기억'); tag.title = `기억한 이름: ${item.memo.title}`; tag.dataset.hwpxMemoryTag = ''; head.append(' ', tag); }
    if (item.memo?.drop) { const tag = el('span', 'journal-exec-carried', '기억'); tag.title = '기억으로 빼는 일정 — 이번 주만 넣었어요'; tag.dataset.hwpxMemoryTag = ''; head.append(' ', tag); }
    const form = dayRowForm(doc, {values:f, idBase:`journalSched-${String(item.key).replace(/[^a-z0-9]/gi, '').slice(-24)}`, field:'journalSchedField', cancel:'journalSchedCancel', save:'journalSchedSave', tag:item.key, min:days[0] ?? '', max:days.at(-1) ?? '', who:true, note:head});
    form.dataset.journalSchedForm = item.key;
    // 엔터 = [저장], Esc = [취소]. 초점 칸은 다시 그린 뒤 되돌린다.
    form.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); closeSchedEdit(); }
      else if (e.key === 'Enter' && e.target.matches?.('input, textarea')) { e.preventDefault(); void saveSchedEdit(); }
    });
    form.addEventListener('focusin', e => { if (schedEdit?.form === form) schedEdit.focus = e.target.dataset?.journalSchedField || ''; });
    // WEEKLY-줄눌러고치기(이슈 3818): 고치는 줄 상자 밖을 누르면 [저장]과 같은 길로 서버에 저장한다(leave-save.js). 상자 안·[취소]는 저장하지 않는다. 저장이 실패하면 상자 그대로 + '저장하지 못했어요'.
    watchLeave('sched', {box: () => (schedEdit?.form === form && !schedEdit.saving && form.isConnected ? form : null), onLeave: () => {
      // 하나도 안 고쳤으면 저장 없이 조용히 닫는다(누르고 바로 나간 것).
      if (['day', 'time', 'title', 'place', 'who'].every(n => (form.querySelector(`[data-journal-sched-field="${n}"]`)?.value ?? f[n] ?? '') === (f[n] ?? ''))) { closeSchedEdit(); return; }
      void saveSchedEdit();
    }});
    return form;
  }
  function setSchedNote(start, text, error = false, keepMs = 0) {
    clearTimeout(schedNoteTimer);
    schedNote = text ? {start, text, error} : null;
    if (keepMs) { const mine = schedNote; schedNoteTimer = setTimeout(() => { if (schedNote === mine) { schedNote = null; onSchedule(); } }, keepMs); }
  }
  // WEEKLY-주간정리다듬기 ⑤(시안 weekly-tidy.html ④): [수정]은 누르는 즉시 그 줄에 연다 — 바탕(한글 파일)은 받을 때만 연다.
  // 바탕을 이미 연 주면 상자 상태(state.titles·이름)로, 아니면 그 주 임시저장 행(draft.titles)을 바로 고친다(direct — 1. 2) 주요 일정 표와 같은 길, 이름 없이).
  const openFor = week => (state && state.start === week ? state : null);
  function openSchedEdit(key) {
    const week = getWeek().start, s = openFor(week), item = schedItem(key);
    if (!item || !week) return;
    const titles = s ? s.titles : new Map((getWeek().row?.draft?.titles ?? []).map(t => [t.event, titleFields(t)]));
    schedEdit = {start:week, key, form:schedEditForm(item, titles, s ? s.me : ''), focus:'title', saving:false, direct:!s};
    setSchedNote(week, '');
    onSchedule();
    afterRender();
  }
  // 바탕을 열지 않은 주: 그 주 행을 다시 읽고 그 칸만 바꿔 쓴다(changeWeekDocs — 다른 기기 글 보존). 쓴 행은 [주간 정리]에 바로 넘긴다(onDraft).
  async function writeDirect(start, change) {
    const r = await changeWeekDocs({start, known:getWeek().row ?? null, change}, rt);
    if (r.missing) throw Object.assign(new Error('missing'), {code:'missing'});
    onDraft?.(start, r.row);
    return r.row;
  }
  const directPick = (d, item, act, text) => {
    const was = [item.time, item.title, item.place].filter(Boolean).join(' / ');
    const pick = {key:`line|calendar:${String(item.key).slice(0, 200)}`, kind:'line', from:'calendar', cell:'calendar', org:'', text:act === 'fix' ? text : was, ...(act === 'fix' ? {before:was} : {})};
    const ex = readExtras(d);
    return putExtras({...d}, {...ex, picks:withPick(ex.picks ?? null, pick, act, new Date().toISOString())});
  };
  async function saveDirect(ed, item) {
    const v = name => ed.form.querySelector(`[data-journal-sched-field="${name}"]`)?.value ?? '';
    const edit = editFrom(item, {day:v('day'), time:v('time'), title:v('title'), place:v('place'), who:v('who')}, '');
    const text = edit ? [edit.time ?? item.time, edit.title ?? item.title, edit.place ?? item.place].filter(Boolean).join(' / ') : '';
    // 저장하는 동안 칸·단추를 모두 막는다(장소·내용·참석은 글만큼 늘어나는 textarea — WEEKLY-일정수정한줄).
    ed.saving = true;
    for (const x of ed.form.querySelectorAll('input, textarea, button')) x.disabled = true;
    try { await writeDirect(ed.start, d => directPick(withTitleEdit(d, item.key, edit), item, edit ? 'fix' : 'none', text)); }
    catch (error) {
      if (schedEdit !== ed) return;
      ed.saving = false;
      for (const x of ed.form.querySelectorAll('input, textarea, button')) x.disabled = false;
      setSchedNote(ed.start, error?.code === 'missing' ? '임시저장 칸이 아직 준비되지 않아 저장하지 못했어요.' : '저장하지 못했어요. 잠시 뒤 다시 해 주세요.', true);
      onSchedule(); return;
    }
    if (schedEdit !== ed) return;
    schedEdit = null;
    setSchedNote(ed.start, '저장됨', false, 2500);
    onSchedule();
  }
  // 빼기·다시 넣기·이번 주만 원래대로(바탕을 열지 않은 주): setDrop 과 같은 규칙으로 그 주 행의 dropped·kept·titles 만 바꾼다.
  async function dropDirect(start, key, how) {
    const item = scheduleItems(fullCalendar()).find(i => i.key === key);
    if (!item) return false;
    const remembered = !!item.memo?.drop;
    await writeDirect(start, d => {
      if (how === 'origin') return withTitleEdit(d, key, {title:item.title, place:item.place});
      const drops = draftDrops(d);
      if (how === 'drop') { if (remembered) drops.delete(key); else drops.set(key, 'drop'); }
      else if (how === 'put') { if (remembered) drops.set(key, 'keep'); else drops.delete(key); }
      else if (how === 'keep') drops.set(key, 'keep');
      const out = {...(d ?? {})}; delete out.dropped; delete out.kept;
      const dropped = [...drops].filter(([, h]) => h === 'drop').map(([e]) => e), kept = [...drops].filter(([, h]) => h === 'keep').map(([e]) => e);
      if (dropped.length) out.dropped = dropped;
      if (kept.length) out.kept = kept;
      return how === 'drop' || how === 'put' ? directPick(out, item, how === 'drop' ? 'cut' : 'none', '') : out;
    });
    return true;
  }
  // [빼기] 뒤 알림 하나(5초, [되돌리기]) — 표 아래에 쌓지 않는다(시안 ④).
  function dropNotice(key) {
    notify('일정을 뺐어요', {ms:5000, label:'일정 빼기', undo:async () => {
      const week = getWeek().start, s = openFor(week);
      if (s) { setDrop(key, 'put'); if (s.store) { clearTimeout(s.store.timer); await saveDraft(s); } }
      else await dropDirect(week, key, 'put');
      return true;
    }});
  }
  function closeSchedEdit() { if (!schedEdit) return; schedEdit = null; onSchedule(); }
  async function saveSchedEdit() {
    const ed = schedEdit;
    if (!ed || ed.saving) return;
    const item = schedItem(ed.key);
    if (!item) { closeSchedEdit(); return; }
    // 연 뒤에 바탕이 열렸어도(direct) 연 때의 길로 저장한다 — 바탕이 열린 상태면 상자 상태에도 같은 값이 들어가게 상자 길로.
    const s = openFor(ed.start);
    if (!s) { await saveDirect(ed, item); return; }
    const v = name => ed.form.querySelector(`[data-journal-sched-field="${name}"]`)?.value ?? '';
    setFields(item, {day:v('day'), time:v('time'), title:v('title'), place:v('place'), who:v('who')}, null);
    ed.saving = true;
    for (const x of ed.form.querySelectorAll('input, textarea, button')) x.disabled = true;
    if (s.store) { clearTimeout(s.store.timer); await saveDraft(s); }
    if (schedEdit !== ed) return;
    if (s.store?.status === 'failed') {
      ed.saving = false;
      for (const x of ed.form.querySelectorAll('input, textarea, button')) x.disabled = false;
      setSchedNote(s.start, '저장하지 못했어요. 잠시 뒤 다시 해 주세요.', true);
      onSchedule(); return;
    }
    schedEdit = null;
    setSchedNote(s.start, !s.store || s.store.status === 'missing' ? '이번 파일에 넣어요(임시저장 칸 준비 중).' : '저장됨', false, 2500);
    onSchedule();
  }
  // 표를 다시 그린 뒤: 열린 칸의 초점 칸으로 돌아간다(처음 열 때는 내용 칸).
  function afterRender() {
    const ed = schedEdit;
    if (!ed || !ed.form.isConnected || ed.saving) return;
    fitAll(ed.form); // UI-줄입력늘어나기: 내용·참석 칸은 열자마자 글 전체가 보이게
    const want = ed.form.querySelector(`[data-journal-sched-field="${ed.focus || 'title'}"]`);
    if (want && doc.activeElement !== want && !ed.form.contains(doc.activeElement)) want.focus({preventScroll:false});
  }
  async function schedAiRun() {
    const s = await ensure();
    if (!s || schedAi) return;
    syncTitles(fullCalendar());
    schedAi = true; onSchedule();
    try { await aiTitles(); } finally { schedAi = false; onSchedule(); }
  }

  // 5. 주요 일정 줄 동작 기록 하나(일정마다 열쇠 하나 — 같은 일정을 여러 번 고치면 마지막 것만 남음). 글은 서버에만.
  function schedPick(item, act, text) {
    const st = state?.store;
    if (!st || st.status === 'missing') return;
    const was = [item.time, item.title, item.place].filter(Boolean).join(' / ');
    const pick = {key:`line|calendar:${String(item.key).slice(0, 200)}`, kind:'line', from:'calendar', cell:'calendar', org:'', text:act === 'fix' ? text : was, ...(act === 'fix' ? {before:was} : {})};
    st.extras = {...(st.extras ?? {}), picks:withPick(st.extras?.picks ?? null, pick, act, new Date().toISOString())};
  }
  function setFields(item, next, li) {
    const edit = editFrom(item, next, state.me);
    if (edit) state.titles.set(item.key, edit); else state.titles.delete(item.key);
    schedPick(item, edit ? 'fix' : 'none', edit ? [edit.time ?? item.time, edit.title ?? item.title, edit.place ?? item.place].filter(Boolean).join(' / ') : '');
    if (li) li.dataset.changed = state.titles.has(item.key) ? 'true' : 'false';
    state.built = null;
    renderMismatches();
    paintHqNote();
    typed(`title:${item.key}`);
  }
  // ---- 1. 2) 주요 일정 줄(draft.hq — [주간 정리] 수기 표가 쓴다, 이 상자는 읽은 그대로 다시 실어 보냄) ----
  const hqContext = () => ({events:new Map(scheduleItems(fullCalendar()).map(i => [i.key, i])), titles:state?.titles ?? new Map()});
  const hqFileLines = () => (state ? hqLines(state.hq ?? [], hqContext()) : []);
  // S46-27 1. 3) 상집 논의 요청 줄(draft.discuss — 표는 journal.js가 그림, 이 상자는 읽은 그대로 다시 실어 보내고 파일에 넣음).
  const discussFileLines = () => (state ? discussLines(state.discuss ?? []) : []);
  function paintHqNote() {
    const p = body.querySelector('[data-hwpx-hq]');
    if (!p || !state) return;
    const n = hqFileLines().length;
    const k = discussFileLines().length, docs = (state.discuss ?? []).filter(r => r.file).length;
    const t = titles();
    p.textContent = `${t.requests}: ${t.hq} ${n ? `${n}줄` : '빈 칸'}, ${t.discuss} ${k ? `${k}줄` : '빈 칸'}${docs ? `(붙인 한글 파일 ${docs}개는 그 안건 아래에 그대로)` : ''}을 넣어요(아래 표에서 수정해요). ${isRecordWeek(state.start) ? word`${t.atDetails}은 화면 표 그대로 넣고, 집회 표는 비워요.` : word('세부 내용·집회 표는 비워요.')} 바탕과 다른 줄은 파란 글씨가 돼요.`;
  }
  // ---- 3. 2) 투쟁 사업장 현황 구성 ----
  const siteRows = s => s.sites.map(r => ({index:r.index, org:r.org}));
  // [빼기]/[다시 넣기]/[이번 주만 넣기]/[이번 주만 원래대로]: 이 주 값만 바꾼다(기억은 [확정] 뒤 [기억하기]에서만).
  function setDrop(key, how) {
    const item = scheduleItems(fullCalendar()).find(i => i.key === key);
    if (!state || !item) return;
    const remembered = !!item.memo?.drop;
    if (how === 'drop') { if (remembered) state.drops.delete(key); else state.drops.set(key, 'drop'); }
    else if (how === 'put') { if (remembered) state.drops.set(key, 'keep'); else state.drops.delete(key); }
    else if (how === 'keep') state.drops.set(key, 'keep');
    else if (how === 'origin') { state.titles.set(key, {title:item.title, place:item.place}); }
    state.built = null;
    // WEEKLY-환류전칸 ⑤: 빼기·다시 넣기도 동작 기록(picks, 보고서 줄 동작 'cut'·'none', 칸 'calendar') — 환류 정리가 본다.
    if (how === 'drop' || how === 'put') schedPick(item, how === 'drop' ? 'cut' : 'none', '');
    syncTitles(fullCalendar());
    renderMismatches();
    typed(how === 'origin' ? `title:${key}` : `drop:${key}`);
    // ⑤: [빼기]는 화면 아래 5초 알림 하나(dropNotice)로 — 상자 상태 줄에 따로 쓰지 않는다.
    if (how !== 'drop') say(how === 'origin' ? '이번 주만 원래 제목으로 넣어요.' : '이번 주 파일에 넣어요.');
  }
  // 다 그린 뒤 확정 칸 탭 숫자·빈 줄을 다시 센다(WEEKLY-화면정돈 ③).
  function renderMismatches() { renderMismatchesNow(); paintTabs(); }
  function renderMismatchesNow() {
    const box = body.querySelector('[data-hwpx-mismatch]');
    if (!box || !state) return;
    const sections = [
      ...state.rows.map(r => ({where:`${r.area} › ${r.task || '—'}`, lines:state.edits.summary.get(r.index) ?? []})),
      ...arrangeSites(siteRows(state), state.layout).shown.map(r => ({where:r.org, lines:state.edits.sites.get(r.index) ?? []})),
      ...state.orgs.map(r => ({where:r.org, lines:state.edits.orgs.get(r.index) ?? []})),
    ];
    const all = scheduleMismatches({sections, calendar:shownCalendar(), overrides:effectiveOverrides(scheduleItems(fullCalendar()), state.titles), orgs:state.context.organizations});
    // S46-22: 경고도 [×]로 뺄 수 있다(같은 날·같은 본문 줄 = 같은 경고). 열쇠의 칸은 where(투쟁 사업장·조직·요약 줄 이름).
    const {shown, gone} = sortPicks(all, f => ({kind:'mismatch', from:'calendar', cell:f.where.split('·')[0], org:'', text:`${shortDay(f.day)} ${f.line}`}), pickOpts(state));
    box.querySelector('[data-hwpx-gone]')?.remove();
    box.hidden = !shown.length && !gone.length;
    if (box.hidden) return;
    box.querySelector('summary').textContent = shown.length ? `본문과 일정표가 다른 곳 ${shown.length}개 — 확인해 주세요(자동으로 수정하지 않아요)` : '본문과 일정표가 다른 곳 — 모두 뺐어요';
    box.querySelector('ul').replaceChildren(...shown.map(x => {
      const f = x.raw, li = el('li'); li.dataset.hwpxMismatchItem = f.day;
      const cal = f.events.length ? `일정표: ${f.events.join(', ')}` : '일정표: 그날 일정 없음';
      li.append(el('span', 'journal-weekly-day', shortDay(f.day)), el('span', 'journal-weekly-label', `${f.where}${f.sure ? '' : '(같은 일인지 확인)'}: `),
        doc.createTextNode(`본문 ${f.body.join('·')} — ${cal} `), xButton(state, x, `경고 ${shortDay(f.day)} ${f.where}`));
      return li;
    }));
    const fold = goneFold(state, gone); if (fold) box.append(fold);
  }
  // [AI로 다듬기](5. 주요 일정 표 제목 줄): 업무 기록을 보고 아직 손대지 않은 일정 제목만 다듬는다. 결과·진행은 표 아래 한 줄(schedNote).
  async function aiTitles() {
    const s = state, items = s?.titleItems ?? [];
    if (!s || !items.length) return;
    const mine = ++s.titleRun;
    const {body: request, refs, more} = titleRequest(s.start, items);
    setSchedNote(s.start, 'AI가 업무 기록을 보고 제목을 다듬는 중…'); onSchedule();
    const r = await callAiAssist(request, {rt}, TITLE_TEXT);
    if (state !== s || mine !== s.titleRun) return;
    if (!r.ok || r.data.week_start !== s.start) {
      const code = r.ok ? 'ai_invalid_response' : r.code;
      setSchedNote(s.start, TITLE_TEXT[code] || TITLE_TEXT.internal_error, true); return;
    }
    const answer = titleAnswer(r.data, refs);
    let changed = 0;
    // 사람이 이미 고친 칸은 건드리지 않는다. AI 제목이 원래와 같으면 그대로.
    for (const item of items) {
      const a = answer.get(item.key);
      if (!a || s.titles.has(item.key) || item.memo?.title) continue;
      if (a.title === item.title && (a.place || item.place) === item.place) continue;
      s.titles.set(item.key, {title:a.title, place:a.place || item.place});
      changed++;
    }
    s.built = null;
    // 다듬은 제목은 바로 임시저장(표가 그 판으로 다시 그려진다).
    if (changed && s.store) { touchDraft(); clearTimeout(s.store.timer); void saveDraft(s); }
    syncTitles(getWeek().model?.calendar);
    renderMismatches();
    setSchedNote(s.start, `${changed ? `${changed}개 일정 제목을 다듬었어요. 줄 ⋯ [수정]으로 원래 제목과 비교해 수정할 수 있어요.` : '다듬을 제목이 없었어요.'}${more > 0 ? ` 한 번에 ${items.length - more}개까지라 ${more}개는 그대로예요.` : ''}${r.data.partial ? ' 기록이 많아 일부만 봤어요.' : ''}`);
  }

  async function build() {
    const {draft} = state;
    // 바탕을 연 뒤에 사업 목록이 읽혔으면 빠진 사업영역 줄을 더하고 칸을 다시 놓는다(그 칸에 쓴 줄이 파일에 들어가게).
    if (needAreas(state)) { const kept = currentDraft(state); rebase(); placeCells(state, kept); }
    // WEEKLY-메뉴짝짓기 P6: 만들 때마다 그 주 주별 조직보고 표를 다시 읽어 4. 1)·3. 2) 칸에 넣는다(담당조직·주간 정리에서 고친 것이 바로 들어가게). 줄이 바뀌었으면 다시 만든다.
    // ORG-기록하나로 O-6: 전환 주부터는 화면의 조직보고 창 결과(4. 1)·3. 2))를 그대로 쓴다 — 창을 아직 다 읽지 못했으면(일정 포함) 만들지 않는다(파일 ≠ 화면 방지).
    const s0 = state, orgs0 = s0.context.orgFailed || s0.context.orgFallback ? [] : s0.context.organizations, fresh = isRecordWeek(s0.start);
    // 창이 다시 읽는 중이면(방금 쓴 기록·[요약|원문]이 3장·4장 다른 칸에 오는 동안) 거절하지 않고 다 읽을 때까지 기다린다(winReady).
    const win = fresh && orgs0.length ? (await getWeek().winReady?.() ?? getWeek().win?.() ?? null) : null;
    if (state !== s0) throw Object.assign(new Error('주가 바뀌었어요. 다시 눌러 주세요.'), {code:'stale'});
    if (fresh && orgs0.length && !win) throw Object.assign(new Error(word('조직보고 표가 아직 다 나오지 않았어요. 잠시 뒤 다시 눌러 주세요.')), {code:'wait'});
    // BIZ-기록하나로 B-4 ①: 전환 주부터 2. 1) 요약 표 = 화면 사업요약 창 결과(지금 상황 + 담당). 창이 그 주를 다 그리기 전엔 만들지 않는다(파일 ≠ 화면 방지).
    // RECORD-한줄 B-5: 지금 상황 표가 없을 때(404) 그 주 임시저장 칸으로 가던 옛 길은 지웠다 — 그때도 만들지 않고 까닭 한 줄. 옛 주(전환 주 앞)만 그 주 임시저장 칸.
    const biz = fresh ? (getWeek().biz?.() ?? {status:'loading'}) : null;
    if (biz && biz.status !== 'ready') throw Object.assign(new Error(biz.status === 'error' ? '사업요약표 지금 상황을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.' : biz.status === 'missing' ? '사업요약표 저장 칸이 아직 준비되지 않아 파일을 만들 수 없어요.' : '사업요약표가 아직 다 나오지 않았어요. 잠시 뒤 다시 눌러 주세요.'), {code:'wait'});
    const bizRows = biz?.status === 'ready' ? biz.rows : null;
    // WEEKLY-세부내용표(2026-11-29): 전환 주부터 2. 2) 세부 내용 = 화면 2. 2) 회의 결과 표(그 주 임시저장 draft.hand.tables) — 표마다 '(n) 회의제목' + 회의 결과 상자.
    const det = fresh ? (getWeek().detail?.() ?? {status:'loading'}) : null;
    if (det && det.status !== 'ready') throw Object.assign(new Error(det.status === 'error' ? '세부 내용 표를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.' : '세부 내용 표가 아직 다 나오지 않았어요. 잠시 뒤 다시 눌러 주세요.'), {code:'wait'});
    const detDetails = det ? detailFileRows(det.tables) : null;
    const weekRows = !fresh && orgs0.length ? await readWeekLines({rt, workspaceId:rt.context.read()?.workspace?.id, week:s0.start, orgIds:orgs0.map(o => o.id)}).then(r => r.missing ? null : r.rows).catch(() => s0.context.weekRows ?? null) : null;
    if (state !== s0) throw Object.assign(new Error('주가 바뀌었어요. 다시 눌러 주세요.'), {code:'stale'});
    const siteNames = arrangeSites(siteRows(state), state.layout).shown.map(r => r.org); // S52-25: 3장 구성이 바뀌면 다시 만든다
    // S67-29: 상집 논의 요청 줄에 붙인 한글 문서(자료실 원본) — 줄이 바뀌면 다시 만든다.
    const weekKey = JSON.stringify(state.discuss ?? []) + (win ? JSON.stringify([[...win.orgs], [...win.sites]]) : weekRows ? JSON.stringify([...weekRows].map(([id, rows]) => [id, weekReportLines(rows)])) : '') + JSON.stringify(siteNames) + (bizRows ? JSON.stringify(bizRows) : '') + (detDetails ? JSON.stringify(detDetails) : '') + JSON.stringify(placesOf(state) ?? null);
    if (state.built && state.weekKey === weekKey) return state.built;
    state.weekKey = weekKey;
    const week = win ? applyWindow(state, {orgs:[...state.edits.orgs], sites:[...state.edits.sites]}, win) : applyWeekRows(state, {orgs:[...state.edits.orgs], sites:[...state.edits.sites]}, weekRows);
    // S52-25 WEEKLY-투쟁사업장참고: 3. 2) 투쟁 사업장 현황에 들어간 조직(구성 순서로 보이는 사업장, 이름 맞추기 = 칸 이름 기준)의 4. 1) 칸은 '참고' 한 줄.
    // 그 조직 칸에 쓴 줄(임시저장·주별 표)은 그대로 두고 파일에만 넣지 않는다. 3장에서 빼면 다음 만들기부터 원래 줄.
    for (const r of state.orgs) if (inSites(siteNames, r.org)) week.orgs.set(r.index, [SITE_REF_LINE]);
    const sum = bizRows ? draft.applyBizWindow(state.base, state.me, bizRows, {places:placesOf(state)}) : {base:state.base, summary:state.edits.summary, owners:ownerEdits(state), added:[]};
    state.placeAsk = (sum.added ?? []).filter(n => !Object.keys(placesOf(state) ?? {}).some(k => sameName(k, n))); paintPlace();
    // S67-29: 붙인 문서는 자료실 원본을 받아 그 안건 아래에 그대로(열지 못하면 '첨부 문서: 파일 이름' 한 줄). 같은 자료는 이 상자에서 한 번만 받는다.
    const docRows = (state.discuss ?? []).filter(r => r.file);
    const docs = docRows.length ? await loadDiscussDocs(docRows, {rt, engine:(engine ||= createEngine()), cache:(state.discussDocs ||= new Map())}) : new Map();
    if (state !== s0) throw Object.assign(new Error('주가 바뀌었어요. 다시 눌러 주세요.'), {code:'stale'});
    const data = draft.assembleDraft({...sum.base, date:state.date, requests:formRequests(requestRows().items), schedule:hqFileLines(), discuss:discussFileItems(state.discuss ?? [], docs), ...scheduleForm(shownCalendar(), state.me, state.titles)}, {...state.edits, summary:sum.summary, orgs:week.orgs, sites:week.sites, owners:sum.owners});
    // 3. 2) 투쟁 사업장 현황: 들어간 사업장만, 구성 순서로(뺀 사업장의 글은 칸에 남아 있고 파일에만 없다).
    data.sites = layoutSiteData(data.sites ?? [], siteRows(state), state.layout);
    if (detDetails) data.details = detDetails;
    const {bytes, embedded} = await draft.buildHwpxReport(state.template, data, undefined, {profile:state.profile});
    // 파일 이름: 주간보고_보고일8자리_이름.hwpx — 이름은 로그인 사용자의 표시 이름(프로필 이름, 없으면 로그인 정보의 표시 이름; readContext).
    // 확정 사진(O-6): 이 파일을 만든 바로 그 창 결과. B-4 ④: 2. 1) 사업요약 창 결과(파일에 넣은 지금 상황·담당)도 같은 사진에(section 'biz_summary'), B-4 ④ 2. 2) 주요 사업 창 결과도(section 'biz_detail'). 3장에 들어가 4. 1)이 '참고' 한 줄인 조직도 사진에는 창 줄 그대로 둔다(화면 4. 칸은 3장 칸이 보여 줌).
    state.built = {bytes, changed:draft.changedCount(data), docNote:embedNote(embedded, docs), name:draft.fileNameFor(reportDay(state.start), state.context.me), snapRows:win || bizRows || det ? [...(win ? win.snapshot() : []), ...(bizRows ? bizRows.map(r => draft.summarySnapshotRow(r)).filter(Boolean) : []), ...(det ? detailSnapRows(det.tables) : [])] : null};
    return state.built;
  }
  // WEEKLY-기본HWP ⑤: 만든 .hwpx → .hwp(숨은 칸막이 엔진, 이 기기 안). 바꾸지 못하면 .hwpx 그대로 돌려준다(파일은 꼭 받게) — fell = 까닭 짧은 말.
  // 엔진 결과가 HWP 5(OLE 머리)가 아니면 실패로 본다. 시작하지 못했거나 시간이 다 된 바꾸개는 버린다(다음에 새로 만든다).
  async function asHwp(b) {
    const draft = state?.draft;
    try {
      engine ||= createEngine();
      const out = await engine.toHwp(b.bytes);
      const bytes = out instanceof Uint8Array ? out : new Uint8Array(out ?? []);
      if (draft?.hwpKind(bytes) !== 'hwp5') throw new Error('not hwp5');
      return {bytes, name:b.name.replace(/\.hwpx$/, '.hwp'), type:HWP_TYPE, fell:''};
    } catch (error) {
      const why = draft?.engineReason(error) ?? '파일을 열지 못함';
      console.warn('weekly hwpx: HWP export failed', why);
      if (why !== '파일을 열지 못함') { engine?.close(); engine = null; }
      return {bytes:b.bytes, name:b.name, type:HWPX_TYPE, fell:why};
    }
  }
  const fellNote = f => (f.fell ? ` 한글(.hwp)로 바꾸지 못해 .hwpx로 받았어요(${f.fell}).` : '');
  // [주간보고 초안 받기](WEEKLY-아래칸파일만): 지금 화면 초안 → .hwp 내려받기. 확정은 없다(실시간 저장) — 확정이 하던 일은 묻지 않고 저절로:
  //   수정본을 아직 올리지 않은 주면 이 초안을 자료실 그 주 개인본으로 저장(처음 = 새 자료, 다시 = 그 자료의 새 판 — 다음 주 바탕) + 창 결과 사진(O-6)
  //   + 받은 초안 기록·고침 기록·환류 정리·일정 기억(afterFinal). 수정본을 올린 주는 파일만 받는다(이번 주 최종본은 수정본 그대로).
  //   자료실 저장이 안 돼도 파일은 받는다. 교체가 거절되면 새 자료를 만들지 않는다(개인본 두 벌 방지, 설계 7.4).
  async function doDraft(trigger) {
    if (!await ensure()) return;
    const s = state, mine = run;
    if (s.building) return;
    let b;
    try { b = await build(); } catch (error) { say(error?.code ? error.message : '한글 파일을 만들지 못했어요.', 'error'); return; }
    if (mine !== run || state !== s || s.building) return;
    s.building = true; paintConfirm(); trigger.setAttribute('aria-busy', 'true');
    try {
      say('한글(.hwp) 파일로 바꾸는 중…');
      const f = await asHwp(b);
      if (mine !== run || state !== s) return;
      // 파일은 먼저 내려받는다(누른 뒤 곧바로 — 자료실 저장을 기다리면 브라우저가 누름과 떨어진 내려받기로 보고 파일 이름을 버린다).
      download(f.bytes, f.name, f.type);
      const c = weekConfirmed();
      if (c?.final) {
        say(`"${f.name}"을(를) 다운로드했어요. 이번 주 최종본은 업로드한 수정본 그대로예요.${fellNote(f)}${b.docNote ? ` ${b.docNote}` : ''}`, f.fell ? 'error' : 'ok');
        void recordIssued(s, b.bytes); return;
      }
      const {drive} = await lazy();
      const prev = c?.document_id || '', target = await weeklyTargetOf(s.start);
      let result = prev ? await drive.replaceWeeklyReport(f.bytes, {fileName:f.name, documentId:prev}, {rt}) : null;
      if (!result || result.kind === 'gone') result = await drive.saveWeeklyReport(f.bytes, {fileName:f.name, title:fileNameTitle(f.name), documentDate:reportDay(s.start), folderId:target}, {rt});
      if (mine !== run) return;
      const ok = result.kind === 'created' || result.kind === 'replaced';
      if (ok) toWeeklyFolder(result.document?.id ?? prev, target);
      state.saved = result;
      say(ok ? `"${f.name}"을(를) 다운로드했어요. 다음 주 바탕으로 업무 자료에도 저장했어요.${fellNote(f)}${b.docNote ? ` ${b.docNote}` : ''}` : `"${f.name}"을(를) 다운로드했어요. 업무 자료에는 저장하지 못했어요 — ${result.message}${fellNote(f)}`, ok && !f.fell ? 'ok' : 'error');
      if (ok && s.store) {
        s.store.confirmed = {document_id:String(result.document?.id ?? prev), at:new Date().toISOString()};
        // ORG-기록하나로 O-6(설계 2-8): 개인본 저장에 성공한 직후 한 번, 이 파일을 만든 창 결과를 사진으로. 실패해도 파일은 그대로(그 주는 창 규칙으로 보임).
        if (b.snapRows) void saveReportSnapshot({rt, workspaceId:rt.context.read()?.workspace?.id, week:s.start, documentId:s.store.confirmed.document_id, rows:b.snapRows})
          .then(r => { if (r.ok) window.dispatchEvent(new CustomEvent('kptu:record-window-changed', {detail:{source:'snapshot', week:s.start}})); });
        await recordIssued(s, b.bytes, false);
        afterFinal(s, !!prev);
      } else void recordIssued(s, b.bytes);
    } finally { s.building = false; trigger.removeAttribute('aria-busy'); paintConfirm(); }
  }
  // 이번 주 판이 정해질 때(초안 받기로 개인본 저장·수정본 업로드) 확정이 하던 배우기를 묻지 않고 한다:
  //   고침 기록(처음 초안 ↔ 지금 칸) → 그대로 쓴 줄 표시 → 환류 정리(weekly_review, 처음 1회·다시는 새 동작 10건 이상·주 3회 상한) → 일정 기억(체크된 후보 그대로 저장).
  function afterFinal(s, again) {
    if (!s.store) return;
    recordFeedback(s);
    // WEEKLY-환류전칸(S48-35): 2) 세부 내용에서 고치지도 빼지도 않은 원래 기록 줄 = 그대로 넣음(칸별 '그대로 쓴 비율'에 들어감).
    // WEEKLY-세부내용표: 전환 주부터는 제안 가운데 표로 넣은 회의만(넣지도 빼지도 않은 제안은 답이 없다 — [넣기]·[불러오기] 때 이미 take로 남음).
    const detNow = isRecordWeek(s.start) ? getWeek().detail?.() : null, usedRefs = new Set((detNow?.tables ?? []).map(t => t.from).filter(Boolean));
    const taken = withDetailTakes(s.store.extras?.picks, (getWeek().model?.meetings?.items ?? []).filter(i => !detNow || usedRefs.has(i.ref)));
    if (taken) s.store.extras = {...s.store.extras, picks:taken};
    // WEEKLY-환류전칸(S48-43): 1) 임원 배정 요청에서 손대지 않고 남은 '지난주에서' 줄 = 그대로 넣음. 요청 표를 못 읽은 주(준비 전·실패)는 남기지 않는다.
    const req = getWeek().model?.requests;
    const reqTaken = req && !req.loading && !req.failed?.length && !req.missing ? withRequestTakes(s.store.extras?.picks, req.items) : null;
    if (reqTaken) s.store.extras = {...s.store.extras, picks:reqTaken};
    const due = reviewDue(s.store.extras?.picks, {when:'confirm', confirmed:again});
    if (due.due) s.store.extras = {...s.store.extras, picks:withReview(s.store.extras?.picks, new Date().toISOString())};
    s.store.dirty = true;
    void saveDraft(s).then(() => { if (due.due) void askReview(s); });
    rememberNow(s);
  }

  // ---- 일정 기억(weekly-schedule-memory.js) — WEEKLY-아래칸파일만: 묻지 않고 저절로(사용자 '기억도 마찬가지') ----
  // 후보는 이번 주 판이 정해진 순간의 값(달력 제목과 다르게 쓴 일정·뺀 일정)이고, 예전 묻는 칸에서 미리 체크되던 것을 그대로 기억한다.
  // 기억 칸을 읽지 못한 주(준비 전 포함)는 하지 않는다. 기억은 [주간 정리] 맨 아래 '주간 보고 기억'에서 지울 수 있다.
  function rememberNow(s) {
    const r = getWeek().model?.remembered;
    if (!r?.ready) return;
    const {candidates, used} = memoryCandidates(scheduleItems(fullCalendar()), {titles:s.titles, drops:s.drops});
    const picked = candidates.filter(c => c.checked);
    if (!picked.length && !used.length) return;
    const day = reportDay(s.start);
    void changeMemory(list => withUsed(withEntries(list, picked, day), used, day), rt).then(result => { if (result.ok && state === s) onMemory?.(result.list); }).catch(() => { /* 다음 판에 다시 */ });
  }

  // ---- 환류학습 2: [확정] 때 처음 초안 ↔ 내 최종 개인본 줄 비교(draft.feedback) ----
  // 사람이 확정한 값만 배운다. 그 주 요청 표 행(owner 전용 서버 표)에만 남고 로그·오류 보고에 글을 쓰지 않는다.
  function recordFeedback(s) {
    const st = s?.store;
    if (!st || st.status === 'missing') return null;
    const proposed = st.extras?.proposed ?? proposedNow(s);
    st.extras = {...(st.extras ?? {}), proposed, feedback:feedbackRecord({week:s.start, at:nowIso(), proposed:proposed.cells, final:cellsNow(s)})};
    return st.extras.feedback;
  }

  // ---- 환류학습 3: AI 초안(ai-assist weekly_draft) ----
  // 칸마다 바탕 줄(처음 바탕 initial — 고친 칸 글이 아님)과 그 칸 옆 이번 주 기록 줄을 보낸다. 서버는 그 주 '앞' 주들의 고침 기록·규칙만 읽는다.
  // 몸통 규칙(칸·재료 줄 자르기·덜어 내기)은 weekly-draft-request.mjs(draftRequest) 한 곳. 기록마다 '날짜 [끝남|오늘|예정]'(WEEKLY-개발후보연결 1).
  function aiRequest(s, mode) {
    return draftRequest({start:s.start, mode, cellAt:s.cellAt, initial:s.initial, material:materialOf(s), report:reportDay(s.start)});
  }
  async function callLearn(s, mode) {
    const {request, refs, cells} = aiRequest(s, mode);
    if (!cells) return {ok:false, code:'empty'};
    const r = await callAiAssist(request, {rt}, LEARN_TEXT);
    if (!r.ok) return r;
    if (r.data.week_start !== s.start || !Array.isArray(r.data.cells)) return {ok:false, code:'ai_invalid_response'};
    const out = new Map();
    for (const c of r.data.cells) { const id = refs.get(c?.ref); if (id && Array.isArray(c.lines)) out.set(id, c.lines.map(l => String(l ?? '')).filter(l => l.trim())); }
    return {ok:true, cells:out, learned:r.data.learned ?? {weeks:0, rules:0}};
  }
  // again=true: [AI 초안 다시 쓰기]. 사람이 손대지 않은 칸(지금 글 = 바탕)만 바꾼다. 처음 초안은 AI 칸으로 다시 정한다.
  async function aiDraft(s, again) {
    if (!s?.ai || s.ai.status === 'running') return;
    s.ai.status = 'running'; s.ai.note = 'AI가 지난 수정 기록과 규칙을 보고 이번 주 초안을 쓰는 중…'; paintAi();
    const r = await callLearn(s, 'draft');
    if (state !== s) return;
    const st = s.store;
    if (!r.ok) {
      s.ai.status = 'base'; s.ai.note = r.code === 'empty' ? '' : (LEARN_TEXT[r.code] || LEARN_TEXT.internal_error);
      // 처음 초안(바탕 칸 글)은 바로 서버에 싣는다 — [주간 정리] 칸 줄이 이것을 읽어 그린다(WEEKLY-한흐름확정 ②).
      if (st?.extras && !st.extras.proposed) { st.extras.proposed = proposedNow(s); st.dirty = true; void saveDraft(s); }
      paintAi(); return;
    }
    let changed = 0;
    const proposed = cellsNow(s, 'initial');
    for (const [id, lines] of r.cells) {
      proposed.set(id, lines);
      const at = s.cellAt.get(id); if (!at) continue;
      const now = s.edits[at.section].get(at.index) ?? [];
      const same = (a, b) => JSON.stringify(a.filter(x => x.trim())) === JSON.stringify(b.filter(x => x.trim()));
      if (!same(now, s.initial.get(id) ?? []) || same(lines, now)) continue;
      s.edits[at.section].set(at.index, [...lines]); changed++;
    }
    if (st?.extras) st.extras.proposed = {...proposedNow(s), ai:true, cells:cellList(proposed)};
    s.built = null;
    s.ai.status = 'done';
    s.ai.note = `AI 초안: 지난 ${r.learned.weeks}주 수정 기록·규칙 ${r.learned.rules}줄을 보고 ${changed}칸을 수정해 썼어요(바탕과 다른 줄은 파란 글씨). 칸에서 수정해 주세요.`;
    if (st) { st.dirty = true; void saveDraft(s); } // 처음 초안·고친 칸을 바로 서버에([주간 정리] 칸 줄이 읽음)
    paintAi(); renderMismatches();
  }
  // 다 그린 뒤 확정 칸 탭 숫자·빈 줄을 다시 센다(WEEKLY-화면정돈 ③).
  function paintAi() { paintAiNow(); paintTabs(); }
  function paintAiNow() {
    const p = body.querySelector('[data-hwpx-ai-draft]'), a = state?.ai;
    if (!p) return;
    p.hidden = !a?.note && a?.status !== 'done';
    p.replaceChildren(a?.note ?? '');
  }

  // ---- 환류학습 4: 이번 주 판이 정해진 뒤 환류 정리(ai-assist weekly_review) — WEEKLY-아래칸파일만: 화면 칸 없이 서버에 남기만 한다 ----
  // 고침 기록이 서버에 저장된 뒤 한 번 부른다. 서버가 같은 행에 규칙·보고를 쓰면 이 상자는 다시 읽어 합친다(syncDraft).
  async function askReview(s) {
    // 고침 기록이 서버에 실린 뒤에만(다른 저장이 돌고 있었으면 끝나기를 기다려 한 번 더).
    for (let i = 0; i < 3 && state === s && s.store && (s.store.flight || s.store.dirty); i++) await (s.store.flight ?? saveDraft(s));
    if (state !== s || s.store?.status !== 'saved' || !s.store.extras?.feedback) return;
    const r = await callAiAssist({kind:'weekly_review', week_start:s.start}, {rt}, LEARN_TEXT);
    if (state !== s) return;
    if (r.ok && r.data.week_start === s.start && r.data.saved) { void syncDraft(s); try { window.dispatchEvent(new CustomEvent('kptu:weekly-learn-changed', {detail:{start:s.start}})); } catch { /* 다시 그리기만 못 함 */ } }
  }

  // ---- 받은 초안 기록 (WEEKLY-개인본대조 W-2, draft.issued) ----
  // 파일을 내줄 때(.hwpx 받기·HWP로 받기·확정) 그 파일의 1~4절 글 줄을 그 주 임시저장 draft.issued 에 적는다. 새 표·새 저장소 없음(같은 서버 길, owner RLS).
  // 같은 줄이면 다시 쓰지 않고, 여러 번 내주면 가장 나중에 내준 것이 기준이다. 읽을 줄이 없거나 너무 길면 적지 않는다(원장 쪽이 그 주를 건너뜀). 실패해도 파일 받기는 그대로다.
  async function recordIssued(s, bytes, save = true) {
    const st = s?.store;
    if (!st || st.status === 'missing') return;
    let issued = null;
    try { issued = await s.draft.issuedFrom(bytes, new Date().toISOString(), undefined, {profile:s.profile}); } catch { return; } // ⑤-3c: 파일을 만든 같은 양식으로 줄 나누기
    if (!issued || sameIssuedLines(st.issued, issued)) return;
    st.issued = issued;
    if (save) { st.dirty = true; void saveDraft(s); }
  }

  // ---- 임시저장 (weekly-draft-store.js) ----
  // The week's saved draft, read once a box opening (a reopen reads it again).
  function readDraftFor(start) {
    if (weekDraft?.start === start) return weekDraft.flight;
    const entry = {start};
    entry.flight = readWeekDraft(start, rt).catch(() => ({failed:true}));
    weekDraft = entry;
    return entry.flight;
  }
  // Cell names (not row numbers): summary 'area›task', organizations by name; the same name twice is told apart by n.
  function indexCells(s) {
    s.cellOf = {}; s.cellAt = new Map(); s.initial = new Map();
    for (const [section, list, keyOf] of [['summary', s.rows, summaryKey], ['orgs', s.orgs, orgKey], ['sites', s.sites, orgKey]]) {
      const keys = cellKeys(list, keyOf), map = new Map();
      list.forEach((row, i) => { const id = cellId(section, keys[i].key, keys[i].n); map.set(row.index, id); s.cellAt.set(id, {section, index:row.index}); s.initial.set(id, [...(s.edits[section].get(row.index) ?? [])]); });
      s.cellOf[section] = map;
    }
  }
  // 사업요약표 담당 칸 직접 쓴 값 → 요약 표 줄 번호별 글(파일 담당 칸에 넣음). 칸 이름이 같은 줄만.
  function ownerEdits(s) {
    const out = new Map(), owners = s.owners ?? {};
    for (const [id, at] of s.cellAt) if (at.section === 'summary') { const text = owners[parseCellId(id).key]; if (text) out.set(at.index, text); }
    return out;
  }
  // ---- ①-b 양식에 없는 사업영역 칸 고르기 ----
  function placesOf(s) { return s?.places?.map ?? null; }
  // 다 그린 뒤 확정 칸 탭 숫자·빈 줄을 다시 센다(WEEKLY-화면정돈 ③).
  function paintPlace() { paintPlaceNow(); paintTabs(); }
  function paintPlaceNow() {
    const s = state && state.start === getWeek().start ? state : null, ask = s?.placeAsk ?? [];
    placeLine.hidden = !ask.length;
    if (!ask.length) { placeLine.replaceChildren(); return; }
    const choices = s.draft.placeChoices(s.base, s.me);
    placeLine.replaceChildren(...ask.map(name => {
      const row = el('p', 'journal-hwpx-place-row'); row.dataset.hwpxPlaceRow = name;
      const sel = el('select'); sel.dataset.hwpxPlacePick = name; sel.setAttribute('aria-label', `${name} 넣을 칸 선택`);
      const opt = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
      sel.append(opt('', '칸 선택'), ...choices.map(c => opt(JSON.stringify([c.area, c.task]), `${c.area} › ${c.task}`)), opt('new', '표 끝 새 줄로 두기'));
      row.append(el('span', 'journal-muted', `${name}: 양식에 자리가 없어 표 끝 새 줄로 넣었어요.`), ' ', sel);
      return row;
    }));
  }
  function pickPlace(name, value) {
    const s = state; if (!s || !name || value === '') return;
    let c = null;
    try { const [area, task] = value === 'new' ? ['', ''] : JSON.parse(value); c = {area:String(area ?? ''), task:String(task ?? '')}; } catch { return; }
    if (value !== 'new' && !s.draft.placeChoices(s.base, s.me).some(x => x.area === c.area && x.task === c.task)) return; // 내 양식 줄만
    s.places = withPlace(s.places, name, c, new Date().toISOString());
    if (s.store) { s.store.extras = {...(s.store.extras ?? {}), places:s.places}; s.store.dirty = true; }
    s.placeAsk = (s.placeAsk ?? []).filter(n => !sameName(n, name));
    const kept = currentDraft(s); rebase(); placeCells(s, kept); s.built = null;
    if (s.store) void saveDraft(s);
    paintPlace(); renderEdit();
    say(value === 'new' ? `${name}은(는) 표 끝 새 줄로 둘게요. 다음 주에도 같아요.` : `${name}을(를) ${c.area} › ${c.task} 칸에 넣을게요. 다음 주에도 같아요.`, 'ok');
  }
  // S67-30: [주간 정리] 2. 1) 사업영역 줄 ⋯ [이 칸 빼기]·[다른 칸 안으로]·[다시 넣기]·[따로 두기] — 그 주 draft.places에 표시만(사업영역·지금 상황은 그대로).
  // 고른 자리와 같은 길: 바탕을 다시 만들고(빈 내 줄 더하기·빼기), 바로 한 번 저장한다. 바탕을 아직 안 연 주는 하지 않는다(false).
  // 바탕을 아직 안 연 주(그 주 다시 들어옴·새로고침 뒤)는 그 주 행의 draft.places(없으면 지난주에서 이어 쓴 값)를 바로 읽고 쓴다 — 상자를 열지 않아도 표가 같은 모양.
  const carriedAreaPlaces = new Map(); // week → places | null(아직 모름·없음). 화면 세션 메모리만.
  function weekPlaces(week, row = undefined) {
    const w = row === undefined ? getWeek() : {start:week, row};
    const own = readExtras(w.start === week ? w.row?.draft : null).places;
    if (own) return own;
    if (!carriedAreaPlaces.has(week)) {
      carriedAreaPlaces.set(week, null);
      void readCarriedPlaces(week, rt).then(p => { carriedAreaPlaces.set(week, p ?? null); if (p && getWeek().start === week && !openFor(week)) onBase(week); }, () => {});
    }
    return carriedAreaPlaces.get(week) ?? null;
  }
  async function setAreaLayout(week, name, change) {
    if (!name) return false;
    const s = openFor(week);
    if (!s) {
      const at = new Date().toISOString(), carried = weekPlaces(week);
      try { await writeDirect(week, d => { const ex = readExtras(d); return putExtras({...(d ?? {})}, {...ex, places:withAreaChange(ex.places ?? carried, name, change, at)}); }); return true; }
      catch { return false; }
    }
    s.places = withAreaChange(s.places, name, change, new Date().toISOString());
    if (s.store) { s.store.extras = {...(s.store.extras ?? {}), places:s.places}; s.store.dirty = true; }
    s.placeAsk = (s.placeAsk ?? []).filter(n => !sameName(n, name));
    const kept = currentDraft(s); rebase(); placeCells(s, kept); s.built = null;
    if (s.store) { clearTimeout(s.store.timer); await saveDraft(s); }
    paintPlace(); renderEdit();
    return true;
  }
  function currentDraft(s) {
    const cells = new Map([...s.cellAt].map(([id, at]) => [id, s.edits[at.section].get(at.index) ?? []]));
    const typedMe = s.meFrom === 'typed';
    return makeDraft({base:s.baseInfo ? {...s.baseInfo, digest:s.digest} : null, me:typedMe ? s.me : '', meFrom:typedMe ? 'typed' : '', date:s.date === s.defaultDate ? '' : s.date, cells, initial:s.initial,
      keep:s.store?.keep ?? [], titles:s.titles, drops:s.drops, docs:s.docs ?? [], areas:s.areas ?? null, confirmed:s.store?.confirmed ?? null, issued:s.store?.issued ?? null, extras:s.store?.extras ?? null,
      hq:s.hq ?? [], discuss:s.discuss ?? [], hand:s.hand ?? null, owners:s.owners ?? null, siteLayout:s.layoutOwn ? s.layout : null});
  }
  // Put a draft's cells into the current base by name; what does not fit is kept aside (shown folded, saved again as it was).
  function placeCells(s, d) {
    const placed = placeDraft(d, new Set(s.cellAt.keys()), s.initial); // S52-24: 부호만 다른 이름으로 나뉘어 저장된 요약 칸은 같은 주제 칸에 붙인다
    for (const [id, at] of s.cellAt) s.edits[at.section].set(at.index, placed.cells.has(id) ? placed.cells.get(id) : [...s.initial.get(id)]);
    if (s.store) s.store.keep = placed.unplaced;
    s.built = null;
    return placed;
  }
  // A whole draft into the box: name and date first (my rows depend on the name), then the cells and the schedule titles.
  function applyDraft(s, d) {
    const typedMe = d.me_from === 'typed' && !!d.me, me = typedMe ? d.me : s.meResolved;
    s.meFrom = typedMe ? 'typed' : s.meResolvedFrom;
    // 투쟁 사업장 구성·2) 주요 일정 줄: 합친 판(다른 기기·[주간 정리]가 쓴 것 포함). 구성에 바탕에 없는 사업장이 생기면 바탕을 다시 만든다.
    s.hq = draftHq(d);
    s.discuss = draftDiscuss(d);
    s.hand = draftHand(d);
    s.owners = draftOwners(d);
    const own = draftSiteLayout(d);
    if (own) { s.layout = own; s.layoutOwn = true; }
    const needSites = missingSites(s.sites ?? [], s.layout, s.context.organizations.map(o => o.name)).length > 0;
    if (me !== s.me || needSites || needAreas(s)) { s.me = me; rebase(); }
    s.date = d.date || s.defaultDate;
    const placed = placeCells(s, d);
    s.titles = placed.titles; s.drops = placed.drops; s.docs = draftDocs(d); s.areas = draftAreaSummaries(d);
    return placed;
  }
  async function attachDraft(s, baseInfo, saved) {
    s.baseInfo = baseInfo ?? null;
    s.store = {status:'idle', known:null, last:null, timer:0, conflicts:[], keep:[], dirty:false, flight:null, again:false, confirmed:null, resumed:null, savedAt:null, issued:null, extras:{}};
    s.digest = await baseDigest(s.initial).catch(() => '');
    if (saved?.missing) { s.store.status = 'missing'; paintDraft(); return; }
    if (saved?.failed) { s.store.status = 'readFailed'; paintDraft(); return; }
    s.store.known = saved.row;
    const d = saved.row?.draft;
    s.store.last = d ?? null;
    s.store.issued = d?.issued ?? null;
    s.store.extras = draftExtras(d); // 처음 초안·고침 기록·규칙 목록: 이 상자는 읽은 그대로 다시 실어 보낸다(처음 초안이 없을 때만 지금 바탕으로 정함)
    s.docs = draftDocs(d);
    s.areas = draftAreaSummaries(d); // 사업영역 한 줄 요약(이제 화면에 쓰지 않음, 데이터는 보존): 이 상자는 고치지 않고 읽은 그대로 다시 실어 보낸다
    s.owners = draftOwners(d);
    s.store.savedAt = saved.row?.saved_at ?? null;
    if (hasContent(d)) {
      applyDraft(s, d);
      s.store.confirmed = d.confirmed ?? null;
      s.store.resumed = {at:saved.row.saved_at, otherBase:!!(d.base?.digest && s.digest && d.base.digest !== s.digest)};
      s.store.status = 'saved';
    }
    paintDraft();
  }
  // Typing in a cell: a question still open about that cell is answered "this device".
  function typed(cell) {
    const st = state?.store;
    if (st?.conflicts.length) { const before = st.conflicts.length; st.conflicts = st.conflicts.filter(c => c.cell !== cell); if (st.conflicts.length !== before) paintConflicts(); }
    touchDraft();
  }
  function touchDraft() {
    const s = state, st = s?.store;
    if (!st || st.status === 'missing') return;
    st.dirty = true;
    st.retries = 0; clearTimeout(st.retryTimer); st.retryTimer = null;
    clearTimeout(st.timer);
    st.timer = setTimeout(() => { void saveDraft(s); }, draftDelay);
    paintDraftSub();
  }
  // 저장하지 못했을 때: 간격을 늘려 다시 시도(RETRY_DELAYS 다 쓰면 멈추고 [다시]만 남음).
  function retryLater(s) {
    const st = s?.store;
    if (!st || st.retryTimer || state !== s) return;
    const delay = retryDelays[st.retries ?? 0];
    if (delay == null) return;
    st.retries = (st.retries ?? 0) + 1;
    st.retryTimer = setTimeout(() => { st.retryTimer = null; if (state === s && st.dirty && !st.flight) void saveDraft(s); }, delay);
  }
  // Another device's draft (theirs) against mine and the last version both had: one-side changes merge, a cell changed on both asks.
  // Returns the draft to write next. A box already closed (or another week's) is not redrawn: the merged draft is written as it is
  // (a cell changed on both keeps the other device's value — nothing is asked on a closed box).
  function mergeIn(s, theirs, mine = currentDraft(s)) {
    const st = s.store;
    const {draft: merged, conflicts} = merge3(st.last, mine, theirs);
    st.last = theirs ?? null;
    st.issued = merged.issued ?? null; // 받은 초안 기록은 더 나중에 낸 쪽(다른 기기 것일 수 있음)
    st.extras = draftExtras(merged); // 처음 초안·고침 기록·규칙 목록도 칸마다 더 나중 것
    s.areas = draftAreaSummaries(merged); // 사업영역 한 줄 요약도 합친 판(서버가 그사이 쓴 AI 줄 포함)
    if (state !== s) return merged;
    // Nothing came from the other side (e.g. a row made by the request table meanwhile): keep the box as it is.
    if (!conflicts.length && sameDraft(merged, mine)) return currentDraft(s);
    const focus = doc.activeElement?.id, at = [doc.activeElement?.selectionStart, doc.activeElement?.selectionEnd];
    applyDraft(s, merged);
    st.conflicts = [...st.conflicts.filter(c => !conflicts.some(n => n.cell === c.cell)), ...conflicts];
    if (state === s && opened && s.cellAt) {
      renderEdit();
      const back = focus && doc.getElementById(focus);
      if (back) { back.focus(); try { back.setSelectionRange(at[0], at[1]); } catch { /* not a text field */ } }
    }
    return currentDraft(s);
  }
  async function saveDraft(s) {
    const st = s?.store;
    if (!st || st.status === 'missing') return;
    clearTimeout(st.timer);
    if (st.flight) { st.again = true; return st.flight; }
    if (!st.dirty) return;
    st.dirty = false; st.status = 'saving'; paintDraft();
    st.flight = (async () => {
      let mine = currentDraft(s);
      for (let attempt = 0; attempt < 3; attempt++) {
        if (!st.known) {
          const read = await readWeekDraft(s.start, rt);
          if (read.missing) { st.status = 'missing'; return; }
          st.known = read.row;
          if (read.row.draft) mine = mergeIn(s, read.row.draft, mine);
        }
        if (state === s) mine = currentDraft(s);
        const r = await writeWeekDraft({start:s.start, known:st.known, draft:mine}, rt);
        if (r.missing) { st.status = 'missing'; return; }
        if (r.ok) { st.known = r.row; st.last = mine; st.savedAt = r.row.saved_at; st.status = 'saved'; st.retries = 0; clearTimeout(st.retryTimer); st.retryTimer = null; if (weekDraft?.start === s.start) weekDraft = null; try { onDraft?.(s.start, r.row); } catch { /* 화면 다시 그리기만 못 함 */ } return; }
        st.known = r.row;
        mine = mergeIn(s, r.row.draft, state === s ? currentDraft(s) : mine);
      }
      throw Object.assign(new Error('changed'), {code:'changed'});
    })().catch(error => {
      st.status = 'failed'; st.dirty = true;
      // 서버·네트워크 오류만 자동으로 다시 시도한다. 다른 칸이 같은 행을 계속 바꿔 합치지 못한 경우('changed')는 다시 시도해도 같은 경쟁이라
      // 화면을 다시 그려 고치던 칸을 흔들 수 있어 자동으로 하지 않고 [다시]에 맡긴다(아래 칸 줄에는 저장하지 못했어요로 보임).
      if (error?.code !== 'changed') retryLater(s);
    })
      .finally(() => {
        st.flight = null; if (state === s) paintDraft();
        if (st.again) { st.again = false; if (st.dirty && state === s) void saveDraft(s); }
        // 이 쓰기 동안 다른 칸([주간 정리] 2)·요청 표 등)이 같은 행에 쓴 것: 쓰기가 끝난 뒤 서버 판을 한 번 읽어 합친다(STAB-main화면시험흔들림).
        if (st.resync) { st.resync = false; if (state === s && !st.flight) void syncDraft(s); }
      });
    return st.flight;
  }
  // Back on this screen: the server may hold a newer draft (written on the phone) — merge it the same way.
  // row: 다른 칸이 방금 쓰고 돌려받은 행(있으면 서버를 다시 읽지 않고 바로 합친다 — 상자 5번을 곧바로 열어도 같은 값).
  async function syncDraft(s, row = null) {
    const st = s?.store;
    if (!st || st.flight || st.status === 'missing' || !st.known) return;
    let read;
    // 상자가 이미 더 새 판을 알면(그 뒤 상자 자신이 씀) 받은 행은 옛 판이라 합치지 않는다(옛 값으로 되돌리지 않게).
    if (row?.draft) { if (!(String(row.saved_at ?? '') > String(st.known.saved_at ?? ''))) return; read = {missing:false, row}; }
    else try { read = await readWeekDraft(s.start, rt); } catch { return; }
    if (state !== s || read.missing || st.flight) return;
    if ((read.row.saved_at ?? null) === (st.known.saved_at ?? null)) return;
    st.known = read.row;
    mergeIn(s, read.row.draft);
    if (state === s && opened) renderMaterial(); // S46-22: [주간 정리]에서 뺀 제안(picks)도 바로
    if (!sameDraft(currentDraft(s), read.row.draft)) { st.dirty = true; void saveDraft(s); }
    paintDraft();
  }
  function paintDraft() {
    paintConfirm(); // 아래 칸 초안 줄 '자동 저장 · HH:MM'도 같은 저장 시각
    const st = state?.store;
    if (!st) {
      // 바탕을 열기 전: 그 주 행의 임시저장 시각(다른 기기·[주간 정리] 누름이 쓴 것 포함).
      const at = getWeek().row?.saved_at;
      draftLine.hidden = !at; draftLine.dataset.kind = '';
      draftLine.replaceChildren(at ? el('span', 'journal-hwpx-draft-text', `저장 ${hm(at)}`) : ''); draftLine.removeAttribute('title'); return;
    }
    draftLine.hidden = false;
    draftLine.dataset.kind = st.status === 'failed' ? 'error' : '';
    // 글은 말줄임 칸 하나에 넣고(제목 줄이 좁으면 잘림), 전체 글은 title로 둔다.
    const text = value => { const t = el('span', 'journal-hwpx-draft-text', value); draftLine.title = value; return t; };
    if (st.status === 'missing') draftLine.replaceChildren(text(DRAFT_TEXT.missing));
    else if (st.status === 'saving') draftLine.replaceChildren(text(DRAFT_TEXT.saving));
    else if (st.status === 'failed') { const again = button('다시', 'hwpxDraftRetry'); again.setAttribute('aria-label', '임시저장 다시'); draftLine.replaceChildren(text(DRAFT_TEXT.failed), again); }
    else if (st.status === 'readFailed') draftLine.replaceChildren(text(DRAFT_TEXT.readFailed));
    else if (st.savedAt && st.status === 'saved') draftLine.replaceChildren(text(`저장 ${hm(st.savedAt)}`));
    else { const at = getWeek().row?.saved_at; draftLine.hidden = !at; draftLine.replaceChildren(at ? text(`저장 ${hm(at)}`) : ''); }
  }
  const cellLabel = cell => {
    if (cell === 'me') return '담당 팀원 칸의 내 이름';
    if (cell === 'date') return '■ 일시';
    if (cell.startsWith('area:')) return word('사업요약표 사업영역 한 줄');
    const t = titles();
    if (cell === 'hq') return `${t.atHq} 줄`;
    if (cell === 'discuss') return `${t.atDiscuss} 줄`;
    if (cell === 'hand') return `${t.calendar}·참고 손으로 더한 줄`;
    if (cell === 'sites_layout') return `${t.atSites} 넣고 뺀 구성`;
    if (cell.startsWith('title:') || cell.startsWith('drop:')) { const key = cell.slice(cell.indexOf(':') + 1), item = scheduleItems(fullCalendar()).find(i => i.key === key); return `${t.calendar} ${item ? `${item.label} ${item.time} ${item.title}` : ''}${cell.startsWith('drop:') ? ' 빼기' : ''}`.trim(); }
    const {section, key, n} = parseCellId(cell.slice(4));
    return `${SECTION_NAME[section] ?? section} · ${key.replace('›', ' › ')}${n ? ` (${n + 1}번째)` : ''}`;
  };
  const cellText = value => (value === 'drop' ? '뺌' : value === 'keep' ? '넣음' : value == null ? '(바탕 그대로)'
    : Array.isArray(value) ? value.map(l => (typeof l === 'string' ? l : [l?.day, l?.time, l?.title].filter(Boolean).join(' '))).filter(l => l.trim()).join(' / ') || '(빈 칸)'
    : typeof value === 'object' && Array.isArray(value.order) ? `넣음 ${value.order.join(', ') || '없음'}${value.hidden?.length ? ` · 뺌 ${value.hidden.join(', ')}` : ''}`
    : typeof value === 'object' ? [value.day, value.time, value.title, value.place, value.who].filter(Boolean).join(' / ') : String(value));
  function conflictBox(s) {
    const box = el('details', 'journal-hwpx-plans'); box.dataset.hwpxConflicts = ''; box.open = true;
    box.append(el('summary', '', `다른 기기에서도 수정한 칸 ${s.store.conflicts.length}개 — 어느 쪽으로 할까요? (선택할 때까지 다른 기기 것을 둬요)`));
    const list = el('ul', 'journal-hwpx-material');
    s.store.conflicts.forEach((c, i) => {
      const li = el('li'); li.dataset.hwpxConflictItem = c.cell;
      li.append(el('span', 'journal-weekly-label', `${cellLabel(c.cell)}: `), doc.createTextNode(`이 기기 ‘${cellText(c.mine)}’ · 다른 기기 ‘${cellText(c.theirs)}’ `));
      const mine = button('이 기기 것', 'hwpxConflictPick'); mine.dataset.hwpxConflictPick = 'mine'; mine.dataset.hwpxConflict = String(i);
      const theirs = button('다른 기기 것', 'hwpxConflictPick'); theirs.dataset.hwpxConflictPick = 'theirs'; theirs.dataset.hwpxConflict = String(i);
      li.append(mine, theirs); list.append(li);
    });
    box.append(list);
    return box;
  }
  function paintConflicts() { if (state && opened) renderEdit(); }
  function pickConflict(i, side) {
    const s = state, c = s?.store?.conflicts[i];
    if (!c) return;
    s.store.conflicts.splice(i, 1);
    if (side === 'mine') {
      const v = c.mine;
      if (c.cell === 'me') { const kept = currentDraft(s); s.me = v ?? s.meResolved; s.meFrom = v ? 'typed' : s.meResolvedFrom; rebase(); placeCells(s, kept); }
      else if (c.cell === 'date') s.date = v ?? s.defaultDate;
      else if (c.cell.startsWith('title:')) { const key = c.cell.slice(6); if (v) s.titles.set(key, {...v}); else s.titles.delete(key); }
      else if (c.cell === 'hq') s.hq = v ?? [];
      else if (c.cell === 'discuss') s.discuss = v ?? [];
      else if (c.cell === 'hand') s.hand = v ?? null;
      else if (c.cell.startsWith('owner:')) { const owners = {...(s.owners ?? {})}; if (v) owners[c.cell.slice(6)] = v; else delete owners[c.cell.slice(6)]; s.owners = owners; }
      else if (c.cell === 'sites_layout') { s.layout = v ? readSiteLayout({...v, at:new Date().toISOString()}) : s.carriedLayout; s.layoutOwn = !!v; const kept = currentDraft(s); rebase(); placeCells(s, kept); }
      else if (c.cell.startsWith('area:')) { const id = c.cell.slice(5), areas = {...(s.areas ?? {})}; if (v) areas[id] = {text:v, hash:'', edited:true, at:new Date().toISOString()}; else delete areas[id]; s.areas = areas; }
      else if (c.cell.startsWith('drop:')) { const key = c.cell.slice(5); if (v) s.drops.set(key, v); else s.drops.delete(key); }
      else { const at = s.cellAt.get(c.cell.slice(4)); if (at) s.edits[at.section].set(at.index, v ?? [...s.initial.get(c.cell.slice(4))]); }
      s.built = null;
    }
    renderEdit();
    touchDraft();
  }
  doc.addEventListener('visibilitychange', () => {
    if (!state?.store) return;
    if (doc.visibilityState === 'hidden') { if (state.store.dirty) void saveDraft(state); }
    else void syncDraft(state);
  });
  // 화면을 떠날 때(탭 닫기·앱 전환)도 마지막 저장을 한 번 더 시도한다.
  doc.defaultView?.addEventListener('pagehide', () => { if (state?.store?.dirty) void saveDraft(state); });
  // A draft that could not be saved yet: warn before the page goes away (what was typed is only on this screen).
  doc.defaultView?.addEventListener('beforeunload', event => { const st = state?.store; if (st && st.status !== 'missing' && (st.dirty || st.flight)) { event.preventDefault(); event.returnValue = ''; } });

  // ORG-쟁의단계 ② '지울까요?' [줄 비우기]: 그 사업장 칸을 그 주 draft 에서 빈 칸으로(칸 줄 한 벌 — weekly-flow-cells.js 가 그대로 그린다). 쓰기 한 번.
  const onClick = event => {
    const b = event.target.closest('button');
    if (!b || !event.currentTarget.contains(b) || b.disabled) return;
    if (b.matches('[data-hwpx-draft-get]')) { void doDraft(b); return; }
    if (b.matches('[data-hwpx-final-pick], [data-hwpx-final-swap]')) { if (!finalBusy) finalInput.click(); return; }
    if (b.matches('[data-hwpx-final-get]')) { void getFinal(); return; }
    if (b.matches('[data-hwpx-form-retry]')) { const again = formRetry; formRetry = null; void again?.(); return; }
    if (b.matches('[data-hwpx-fill-undo]')) {
      const created = fillUndo; fillUndo = null; b.remove();
      if (created?.length) void import('./weekly-final-fill.js').then(m => m.undoFill(created, {rt, notify:text => say(text, 'error')})).then(r => { if (r?.status === 'moved' || r?.status === 'partial') say(word(`채운 조직 기록 ${r.moved.length}줄을 휴지통으로 옮겼어요.`), 'ok'); }).catch(() => say(word('되돌리지 못했어요. 조직 기록에서 삭제해 주세요.'), 'error'));
      return;
    }
    if (b.matches('[data-hwpx-draft-retry]')) { if (state?.store) { state.store.dirty = true; state.store.retries = 0; clearTimeout(state.store.retryTimer); state.store.retryTimer = null; void saveDraft(state); } }
    else if (b.matches('[data-hwpx-conflict-pick]')) pickConflict(Number(b.dataset.hwpxConflict), b.dataset.hwpxConflictPick);
    else if (b.matches('[data-hwpx-append]')) { const key = b.dataset.hwpxTarget || doc.getElementById(b.dataset.hwpxPickFrom)?.value; if (!key) return; append(key, b.dataset.hwpxText); const took = state && markPick(state, pickIndex(state).get(b.dataset.hwpxPickKey), 'take'); if (b.closest('[data-hwpx-org-ref]') || took) renderMaterial(); say('붙였어요. 칸에서 수정할 수 있어요.'); }
    else if (b.matches('[data-hwpx-pick-drop], [data-hwpx-pick-put], [data-hwpx-pick-undo]') && state) onPick(b);
  };
  host.addEventListener('click', onClick);
  topLine.addEventListener('click', onClick);

  return {
    // The shown week or the owner changed: a draft belongs to one week, so it closes.
    setWeek(week) { if ((state && week !== state.start) || (flight && flight.week !== week)) close(); else { paintTop(); paintConfirm(); } },
    // 그 주 행이 바뀌었다(다시 읽음·[주간 정리]가 씀): 맨 위 한 줄·확정 줄만 다시.
    paint() { paintTop(); paintConfirm(); },
    // 칸 줄이 아직 없을 때 [주간 정리]가 부른다: 바탕을 열어 처음 초안(proposed)을 만든다.
    prepare: () => ensure(),
    // WEEKLY-내양식자유변형 ⑤-3b: 화면 절 제목(weekly-screen-titles.mjs). 아직 모르면 null — 알게 되면 onBase 로 다시 그린다.
    formTitles, readTitles,
    // 바탕이 있나: 'some'(열렸거나 자료실에 있음) | 'none'(자료실에 없음) | 'unknown'(아직 모름·못 읽음). checkBase(week)는 한 번 읽고 끝나면 onBase.
    baseState, checkBase,
    // WEEKLY-내양식자유변형 ②: 기기 한글 파일 → .hwpx 묶음(옛 .hwp는 같은 변환 엔진으로 바꿈). 바탕으로 열지 않는다(양식 읽기만).
    // 반환 {pkg} | {error:'화면 글'}. 파일 내용은 기기 메모리에만.
    hwpxPackage: file => hwpxPackage(file),
    // 그 주 바탕이 내 개인본이고 그보다 나중 팀 확정본에서 내 칸이 바뀐 곳(칸 id → 줄). 바탕을 연 판에서만.
    team: start => (state && state.start === start && state.teamDiff ? {diff:state.teamDiff, title:state.teamTitle ?? ''} : null),
    // WEEKLY-사업영역묶음 ②: 그 주 바탕(양식)을 연 판에서 사업영역 이름 → 양식 첫 칸 이름(Map). 양식에 내 줄이 없으면 null.
    // S67-31: 아직 안 열었으면(그 주 다시 들어옴·새로고침 — 칸 줄이 이미 있어 [주간 정리]가 prepare 를 부르지 않음) null 을 돌려주고 바탕을 한 번 연다.
    areaGroups, groupsPending, groupsFailed,
    // S67-30: 그 주 주간보고 칸 모양({hide, into}, weekly-area-layout.mjs) — 바탕을 연 판이면 상자 값, 아니면 그 주 행(또는 지난주에서 이어 쓴 값).
    areaLayout: (start, row = undefined) => areaLayout(openFor(start) ? placesOf(state) : weekPlaces(start, row)),
    setAreaLayout,
    topLine,
    requestNote: reqNote,
    // The week's reads landed: refresh only the candidates beside the rows (what was typed stays).
    refresh() { if (state) state.built = null; renderMaterial(); renderRequestNote(); paintHqNote(); },
    // [주간 정리]가 그 주 임시저장(2) 주요 일정 줄·일정 칸별 고침)을 썼다: 열린 상자는 서버 판과 맞춘다(3자 비교, 고치던 칸은 그대로).
    // WEEKLY-환류전칸 ⑤·S52-31: [주간 정리] 5. 주요 일정 줄 ⋯ — 'fix'(그 줄 자리에 고치기 칸) · 'drop'(이번 주 파일에서 빼기) · 'put'(다시 넣기)
    //   · 'origin'(기억한 이름·고친 값 대신 이번 주만 원래 제목) · 'peek'(고친 줄의 원래 값을 표 아래 한 줄에). 'save'·'cancel' = 열린 칸의 [저장]·[취소]. 'ai' = 표 제목 줄 [AI로 다듬기].
    schedule(key, how) {
      if (how === 'fix') { openSchedEdit(key); return; }
      if (how === 'save') { void saveSchedEdit(); return; }
      if (how === 'cancel') { closeSchedEdit(); return; }
      if (how === 'ai') { void schedAiRun(); return; }
      // S53-1 WEEKLY-고침표시빼기: 'peek' = 고친 줄의 원래 값(달력 제목·장소)을 표 아래 한 줄에 잠깐 보인다(저장 없음).
      if (how === 'peek') {
        void ensure().then(s => {
          const item = s && schedItem(key);
          if (!item) return;
          setSchedNote(s.start, `원래: ${item.title}${item.place ? ` / ${item.place}` : ''}`, false, 8000); onSchedule();
        });
        return;
      }
      if (how !== 'drop' && how !== 'put' && how !== 'origin') return;
      if (schedEdit?.key === key) schedEdit = null;
      const week = getWeek().start, s = openFor(week);
      // 누름 한 번 = 바로 저장 한 번(타자 자동저장 2초를 기다리지 않음) → 저장되면 [주간 정리] 표가 다시 그려진다. 바탕을 열지 않은 주는 그 주 행에 바로(⑤).
      if (s) {
        setDrop(key, how);
        if (how === 'drop') dropNotice(key);
        if (s.store) { clearTimeout(s.store.timer); void saveDraft(s); }
        return;
      }
      void dropDirect(week, key, how).then(ok => { if (ok && how === 'drop') dropNotice(key); }, () => notify('저장하지 못했어요. 잠시 뒤 다시 해 주세요.', {error:true}));
    },
    // [주간 정리] 5. 주요 일정 표가 그릴 때 읽는다: 열린 줄(열쇠·칸 마디), 표 아래 한 줄, AI로 다듬기 중.
    scheduleView(start) {
      return {edit:schedEdit?.start === start ? {key:schedEdit.key, form:schedEdit.form, saving:schedEdit.saving} : null,
        note:schedNote?.start === start ? schedNote : null, aiBusy:schedAi};
    },
    // 표를 다시 그린 뒤(journal.js): 열린 칸의 초점을 되돌린다.
    afterRender,
    sync(start, row = null) { if (state?.store && state.start === start) { if (state.store.flight) state.store.resync = true; else void syncDraft(state, row); } paintTop(); paintConfirm(); },
    close,
  };
}
