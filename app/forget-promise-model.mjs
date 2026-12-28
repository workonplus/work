// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 홈 맨 위 급한 것 줄의 '약속 지남 n'을
// 잊지 말기 목록 안 한 묶음 '지난 약속 n'으로 옮겼다. 이 파일 = 그 묶음의 읽기·줄 계산 한 곳(순수 함수, DOM·기기 저장 없음).
// 줄은 열기·지우기 없음, 고치기는 아래 [지킴]·[됐어](서버 함수로 '대체됨 + 새 기록', 요청 4905번)뿐. 원장 읽기 경로·주인만(RLS)·로그인 토큰은 그대로다(ledger-browse-model.mjs overdueRecordsPath).
// 숫자 규칙: 이 묶음은 잊지 말기 숫자(홈 메뉴 숫자·입구 줄 숫자, inbox-count.js forgetOpenCount)에 세지 않는다 — (요청 4905번으로 [지킴]·[됐어]가 생겼어도 그대로)
// 세면 홈 숫자가 부담으로 되돌아온다. 묶음 머리의 숫자만 이 묶음의 줄 수다.
import {overdueRecordsPath} from './ledger-browse-model.mjs';
import {daysLate} from './home-urgent-model.mjs';
import {MENU_WORDS} from './menu-words.mjs';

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
    if (!Array.isArray(rows)) return {status: 'failed', lost: true};
    const items = rows.map(r => ({id: r?.id, title: r?.title || '', counterparty: r?.counterparty || '', followUpOn: r?.follow_up_on || '', ...(r?.follow_up_basis === 'auto' ? {auto: true} : {})}));
    return {status: 'ok', count: items.length, items};
  } catch (error) {
    // lost(기능 점검 12/28): 읽다가 실패(통신·서버 오류) — 목록이 못 읽었다고 알린다. 이 작업공간에 없는 기능이라 거절된 것(4xx)은 알릴 일이 아니다.
    const status = Number(error?.status);
    return {status: 'failed', lost: !(status >= 400 && status < 500)};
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
    // 저절로 붙은 확인일(기한을 말하지 않은 약속, 2주 뒤에 다시 보기로 한 것)은 '지남'이라 하지 않는다(ui-words '확인할 때').
    const date = !DAY_RE.test(day) ? '' : row.auto ? `확인할 때 ${Number(day.slice(5, 7))}/${Number(day.slice(8))}` : `${day.slice(5)}${days ? `(${days}일 지남)` : ''}`;
    return {id: row?.id, title: String(row?.title || '').trim() || '(제목 없음)', meta: [date, who].filter(Boolean).join(' · ')};
  });
  return {count, countText: promiseCountText(count), rows, more: count > rows.length ? `그 밖 ${promiseCountText(count - rows.length)}건` : ''};
}

