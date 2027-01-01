#!/usr/bin/env node
// PR마다 도는 화면 시험(App browser E2E)을 고친 파일과 관련된 시험으로 줄인다 (OPS-시험줄, S70-39).
//
// 규칙(AGENTS.md 9절 '시험 양 줄이기', 2026-11-25 사용자 결정):
// - 고친 파일 → 관련 시험 대응은 이 파일 한 곳에서 계산한다. 손으로 쓴 표는 아래 FULL·IGNORE·SCREEN_SPECS 목록뿐이고,
//   나머지는 앱 파일끼리 부르는 관계(import·import()·'./x.js' 문자열·HTML src/href·CSS @import)와
//   시험 파일이 부르는 앱 파일 이름, 파일 이름 규칙(시험 이름이 앱 파일 이름으로 시작)으로 자동으로 찾는다.
// - 대응을 못 찾으면, 공용 부품(첫 화면이 바로 부르는 파일·많은 화면이 함께 쓰는 파일)·시험 도구·workflow를 고쳤으면 전체.
// - 앱 시작 때 모든 화면에 붙는 파일(index.html·app.js·loader-v2.js가 바로 부르는 파일)과, 공용 부품이 정적 import로
//   끌어오는 파일(공용 부품의 속 — 예: anchored-menu.js·details-menu-back.js가 부르는 menu-dismiss.js)도 전체(OPS-시험선택구멍, 2026-11-27).
// - 문서 등 앱·시험과 상관없는 파일만 고쳤으면 시험 없음.
// - merge queue(merge_group)·main push·매일 정기·수동 실행은 이 계산 없이 늘 전체다(workflow가 정함).
// - PR은 초안이든 준비됨이든 전체를 돌지 않는다(CI-PR관련만, 2026-12-18 사용자 결정 — 전체는 merge 줄에서 한 번). 위에서 '전체'(mode 'full')로
//   판정된 PR은 아래 select의 related(고친 파일마다 관련 시험 + 넓게 걸리는 파일은 대표 시험)만 돈다. mode 'full'은 '영향이 넓음' 표시로 남는다.
// - 화면 사진 시험(visual-baseline.spec.mjs, 주요 화면 약 20개 × PC·폰)은 PR에서 '화면 파일'을 고쳤을 때만 돈다(CI-사진시험좁히기,
//   2026-12-09 사용자 결정). mode 'full'이어도 화면 파일이 없으면 related에 사진 시험을 넣지 않는다(결과의 visual).
// - 사용 지도(CI-사용지도, 2026-12-09 사용자 결정, 요청 #3852 2번): 전체가 된 이유가 '공용 부품(많은 파일이 함께 씀)'·'공용 부품의 속'·
//   '관련 시험을 못 찾음'이면, 가장 최근 성공한 main 전체 시험의 사용 지도(scripts/ci/e2e-usage.mjs)에서 그 파일을 실제로 불러온
//   시험만 고른다(+ 이름으로 부르는 시험·SCREEN_SPECS·시험이 node에서 import하는 경우·지도 뒤에 생긴 시험). 지도가 없거나·덜 모였거나·
//   오래됐거나·지도에 없는 새 파일이거나·지도에서도 부른 시험이 없으면 전과 같이 전체. FULL_PATTERNS·첫 화면이 부르는 파일·
//   앱 시작 때 붙는 파일은 지도와 상관없이 전체. 이름으로 관련 시험을 찾은 화면 파일도 지도가 있으면 그 파일을 실제로 불러온
//   시험을 더한다(MAIN-고침 #3910: 파일 이름을 부르지 않고 화면을 여는 시험이 빠져 main이 깨졌다).
//
//   node scripts/ci/e2e-select.mjs <changed-list-file> <out.json>
//       changed-list-file = `git diff --name-only -z base...head` 결과(NUL 또는 줄바꿈 구분).
//       out.json = {mode:'none'|'some'|'full', specs:[…], reasons:[…], shards:n}
//   node scripts/ci/e2e-select.mjs --repeat-targets <changed-list-file>
//       20번 반복 대상 시험 파일(줄마다 하나, 없으면 빈 글).
//   node scripts/ci/e2e-select.mjs --repeat <changed-list-file> <out.json> [<spec-diff-file>]
//       반복 대상의 실제 시험 수(playwright --list)로 갈래를 정한다. out.json = {repeat:[{spec,filter,shard,total,timeout}], notes:[…]}.
//       spec-diff-file(`git diff -U0 base...head -- 'tests/app-e2e/*.spec.mjs'`)을 주면 고친 시험만 반복한다(아래 narrowRepeat).
//       목록을 못 얻으면 실패(종료 코드 1).
//   node scripts/ci/e2e-select.mjs --plan <out.json> [<github-output-file>]
//       PR 한 번의 화면 시험 칸 출력(GITHUB_OUTPUT 줄: e2e·full·shards·specs). PR은 늘 관련 시험만(아래 prPlan).
//   node scripts/ci/e2e-select.mjs --has <out.json> <spec>...
//       고른 결과에 주어진 시험 파일 중 하나라도 들어가면(또는 전체면) 'true', 아니면 'false'를 찍는다.
import {existsSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {basename, join, posix} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadUsage} from './e2e-usage.mjs';

export const SPEC_DIR = 'tests/app-e2e';
// 전체 실행의 갈래 수. 동시 실행 한도(추정 20)보다 작게 둬서 전체 실행이 두 번째 대기 줄을 만들지 않고,
// 작은 검사(수십 초짜리)가 들어갈 자리도 남긴다(OPS-CI속도 V88-C1: 24갈래는 한도를 넘어 4~11갈래가 한 갈래 길이만큼 기다렸다).
// .github/workflows/app-e2e-check.yml 의 FULL_SHARDS 와 같아야 한다(tests/ci-e2e-select.test.mjs 가 맞춰 본다).
export const MAX_SHARDS = 16;
// 시험 시간 기록이 있을 때 일부 실행의 갈래 하나가 맡을 시험 시간 합(초). 기록은 시험마다 걸린 시간의 합이고 갈래는 workers 2로 도니
// 실제 걸리는 시간은 약 절반(600 → 약 300초). 갈래마다 준비 약 45초가 따로 들므로 너무 작게 쪼개지 않는다.
export const TARGET_SHARD_SECONDS = 600;
// 시험 파일 몇 개를 갈래 하나에 맡길지(전체가 아니면 갈래 수 = 올림(파일 수 / 이 값), 1~24).
export const SPECS_PER_SHARD = 6;
// 영향이 넓은 파일(mode 'full')을 고친 PR이 늘 함께 도는 대표 시험: 시작·화면 열기·공용 동작 기준표. 나머지 전체는 merge 줄이 본다(CI-PR관련만).
export const WIDE_SPECS = ['screen-open-once.spec.mjs', 'standard-interactions.spec.mjs', 'startup-performance.spec.mjs'];
// 영향이 넓은 파일 하나를 이름으로 부르는 시험이 이보다 많으면(거의 모든 시험이 쓰는 도구 등) 이름 대응은 쓰지 않고 대표 시험만 돈다.
export const WIDE_MAX_SPECS = 40;
// CI-지도포화(CC152-A, 2026-12-29): 사용 지도는 브라우저가 '받은' 파일을 적는다. 앱은 켠 뒤 쉬는 틈에 메뉴 화면 프로그램을 미리 받아만 두므로
// (app/view-loader.js warm — modulepreload·prefetch, 실행하지 않음) 화면 프로그램과 그 사슬은 거의 모든 시험이 '받은' 것으로 적힌다
// (2026-12-29 PR 실행 기록: 고친 파일 하나에 지도가 시험 1,000~1,190개 / 약 1,250개를 더해 PR이 사실상 전체를 돌았다).
// 지도에서 이 몫 이상의 시험이 받은 파일은 지도가 관련 시험을 가르지 못하는 것이므로 지도를 쓰지 않고 '지도 없음'과 같은 길로 간다:
// 영향이 넓음(mode 'full') → PR은 이름·화면으로 찾은 시험 + 대표 시험, 전체는 merge 줄에서 한 번(CI-PR관련만). 이 몫 아래인 파일은 전과 같이 지도대로.
// 시험 수가 USAGE_SATURATED_MIN보다 적으면(작은 저장소·작은 지도, 또는 다 돌려도 가벼운 양) 몫과 상관없이 전과 같이 지도대로 돈다.
export const USAGE_SATURATED = 0.5;
export const USAGE_SATURATED_MIN = 200;
export const usageSaturated = (usage, count) => Boolean(usage?.ok && usage.specTotal > 0 && count >= USAGE_SATURATED_MIN && count / usage.specTotal >= USAGE_SATURATED);
// 이보다 많은 앱 파일이 (첫 화면 사슬·공용 부품을 빼고) 바로 부르는 파일은 공용 부품으로 보고 전체를 돌린다.
export const SHARED_FAN_IN = 12;

