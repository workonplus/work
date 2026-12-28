// SET-보기선택서버저장 (2026-10-23 사용자 원칙: 웹의 모든 저장은 서버 저장, 한 기기에만 남는 저장 금지).
// 화면 선택 — 테마·왼쪽 메뉴 접힘·달력 보기·홈 빠른 입력 모드·노트 폴더·화면 분할 비율·수집 알림 숨김 날짜 — 의
// 유일한 저장소다. 저장 위치는 내 프로필 행의 view_prefs 칸(app_profiles, migration 20261023180000)이고, 자료실 보기(library-view-pref.js)·
// 자주 가는 링크·분류 목록과 같은 방식으로 기존 owner RLS를 지나 내 행만 읽고 쓴다. 새 표·새 함수·권한 변경 없음.
//
// 흐름
// - 읽기: 업무공간 소유자 확인 직후 loader가 한 번 load()하고, 앱 화면 공개(kptu-shell-ready) 전에 기다려 테마를 적용한다
//   (app/ARCHITECTURE.md 시작 순서). 끝나면 kptu:view-prefs-ready 알림을 보내 먼저 불러온 셸(왼쪽 메뉴)이 한 번 맞춘다. 늦게 도착한 값으로 화면을 다시 덮지 않는다. 읽기가 실패·지연되면 이번 접속은 기본값이다.
// - 옮기기: 처음 읽을 때 이 기기에 옛 값이 있고 서버에 같은 칸이 없으면 그 값을 쓰고(화면은 사용자가 고른 대로) 서버에 한 번 올린 뒤
//   기기 값을 지운다. 서버에 이미 값이 있으면 서버가 이기고 기기 값은 지운다. 서버를 못 읽으면 기기 값은 그대로 두어 다음에 다시 옮긴다.
//   옛 키 읽기·지우기는 이 파일 LEGACY 목록에만 있다(옮기기가 끝나면 이 목록과 감사 허용 줄을 지운다).
// - 쓰기: 바꾼 칸만 0.4초 모아 한 번에 보낸다(빠르게 여러 번 바꿔도 요청 하나). 보내기 직전에 서버 값을 다시 읽어 다른 기기에서
//   바꾼 다른 칸을 덮지 않게 합친다. 실패해도 화면은 그대로이고 한 번 더 시도한 뒤 다음 변경 때 다시 시도한다.
// - 칸이 아직 없는 서버(적용 전)는 읽기·쓰기가 400이라 기본값으로 동작하고 기기 값은 건드리지 않는다.
//   report_view(사업 보고 보기)는 DB 검사가 새로 허용하는 칸이라 그 적용 전에는 쓰기가 400(검사 위반)이고 같은 방식으로 기억만 건너뛴다.
// - 거절 알림(UI-화면색10): set(..., {rejectable:true})로 바꾼 칸을 서버 검사가 거절하면(읽기는 되는데 쓰기만 400 — 새 색 6가지를 DB가 아직 모를 때)
//   칸마다 따로 다시 보내 다른 칸이 같이 거절되지 않게 하고(앱 점검 03: rejectable이 아닌 칸도 — 한 칸이 거절돼도 그 접속의 뒤 변경은 계속 저장된다), 거절된 칸만 서버 값으로 되돌린 뒤 kptu:view-prefs-rejected 알림({paths})을 보낸다. 화면은 원래 값으로 돌아가고 안내한다.
// 화면 색 허용 목록은 여기 한 곳이다(UI-화면색10, 2026-10-27 재정리로 열 가지: 수수한 다섯 → 산뜻한 다섯 차례). 고르는 창·저장 확인·시험이 이 목록을 읽는다. DB 검사(app_profiles_view_prefs_check)와 같은 값이어야 한다.
// 빠진 색(terracotta·sand·mugwort·rose·mustard) 이름이 서버에 남아 있으면 parsePrefs가 그 칸만 버려 기본(ink, 먹)으로 보이고, 다른 칸을 저장할 때 다시 쓰지 않는다.
import {PICK_TONE_IDS} from './pick-tone-model.mjs';
import {noteOpenOk} from './note-open-model.mjs';
import {gripsOffOk} from './ed-grips-model.mjs';
import {compactPrefs} from './view-prefs-size.mjs';
import {seoulDateKey} from './meeting-time.js';
import {forgetSeenOk} from './forget-seen-model.mjs';
import {dayPlanOk} from './day-plan-model.mjs';
// THEME-흙빛·탭색(사용자 2026-11-30): 고르는 창 차례 그대로. 뺀 이름(lavender·sky·mint·coral·lemon·red)은 parsePrefs가 버려 기본(먹)으로 보이고 다음 저장 때 서버 값이 바뀐다.
export const THEMES = Object.freeze(['olive', 'khaki', 'army', 'beige', 'sage', 'mocha', 'navy', 'ink', 'teal']);
export const DEFAULT_THEME = 'ink'; // S67-64: 기본 색은 먹(사용자 2026-11-21)
export const CALENDAR_VIEWS = Object.freeze(['list', 'week', 'month']);
export const QUICK_MODES = Object.freeze(['update', 'task']);
// UI-작은결정묶음 ④(사용자 10/27): 칸 폭은 화면마다 따로 — 텔레그램·통화·참고 묶음·사업 보고 3단이 다른 화면 값을 같이 쓰지 않는다
// (migration 20261029010000_profile_view_prefs_split_screens. 적용 전에는 새 이름 쓰기가 400이라 이 화면은 그 DB 적용 뒤 merge).
// UI-칸폭끌기전수(요청함 10/30 10:29): 사진 폴더·아스날·노트 폴더·노트 보드 넷을 더함(migration 20261031030000_profile_view_prefs_split_more).
// 적용 전에는 새 이름 쓰기가 400이라 칸 폭은 rejectable로 보내 그 칸만 되돌린다(다른 화면 기억은 그대로 저장, 새로고침하면 기본 폭).
export const SPLIT_SCREENS = Object.freeze(['tasks', 'projects', 'team', 'reports', 'telegram', 'calls', 'refs', 'reports3', 'photos', 'arsenal', 'notes', 'noteboard', 'now', 'files', 'library', 'reading', 'brief', 'plants', 'wardrobe']);
// 생활 두 칸(식물·옷장) 폭 저장: plants·wardrobe(migration 20261221150000_profile_view_prefs_split_life). 적용 전에는 쓰기가 400이라 rejectable로 그 칸만 되돌린다.
// S70-58 READ-두칸보기: 저장한 글 목록 | 글 칸 비율 reading(migration 20261126063000_profile_view_prefs_reading_split). 적용 전에는 쓰기가 400이라 rejectable로 그 칸만 되돌린다.
// S70-84 BRIEF-두칸폴더: 브리핑 룸 목록 | 브리핑 칸 비율 brief(migration 20261126120000_profile_view_prefs_brief_room). 적용 전에는 같은 방식으로 그 칸만 되돌린다.
const LEGACY_SPLIT_SCREENS = ['tasks', 'projects', 'team', 'reports']; // 옛 기기 저장 키가 있던 화면(새 이름은 기기에 쓴 적 없음)
export const REPORT_VIEWS = Object.freeze(['list', 'calendar', 'photo']); // 사업 보고 [목록|달력|사진] (ACT-사진 6단계). 일정 탭 calendar_view와 다른 칸
// MENU-HOME-편집: menu_layout = {bar, rest} (하단바 칸·그 밖 메뉴의 순서, 항목 이름 목록), home_cards = 홈에 보이는 칸의 이름 순서. 항목 이름의 뜻(어느 메뉴·어느 칸인지)은
// menu-model.mjs·home-cards-model.mjs가 맡고, 여기서는 DB 검사(app_profiles_view_prefs_check)와 같은 모양만 본다.
// OD-사진크기: photo_cols(폰 사진 격자 한 줄 칸 수 2·3·4·6)·photo_cols_wide(넓은 화면 6·8·10). 단계의 뜻은 photo-grid-size.js, 모양은 DB 검사(migration 20261028090000)와 같다.
export const PHOTO_COLS = Object.freeze([2, 3, 4, 6]), PHOTO_COLS_WIDE = Object.freeze([6, 8, 10]);
export const DIARY_VIEWS = Object.freeze(['calendar', 'list']); // 일기 [달력|목록] (JOURNAL-일기목록, migration 20261028100000). 적용 전에는 쓰기가 400이라 달력 그대로
// PHOTO-사진메뉴 2차: photo_view = 사진 메뉴 거르기·칸 수 {filter: all|star|video|shot, cols: 3~12}(둘 다 선택, 사용자 결정 6 — 일기 photo_cols와 따로). migration 20261028220000
// PHOTO-더하기 P4b: 'alike'(비슷한 사진) — migration 20261227120000(적용 전에는 그 값 쓰기가 400이라 rejectable로 그 칸만 되돌린다).
export const PHOTO_VIEW_FILTERS = Object.freeze(['all', 'star', 'video', 'shot', 'alike']);
// PHOTO-연속묶기: photo_view.burst = 연속 사진 묶어 보기 켜기·끄기(boolean, 없으면 켜짐). migration 20261205030000(적용 전에는 끄기 쓰기가 400이라 rejectable로 되돌리고 알린다).
// PHOTO-정렬: photo_view.sort = 사진·폴더·앨범 정렬 기준(없으면 찍은 날 최근 먼저). migration 20261030150000. 뜻은 photos-model.mjs SORTS. 적용 전에는 쓰기가 400이라 rejectable로 되돌리고 알린다.
export const PHOTO_VIEW_SORTS = Object.freeze(['taken_desc', 'taken_asc', 'uploaded_desc', 'name_asc', 'size_desc', 'duration_desc']);
// OD-연결아이콘: diary_onedrive = 일기에서 원드라이브 사진 보이기(참·거짓, 기본 참). migration 20261028150000. 적용 전에는 쓰기가 400이라 이번 접속만 기억
// FEAT-1029묶음 ③: quiet_weeks = '연락 없는 조직'(조직 관리 목록 맨 아래) 기준 주 수(정수 0=끔, 1~12주, 없으면 3주). 뜻은 org-quiet-model.mjs, 모양은 DB 검사(migration 20261029103000)와 같다.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 이 칸만 되돌리고 알린다(기본 3주 그대로).
// NOTE-보기3가지: note_view = 노트 화면 [폴더|목록|포스트잇] 중 마지막에 고른 보기(없으면 폴더). migration 20261029183000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억
export const NOTE_VIEWS = Object.freeze(['folder', 'list', 'board']);
// FOLDER-순서·색 ②(S49-38): note_sort = 노트 목록 정렬 기준 'changed'(고친 날, 기본) | 'manual'(내가 정한 순서, 이때만 끌기). migration 20261104201000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억하고 알린다.
export const NOTE_SORT_VALUES = Object.freeze(['changed', 'manual']);
// NOTE-보드여러개: note_boards = 포스트잇 보드 목록 [{id, name}](12개까지, id 'b'+소문자 영문·숫자 6~12자, 이름 1~20자), note_board = 마지막에 연 보드('all' 또는 보드 id).
// migration 20261030091000. 뜻(만들기·이름·순서)은 note-boards-model.mjs, 모양은 DB 검사와 같다. 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다.
// PHOTO-스와이프안내: photo_hint = 사진 크게 보기 손동작 안내를 본 횟수(정수 0~9, 처음 3번만 보임 — 뜻은 photo-viewer-model.mjs). migration 20261030190000.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 이 칸만 되돌린다(안내가 매번 보일 뿐, 알림 없음).
// PHOTO-출처 ①: photo_sources = 사진 메뉴 출처 켜기/끄기 {onedrive, gdrive, phone}(셋 다 선택, 참·거짓). migration 20261030230000. 뜻은 photo-sources-model.mjs.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(출처는 기본 — 원드라이브·폰 사진 켜짐).
export const PHOTO_SOURCE_NAMES = Object.freeze(['onedrive', 'gdrive', 'phone']);
// DESK-현황표: org_tab = 담당조직 상세 소탭 [기록|현황 표] 중 마지막에 고른 것('log'·'table', 없으면 기록). migration 20261030233000.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const ORG_TABS = Object.freeze(['log', 'table']);
// TG-방별보기: tg_view = 텔레그램 소식 [날짜별|방별] 중 마지막에 고른 보기('day'·'room', 없으면 날짜별). migration 20261031010000.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const TG_VIEWS = Object.freeze(['day', 'room']);
// PHOTO-기기별출처+연월이동(S49-5): photo_sources_phone / photo_sources_pc = 폰 앱 / 그 밖 기기의 사진 출처 켜기·끄기(photo_sources와 같은 모양, 옛 photo_sources는 더는 읽지 않음),
// photo_level = 사진 보기 단계 'year'·'month'·'day'(없으면 일). migration 20261103190000. 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(출처는 기본값, 보기 단계는 이번 접속만).
// REPORT-기간고르기(S49-11): report_period = 사업 보고 목록 기간 보기 {mode:'all'|'week'|'range', from?, to?}. range일 때만 from·to(YYYY-MM-DD, from<=to). 주간 보기(week)는 저장하지 않고 비운다(기본). migration 20261103200000.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다.
// FILES-출처켜고끄기(S49-21) + 기기마다 따로(S49-26, 사용자 결정 H-8): files_sources = [파일] 위 줄 출처 아이콘 켜기/끄기를 기기 종류별로
// {app?: {od?, gd?}, phone?: {...}, pc?: {...}}(app = 폰 앱, phone = 폰 브라우저, pc = 그 밖; 칸마다 참·거짓, 없으면 둘 다 켜짐). migration 20261104090000. 뜻은 files-sources-model.mjs.
// 쓰기는 'files_sources.<기기>' 한 칸씩(split_ratio처럼): 보내기 직전 서버 값과 합쳐 다른 기기 칸을 덮지 않는다.
// 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(이번 접속만 기억).
// FILES-통합 2-① 복사(S49-27): files_dest_recent = [파일] 받을 곳 창 위 '최근 보낸 곳' 칩, 배열 3개까지 [{source:'od'|'gd', id: 폴더 id(''= 맨 위), name: 1~40자}]
// (모든 기기 같게). migration 20261104130000. 뜻·계산은 files-model.mjs(pushRecentDest). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const FILES_DEST_RECENT_MAX = 3;
const filesDestOk = d => !!d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).length === 3 && ['source', 'id', 'name'].every(k => k in d)
  && (d.source === 'od' || d.source === 'gd') && typeof d.id === 'string' && /^[A-Za-z0-9!_.-]{0,120}$/.test(d.id)
  && typeof d.name === 'string' && d.name.length > 0 && [...d.name].length <= 40 && !/[\p{Cc}]/u.test(d.name);