// 요청 4905번(2026-12-21 사용자 결정 "지난 약속을 개발툴 통해서만 없앨 수 있는게 좀 불편"): 줄마다 [지킴]·[됐어].
// [지킴] = 약속이 지켜짐(fulfilled), [됐어] = 더 기다리지 않음(cancelled — 같은 목록 '기다리는 것' 묶음의 [됐어]와 같은 뜻).
// 저장은 설계(docs/design/ledger-commitment-auto.md A3.1·A5)대로 '옛 약속은 대체됨 + 상태만 바꾼 새 약속을 더함' 하나 — 옛 줄의 상태 칸을 덮어쓰지 않는다.
// 길: 서버 함수 app_ledger_commitment_close(약속 id, 지킴·됐어) 한 번(주인만·기다리는 약속만·대체 아닌 것만은 서버가 판정, 20261221193000).
//   되돌리기는 app_ledger_commitment_close_undo(새 약속 id) — 새 약속은 폐기(지우지 않음), 옛 약속은 기다림으로. 그사이 다른 변경이 있으면 서버가 거절.
// 화면은 원장 표를 직접 고치지 않는다(PATCH 없음). 작업공간은 서버가 로그인으로 정한다(화면이 보낸 작업공간 값을 믿지 않음).
export const PROMISE_ACTS = Object.freeze([['promise-kept', '지킴'], ['promise-dropped', '됐어']]);
// 줄 메뉴(꾹 누르기·우클릭·Shift+F10, 요청 4696번 설계 A5): [열기] = 약속 이력(promise-history.js, 줄을 누른 것과 같음), [2주 뒤에 다시] = 옛 약속 대체됨 + 확인일만 오늘 + 14일인 새 약속.
// 늘 보이는 [지킴]·[됐어]는 메뉴에 두지 않는다. 약속 줄이 나오는 곳은 모두 이 표 하나를 쓴다.
export const PROMISE_MENU = Object.freeze([{id: 'open', label: MENU_WORDS.open}, {id: 'later', label: '2주 뒤에 다시', icon: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11zM8 5v3.2l2.2 1.6'}]);
export const PROMISES_CHANGED = 'kptu:promises-changed'; // 이력 창에서 다른 약속을 미뤘을 때 목록이 다시 읽게
const CLOSE_TO = Object.freeze({'promise-kept': 'fulfilled', 'promise-dropped': 'cancelled', 'promise-later': 'later'});
export const promiseCloseTo = act => CLOSE_TO[act] || '';
export const PROMISE_DONE_TEXT = Object.freeze({fulfilled: '지킨 약속으로 옮겼어요.', cancelled: '기다리지 않기로 했어요.', later: '2주 뒤에 다시 보여요.'});
export const PROMISE_FAIL_TEXT = '바꾸지 못했어요. 다시 눌러 주세요';
export const PROMISE_CLOSE_RPC = '/rest/v1/rpc/app_ledger_commitment_close';
export const PROMISE_UNDO_RPC = '/rest/v1/rpc/app_ledger_commitment_close_undo';
// 약속 하나 닫기. 성공하면 새 약속 id(되돌리기에 씀)를 돌려주고, 아니면 던진다.
export async function closePromise({rt, id, to}) {
  if (!rt?.api || !id || !Object.values(CLOSE_TO).includes(to)) throw new Error('bad move');
  const r = await rt.api(PROMISE_CLOSE_RPC, {method: 'POST', singleFlight: false, body: {p_record_id: id, p_to: to}});
  if (r?.ok !== true || !r.id) throw new Error('not saved');
  return r.id;
}
// 닫기 되돌리기(새 약속 id). 성공이 아니면 던진다.
export async function undoClosePromise({rt, newId}) {
  if (!rt?.api || !newId) throw new Error('bad target');
  const r = await rt.api(PROMISE_UNDO_RPC, {method: 'POST', singleFlight: false, body: {p_new_id: newId}});
  if (r?.ok !== true) throw new Error('not saved');
}
// 묶음 재료에서 줄 하나 빼기(바로 사라짐)와 제자리 넣기(실패·되돌리기). 순수 함수 — 원래 재료는 그대로 둔다.
export function withoutPromise(promises, id) {
  if (promises?.status !== 'ok' || !Array.isArray(promises.items)) return {promises, item: null, index: -1};
  const index = promises.items.findIndex(x => x?.id === id);
  if (index < 0) return {promises, item: null, index: -1};
  const items = promises.items.filter((_, i) => i !== index);
  return {promises: {...promises, items, count: Math.max(0, (Number(promises.count) || 0) - 1)}, item: promises.items[index], index};
}
export function withPromise(promises, item, index) {
  if (!item) return promises;
  const base = promises?.status === 'ok' && Array.isArray(promises.items) ? promises : {status: 'ok', count: 0, items: []};
  if (base.items.some(x => x?.id === item.id)) return base;
  const items = [...base.items], at = Math.min(Math.max(0, Number(index) || 0), items.length);
  items.splice(at, 0, item);
  return {...base, items, count: (Number(base.count) || 0) + 1};
}