// 고치면 늘 전체를 돌리는 파일(시험 도구·workflow·첫 화면 사슬·공용 부품). 첫 화면이 바로 부르는 파일(app/index.html의
// src·href)과 많이 쓰이는 파일은 아래 계산이 따로 전체로 보낸다.
export const FULL_PATTERNS = [
  /^\.github\/workflows\/app-e2e-check\.yml$/,
  /^\.github\/actions\/setup-playwright\//,
  /^scripts\/ci\/e2e-(select|shard)\.mjs$/,
  /^scripts\/ci\/e2e-timings\.json$/,
  /^tests\/app-e2e\/helpers\//,
  /^playwright\.config\.[cm]?[jt]s$/,
  /^(package|package-lock)\.json$/,
  /^p\//,
  /^app\/(index\.html|app\.js|loader-v2\.js|view-loader\.js|runtime-client\.js|app-router\.js|part-styles\.js)$/,
  /^app\/(auth-[^/]+|accessibility-dialog\.js|topbar-actions\.[^/]+|select-mode[^/]*|folder-tree-ui[^/]*)$/,
  /^app\/(shared|brand|login)\//,
  /^app\/(theme-tokens|base-ui|ui-standard|critical|styles|desktop-ui|workspace-ui)\.css$/,
];
// 화면 시험과 상관없는 앱 안 파일(배포 빌드·단위 시험이 따로 본다).
export const IGNORE_PATTERNS = [
  /^app\/release-notes\//,
  /^app\/.*\.md$/i,
];
// 화면 파일 → 이름으로는 찾지 못하는 그 화면의 공용 동작 시험(STAB-파일끌기회귀 S70-80, 사용자 11/26 "잘 되던게 자꾸 안됨").
// standard-interactions.spec.mjs(목록·나무·고르기·끌기 기준표)와 자료실 사각형 고르기 시험은 화면 파일 이름을 부르지 않아(가짜 서버 helper로 화면을 연다)
// 자동 계산으로는 [파일]·자료실·노트·사진 화면 파일을 고친 PR에서 빠졌다. 그 화면을 고치면 이 시험들을 꼭 함께 돌린다. 새 화면을 기준표에 더하면 여기에도 한 줄.
// TEST-시험고르기보강(S71-79): 기준표 화면 표(SCREENS·…·DRAG_SCROLL_SCREENS)의 화면을 모두 적는다. 노트 화면 본체(basket-notes.js)가 빠져 있었다(#3232).
// 화면 파일이 바로 부르는 파일도 그 화면 시험을 함께 돌린다(아래 select의 names). 화면 모양 파일은 SCREEN_VIEWS, 조직 묶음 화면은 시험이 여는
// fixture HTML이 부르는 파일로 찾는다(specTexts).
export const SCREEN_SPECS = [
  [/^app\/files[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']],
  [/^app\/(library-[^/]+\.(m?js|css)|marquee-select\.(js|css))$/, ['standard-interactions.spec.mjs', 'library-marquee-anywhere.spec.mjs', 'library-marquee-select.spec.mjs']],
  [/^app\/(notes?|basket-notes)[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']], // 노트·노트 보드
  [/^app\/photos?[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']],
  [/^app\/brief-[^/]+\.(m?js|css)$/, ['standard-interactions.spec.mjs']], // 브리핑 룸
  [/^app\/reading[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']], // 저장한 글
  [/^app\/(reading|text-highlights|note-body|note-read-body|library-note-read|ed-photo-room)[^/]*\.(m?js|css)$/, ['reading-note-body.spec.mjs']], // 저장한 글 › 직접 쓴 글의 노트 본문(요청 5504번)
  [/^app\/(note-body(-photos)?|note-read-body|library-note(s|-read)|ed-photo-room|embed-(view|read|model)|record-sheet|basket-(manual-link|link-records)|link-open)\.(m?js|css)$/, ['note-photo-places.spec.mjs']], // 읽는 자리마다 글 속 사진·넣은 기록(기록 창·연결 칸 원문·넣은 노트·업무 자료)
  [/^app\/(life|note-wardrobe|wardrobe|weather)[^/]*\.(m?js|css)$/, ['life-tab.spec.mjs', 'life-wardrobe.spec.mjs', 'life-wardrobe-sheet.spec.mjs', 'life-wardrobe-outfit.spec.mjs', 'life-wardrobe-weather.spec.mjs', 'life-wardrobe-worn.spec.mjs', 'life-plants.spec.mjs', 'life-plants-photo-day.spec.mjs']], // LIFE-L1·L2·L3: [생활] 화면 틀·습관·옷장·식물 칸
  [/^app\/(life-plants|life-past)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-plants-past.spec.mjs']], // PLANTPAST: 식물 › 지난 식물
  [/^app\/(life-(plants|wardrobe|list)|quick-act)[^/]*\.(m?js|css)$/, ['life-list-race.spec.mjs']], // 식물·옷장: 다시 읽는 사이의 삭제·넣기
  [/^app\/(library-notes|home-repeat|habit-note|feedback-(panel|data)|org-key-people|call-feed|telegram-feed|feed-data|quick-act)[^/]*\.m?js$/, ['late-answer-race.spec.mjs']], // 다시 읽는 사이의 저장·삭제(늦게 온 옛 답)
  [/^app\/(life-plants|note-boards?-)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-plants-map.spec.mjs']], // 식물 › 장소 그림(노트 보드 표·계산을 같이 씀, 요청 4187)
  [/^app\/(life-wardrobe|life-past|note-wardrobe|wardrobe)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-past.spec.mjs']], // 옷장 › 지난 옷(요청 4851번)
  [/^app\/(life-wardrobe|wardrobe-sheet|photo-thumbs|diary-data)[^/]*\.(m?js|css)$/, ['life-wardrobe-photo-sync.spec.mjs']], // 옷장 › 드라이브에서 바뀐 사진(요청 4857번)
  [/^app\/(life-wardrobe|wardrobe)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-tuck.spec.mjs']], // 옷장 › 입은 모습의 안의 옷·넣어 입기(요청 4862번)
  [/^app\/life-wardrobe[^/]*\.(m?js|css)$/, ['life-wardrobe-first.spec.mjs']], // 옷장 › 첫 칸은 [코디], 주소·뒤로가기·받는 그림
  [/^app\/(life-wardrobe|wardrobe)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-style.spec.mjs']], // 옷장 › 스타일(요청 4185번)
  [/^app\/(life-wardrobe|wardrobe|note-wardrobe)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-tee.spec.mjs', 'life-wardrobe-props.spec.mjs', 'life-wardrobe-layers.spec.mjs', 'life-wardrobe-rest.spec.mjs', 'life-wardrobe-types.spec.mjs']], // 옷장 › 기본 무지티·겹쳐 입기·나머지(12/26)·유형 칩(12/30)
  [/^app\/(life-wardrobe|wardrobe|note-wardrobe|repeat-model)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-shot.spec.mjs']], // 옷장 › 입은 옷 사진 기록과 달력(요청 5186번)
  [/^app\/(life-wardrobe|wardrobe|note-wardrobe|home-day-(fill|photos-model)|photo-twin-words)[^/]*\.(m?js|css)$|^app\/life\.css$/, ['life-wardrobe-looks.spec.mjs', 'life-wardrobe-color.spec.mjs']], // 옷장 › 그날 사진·데일리룩 추천·색(요청 5215번)
  [/^app\/(life-plant|photo-plant)[^/]*\.(m?js|css)$/, ['life-plant-asks.spec.mjs']], // PLANTFIND ②: 식물 상세 '이 식물 같은 사진'
  [/^app\/(life|note-wardrobe|wardrobe|weather)[^/]*\.(m?js|css)$/, ['life-tab.spec.mjs', 'life-wardrobe.spec.mjs', 'life-wardrobe-sheet.spec.mjs', 'life-wardrobe-outfit.spec.mjs', 'life-wardrobe-weather.spec.mjs', 'life-wardrobe-worn.spec.mjs', 'life-plants.spec.mjs', 'life-plants-photo-day.spec.mjs', 'life-plants-pieces.spec.mjs']], // LIFE-L1·L2·L3: [생활] 화면 틀·습관·옷장·식물 칸
  [/^app\/(life|note-wardrobe|wardrobe|weather)[^/]*\.(m?js|css)$/, ['life-tab.spec.mjs', 'life-wardrobe.spec.mjs', 'life-wardrobe-sheet.spec.mjs', 'life-wardrobe-outfit.spec.mjs', 'life-wardrobe-names.spec.mjs', 'life-wardrobe-lay.spec.mjs', 'life-wardrobe-weather.spec.mjs', 'life-wardrobe-worn.spec.mjs', 'life-plants.spec.mjs', 'life-plants-photo-day.spec.mjs']], // LIFE-L1·L2·L3: [생활] 화면 틀·습관·옷장·식물 칸
  [/^app\/(outside-statements|news-clipping)[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']], // 읽을 거리
  [/^app\/recs[^/]*\.(m?js|css)$/, ['reading-recommend.spec.mjs']], // 읽기 › 추천(READ-추천 ③)
  [/^app\/google-tasks[^/]*\.(m?js|css)$/, ['standard-interactions.spec.mjs']], // 할 일
  // 나가는 데이터(요청 #4954): 목록을 통째로 읽는 파일을 고치면 받는 양을 다시 잰다(docs/design/egress-budget.md).
  [/^app\/(report-list-read|basket-data|note-folders-data|library-folder-data|view-first-reads|list-sync|diary-onedrive)\.m?js$/, ['egress-budget.spec.mjs']],
  [/^app\/(tab-share|list-sync|call-feed|open-ahead)\.m?js$/, ['egress-tabs.spec.mjs']],
  [/^app\/(report-list-read|list-sync|team|library-upload|project-catalog)\.m?js$/, ['list-docs-meetings.spec.mjs', 'list-meetings-back.spec.mjs']],
  [/^app\/(basket-data|list-sync|inbox-count|journal-data)\.m?js$/, ['home-request-count.spec.mjs']],
  [/^app\/(basket-data|basket-notes|list-sync|note-pick|note-links|note-title-text|note-bodies|view-first-reads)\.m?js$/, ['list-notes.spec.mjs', 'list-notes-late.spec.mjs', 'list-notes-pick.spec.mjs']],
  // RULE-한번에그리기: 화면을 열 때 머리 줄 구성이 한 번에 최종 모양인지(공통 시험 화면 표). 표에 화면을 더하면 그 화면 파일도 여기에.
  [/^app\/(team|files|report-filter-chip)[^/]*\.(m?js|css)$/, ['screen-open-once.spec.mjs']],
  // DESIGN-검증하네스 ③(S73-04): 화면 CSS를 고치면 주요 화면 기준 사진도 함께(공용 CSS는 위 FULL_PATTERNS로 이미 전체).
  [/^app\/[^/]+\.css$/, ['visual-baseline.spec.mjs']],
  // LAYOUT-폭별검사(사용자 2026-11-28 "폴드 펼친 화면에서 노트 화면 완전 깨져 있던 부분 이런 게 또 있는지"): 화면 CSS나 폭에 따라 모양을 바꾸는
  // 공용 부품(폭 판정·두 칸 전환·줄 밀기·목록 줄·폴더 나무)을 고치면 폭별 모양 검사(폭 표 × 화면 표)를 함께 돈다. 노트 목록 깨짐(#3239·#3277 뒤)은
  // 노트 CSS만 고친 PR이라 이 시험이 없었으면 고르기에서 빠졌다. 공용 CSS·첫 화면 사슬은 위 FULL_PATTERNS로 이미 전체.
  [/^app\/([^/]+\.css|(screen-width|row-swipe|row-swipe-model|list-row|folder-tree|split-[^/]+|[^/]+-split|[^/]+-layout)\.m?js)$/, ['width-layout.spec.mjs']],
];
// 시험 수가 많은 시험 파일: 갈래 수를 셀 때 파일 하나가 아니라 이 값만큼 센다(width-layout = 폭 13 × 화면·동작 약 37칸 ≈ 480개 — 한 갈래에 몰면 60분을 넘는다).
export const SPEC_WEIGHT = new Map([['width-layout.spec.mjs', 48]]);
// 기준표 화면의 주소(?view=). 그 화면이 여는 모양 파일(app/view-loader.js routeStyles의 그 화면 줄 — 노트 모양 basket.css·나무 folder-tree.css 등)을
// 고쳐도 기준표 시험을 돌린다(모양 파일은 화면 파일이 import로 부르지 않아 위 표·부르는 관계로는 찾지 못한다).
export const SCREEN_VIEWS = new Map([
  ['standard-interactions.spec.mjs', ['basket', 'library', 'files', 'photos', 'brief', 'reading', 'outside', 'tasks']],
  ['life-tab.spec.mjs', ['habits', 'wardrobe', 'plants']],
  ['mind-tab.spec.mjs', ['mind']],
  ['mind-remind.spec.mjs', ['mind']],
  ['mind-edit.spec.mjs', ['mind']],
  ['mind-diary.spec.mjs', ['mind', 'diary']],
  ['occasion-tab.spec.mjs', ['occasions']],
  ['occasion-edit.spec.mjs', ['occasions']],
  ['occasion-sort.spec.mjs', ['occasions']],
  ['occasion-many.spec.mjs', ['occasions']],
  ['life-plants-past.spec.mjs', ['plants']],
  ['life-plants-map.spec.mjs', ['plants']],
  ['life-wardrobe-past.spec.mjs', ['wardrobe']],
  ['life-plants.spec.mjs', ['plants']],
  ['life-plants-photo-day.spec.mjs', ['plants']],
  ['life-plant-asks.spec.mjs', ['plants']],
  ['life-plants-pieces.spec.mjs', ['plants']],
  ['study-tab.spec.mjs', ['study']], // STUDY-TAB: 생활 › 공부
  ['study-ncs.spec.mjs', ['study']], // 공부 › 직업기초능력(NCS)
  ['study-plant.spec.mjs', ['study']], // 공부 › 식물보호
  ['study-ncs-sets.spec.mjs', ['study']], // 공부 › NCS 실전 묶음
  ['study-marks.spec.mjs', ['study']], // 공부 글의 형광펜·밑줄·댓글
  ['study-notes.spec.mjs', ['study']], // 공부 › 노트 폴더로 읽는 과목
  ['study-notes-look.spec.mjs', ['study', 'basket']], // 공부 칸의 노트 글 모양 = 노트 읽기 화면
  ['goal-tab.spec.mjs', ['goals']], // GOALS-TAB: 생활 › 준비(모양 파일 goals.css·life.css를 고쳐도 돈다)
]);
// app/view-loader.js의 routeStyles 표에서 화면 이름 → 그 화면 모양 파일들.
export function routeStylesOf(text = '') {
  const block = text.match(/const routeStyles\s*=\s*\{([\s\S]*?)\n\};/)?.[1] || '';
  const out = new Map();
  for (const m of block.matchAll(/^\s*(\w+)\s*:\s*\[([^\]]*)\]/gm)) out.set(m[1], [...m[2].matchAll(/'\.\/([^']+\.css)'/g)].map(x => 'app/' + x[1]));
  return out;
}
export function screenSpecsFor(file, testFiles, routeStyles = new Map()) {
  const out = new Set();
  const add = n => { if (testFiles.has(`${SPEC_DIR}/${n}`)) out.add(`${SPEC_DIR}/${n}`); };
  for (const [re, names] of SCREEN_SPECS) if (re.test(file)) names.forEach(add);
  for (const [n, views] of SCREEN_VIEWS) if (views.some(v => routeStyles.get(v)?.includes(file))) add(n);
  return out;
}
// 이 파일이 부르는 쪽을 따라 올라갈 때 멈추는 첫 화면 사슬(모든 화면을 부르므로 따라가면 늘 전체가 된다).
export const ROOTS = new Set(['app/index.html', 'app/app.js', 'app/loader-v2.js', 'app/view-loader.js']);
// 앱 시작 사슬: 이 파일들이 바로 부르는 파일은 로그인 뒤 모든 화면에 붙는다(view-loader.js는 화면을 고르는 곳이라 빼고, 그 자체는 FULL).
// OPS-시험선택구멍(2026-11-27): 예전에는 index.html이 부르는 파일만 전체로 봐서, loader-v2.js가 부르는 details-menu-back.js(모든 ⋯ 메뉴의
// Esc·뒤로가기)를 고쳐도 시험 1개만 돌았다(사진 크게 보기 ⋯ 시험 report-photo-row가 빠짐).
// after-first-screen.mjs: loader-v2.js가 첫 화면 뒤에 부르는 '뒤 기능 시작' 묶음 — 거기서 부르는 파일도 모든 화면에 붙는다.
export const STARTUP = new Set(['app/index.html', 'app/app.js', 'app/loader-v2.js', 'app/after-first-screen.mjs']);

const CODE_EXT = /\.(m?js|css|html)$/i;
const REF = /(?:['"`(]|@import\s+)(\.{0,2}\/?[\w@.+\-/]+?\.(?:m?js|css|html|json|svg))(?:[?#][^'"`)]*)?['"`)]/g;

export function parseChanged(text) {
  return [...new Set(text.split(/[\0\n]/).map(s => s.trim()).filter(Boolean))];
}

// 앱 파일끼리 부르는 관계. files: Map<경로, 내용>. 돌려주는 것: Map<경로, Set<그 파일을 부르는 경로>>
export function buildImporters(files) {
  const importers = new Map();
  for (const [file, text] of files) {
    if (!CODE_EXT.test(file)) continue;
    for (const m of text.matchAll(REF)) {
      let ref = m[1];
      if (/^[\w@]/.test(ref) && !ref.includes('/')) ref = './' + ref;
      if (!/^\.{0,2}\//.test(ref)) continue;
      const target = ref.startsWith('/') ? ref.slice(1) : posix.normalize(posix.join(posix.dirname(file), ref));
      if (target === file || !files.has(target)) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  return importers;
}

// 정적 import(`import … from './x.js'`·`import './x.js'`·`export … from`)만 본 부르는 관계. 공용 부품이 정적으로 부르는 파일은
// 그 공용 부품이 실행되는 모든 곳에서 함께 실행된다(위 buildImporters는 주석·글자·import()까지 보므로 '속'을 가리기에는 너무 넓다).
const STATIC_IMPORT = /(?:^|[\n;])[ \t]*(?:import|export)[ \t\n]+(?:[^'"`;]*?[ \t\n}*]from[ \t\n]*)?['"](\.{1,2}\/[^'"\n]+?\.m?js)['"]/g;
export function buildStaticImporters(files) {
  const importers = new Map();
  for (const [file, text] of files) {
    if (!/\.m?js$/i.test(file)) continue;
    for (const m of text.matchAll(STATIC_IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(file), m[1]));
      if (target === file || !files.has(target)) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  return importers;
}

// file을 (첫 화면 사슬 밖에서) 부르는 파일 전부. 첫 화면 사슬에 닿으면 거기서 멈춘다.
export function ancestors(file, importers, stops = ROOTS) {
  const seen = new Set();
  const stack = [file];
  while (stack.length) {
    const cur = stack.pop();
    for (const parent of importers.get(cur) || []) {
      if (seen.has(parent) || parent === file) continue;
      seen.add(parent);
      if (!stops.has(parent)) stack.push(parent);
    }
  }
  return seen;
}

const stemOf = file => basename(file).replace(/\.[^.]+$/, '');
const escape = text => text.replace(/[\\^$.*+?()[\]{}|\/]/g, '\\$&');

// 시험 파일(spec)마다 그 파일과 그 파일이 부르는 시험 안 파일(fixture·helper)의 내용을 한 덩어리로 본다.
export function specTexts(testFiles) {
  const out = new Map();
  for (const [file, text] of testFiles) {
    if (!file.endsWith('.spec.mjs')) continue;
    let all = text;
    const seen = new Set([file]);
    const stack = [file];
    while (stack.length) {
      const cur = stack.pop();
      for (const m of (testFiles.get(cur) || '').matchAll(/['"`](\.{1,2}\/[\w.\-/]+\.(?:m?js|html))['"`]/g)) {
        const target = posix.normalize(posix.join(posix.dirname(cur), m[1]));
        if (!testFiles.has(target) || seen.has(target)) continue;
        seen.add(target);
        stack.push(target);
        all += '\n' + testFiles.get(target);
      }
      // 시험이 주소로 여는 fixture 화면(`${appOrigin}/tests/app-e2e/x-fixture.html`)도 그 시험이 부르는 파일이다(TEST-시험고르기보강).
      for (const m of (testFiles.get(cur) || '').matchAll(/\/(tests\/app-e2e\/[\w.\-/]+\.html)/g)) {
        const target = posix.normalize(m[1]);
        if (!testFiles.has(target) || seen.has(target)) continue;
        seen.add(target);
        stack.push(target);
        all += '\n' + testFiles.get(target);
      }
    }
    out.set(file, all);
  }
  return out;
}

// 앱 파일 하나와 관련된 시험: 그 파일(또는 그 파일을 부르는 화면 파일)의 이름을 시험이 부르거나,
// 시험 파일 이름이 그 앱 파일 이름으로 시작한다.
export function specsFor(names, specs) {
  const hits = new Set();
  const patterns = [...names].map(name => {
    const stem = stemOf(name);
    return {stem, mention: new RegExp(`(^|[^\\w-])${escape(basename(name))}([^\\w-]|$)`)};
  });
  for (const [spec, text] of specs) {
    const specStem = basename(spec).replace(/\.spec\.mjs$/, '');
    for (const {stem, mention} of patterns) {
      if (mention.test(text) || (stem.length >= 4 && (specStem === stem || specStem.startsWith(stem + '-')))) {
        hits.add(spec);
        break;
      }
    }
  }
  return hits;
}

// CI-흔들림막기 ①(2026-11-29 사용자 결정 '시험 병목 줄이기'): 이 PR이 새로 더하거나 고친 화면 시험 파일(tests/app-e2e/*.spec.mjs)만
// 20번씩 반복해 돌려, 흔들리는 시험이 main에 들어오는 것을 막는다. 고르는 계산은 여기 한 곳(따로 목록을 만들지 않음).
// 파일 하나가 길면(20번 × 시험 수) 시험 TESTS_PER_PART개 단위로 갈래를 나눠 한 칸이 오래 걸리지 않게 한다(반복 횟수는 줄이지 않음).
// 지운 시험·기준 사진·helpers·fixture는 대상이 아니다(그 시험은 위 select가 평소처럼 한 번씩 돌린다).
//
// CI-반복갈래실제수(2026-11-30): 갈래 수는 `playwright test --list`가 센 실제 시험 수로 정한다. 줄 맨 앞 test( 만 세던
// 옛 방식(countTests)은 반복문으로 만드는 시험(화면 폭마다 같은 시험 등)을 못 세, journal.spec.mjs를 67개(실제 245개)로 보고
// 7갈래만 만들었다. 갈래마다 700번(35개 × 20) → 약 29분이라 30분 제한에 6갈래가 끊겼다(실행 46321940752).
// 목록을 못 얻으면 옛 계산으로 떨어지지 않고 계획을 실패시킨다(조용히 덜 돌리지 않음).
export const REPEAT_COUNT = 20;
export const TESTS_PER_PART = 10;
export const MAX_REPEAT_PARTS = 24;
// GitHub matrix 한도. 넘으면 반복 job이 칸을 하나도 못 만들고 검사 전체가 실패한다(CC151-E, 290칸에서 실제로 일어남).
export const MAX_MATRIX_CELLS = 256;
// 256칸을 넘을 때 칸 목표 시간(PART_BUDGET_MINUTES)을 이만큼씩 늘려 다시 묶는다.
const BUDGET_STEP_MINUTES = 5;
// 시험 한 번(반복 1회) 평균 걸린 시간(workers 2, 초). 근거: 실행 46321940752의 journal.spec.mjs 3/7 갈래가
// 700번을 28.9분에 끝냄 → 1734초 / 700 ≈ 2.48초. 넉넉히 2.5초로 본다.
export const SECONDS_PER_RUN = 2.5;
// 반복 단계 목표 시간(분). 갈래 하나가 이보다 길 것으로 보이면 계획 요약에 '목표 넘음'을 적고 그 갈래 시간 제한을 늘린다.
export const PART_BUDGET_MINUTES = 20;
// 갈래 시간 제한(분) = max(기본, 올림(예상 분 × 1.5 + 준비 분)). 준비 = checkout·설치·서버(지난 실행 약 1~2분, 넉넉히 5분).
export const BASE_PART_TIMEOUT_MINUTES = 30;
export const SETUP_MINUTES = 5;
// 이보다 긴 시간 제한이 필요한 크기(24갈래로도 너무 큼)면 계획을 실패시켜 알린다(시험 파일을 나누는 것이 맞다).
export const MAX_PART_TIMEOUT_MINUTES = 120;
const REPEAT_SPEC = new RegExp(`^${SPEC_DIR}/[^/]+\\.spec\\.mjs$`);
// 옛 정규식 수(요약에 비교로만 적는다. 갈래 계산에는 쓰지 않는다).
export function countTests(text) {
  return (String(text).match(/^\s*(?:test|it)(?:\.(?:only|fixme|skip|fail|slow))?\s*\(/gm) || []).length;
}
// 반복 대상: 이 PR이 더하거나 고친 화면 시험 파일(지금 head에 있는 것만).
export function repeatTargets(changed, testFiles) {
  return [...new Set(changed)].filter(spec => REPEAT_SPEC.test(spec) && testFiles.has(spec)).sort();
}
// `playwright test --list --reporter=json` 보고서 → 파일마다 실제 시험 수. 목록 오류가 있으면 실패.
export function countListed(report) {
  if (!report || !Array.isArray(report.suites)) throw new Error('playwright 목록 보고서 모양이 아님');
  if (report.errors?.length) throw new Error(`playwright 목록 오류 ${report.errors.length}개: ${String(report.errors[0]?.message || '').split('\n')[0]}`);
  const counts = new Map();
  const walk = (suite, file) => {
    const f = suite.file || file;
    for (const spec of suite.specs || []) {
      const key = String(spec.file || f).split('\\').join('/');
      counts.set(key, (counts.get(key) || 0) + (spec.tests || []).length);
    }
    for (const child of suite.suites || []) walk(child, f);
  };
  for (const suite of report.suites) walk(suite, suite.file);
  return counts;
}
// CI-반복좁히기(CIS1, 2026-12-10, 요청 #3691 '검사 속도 병목'): 시험 파일 안에서 이 PR이 고친 시험만 20번 반복한다.
// 근거: 12/7~12/10 반복 칸 사용 시간의 약 36%가 큰 파일 두 개(시험 약 300개·24갈래)였는데, 그 PR들 대부분은 시험 몇 개를 더한 것이었다.
// 좁히는 조건(하나라도 어긋나면 전처럼 파일 전체를 반복 — 덜 돌리지 않는 쪽으로 떨어진다):
// - 고친 줄이 모두 어떤 test( … ) 호출 안에 있다. 시험 밖 줄(import·도움 함수·표·describe·beforeEach·use 등)을 고쳤으면 전체.
//   예외: 시험 밖에 새로 '더하기만' 한 빈 줄·한 줄 주석(문자열·템플릿·블록 주석 안이 아닌 자리)은 동작을 바꾸지 않아 넘어간다.
// - 지운 줄은 한 시험 호출 안쪽에서 지운 것만 좁힌다(시험 사이·밖에서 지웠으면 전체).
// - 새 파일, diff가 없는 파일, serial 묶음이 있는 파일, 괄호를 끝까지 못 맞춘 파일은 전체.
// 고른 시험은 `파일:줄`(그 줄의 test 호출이 만든 시험 모두 — 반복문으로 만든 폭별 시험 포함)로 부르고, 반복 횟수·재시도(0)는 그대로다.
// 한 파일의 diff(-U0)에서 head 쪽 고친 줄과 지운 자리. 새 파일이면 whole.
export function specChanges(diffText = '') {
  const out = new Map();
  let cur = null;
  let fromNull = false;
  let hunk = null;
  for (const line of String(diffText).split('\n')) {
    if (line.startsWith('diff --git ')) { cur = null; hunk = null; fromNull = false; continue; }
    if (line.startsWith('--- ')) { fromNull = line === '--- /dev/null'; continue; }
    if (line.startsWith('+++ ')) {
      const path = line.startsWith('+++ b/') ? line.slice(6) : null;
      cur = path ? {whole: fromNull, lines: new Set(), dels: [], text: new Map(), pureAdd: new Set()} : null;
      if (path) out.set(path, cur);
      continue;
    }
    if (cur && hunk && line.startsWith('+')) { cur.text.set(hunk.next, line.slice(1)); hunk.next++; continue; }
    const m = cur && line.match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (!m) continue;
    const oldCount = m[1] === undefined ? 1 : Number(m[1]);
    const start = Number(m[2]);
    const count = m[3] === undefined ? 1 : Number(m[3]);
    hunk = {next: start};
    if (count === 0) cur.dels.push(start);
    for (let i = 0; i < count; i++) { cur.lines.add(start + i); if (oldCount === 0) cur.pureAdd.add(start + i); }
  }
  return out;
}
// JS 글을 훑는 작은 읽개: 문자열·템플릿·주석·정규식을 건너뛰고 괄호 짝을 맞춘다. span(시작, 끝)은 코드가 아닌 구간(문자열·템플릿·
// 정규식·블록 주석)을 알린다. code(i, closer): closer를 만나면 그 다음 index, closer가 null이면 파일 끝에서 끝. 짝이 안 맞으면 throw.
function jsLexer(text, span = () => {}) {
  const pairs = {'(': ')', '[': ']', '{': '}'};
  const code = (i, closer) => {
    const stack = [];
    let prev = '(';
    while (i < text.length) {
      const c = text[i];
      if (c === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); if (e < 0) { i = text.length; break; } i = e; continue; }
      if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); if (e < 0) throw new Error('eof'); span(i, e + 2); i = e + 2; continue; }
      if (c === '"' || c === "'") { const e = str(i + 1, c); span(i, e); i = e; prev = 'a'; continue; }
      if (c === '`') { const e = tpl(i + 1); span(i, e); i = e; prev = 'a'; continue; }
      if (c === '/' && (/[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /(?:^|[^\w$])(?:return|typeof|case|in|of|void|delete|throw|new|await|yield)\s*$/.test(text.slice(Math.max(0, i - 12), i)))) { const e = regex(i + 1); span(i, e); i = e; prev = 'a'; continue; }
      if (pairs[c]) { stack.push(pairs[c]); prev = c; i++; continue; }
      if (c === ')' || c === ']' || c === '}') {
        if (!stack.length) { if (c === closer) return i + 1; throw new Error('mismatch'); }
        if (stack.pop() !== c) throw new Error('mismatch');
        prev = 'a'; i++; continue;
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
    if (closer === null && !stack.length) return text.length;
    throw new Error('eof');
  };
  const str = (i, q) => {
    while (i < text.length) {
      if (text[i] === '\\') { i += 2; continue; }
      if (text[i] === q) return i + 1;
      if (text[i] === '\n') throw new Error('newline in string');
      i++;
    }
    throw new Error('eof');
  };
  const tpl = i => {
    while (i < text.length) {
      if (text[i] === '\\') { i += 2; continue; }
      if (text[i] === '`') return i + 1;
      if (text[i] === '$' && text[i + 1] === '{') { i = code(i + 2, '}'); continue; }
      i++;
    }
    throw new Error('eof');
  };
  const regex = i => {
    let cls = false;
    while (i < text.length) {
      const c = text[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '\n') throw new Error('newline in regex');
      if (c === '[') cls = true; else if (c === ']') cls = false;
      else if (c === '/' && !cls) { i++; while (/[a-z]/i.test(text[i] || '')) i++; return i; }
      i++;
    }
    throw new Error('eof');
  };
  return code;
}
const lineOf = (text, i) => text.slice(0, i).split('\n').length;
// source의 (line, column)(1부터)에서 시작하는 호출의 여는 괄호 → 닫는 괄호가 있는 줄. 못 맞추면 null(→ 파일 전체).
export function callEndLine(source, line, column) {
  const text = String(source);
  let idx = 0;
  for (let l = 1; l < line; l++) { idx = text.indexOf('\n', idx); if (idx < 0) return null; idx++; }
  idx += Math.max(0, column - 1);
  const open = text.indexOf('(', idx);
  if (open < 0 || text.slice(idx, open).includes('\n')) return null;
  try { return lineOf(text, jsLexer(text)(open + 1, ')') - 1); } catch { return null; }
}
// 줄 첫 글자가 코드 자리(문자열·템플릿·정규식·블록 주석 안이 아님)인 줄 번호 Set. 파일을 끝까지 못 읽으면 null.
export function codeLineStarts(source) {
  const text = String(source);
  const spans = [];
  try { jsLexer(text, (s, e) => spans.push([s, e]))(0, null); } catch { return null; }
  const out = new Set();
  let start = 0;
  let k = 0;
  for (let line = 1; start <= text.length; line++) {
    while (k < spans.length && spans[k][1] <= start) k++;
    if (!(k < spans.length && spans[k][0] < start && start < spans[k][1])) out.add(line);
    const nl = text.indexOf('\n', start);
    if (nl < 0) break;
    start = nl + 1;
  }
  return out;
}
// 한 파일을 좁힐 수 있으면 {lines:[고른 test 호출 줄], tests:고른 시험 수}, 아니면 null(파일 전체).
// listed: Map<줄, {column, count}>(그 줄의 test 호출이 만든 시험 수). change: specChanges의 한 파일 값.
export function narrowRepeat(source, listed, change) {
  if (!change || change.whole || (!change.lines.size && !change.dels.length) || !listed?.size) return null;
  if (/\bserial\b/.test(String(source))) return null;
  const ranges = [];
  for (const [line, {column}] of listed) {
    const end = callEndLine(source, line, column);
    if (end == null || end < line) return null;
    ranges.push({start: line, end});
  }
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++) if (ranges[i].start <= ranges[i - 1].end) return null;
  const hit = new Set();
  const inside = l => ranges.find(r => r.start <= l && l <= r.end);
  // 시험 밖에서 새로 더하기만 한 빈 줄·한 줄 주석(코드 자리에서 시작)은 동작을 바꾸지 않으므로 넘어간다(시험 사이 띄움 줄).
  let codeStarts;
  const harmless = l => {
    if (!change.pureAdd?.has(l) || !/^\s*(?:\/\/.*)?$/.test(change.text?.get(l) ?? 'x')) return false;
    codeStarts ??= codeLineStarts(source);
    return Boolean(codeStarts?.has(l));
  };
  for (const l of change.lines) { const r = inside(l); if (r) { hit.add(r.start); continue; } if (!harmless(l)) return null; }
  for (const d of change.dels) { const r = inside(d); if (!r || d + 1 > r.end) return null; hit.add(r.start); }
  const lines = [...hit].sort((a, b) => a - b);
  return {lines, tests: lines.reduce((n, l) => n + listed.get(l).count, 0)};
}
// 목록 보고서 → 파일마다 Map<test 호출 줄, {column, count}>(줄·칸이 없는 항목이 있으면 그 파일은 null → 전체).
export function listedLines(report) {
  const out = new Map();
  const walk = (suite, file) => {
    const f = suite.file || file;
    for (const spec of suite.specs || []) {
      const key = String(spec.file || f).split('\\').join('/');
      if (out.get(key) === null) continue;
      if (!Number.isInteger(spec.line) || spec.line < 1 || !Number.isInteger(spec.column)) { out.set(key, null); continue; }
      const m = out.get(key) || new Map();
      const cur = m.get(spec.line) || {column: spec.column, count: 0};
      cur.count += (spec.tests || []).length;
      m.set(spec.line, cur);
      out.set(key, m);
    }
    for (const child of suite.suites || []) walk(child, f);
  };
  for (const suite of report.suites || []) walk(suite, suite.file);
  return out;
}
// counts: Map<spec, 실제 시험 수>. 대상마다 실제 수가 없거나 0이면 실패(덜 돌리지 않음).
// narrow: Map<spec, narrowRepeat 결과>(없으면 파일 전체). filter = playwright에 넘길 인자(파일 또는 '파일:줄' 여럿, 공백 구분).
// 칸 = matrix 한 줄. 보통은 파일마다 1칸(시험 TESTS_PER_PART개 넘으면 갈래마다 1칸)이고, 그렇게 세어 MAX_MATRIX_CELLS를 넘을 때만
// packRepeat로 짧은 파일을 한 칸에 묶고 긴 파일의 갈래를 줄인다(반복 횟수·시험은 그대로).
const minutesFor = runs => (runs * SECONDS_PER_RUN) / 60;
const timeoutFor = minutes => Math.max(BASE_PART_TIMEOUT_MINUTES, Math.ceil(minutes * 1.5 + SETUP_MINUTES));
const runsFor = (item, total) => Math.ceil((item.tests * REPEAT_COUNT) / total);
const partsFor = tests => Math.min(MAX_REPEAT_PARTS, Math.max(1, Math.ceil(tests / TESTS_PER_PART)));
// 칸 목표 budget(분)으로 묶기: budget 안에 드는 파일은 갈래 없이 두고 큰 것부터 budget까지 한 칸에 담는다(first-fit).
// 더 긴 파일은 갈래 하나가 budget 안에 들게(최대 MAX_REPEAT_PARTS) 나누고 다른 파일과 섞지 않는다(--shard는 명령 전체에 걸림).
function packRepeat(items, budget) {
  const sharded = [];
  const bins = [];
  const singles = [];
  for (const item of items) {
    const minutes = minutesFor(runsFor(item, 1));
    if (minutes <= budget) singles.push(item);
    else sharded.push({item, total: Math.min(MAX_REPEAT_PARTS, Math.ceil(minutes / budget))});
  }
  // 묶음 시간은 파일마다 올림한 실행 수의 합.
  singles.sort((a, b) => b.tests - a.tests || (a.spec < b.spec ? -1 : 1));
  for (const item of singles) {
    const runs = runsFor(item, 1);
    const bin = bins.find(b => minutesFor(b.runs + runs) <= budget);
    if (bin) { bin.items.push(item); bin.runs += runs; } else bins.push({items: [item], runs});
  }
  return {sharded, bins, count: sharded.reduce((n, p) => n + p.total, 0) + bins.length};
}
export function repeatPlan(targets, counts, narrow = new Map()) {
  const items = targets.map(spec => {
    const all = counts.get(spec);
    if (!Number.isInteger(all) || all < 1) throw new Error(`${spec}: 실제 시험 수를 셀 수 없음(목록에 없음)`);
    const picked = narrow.get(spec);
    const tests = picked ? picked.tests : all;
    const filter = picked ? picked.lines.map(l => `${spec}:${l}`).join(' ') : spec;
    return {spec, all, tests, filter, narrowed: Boolean(picked)};
  });
  const note = (item, total) => {
    const runs = runsFor(item, total);
    const minutes = minutesFor(runs);
    const timeout = timeoutFor(minutes);
    if (timeout > MAX_PART_TIMEOUT_MINUTES) {
      throw new Error(`${item.spec}: 시험 ${item.tests}개 × ${REPEAT_COUNT}번을 ${total}갈래로 나눠도 갈래마다 약 ${minutes.toFixed(1)}분 — 시간 제한 ${MAX_PART_TIMEOUT_MINUTES}분을 넘음(시험 파일을 나눠야 함)`);
    }
    return {spec: item.spec, tests: item.tests, all: item.all, narrowed: item.narrowed, total, runs, minutes: Math.round(minutes * 10) / 10, timeout, over: minutes > PART_BUDGET_MINUTES};
  };
  const shardsOf = (item, total, timeout) => Array.from({length: total}, (_, i) => ({spec: item.spec, filter: item.filter, shard: i + 1, total, timeout}));
  const notes = items.map(item => note(item, partsFor(item.tests)));
  const cells = notes.reduce((n, x) => n + x.total, 0);
  if (cells <= MAX_MATRIX_CELLS) return {repeat: notes.flatMap((n, i) => shardsOf(items[i], n.total, n.timeout)), notes};
  for (let budget = PART_BUDGET_MINUTES; timeoutFor(budget) <= MAX_PART_TIMEOUT_MINUTES; budget += BUDGET_STEP_MINUTES) {
    const {sharded, bins, count} = packRepeat(items, budget);
    if (count > MAX_MATRIX_CELLS) continue;
    const bySpec = new Map();
    const repeat = [];
    for (const {item, total} of sharded) {
      const n = note(item, total);
      bySpec.set(item.spec, n);
      repeat.push(...shardsOf(item, total, n.timeout));
    }
    bins.forEach((bin, k) => {
      for (const item of bin.items) bySpec.set(item.spec, note(item, 1));
      repeat.push({
        spec: bin.items.length === 1 ? bin.items[0].spec : `묶음 ${k + 1}: 파일 ${bin.items.length}개`,
        filter: bin.items.map(i => i.filter).join(' '),
        shard: 1, total: 1, timeout: timeoutFor(minutesFor(bin.runs)),
      });
    });
    return {repeat, notes: items.map(i => bySpec.get(i.spec)), packed: {cells, budget}};
  }
  throw new Error(`반복 칸 ${cells}개를 묶어도 ${MAX_MATRIX_CELLS}칸·시간 제한 ${MAX_PART_TIMEOUT_MINUTES}분 안에 넣을 수 없음(PR을 나눠야 함)`);
}
// 실제 목록 얻기(기본: 같은 설정·chromium으로 playwright --list). 시험에서는 lister를 바꿔 끼운다.
export function listWithPlaywright(specs) {
  const r = spawnSync('npx', ['playwright', 'test', ...specs, '--browser=chromium', '--list', '--reporter=json'], {encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
  return {status: r.status, stdout: r.stdout || '', stderr: r.stderr || String(r.error || '')};
}
export function planRepeat(changed, testFiles, lister = listWithPlaywright, diffText = null) {
  const targets = repeatTargets(changed, testFiles);
  if (!targets.length) return {repeat: [], notes: []};
  const res = lister(targets);
  if (res.status !== 0) throw new Error(`playwright --list 실패(종료 ${res.status}): ${String(res.stderr).trim().split('\n').slice(-3).join(' / ')}`);
  let report;
  try { report = JSON.parse(res.stdout); } catch { throw new Error('playwright --list 결과를 JSON으로 읽지 못함'); }
  const counts = countListed(report);
  const narrow = new Map();
  if (diffText != null) {
    const changes = specChanges(diffText);
    const lines = listedLines(report);
    for (const spec of targets) {
      const picked = narrowRepeat(testFiles.get(spec) || '', lines.get(spec), changes.get(spec));
      if (picked && picked.tests > 0 && picked.tests <= (counts.get(spec) || 0)) narrow.set(spec, picked);
    }
  }
  return repeatPlan(targets, counts, narrow);
}
export function repeatSummary({repeat, notes, packed}, testFiles) {
  const lines = [`repeat(${REPEAT_COUNT}번)=${repeat.length}칸`];
  if (packed) lines.push(`묶음: 파일마다 나누면 ${packed.cells}칸이라 ${MAX_MATRIX_CELLS}칸을 넘어, 칸 목표 ${packed.budget}분으로 짧은 파일을 한 칸에 묶음(반복 ${REPEAT_COUNT}번·시험은 그대로)`);
  if (!notes.length) return [...lines, '대상 없음'].join('\n');
  lines.push('', '| 시험 파일 | 반복할 시험 수 | 파일 전체 시험 수 | 옛 정규식 수 | 갈래 | 갈래당 실행 | 예상(분) | 시간 제한(분) | 목표 20분 |', '|---|---|---|---|---|---|---|---|---|');
  for (const n of notes) {
    lines.push(`| ${n.spec} | ${n.tests}${n.narrowed ? '(고친 시험만)' : '(파일 전체)'} | ${n.all ?? n.tests} | ${countTests(testFiles.get(n.spec) || '')} | ${n.total} | ${n.runs} | ${n.minutes} | ${n.timeout} | ${n.over ? '넘음(시간 제한을 늘림)' : '안 넘음'} |`);
  }
  lines.push('', `근거: 시험 한 번 평균 ${SECONDS_PER_RUN}초(workers 2, 실행 46321940752 journal 3/7 갈래 700번 28.9분), 갈래당 시험 ${TESTS_PER_PART}개·최대 ${MAX_REPEAT_PARTS}갈래, 시간 제한 = max(${BASE_PART_TIMEOUT_MINUTES}, 올림(예상 × 1.5 + ${SETUP_MINUTES}))`);
  return lines.join('\n');
}

function loadTimingFiles() {
  try { return JSON.parse(readFileSync('scripts/ci/e2e-timings.json', 'utf8')).files || {}; } catch { return {}; }
}
export function shardsFor(selection, timingFiles = loadTimingFiles()) {
  if (selection.mode === 'full') return MAX_SHARDS;
  if (selection.mode === 'none') return 0;
  // 시간 기록이 있으면 걸린 시간 기준. 기록에 없는 시험 파일(새 파일)은 기록 전체의 파일당 평균 시간으로 어림한다(CC152-A: 전에는 하나라도 없으면
  // 파일 6개당 1갈래로 떨어져, 시험 77개(약 70분어치)에 16갈래를 잡는 식으로 자리를 많이 썼다). 시험이 빠지지는 않는다: 갈래 수만 달라진다.
  // 고른 파일이 기록에 하나도 없거나 기록이 비었으면 아래 파일 수 기준.
  const known = spec => timingFiles[spec]?.seconds >= 0 && timingFiles[spec]?.tests > 0;
  if (selection.specs.some(known)) {
    const all = Object.values(timingFiles).filter(v => v?.seconds >= 0 && v?.tests > 0);
    const mean = all.reduce((n, v) => n + v.seconds, 0) / all.length;
    const seconds = selection.specs.reduce((n, spec) => n + (known(spec) ? timingFiles[spec].seconds : mean * (SPEC_WEIGHT.get(basename(spec)) || 1)), 0);
    return Math.min(MAX_SHARDS, Math.max(1, Math.ceil(seconds / TARGET_SHARD_SECONDS)));
  }
  const weight = selection.specs.reduce((n, spec) => n + (SPEC_WEIGHT.get(basename(spec)) || 1), 0);
  return Math.min(MAX_SHARDS, Math.max(1, Math.ceil(weight / SPECS_PER_SHARD)));
}

// CI-사진시험좁히기(2026-12-09 사용자 결정 "무거운 검사(화면 사진 20개)는 화면 PR에만"): 화면 사진 시험을 돌릴지 가르는 '화면 파일'.
// 화면 파일 = app/ 아래 IGNORE가 아닌 파일 + 사진 시험 파일·기준 사진 폴더 + 사진 시험이 (정적 import로) 부르는 시험 도구 파일
// + 브라우저 판이 바뀌는 파일(setup-playwright·package(-lock).json). 사진 시험이 부르는 도구는 손 목록이 아니라 import를 따라 계산한다.
export const VISUAL_SPEC = `${SPEC_DIR}/visual-baseline.spec.mjs`;
const BROWSER_VERSION_PATTERNS = [/^\.github\/actions\/setup-playwright\//, /^(package|package-lock)\.json$/];
// 사진 시험이 정적 import로 (여러 층) 부르는 시험 안 파일들.
export function visualDeps(testFiles) {
  const deps = new Set();
  const stack = [VISUAL_SPEC];
  while (stack.length) {
    const cur = stack.pop();
    for (const m of (testFiles.get(cur) || '').matchAll(STATIC_IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(cur), m[1]));
      if (!testFiles.has(target) || deps.has(target)) continue;
      deps.add(target);
      stack.push(target);
    }
  }
  return deps;
}
export function isVisualFile(file, testFiles, deps = visualDeps(testFiles)) {
  if (file.startsWith('app/')) return !IGNORE_PATTERNS.some(re => re.test(file));
  if (file === VISUAL_SPEC || file.startsWith(VISUAL_SPEC + '-snapshots/')) return true;
  if (deps.has(file)) return true;
  return BROWSER_VERSION_PATTERNS.some(re => re.test(file));
}

// 시험(spec과 그 spec이 부르는 helper)이 node에서 import하는 app 파일. 사용 지도는 브라우저 요청·파일 읽기만 적으므로
// 시험이 app 모듈을 바로 불러 도는 경우는 여기서 정적으로 센다(spec → helper → app, 그 app 파일이 정적 import로 부르는 app 파일까지).
const TEST_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"\n]+?\.m?js)['"]/g;
export function nodeImportsOf(testFiles, appFiles, staticImporters = buildStaticImporters(appFiles)) {
  const appChildren = new Map();
  for (const [child, parents] of staticImporters) for (const p of parents) {
    if (!appChildren.has(p)) appChildren.set(p, new Set());
    appChildren.get(p).add(child);
  }
  const out = new Map();
  for (const spec of testFiles.keys()) {
    if (!/^tests\/app-e2e\/[^/]+\.spec\.mjs$/.test(spec)) continue;
    const apps = new Set();
    const seen = new Set([spec]);
    const stack = [spec];
    while (stack.length) {
      const cur = stack.pop();
      if (cur.startsWith('app/')) {
        for (const child of appChildren.get(cur) || []) if (!seen.has(child)) { seen.add(child); apps.add(child); stack.push(child); }
        continue;
      }
      for (const m of (testFiles.get(cur) || '').matchAll(TEST_IMPORT)) {
        const target = posix.normalize(posix.join(posix.dirname(cur), m[1]));
        if (seen.has(target)) continue;
        if (target.startsWith('app/') && appFiles.has(target)) { seen.add(target); apps.add(target); stack.push(target); }
        else if (testFiles.has(target)) { seen.add(target); stack.push(target); }
      }
    }
    if (apps.size) out.set(spec, apps);
  }
  return out;
}

// changed: 고친 파일 목록. appFiles·testFiles: Map<경로, 내용>(지금 PR head 기준).
// usage: scripts/ci/e2e-usage.mjs usageState()의 결과(없으면 지도 없음 = 전과 같음).
export function select(changed, appFiles, testFiles, usage = null) {
  const reasons = [];
  // 사진 시험 포함 여부: 고친 파일 중에 화면 파일이 있을 때만(결과의 visual, mode 'full'이면 related에도 반영).
  const visualDepsSet = visualDeps(testFiles);
  const visual = changed.some(f => isVisualFile(f, testFiles, visualDepsSet));
  const importers = buildImporters(appFiles);
  const staticImporters = buildStaticImporters(appFiles);
  const specs = specTexts(testFiles);
  const routeStyles = routeStylesOf(appFiles.get('app/view-loader.js'));
  const indexRefs = new Set([...importers].filter(([, by]) => by.has('app/index.html')).map(([f]) => f));
  const startupRefs = new Set([...importers].filter(([f, by]) => !ROOTS.has(f) && [...by].some(p => STARTUP.has(p))).map(([f]) => f));
  // 첫 화면 사슬·첫 화면이 바로 부르는 파일·공용 부품(FULL 목록)에서는 위로 따라가지 않는다
  // (그 파일들은 모든 화면을 부르므로, 따라가면 무엇을 고쳐도 전체가 된다. 그 파일 자체를 고치면 전체).
  const stops = new Set([...ROOTS, ...indexRefs, ...appFiles.keys()].filter(f => ROOTS.has(f) || indexRefs.has(f) || FULL_PATTERNS.some(re => re.test(f))));
  const plainOf = f => [...(importers.get(f) || [])].filter(p => !stops.has(p));
  // 그 파일 자체가 공용 부품인가(고치면 전체). 이유 글을 돌려준다.
  const sharedWhy = f => {
    if (FULL_PATTERNS.some(re => re.test(f))) return '공용 부품·시험 도구·workflow';
    if (indexRefs.has(f)) return '첫 화면이 바로 부르는 파일';
    if (startupRefs.has(f)) return '앱 시작 때 모든 화면에 붙는 파일';
    const n = plainOf(f).length;
    if (n > SHARED_FAN_IN) return `앱 파일 ${n}개가 함께 쓰는 공용 부품`;
    return '';
  };
  // 정적 import로 따라 올라가 공용 부품에 닿으면 그 이름(공용 부품의 속). 첫 화면 사슬에서는 멈춘다.
  const sharedOwner = file => {
    const seen = new Set([file]);
    const stack = [file];
    while (stack.length) {
      const cur = stack.pop();
      for (const parent of staticImporters.get(cur) || []) {
        if (seen.has(parent) || ROOTS.has(parent)) continue;
        seen.add(parent);
        if (sharedWhy(parent)) return parent;
        stack.push(parent);
      }
    }
    return '';
  };
  // 사용 지도로 줄이기. 쓸 수 없으면 전과 같이 전체(이유 글에 지도 상태를 붙인다).
  let nodeImports = null;
  const fromUsage = (file, why) => {
    if (!usage?.ok) return {full: `${file}: ${why}${usage?.note ? ` (${usage.note} → 전체)` : ''}`};
    if (!usage.knows(file)) return {full: `${file}: ${why} — 사용 지도에 없는 새 파일 → 전체`};
    nodeImports ||= nodeImportsOf(testFiles, appFiles, staticImporters);
    const mapped = usage.specsOf(file).filter(s => testFiles.has(s));
    // CI-지도포화: 거의 모든 시험이 받은 파일은 지도가 가르지 못한다 → 지도 몫은 빼고 이름·화면·node import로 찾은 시험만 더한 뒤 영향이 넓음으로.
    const saturated = usageSaturated(usage, mapped.length);
    const hits = new Set(saturated ? [] : mapped);
    const fromMap = hits.size;
    for (const s of specsFor(new Set([file]), specs)) hits.add(s);
    for (const s of screenSpecsFor(file, testFiles, routeStyles)) hits.add(s);
    for (const [s, apps] of nodeImports) if (apps.has(file)) hits.add(s);
    if (saturated) {
      hits.forEach(s => picked.add(s));
      return {full: `${file}: ${why} — 사용 지도가 가르지 못함(시험 ${mapped.length}/${usage.specTotal}개가 받는 파일), 이름·화면으로 찾은 시험 ${hits.size}개`};
    }
    if (!hits.size) return {full: `${file}: ${why} — 사용 지도에서도 이 파일을 부른 시험이 없음 → 전체`};
    // 지도를 만든 뒤 생긴 시험 파일은 지도에 없으니 함께 돌린다.
    const fresh = [...specs.keys()].filter(s => !usage.knowsSpec(s));
    fresh.forEach(s => hits.add(s));
    return {hits, reason: `${file}: ${why} → 사용 지도로 시험 ${hits.size}개(지도 ${fromMap}${fresh.length ? `·지도 뒤 새 시험 ${fresh.length}` : ''})`};
  };
  const picked = new Set();
  // 파일 하나 → 관련 시험을 picked에 더한다. 영향이 넓어 전체 감이면 그 이유 글을 돌려준다.
  const pick = file => {
    if (FULL_PATTERNS.some(re => re.test(file))) return `${file}: 공용 부품·시험 도구·workflow`;
    if (IGNORE_PATTERNS.some(re => re.test(file))) { reasons.push(`${file}: 화면 시험 무관`); return ''; }
    if (file.startsWith(SPEC_DIR + '/')) {
      if (file.endsWith('.spec.mjs')) {
        if (testFiles.has(file)) { picked.add(file); reasons.push(`${file}: 고친 시험`); }
        else reasons.push(`${file}: 지운 시험`);
        return '';
      }
      // 기준 사진(<시험>.spec.mjs-snapshots/…png)을 고치면 그 시험(DESIGN-검증하네스 ③).
      const snap = file.match(/^(.+\.spec\.mjs)-snapshots\//);
      if (snap) {
        if (testFiles.has(snap[1])) { picked.add(snap[1]); reasons.push(`${file}: 기준 사진`); }
        else reasons.push(`${file}: 지운 시험의 기준 사진`);
        return '';
      }
      // fixture 등 시험 안 다른 파일: 그것을 부르는 시험.
      const hits = [...specs].filter(([, text]) => text.includes(basename(file))).map(([s]) => s);
      if (!hits.length) return `${file}: 부르는 시험을 못 찾음`;
      hits.forEach(s => picked.add(s));
      reasons.push(`${file}: 시험 ${hits.length}개`);
      return '';
    }
    if (!file.startsWith('app/')) return ''; // 문서·서버·다른 도구: 화면 시험 무관(전과 같음)
    const why = sharedWhy(file);
    // 첫 화면 사슬·첫 화면이 바로 부르는 파일·앱 시작 때 붙는 파일은 늘 전체(모든 시험이 부른다). 많이 쓰는 공용 부품은 사용 지도로.
    const always = f => FULL_PATTERNS.some(re => re.test(f)) || indexRefs.has(f) || startupRefs.has(f);
    if (why && always(file)) return `${file}: ${why}`;
    let viaUsage = why ? fromUsage(file, why) : null;
    if (!viaUsage) {
      const owner = sharedOwner(file);
      // 첫 화면 사슬·시작 파일의 속은 늘 전체(OPS-시험선택구멍), 많이 쓰는 공용 부품의 속만 사용 지도로.
      if (owner && always(owner)) return `${file}: 공용 부품 ${owner}의 속(정적 import)`;
      if (owner) viaUsage = fromUsage(file, `공용 부품 ${owner}의 속(정적 import)`);
    }
    if (viaUsage) {
      if (viaUsage.full) return viaUsage.full;
      viaUsage.hits.forEach(s => picked.add(s));
      reasons.push(viaUsage.reason);
      return '';
    }
    // 앱 파일들은 서로 돌아가며 부르는 곳이 많아(바구니 ↔ 자료실 ↔ 노트 등) 끝까지 따라가면 모두가 걸린다.
    // 그래서 바로 부르는 파일 한 층만 본다(그 파일을 부르는 화면의 시험).
    const plain = plainOf(file);
    const names = new Set([file, ...plain]);
    // 하위 폴더 파일(arsenal/ 등)은 폴더 이름을 부르는 시험도 관련으로 본다.
    const hits = specsFor(names, specs);
    const dir = file.split('/').length > 2 ? file.split('/')[1] + '/' : '';
    if (dir) for (const [s, text] of specs) if (text.includes(dir)) hits.add(s);
    for (const name of names) for (const s of screenSpecsFor(name, testFiles, routeStyles)) hits.add(s);
    if (!hits.size) {
      const v = fromUsage(file, '관련 시험을 못 찾음');
      if (v.full) return v.full;
      v.hits.forEach(s => picked.add(s));
      reasons.push(v.reason);
      return '';
    }
    hits.forEach(s => picked.add(s));
    // MAIN-고침(#3910): 이름으로 찾은 시험만 고르면 파일 이름을 부르지 않고 화면을 여는 시험이 빠진다(글 보기 ⋯ 메뉴 시험).
    // 사용 지도를 쓸 수 있고 지도가 이 파일을 알면, 지도에서 이 파일을 실제로 불러온 시험도 더한다(지도 없으면 전과 같음).
    const inMap = usage?.ok && usage.knows(file) ? usage.specsOf(file).filter(s => testFiles.has(s)) : [];
    // CI-지도포화: 거의 모든 시험이 받은 파일이면 지도 몫을 더하지 않고 영향이 넓음으로 돌려준다(대표 시험이 붙고 전체는 merge 줄에서).
    if (usageSaturated(usage, inMap.length)) return `${file}: 시험 ${hits.size}개 — 사용 지도가 가르지 못함(시험 ${inMap.length}/${usage.specTotal}개가 받는 파일)`;
    const mapped = inMap.filter(s => !hits.has(s));
    mapped.forEach(s => picked.add(s));
    reasons.push(`${file}: 시험 ${hits.size}개${mapped.length ? ` + 사용 지도 +${mapped.length}` : ''}`);
    return '';
  };
  // 영향이 넓은 파일의 관련 시험(PR용): 이름으로 부르는 시험(너무 많으면 뺌)·화면 공용 시험·대표 시험.
  const pickWide = file => {
    const named = specsFor(new Set([file]), specs);
    if (named.size <= WIDE_MAX_SPECS) named.forEach(s => picked.add(s));
    screenSpecsFor(file, testFiles, routeStyles).forEach(s => picked.add(s));
    for (const n of WIDE_SPECS) if (testFiles.has(`${SPEC_DIR}/${n}`)) picked.add(`${SPEC_DIR}/${n}`);
    return named.size > WIDE_MAX_SPECS ? `이름으로 부르는 시험 ${named.size}개는 너무 많아 대표 시험만` : `이름으로 부르는 시험 ${named.size}개 + 대표 시험`;
  };
  const wide = [];
  for (const file of changed) {
    const why = pick(file);
    if (why) wide.push({why, note: pickWide(file)});
  }
  if (wide.length) {
    // 화면 파일을 고쳤을 때만 사진 시험을 넣는다(CI-사진시험좁히기).
    if (visual && testFiles.has(VISUAL_SPEC)) picked.add(VISUAL_SPEC);
    const related = [...picked].sort();
    return {mode: 'full', specs: [], related, visual, reasons: [...reasons, ...wide.map(w => `${w.why} (PR은 ${w.note}, 전체는 merge 줄에서)`)], shards: shardsFor({mode: 'some', specs: related})};
  }
  const out = picked.size ? {mode: 'some', specs: [...picked].sort(), visual: picked.has(VISUAL_SPEC), reasons} : {mode: 'none', specs: [], visual: false, reasons};
  out.shards = shardsFor(out);
  return out;
}

// CI-PR관련만(2026-12-18 사용자 결정): PR은 초안이든 준비됨이든 관련 시험만 돈다. 전체는 merge 줄(merge_group)에서 한 번,
// 그리고 main push·하루 한 번·수동 실행(workflow가 정함). 그 전 규칙(CI-초안관련만, 2026-12-09)의 '준비됨 때 전체 한 번'을 대신한다.
// - none → 시험 없음. some → 고른 관련 시험. full(영향이 넓음) → related(관련 시험 + 대표 시험).
export function prPlan(sel) {
  if (sel.mode === 'none') return {e2e: 'false', full: 'false', shards: '[1]', specs: '', note: '화면 시험 필요 없음(앱·시험과 상관없는 변경)'};
  if (!['some', 'full'].includes(sel.mode)) throw new Error(`unknown selection mode: ${sel.mode}`);
  const list = (sel.mode === 'full' ? sel.related : sel.specs) || [];
  if (!list.length) throw new Error(`${sel.mode}인데 고른 시험이 없음`);
  const shards = JSON.stringify(Array.from({length: Math.max(1, sel.shards || 1)}, (_, i) => i + 1));
  return {e2e: 'true', full: 'false', shards, specs: list.join(' '), note: `관련 시험만 ${list.length}개${sel.mode === 'full' ? '(영향이 넓은 변경 — 전체는 merge 줄에서 한 번)' : ''}`};
}

export const planOutputLines = plan => ['e2e', 'full', 'shards', 'specs'].map(k => `${k}=${plan[k]}`).join('\n') + '\n';

// CI-main연속merge(2026-12-09 사용자 결정, 요청 #3852 4번): app-e2e-check.yml의 concurrency를 그대로 옮긴 계산(시험이 workflow 글과 맞춰 본다).
// - PR: PR 번호 한 줄, 새 push가 옛 실행을 취소.
// - main push: 한 줄('refs/heads/main'), 취소 안 함 → 돌던 것은 끝까지, 기다리는 것은 GitHub 규칙대로 가장 새 것 하나만.
// - 밤 정기·수동·merge_group: 실행마다 따로(run id) → push에 밀려 취소되지 않는다.
export const CONCURRENCY_GROUP = "${{ github.workflow }}-${{ github.event.pull_request.number || (github.event_name == 'push' && github.ref) || github.run_id }}";
export const CONCURRENCY_CANCEL = "${{ github.event_name == 'pull_request' }}";
export function concurrencyFor({workflow = 'App browser E2E check', event, prNumber, ref, runId}) {
  const key = (event === 'pull_request' && prNumber) || (event === 'push' && ref) || String(runId);
  return {group: `${workflow}-${key}`, cancelInProgress: event === 'pull_request'};
}

// GitHub concurrency 규칙(같은 묶음에 도는 것 하나 + 기다리는 것 하나, 새로 온 것이 기다리던 것을 취소)으로 실행 순서를 흉내 낸다.
// steps: [{start: run}] 또는 [{finish: id}]. 결과: {ran:[id…], cancelled:[id…]}.
export function simulateConcurrency(steps) {
  const running = new Map(); const pending = new Map(); const ran = []; const cancelled = [];
  const start = run => { const c = concurrencyFor(run); running.set(c.group, run); ran.push(run.id); };
  for (const step of steps) {
    if (step.start) {
      const run = step.start; const {group, cancelInProgress} = concurrencyFor(run);
      if (running.has(group)) {
        if (cancelInProgress) { cancelled.push(running.get(group).id); running.delete(group); if (pending.has(group)) { cancelled.push(pending.get(group).id); pending.delete(group); } start(run); continue; }
        if (pending.has(group)) cancelled.push(pending.get(group).id);
        pending.set(group, run);
      } else start(run);
    } else if (step.finish !== undefined) {
      for (const [group, run] of running) {
        if (run.id !== step.finish) continue;
        running.delete(group);
        if (pending.has(group)) { const next = pending.get(group); pending.delete(group); start(next); }
      }
    }
  }
  return {ran, cancelled};
}

function walk(root, out = new Map()) {
  if (!existsSync(root)) return out;
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    const st = statSync(path);
    if (st.isDirectory()) {
      // 판 번호가 든 외부 라이브러리 폴더 안은 서로 부르는 관계만 많고 시험 대응에 쓰지 않는다.
      if (/-\d+\.\d+/.test(name) || name === 'node_modules') continue;
      walk(path, out);
    } else if (/\.(m?js|css|html|json|svg)$/i.test(name) && st.size < 2_000_000) {
      out.set(path.split('\\').join('/'), readFileSync(path, 'utf8'));
    }
  }
  return out;
}

export function loadRepo(root = '.') {
  const rel = map => new Map([...map].map(([k, v]) => [posix.relative(root.split('\\').join('/'), k) || k, v]));
  return {appFiles: rel(walk(join(root, 'app'))), testFiles: rel(walk(join(root, SPEC_DIR)))};
}

function main(argv) {
  if (argv[0] === '--repeat-targets') {
    const {testFiles} = loadRepo('.');
    process.stdout.write(repeatTargets(parseChanged(readFileSync(argv[1], 'utf8')), testFiles).join('\n'));
    return;
  }
  if (argv[0] === '--repeat') {
    const [, listFile, outFile, diffFile] = argv;
    const {testFiles} = loadRepo('.');
    const diffText = diffFile ? readFileSync(diffFile, 'utf8') : null;
    const plan = planRepeat(parseChanged(readFileSync(listFile, 'utf8')), testFiles, listWithPlaywright, diffText);
    writeFileSync(outFile, JSON.stringify(plan, null, 2));
    console.log(repeatSummary(plan, testFiles));
    return;
  }
  if (argv[0] === '--plan') {
    const sel = JSON.parse(readFileSync(argv[1], 'utf8'));
    const plan = prPlan(sel);
    if (argv[2]) writeFileSync(argv[2], planOutputLines(plan), {flag: 'a'});
    console.log(plan.note);
    return;
  }
  if (argv[0] === '--has') {
    const sel = JSON.parse(readFileSync(argv[1], 'utf8'));
    const wanted = argv.slice(2);
    // 전체여도 사진 시험을 뺀 전체(visual:false)면 사진 시험만 찾는 질문은 false.
    const inFull = s => !(sel.visual === false && s === VISUAL_SPEC);
    process.stdout.write((sel.mode === 'full' && wanted.some(inFull)) || wanted.some(s => sel.specs.includes(s)) ? 'true' : 'false');
    return;
  }
  const [listFile, outFile] = argv;
  if (!listFile || !outFile) throw new Error('usage: e2e-select.mjs <changed-list-file> <out.json> | --has <out.json> <spec>... | --repeat-targets <changed-list-file> | --repeat <changed-list-file> <out.json>');
  const changed = parseChanged(readFileSync(listFile, 'utf8'));
  const {appFiles, testFiles} = loadRepo('.');
  // 사용 지도: workflow가 받아 둔 파일(E2E_USAGE_MAP)과 PR 기준 커밋(E2E_BASE_SHA). 없으면 지도 없음.
  const usage = loadUsage(process.env.E2E_USAGE_MAP || '', process.env.E2E_BASE_SHA || '');
  console.log(`사용 지도: ${usage.ok ? '씀' : '안 씀'} — ${usage.note}`);
  const sel = select(changed, appFiles, testFiles, usage);
  sel.usage = usage.note;
  writeFileSync(outFile, JSON.stringify(sel, null, 2));
  console.log(`mode=${sel.mode} specs=${sel.specs.length} shards=${sel.shards} visual=${sel.visual}${sel.related ? ` related=${sel.related.length}` : ''}`);
  for (const r of sel.reasons) console.log(`- ${r}`);
  for (const s of sel.related || sel.specs) console.log(`  ${s}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