export const FILES_SOURCE_NAMES = Object.freeze(['od', 'gd']);
export const FILES_SORT_KEYS = Object.freeze(['name', 'modified', 'size', 'kind']); // files_sort.key (DB 검사와 같음)
export const NOTE_LIST_SORT_KEYS = Object.freeze(['title', 'folder', 'changed', 'created', 'clip', 'memo', 'chars']); // note_list_sort.key (DB 검사와 같음)
export const NOTE_COLS = Object.freeze(['folder', 'tags', 'day', 'made', 'clip', 'memo', 'chars', 'pub']); // note_cols 칸 이름(DB 검사와 같음, 이 차례로 보인다)
export const FILES_SOURCE_DEVICES = Object.freeze(['app', 'phone', 'pc']);
const filesFlagsOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(name => FILES_SOURCE_NAMES.includes(name) && typeof v[name] === 'boolean');
// FILES-통합 2-③ 두 칸(S49-30, 사용자 결정 H-2): files_two = [파일] 위 줄 [두 칸] 켬을 기기 종류별(app·phone·pc, files_sources와 같은 모양)로,
// 기기 칸 안은 화면 폭 종류마다 참·거짓 {fold?: 폴드 펼침 761~1199, wide?: PC 1200~}(없으면 폴드 = 두 칸, PC = 한 칸). migration 20261104190000. 뜻은 files-panes-model.mjs.
// 쓰기는 'files_two.<기기>' 한 칸씩(files_sources처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(이번 접속만 기억).
export const FILES_TWO_LAYOUTS = Object.freeze(['fold', 'wide', 'narrow']); // narrow = 폰 위·아래 두 칸(S51-20 ②, migration 20261106200000)
const filesTwoOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(name => FILES_TWO_LAYOUTS.includes(name) && typeof v[name] === 'boolean');
// 기기 칸 객체(files_sources·files_two): 이름 → 기기 칸 하나의 모양 검사.
// S49-48 PHOTO-연월보기: photo_zoom = [사진] 탭 보기 단계를 기기 종류별로 {app?, phone?, pc?: 'year'|'month'|'day'}(없으면 일). migration 20261104221000. 뜻은 photo-zoom-model.mjs.
// 쓰기는 'photo_zoom.<기기>' 한 칸씩. 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(이번 접속만 기억).
const photoZoomOk = v => PHOTO_LEVELS.includes(v);
// MULTI-노조사용자 ②-3(D5, S50-13): 담당조직 묶음·순서와 보고 캘린더 이름은 사람마다 따로(migration 20261105131500, 사용자 값은 그 migration이 옮김).
// org_order = {groups: [{name: 묶음 이름 1~20자, orgs: [조직 이름 1~60자, 1~40개]}, 12개까지], hidden: [고르기에서 뺄 조직 이름, 40개까지]} — 둘 다 있어야 한다.
// report_calendar = 주간 정리 '주요 일정'의 업무 캘린더 이름(1~60자). 없으면 모든 캘린더를 업무로 본다(S71-34).
// 뜻은 organization-order.js(묶음·순서)·report-calendar.mjs(캘린더). 묶음·순서는 조직 보고 화면, 캘린더는 화면에서 고치지 않는다(이미 저장된 값만, 바꿀 때는 SQL). 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다.
export const ORG_GROUPS_MAX = 12, ORG_GROUP_ORGS_MAX = 40, ORG_HIDDEN_MAX = 40;
const textOk = (v, max) => typeof v === 'string' && v.length > 0 && [...v].length <= max && !/[\p{Cc}]/u.test(v);
export const orgNameOk = v => textOk(v, 60), orgGroupNameOk = v => textOk(v, 20), reportCalendarOk = v => textOk(v, 60);
const orgOrderOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 2 && Array.isArray(v.groups) && Array.isArray(v.hidden)
  && v.groups.length <= ORG_GROUPS_MAX && v.hidden.length <= ORG_HIDDEN_MAX && v.hidden.every(orgNameOk)
  && v.groups.every(g => !!g && typeof g === 'object' && !Array.isArray(g) && Object.keys(g).length === 2 && orgGroupNameOk(g.name)
    && Array.isArray(g.orgs) && g.orgs.length >= 1 && g.orgs.length <= ORG_GROUP_ORGS_MAX && g.orgs.every(orgNameOk));

