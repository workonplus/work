// MENU-HOME-편집: 메뉴 목록의 유일한 정의. PC 왼쪽 메뉴·폰 하단바·폰 [메뉴] 창이 모두 여기서 읽는다.
// DOM·네트워크 없음. 화면 쪽(menu-layout.js)은 이 모듈이 돌려주는 순서대로 그리기만 한다.
//
// 규칙(명진 요청 2026-10-27 15:35)
// - 하단바는 [메뉴] 칸을 빼고 5칸까지이고 맨 앞 [홈]은 고정이다(옮기거나 뺄 수 없다).
// - 하단바 칸에 없는 메뉴는 폰 [메뉴] 창 안에 있고, PC 왼쪽 메뉴는 하단바 칸 메뉴가 위, 나머지가 그 아래 같은 순서다.
// - 순서는 서버(view_prefs.menu_layout = {bar, rest})에 둔다(아래 칸은 rest 안 'bottom' 표시 뒤, MENU-세칸). 모르는 항목 이름은 버리고, 빠진 항목은 기본 자리에 다시 붙여
//   나중에 메뉴가 늘어도 저장된 순서가 깨지지 않는다.

// feature: 운영자 기능 키(서버 허용 표 app_operator_features, app_my_features 답). 이 키가 없는 계정은 메뉴 목록에서 뺀다(withFeatures, 숨김이 아니라 빼기 —
//   데이터는 서버가 같은 표로 거절한다). MULTI-처음쓰는사람 ④, 설계 docs/design/new-user-start.md 2-1.
// view: 라우터 화면 이름(없으면 note처럼 정리함 노트 쪽). group: 이 메뉴가 대표하는 화면들(일정 = 달력·할 일). 하루 기록·돌아보기는 [생활]과 [일정] 두 칸의 sub에 있고 어느 한 칸에만 선다(DAY_VIEWS·dayHome).
// LIFE-하루기록(요청 5219번, 2026-12-25 사용자 결정): [생활] 칸이 보이는 작업공간은 [하루 기록][돌아보기]가 [생활] 안 [마음챙김] 바로 앞, [생활]이 없거나 숨긴 사람은 전처럼 [일정] 안.
// HOME-업무일지홈: [홈]은 업무일지 화면이다(라우터 이름 home, 옛 이름 journal은 라우터 별칭). 그래서 [일정] 묶음에 업무일지가 없다.
// icon: 24칸 선 그림 한 줄(폰 하단바·[메뉴] 창이 같이 쓴다).
// APP-올인원다이어리 단계 2: 노조 색 메뉴 이름은 얼굴 단어표(app/brand/brand.mjs)를 거쳤다. NAV-조직사업합침(2026-11-28)으로 그런 메뉴가 없어져
// 이 표는 얼굴 단어표를 부르지 않는다(메뉴 이름은 모두 글자 그대로, 고칠 수 있는 이름은 큰 탭 쪽 custom-words-model.mjs).
// NAV-파일·읽기합침(2026-11-28 19:54·19:55, 2026-11-29 07:21·07:22 사용자 결정): 메뉴 칸을 합쳤다.
// - [파일] 한 칸 아래 하위 줄 [업무 자료](옛 [자료실], 라우터 library). [파일]을 누르면 파일 화면.
// - [읽기] 한 칸(id read) 아래 하위 줄 [읽을 거리](outside)·[추천](recs, READ-추천 ③ — 읽을 거리와 같은 기능 키)·[저장한 글](reading)·[아스날](arsenal). [읽기]를 누르면 보이는 첫 하위 화면(viewOf).
// NAV-파일안브리핑(2026-11-29 20:24 사용자 결정 "브리핑룸도 걍 파일 안에 옮겨요"): [브리핑 룸]은 메뉴 칸이 아니라 [파일] 아래 하위 줄이었다(뒤에 [자료 요약]).
//   V93-FT1(2026-12-09 사용자 결정)로 그 하위 줄도 없앴다. 옛 brief 칸은 OLD_IDS가 files로 읽는다(저장값은 손대지 않음).
// - [통화]·[텔레그램 소식]은 메뉴 칸도 계정 메뉴 줄도 아니다. 내 프로필 화면 안 묶음 '소식'의 줄이다(PROFILE_VIEWS, profile-settings.js가 그린다 —
//   NAV-프로필안수집, 2026-11-29 19:59 사용자 "통화 텔레그램 소식은 아예 내 프로필을 누르면 나오게 하라는 말").
// sub: 하위 줄(PC 왼쪽 메뉴의 .nav-sub · 폰은 그 화면 맨 위 하위 탭 줄 menu-sub-tabs.js). feature가 있는 하위 줄은 서버 허용 표에 그 키가 있을 때만
//   목록에 남는다(subsOf — 화면 숨김이 아니라 목록에서 빼기, 데이터는 서버가 같은 표로 거절한다). firstSub: 칸을 누르면 보이는 첫 하위 화면을 연다.
// tabSwipe: false — 폰 하위 탭 줄을 좌우 밀기로 넘기지 않는 칸(탭은 눌러서만 옮김). 켜고 끄는 판정은 이 표 한 곳이고 menu-sub-tabs.js가 읽는다.
//   RSW1(2026-12-10 사용자 결정, 요청 3976번 "읽기에서 좌우 스와이프로 탭 이동 아예 빼자"): [읽기]는 끈다.
// bottomBar: true — 폰 맨 위 하위 탭 줄(menu-sub-tabs.js)을 두지 않고 그 칸 화면들이 아래 떠 있는 막대를 쓴다.
//   RTB2(2026-12-10 사용자 결정, 요청 3992): [읽기]는 아래 막대 [읽을 거리 · 저장한 글 · 밑줄 · 메모] + 머리 제목 고르기(read-bar-model.mjs).
// rows: 보이는 줄 목록이 하위 화면 목록(sub)과 다른 칸. 줄 하나가 하위 화면 여럿을 맡거나(views) 한 화면 안 보기(tab)를 연다.
//   PC 왼쪽 하위 줄(topbar-actions.js)과 [읽기] 아래 막대(read-bar-model.mjs)가 같은 이 표 하나(navRowsOf)를 읽는다 — 두 벌 목록 없음.
//   RLN1(2026-12-10 사용자 결정, 요청 4014): [읽기] 왼쪽 하위 줄 = 아래 막대와 같은 [읽을 거리 · 저장한 글 · 밑줄 · 메모]. 추천·아스날은 줄이 아니라
//   '읽을 거리' 줄이 맡는 화면(제목 '읽을 거리 ▾' 고르기 [전체·추천·아스날]로 간다). sub는 화면 목록(기능 키·머리 이름·잠금 줄이 읽는다) 그대로다.
// 화면 내용은 그대로이고 들어가는 길과 이름만 바뀌었다(라우터 화면 이름·주소·서버 이름은 그대로).
// OPS-생활주간운영자만(요청 4882번): 생활·주간 보고의 운영자 기능 키(서버 허용 표 app_operator_features 검사 제약과 같은 글자). 화면·서버가 이 이름 하나로 본다.
import {FULL_APP, hasKey} from './full-app.mjs'; // 이용자 기능 줄이기(이슈 5071): 드라이브·사진·돌아보기 줄은 전체 기능(full_app)만
export const LIFE_FEATURE = 'life';
// MIND-TAB(이슈 5071번 새 기능은 전체 기능 작업공간 전용): [생활] 아래 [마음챙김] 줄의 기능 키. 서버 정책(migration 20261226130000)·view-loader.js VIEW_FEATURES·mind-model.mjs MIND_FEATURE와 같은 글자.
export const MIND_FEATURE = 'full_app';
// OCCASIONS(이슈 5071번 새 기능은 전체 기능 작업공간 전용): [생활] 아래 [경조사] 줄의 기능 키. 서버 정책(migration 20261226160000)·view-loader.js VIEW_FEATURES·occasion-model.mjs OCCASION_FEATURE와 같은 글자.
export const OCCASION_FEATURE = 'full_app';
export const WEEKLY_FEATURE = 'weekly_report';
// GOALS-TAB(이슈 #5071 새 기능은 전체 기능 작업공간 전용): [생활] 하위 줄 [준비]는 허용 키 full_app이 있는 작업공간에만 있다(자료는 서버가 같은 키로 거절).
export const FULL_FEATURE = 'full_app';
const ICON = Object.freeze({
  files: 'M3 6h7l2 2h9v11H3zM3 10h18',
  tasks: 'M4 6.5 5.5 8 8 5M11 7h9M4 12.5 5.5 14 8 11M11 13h9M11 19h9M4.5 19h3',
  diary: 'M5 5a2 2 0 0 1 2-2h11v15H7a2 2 0 0 0-2 2zM5 20a2 2 0 0 0 2 1h11v-3M9 7h5',
  review: 'M5 4v5h5M5.6 9A8 8 0 1 1 4 13.5M12 9v4.5l3 2',
  // LIFE-L1: [생활] 칸과 하위 줄(습관·옷장·식물)
  life: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  habits: 'M5 12l4 4 10-10M5 20h14',
  wardrobe: 'M12 4a2 2 0 0 1 2 2c0 1-1 1.5-2 2v1.5L21 15v3H3v-3l9-5.5M12 8',
  plants: 'M12 21v-9M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2-5 6-5 0 3-2 5-6 5z',
  // MIND-TAB: [마음챙김] 하위 줄(뜻이 드러나지 않는 중립 그림 — 동그라미와 짧은 곡선)
  mind: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM8.5 13.5c1.2 1.8 5.8 1.8 7 0',
  // OCCASIONS: [경조사] 하위 줄(봉투 그림)
  occasions: 'M4 7h16v11H4zM4 7l8 6 8-6',
  goals: 'M6 21V4M6 5h11l-2 4 2 4H6',
  library: 'M4 4h16v5H4zM5 9v11h14V9M10 13h4',
  // MENU125b: [노트] 안 6칸(노트·보드·달력·밑줄·메모)의 그림 — 노트 화면(라우터 이름 basket)이 [노트] 칸 첫 줄을 맡는다
  basket: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  board: 'M3 4h8v7H3zM13 4h8v4h-8zM13 10h8v10h-8zM3 13h8v7H3z',
  calendar: 'M5 5h14v16H5zM8 3v4m8-4v4M5 10h14',
  photos: 'M3 6h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01',
  outside: 'M4 5h11v14H4zM15 8h5v9a2 2 0 0 1-2 2h-3M7 9h5M7 12h5M7 15h3',
  reading: 'M6 3h12v18l-6-4-6 4zM9 8h6M9 11h4',
  marks: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14',
  recs: 'M12 3l2.6 5.4 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.3l5.9-.9z',
  arsenal: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7l3.5 2.5-1.3 4h-4.4l-1.3-4zM12 3v4m3.5 2.5 4.6-1.5m-5.9 5.5 2.8 3.8m-7.2-3.8L7 17.3m1.5-7.8L3.9 8',
  team: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2',
  meetings: 'M4 7h16v12H4zM9 7V5h6v2M4 12h16M11 12v2h2v-2',
  weekly: 'M5 5h14v16H5zM8 3v4m8-4v4M5 10h14M8 14h8M8 17h5',
  calls: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z',
  telegram: 'M21 4 3 11l6 2 2 6 3-4 5 4z',
  blog: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5'
});
// short: 좁은 폭에서 한 줄에 안 들어갈 때만 쓰는 짧은 이름(FILES-머리한줄 — 읽기 이름은 늘 긴 이름, menu-sub-tabs.js가 폭을 재어 고른다).
// wordSlot: 이름을 word(이름, 자리)로 그리는 줄(사람이 고친 이름 칸이 있는 줄 — [조직·사업]의 '조직 관리#tab'·'사업 관리#tab', custom-words-model.mjs).
const sub = (view, label, feature, short, wordSlot) => Object.freeze({view, label, icon: ICON[view], ...(feature ? {feature} : {}), ...(short ? {short} : {}), ...(wordSlot ? {wordSlot} : {})});
// LIFE-하루기록(요청 5219번): 두 칸의 sub에 같이 드는 줄. 이 줄이 서는 칸은 dayHome 한 곳이 정하고 다른 칸의 목록에서는 빠진다(두 번 나오지 않는다).
const DAY_SUBS = Object.freeze([sub('diary', '하루 기록'), sub('review', '돌아보기', FULL_FEATURE)]);
export const DAY_VIEWS = Object.freeze(DAY_SUBS.map(s => s.view));
/** 하루 기록·돌아보기가 서는 칸: [생활]이 있고 숨기지 않았으면 'life', 아니면 'calendar'(숨긴 [생활]을 따라 두 화면까지 사라지지 않게). features null = 모름(있는 것으로 본다). */
export const dayHome = (features = null, hidden = []) => hasKey(features, LIFE_FEATURE) && !hidden?.includes('life') ? 'life' : 'calendar';
const standsIn = (id, view, home) => !DAY_VIEWS.includes(view) || id === home;
// 보이는 줄(rows): id, 이름, 맡는 하위 화면들(views — 기능 키는 그 화면의 sub에서), 한 화면 안 보기(tab, 없으면 '').
const row = (id, label, views, tab = '', icon = ICON[tab || views[0]]) => Object.freeze({id, label, views: Object.freeze(views), tab, icon});
export const ITEMS = Object.freeze([
  {id: 'home', label: '홈', view: 'home', icon: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9'},
  // MENU125(요청 4688번, 2026-12-17 03:24 사용자 결정 "읽기는 노트 안으로" · "목표는 7개 유지"): 옛 [읽기] 칸은 [노트] 안으로 들어왔다. 이 칸의 하위 줄(읽을 거리·저장한 글·밑줄·메모)과
  // 아래 막대(read-bar.js)·옛 주소(?view=outside·recs·reading·arsenal)는 그대로이고 들어가는 자리만 [노트] 아래다. 노트 자체는 여전히 노트 화면(kind note — view 없음)이라
  // 칸을 누르면 노트가 열리고(firstSub 아님), 읽기 화면에서는 이 칸이 묶음 머리처럼 켜진다(group). 폰 맨 위 탭 줄은 없고 아래 막대가 그 자리다(bottomBar).
  // MENU125b(2026-12-17 03:27 사용자 결정, 안 A): 노트 안 6칸 = 노트 · 보드 · 달력 · 밑줄·메모 · 읽을 거리 · 저장한 글. 앞 넷은 노트 화면(basket)의 보기(주소 nv — 노트 안 [폴더·목록·태그] 고르기는 [노트] 칸 안),
  // '밑줄·메모'는 노트·읽기 어디서 남겼든 한 칸(출처 칩으로 거름), '읽을 거리' 안에 추천·아스날(머리 제목 고르기). 옛 [읽기] 안 [밑줄]·[메모] 줄은 없다(?view=reading&tab=marks·memos 옛 주소는 이 칸).
  {id: 'note', label: '노트', kind: 'note', tabSwipe: false, bottomBar: true, group: ['outside', 'recs', 'reading', 'arsenal'], icon: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    sub: Object.freeze([sub('basket', '노트'), sub('outside', '읽을 거리', 'outside'), sub('recs', '추천', 'outside'), sub('reading', '저장한 글'), sub('arsenal', '아스날', 'arsenal')]),
    rows: Object.freeze([row('note', '노트', ['basket']), row('board', '보드', ['basket'], 'board'), row('calendar', '달력', ['basket'], 'calendar'), row('marks', '밑줄·메모', ['basket'], 'marks'),
      row('feed', '읽을 거리', ['outside', 'recs', 'arsenal']), row('saved', '저장한 글', ['reading'])])},
  // NAV-잊지말기메뉴뺌(2026-11-30 16:45 사용자 결정 "메뉴에 잊지 말기는 아예 없애주고 … 그 소식이 있을 때마다 보이는 그걸로만 하자"): [잊지 말기]는 메뉴 칸이 아니다
  // (PC 왼쪽 메뉴·폰 하단바·[메뉴] 창·메뉴 수정 어디에도 없음). 들어가는 길은 홈 '오늘 한 장' 칸 맨 끝 늘 있는 입구 하나(home-forget-line.js, HOME-오늘한장 2026-12-12 — 폰 하단 탭 위 띠는 없앰). 화면·주소 ?view=basket·서버 자료는 그대로다.
  // 저장된 메뉴 순서의 'basket'은 메뉴 이름이 아니다(normalizeLayout — 저장값은 손대지 않음): 하단바에 있었으면 그 자리에 다른 기본 하단바 칸이 서고(barFill), 다른 칸이면 버려진다.
  // S68-09 READ-읽을거리함: 저장한 글은 모든 사람. NEWS-운영자만(S63-03): 읽을 거리(id outside 시절)는 운영자 기능 키 'outside'. 주소 개편 ② E1: 아스날은 키 'arsenal'.
  // NAV-파일·읽기합침: 셋을 [읽기] 한 칸으로. 자리는 옛 저장한 글 자리(위 메뉴 맨 앞), 옛 reading·outside·news·arsenal 칸은 OLD_IDS가 read로 읽는다.
  {id: 'calendar', label: '일정', view: 'calendar', group: ['calendar', 'tasks', 'diary', 'review'], subDock: 'bottom', tabSwipe: false, icon: ICON.calendar,
    // 폰 하위 줄은 하단바 바로 위(옛 '일정 보기 전환' 줄 자리), 좌우 밀기로는 옮기지 않는다(전과 같음 — 달력은 밀기가 달 넘기기).
    sub: Object.freeze([sub('calendar', '달력'), sub('tasks', '할 일'), ...DAY_SUBS])},
  // MTG-프로젝트합치기 3단계: [프로젝트] 메뉴는 없다. 사업영역 관리 화면(라우터 이름 projects)은 사업 보고 ⋯ 안에서 열고, 하단바·왼쪽 메뉴에서는 사업 보고 칸이 그 화면을 맡는다.
  // FILES-클라우드탐색기 ④·S62-11: [파일](원드라이브·구글 드라이브 탐색기)은 모두에게 — 각자 자기 드라이브·자기 작업공간만(서버 cloud-files·RLS가 owner로 막음).
  // NAV-파일·읽기합침: 옛 [자료실]은 [파일] 아래 하위 줄 [업무 자료](라우터 library 그대로). 옛 library 칸은 OLD_IDS가 files로 읽는다(하단바 자리 그대로).
  // V93-FT1(2026-12-09 사용자 결정 "자료요약 탭은 파일 메뉴 안에서 삭제", 요청 3879): 옛 [자료 요약] 하위 줄(노트 '자료 요약' 폴더로 가던 링크, 옛 브리핑 룸)은 없다.
  //   옛 주소 ?view=brief는 [파일] 화면(라우터 별칭). 노트의 '자료 요약' 폴더·요약 노트·서버 자료는 그대로다(노트 화면 폴더 목록·자료 ⋯ [요약 ›]로 들어간다).
  // V93-FT1 보강(2026-12-09 13:58 사용자 결정 "큰 메뉴랑 이름이 같아서 … '파일'은 '드라이브'로 바꿔서 넣어 / 파일 / * 드라이브 / * 업무자료"): [파일] 하위 줄은
  //   [드라이브](라우터 files — 드라이브 파일 탐색 화면, 옛 하위 이름 '파일') · [업무 자료](library) 둘. 큰 메뉴 이름 '파일'은 그대로. firstSub라 칸을 누르면 첫 줄 [업무 자료](FILETAB 순서 바꿈)
  //   (PC 왼쪽 메뉴는 [읽기]·[조직·사업]처럼 하위 줄에 머리와 같은 화면 줄, 폰 하단바 위 탭 줄도 이 두 줄 그대로). 사람이 고치는 이름 칸이 없는 글자라 서버 설정은 손대지 않는다.
  // subDock: 폰·폴드(~760px)에서 이 칸 하위 탭 줄의 자리 — 'bottom'이면 하단바 바로 위 가운데 전환 줄(menu-sub-tabs.js, V93-FT1 — [조직·사업] 큰 탭 V90-TB1과 같은 자리),
  //   그 화면 머리 줄의 같은 줄 단추([data-sub-tabs-line])는 앱 머리 줄 제목 오른쪽(V90-TB1 [목록|전체 표]와 같은 자리)으로 올라간다. 없으면 지금처럼 칸 맨 위(화면 머리 줄 맨 앞).
  {id: 'files', label: '파일', view: 'files', firstSub: true, group: ['files', 'library', 'photos'], subDock: 'bottom', icon: ICON.files,
    sub: Object.freeze([sub('library', '업무 자료'), sub('files', '드라이브', FULL_APP), sub('photos', '사진', FULL_APP)])}, // V93-FT1: 짧은 이름 '업무'는 없앴다(하단바 위 줄은 폭이 넉넉해 늘 긴 이름)
  // NOTE-게시 ③(명진 11/24 21:41 "별도 메뉴에서 공유 페이지 삭제"): [공유 페이지] 메뉴·화면은 없다. 공유는 노트 ⋯ [공유 링크 만들기]로 하고,
  // 옛 주소 ?view=pages는 라우터 별칭으로 노트를 연다. 저장된 메뉴 순서의 'pages'는 모르는 이름이라 버려진다. 표·데이터·받는 화면(share/)은 그대로.
  // NAV-조직사업합침(2026-11-28 사용자 결정 10:22~10:55): 옛 [조직 관리](team)·[사업 관리](meetings) 두 메뉴를 [조직·사업] 하나로 합쳤다.
  // 안은 큰 탭 [조직 관리][사업 관리][주간 보고](org-biz-tabs.mjs). 누르면 늘 맨 앞 [조직 관리](view team), 묶음은 세 탭 화면 + 사업영역 관리 창.
  // 이름은 모든 사람의 기본 '조직·사업'(WORK ON+ 기본 단어 '거래처'·'활동' 계열을 이 메뉴에는 쓰지 않음 — 얼굴 단어표를 거치지 않는 글자).
  // id는 team 그대로라 저장된 메뉴 순서의 team 자리가 이어지고, 옛 meetings는 아래 OLD_IDS가 team으로 읽는다(둘 다 있으면 먼저 나온 자리).
  // NAV-조직사업하위줄(사용자 요청 "pc화면에서 조직 사업도 조직 관리 / 사업 관리 / 주간 보고 다른데처럼 트리 메뉴 해줘"): 큰 탭 셋은 이 칸의 하위 줄(sub)이다 —
  // 큰 탭 목록의 원본은 여기 하나(org-biz-tabs.mjs TABS가 이 줄을 읽는다). PC는 왼쪽 메뉴 하위 줄(.nav-sub, topbar-actions.js), 폰·폴드는 칸 맨 위 큰 탭 줄
  // (ownTabs: 그 줄의 renderer는 org-biz-tabs.js — 짧은 이름·주간 보고 한 줄 머리·보기 메뉴를 그 줄이 맡아 menu-sub-tabs.js는 그리지 않는다).
  // firstSub: 칸을 누르면 첫 하위 줄 [조직 관리](view team) — 전과 같다. 이름은 고친 이름 칸(word(…, 'tab'))을 거친다.
  {id: 'team', label: '조직·사업', view: 'team', firstSub: true, ownTabs: true, group: ['team', 'meetings', 'projects', 'weekly'], icon: ICON.team,
    // OPS-생활주간운영자만(요청 4882번, 2026-12-21 사용자 결정 "주간 보고도 운영자 전용"): [주간 보고] 하위 줄은 운영자 기능 키 weekly_report가 있는 작업공간에만 있다
    // (PC 왼쪽 하위 줄·폰 큰 탭 줄이 같이 빠진다 — org-biz-tabs.mjs visibleTabs). 주소 ?view=weekly는 view-loader.js VIEW_FEATURES가 홈으로, AI 초안은 ai-assist가 403으로 막는다.
    sub: Object.freeze([sub('team', '조직 관리', null, '조직', 'tab'), sub('meetings', '사업 관리', null, '사업', 'tab'), sub('weekly', '주간 보고', WEEKLY_FEATURE, null, 'tab')])},
  // S71-61 HWP-노트안으로(2026-11-26 사용자 결정 "노트 안에서만 열게 하자"): [HWP 편집]은 메뉴 항목이 아니다(PC 왼쪽 메뉴·폰 하단바·[메뉴] 창·메뉴 수정 어디에도 없음).
  // 노트 화면 ⋯ [HWP 편집]과 업무 자료·파일의 한글 [편집]으로만 연다. 화면·주소 ?view=hwp는 그대로다.
  // 저장된 메뉴 순서의 'hwp'는 모르는 이름이라 버려진다(normalizeLayout — 저장값은 손대지 않음).
  // MULTI-처음쓰는사람 ④·LEDGER-화면에서빼기(2026-11-25): [원장] 메뉴·화면은 없다(옛 주소는 홈). 저장된 메뉴 순서의 'ledger'는 모르는 이름이라 버려진다.
  // LIFE-L1(요청 4634번, 2026-12-17 사용자 결정 "생활 추천대로", docs/design/approved/life-tab.md): [생활] 한 칸 아래 하위 줄 [습관][옷장][식물].
  // 하위 탭 줄은 [파일]처럼 하단바 바로 위(subDock). 하단바는 9칸 그대로(일정 뒤) — 기본 구성에서 [생활]은 일정 바로 뒤.
  // OPS-생활주간운영자만(요청 4882번, 2026-12-21 사용자 결정 "생활 메뉴는 운영자 전용"): [생활] 칸과 하위 줄은 운영자 기능 키 life가 있는 작업공간에만 있다
  // (withFeatures가 목록에서 뺀다 — 숨김이 아니라 빼기). 주소 ?view=habits·wardrobe·plants는 view-loader.js VIEW_FEATURES가 홈으로, 옷장 표 서버(wardrobe-sheet)는 403으로 막는다.
  {id: 'life', label: '생활', view: 'habits', firstSub: true, feature: LIFE_FEATURE, group: ['habits', 'wardrobe', 'plants', 'diary', 'review', 'mind', 'occasions', 'goals'], subDock: 'bottom', icon: ICON.life,
    // MIND-TAB(2026-12-24 사용자 결정 A, docs/design/approved/mind-tab.md): [마음챙김]은 [생활] 안 한 칸(하단바는 9칸 그대로). 전체 기능 키(full_app)가 있는 작업공간에만 있다 —
    // 없으면 withFeatures가 목록에서 빼고, 주소 ?view=mind는 view-loader.js VIEW_FEATURES가 홈으로, 표 읽기·쓰기는 서버 정책이 거절한다.
    // OCCASIONS(2026-12-24 사용자 결정 A, docs/design/approved/occasions.md): [경조사]는 [생활] 안 한 칸(하단바는 9칸 그대로). 전체 기능 키(full_app)가 있는 작업공간에만 있다 —
    // 없으면 withFeatures가 목록에서 빼고, 주소 ?view=occasions는 view-loader.js VIEW_FEATURES가 홈으로, 표 읽기·쓰기는 서버 정책이 거절한다.
    // GOALS-TAB(사용자 결정 '생활 탭 안의 칸', docs/design/approved/goals-tab.md): [준비]는 생활 하위 줄 한 칸(하단바 칸은 늘지 않음). 키는 FULL_FEATURE.
    sub: Object.freeze([sub('habits', '습관', LIFE_FEATURE), sub('wardrobe', '옷장', LIFE_FEATURE), sub('plants', '식물', LIFE_FEATURE), ...DAY_SUBS, sub('mind', '마음챙김', MIND_FEATURE), sub('occasions', '경조사', OCCASION_FEATURE), sub('goals', '준비', FULL_FEATURE)])}
].map(item => Object.freeze(item)));
// 내 프로필 화면 안 묶음 '소식'의 줄로 옮긴 화면(NAV-파일·읽기합침 D → NAV-프로필안수집). 서버 허용 표의 키가 있는 사람에게만 줄이 있다(데이터는 서버가 같은 표로 거절).
export const PROFILE_VIEWS = Object.freeze([
  Object.freeze({view: 'calls', label: '통화', icon: ICON.calls, feature: 'calls'}),
  Object.freeze({view: 'telegram', label: '텔레그램 소식', icon: ICON.telegram, feature: 'telegram'}),
  // BLOG ③(docs/design/blog.md 2-1절): [블로그]는 운영자 기능 키 blog인 계정에만 있다. 처음 입구는 내 프로필 안 묶음 '블로그'의 줄(profile-settings.js).
  // 메뉴 칸(하단바·왼쪽 메뉴)으로 올리는 일은 메뉴 편집·처음 모양(index.html)과 맞물려 후속이다.
  Object.freeze({view: 'blog', label: '블로그', icon: ICON.blog, feature: 'blog'})
]);
export const MENU_ICON = 'M4 6h16M4 12h16M4 18h16';
export const FIXED_ID = 'home';
// 하단바 칸 수(홈 포함, [메뉴] 칸 제외). DB 검사는 여유를 두고 6개까지 받는다(view-prefs.js MENU_BAR_MAX).
export const BAR_MAX = 5;
// MENU-세칸(명진 요청 2026-10-30 10:19): 메뉴는 세 칸이다. bar = 폰 하단바, rest = 위 메뉴(폰 [메뉴] 창 · PC 왼쪽 위),
// tail = 아래 붙는 메뉴(PC 왼쪽 맨 아래 · 폰 [메뉴] 창 맨 아래 선 아래). 어느 메뉴든 세 칸 사이를 옮길 수 있다.
// MULTI-하단바기본노트(명진 결정 11/13 15:24, 설계 docs/design/new-user-start.md 2-1): 처음 하단바는 홈·노트·일정·조직 보고·사업 보고.
// 빠진 잊지 말기는 위 메뉴 맨 앞. 저장된 순서(view_prefs.menu_layout)가 있는 사람은 기본값을 쓰지 않으므로 그대로다.
// S68-37(명진 11/23 08:00·08:01 "자료실 사진"): 처음 하단바는 홈·노트·일정·자료실·사진. 빠진 조직 관리·사업 관리(얼굴 단어표 이름)는
// 위 메뉴 잊지 말기·읽을 거리 다음. 저장된 순서가 있는 사람(운영자 포함)은 그대로다.
// NAV-파일·읽기합침: 하단바의 [자료실] 자리는 [파일](하위 업무 자료). 위 메뉴의 저장한 글 자리는 [읽기], 옛 [파일]·[읽을 거리] 칸은 합쳐져 없다.
// 아래 칸(통화·텔레그램 소식·아스날)은 비었다 — 통화·텔레그램은 내 프로필 화면 안, 아스날은 [읽기] 안.
export const DEFAULT_BAR = Object.freeze(['home', 'note', 'calendar', 'life', 'files']); // LIFE-L1: [생활]이 일정 뒤 하단바 칸, [사진]은 위 메뉴 첫 칸으로 — 폰·PC 순서(홈·노트·일정·생활·파일·사진·읽기·조직·사업)는 그대로 9칸
// NAV-조직사업합침: 위 메뉴의 [조직 관리]·[사업 관리] 두 칸 자리는 [조직·사업] 한 칸(team)이다.
// NAV-파일안브리핑: 위 메뉴 끝의 [브리핑 룸] 칸은 [파일] 안으로 들어가 없다.
// NAV-잊지말기메뉴뺌: 위 메뉴 맨 앞이던 잊지 말기는 메뉴에서 빠졌다.
export const DEFAULT_REST = Object.freeze(['team']); // MENU125: [사진]은 [파일] 안, [읽기]는 [노트] 안 — 처음 구성은 홈·노트·일정·생활·파일·조직·사업 6칸
export const DEFAULT_TAIL = Object.freeze([]);
// 저장된 순서에 빠진 항목을 끼워 넣을 자리의 기준(placeMissing). S68-37 전 기본 위 메뉴 순서 그대로 둔다:
// 처음 구성(DEFAULT_BAR·DEFAULT_REST)이 바뀌어도 저장값이 있는 사람의 메뉴 모양은 한 칸도 달라지지 않게(파일 = 자료실 바로 아래 F5 등).
const LIFE_ORDER = Object.freeze(['calendar', 'life']); // LIFE-L1: 저장된 순서에 없는 [생활]은 위 메뉴에 일정이 있으면 그 바로 뒤, 없으면 위 메뉴 끝(남의 칸을 옮기지 않음)
const placeAll = (list, missing) => { const out = placeMissing(list, missing.filter(id => id !== 'life'), PLACE_ORDER); return missing.includes('life') ? placeMissing(out, ['life'], LIFE_ORDER) : out; };
const PLACE_ORDER = Object.freeze(['files']); // NAV-잊지말기메뉴뺌: 맨 앞 basket은 메뉴가 아니라 뺐다(읽기는 기준 맨 앞 = 칸 끝, 전과 같은 결과)
// 서버 저장 모양은 그대로 {bar, rest}(DB 검사가 다른 칸 이름을 받지 않는다). 아래 칸은 rest 안 이 표시 뒤에 이어 담는다:
// rest = [...위 메뉴, 'bottom', ...아래 칸]. 이 표시가 없는 옛 저장값은 rest 끝에 이어진 통화·텔레그램·아스날(feed)을 아래 칸으로 읽어
// 지금까지 보이던 모양 그대로 옮겨 담는다. 'bottom'은 메뉴 항목 이름이 아니라서 옛 화면은 그냥 버리고 읽는다.
export const TAIL_MARK = 'bottom';
// MENU-숨김(명진 요청 2026-11-03 10:38): 메뉴를 '숨겨 두기'. 숨긴 메뉴는 폰 하단바·[메뉴] 창·PC 왼쪽 메뉴 어디에도 그리지 않고, 메뉴 편집의 '숨긴 메뉴' 칸에서만 꺼낸다(2026-11-04 접힌 '숨긴 메뉴 n' 줄 없앰).
// 기능·주소·데이터는 그대로(다른 화면 링크·전체 검색으로는 계속 열림). 메뉴 모델에서 빠지는 것이라 화면에서 가리는 땜질이 아니다.
// 저장은 같은 방식: DB 검사는 bar·rest 둘만 받으므로 rest = [...위 메뉴, 'bottom', ...아래 칸, 'hidden', ...숨긴 메뉴]. 'hidden'도 항목 이름이 아니라 표시다.
// 이 표시를 모르는 옛 화면은 표시를 버리고 숨긴 메뉴를 아래 칸으로 읽어 지금처럼 보인다(DB 변경 없음).
export const HIDDEN_MARK = 'hidden';
const KNOWN = new Map(ITEMS.map(item => [item.id, item]));
export const itemOf = id => KNOWN.get(id) || null;
export const labelOf = id => KNOWN.get(id)?.label || '';
// 하위 줄·내 프로필 줄 화면(메뉴 칸이 아닌 화면): 라우터 화면 이름 → {view, label, icon, feature?, parent?}. 쓰는 법·잠금 줄·머리 이름이 읽는다.
const SUB_VIEWS = new Map([
  // 칸 머리와 같은 화면인 줄([일정]의 [달력])은 화면 이름이 메뉴 이름 그대로라 뺀다(firstSub 칸은 줄 이름이 화면 이름).
  ...ITEMS.flatMap(item => (item.sub || []).filter(s => item.firstSub || s.view !== item.view).map(s => [s.view, Object.freeze({...s, parent: item.id})])),
  ...PROFILE_VIEWS.map(v => [v.view, Object.freeze({...v, parent: null})])
]);
export const viewInfo = view => SUB_VIEWS.get(view) || null;
/** 화면 이름의 보이는 이름(메뉴 칸 화면이면 메뉴 이름, 하위 줄·내 프로필 줄 화면이면 그 줄 이름). */
export const viewLabel = view => SUB_VIEWS.get(view)?.label || ITEMS.find(item => item.view === view && !item.firstSub)?.label || '';
/** 화면 이름의 선 그림(메뉴·하위 줄·내 프로필 줄과 같은 그림). */
export const iconOfView = view => SUB_VIEWS.get(view)?.icon || ITEMS.find(item => item.view === view && !item.firstSub)?.icon || '';
/** 화면 이름 → 그 화면을 맡는 기능 키(서버 허용 표, 없으면 null). */
export const featureOfView = view => SUB_VIEWS.get(view)?.feature || null;
const allowed = (entry, features) => !entry.feature || hasKey(features, entry.feature);
/** 메뉴 칸의 하위 줄 목록. hidden = 숨긴 메뉴(하루 기록·돌아보기의 자리, dayHome). features가 목록이 아니면(서버 답 전) 빼지 않는다 — 운영자 화면이 답을 기다리는 동안 줄이 빠졌다 생기지 않게. */
export const subsOf = (id, features = null, hidden = []) => (KNOWN.get(id)?.sub || []).filter(s => allowed(s, features) && standsIn(id, s.view, dayHome(features, hidden)));
/** 메뉴 칸이 대표하는 화면들(메뉴 켜짐 표시). home = 하루 기록·돌아보기가 서는 칸. */
export const groupViews = (id, home = dayHome()) => { const item = KNOWN.get(id); return (item?.group || [item?.view]).filter(v => v && standsIn(id, v, home)); };
/** 화면 이름 → 그 화면이 하위 줄로 서 있는 메뉴 칸 id(없으면 null). layout = withFeatures의 답(없으면 기능을 모르는 처음 모양). */
export const menuOfView = (view, layout = null) => ITEMS.find(item => (layout?.subs?.[item.id] || subsOf(item.id).map(s => s.view)).includes(view))?.id || null;
/** 메뉴 칸의 보이는 줄 목록(PC 왼쪽 하위 줄·[읽기] 아래 막대가 같이 읽는다). rows가 없는 칸은 하위 화면 하나가 줄 하나.
 * 줄: {id, label, view(누르면 여는 화면 = 맡는 화면 중 이 사람에게 있는 첫 화면), views(이 사람에게 있는 맡는 화면들), tab, icon, short?, wordSlot?, feature?}.
 * 맡는 화면이 하나도 없는 줄(운영자 기능이 없는 사람의 '읽을 거리')은 빠진다. features null = 모름(빼지 않음). */
export function navRowsOf(id, features = null, hidden = []) {
  const item = KNOWN.get(id);
  if (!item) return [];
  const subs = subsOf(id, features, hidden);
  if (!item.rows) return subs.map(s => Object.freeze({...s, id: s.view, views: Object.freeze([s.view]), tab: ''}));
  const have = new Set(subs.map(s => s.view));
  return item.rows.map(r => ({...r, views: Object.freeze(r.views.filter(v => have.has(v)))})).filter(r => r.views.length).map(r => Object.freeze({...r, view: r.views[0]}));
}
/** 그려 둔 하위 줄이 지금 줄 목록과 같은지 보는 열쇠(PC 왼쪽 하위 줄 data-nav-key — index.html 처음 모양과 같으면 다시 그리지 않는다). label = 보이는 이름(고친 이름 칸을 거친 글자). */
export const navRowKey = (r, entry, label = r.label) => `${r.id}:${r.view === entry && !r.tab ? 'g' : 'v'}:${r.views.join(' ')}:${r.tab}:${label}`;
/** 지금 화면(view)·그 화면 안 보기(tab) → 그 칸에서 고른 줄 id(없으면 null). 보기가 맞는 줄이 먼저, 없으면 보기 없는 줄. */
export function navRowAt(id, view, tab = '', features = null) {
  const rows = navRowsOf(id, features).filter(r => r.views.includes(view));
  return (rows.find(r => r.tab && r.tab === tab) || rows.find(r => !r.tab))?.id || null;
}
/** 메뉴 칸을 누르면 여는 화면. firstSub 칸은 보이는 첫 하위 화면([읽기] → 읽을 거리, 운영자 기능이 없는 사람은 저장한 글). */
export function viewOf(id, features = null) {
  const item = KNOWN.get(id);
  if (!item) return null;
  return (item.firstSub ? subsOf(id, features)[0]?.view || item.view : item.view) || null; // MENU125: [노트]는 화면 이름이 없는 칸(노트 화면) — null
}
/** 내 프로필 화면 '소식' 묶음 줄(통화·텔레그램 소식) 중 이 사람에게 있는 것. 서버 답 전(null)에는 없다 — 다른 사람 화면에 잠깐이라도 생기지 않게. */
export const profileViews = features => Array.isArray(features) ? PROFILE_VIEWS.filter(v => features.includes(v.feature)) : [];
export const defaultLayout = () => ({bar: [...DEFAULT_BAR], rest: [...DEFAULT_REST], tail: [...DEFAULT_TAIL], hidden: []});

// 저장된 순서에 없는 새 항목(예: 파일)은 기본 순서에서 바로 앞 항목 뒤에 넣는다(그 앞 항목이 같은 칸에 있을 때). 없으면 칸 끝.
// 그래서 메뉴를 처음대로 쓰지 않던 사람도 새 메뉴를 정해진 자리(파일 = 자료실 바로 아래)에서 본다.
function placeMissing(list, missing, order) {
  const out = [...list];
  for (const id of missing) {
    const at = order.indexOf(id);
    let pos = out.length;
    for (let i = at - 1; i >= 0; i--) { const j = out.indexOf(order[i]); if (j >= 0) { pos = j + 1; break; } }
    if (at < 0) pos = out.length;
    out.splice(pos, 0, id);
  }
  return out;
}
// 합쳐진 옛 메뉴 id → 지금 id. 저장된 순서에 옛 id만 있으면 그 자리에 지금 메뉴가 선다(둘 다 있으면 먼저 나온 자리, unique가 뒤 것을 버림).
// NAV-조직사업합침: 옛 [사업 관리](meetings) 칸은 [조직·사업](team) 칸으로 읽는다. 저장값은 손대지 않고 다음에 메뉴를 고쳐 저장할 때 한 칸으로 남는다.
// NAV-파일·읽기합침: 옛 [자료실](library) 칸은 [파일](files), 옛 [저장한 글](reading)·[읽을 거리](outside, 그 전 news)·[아스날](arsenal) 칸은 [읽기](read).
// 옛 [통화]·[텔레그램 소식] 칸은 내 프로필 화면으로 옮겨 메뉴 구성에서 빠진다(모르는 이름이라 버려짐 — 하단바였으면 뒤 칸들이 한 자리씩 당겨 채운다.
// NAV-조직사업합침과 같은 규칙: 합쳐지거나 빠진 하단바 칸 수만큼 하단바가 짧아지고, 새 기본으로 바뀌거나 위 메뉴 칸이 끌려 올라오지 않는다).
// NAV-파일안브리핑: 옛 [브리핑 룸](brief) 칸은 [파일](files) — 하단바에 브리핑 룸을 둔 사람은 그 자리에 [파일]이 선다(파일이 이미 앞에 있으면 한 칸).
// MENU125(2026-12-17 사용자 결정 "읽기는 노트 안으로", "사진은 파일 안으로"): 옛 [읽기](read)·그 전 읽을 거리·저장한 글·아스날 칸은 [노트](note), 옛 [사진](photos) 칸은 [파일](files)로 읽는다.
// 저장값은 손대지 않고(다음에 메뉴를 고쳐 저장할 때 합쳐진 모양으로 남는다), 둘 다 있으면 먼저 나온 자리(unique), 하단바 칸 수가 줄면 뒤 칸들이 한 자리씩 당겨진다.
export const OLD_IDS = Object.freeze({news: 'note', outside: 'note', reading: 'note', arsenal: 'note', read: 'note', photos: 'files', library: 'files', brief: 'files', meetings: 'team'});
const known = list => Array.isArray(list) ? list.map(id => OLD_IDS[id] || id).filter(id => typeof id === 'string' && KNOWN.has(id)) : [];
const unique = list => [...new Set(list)];

// 저장된 값(또는 아무 값) → 언제나 올바른 {bar, rest, tail}. 홈은 맨 앞 고정, 하단바는 BAR_MAX칸까지(넘친 칸은 위 메뉴 맨 앞으로),
// 모르는 이름·겹친 이름은 버리고 빠진 항목은 기본 자리의 칸(위 메뉴 또는 아래 칸) 끝에 붙인다.
// NAV-잊지말기홈맨아래(지시 "하단바에 잊지 말기를 둔 저장값은 읽을 때 빼고 다른 기본 칸으로"): 저장된 하단바의 옛 basket 자리에는
// 기본 하단바(DEFAULT_BAR) 중 그 하단바에 아직 없고 숨기지 않은 첫 칸이 선다(위 메뉴·아래 칸에 있던 칸이면 그 칸에서 하단바로 올라온다).
// 남은 기본 칸이 없으면 그 자리만 빠진다. 서버 저장값은 고치지 않는다(다음에 메뉴를 고쳐 저장할 때 이 모양으로 남는다).
const BAR_FILL_IDS = Object.freeze(['basket']);
function barFill(rawBar, rawHidden) {
  if (!Array.isArray(rawBar) || !rawBar.some(id => BAR_FILL_IDS.includes(id))) return rawBar;
  const taken = new Set([FIXED_ID, ...known(rawBar), ...known(rawHidden)]);
  return rawBar.map(id => {
    if (!BAR_FILL_IDS.includes(id)) return id;
    const next = DEFAULT_BAR.find(d => !taken.has(d));
    if (!next) return null;
    taken.add(next);
    return next;
  });
}
export function normalizeLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultLayout();
  let rawRest = Array.isArray(raw.rest) ? raw.rest : [], rawTail = Array.isArray(raw.tail) ? raw.tail : null, rawHidden = Array.isArray(raw.hidden) ? raw.hidden : [];
  const hmark = rawRest.indexOf(HIDDEN_MARK);
  if (hmark >= 0) { rawHidden = [...rawRest.slice(hmark + 1), ...rawHidden]; rawRest = rawRest.slice(0, hmark); }
  const mark = rawRest.indexOf(TAIL_MARK);
  if (!rawTail && mark >= 0) { rawTail = rawRest.slice(mark + 1); rawRest = rawRest.slice(0, mark); }
  const rawBar = barFill(raw.bar, rawHidden);
  if (!known(rawBar).length && !known(rawRest).length && !known(rawTail).length && !known(rawHidden).length) return defaultLayout();
  let bar = unique(known(rawBar)).filter(id => id !== FIXED_ID);
  const inBar = new Set(bar);
  const rest = unique(known(rawRest)).filter(id => id !== FIXED_ID && !inBar.has(id));
  // 숨긴 메뉴: 홈은 숨길 수 없고, 다른 칸에 이미 있는 이름은 그 칸이 이긴다.
  const placed = new Set([...bar, ...rest, ...unique(known(rawTail || []))]);
  const hidden = unique(known(rawHidden)).filter(id => id !== FIXED_ID && !placed.has(id));
  const room = BAR_MAX - 1;
  const spill = bar.slice(room);
  bar = bar.slice(0, room);
  if (!rawTail) {
    // 옛 저장값({bar, rest}만): 지금까지처럼 빠진 항목을 rest 끝에 붙이고, 끝에 이어진 feed 메뉴를 아래 칸으로 읽는다.
    // 그때 없던 항목은 기본 자리 칸으로: 아래 칸 기본(feed) 메뉴는 끝에 이어진 feed 묶음 뒤, 나머지(예: 바깥 성명)는 그 앞 위 메뉴 끝.
    const have = new Set([FIXED_ID, ...bar, ...spill, ...rest, ...hidden]);
    const listed = [...spill, ...rest], missing = ITEMS.map(item => item.id).filter(id => !have.has(id));
    let end = listed.length;
    while (end > 0 && KNOWN.get(listed[end - 1])?.feed) end--;
    return {bar: [FIXED_ID, ...bar], rest: placeAll(listed.slice(0, end), missing.filter(id => !DEFAULT_TAIL.includes(id))), tail: [...listed.slice(end), ...missing.filter(id => DEFAULT_TAIL.includes(id))], hidden};
  }
  const inRest = new Set(rest);
  const tail = unique(known(rawTail)).filter(id => id !== FIXED_ID && !bar.includes(id) && !spill.includes(id) && !inRest.has(id) && !hidden.includes(id));
  const have = new Set([FIXED_ID, ...bar, ...spill, ...rest, ...tail, ...hidden]);
  const missing = ITEMS.map(item => item.id).filter(id => !have.has(id));
  // 빠진 항목은 기본에서 하단바 칸이던 것도 위 메뉴에 둔다: 사용자가 고른 하단바를 새 항목이 밀어내지 않게.
  return {bar: [FIXED_ID, ...bar], rest: placeAll([...spill, ...rest], missing.filter(id => !DEFAULT_TAIL.includes(id))), tail: [...tail, ...missing.filter(id => DEFAULT_TAIL.includes(id))], hidden};
}
// MULTI-처음쓰는사람 ④: 운영자 기능이 없는 메뉴를 목록에서 뺀 '보이는 순서'. features가 아직 없으면(null: 서버 답 전) 그대로 둔다 —
// 운영자(명진) 화면이 답을 기다리는 동안 메뉴가 빠졌다 다시 생기지 않게. 뺀 이름은 off에 담는다(저장값에는 손대지 않음).
export function withFeatures(layout, features) {
  const base = normalizeLayout(layout);
  // subs: 하위 줄이 있는 칸 → 보이는 하위 화면 이름들, views: 칸 → 누르면 여는 화면(viewOf). trimmed: 하위 줄이 처음 모양(index.html = 기능을 다 가진 기본 구성)과 다른가.
  const subs = Object.fromEntries(ITEMS.filter(item => item.sub).map(item => [item.id, subsOf(item.id, features, base.hidden).map(s => s.view)]));
  const views = Object.fromEntries(ITEMS.filter(item => item.sub).map(item => [item.id, viewOf(item.id, features)]));
  const trimmed = ITEMS.some(item => item.sub && subs[item.id].join() !== subsOf(item.id).map(s => s.view).join());
  if (!Array.isArray(features)) return {...base, off: [], subs, views, trimmed};
  const have = new Set(features), keep = id => { const f = KNOWN.get(id)?.feature; return !f || have.has(f); };
  const off = ITEMS.map(item => item.id).filter(id => !keep(id));
  return {bar: base.bar.filter(keep), rest: base.rest.filter(keep), tail: base.tail.filter(keep), hidden: base.hidden.filter(keep), off, subs, views, trimmed};
}
const sameList = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
export const sameLayout = (a, b) => sameList(a.bar, b.bar) && sameList(a.rest, b.rest) && sameList(a.tail || [], b.tail || []) && sameList(a.hidden || [], b.hidden || []);
export const isDefaultLayout = layout => sameLayout(normalizeLayout(layout), defaultLayout());
// 서버에 둘 값: 기본과 같으면 null(칸을 비운다 = 처음대로), 아니면 {bar, rest: [...위 메뉴, 'bottom', ...아래 칸]}.
// 아래 칸이 비어도 표시는 남겨 '아래 칸 없음'을 그대로 저장한다. 숨긴 메뉴가 있을 때만 그 뒤에 'hidden' 표시와 이름들을 잇는다(MENU-숨김).
export const layoutToPrefs = layout => {
  const next = normalizeLayout(layout);
  return sameLayout(next, defaultLayout()) ? null : {bar: [...next.bar], rest: [...next.rest, TAIL_MARK, ...next.tail, ...(next.hidden.length ? [HIDDEN_MARK, ...next.hidden] : [])]};
};

