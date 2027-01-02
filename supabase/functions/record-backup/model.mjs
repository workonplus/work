// PRIVACY-백업안내(S66-01, 시안 docs/design/mockups/backup-export.html, #2677 사용자 확정): '내 기록 백업'의 순수 부분.
// 무엇을 담는지(종류·표·읽는 조건), 표를 CSV·읽기용 글로 바꾸는 일, 오래된 백업 고르기. 네트워크·Drive·인증은 handler.ts가 한다.
// 이 파일은 Deno(Edge)와 Node 시험이 같이 읽는다.
//
// 담는 범위(설계 docs/design/collab-sharing.md 10.3):
// - 내 작업공간(서버가 정함)의 행만. 읽기는 사용자 로그인 토큰 + anon 키로 해서 기존 owner RLS를 그대로 지난다(서비스 역할로 기록을 읽지 않음).
// - 남이 공유한 대상의 내용은 넣지 않는다: 모든 읽기에 '내 작업공간' 조건을 붙인다(공유 표가 생겨 RLS가 넓어져도 남의 행은 안 들어옴).
// - 일정·할 일 원본은 Google(Calendar·Tasks)에 있다. 여기서는 노조+가 붙인 연결 기록만 담는다.
// - 자료실 파일 원본은 이미 내 드라이브에 있다. 여기서는 목록(이름·분류·드라이브 주소)만 담는다.
// - 요청 #3648 B2(2026-12-11 사용자 결정): 가족 기록·텔레그램·통화도 종류로 더한다. 셋 다 기본 꺼짐(defaultOn:false — 고를 때만, 매주 자동 백업에는 안 들어감).
//   · 가족 기록(family): 본인 기록이라 누구나 종류로 보인다. 읽기는 다른 표와 같이 사용자 토큰 — 표의 RLS(owner + 서버 허용 표 'family')가 그대로 거른다.
//   · 휴식(mind, 2026-12-25 사용자 결정): 기본 꺼짐. 그 칸이 있는 전체 기능(full_app) 작업공간에서만 종류로 보인다(아래와 같은 서버 허용 표 거르기).
//   · 텔레그램(telegram)·통화(calls): 운영자 기능이라 서버 허용 표(app_operator_features, 로그인 토큰으로 부른 app_my_features)에 그 기능이 있는
//     작업공간에서만 종류로 보이고 받는다(feature 칸, availableCategories). 화면 숨김이 아니라 서버가 status 목록에서 빼고 run에서 BAD_KINDS로 거절한다.
//     표의 RLS(op_feature_read)도 한 번 더 거른다.
//   · 이 파일이 가족 기록 표 이름을 부르는 것은 격리 시험(tests/security/family-notes-isolation.test.mjs) 허용 목록에 올라 있다.
//   · 옛 개인 텔레그램 하루 요약 표(운영에 없음)·텔레그램 원문 보관 표는 넣지 않는다.
// - 비밀값·토큰이 든 표(드라이브·원드라이브 연결, 폰 기기 등)는 담지 않는다.
import { APP_NAME } from '../_shared/brand-folders.mjs';
import { cellText, toCsv } from '../_shared/backup-csv.mjs';
export { toCsv };