// S51-20 FILES-폰보기끌기 ①: files_look = [파일] 목록 보기 크기를 기기 종류별(app·phone·pc)로, 기기 칸 안은 화면 폭 종류마다
// {narrow?: 폰 한 칸, fold?: 폴드 펼침, wide?: PC}: 'list'|'grid'|'big'(없으면 목록). migration 20261106200000. 뜻은 files-look-model.mjs.
// 쓰기는 'files_look.<기기>' 한 칸씩(files_two처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌린다(이번 접속만 기억).
export const FILES_LOOK_LAYOUTS = Object.freeze(['narrow', 'fold', 'wide']), FILES_LOOK_VALUES = Object.freeze(['list', 'grid', 'big']);
const filesLookOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(name => FILES_LOOK_LAYOUTS.includes(name) && FILES_LOOK_VALUES.includes(v[name]));
// S52-07 FILES-칸출처고르기: files_panes = [파일] 두 칸 각각 고른 출처를 기기 종류별(app·phone·pc)로 [첫 칸(왼쪽·위), 둘째 칸(오른쪽·아래)].
// 출처는 'od'·'gd'·'ph'·'pc'(files-model.mjs SOURCE_NAME). migration 20261107110000. 뜻은 files-panes-model.mjs.
// 쓰기는 'files_panes.<기기>' 한 칸씩(files_two처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌린다(칸은 그 자리에서만 바뀜, 기기 저장 없음).
export const FILES_PANE_SOURCES = Object.freeze(['od', 'gd', 'ph', 'pc']);
const filesPanesOk = v => Array.isArray(v) && v.length === 2 && v.every(s => FILES_PANE_SOURCES.includes(s));
// S52-14 FILES-상자접힘기억: box_shut = [파일]·사진 [폴더]의 접은 저장소 상자를 기기 종류별(app·phone·pc)로 {files?, photos?: [접은 저장소, 4개까지]}.
// 저장소는 'od'·'gd'·'ph'·'pc'(사진의 onedrive·gdrive·phone은 box-fold.js가 바꿔 넣는다). 안쪽 폴더 펼침은 넣지 않는다(상자만). migration 20261107130000. 뜻은 box-fold.js.
// 쓰기는 'box_shut.<기기>' 한 칸씩(files_panes처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 접힌다(기기 저장 없음).
export const BOX_SHUT_SCREENS = Object.freeze(['files', 'photos']);
const boxShutOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(name => BOX_SHUT_SCREENS.includes(name)
  && Array.isArray(v[name]) && v[name].length <= FILES_PANE_SOURCES.length && new Set(v[name]).size === v[name].length && v[name].every(s => FILES_PANE_SOURCES.includes(s)));
// S52-41 FILES-두칸나무접기: files_tree = [파일] 두 칸 보기에서 왼쪽 나무를 열어 두었나, 기기 종류별(app·phone·pc)로 {fold?, wide?: 참·거짓}(없으면 접힘).
// FILES-폴더고정: files_pins = 고정한 폴더 'od:<id>'·'gd:<id>' 글자 배열 12개까지(모든 기기 같게, 이름·내 PC 경로 없음). migration 20261108030000.
// 쓰기는 'files_tree.<기기>' 한 칸씩·files_pins 통째로. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(기기 저장 없음).
export const FILES_TREE_LAYOUTS = Object.freeze(['fold', 'wide']);
const filesTreeOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(name => FILES_TREE_LAYOUTS.includes(name) && typeof v[name] === 'boolean');
export const FILES_PINS_MAX = 12;
export const FILES_PIN_RE = /^(od|gd):[^\p{Cc}]{1,200}$/u;
// S52-44 ② FILES-관리자마무리: files_last = [파일] 칸마다 마지막으로 보던 폴더 [{od?, gd?}, {od?, gd?}](칸 차례 0 = 첫 칸·한 칸 보기, 1 = 둘째 칸),
// 값은 그 저장소 폴더 id 글자(1~200자, 이름·이 폰·내 PC 경로 없음, 모든 기기 같게). migration 20261108060000. 뜻은 files-last-model.mjs.
// 쓰기는 files_last 통째로(files_pins처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(기기 저장 없음).
export const FILES_LAST_PANES = 2;
export const FILES_LAST_ID_RE = /^[^\p{Cc}]{1,200}$/u;
const filesLastOk = v => Array.isArray(v) && v.length <= FILES_LAST_PANES && v.every(o => !!o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).every(k => FILES_SOURCE_NAMES.includes(k) && typeof o[k] === 'string' && FILES_LAST_ID_RE.test(o[k])));
// S53-16 WEEKLY-분류이름바뀜: category_roles = 환류에 쓰는 분류 표식 {역할: 분류 이름}(역할 소문자 영문 1~30자, 8개까지, 이름 1~20자 — 분류 이름 한도와 같음).
// 분류 이름을 바꿔도 표식을 새 이름으로 고쳐 주간보고 바탕 찾기가 끊기지 않게 한다. migration 20261108080000. 뜻은 document-categories.js(categoryRoleOf 등).
// 쓰기는 category_roles 통째로. 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌린다(그동안 바탕은 알려진 분류 이름으로 찾는다).
// LIB-두칸보기(S55-10 DB PR 2238, S55-11 화면): library_two = 자료실 [▥ 두 칸] 켬(참·거짓, 없으면 켬). split_ratio.library = 두 칸 경계 비율. migration 20261109193000.
// ORG-줄순서(요청함 11/09): org_row_order = 조직 보고 표 줄 순서 'asc'(오래된 것 위, 기본)·'desc'(최신 위). migration 20261109150000. 뜻은 record-window-model.mjs(rowOrder).
// 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌린다(표는 지금처럼 오래된 것 위로, 기기 저장 없음). 'asc'는 기본이라 칸을 지운다.
export const ORG_ROW_ORDERS = Object.freeze(['asc', 'desc']);
export const CATEGORY_ROLES_MAX = 8;
const categoryRolesOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= CATEGORY_ROLES_MAX
  && Object.keys(v).every(k => /^[a-z][a-z0-9_]{0,29}$/.test(k) && textOk(v[k], 20));
