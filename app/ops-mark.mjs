// 운영자 전용 항목 표시(2026-12-09 사용자 요청, docs/design-decisions.md '운영자 전용 항목 배경색'): 서버 허용 표(app_operator_features)로만 켜지는
// 항목 줄(계정 메뉴·PC 왼쪽 메뉴 하위 줄·폰 하위 탭·내 프로필 줄)에 붙이는 공용 클래스 하나. 색은 theme-tokens.css --ds-ops-row-bg 한 곳, 모양은 ui-standard.css 한 곳.
// 보이는지·쓸 수 있는지는 지금처럼 서버가 정한다 — 이 표시는 모양일 뿐 막는 장치가 아니다(운영자가 아니면 줄 자체가 없다).
import {FULL_APP} from './full-app.mjs';
export const OPS_CLASS = 'ds-ops-only';
/** 메뉴 목록 항목(menu-model.mjs의 sub·PROFILE_VIEWS)이 운영자 기능 키로만 켜지는가. */
// 전체 기능(full_app) 줄 — 드라이브·사진 — 은 운영자 전용 '표시' 대상이 아니다(이슈 5071): 전부터 있던 줄이라 운영자 화면 색이 바뀌지 않아야 한다.
export const isOpsEntry = entry => !!entry?.feature && entry.feature !== FULL_APP;
/** 줄 요소에 표시를 붙인다(on=false면 뗀다). */
export const markOps = (el, on = true) => { el?.classList.toggle(OPS_CLASS, !!on); return el; };