// 맨 위 폴더 이름(새로 만들 때만 고름)은 ../_shared/brand-folders.mjs FOLDER_NAMES.record_backup(S68-02).
// 백업에 담지 않는 새 표와 까닭. 2026-12-19 뒤에 만드는 작업공간 표는 CATEGORIES나 여기에 적어야 한다(tests/record-backup-model.test.mjs) —
// 새 기록 표(식물·습관·교섭 등)가 백업에서 빠진 채 몇 주가 지난 일을 막는다.
export const NOT_BACKED = Object.freeze({
  app_plant_asks: "'이 식물 같은 사진' 물음. 맞다고 한 사진은 식물 기록(app_note_timeline)에 있고, 물음은 다시 만들어 넣는다",
  app_cloud_folder_sums: '드라이브 폴더마다 파일 수와 줄 지문의 합. 파일 목록 사본(app_cloud_items)에서 DB가 스스로 맞추는 셈값이라 다시 만들어진다',
  app_photo_thumbs: '옷 그림의 작은 사본. 원본은 드라이브에 있고 다시 만들어진다',
  app_input_drafts: '입력 창에 쓰던 글의 임시 보관. 저장·닫기 때 지우고 7일 뒤 사라지며, 저장한 글은 본 기록 표에 있다(표 권한이 없어 읽을 수도 없음)',
  app_board_share_pages: '보드 링크 공유의 사본과 본 횟수. 원본은 보드(상자·선·노트)에 있고 [다시 공유]하면 새로 만들어진다(사본 칸은 화면 권한으로 읽을 수도 없음)',
  app_photo_face_nots: "사진 '사람' 묶기의 '이 사람 아님' 표시. 얼굴 자료는 파일로 내보내지 않는다(docs/design/photo-people.md 4-4절)",
  app_photo_people_scan: '사진을 어디까지 훑어 얼굴을 모았는지의 개수(숫자만). 폰이 훑을 때마다 다시 적는다',
  app_tg_group_candidates: '텔레그램 [+ 단체방]에서 찾은 방 후보. 60분만 쓰는 임시 줄이고 다시 찾으면 생긴다. 고른 방은 주소록에 있다(표 권한이 없어 읽을 수도 없음)',
  app_tg_contact_imports: '텔레그램 [연락처 모두 가져오기]가 넣기 전 60분만 맡아 두는 임시 명단. 넣은 사람은 주소록에 있다(표 권한이 없어 읽을 수도 없음)',
  app_photo_place_names: '사진 장소 보기의 칸 이름. 대부분 지도 서비스가 준 이름을 30일만 두는 임시 값이라 파일로 내보내지 않는다(다시 묻는다). 직접 바꾼 이름만 사용자 자료이고 이 표에 남아 있다',
  app_photo_place_usage: '사진 장소 이름을 하루에 몇 칸 물었는지의 숫자. 7일 뒤 지워진다',
  app_photo_user_places: '위치 없는 사진에 내가 넣은 위치와 원본에 적는 중인지의 상태. 사진 원본 파일에 그대로 적히므로(PC 도우미) 파일로 내보내지 않는다. 아직 못 적은 것은 이 표에 남아 있다',
  app_mcp_photo_uploads: 'AI 연결이 식사·식물 기록에 쓰려고 보낸 사진을 저장 전 60분만 맡아 두는 임시 줄. 저장한 사진은 드라이브와 그 기록에 있다(표 권한이 없어 읽을 수도 없음)',
  app_tg_contact_auto: '텔레그램 연락처 저절로 넣기가 마지막으로 돈 때와 넣은 수. 다음 날 다시 적힌다(표 권한이 없어 읽을 수도 없음)',
  app_tg_contact_gone: '주소록에서 완전히 지운 사람의 텔레그램 번호. 저절로 다시 넣지 않으려는 표시일 뿐이라 파일로 내보내지 않는다(표 권한이 없어 읽을 수도 없음)',
  app_call_title_copies: '통화 제목 한 번 바로잡기의 옛 제목 사본. 되돌릴 때만 쓰고 확인이 끝나면 표를 지운다. 통화 자체는 통화 정리 백업에 있다(표 권한이 없어 읽을 수도 없음)',
  app_bargaining_hints: "'교섭 건에 넣을까요?' 후보. 넣은 날짜는 교섭 건에 있고, 후보는 수집한 대화에서 다시 찾아 넣는다",
  app_mind_prefs: '생활 › 휴식 칸의 알림 켬 설정 한 줄(기록이 아님)',
  app_occasion_people: "생활 '경조사' 칸의 사람(이름·관계). 1판은 본인 로그인으로만 읽는 표라(서버 열쇠 권한 없음) 백업이 읽을 길이 없다 — 백업에 넣을지는 따로 정한다(docs/design/approved/occasions.md)",
  app_occasions: "생활 '경조사' 칸의 경조사. 위와 같은 까닭",
  app_occasion_money: "생활 '경조사' 칸의 낸 돈·받은 돈. 위와 같은 까닭",
  app_goals: "생활 '준비' 칸의 목표. 1판은 본인 로그인으로만 읽는 표라(서버 열쇠 권한 없음) 백업이 읽을 길이 없다 — 백업에 넣을지는 따로 정한다(docs/design/approved/goals-tab.md)",
  app_study: "생활 '공부' 칸의 진도·말하기 연습. 본인 로그인으로만 읽는 표라(서버 열쇠 권한 없음) 백업이 읽을 길이 없다 — 백업에 넣을지는 따로 정한다(docs/design/study-tab.md)",
  // 텔레그램 봇(TGBOT)의 상태 표: 기록이 아니라 연결 상태·한 번 쓰는 값이다. 기록은 노트·조직·사업 등 본 기록 표에 있다(표 권한이 없어 읽을 수도 없음).
  app_tg_bot_links: '텔레그램 봇 연결 상태(묶인 방·시각). 끊으면 비우고 앱에서 다시 연결한다',
  app_tg_bot_keys: '텔레그램 봇 갱신 열쇠의 암호문. 비밀값이라 파일로 내보내지 않는다(다시 연결하면 새로 생김)',
  app_tg_bot_codes: '텔레그램 봇 동의·짝짓기 코드의 해시. 한 번 쓰고 10분 뒤 사라진다',
  app_tg_bot_updates: '텔레그램 봇이 받은 묶음 번호(두 번 처리 막기). 본문이 없고 14일 뒤 지운다',
  app_tg_bot_creates: '텔레그램 봇 메시지 번호(만들기 한 번). 본문이 없고 14일 뒤 지운다',
  app_tg_bot_buttons: '텔레그램 봇 단추 값(한 번 쓰기·만료). 만료 뒤 지운다',
  app_tg_bot_expect: '텔레그램 봇이 다음 글을 기다리는 상태. 10분 뒤 지운다',
  app_tg_bot_holds: '텔레그램 봇이 고르기 전에 잠깐 맡은 글. 10분 뒤 지우고, 고른 글은 본 기록 표에 저장된다',
  app_tg_bot_messages: '텔레그램 봇이 보낸 메시지 번호 → 기록 번호(답장 대상 찾기). 글이 없고 30일 뒤 지운다',
  app_tg_bot_alert_state: '텔레그램 봇 알림 설정(종류마다 켜기·끄기와 시각)과 하루 한 번 읽어 둔 일정·할 일 사본. 원본은 구글에 있고 설정은 봇의 알림설정에서 다시 정한다',
  app_tg_bot_alert_items: '텔레그램 봇에 예약한 한 번 알림(시각과 한 줄). 울리고 나면 지운다 — 남길 일은 할 일·기록으로 만든다',
  app_tg_bot_alert_sent: '텔레그램 봇이 보낸 알림 열쇠(두 번 보내기 막기). 내용이 없다',
  app_tg_bot_downloads: '텔레그램 봇 파일 받기 하루 합계(상한 세기). 파일은 드라이브에 있다',
});
export const KEEP_WEEKS = 4;            // 11/16 사용자 확정: 최근 4주만 보관(오래된 날짜 폴더는 드라이브 휴지통으로)
export const AUTO_EVERY_DAYS = 7;       // 매주 자동 백업
// 요청 4954: 실패한 자동 백업은 이만큼 쉰 뒤 다시 한다. 전에는 앱을 켤 때마다 모든 기록(수십 MB)을 처음부터 다시 읽었다. 사람이 누른 [지금 백업]은 쉬지 않는다.
export const AUTO_RETRY_DAYS = 3;
export const ROWS_PER_TABLE = 20000;    // 넘으면 잘린 백업을 만들지 않고 실패
export const DOC_BYTES = 3 * 1024 * 1024; // 읽기용 문서 상한(넘으면 문서는 건너뛰고 CSV만)
export const CELL_CHARS = 2000;         // 읽기용 문서의 한 칸 글자 상한(CSV는 자르지 않음)