// S56-13 BIZ-주간보고접힘기억(요청함 11/10 10:00 '기기별로 기억'): biz_week_open = 사업 보고 위 '이번 주 주간보고' 칸을 손으로 펼쳤나(참)·접었나(거짓), 기기 종류별(app·phone·pc).
// 보고 내용·주 날짜는 넣지 않는다. migration 20261110170000. 뜻은 biz-week-fold.js. 쓰기는 'biz_week_open.<기기>' 한 칸씩(box_shut처럼). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다.
const bizWeekOpenOk = v => typeof v === 'boolean';
const DEVICE_KEYS = Object.freeze({files_sources: filesFlagsOk, files_two: filesTwoOk, photo_zoom: photoZoomOk, files_look: filesLookOk, files_panes: filesPanesOk, box_shut: boxShutOk, files_tree: filesTreeOk, biz_week_open: bizWeekOpenOk});
export const REPORT_PERIOD_MODES = Object.freeze(['all', 'week', 'range']);
export const PHOTO_LEVELS = Object.freeze(['year', 'month', 'day']);
export const NOTE_BOARDS_MAX = 12;
// PHOTO-폴더스위치: phone_folders_off = 사진 [폴더]에서 끈 폰 폴더(안드로이드 사진첩 relative_path) 글자 배열, 80개까지·칸마다 0~255자·제어문자 없음.
// migration 20261031060000. 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(스위치가 켜짐으로 돌아감).
export const PHONE_FOLDERS_OFF_MAX = 80;
// PHOTO-위쪽두줄앨범보기: album_view = 사진 [앨범] 탭 보기 크기 세 단계 'card'(큰 칸)·'thumb'(작은 그림 + 이름·장수·기간)·'line'(글자만 한 줄), 없으면 큰 칸.
// migration 20261031235000. 뜻·단계 순서는 photos-model.mjs ALBUM_VIEWS. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const ALBUM_VIEWS = Object.freeze(['card', 'thumb', 'line']);
// OUTSIDE-글상세·관심환류 ③: now_tab = 옛 마지막 탭(migration 20261102141000). 이제 쓰지 않고 읽기만 한다(아래 news_tab). split_ratio.now = 목록 | 상세 칸 비율.
export const NOW_TABS = Object.freeze(['outside', 'news', 'saved', 'search']);
// S51-8 NEWS-전면개편 P4b: news_tab = News 메뉴의 마지막 탭(전체·사회운동·언론·보관), news_font = 상세 원문 글자 크기 세 단계(migration 20261106080000).
// 옛 now_tab은 news_tab이 없을 때 한 번 읽어 옮기기만 한다(now-model.mjs startTab). 서버의 옛 값은 지우지 않는다(데이터 보존, S51-17 P5 확인).
export const NEWS_TABS = Object.freeze(['all', 'movement', 'media', 'archive']);
// S68-33 READ-글자크기: news_font는 읽을 거리 글 보기와 함께 쓰는 본문 글자 크기 다섯 단계(xl·xxl은 migration 20261123010000). 뜻은 text-size-model.mjs.
// 적용 전에는 xl·xxl 쓰기가 400이라 rejectable로 보내고 화면(text-size.js)이 이번 접속만 기억한다.
export const NEWS_FONTS = Object.freeze(['s', 'm', 'l', 'xl', 'xxl']);
export const REC_SIZES_SAVED = Object.freeze([10, 12, 20]); // rec_size 서버 값(기본 15는 저장하지 않는다 — 칸을 지움)
export const ROW_SIZES_SAVED = Object.freeze(['s', 'l', 'xl']); // row_size 서버 값(보통 m은 저장하지 않는다, DB 검사와 같음)
// S61-16 NOTE-내용확대축소: note_zoom = 노트 보기에서 글·HTML 첨부 내용만 키우고 줄이는 배율(%) 하나(모든 기기·모든 노트 같음, 없으면 100).
// migration 20261113110000. 적용 전에는 쓰기가 400이라 rejectable로 보내고 화면(note-zoom.js)이 이번 접속만 기억한다(알림 없음).
export const NOTE_ZOOMS = Object.freeze([80, 90, 100, 110, 125, 150]);
// PRIVACY-백업안내(S66-01): record_backup = {auto: 매주 자동 백업 켬, intro: 첫 안내를 이미 보여 줌}(둘 다 참·거짓, 선택). 모양은 DB 검사(migration 20261118100000)와 같다.
// 적용 전에는 쓰기가 400이라 rejectable로 이번 접속만 기억(자동 백업 꺼짐으로 보임). 주인은 record-backup.js 하나다.
// UI-앱안알림(S48-19): link_hidden_on = 맨 위 알림 줄 '연결 끊김' ✕를 누른 서울 날짜(오늘 하루 숨김, collect_hidden_on과 같은 모양).
// migration 20261102170000. 적용 전에는 쓰기가 400이라 rejectable로 보내 그 칸만 되돌린다(알림 없음, 이 탭에서는 닫힌 채).
// S48-21 쓰기 창 서식 줄: ed_more = 편집기 서식 줄 [⌄] 아래 줄을 펼쳐 둔 채인가(참·거짓, 없으면 접힘). 모든 편집기·기기가 같은 값.
// migration 20261102190000. 적용 전에는 쓰기가 400이라 rejectable로 보내 그 칸만 되돌린다(이번 접속만 기억, 알림 없음).
// S48-31 새 폰 폴더는 꺼진 채: phone_folders_known = 이미 본(보이는) 폰 폴더 경로의 지문(소문자 16진수 8자) 배열, 120개까지. 경로 원문은 담지 않는다.
// migration 20261102213000. 뜻·계산은 phone-folders-model.mjs(phoneFolderKey·reconcilePhoneFolders). 적용 전에는 쓰기가 400이라 rejectable로 보내 그 칸만 되돌린다(알림 없음, 새 폴더는 지금처럼 켜진 채).
export const PHONE_FOLDERS_KNOWN_MAX = 120;
// PHOTO-빈폰폴더(요청 4195): phone_folders_new = 사진 화면에서 만든, 사진을 아직 넣지 않은 폰 폴더 경로('Pictures/여행/') 배열 1~20개 — 'DCIM/'·'Pictures/' 아래, 끝 '/', 제어문자 없음.
// migration 20261212145000. 뜻·계산은 phone-folders-model.mjs(parsePhoneNew·phoneNewPrune). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const PHONE_FOLDERS_NEW_MAX = 20;
// S49-4 FILES-칸폭: col_widths = 표 칸 폭(px) {화면: {칸: 40~800 숫자}}. 지금은 files(path·day·size·kind)뿐이고, 화면 이름·칸 이름은 소문자 영문·숫자·_ 1~20자.
// split_ratio.files = [파일] 왼쪽 폴더 나무 | 오른쪽 목록 칸 비율. migration 20261103160000_profile_view_prefs_files_cols. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음).
export const COL_NAME_RE = /^[a-z][a-z0-9_]{0,19}$/;
export const COL_WIDTH_MIN = 40, COL_WIDTH_MAX = 800;
const colWidthsOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every(k => COL_NAME_RE.test(k) && typeof v[k] === 'number' && Number.isFinite(v[k]) && v[k] >= COL_WIDTH_MIN && v[k] <= COL_WIDTH_MAX);
const NOTE_BOARD_ID_RE = /^b[0-9a-z]{6,12}$/;
// 보드 바탕색 이름(note-boards-model.mjs BOARD_BGS와 같음 — tests/note-board-bg.test.mjs가 둘과 DB 검사를 맞춘다).
export const NOTE_BOARD_BGS = Object.freeze(['sand', 'sage', 'sky', 'lilac', 'peach', 'mint', 'rose', 'gray']);
const noteBoardName = v => typeof v === 'string' && v.length > 0 && [...v].length <= 20 && !/[\p{Cc}]/u.test(v);
export const KEYS = Object.freeze(['theme', 'nav_collapsed', 'calendar_view', 'home_quick_mode', 'note_folder', 'split_ratio', 'collect_hidden_on', 'report_view', 'menu_layout', 'home_cards', 'photo_cols', 'photo_cols_wide', 'diary_view', 'diary_onedrive', 'photo_view', 'quiet_weeks', 'note_view', 'note_boards', 'note_board', 'photo_hint', 'photo_sources', 'org_tab', 'tg_view', 'phone_folders_off', 'album_view', 'link_hidden_on', 'ed_more', 'phone_folders_known', 'now_tab', 'photo_sources_phone', 'photo_sources_pc', 'photo_level', 'col_widths', 'report_period', 'files_sources', 'files_dest_recent', 'files_two', 'note_sort', 'photo_zoom', 'org_order', 'report_calendar', 'news_tab', 'news_font', 'files_look', 'recent_folded', 'files_panes', 'box_shut', 'files_tree', 'files_pins', 'files_last', 'category_roles', 'org_row_order', 'library_two', 'biz_week_open', 'note_zoom', 'record_backup', 'home_off', 'drive_import_folder', 'files_sort', 'note_blocks', 'row_size', 'note_list_sort', 'note_cols', 'files_prev_shut', 'brief_sort', 'note_board_bg', 'share_folder', 'pick_tone', 'note_open', 'split_shut', 'rec_size', 'forget_shut', 'phone_folders_new', 'resurface', 'voice_dest', 'voice_auto', 'ed_grips_off', 'upcoming_done', 'forget_seen', 'day_plan', 'app_icon']);
export const APP_ICON_FACES = Object.freeze(['00', '01', '02', '03', '04', '05', '06']), APP_ICON_BGS = Object.freeze(['own', 'ink', 'green', 'khaki', 'ochre', 'chestnut']); // DB 검사와 같음
const appIconOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 2 && APP_ICON_FACES.includes(v.face) && APP_ICON_BGS.includes(v.bg);
export const VOICE_DESTS_SAVED = Object.freeze(['note', 'work']); // voice_dest 서버 값(기본 일기 'diary'는 저장하지 않는다, DB 검사와 같음)
export const ID_RE = /^[a-z][a-z0-9_-]{0,29}$/;
// S51-22 '최근' 상자 접기: recent_folded = 접은 화면 이름 배열(4개까지, 값은 아래 셋). migration 20261106233000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 접힌다(알림 없음).
export const FORGET_GROUPS = Object.freeze(['work', 'family']); // 잊지 말기 두 묶음 이름(forget-list.js)
export const RECENT_FOLD_SCREENS = Object.freeze(['files', 'notes', 'library']);
export const MENU_BAR_MAX = 6, MENU_REST_MAX = 24, HOME_CARDS_MAX = 24, HOME_OFF_MAX = 12;
const idList = (value, max) => Array.isArray(value) && value.length <= max && value.every(id => typeof id === 'string' && ID_RE.test(id));
const FOLDER_RE = /^(all|none|f:[^\p{Cc}]{1,20})$/u;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DRIVE_FOLDER_RE = /^[A-Za-z0-9_-]{10,200}$/;
const RESURFACE_KEY_RE = /^[0-9a-z]{8}$/;
const resurfaceKeys = v => Array.isArray(v) && v.length >= 1 && v.length <= 30 && v.every(k => typeof k === 'string' && RESURFACE_KEY_RE.test(k));
const resurfaceOk = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length >= 1 && Object.keys(v).every(k => k === 'seen' || k === 'skip')
  && (!('skip' in v) || resurfaceKeys(v.skip))
  && (!('seen' in v) || (!!v.seen && typeof v.seen === 'object' && !Array.isArray(v.seen) && Object.keys(v.seen).length >= 1 && Object.keys(v.seen).length <= 15
    && Object.entries(v.seen).every(([day, keys]) => DATE_RE.test(day) && resurfaceKeys(keys))));
// FW112(요청 4411 ④-a 뒤처리): 잊지 말기 '다가오는 것' [준비됨]·[알림 끄기] 표시 열쇠 '<d|o>:<일정 id 해시 8자>:<날짜>'(forget-upcoming-model.mjs, DB 검사와 같음).
export const UPCOMING_DONE_MAX = 20;
const UPCOMING_DONE_RE = /^[do]:[0-9a-z]{8}:\d{4}-\d{2}-\d{2}$/;
const upcomingDoneOk = v => Array.isArray(v) && v.length >= 1 && v.length <= UPCOMING_DONE_MAX && v.every(k => typeof k === 'string' && UPCOMING_DONE_RE.test(k));
const ratioOk = v => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1;

