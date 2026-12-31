// APP-올인원다이어리 단계 3(단어, S67-43): 기록+ 금지어 검사(scripts/check-girok-words.mjs)의 예외 한 곳.
// 여기 있는 글자는 기록+ 화면에 나오지 않는다. 줄마다 왜 화면에 안 나오는지 적는다.
//   file: app/ 아래 경로(끝이 /면 그 폴더 전체). text: 이 조각이 든 글자만(없으면 파일 전체).
// 꺼진 화면(기록+ faces.mjs GIROK_OFF: News·브리핑 룸·아스날·통화·텔레그램)은 단계 3 다음 PR에서 메뉴·경로를 뺀다.
// 기록+ 화면에 나오면 안 되는 노조 색 글자(scripts/check-girok-words.mjs·tests/build-pages/girok-face-boot.spec.mjs가 같이 쓴다).
// BRAND-이름WORKON+(요청 #3644): 노조 색 낱말을 더 넓히고(임원·분회·집회·대의원·사측·집행부 등), 옛 앱 이름(기록+·WORK ON·Web2·웹2·
// 업무 현황 앱, 노조+·노동조합+·노조 플러스는 위 '노조'·'노동조합'이 잡는다)도 같이 본다. 이름은 늘 faces.mjs NAME(2026-12-29부터 복둥닷컴, 앞 이름 WORK ON+도 금지어 — 이미 있는 드라이브 폴더 이름만 예외).
export const FORBIDDEN = /노동조합|노조|조합원|투쟁|교섭|상집|담당\s?조직|사업\s?영역|사업\s?보고|사업\s?관리|조직|국회|성명서|단협|위원장|지부|지회|쟁의|파업|사업장|임원|분회|집회|대의원|사측|집행부|기록\+|WORK ON|Web\s?2|웹\s?2|업무 현황 앱/;

// S67-63: 사용 안내 글(앱 내려받기 안내 — 빈 화면 처음 시작 안내는 HELP-처음안내삭제로 없앰) 파일은 더 엄하게 본다. 위 금지어에 더해, 노조 업무를 전제한
// 예시 낱말과 '주간 보고'(WORK ON 기본은 '주간 정리')도 기록+ 글자에 남으면 안 된다. 예외(GIROK_ALLOW)는 이 파일들에 쓰지 않는다.
export const GUIDE_FILES = Object.freeze(['app/guide-content.mjs', 'app/app-download-guide.js']);
export const GUIDE_FORBIDDEN = new RegExp(`${FORBIDDEN.source}|주간\\s?보고|집회|사측|분회|임금|사무장|단체협약|조직\\s?확대|운영위원회|사업별|이번 주 사업|사업\\s?만들기`);

const OFF = '기록+에서 꺼진 화면(메뉴·경로 제거는 단계 3 다음 PR)';
const NAV_ORGBIZ = '[조직·사업] 메뉴·큰 탭 이름은 모든 사람 같은 글자(2026-11-28 사용자 결정, NAV-조직사업합침)';