const ws = { by: 'workspace' };
// join: 작업공간 칸이 없는 표는 부모 표를 거쳐 내 작업공간만(PostgREST !inner).
export const CATEGORIES = Object.freeze([
  { key: 'notes', label: '노트', tables: [
    { name: 'app_notes', label: '노트', ...ws },
    { name: 'app_note_folders', label: '노트 폴더', ...ws },
    { name: 'app_note_timeline', label: '노트 날짜 기록(식물 등)', ...ws },
    { name: 'app_note_templates', label: '노트 틀', ...ws },
    { name: 'app_note_prop_templates', label: '노트 속성 틀', ...ws }, // 표가 아직 없으면 handler가 건너뜀
    { name: 'app_note_boards', label: '보드', ...ws },
    { name: 'app_note_board_folders', label: '보드 폴더', ...ws },
    { name: 'app_note_board_links', label: '보드 선', ...ws },
    { name: 'app_note_board_texts', label: '보드 글 상자', ...ws },
    { name: 'app_note_comments', label: '옛 노트 메모', ...ws },
    { name: 'app_memos', label: '메모', ...ws }, // S69-94 NOTE-메모통일: 노트·읽을 거리·저장한 글 메모(표가 아직 없으면 handler가 건너뜀)
    { name: 'app_record_ties', label: '서로 이은 기록', ...ws }, // 요청 #4325: 이은 짝(표가 아직 없으면 handler가 건너뜀)
  ] },
  { key: 'reports', label: '조직 보고 · 사업 보고', tables: [
    { name: 'app_suborganizations', label: '담당조직', ...ws },
    { name: 'app_suborganization_updates', label: '조직 보고', by: 'join', alias: 'o', parent: 'app_suborganizations', fk: 'organization_id' },
    { name: 'app_business_records', label: '사업 보고', ...ws },
    { name: 'app_org_key_people', label: '조직 주요 인물', ...ws },
    { name: 'app_dispute_stages', label: '쟁의 단계', ...ws },
    { name: 'app_org_status_rows', label: '조직 지금 상황', ...ws },
    { name: 'app_business_now', label: '사업 지금 상황', ...ws },
    { name: 'app_bargaining_cases', label: '교섭 건', ...ws },
    { name: 'app_bargaining_mandates', label: '교섭 위임', ...ws },
    { name: 'app_bargaining_ratifications', label: '교섭 찬반투표', ...ws },
    { name: 'app_bargaining_case_files', label: '교섭 파일 목록', ...ws },
    { name: 'app_bargaining_clauses', label: '합의서 조항', ...ws }, // 표가 아직 없으면 handler가 건너뜀
  ] },
  { key: 'plans', label: '일정 · 할 일', note: '구글에 이미 있음', tables: [
    { name: 'app_record_links', label: '일정·할 일 연결', ...ws },
  ] },
  { key: 'meetings', label: '회의 · 주간 보고', tables: [
    { name: 'app_meetings', label: '회의', ...ws },
    { name: 'app_weekly_own_drafts', label: '주간 보고 초안', ...ws },
    { name: 'app_weekly_org_lines', label: '주간 보고 조직 줄', ...ws },
    { name: 'app_weekly_org_summaries', label: '주간 조직 요약', ...ws },
    { name: 'app_journal_drafts', label: '오늘 한 일 초안', ...ws, order: 'journal_day' },
    { name: 'app_journal_next_week_sheets', label: '다음 주 계획', ...ws, order: 'week_start' },
    { name: 'app_pre_meeting_sheets', label: '회의 전 준비', ...ws, order: 'event_key' },
  ] },
  { key: 'projects', label: '프로젝트 · 자료 목록', note: '파일은 이미 내 드라이브에 있음', tables: [
    { name: 'app_spaces', label: '프로젝트', ...ws },
    { name: 'app_project_progress_updates', label: '프로젝트 진행 기록', by: 'join', alias: 'p', parent: 'app_spaces', fk: 'project_id' },
    { name: 'app_documents', label: '자료 목록', ...ws },
    { name: 'app_library_folders', label: '자료실 폴더', ...ws },
    { name: 'app_library_folder_items', label: '자료가 든 폴더', ...ws, order: 'document_id' },
  ] },
  // 요청 #3648 B2: 아래 셋은 기본 꺼짐. feature가 있는 종류는 서버 허용 표에 그 기능이 있는 작업공간에서만.
  { key: 'life', label: '습관 · 별표 · 저장한 글', tables: [
    { name: 'app_repeat_tracks', label: '습관', ...ws },
    { name: 'app_repeat_entries', label: '습관 기록', ...ws },
    { name: 'app_repeat_checks', label: '습관 체크', ...ws, order: 'track_id,day' },
    { name: 'app_diary_stars', label: '일기 별표', ...ws },
    { name: 'app_photo_descs', label: '사진 설명', ...ws, order: 'source,item_key' }, // 이슈 5643번: 원드라이브·폰 사진에 쓴 설명(구글 드라이브 사진은 드라이브 파일에 있음). 표가 아직 없으면 handler가 건너뜀
    { name: 'app_body_measures', label: '몸 치수', ...ws },
    { name: 'app_body_shapes', label: '몸 모양', ...ws },
    { name: 'app_reading_items', label: '저장한 글', ...ws },
    { name: 'app_reading_folders', label: '저장한 글 폴더', ...ws },
    { name: 'app_news_folders', label: '뉴스 폴더', ...ws },
    { name: 'app_news_marks', label: '뉴스 별표·숨김', ...ws, order: 'article_id' },
    { name: 'app_read_ratings', label: '읽은 글 평가', ...ws },
    { name: 'app_blogs', label: '블로그', ...ws },
    { name: 'app_blog_boards', label: '블로그 게시판', ...ws },
    { name: 'app_blog_posts', label: '블로그 글', ...ws },
  ] },
  { key: 'family', label: '가족 기록', defaultOn: false, tables: [
    { name: 'app_family_notes', label: '가족 기록', ...ws },
  ] },
  // 사용자 결정 2026-12-25: 생활 › 휴식 칸에 적은 것(잠깐 멈춤·두 칸 적기·하루 낱말·내 말·담은 말·내 구절). 가족 기록과 같은 모양 — 기본 꺼짐, 고를 때만.
  // 이 칸은 전체 기능('full_app') 작업공간에만 있고 표의 RLS도 그렇게 거르므로 종류도 그 작업공간에만 보인다. 알림 켬 한 줄(app_mind_prefs)은 기록이 아니라 뺀다.
  { key: 'mind', label: '휴식', defaultOn: false, feature: 'full_app', tables: [
    { name: 'app_mind_pauses', label: '잠깐 멈춤', ...ws },
    { name: 'app_mind_controls', label: '두 칸 적기', ...ws },
    { name: 'app_mind_moods', label: '하루 낱말', ...ws, order: 'day' },
    { name: 'app_mind_texts', label: '내 말 · 담은 말', ...ws },
  ] },
  { key: 'telegram', label: '텔레그램 정리', defaultOn: false, feature: 'telegram', tables: [
    { name: 'app_feed_items', label: '텔레그램 소식', ...ws, filter: { source: 'eq.telegram' } },
  ] },
  { key: 'calls', label: '통화 정리', defaultOn: false, feature: 'calls', tables: [
    { name: 'app_feed_items', label: '업무 통화', ...ws, filter: { source: 'eq.call' } },
    { name: 'app_call_personal', label: '개인 통화', ...ws },
  ] },
  { key: 'ledger', label: '원장 · 뉴스 밑줄 · 프로필', tables: [
    { name: 'app_ledger_records', label: '원장 기록', ...ws },
    { name: 'app_ledger_topics', label: '원장 주제', ...ws },
    { name: 'app_ledger_organizations', label: '원장 조직', ...ws },
    { name: 'app_ledger_sources', label: '원장 근거 자료', ...ws },
    { name: 'app_ledger_record_sources', label: '원장 기록-근거', ...ws },
    { name: 'app_ledger_links', label: '원장 연결', ...ws },
    // 2026-12-12 사용자 결정(Claude용 원장 Drive 사본 없앰): 원장 표 전부를 백업에 담는다. 아래는 옛 Drive 사본에만 있던 표와
    // 고친 이력·자동 기록 처리 기록. 모두 owner RLS 읽기(authenticated select)가 있는 표다(tests/record-backup-model.test.mjs가 빠짐을 본다).
    { name: 'app_ledger_record_changes', label: '원장 바뀐 이력', ...ws },
    { name: 'app_ledger_fix_requests', label: '원장 수정 요청', ...ws },
    { name: 'app_ledger_imports', label: '원장 가져오기', ...ws },
    { name: 'app_ledger_id_counters', label: '원장 번호표', ...ws, order: 'scope' },
    { name: 'app_ledger_candidates', label: '원장 옛 후보', ...ws },
    { name: 'app_ledger_audit', label: '원장 감사 기록', ...ws },
    { name: 'app_ledger_auto_runs', label: '원장 자동 기록 실행', ...ws },
    { name: 'app_ledger_auto_sources', label: '원장 자동 기록 처리 표시', ...ws, order: 'source_kind,source_id' },
    { name: 'app_ledger_task_outbox', label: '원장에서 할 일로 보낼 줄', ...ws },
    { name: 'app_news_highlights', label: '뉴스 밑줄', ...ws },
    { name: 'app_profiles', label: '프로필', by: 'user' },
  ] },
].map(c => Object.freeze({ ...c, tables: Object.freeze(c.tables.map(t => Object.freeze({ ...t, ...(t.filter ? { filter: Object.freeze({ ...t.filter }) } : {}) }))) })));
export const KINDS = Object.freeze(CATEGORIES.map(c => c.key));