// 칸 하나의 값이 맞는 모양인가(DB 검사와 같은 규칙).
export function validValue(key, value) {
  switch (key) {
    case 'theme': return THEMES.includes(value);
    case 'nav_collapsed': return typeof value === 'boolean';
    case 'calendar_view': return CALENDAR_VIEWS.includes(value);
    case 'home_quick_mode': return QUICK_MODES.includes(value);
    case 'report_view': return REPORT_VIEWS.includes(value);
    case 'note_folder': return typeof value === 'string' && FOLDER_RE.test(value);
    case 'collect_hidden_on':
    case 'link_hidden_on': return typeof value === 'string' && DATE_RE.test(value);
    case 'menu_layout': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(name => name === 'bar' || name === 'rest') && idList(value.bar, MENU_BAR_MAX) && idList(value.rest, MENU_REST_MAX);
    case 'home_cards': return idList(value, HOME_CARDS_MAX);
    // S67-52 HOME-칸끄기: home_off = 홈에서 끈 칸 이름 배열(12개까지, 같은 이름 규칙 — DB 검사와 같음, 겹친 이름은 home-off-model.mjs가 하나로). 뜻은 home-off-model.mjs. migration 20261120230000.
    // 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(home-off.js).
    case 'home_off': return idList(value, HOME_OFF_MAX);
    // S69-25b LIB-드라이브에서가져오기: drive_import_folder = 자료실 [드라이브에서 가져오기]에서 마지막에 고른 구글 드라이브 폴더 id 글자(DB 검사와 같은 모양).
    // migration 20261124110000. 적용 전에는 쓰기가 400이라 rejectable로 보내 기억만 건너뛴다(다음에 열면 다시 고름). 서버가 쓸 때마다 그 폴더를 다시 확인한다.
    case 'drive_import_folder': return typeof value === 'string' && DRIVE_FOLDER_RE.test(value);
    // SHARE-노트로: share_folder = 폰 [공유]로 들어오는 노트가 들어갈 '공유한 글' 노트 폴더 id(소문자 uuid, DB 검사 20261128190000과 같은 모양, share-folder.js).
    // 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌린다(공유 노트는 폴더 밖).
    case 'share_folder': return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
    // UI-머리눌러정렬: files_sort = [파일] 목록 정렬 {key: 이름·바뀐 날·크기·종류, dir: 오름·내림}(모든 기기 같음, 두 칸도 같은 값으로 시작). 뜻은 head-sort.mjs·files-model.mjs SORTS.
    // migration 20261124170000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다. 기본(이름 오름)은 지운다(null).
    case 'files_sort': return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 2
      && FILES_SORT_KEYS.includes(value.key) && (value.dir === 'asc' || value.dir === 'desc');
    // UI-폴더줄크기(S69-99): row_size = 파일·자료실·노트·사진 폴더·항목 줄 크기 단계 's'|'l'|'xl'(보통 m은 칸을 지움, 모든 화면·모든 기기 같음). 뜻은 row-size-model.mjs.
    // migration 20261125090000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(row-size.js).
    case 'row_size': return ROW_SIZES_SAVED.includes(value);
    case 'photo_cols': return PHOTO_COLS.includes(value);
    case 'photo_cols_wide': return PHOTO_COLS_WIDE.includes(value);
    case 'diary_view': return DIARY_VIEWS.includes(value);
    case 'note_view': return NOTE_VIEWS.includes(value);
    case 'note_sort': return NOTE_SORT_VALUES.includes(value);
    case 'org_tab': return ORG_TABS.includes(value);
    case 'tg_view': return TG_VIEWS.includes(value);
    case 'album_view': return ALBUM_VIEWS.includes(value);
    case 'now_tab': return NOW_TABS.includes(value);
    case 'news_tab': return NEWS_TABS.includes(value);
    case 'news_font': return NEWS_FONTS.includes(value);
    case 'note_zoom': return NOTE_ZOOMS.includes(value);
    case 'record_backup': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(k => (k === 'auto' || k === 'intro') && typeof value[k] === 'boolean');
    case 'recent_folded': return Array.isArray(value) && value.length <= RECENT_FOLD_SCREENS.length + 1 && value.every(v => RECENT_FOLD_SCREENS.includes(v));
    case 'org_order': return orgOrderOk(value);
    case 'report_calendar': return reportCalendarOk(value);
    case 'note_boards': return Array.isArray(value) && value.length <= NOTE_BOARDS_MAX && value.every(b => !!b && typeof b === 'object' && !Array.isArray(b)
      && Object.keys(b).every(name => name === 'id' || name === 'name') && typeof b.id === 'string' && NOTE_BOARD_ID_RE.test(b.id) && noteBoardName(b.name));
    case 'note_board': return typeof value === 'string' && (value === 'all' || NOTE_BOARD_ID_RE.test(value));
    // S71-50 NOTE-보드배경색: note_board_bg = {보드 id: 색 이름}(1~12칸, 색은 note-boards-model.mjs BOARD_BGS 여덟 가지만). migration 20261126220000.
    // 비면 칸을 지운다(null). 적용 전에는 쓰기가 400이라 rejectable로 보내 되돌리고 알린다(보드는 기본 바탕).
    case 'note_board_bg': return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length >= 1 && Object.keys(value).length <= NOTE_BOARDS_MAX
      && Object.entries(value).every(([id, bg]) => NOTE_BOARD_ID_RE.test(id) && NOTE_BOARD_BGS.includes(bg));
    // VIEW-탭거르기통일: pick_tone = 탭의 고른 칸·거르기 ▾ 상자 바탕색 이름(pick-tone-model.mjs 열다섯 가지, 기본 회색은 칸을 지움). migration 20261128230000.
    // 적용 전에는 쓰기가 400이라 rejectable로 보내 원래 색으로 되돌리고 알린다(pick-tone.js).
    case 'pick_tone': return PICK_TONE_IDS.includes(value);
    // READ-추천 ③: rec_size = 읽기 › 추천 하루 개수 10·12·15·20(기본 15는 칸을 지움, 모든 기기 같음). 서버 고르기(ai-assist read_recs)가 같은 값을 읽는다. migration 20261201170100.
    case 'rec_size': return REC_SIZES_SAVED.includes(value);
    // NOTE-펼침기억: note_open = 노트 [폴더] 보기에서 펼친 폴더 {tree?: 왼쪽·폰 나무, pane?: 오른쪽 칸}(칸마다 소문자 uuid 1~12개, 겹침 없음, note-open-model.mjs).
    // migration 20261130110000. 비면 칸을 지운다(null). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(알림 없음, 기기 저장 없음).
    case 'note_open': return noteOpenOk(value);
    // S73-123 UI-칸접기: split_shut = 두 칸 화면에서 왼쪽 칸을 접어 둔 화면 이름 배열(이름은 split_ratio와 같은 목록, 겹침 없이 1~17개). 모든 기기 같음.
    // 접어도 split_ratio(끌어 놓은 폭)는 그대로라 펼치면 그 폭으로 돌아온다. migration 20261202020000. 뜻은 split-resize.js 칸 접기.
    // V89-HM2 FORGET-두묶음: forget_shut = 잊지 말기 목록에서 접어 둔 묶음 이름 배열('work'·'family' 중, 겹침 없이 1~2개). 모든 기기 같음. migration 20261208160000.
    case 'forget_shut': return Array.isArray(value) && value.length >= 1 && value.length <= FORGET_GROUPS.length && new Set(value).size === value.length && value.every(v => FORGET_GROUPS.includes(v));
    // READ-밑줄다시보기(요청 4214): resurface = 홈 '다시 볼 밑줄' 본 기록 {seen?: {날짜: [열쇠 8자 1~30개]}(날짜 1~15개), skip?: [열쇠 8자 1~30개]}(resurface-model.mjs).
    // 열쇠는 밑줄·메모 id의 짧은 해시(글 내용 없음). 비면 칸을 지운다(null). migration 20261212170000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다.
    case 'resurface': return resurfaceOk(value);
    // REC-말로남기기(요청 4213): voice_dest = '말로 남기기' 창의 지난번 넣을 곳('note'|'work', 기본 일기는 칸을 지움), voice_auto = '말하고 바로 넣기'(켜면 true, 끄면 칸을 지움).
    // migration 20261212190000. 적용 전에는 쓰기가 400이라 rejectable로 이 칸만 되돌린다(이번 접속만 기억, 알림 없음).
    case 'voice_dest': return VOICE_DESTS_SAVED.includes(value);
    case 'voice_auto': return typeof value === 'boolean';
    // EDGRIP2(요청 4326): ed_grips_off = 폰 노트 편집기 줄 손잡이를 끈 쪽 배열('left'·'right' 중 겹침 없이 1~2개, 없으면 양쪽 켬, ed-grips-model.mjs). 모든 기기 같음.
    // migration 20261213110000. 둘 다 켬이면 칸을 지운다(null). 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(ed-grips.js).
    case 'ed_grips_off': return gripsOffOk(value);
    // FW112(요청 4411 ④-a 뒤처리): upcoming_done = 잊지 말기 '다가오는 것'에서 [준비됨](d)·[알림 끄기](o)를 누른 일정 열쇠 배열(일정 id 해시 8자·날짜, 제목 없음, 1~20개).
    // 지난 날짜는 화면이 새로 표시할 때 지우고, 비면 칸을 지운다(null). migration 20261214180000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(forget-upcoming.js).
    case 'upcoming_done': return upcomingDoneOk(value);
    // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): forget_seen = 잊지 말기 목록을 마지막으로 본 때 {at: ISO 시각, keys?: 다가오는 것 본 열쇠 '<해시 8자>:<날짜>' 1~20개}
    // (forget-seen-model.mjs, 제목·id 원문 없음). migration 20261221170000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(forget-seen.js).
    case 'forget_seen': return forgetSeenOk(value);
    // DAY-열고닫기: day_plan = 시작 전 준비·퇴근 전 정리의 가장 최근 하루치 {open?: {day, picks?}, close?: {day, at?, first?, moved?}}(day-plan-model.mjs, 할 일 id 해시뿐 — 제목 없음).
    // migration 20261226140000. 운영자 작업공간만 쓸 수 있다(서버 트리거가 거절). 적용 전·허용 밖에서는 화면이 입구를 만들지 않는다(day-plan.js).
    case 'day_plan': return dayPlanOk(value);
    // BRAND-복둥닷컴 ②: app_icon = 고른 앱 아이콘 {face: 그림 번호, bg: 바탕색 이름}(app-icon-model.mjs, 기본 00+먹색은 저장하지 않음). migration 20270109000000.
    // 적용 전에는 쓰기가 400이라 rejectable로 앞서 고른 것으로 되돌리고 알린다(app-icon.js).
    case 'app_icon': return appIconOk(value);
    case 'split_shut': return Array.isArray(value) && value.length >= 1 && value.length <= SPLIT_SCREENS.length && new Set(value).size === value.length && value.every(v => SPLIT_SCREENS.includes(v));
    case 'diary_onedrive':
    case 'ed_more': return typeof value === 'boolean';
    case 'library_two': return typeof value === 'boolean';
    // NOTE-노션편집 ①(나): note_blocks = 노트 '블록 편집'(손잡이 ⋮⋮) 기본값(참·거짓, 없으면 끔 = 글쓰기). 노트마다 고른 값(metadata.block_edit)이 먼저다.
    // migration 20261125080000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다(노트마다 고른 값은 그대로 저장).
    case 'note_blocks': return typeof value === 'boolean';
    // FILES-상세칸정리(S70-72): files_prev_shut = [파일] PC 넓은 폭 오른쪽 상세 칸을 접었나(참)·폈나(거짓, 없으면 펼침). 모든 기기 같음. migration 20261126090000.
    case 'files_prev_shut': return typeof value === 'boolean';
    // S70-84 BRIEF-두칸폴더: brief_sort = 브리핑 룸 목록 정렬 {key: 이름·넣은 날·크기·종류, dir: 오름·내림}(모든 기기 같음, files_sort와 같은 모양). migration 20261126120000.
    // 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다. 기본(이름 오름)은 지운다(null).
    case 'brief_sort': return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 2
      && FILES_SORT_KEYS.includes(value.key) && (value.dir === 'asc' || value.dir === 'desc');
    // S70-35 NOTE-목록표머리 ①-2: note_list_sort = 노트 [목록] 정렬 {key: 제목·폴더·수정일·작성일·첨부·메모·글자 수, dir: 오름·내림}(모든 기기 같음). files_sort와 같은 모양.
    // migration 20261125100000. 적용 전에는 쓰기가 400이라 rejectable로 보내 이번 접속만 기억한다. 기본(수정일 내림)은 지운다(null).
    case 'note_list_sort': return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 2
      && NOTE_LIST_SORT_KEYS.includes(value.key) && (value.dir === 'asc' || value.dir === 'desc');
    // S70-35 NOTE-목록표머리 ②: note_cols = 노트 [목록] '보일 칸'으로 켠 칸 이름(제목은 늘 켜짐이라 없음, 겹침 없음, 8개까지). migration 20261125110000. 적용 전에는 이번 접속만.
    case 'note_cols': return Array.isArray(value) && value.length <= NOTE_COLS.length && new Set(value).size === value.length && value.every(v => NOTE_COLS.includes(v));
    case 'quiet_weeks': return Number.isInteger(value) && value >= 0 && value <= 12;
    case 'photo_hint': return Number.isInteger(value) && value >= 0 && value <= 9;
    case 'phone_folders_off': return Array.isArray(value) && value.length <= PHONE_FOLDERS_OFF_MAX
      && value.every(v => typeof v === 'string' && v.length <= 255 && !/[\p{Cc}]/u.test(v));
    case 'phone_folders_new': return Array.isArray(value) && value.length >= 1 && value.length <= PHONE_FOLDERS_NEW_MAX && new Set(value).size === value.length
      && value.every(v => typeof v === 'string' && /^(DCIM|Pictures)\/[^\p{Cc}]{1,240}\/$/u.test(v));
    case 'phone_folders_known': return Array.isArray(value) && value.length <= PHONE_FOLDERS_KNOWN_MAX && value.every(v => typeof v === 'string' && /^[0-9a-f]{8}$/.test(v));
    case 'photo_level': return PHOTO_LEVELS.includes(value);
    case 'report_period': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(name => name === 'mode' || name === 'from' || name === 'to') && REPORT_PERIOD_MODES.includes(value.mode)
      && (value.mode === 'range' ? DATE_RE.test(String(value.from)) && DATE_RE.test(String(value.to)) && typeof value.from === 'string' && typeof value.to === 'string' && value.from <= value.to : !('from' in value) && !('to' in value));
    case 'files_last': return filesLastOk(value);
    case 'category_roles': return categoryRolesOk(value);
    case 'org_row_order': return ORG_ROW_ORDERS.includes(value);
    case 'files_pins': return Array.isArray(value) && value.length <= FILES_PINS_MAX && new Set(value).size === value.length && value.every(v => typeof v === 'string' && FILES_PIN_RE.test(v));
    case 'files_dest_recent': return Array.isArray(value) && value.length <= FILES_DEST_RECENT_MAX && value.every(filesDestOk);
    case 'photo_zoom':
    case 'files_look':
    case 'files_panes':
    case 'box_shut':
    case 'files_tree':
    case 'biz_week_open':
    case 'files_two':
    case 'files_sources': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(dev => FILES_SOURCE_DEVICES.includes(dev) && DEVICE_KEYS[key](value[dev]));
    case 'photo_sources_phone':
    case 'photo_sources_pc':
    case 'photo_sources': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(name => PHOTO_SOURCE_NAMES.includes(name) && typeof value[name] === 'boolean');
    case 'photo_view': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(name => name === 'filter' || name === 'cols' || name === 'sort' || name === 'burst')
      && (!('burst' in value) || typeof value.burst === 'boolean')
      && (!('filter' in value) || PHOTO_VIEW_FILTERS.includes(value.filter))
      && (!('sort' in value) || PHOTO_VIEW_SORTS.includes(value.sort))
      && (!('cols' in value) || (Number.isInteger(value.cols) && value.cols >= 3 && value.cols <= 12));
    case 'col_widths': return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length <= 12
      && Object.keys(value).every(name => COL_NAME_RE.test(name) && colWidthsOk(value[name]));
    case 'split_ratio': return !!value && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(name => SPLIT_SCREENS.includes(name) && ratioOk(value[name]));
    default: return false;
  }
}
// 서버에서 읽은 값 → 화면용 객체. 모양이 틀린 칸은 그 칸만 버린다(다른 칸은 그대로). 객체가 아니면 {}.
export function parsePrefs(value) {
  const out = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const key of KEYS) {
    if (!(key in value)) continue;
    if (key === 'split_ratio') {
      const src = value[key];
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      const kept = {};
      for (const name of SPLIT_SCREENS) if (ratioOk(src[name])) kept[name] = src[name];
      if (Object.keys(kept).length) out[key] = kept;
    } else if (key === 'col_widths') {
      const src = value[key];
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      const kept = {};
      for (const name of Object.keys(src)) {
        if (!COL_NAME_RE.test(name) || !src[name] || typeof src[name] !== 'object' || Array.isArray(src[name])) continue;
        const cols = {};
        for (const col of Object.keys(src[name])) if (colWidthsOk({ [col]: src[name][col] })) cols[col] = src[name][col];
        if (Object.keys(cols).length) kept[name] = cols;
      }
      if (Object.keys(kept).length) out[key] = kept;
    } else if (DEVICE_KEYS[key]) {
      const src = value[key];
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      const kept = {};
      for (const dev of FILES_SOURCE_DEVICES) if (DEVICE_KEYS[key](src[dev])) kept[dev] = src[dev];
      if (Object.keys(kept).length) out[key] = kept;
    } else if (validValue(key, value[key])) out[key] = value[key];
  }
  return out;
}
// 바뀐 칸({'theme': 'navy', 'split_ratio.tasks': 0.4, 'nav_collapsed': null(지우기)})을 base 위에 합친 새 객체.
export function applyChanges(base, changes) {
  const out = parsePrefs(base);
  for (const [path, value] of Object.entries(changes)) {
    if (path.startsWith('split_ratio.')) {
      const name = path.slice('split_ratio.'.length), next = { ...(out.split_ratio || {}) };
      if (value === null) delete next[name]; else next[name] = value;
      if (Object.keys(next).length) out.split_ratio = next; else delete out.split_ratio;
    } else if (path.startsWith('col_widths.')) {
      const name = path.slice('col_widths.'.length), next = { ...(out.col_widths || {}) };
      if (value === null) delete next[name]; else next[name] = value;
      if (Object.keys(next).length) out.col_widths = next; else delete out.col_widths;
    } else if (devKeyOf(path)) {
      const key = devKeyOf(path), dev = path.slice(key.length + 1), next = { ...(out[key] || {}) };
      if (value === null) delete next[dev]; else next[dev] = value;
      if (Object.keys(next).length) out[key] = next; else delete out[key];
    } else if (value === null) delete out[path];
    else out[path] = value;
  }
  return out;
}
const NESTED = ['split_ratio', 'col_widths', 'files_sources', 'files_two', 'photo_zoom', 'files_look', 'files_panes', 'box_shut', 'files_tree', 'biz_week_open'];
const colScreen = path => path.slice('col_widths.'.length);
// 'files_sources.<기기>'·'files_two.<기기>' → 앞 이름(기기 칸 객체가 아니면 '').
function devKeyOf(path) { const key = String(path).split('.')[0]; return DEVICE_KEYS[key] && String(path).startsWith(key + '.') ? key : ''; }
const devOf = path => path.slice(devKeyOf(path).length + 1);
const changeOk = (path, value) => value === null
  ? KEYS.includes(path) && !NESTED.includes(path) || (path.startsWith('split_ratio.') && SPLIT_SCREENS.includes(path.slice(12))) || (path.startsWith('col_widths.') && COL_NAME_RE.test(colScreen(path)))
    || (!!devKeyOf(path) && FILES_SOURCE_DEVICES.includes(devOf(path)))
  : path.startsWith('split_ratio.') ? SPLIT_SCREENS.includes(path.slice(12)) && ratioOk(value)
    : path.startsWith('col_widths.') ? COL_NAME_RE.test(colScreen(path)) && colWidthsOk(value)
      : devKeyOf(path) ? FILES_SOURCE_DEVICES.includes(devOf(path)) && DEVICE_KEYS[devKeyOf(path)](value)
        : KEYS.includes(path) && !NESTED.includes(path) && validValue(path, value);
