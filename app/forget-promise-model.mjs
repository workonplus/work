// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 홈 맨 위 급한 것 줄의 '약속 지남 n'을
// 잊지 말기 목록 안 한 묶음 '지난 약속 n'으로 옮겼다. 이 파일 = 그 묶음의 읽기·줄 계산 한 곳(순수 함수, DOM·기기 저장 없음).
// 줄은 보기만(열기·고치기·지우기 없음). 원장 읽기 경로·주인만(RLS)·로그인 토큰은 그대로다(ledger-browse-model.mjs overdueRecordsPath).
// 숫자 규칙: 이 묶음은 잊지 말기 숫자(홈 메뉴 숫자·입구 줄 숫자, inbox-count.js forgetOpenCount)에 세지 않는다 — 보기만 하는 줄이라 처리해서 줄일 수 없고,
// 세면 홈 숫자가 부담으로 되돌아온다. 묶음 머리의 숫자만 이 묶음의 줄 수다.
import {overdueRecordsPath} from './ledger-browse-model.mjs';
import {daysLate} from './home-urgent-model.mjs';

export const PROMISE_CAP = 100;
export const PROMISE_ROWS = 5; // 펼쳤을 때 5줄까지, 나머지는 '그 밖 n건'
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const promiseCountText = n => (n >= PROMISE_CAP ? `${PROMISE_CAP - 1}+` : String(n));
export const seoulDay = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Seoul'}).format(now);

// 원장 기한 지난 약속. 못 받으면 {status:'failed'} — 그 묶음만 빠진다(잊지 말기의 다른 줄을 막지 않는다).
export async function readPromises({rt, workspaceId, today}) {
  if (!rt?.api || !workspaceId || !DAY_RE.test(String(today || ''))) return {status: 'failed'};
  try {
    const rows = await rt.api(overdueRecordsPath(workspaceId, today, PROMISE_CAP), {singleFlight: false});
    if (!Array.isArray(rows)) return {status: 'failed'};
    const items = rows.map(r => ({id: r?.id, title: r?.title || '', counterparty: r?.counterparty || '', followUpOn: r?.follow_up_on || ''}));
    return {status: 'ok', count: items.length, items};
  } catch {
    return {status: 'failed'};
  }
}

// 묶음 한 개의 재료. 입력 {status, count, items}, 출력 {count, countText, rows:[{id, title, meta}], more:'그 밖 n건'|''} — 약속이 없으면 null(묶음을 그리지 않음).
// 줄: 제목 + 아래 작은 줄 `확인일(n일 지남) · 상대`(옛 한 줄 글과 같은 정보).
export function promiseGroup(promises, today) {
  if (promises?.status !== 'ok' || !Number.isFinite(promises.count) || promises.count <= 0) return null;
  const count = Math.min(promises.count, PROMISE_CAP);
  const rows = (Array.isArray(promises.items) ? promises.items : []).slice(0, PROMISE_ROWS).map(row => {
    const day = String(row?.followUpOn || ''), days = daysLate(day, today);
    const who = String(row?.counterparty || '').trim();
    const date = DAY_RE.test(day) ? `${day.slice(5)}${days ? `(${days}일 지남)` : ''}` : '';
    return {id: row?.id, title: String(row?.title || '').trim() || '(제목 없음)', meta: [date, who].filter(Boolean).join(' · ')};
  });
  return {count, countText: promiseCountText(count), rows, more: count > rows.length ? `그 밖 ${promiseCountText(count - rows.length)}건` : ''};
}
