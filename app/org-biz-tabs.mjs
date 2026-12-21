// NAV-조직사업합침(2026-11-28 사용자 결정 10:22~10:55): [조직·사업] 메뉴 하나 안의 큰 탭 목록. 뜻은 이 파일 한 곳이다.
// DOM·네트워크·기기 저장소 없음(단위 시험 대상). 그리는 곳은 org-biz-tabs.js 하나(조직 관리·사업 관리·주간 보고 칸 맨 위 탭 줄).
// NAV-조직사업하위줄: 탭 목록 자체는 menu-model.mjs의 [조직·사업] 하위 줄이 원본이다(PC는 왼쪽 메뉴 하위 줄이 탭 바꾸기를 맡고, 칸 위 줄은 보기 메뉴만 — PC_TAB_MENU_QUERY).
//
// - 큰 탭 셋: [조직 관리](라우터 team) [사업 관리](meetings) [주간 보고](weekly — 업무일지 칸의 주간 쪽, app-router.js PANEL_OF).
//   탭 안 화면 내용은 그대로이고 들어가는 길만 하나로 모았다.
// - 메뉴로 들어가면 늘 맨 앞 [조직 관리](menu-model.mjs 'team' 항목의 view). 마지막에 본 탭은 기억하지 않는다(기기 저장 금지).
// - 보일 탭은 visibleTabs() 하나가 정한다. feature가 있는 탭은 서버 허용 표(app_operator_features → app_my_features 답)에 그 키가
//   있을 때만 목록에 남는다(화면 숨김이 아니라 목록에서 빼기 — 데이터는 서버가 막는다). [주간 보고]는 운영자 기능 키 weekly_report가 있는 작업공간에만 있다
//   (OPS-생활주간운영자만, 요청 4882번 — menu-model.mjs 그 하위 줄의 feature. PC 왼쪽 메뉴 하위 줄·폰 큰 탭 줄이 같이 빠진다).
// - 이름: '조직 관리'·'사업 관리'·'주간 보고'는 모든 사람의 기본 이름이다(WORK ON+ 기본 단어 '거래처'·'활동' 계열을 이 메뉴에는 쓰지 않음).
//   글자는 word(글자, 'tab') 자리를 거쳐, 내가 고친 이름(custom-words-model.mjs의 menu_org·menu_biz 칸)이 있으면 그 이름이다.

import {isoWeekOf} from './business-area-model.mjs';
import {ITEMS, subsOf} from './menu-model.mjs';

// NAV-조직사업하위줄: 큰 탭 목록의 원본은 메뉴 뜻(menu-model.mjs [조직·사업] 칸의 하위 줄 sub) 한 곳이다. 여기는 그 줄을 탭 모양 이름으로 읽기만 한다
// (PC 왼쪽 메뉴 하위 줄과 폰 큰 탭 줄이 같은 목록·같은 순서·같은 기능 키 거르기). id = 라우터 화면 이름.
export const ORG_BIZ_MENU_ID = 'team';
const asTab = s => Object.freeze({id: s.view, view: s.view, text: s.label, ...(s.short ? {short: s.short} : {}), ...(s.feature ? {feature: s.feature} : {})});
export const TABS = Object.freeze((ITEMS.find(item => item.id === ORG_BIZ_MENU_ID)?.sub || []).map(asTab));
/** 이 탭들이 맡는 라우터 화면 이름(별칭 포함 — 사업영역 관리 projects는 사업 관리 안의 창). */
export const TAB_VIEWS = Object.freeze(['team', 'meetings', 'projects', 'weekly']);
const VIEW_TAB = Object.freeze({team: 'team', meetings: 'meetings', projects: 'meetings', reports: 'meetings', weekly: 'weekly'});

/** 화면 이름 → 그 화면이 속한 큰 탭 id(없으면 null). */
export const tabOfView = view => VIEW_TAB[view] || null;