// 이 작업공간이 받을 수 있는 종류: feature가 없는 종류 + 서버 허용 표에 그 기능이 있는 종류.
// features는 로그인 토큰으로 부른 app_my_features 답(배열). 못 읽었으면(null 등) 기능 종류는 모두 뺀다(안전 쪽).
export function availableCategories(features) {
  const on = Array.isArray(features) ? features.filter(f => typeof f === 'string') : [];
  return CATEGORIES.filter(c => !c.feature || on.includes(c.feature));
}

// 몸통 {kinds:[...]} 검사: 받을 수 있는 종류만(기본: 기능 없는 종류), 겹침 없이, 하나 이상. 다른 키가 있으면 거절.
export function parseKinds(body, allowed = availableCategories(null).map(c => c.key)) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (Object.keys(body).some(k => k !== 'kinds')) return null;
  const list = body.kinds;
  if (!Array.isArray(list) || !list.length || list.length > allowed.length) return null;
  if (!list.every(k => typeof k === 'string' && allowed.includes(k)) || new Set(list).size !== list.length) return null;
  return KINDS.filter(k => list.includes(k)); // 순서는 서버 순서
}

// PostgREST 읽기 주소(표 이름·조건은 이 파일 목록에서만 온다. 작업공간·사용자 id는 서버가 확인한 값).
export function tableQuery(table, { workspaceId, userId }, { limit, offset, count = false } = {}) {
  const q = new URLSearchParams();
  if (table.by === 'join') {
    q.set('select', count ? `id,${table.alias}:${table.parent}!${table.fk}!inner(workspace_id)` : `*,${table.alias}:${table.parent}!${table.fk}!inner(workspace_id)`);
    q.set(`${table.alias}.workspace_id`, `eq.${workspaceId}`);
  } else if (table.by === 'user') {
    q.set('select', count ? 'user_id' : '*');
    q.set('user_id', `eq.${userId}`);
  } else {
    q.set('select', count ? 'workspace_id' : '*');
    q.set('workspace_id', `eq.${workspaceId}`);
  }
  // 같은 표를 종류별로 나눠 담는 고정 조건(이 파일 목록의 값만, 예: app_feed_items source).
  for (const [col, cond] of Object.entries(table.filter || {})) q.set(col, cond);
  // V67(11/19 '백업하지 못했어요'): id 칸이 없는 표(기본 키가 workspace_id+날짜 등)는 id로 줄 세우면 PostgREST가 400을 줘
  // RECORD_READ_FAILED로 백업 전체가 실패했다. 그런 표는 목록의 order(기본 키의 나머지 칸)로 줄 세운다.
  if (!count) q.set('order', table.by === 'user' ? 'user_id.asc' : `${table.order || 'id'}.asc`);
  if (limit != null) q.set('limit', String(limit));
  if (offset != null) q.set('offset', String(offset));
  return `${table.name}?${q}`;
}
// join으로 붙인 부모 칸은 백업에 넣지 않는다.
// 이슈 #5561 [파일로 받기]: 화면이 본인 로그인으로 직접 읽을 표 목록(표 이름·조건·차례는 여기 한 곳 — 화면은 이 답에 쪽수만 붙인다).
// path: '/rest/v1/' 뒤 글자(limit·offset 없음). drop: 부모를 거쳐 읽는 표에서 빼고 담을 칸.
export const tablePlan = (table, who) => ({ name: table.name, label: table.label, path: tableQuery(table, who), ...(table.by === 'join' ? { drop: table.alias } : {}) });
export const cleanRow = (table, row) => {
  if (table.by !== 'join' || !row || typeof row !== 'object') return row;
  const { [table.alias]: _drop, ...rest } = row;
  return rest;
};