export const LISTS = Object.freeze(['bar', 'rest', 'tail']);
// 옮기기가 받는 칸은 숨긴 메뉴까지 넷. 키보드 한 칸 옮기기(stepItem)는 보이는 세 칸만 오간다(숨기기·꺼내기는 따로 hideItem·showItem).
export const MOVE_LISTS = Object.freeze([...LISTS, 'hidden']);
// id를 to('bar'|'rest'|'tail')의 index 자리로 옮긴다. 홈은 옮길 수 없고, 하단바가 가득 차면 거절한다(reason 'full').
// index는 그 칸 안에서의 자리(옮기는 항목을 뺀 목록 기준). 하단바의 0번은 홈 자리라 1 아래로는 못 들어간다.
export function moveItem(layout, id, to, index) {
  const base = normalizeLayout(layout);
  if (!KNOWN.has(id) || !MOVE_LISTS.includes(to)) return {ok: false, reason: 'unknown', layout: base};
  if (id === FIXED_ID) return {ok: false, reason: 'fixed', layout: base};
  const next = {bar: base.bar.filter(x => x !== id), rest: base.rest.filter(x => x !== id), tail: base.tail.filter(x => x !== id), hidden: base.hidden.filter(x => x !== id)};
  const target = next[to];
  if (to === 'bar' && target.length >= BAR_MAX) return {ok: false, reason: 'full', layout: base};
  const floor = to === 'bar' ? 1 : 0;
  const at = Math.max(floor, Math.min(Number.isFinite(index) ? Math.trunc(index) : target.length, target.length));
  target.splice(at, 0, id);
  return {ok: true, reason: '', layout: next, changed: !sameLayout(next, base)};
}
// 숨기기: 숨긴 메뉴 맨 끝으로. 꺼내기: 위 메뉴 맨 끝으로(어디로 돌아갈지는 끌어서 다시 정한다). 홈은 둘 다 안 된다.
export const hideItem = (layout, id) => moveItem(layout, id, 'hidden', Infinity);
export const showItem = (layout, id) => moveItem(layout, id, 'rest', Infinity);
// 키보드: 위(-1)·아래(+1) 한 칸. 칸 끝에서는 다음 칸 맨 위(아래로) 또는 앞 칸 맨 아래(위로)로 넘어간다: 하단바 ↔ 위 메뉴 ↔ 아래 칸.
export function stepItem(layout, id, dir) {
  const base = normalizeLayout(layout);
  if (id === FIXED_ID || !KNOWN.has(id) || (dir !== -1 && dir !== 1)) return {ok: false, reason: id === FIXED_ID ? 'fixed' : 'unknown', layout: base};
  const li = LISTS.findIndex(name => base[name].includes(id));
  if (li < 0) return {ok: false, reason: 'unknown', layout: base};
  const name = LISTS[li], list = base[name], at = list.indexOf(id), floor = name === 'bar' ? 1 : 0;
  if (dir === -1) {
    if (at > floor) return moveItem(base, id, name, at - 1);
    return li > 0 ? moveItem(base, id, LISTS[li - 1], base[LISTS[li - 1]].length) : {ok: false, reason: 'edge', layout: base};
  }
  if (at < list.length - 1) return moveItem(base, id, name, at + 1);
  return li < LISTS.length - 1 ? moveItem(base, id, LISTS[li + 1], 0) : {ok: false, reason: 'edge', layout: base};
}