/** 보일 탭 목록. features: 서버 기능 목록(null = 아직 모름 → 빼지 않음, 운영자 화면이 답을 기다리는 동안 탭이 빠졌다 생기지 않게). */
export function visibleTabs(features = null) {
  // 기능 키 거르기도 메뉴 뜻 한 곳(subsOf) — PC 왼쪽 메뉴 하위 줄과 같은 규칙.
  const keep = new Set(subsOf(ORG_BIZ_MENU_ID, features).map(s => s.view));
  return TABS.filter(tab => keep.has(tab.view));
}

/** 좌우 밀기: 지금 탭에서 dir(+1 = 다음, -1 = 앞) 쪽 탭의 화면 이름. 끝이면 null(넘어가 돌지 않는다). */
export function stepTab(view, dir, features = null) {
  const list = visibleTabs(features), at = list.findIndex(tab => tab.id === tabOfView(view));
  if (at < 0 || (dir !== 1 && dir !== -1)) return null;
  return list[at + dir]?.view || null;
}

// 좌우 밀기 판정은 공용 side-swipe-model.mjs 한 곳으로 옮겼다(V93-SW1 — 방향 잠금, 요청 3882번).

// ORG-탭안보기메뉴(2026-11-29 사용자 결정 "PC만 이 시안대로"·"B안", docs/design/approved/org-tab-view-menu.md):
// PC(앱 틀 넓은 폭)에서는 큰 탭 아래 보기 줄([목록|전체 표])·보기 상자([목록 ▾])를 없애고, 켜진 큰 탭 안에 지금 보기 이름 + 꺾쇠를 넣는다.
// 켜진 탭을 다시 누르면 탭 바로 아래 작은 메뉴로 보기를 바꾼다. 보기 목록은 이 표 한 곳(값·글자는 그 화면 상태와 같다):
// - 조직 관리: org-overview.js의 [목록|전체 표](이번 접속만 기억).
// - 사업 관리: 사업 보고 [목록|달력|사진](report-views-model.mjs REPORT_VIEW_OPTIONS = view-prefs.js REPORT_VIEWS, 서버 report_view에 기억).
// 보기가 하나뿐인 탭(주간 보고)은 표에 없다 — 꺾쇠도 메뉴도 없다. 상태 주인은 그대로 각 화면이고, 탭은 읽고 그 화면의 바꾸기를 부를 뿐이다.
export const PC_TAB_MENU_QUERY = '(min-width:761px)';
export const TAB_VIEW_OPTIONS = Object.freeze({
  team: Object.freeze([{value: 'list', label: '목록'}, {value: 'table', label: '전체 표'}].map(Object.freeze)),
  meetings: Object.freeze([{value: 'list', label: '목록'}, {value: 'calendar', label: '달력'}, {value: 'photo', label: '사진'}].map(Object.freeze))
});
/** 그 탭의 보기 목록(없으면 빈 목록 = 꺾쇠 없음). */
export const tabViews = tabId => TAB_VIEW_OPTIONS[tabId] || [];
/** 그 탭에 보기 메뉴가 있는가(보기 둘 이상). */
export const hasViewMenu = tabId => tabViews(tabId).length > 1;
/** 지금 보기 값 → 목록 안의 값(모르면 맨 앞 '목록'). */
export function tabViewOf(tabId, value) {
  const list = tabViews(tabId);
  return list.some(o => o.value === value) ? value : (list[0]?.value ?? '');
}
/** 지금 보기 이름(PC 칸 위 보기 메뉴 단추의 글자). */
export const tabViewLabel = (tabId, value) => tabViews(tabId).find(o => o.value === tabViewOf(tabId, value))?.label ?? '';
// ORGBIZ-보기단추짧게(2026-12-01 사용자 결정, 시안 '나' — "통일감이 중요해", docs/design/approved/org-tab-view-menu.md E절):
// PC 칸 위 보기 메뉴 단추에 보이는 글자는 보기 이름만('목록 ⌄', 고르면 '전체 표 ⌄'). 화면 이름은 왼쪽 메뉴 하위 줄이 보여 준다
// ([일정]·[파일]·[읽기] 칸 위에도 화면 이름을 되풀이하는 단추가 없다). 읽기 이름(aria-label)은 화면 이름 + 지금 보기:
// 화면 읽기 프로그램은 왼쪽 메뉴를 거치지 않고 이 단추에 바로 올 수 있어 '목록'만으로는 무엇의 보기인지 모른다.
// 보이는 글자('목록')가 읽기 이름 끝에 그대로 들어 있어 말로 누르기(보이는 글자로 부르기)도 된다(WCAG 2.5.3 Label in Name).
/** PC 보기 메뉴 단추의 읽기 이름. long = 화면 이름(고친 이름 포함), label = 지금 보기 이름. */
export const viewButtonName = (long, label) => `${long} 보기: ${label}`;