// 저장할 값(비어 있으면 null = 기본값으로 돌아감).
export const serialize = prefs => Object.keys(prefs).length ? prefs : null;

// 옛 기기 저장 키 → 칸. read(storage, ctx)가 값을 돌려주면 옮길 후보, remove(storage, ctx)가 기기 값을 지운다.
// ctx = {owner, cachePrefix}. 키 이름과 모양은 옛 화면 코드 그대로다.
const LEGACY = [
  { path: 'theme', keys: () => ['kptu-theme'], parse: v => (THEMES.includes(v) ? v : undefined) },
  { path: 'nav_collapsed', keys: () => ['kptu-nav-collapsed'], parse: v => (v === '1' ? true : undefined) },
  { path: 'calendar_view', keys: () => ['kptu-calendar-view'], parse: v => (CALENDAR_VIEWS.includes(v) ? v : undefined) },
  { path: 'home_quick_mode', keys: () => ['kptu-home-quick-mode'], parse: v => (QUICK_MODES.includes(v) ? v : undefined) },
  { path: 'note_folder', keys: c => (c.owner ? ['kptu_owner_cache:note-folder-v1:' + c.owner] : []), parse: v => (validValue('note_folder', v) ? v : undefined) },
  { path: 'collect_hidden_on', keys: c => (c.owner ? [c.cachePrefix + 'collect-alert-hidden-v1:' + c.owner] : []), parse: v => (validValue('collect_hidden_on', v) ? v : undefined) },
  ...LEGACY_SPLIT_SCREENS.map(name => ({ path: 'split_ratio.' + name, keys: () => ['kptu-split-ratio:' + name], parse: v => { const n = Number(v); return v !== null && v !== '' && ratioOk(n) ? n : undefined; } }))
];