// PC 왼쪽 메뉴 순서: 하단바 칸 메뉴가 위, 그 아래 위 메뉴, 맨 아래 묶음은 아래 칸.
// MULTI-하단바기본노트: 한 번도 바꾸지 않은 사람(기본)도 같은 규칙이라 PC 왼쪽 메뉴가 폰 하단바 기본값(S68-37: 홈·노트·일정·자료실·사진) 순서로 시작한다.
export const pcOrder = layout => { const next = normalizeLayout(layout); return [...next.bar, ...next.rest, ...next.tail, ...next.hidden]; };
// PC 왼쪽 메뉴의 위 줄(main)과 빈 공간 아래 맨 아래 묶음(tail), 숨긴 메뉴는 여기에 없다. 맨 아래 묶음은 저장된 아래 칸 그대로이고, 비면 묶음도 없다.
export function pcSplit(layout) {
  const next = normalizeLayout(layout), tail = [...next.tail];
  const main = [...next.bar, ...next.rest];
  return {main, tail};
}
// MENU-왼쪽메뉴바로끌기: PC 왼쪽 메뉴에서 id를 끌어 놓은 자리 → moveItem이 받는 {to, index}.
// slot = {part: 'main'(빈 공간 위 줄) | 'tail'(맨 아래 묶음), index}: 그 묶음에서 끌고 있는 줄을 뺀 보이는 목록 안 자리(0~길이).
// PC 위 줄은 하단바 칸 메뉴 뒤에 위 메뉴가 이어진 한 줄이라(pcSplit), 놓은 자리의 앞·뒤 이웃이 어느 칸인지로 칸을 정한다(홈은 위 줄에 없고 맨 위 고정).
// - 앞·뒤 이웃이 같은 칸이면 그 칸 안 그 자리. 맨 위면 뒤 이웃의 칸, 맨 끝이면 위 메뉴 맨 끝(위 메뉴가 비면 끌던 줄의 칸).
// - 이웃의 칸이 다르면(하단바 칸 끝 ↔ 위 메뉴 첫 줄): 끌던 줄이 있던 칸에 그대로 남는다. 아래 칸·숨긴 메뉴에서 온 줄은 위 메뉴 쪽 이웃 옆에 선다.
// 그래서 하단바 칸은 그 칸 메뉴들 사이에 놓을 때만 바뀌고, 하단바가 가득 차 있으면 moveItem이 'full'로 거절한다(BAR_MAX 그대로).
export function pcMoveFor(layout, id, slot) {
  const base = normalizeLayout(layout), {main, tail} = pcSplit(base);
  const clamp = (n, hi) => Math.max(0, Math.min(Number.isFinite(n) ? Math.trunc(n) : hi, hi));
  if (slot?.part === 'tail') return {to: 'tail', index: clamp(slot.index, tail.filter(x => x !== id).length)};
  const seq = main.filter(x => x !== id && x !== FIXED_ID), k = clamp(slot?.index, seq.length);
  const prev = k > 0 ? seq[k - 1] : null, next = k < seq.length ? seq[k] : null;
  const origin = base.bar.includes(id) ? 'bar' : base.rest.includes(id) ? 'rest' : 'other';
  const listOf = x => base.bar.includes(x) ? 'bar' : 'rest';
  const without = name => base[name].filter(x => x !== id);
  const before = (name, anchor) => ({to: name, index: without(name).indexOf(anchor)});
  const after = (name, anchor) => ({to: name, index: without(name).indexOf(anchor) + 1});
  if (!prev && !next) return {to: origin === 'bar' ? 'bar' : 'rest', index: origin === 'bar' ? without('bar').length : 0};
  if (!next) return without('rest').length || origin !== 'bar' ? {to: 'rest', index: without('rest').length} : {to: 'bar', index: without('bar').length};
  if (!prev) return before(listOf(next), next);
  const a = listOf(prev), b = listOf(next);
  if (a === b) return before(b, next);
  if (origin === a) return after(a, prev);
  if (origin === b) return before(b, next);
  return a === 'rest' ? after('rest', prev) : before('rest', next);
}
// 폰 하단바에서 이 화면이 어느 칸의 것인가. 칸 이름은 항목 id. 하단바에 없는 화면은 null([메뉴] 칸이 지금 화면).
const homeOf = (layout, base = normalizeLayout(layout)) => (layout?.off?.includes('life') || base.hidden.includes('life') ? 'calendar' : 'life');
export const barItemForView = (layout, view, noteMode = false) => barItemIn(normalizeLayout(layout).bar, view, noteMode, homeOf(layout));
// MENU-폰막대(요청 4123번, 2026-12-11 사용자 "폰화면 메뉴를 폴드 펼침 처럼 바꿔줘 파일 읽기도 저기 아래 넣어주고"): 폰 하단바(접은 폰·펼친 폴드, ~760px)는
// 숨긴 메뉴를 뺀 모든 메뉴다 — 순서는 메뉴 수정의 사용자 순서(하단바 칸 → 위 메뉴 → 아래 붙는 메뉴, PC 왼쪽 메뉴와 같은 순서) 그대로.
// 옛 FBB1(펼친 폴드만 +2칸)을 이 규칙이 대신한다. 저장 칸은 새로 만들지 않는다(bar·BAR_MAX 그대로 — 서버 검사 bar ≤ 6을 건드리지 않음).
// 그래서 [메뉴] 창에는 메뉴 줄이 없다(계정 줄만, FBB2가 빈 묶음을 DOM에서 뺀다). wide는 옛 호출과 맞추려 받기만 한다(폭에 따라 달라지지 않음).
// fromRest·fromTail: 위 메뉴·아래 칸에서 하단바로 올라간 개수(전부).
export function phoneSplit(layout, wide = false) { // eslint-disable-line no-unused-vars
  const bar = [...(layout?.bar || [])], rest = [...(layout?.rest || [])], tail = [...(layout?.tail || [])];
  return {bar: [...bar, ...rest, ...tail], rest: [], tail: [], fromRest: rest.length, fromTail: tail.length};
}
// 하단바 칸 목록(그려진 그대로, 펼친 폴드면 +2 포함)에서 이 화면이 어느 칸의 것인가.
// home을 안 주면 그려진 하단바(숨긴 메뉴 뺀 모든 메뉴)에 [생활]이 있는지로 안다.
export function barItemIn(bar, view, noteMode = false, home = bar.includes('life') ? 'life' : 'calendar') {
  if (noteMode) return bar.includes('note') ? 'note' : null;
  for (const id of bar) {
    const item = KNOWN.get(id);
    if (!item) continue;
    if (id === 'note') { if (item.group?.includes(view)) return id; continue; } // MENU125: 읽기 화면은 [노트] 칸의 것

    if (item.view === view || groupViews(id, home).includes(view)) return id;
  }
  return null;
}
// 하단바에 칸이 없어 [메뉴] 칸이 지금 화면이 되는 화면 이름들.
export function menuSheetViews(layout) {
  const bar = new Set(normalizeLayout(layout).bar), home = homeOf(layout);
  return ITEMS.filter(item => !bar.has(item.id) && (item.view || item.group)).flatMap(item => groupViews(item.id, home));
}
