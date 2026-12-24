// 앱 점검 04(docs/design/app-audit/04): 새로 만들기는 한 번만 — 서버에는 들어갔는데 답만 끊겨(시간 초과·연결 끊김) 실패로 보인 저장을 다시 눌러도 줄이 둘 생기지 않게 하는 공용 한 곳.
// 새 줄의 id를 화면이 먼저 정해 그 id로 보낸다. 같은 입력(같은 자리 key + 같은 내용 print)의 다시 시도는 같은 id로 가므로, 앞 저장이 들어가 있었으면 서버가 '이미 있음'(409)으로 답한다.
// 그때 그 id를 내 권한으로 다시 읽어(read) 읽히면 저장된 것으로 보고 그 줄을 돌려준다. 읽히지 않으면 저장된 것으로 보지 않는다(실패 그대로).
// 내용이 달라졌으면 새 입력이라 새 id다(앞 글이 들어가 있어도 새 글을 '저장됨'으로 잘못 보지 않는다). 저장에 성공하면 id를 버린다(다음 글은 새 id).
// 내용이 같은 줄을 찾아 합치거나 지우지 않는다. id는 권한과 무관하다(권한은 지금처럼 서버가 로그인으로 본다). 이 탭 메모리만 쓴다.
//   createOnce(key, print, {post(id) → 저장된 것, read(id) → 그 줄(없으면 null)})
const KEEP_MS = 10 * 60 * 1000; // 다시 누르기는 곧바로 온다 — 오래된 실패는 잊는다
const slots = new Map(); // key → {id, print, at, busy}
const sorted = (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(n => [n, v[n]])) : v;
const printOf = value => JSON.stringify(value, sorted) ?? '';
const newId = () => globalThis.crypto.randomUUID();
export const UNKNOWN_TEXT = '저장 결과를 확인하지 못했어요. 다시 저장해 주세요.';
// 답을 받지 못해 들어갔는지 모르는 실패(시간 초과·연결 끊김·중간 서버 오류). 서버가 거절한 것(4xx·500)은 들어가지 않은 것이다.
// 오류 모양은 부르는 곳마다 다르다: 공용 호출(runtime-client.js)은 status·code, 사업 보고 화면(team.js)은 httpStatus, 브라우저가 끊은 요청은 TypeError('Failed to fetch').
const statusOf = error => error?.status || error?.httpStatus || 0;
export const outcomeUnknown = error => (statusOf(error) ? [502, 503, 504].includes(statusOf(error)) : ['timeout', 'network_error'].includes(error?.code) || error instanceof TypeError || error?.name === 'AbortError');
const unknownError = cause => Object.assign(new Error(UNKNOWN_TEXT), {code: 'create_unknown', unknown: true, status: statusOf(cause), retryable: true, cause});

export async function createOnce(key, print, {post, read, now = Date.now} = {}) {
  const mark = printOf(print); let slot = slots.get(key);
  // 같은 내용을 한꺼번에 여러 개 만드는 일(파일 여러 개)은 저마다 새 줄이다 — 보내는 중인 자리는 나눠 쓰지 않는다.
  if (slot?.busy) return post(newId());
  if (!slot || slot.print !== mark || now() - slot.at > KEEP_MS) { slot = {id: newId(), print: mark, at: now(), busy: false}; slots.set(key, slot); }
  const drop = () => { if (slots.get(key) === slot) slots.delete(key); };
  slot.busy = true;
  try { const out = await post(slot.id); drop(); return out; }
  catch (error) {
    slot.at = now();
    if (statusOf(error) === 409) { // 이미 있는 id: 앞서 보낸 내 저장이 들어가 있었는지 그 id를 읽어 가린다
      let row;
      try { row = await read(slot.id); } catch (cause) { throw unknownError(cause); } // 읽지 못함: 모름(같은 id로 다시 시도)
      drop();
      if (row) return row;
      throw error;
    }
    if (outcomeUnknown(error)) throw unknownError(error);
    throw error;
  } finally { slot.busy = false; }
}
// 사용자가 그 입력을 버렸다(창 닫기·비우기): 다음 글은 새 id.
export const dropOnce = key => { slots.delete(key); };
