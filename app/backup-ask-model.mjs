// 이슈 5561번 '기록 받기' 안내의 판정(DOM·네트워크 없음, tests/backup-ask.test.mjs). 값은 서버 화면 기억 record_backup의 두 날짜(later = [나중에]를 누른 날, got = 끝까지 받은 날)뿐.
import {isFullApp} from './full-app.mjs';
export const LATER_DAYS = 7;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const dayOk = v => typeof v === 'string' && DAY.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`));
/** 전체 기능이 없는 작업공간인가. 목록을 모르면(아직·실패) 아니다 — 운영자 화면에 안내가 잘못 뜨지 않게. */
export const slimKnown = features => Array.isArray(features) && !isFullApp(features);
/** 오늘(서울 날짜) 안내를 보일까: 끝까지 받은 적이 없고, [나중에]를 누른 지 이레가 지났거나 누른 적이 없을 때. */
export function askDue(saved, today) {
  if (dayOk(saved?.got)) return false;
  if (!dayOk(saved?.later) || !dayOk(today)) return true;
  return Date.parse(today) - Date.parse(saved.later) >= LATER_DAYS * 86400000;
}