export const GIROK_ALLOW = Object.freeze([
  // ── 꺼진 화면 ──
  { file: 'app/arsenal/', reason: OFF },
  { file: 'app/brand/faces.mjs', text: 'WORK ON+', reason: '기존 이용자가 workonplus.com에서 보는 이름(이슈 5561, 2027-01-01 사용자 결정)' },
  { file: 'app/calendar-return-bridge.js', text: 'WORK ON+', reason: '기존 이용자가 workonplus.com에서 보는 이름(이슈 5561, 2027-01-01 사용자 결정)' },
  { file: 'app/native-auth-bridge.js', text: 'WORK ON+', reason: '기존 이용자가 workonplus.com에서 보는 이름(이슈 5561, 2027-01-01 사용자 결정)' },
  { file: 'app/brand/faces.mjs', text: '노동조합', reason: '노동조합+ 얼굴 정의(기록+는 GIROK 값만 씀)' },
  { file: 'app/brand/girok-words.mjs', text: '<option value="', reason: '단어표 값: 저장되는 option 값(옛 값 그대로)만 남기고 보이는 글자는 기록+ 말' },
  { file: 'app/report-group-model.mjs', text: '집회', reason: '사업 보고 종류 자동 분류의 기본 낱말 표(DB 기본 표와 같은 비교용 값, 화면에 보이지 않음 — NTK1)' },
  { file: 'app/report-group-model.mjs', text: '지부', reason: '사업 보고 종류 자동 분류의 기본 낱말 표(DB 기본 표와 같은 비교용 값, 화면에 보이지 않음 — NTK1)' },
  { file: 'app/report-group-model.mjs', text: '지회', reason: '사업 보고 종류 자동 분류의 기본 낱말 표(DB 기본 표와 같은 비교용 값, 화면에 보이지 않음 — NTK1)' },
  { file: 'app/report-group-model.mjs', text: '교섭', reason: '사업 보고 종류 자동 분류의 기본 낱말 표(DB 기본 표와 같은 비교용 값, 화면에 보이지 않음 — NTK1)' },
  { file: 'app/report-group-model.mjs', text: '국회', reason: '사업 보고 종류 자동 분류의 기본 낱말 표(DB 기본 표와 같은 비교용 값, 화면에 보이지 않음 — NTK1)' },
  { file: 'app/brand/custom-words-model.mjs', reason: '사람별 이름 칸이 맡는 단어표 열쇠(노조 글자 → 칸 id 찾기용, 화면 글자 아님 — 화면에는 얼굴 기본 이름이나 사람이 쓴 이름이 나옴, S67-44)' },

  { file: 'app/study/history-items.mjs', reason: "생활 '공부' 칸의 역사 공부 내용('만주의 독립군 조직' 같은 역사 속 말, 앱 메뉴·이름 글자가 아님 — STUDY-TAB)" },
  { file: 'app/study/history-stories.mjs', reason: "생활 '공부' 칸의 역사 이야기('화랑도를 나라의 조직으로' 같은 역사 속 말, 앱 메뉴·이름 글자가 아님 — STUDY-TAB)" },
  { file: 'app/study/ncs-items.mjs', reason: "생활 '공부' 칸의 직업기초능력 문제 내용(시험 영역 이름 '조직이해'와 지문 속 '사업별 조직' 같은 말, 앱 메뉴·이름 글자가 아님 — STUDY-TAB)" },
  { file: 'app/study-model.mjs', text: '조직이해', reason: "생활 '공부' 칸의 직업기초능력 시험 영역 이름(앱 메뉴 이름이 아님 — STUDY-TAB)" },

  // ── 묶음 A ──
  { file: 'app/call-feed.js', reason: OFF },
  { file: 'app/telegram-feed.js', reason: OFF },
  { file: 'app/brief-room-model.mjs', reason: OFF },
  { file: 'app/now-detail.js', reason: `${OFF} — News 상세(outside-statements.js만 부름)` },
  { file: 'app/feed-model.mjs', text: '공공운수노조', reason: '통화 제목에서 운영자 자기 조직을 떼는 데이터 비교 값(화면 글자 아님)' },
  { file: 'app/feed-model.mjs', text: '업무 통화로 옮겼어요', reason: `${OFF} — 통화 알림 글` },
  { file: 'app/feed-model.mjs', text: '개인 통화함', reason: `${OFF} — 통화 알림 글` },
  { file: 'app/feed-model.mjs', text: '조직·이름을 수정했어요', reason: `${OFF} — 통화 상대 고치기 알림` },
  { file: 'app/calendar-ref-model.mjs', text: '조합원 총회', reason: '사용자 일정 제목에서 참고 일정을 고르는 낱말 목록(사용자 글 읽기용, 화면 글자 아님)' },
  { file: 'app/calendar-ref-model.mjs', text: '투쟁', reason: '사용자 일정 제목에서 참고 일정을 고르는 낱말 목록(사용자 글 읽기용, 화면 글자 아님)' },
  { file: 'app/calendar-ref-model.mjs', text: '(조직 캘린더 일정)', reason: '주간 정리 AI에 보내는 자료 줄 머리말(서버·AI로 보내는 글, 화면 글자 아님)' },
  { file: 'app/google-tasks.js', text: '[Google Tasks] 조직 순서표 미등록', reason: '개발자 콘솔 경고(console.warn, 화면 글자 아님)' },

  // ── 묶음 A 끝 ──


  // ── 묶음 B ──
  { file: 'app/activity-photo-model.mjs', text: '교섭', reason: '자료실 종류 이름 맞추기(데이터 값, 화면에는 자료실 종류로 보임)' },
  { file: 'app/activity-photo-model.mjs', text: '투쟁', reason: '자료실 종류 이름 맞추기(데이터 값)' },
  { file: 'app/journal-draft-model.mjs', text: '조직 소식', reason: 'AI 초안 재료 줄 꼬리표(서버로 보내는 글, 화면에 안 보임)' },
  { file: 'app/weekly-major-schedule.mjs', reason: '노조식 주간 보고 주요 일정 기준: AI 지시문·사용자 일정 이름 맞추기 단어(기록+에서 끌지 사용자 결정 필요)' },
  { file: 'app/weekly-group-names.mjs', text: '현황', reason: "서버 사본(supabase/functions/_shared/weekly-group-names.mjs)과 바이트까지 같아야 해 brand를 부를 수 없음. 양식 제목이 없을 때만 쓰는 기본 묶음 이름 '사업장 현황'·'조직 현황' — 주간 보고 학습 묶음(노조식 주간 보고와 함께 사용자 결정)" },

  // ── 묶음 B 끝 ──


  // ── 묶음 C ──
  { file: 'app/org-name-match.mjs', text: '노조', reason: '사용자가 쓴 조직 이름 맞추기(노동조합→노조 줄임 비교), 화면에 안 나옴' },
  { file: 'app/bargaining-cases.js', reason: "서버 허용 표 기능 'bargaining'을 켠 작업공간에만 그리는 칸·창(켜지지 않으면 칸·창·메뉴가 없고 교섭 표도 읽지 않음 — 2026-12-14 사용자 결정 ①, 요청 4399번)" },
  { file: 'app/forget-bargain-model.mjs', reason: "잊지 말기 '넣을까요?' 묶음의 글자 — 서버 허용 표 기능 'bargaining'을 켠 작업공간에서 후보 줄이 있을 때만 그려짐(꺼지면 표를 읽지도 묶음을 그리지도 않음, 요청 4411번 ③)" },
  { file: 'app/bargaining-model.mjs', reason: "교섭 건 칸·창(서버 허용 표 'bargaining' 켠 작업공간만)의 이름표·값 목록 — 다른 화면은 이 모듈을 부르지 않음" },
  { file: 'app/bargaining-report.js', reason: "조직 관리 ⋯ [교섭 현황 표] 창 — 서버 허용 표 기능 'bargaining'을 켠 작업공간에만 메뉴 줄이 생김(꺼지면 메뉴·창 없음, 요청 4399번 ⑥)" },
  { file: 'app/bargaining-report-model.mjs', reason: "교섭 현황 표 칸 이름·파일 이름 — [교섭 현황 표] 창(기능 'bargaining' 켠 작업공간만)만 이 모듈을 부름" },
  { file: 'app/agreement-library.js', reason: "조직 관리 ⋯ [합의서 모음] 창 — 서버 허용 표 기능 'bargaining'을 켠 작업공간에만 메뉴 줄이 생김(꺼지면 메뉴·창 없음, 교섭 현황 표와 같은 자리)" },
  { file: 'app/agreement-model.mjs', reason: "합의서 모음 창의 주제 이름표·종류 값 목록(조항 표에 저장되는 값) — [합의서 모음] 창(기능 'bargaining' 켠 작업공간만)만 이 모듈을 부름" },
  { file: 'app/mcp-read-model.mjs', text: '교섭', reason: "내 프로필 AI 연결 '최근 읽은 기록'의 도구 이름표(교섭 건 찾기·교섭 건 한 건) — 그 기록 줄은 서버 문지기가 기능 'bargaining'을 켠 작업공간에서만 남긴다(꺼진 곳은 거절하고 기록도 없어 이름표가 그려질 줄이 없음)" },
  { file: 'app/org-dispute-stage-model.mjs', reason: '겸용: 처음 열 때 DB에 넣는 기본 단계 이름(이후 사용자 글). 노조 전용 구조라 기록+에서 끌지 사용자 결정 필요' },

  // ── 묶음 C 끝 ──


  // ── 묶음 D ──
  { file: 'app/document-categories.js', reason: '자료 분류 이름은 사람별 목록(프로필)·DB 기본값과 같은 저장 값이고, 화면은 그 사람 목록 이름을 그대로 보인다(기록+ 기본 분류는 새 서버 DB 기본값에서 정함)' },
  { file: 'app/files-auto-model.mjs', reason: '서버(Edge)가 만드는 Drive 폴더 실제 이름과 맞추는 값(겸용) — 폴더 이름을 얼굴별로 바꾸는 일은 서버 쪽' },
  { file: 'app/photos-model.mjs', text: '.WORK ON+ 휴지통', reason: '원드라이브 휴지통 폴더 실제 이름(서버 brand-folders.mjs와 같은 값) — 앱 이름이 바뀌어도 폴더 이름은 그대로(BRAND-복둥닷컴)' },
  { file: 'app/files-trash.js', text: '.WORK ON+ 휴지통', reason: '원드라이브 휴지통 폴더 실제 이름 — 그 폴더 찾기용' },
  { file: 'app/files-trash.js', text: '.노조+ 휴지통', reason: '원드라이브 휴지통 폴더 실제 이름(옛 이름, 서버 brand-folders.mjs와 같은 값) — 그 폴더 찾기용, 화면에는 실제 폴더 이름만 보인다(요청 #5424)' },
  { file: 'app/files-trash.js', text: '.Web2 휴지통', reason: '원드라이브 휴지통 폴더 실제 이름(옛 이름) — 그 폴더 찾기용(요청 #5424)' },
  { file: 'app/files-auto-model.mjs', text: 'WORK ON+', reason: '이미 있는 자동 폴더 실제 이름(찾기용 값)' },
  { file: 'app/photos-model.mjs', text: '.노조+ 휴지통', reason: '원드라이브 휴지통 폴더 실제 이름(이미 있는 폴더 이름, 서버와 같은 값) — 폴더 이름 거절용, 화면 글자 아님' },
  { file: 'app/photos.js', text: 'Pictures/노조+/', reason: '폰 사진첩 폴더 실제 경로(폰 앱과 같은 값)' },
  { file: 'app/hwp-drive.js', text: '노조 서식', reason: "이미 저장된 자료실 분류 값 '노조 서식'을 찾는 비교 값(UNION_TEMPLATE_NOJO_CATEGORY, 화면 글자 아님). 새 분류 이름은 word('노조 서식') — S68-21" },
  { file: 'app/library-sort-model.mjs', text: '성명서', reason: '파일 이름 안 문서 종류 낱말을 찾는 비교 값(사용자 글 읽기)' },
  { file: 'app/ledger-import-model.mjs', text: '조직', reason: '사용자 원장 시트의 탭·칸 이름과 맞추는 읽기 값(원장 양식)' },
  { file: 'app/ledger-import-model.mjs', text: '노조+연결ID', reason: '사용자 원장 시트의 칸 이름과 맞추는 읽기 값(원장 양식)' },

  // ── 묶음 D 끝 ──


  // ── BRAND-이름WORKON+(요청 #3644): 금지어를 넓히며(임원·분회·집회·대의원·옛 앱 이름 Web2 등) 걸린 화면에 안 나오는 글자 ──
  { file: 'app/calendar-ref-model.mjs', text: '집회', reason: '사용자 일정 제목에서 참고 일정을 고르는 낱말 목록(사용자 글 읽기용, 화면 글자 아님)' },
  { file: 'app/calendar-ref-model.mjs', text: '대의원', reason: '사용자 일정 제목에서 참고 일정을 고르는 낱말 목록(사용자 글 읽기용, 화면 글자 아님)' },
  { file: 'app/hwp-drive.js', text: 'X-Web2-Hwp', reason: '서버 응답 머리글 이름(HTTP 헤더, 화면 글자 아님 — document-actions와 같은 값)' },
  { file: 'app/ledger-import-model.mjs', text: 'Web2', reason: '사용자 원장 시트의 옛 칸 이름과 맞추는 읽기 값(원장 양식)' },
  { file: 'app/ledger-import-model.mjs', text: '웹2', reason: '사용자 원장 시트의 옛 칸 이름과 맞추는 읽기 값(원장 양식)' },
  { file: 'app/photos-model.mjs', text: '.Web2 휴지통', reason: '원드라이브 휴지통 폴더 옛 실제 이름(서버 brand-folders.mjs와 같은 값) — 폴더 이름 거절용, 화면 글자 아님' },
  { file: 'app/update-requests.js', text: '임원', reason: '옛 표시(이제 화면에서 붙일 수 없음 — UI-요청버튼삭제). 이미 저장된 표시가 있는 사람만 보임(새 사용자에게는 나오지 않음)' },
  { file: 'app/ARCHITECTURE.html', reason: 'Jekyll이 app/ARCHITECTURE.md로 만드는 개발 문서(앱 화면 아님). 개발 용어 Web2·옛 작업 이름이 그대로 든다' },
  { file: 'app/weekly-exec-requests.js', text: '임원', reason: '사용자 글에서 요청 줄을 알아보는 낱말(사용자 글 읽기용, 화면 글자 아님)' },

  // ── NAV-조직사업합침(2026-11-28 사용자 결정 "조직·사업으로 하고 운영자 외 사용자에게도 그렇게 해줘 거래처 활동 말고") ──
  // [조직·사업] 메뉴 이름과 그 안 큰 탭 이름 [조직 관리][사업 관리]는 WORK ON+ 기본에서도 이 글자다(이 메뉴에 한해 2026-11-20
  // '기본 화면에 노조 색 단어를 두지 않는다'를 바꿈, docs/design/allinone-diary-plan.md). 탭 안 화면 글자는 그대로 단어표를 거친다.
  { file: 'app/index.html', text: '조직·사업', reason: NAV_ORGBIZ },
  { file: 'app/ARCHITECTURE.html', text: '조직·사업', reason: `${NAV_ORGBIZ} — 구조 설명 문서(빌드가 만든 개발 문서, 앱 화면 아님)` },
  { file: 'app/menu-model.mjs', text: '조직·사업', reason: NAV_ORGBIZ },
  { file: 'app/update-news-areas.mjs', text: '조직·사업', reason: `${NAV_ORGBIZ} — 업데이트 화면 분류 칩 이름표(서버로 가는 묶음도 이 파일을 읽어 word()를 싣지 않음). 그릴 때 update-news-ui.js가 word()를 거친다` },
  { file: 'app/topbar-actions.js', text: '조직·사업', reason: NAV_ORGBIZ },
  { file: 'app/org-biz-tabs.js', text: '조직·사업', reason: NAV_ORGBIZ },
  { file: 'app/menu-model.mjs', text: '조직 관리', reason: `${NAV_ORGBIZ} — 큰 탭(=[조직·사업] 하위 줄, NAV-조직사업하위줄 목록 원본) 글자는 word(글자, 'tab')를 거쳐 고친 이름이 있으면 그 이름` },
  { file: 'app/menu-model.mjs', text: '사업 관리', reason: `${NAV_ORGBIZ} — 큰 탭(=[조직·사업] 하위 줄, NAV-조직사업하위줄 목록 원본) 글자는 word(글자, 'tab')를 거쳐 고친 이름이 있으면 그 이름` },
  { file: 'app/menu-model.mjs', text: '조직', reason: `${NAV_ORGBIZ} — 좁은 폭 짧은 이름('조직 관리' → '조직', WEEKLY-머리한줄 2026-11-29). 기본 이름(word() 결과가 그대로)일 때만 쓰고 고친 이름은 줄이지 않음` },
  { file: 'app/brand/girok-words.mjs', text: '조직·사업', reason: `${NAV_ORGBIZ} — 단어표의 글자 그대로 두는 값` },
  { file: 'app/brand/girok-words.mjs', text: '조직 관리', reason: `${NAV_ORGBIZ} — 단어표의 큰 탭 자리('#tab') 값` },
  { file: 'app/brand/girok-words.mjs', text: '사업 관리', reason: `${NAV_ORGBIZ} — 단어표의 큰 탭 자리('#tab') 값` },
].map(Object.freeze));