// WEEKLY-머리한줄(2026-11-29 20:25 사용자 결정 "폰에서 여기 파란색 부분 한줄화" → 시안 A → "A안" · "폴드 펼침도요",
// docs/design/approved/org-tab-view-menu.md 'D'): 폰·폴드(앱 폭 884px까지 — 폴드 펼침 '화면 크기 작게'까지)에서 [주간 보고] 탭일 때
// 큰 탭 줄 한 줄 안에 왼쪽 큰 탭, 오른쪽 끝 ‹ 11.23–29 › [이번 주](다른 주일 때만). 그 아래 따로 있던 날짜 줄·‹ › 줄은 없다.
// PC(885px~)는 ORG-탭안보기메뉴 모양 그대로(큰 탭 줄 아래 날짜 제목 줄). 폭 기준은 이 한 곳(그리는 곳: journal.js 날짜 글자·[이번 주], journal.css 자리).
export const WEEK_HEAD_ONE_LINE_QUERY = '(max-width:884px)';
// 큰 탭 짧은 이름: 한 줄에 다 안 들어가는 좁은 폭(폰 412·폴드 접힘 344)에서만 '조직 관리' → '조직', '사업 관리' → '사업'('주간 보고'는 그대로).
// 폭 계산: 긴 이름 큰 탭 셋(약 236px) + 날짜 묶음(‹ › 각 32 + '11.30–12.6' 약 62 + [이번 주] 약 64 + 사이 4칸) + 사이 간격 + 앱 좌우 여백 32
// = 약 470px. 여유를 두어 539px까지는 짧은 이름, 540px부터(폴드 펼침 673px~) 긴 이름. 읽기 이름(aria-label)은 늘 긴 이름이다.
// 사람이 고친 이름(word()가 기본 이름과 다름)은 짧게 줄이지 않는다(그 사람이 정한 글자).
export const SHORT_TAB_QUERY = '(max-width:539px)';
/** 큰 탭에 보일 글자. long = 긴 이름(고친 이름 포함), narrow = 짧은 이름 폭인가. */
export const tabText = (tab, long, narrow) => (narrow && tab.short && long === tab.text ? tab.short : long);
/** 주 범위 짧은 꼴: 같은 달 '11.23–29', 달이 바뀌면 '11.30–12.6'. a·b = {month(0부터), day}. */
export const weekRangeShort = (a, b) => `${a.month + 1}.${a.day}–${a.month === b.month ? b.day : `${b.month + 1}.${b.day}`}`;
/** 주차 꼴(한 줄 머리에 짧은 날짜도 안 들어갈 때, journal.js fitWeekHead ②): 그 주 월요일 'YYYY-MM-DD' → '40주차'.
 * 번호는 사업 관리 기간 고르기 '46주차 (11.09~11.15)'와 같은 계산 한 곳(business-area-model.mjs isoWeekOf). */
export const weekNumberShort = monday => `${isoWeekOf(monday).week}주차`;