// 고른 적 없을 때 화면이 보여 주는 값: 이 값으로 "바꾸는" 호출은 저장할 것이 없다.
const DEFAULTS = { note_sort: 'changed', note_folder: 'all', home_quick_mode: 'update', nav_collapsed: false, report_view: 'list', photo_cols: 4, photo_cols_wide: 6, diary_view: 'calendar', diary_onedrive: true, quiet_weeks: 3, note_view: 'folder', tg_view: 'day', album_view: 'card', ed_more: false };
const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const getPath = (prefs, path) => path.startsWith('split_ratio.') ? prefs.split_ratio?.[path.slice(12)] : path.startsWith('col_widths.') ? prefs.col_widths?.[colScreen(path)]
  : devKeyOf(path) ? prefs[devKeyOf(path)]?.[devOf(path)] : prefs[path];

const tellRefused = () => { if (globalThis.document) void import('./small-notice.js').then(m => m.notify('화면 설정 하나를 저장하지 못했어요. 다음에 열면 전 설정으로 보여요.', { error: true, record: false })).catch(() => {}); };
export function createViewPrefs({ onRefused = tellRefused, runtime = () => globalThis.window?.KPTURuntime, storage = defaultStorage, setTimer = setTimeout, clearTimer = clearTimeout, delay = 400, retryDelay = 5000, loadTimeout = 4000, today = () => seoulDateKey(new Date()) } = {}) {
  // FORGET(요청 4686): 보낼 값은 이 한 곳에서 정리한다(지난 날짜 열쇠 버리기·전체 한도 넘으면 기록형 칸 줄이기, view-prefs-size.mjs).
  const outgoing = (base, part) => compactPrefs(applyChanges(base, part), today());
  let prefs = {};          // 화면이 쓰는 값(이번 접속). 서버 값 + 옮긴 기기 값 + 이번 접속에서 바꾼 값.
  let state = 'idle';      // idle | loading | ok | pending(칸이 아직 없음) | error
  let loading = null, owner = '';
  let changes = {}, timer = null, flushing = null, retried = false;
  let lastRead = {};       // 마지막으로 아는 서버 값(읽기·쓰기 성공 때 갱신). 화면을 떠날 때 보내는 값의 바탕.
  let written = new Map(); // 올라간 뒤 지울 기기 값: path -> 기기 키 목록
  const undoOnFail = new Set(); // 서버에 닿지 못해도(끊김) 나중에 다시 보내지 않고 바로 되돌리고 알릴 칸(set의 undoOnFail 옵션 — 앱 아이콘)
  const rejectable = new Set(); // 서버가 거절하면 화면을 되돌리고 알릴 칸(set의 rejectable 옵션)

  const rt = () => runtime();
  const userId = () => { try { return rt()?.context?.read?.()?.user?.id || rt()?.session?.read?.()?.user?.id || ''; } catch { return ''; } };
  const url = id => `/rest/v1/app_profiles?user_id=eq.${encodeURIComponent(id)}`;
  // {status:'ok', prefs, raw} | {status:'pending'} | {status:'error'}
  async function fetchServer(id, timeoutMs) {
    try {
      const rows = await rt().api(`${url(id)}&select=view_prefs&limit=1`, { timeoutMs });
      if (!Array.isArray(rows) || rows.length !== 1) return { status: 'error' };
      return { status: 'ok', prefs: parsePrefs(rows[0]?.view_prefs) };
    } catch (error) { return { status: error?.status === 400 ? 'pending' : 'error' }; }
  }
  // 앱 점검 06 다(이슈 4488번): 앱 시작 때 loader-v2.js가 내 프로필 한 줄(custom_words + view_prefs)을 이미 읽었으면 그 줄을 그대로 쓴다(같은 줄을 두 번 묻지 않는다).
  // 같은 사람의 첫 읽기 한 번만. 넘겨받은 것이 없거나(실패·시간 초과·소속 없음), view_prefs 칸이 든 줄이 아니면 null — 그때는 전처럼 스스로 읽는다.
  async function bootRow(id) {
    const boot = globalThis.window?.__KPTU_BOOT_PROFILE__;
    if (!boot || boot.used || !id || boot.userId !== id) return null;
    boot.used = true;
    const handed = boot.row; boot.row = null; // 한 번 쓴 줄은 창에 남기지 않는다
    try { const row = await handed; return row && typeof row === 'object' && 'view_prefs' in row ? row : null; } catch { return null; }
  }
  const firstRead = async (id, timeoutMs) => { const row = await bootRow(id); return row ? { status: 'ok', prefs: parsePrefs(row.view_prefs) } : fetchServer(id, timeoutMs); };
  const removeKeys = keys => { const s = storage(); if (!s) return; for (const k of keys) { try { s.removeItem(k); } catch { /* 막힌 저장소는 그대로 둔다 */ } } };
  // 이 기기에 남은 옛 값을 읽어 서버 값과 맞춘다. 서버에 없는 칸만 올릴 후보로 돌려주고, 이미 서버에 있거나 쓸 수 없는 값은 바로 지운다.
  function legacyPlan(server) {
    const s = storage(); if (!s) return { move: {} };
    const ctx = { owner, cachePrefix: rt()?.ownerCache?.prefix || 'kptu_owner_cache:' };
    const move = {};
    for (const item of LEGACY) {
      for (const key of item.keys(ctx)) {
        let raw = null;
        try { raw = s.getItem(key); } catch { continue; }
        if (raw === null) continue;
        const value = item.parse(raw);
        if (value === undefined || getPath(server, item.path) !== undefined) { removeKeys([key]); continue; }
        move[item.path] = value;
        written.set(item.path, [...(written.get(item.path) || []), key]);
      }
    }
    return { move };
  }

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      state = 'loading'; owner = userId();
      if (!owner || !rt()?.api) { state = 'error'; return state; }
      let timedOut = false, cancel = null;
      const guard = new Promise(resolve => { cancel = setTimer(() => { timedOut = true; resolve({ status: 'error' }); }, loadTimeout + 500); });
      const result = await Promise.race([firstRead(owner, loadTimeout), guard]);
      clearTimer(cancel);
      if (timedOut || result.status !== 'ok') { state = result.status === 'pending' ? 'pending' : 'error'; return state; }
      prefs = { ...result.prefs }; lastRead = { ...result.prefs };
      const { move } = legacyPlan(result.prefs);
      state = 'ok';
      if (Object.keys(move).length) { prefs = applyChanges(prefs, move); queue(move); }
      return state;
    })().finally(() => { try { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:view-prefs-ready', { detail: { status: state } })); } catch { /* 알림만 */ } });
    return loading;
  }
  function queue(map) {
    Object.assign(changes, map);
    if (timer) clearTimer(timer);
    timer = setTimer(() => { timer = null; void flush(); }, delay);
  }
  async function flush() {
    if (timer) { clearTimer(timer); timer = null; }
    if (flushing) { await flushing; if (Object.keys(changes).length && !timer) return flush(); return; }
    if (!Object.keys(changes).length) return;
    flushing = (async () => {
      const batch = changes; changes = {};
      const id = userId();
      let outcome = 'error', merged = null;
      const rejected = [];
      const send = async (base, part) => {
        const saved = await rt().api(url(id), { method: 'PATCH', prefer: 'return=representation', body: { view_prefs: serialize(outgoing(base, part)) } });
        return Array.isArray(saved) && saved.length === 1;
      };
      try {
        if (!id || id !== owner || !rt()?.api) { outcome = 'drop'; }
        else {
          const server = await fetchServer(id, undefined);
          if (server.status === 'pending') outcome = 'pending';
          else if (server.status === 'ok') {
            try {
              if (await send(server.prefs, batch)) { outcome = 'ok'; merged = applyChanges(server.prefs, batch); }
            } catch (error) {
              if (error?.status !== 400) throw error;
              // 읽기는 됐는데 쓰기가 400 = 검사가 값을 거절. 칸마다 하나씩 따로 보내 거절된 칸만 되돌리고 알린다(앱 점검 03: 거절 알림 칸이 하나도 없어도 —
              // 전에는 그 접속의 뒤 변경까지 멈췄다). 거절된 것이 없던 칸은 그대로 저장된다.
              const alone = Object.keys(batch);
              let base = server.prefs;
              for (const path of alone) {
                try { if (await send(base, { [path]: batch[path] })) base = applyChanges(base, { [path]: batch[path] }); else throw Object.assign(new Error('x'), { status: 500 }); }
                catch (inner) { if (inner?.status !== 400) throw inner; rejected.push(path); }
              }
              outcome = 'ok'; merged = base;
            }
          }
        }
      } catch { outcome = 'error'; }
      if (outcome === 'ok') {
        retried = false; state = 'ok'; lastRead = merged;
        for (const path of Object.keys(batch)) { const keys = written.get(path); if (keys && !rejected.includes(path)) { removeKeys(keys); written.delete(path); } }
        // 서버가 거절한 칸은 서버가 아는 값으로 되돌리고(기기 옛 값은 그대로 둔다) 화면에 알린다. 그 사이 사용자가 또 바꿨으면(이미 다른 값) 건드리지 않는다.
        const same = (a, b) => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b)); // 칸 폭(col_widths)은 객체라 값으로 비교
        const reverted = rejected.filter(path => same(getPath(prefs, path), batch[path]));
        if (reverted.length) {
          prefs = applyChanges(prefs, Object.fromEntries(reverted.map(path => [path, getPath(merged, path) ?? null])));
          try { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:view-prefs-rejected', { detail: { paths: reverted } })); } catch { /* 알림만 */ }
          // 거절을 스스로 알리지 않는 칸(rejectable이 아닌 칸)은 여기서 한 줄로 알린다.
          if (reverted.some(path => !rejectable.has(path))) onRefused();
        }
      } else if (outcome === 'pending') { state = 'pending'; }
      else if (outcome === 'error') {
        // undoOnFail 칸은 마지막으로 아는 서버 값으로 되돌리고 거절과 같은 알림을 보낸다(그 사이 또 바꿨으면 새 값이 이어서 간다).
        const undone = Object.keys(batch).filter(path => undoOnFail.has(path));
        const back = undone.filter(path => !(path in changes));
        for (const path of undone) delete batch[path];
        if (back.length) {
          prefs = applyChanges(prefs, Object.fromEntries(back.map(path => [path, getPath(lastRead, path) ?? null])));
          try { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:view-prefs-rejected', { detail: { paths: back } })); } catch { /* 알림만 */ }
        }
        // 이번 변경을 잃지 않게 다시 넣되, 그 사이 더 새로 바뀐 칸이 있으면 새 값이 이긴다.
        changes = { ...batch, ...changes };
        if (!retried && Object.keys(changes).length) { retried = true; timer = setTimer(() => { timer = null; void flush(); }, retryDelay); }
      }
      return outcome === 'error';
    })();
    let failed = false;
    try { failed = await flushing; } finally { flushing = null; }
    // 실패했으면 여기서 곧바로 다시 부르지 않는다: 한 번만 뒤에 다시 보내고(retryDelay), 그 뒤는 다음 변경이나 화면을 떠날 때 함께 보낸다.
    // (전에는 두 번째 실패부터 쉬지 않고 읽기를 되풀이했다.)
    if (!failed && Object.keys(changes).length && !timer) return flush();
  }
  // 화면을 떠날 때(pagehide·탭 숨김) 모인 변경이 있으면 바로 보낸다. 다시 읽을 수 없으므로 마지막으로 아는 서버 값에 얹고,
  // 브라우저가 요청을 끝까지 보내도록 keepalive로 한다. 실패하면 변경을 되돌려 두어 다음 기회에 보낸다.
  async function flushHidden() {
    if (timer) { clearTimer(timer); timer = null; }
    if (flushing || !Object.keys(changes).length || state === 'pending' || !owner || userId() !== owner || !rt()?.api) return;
    const batch = changes; changes = {};
    try {
      await rt().api(url(owner), { method: 'PATCH', prefer: 'return=minimal', keepalive: true, refreshSession: false, body: { view_prefs: serialize(outgoing(lastRead, batch)) } });
      lastRead = applyChanges(lastRead, batch);
      for (const path of Object.keys(batch)) { const keys = written.get(path); if (keys) { removeKeys(keys); written.delete(path); } }
    } catch { changes = { ...batch, ...changes }; }
  }
  function set(path, value, options = {}) {
    if (!changeOk(path, value)) return false;
    if (options.rejectable) rejectable.add(path);
    if (options.undoOnFail) undoOnFail.add(path);
    // 이미 같은 값(또는 아직 고른 적 없는 칸에 기본값)이면 보내지 않는다 — 화면이 그릴 때마다 호출해도 요청이 늘지 않는다.
    const now = getPath(prefs, path);
    if (now === value || (now === undefined && (value === null || value === DEFAULTS[path]))) return true;
    prefs = applyChanges(prefs, { [path]: value });
    retried = false;
    // 서버를 읽지 못한 접속은 모르는 칸을 덮어쓸 수 있어 보내지 않는다(flush가 읽기부터 다시 한다).
    if (state === 'ok' || state === 'error' || state === 'idle') queue({ [path]: value });
    return true;
  }
  return {
    load,
    get: key => (KEYS.includes(key) && !NESTED.includes(key) ? prefs[key] : undefined),
    set: (key, value, options) => set(key, value, options),
    getSplit: name => prefs.split_ratio?.[name],
    setSplit: (name, ratio) => set('split_ratio.' + name, ratio, {rejectable: true}),
    getCols: name => prefs.col_widths?.[name],
    setCols: (name, widths) => set('col_widths.' + name, widths, {rejectable: true}),
    getFilesSources: device => prefs.files_sources?.[device],
    setFilesSources: (device, flags) => set('files_sources.' + device, flags, {rejectable: true}),
    getFilesTwo: device => prefs.files_two?.[device],
    setFilesTwo: (device, value) => set('files_two.' + device, value, {rejectable: true}),
    getPhotoZoom: device => prefs.photo_zoom?.[device],
    setPhotoZoom: (device, level) => set('photo_zoom.' + device, level, {rejectable: true}),
    getFilesLook: device => prefs.files_look?.[device],
    setFilesLook: (device, value) => set('files_look.' + device, value, {rejectable: true}),
    getFilesPanes: device => prefs.files_panes?.[device],
    setFilesPanes: (device, value) => set('files_panes.' + device, value, {rejectable: true}),
    getBoxShut: device => prefs.box_shut?.[device],
    setBoxShut: (device, value) => set('box_shut.' + device, value, {rejectable: true}),
    getBizWeekOpen: device => prefs.biz_week_open?.[device],
    setBizWeekOpen: (device, value) => set('biz_week_open.' + device, value, {rejectable: true}),
    getFilesTree: device => prefs.files_tree?.[device],
    setFilesTree: (device, value) => set('files_tree.' + device, value, {rejectable: true}),
    getFilesPins: () => (Array.isArray(prefs.files_pins) ? prefs.files_pins : []),
    setFilesPins: value => set('files_pins', value.length ? value : null, {rejectable: true}),
    getFilesLast: () => (Array.isArray(prefs.files_last) ? prefs.files_last : []),
    setFilesLast: value => set('files_last', value.some(o => Object.keys(o).length) ? value : null, {rejectable: true}),
    getCategoryRoles: () => (prefs.category_roles && typeof prefs.category_roles === 'object' ? prefs.category_roles : {}),
    setCategoryRoles: value => set('category_roles', Object.keys(value).length ? value : null, {rejectable: true}),
    // LIB-두칸보기: 자료실 [▥ 두 칸] 켬(없으면 켬 — PC·펼친 폴드 기본 두 칸, 폰은 화면이 늘 한 칸). 적용 전에는 쓰기가 400이라 rejectable로 이번 접속만.
    getLibraryTwo: () => prefs.library_two !== false,
    setLibraryTwo: on => set('library_two', !!on, {rejectable: true}),
    // FILES-상세칸정리: 적용 전에는 쓰기가 400이라 rejectable로 이번 접속만 접힌다(기기 저장 없음). 펼침(거짓)은 칸을 지운다.
    // NOTE-펼침기억: 노트 폴더 펼침(모든 기기 같음). 통째로 쓴다(files_pins처럼). 적용 전에는 쓰기가 400이라 rejectable로 이번 접속만.
    getRecSize: () => (REC_SIZES_SAVED.includes(prefs.rec_size) ? prefs.rec_size : 15),
    setRecSize: n => set('rec_size', REC_SIZES_SAVED.includes(n) ? n : null, {rejectable: true}),
    getNoteOpen: () => prefs.note_open ?? null,
    setNoteOpen: value => set('note_open', value || null, {rejectable: true}),
    // S73-123 UI-칸접기: 적용 전에는 쓰기가 400이라 rejectable로 이번 접속만 접힌다(기기 저장 없음). 펼침은 그 이름을 빼고, 다 빠지면 칸을 지운다.
    getForgetShut: name => Array.isArray(prefs.forget_shut) && prefs.forget_shut.includes(name),
    setForgetShut: (name, on) => { const now = Array.isArray(prefs.forget_shut) ? prefs.forget_shut.filter(v => v !== name) : []; if (on) now.push(name); return set('forget_shut', now.length ? now : null, {rejectable: true}); },
    getResurface: () => prefs.resurface ?? null,
    setResurface: value => set('resurface', value || null, {rejectable: true}),
    getSplitShut: name => Array.isArray(prefs.split_shut) && prefs.split_shut.includes(name),
    setSplitShut: (name, on) => { const now = Array.isArray(prefs.split_shut) ? prefs.split_shut.filter(v => v !== name) : []; if (on) now.push(name); return set('split_shut', now.length ? now : null, {rejectable: true}); },
    getFilesPrevShut: () => prefs.files_prev_shut === true,
    setFilesPrevShut: on => set('files_prev_shut', on ? true : null, {rejectable: true}),
    getFilesSort: () => prefs.files_sort ?? null,
    getNoteListSort: () => prefs.note_list_sort ?? null,
    getNoteCols: () => prefs.note_cols ?? null,
    setNoteCols: value => set('note_cols', value, {rejectable: true}),
    setNoteListSort: value => set('note_list_sort', value && !(value.key === 'changed' && value.dir === 'desc') ? {key: value.key, dir: value.dir} : null, {rejectable: true}),
    setFilesSort: value => set('files_sort', value && !(value.key === 'name' && value.dir === 'asc') ? {key: value.key, dir: value.dir} : null, {rejectable: true}),
    getOrgRowOrder: () => (prefs.org_row_order === 'desc' ? 'desc' : 'asc'),
    setOrgRowOrder: value => set('org_row_order', value === 'desc' ? 'desc' : null, {rejectable: true}),
    flush,
    flushHidden,
    status: () => state,
    snapshot: () => structuredClone(prefs)
  };
}
export const viewPrefs = createViewPrefs();
/** 앱 시작 때 한 번(loader-v2.js): 고른 앱 아이콘이 있으면 화면 공개 전에 입힌다. 고른 적 없으면(기본) 아무것도 받지 않는다. 그림이 늦으면 3초까지만 기다린다. */
export function showSavedIcon() {
  if (!viewPrefs.get('app_icon')) return null;
  return Promise.race([import('./app-icon.js').then(m => m.showIcon()), new Promise(resolve => setTimeout(resolve, 3000))]).catch(() => {});
}
// MULTI ②-3: 일반 스크립트(organization-order.js 등)가 import 없이 같은 값을 읽는 문. 쓰기도 같은 viewPrefs 하나로 간다(새 저장소 아님).
if (typeof window !== 'undefined' && !window.KPTUViewPrefs) window.KPTUViewPrefs = viewPrefs;
// 화면을 떠날 때 모인 변경을 바로 보낸다(0.4초 기다리다 새로고침·닫기로 잃지 않게).
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', () => { void viewPrefs.flushHidden(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void viewPrefs.flushHidden(); });
}
