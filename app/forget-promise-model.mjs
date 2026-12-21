// 요청 4890번(2026-12-21 사용자 결정 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 홈 맨 위 급한 것 줄의 '약속 지남 n'을
// 잊지 말기 목록 안 한 묶음 '지난 약속 n'으로 옮겼다. 이 파일 = 그 묶음의 읽기·줄 계산 한 곳(순수 함수, DOM·기기 저장 없음).
// 줄은 열기·지우기 없음, 고치기는 아래 [지킴]·[됐어](약속 상태 칸 하나, 요청 4905번)뿐. 원장 읽기 경로·주인만(RLS)·로그인 토큰은 그대로다(ledger-browse-model.mjs overdueRecordsPath).
// 숫자 규칙: 이 묶음은 잊지 말기 숫자(홈 메뉴 숫자·입구 줄 숫자, inbox-count.js forgetOpenCount)에 세지 않는다 — (요청 4905번으로 [지킴]·[됐어]가 생겼어도 그대로)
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

// 요청 4905번(2026-12-21 사용자 결정 "지난 약속을 개발툴 통해서만 없앨 수 있는게 좀 불편"): 줄마다 [지킴]·[됐어].
// [지킴] = 약속이 지켜짐(fulfilled), [됐어] = 더 기다리지 않음(cancelled — 같은 목록 '기다리는 것' 묶음의 [됐어]와 같은 뜻).
// 바꾸는 칸은 약속 상태(commitment_status) 하나뿐이다. 제목·요지·확인일·상대는 그대로, 지우기 없음.
// 길: 로그인 토큰 그대로 원장 표를 고친다 — 주인만(RLS)·칸별 고치기 권한(authenticated는 commitment_status 고치기 가능, 20261021082000_ledger_schema),
// 고친 값은 DB 감사 기록(app_ledger_audit row_update, 바꾸기 전 값)에 저절로 남는다. 새 DB 함수·권한은 없다.
// 덮어쓰기 막기: '기다림'인 약속만 닫고(그사이 AI가 대체했거나 다른 화면에서 닫았으면 0줄 → 실패), 되돌리기는 내가 닫은 그 상태인 것만 '기다림'으로.
export const PROMISE_ACTS = Object.freeze([['promise-kept', '지킴'], ['promise-dropped', '됐어']]);
const CLOSE_TO = Object.freeze({'promise-kept': 'fulfilled', 'promise-dropped': 'cancelled'});
export const promiseCloseTo = act => CLOSE_TO[act] || '';
export const PROMISE_DONE_TEXT = Object.freeze({fulfilled: '지킨 약속으로 옮겼어요.', cancelled: '기다리지 않기로 했어요.'});
export const PROMISE_FAIL_TEXT = '바꾸지 못했어요. 다시 눌러 주세요';
const STATUS_RE = /^(waiting|fulfilled|cancelled)$/;
const MOVES = new Set(['waiting>fulfilled', 'waiting>cancelled', 'fulfilled>waiting', 'cancelled>waiting']);
export function promisePatchPath(workspaceId, id, from) {
  if (!workspaceId || !id || !STATUS_RE.test(String(from || ''))) return '';
  const enc = encodeURIComponent;
  return `/rest/v1/app_ledger_records?id=eq.${enc(id)}&workspace_id=eq.${enc(workspaceId)}&kind=eq.commitment&commitment_status=eq.${from}&select=id`;
}
// from → to 한 번. 허용된 움직임(기다림 → 지킴·됐어, 그 되돌리기)만, 정확히 한 줄이 바뀌어야 성공. 아니면 던진다.
export async function movePromise({rt, workspaceId, id, from, to}) {
  if (!rt?.api || !MOVES.has(`${from}>${to}`)) throw new Error('bad move');
  const path = promisePatchPath(workspaceId, id, from);
  if (!path) throw new Error('bad target');
  const rows = await rt.api(path, {method: 'PATCH', prefer: 'return=representation', singleFlight: false, body: {commitment_status: to}});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('not saved');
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