const html = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 읽기 쉬운 글: 표마다 제목, 행마다 '칸: 값' 줄(빈 칸은 뺌). 이 앱을 그만 써도 구글 문서로 그대로 열린다.
// S68-21: 첫 줄의 앱 이름(appName)은 handler가 정한다(_shared/brand-folders.mjs appNameFor). S69-42: 누구나 'WORK ON+'.
// 이미 만든 백업 문서는 다시 쓰지 않는다(새로 만드는 문서만).
export function readableHtml(category, tables, date, appName = APP_NAME) {
  const parts = [`<h1>${html(category.label)} — ${html(date)} 백업</h1><p>${html(appName)}에서 내 드라이브에 만든 백업입니다. 같은 내용의 표 파일(csv)이 같은 폴더에 있습니다.</p>`];
  for (const { table, rows } of tables) {
    parts.push(`<h2>${html(table.label)} (${rows.length}건)</h2>`);
    for (const r of rows) {
      const cells = Object.entries(r || {}).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length));
      parts.push(`<p>${cells.map(([k, v]) => `<b>${html(k)}</b>: ${html(cellText(v).slice(0, CELL_CHARS))}`).join('<br>')}</p><hr>`);
    }
  }
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>${parts.join('')}</body></html>`;
}

export const kstDate = now => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 요청 #3648 B3(2026-12-11 사용자 결정 '최근 4주만 남기고 앱이 만든 폴더만 휴지통으로'): 오늘(서울 날짜) 기준 KEEP_WEEKS주가 지난 날짜 폴더를 고른다.
// 남기는 것: 날짜가 (오늘 − 4주)보다 뒤인 폴더(매주면 오늘 것 포함 4개). 고르는 것: 그날이거나 그보다 앞선 폴더(개수가 아니라 날짜로 — 하루에 여러 번·며칠 연달아 백업해도
// 4주 안의 폴더는 지우지 않는다). 날짜 모양이 아니거나 오늘 날짜 모양이 이상하면 아무것도 고르지 않는다.
// 넘겨받는 폴더 목록은 handler가 '앱이 만든 날짜 폴더'(표식 kptu_backup=day, 내 소유, 백업 맨 위 폴더 안)로만 찾은 것이다.
export function foldersToTrash(folders, today, keep = KEEP_WEEKS) {
  if (!DATE_RE.test(today || '') || !Array.isArray(folders)) return [];
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(t)) return [];
  const cutoff = new Date(t - keep * 7 * 86400000).toISOString().slice(0, 10);
  return folders
    .filter(f => DATE_RE.test(f?.appProperties?.kptu_backup_date || '') && f.appProperties.kptu_backup_date <= cutoff)
    .sort((a, b) => a.appProperties.kptu_backup_date.localeCompare(b.appProperties.kptu_backup_date));
}
// 날짜 폴더 안이 모두 앱이 만든 백업 파일(표식 kptu_backup=file)이면 폴더째, 사람이 넣은 것(표식 없는 파일·폴더)이 있으면 앱 파일만 휴지통으로.
export function trashPlan(children) {
  const list = Array.isArray(children) ? children : [];
  const appMade = list.filter(c => c?.appProperties?.kptu_backup === 'file');
  return appMade.length === list.length ? { folder: true, files: [] } : { folder: false, files: appMade.map(c => c.id) };
}
// 앞선 시도가 실패로 끝나고 쉬는 중인가: 마지막 시도가 마지막 성공보다 뒤이고 AUTO_RETRY_DAYS가 안 지났을 때.
export function autoResting(triedAt, lastAt, now) {
  const tried = Date.parse(triedAt || ''), last = Date.parse(lastAt || '');
  return Number.isFinite(tried) && !(last >= tried) && now - tried < AUTO_RETRY_DAYS * 86400000;
}
// 자동 백업 차례: 켜져 있고, 마지막 성공이 없거나 7일 이상 지났을 때.
export function autoDue(auto, lastAt, now) {
  if (auto !== true) return false;
  const at = Date.parse(lastAt || '');
  return !Number.isFinite(at) || now - at >= AUTO_EVERY_DAYS * 86400000;
}
