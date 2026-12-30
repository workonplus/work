// 드라이브 첫 열기를 1초 안에(요청 5422). 드라이브의 첫 그림은 연결 상태(서버 함수 cloud-files status)를 받아야 정해지는데, 그 한 번이 첫 열기에서 가장 오래 걸렸다.
// - 앱을 켜고 첫 화면이 뜬 뒤 그 물음 하나만 먼저 보내 둔다(open-ahead.mjs). 드라이브가 처음 열릴 때 그 답을 그대로 쓴다 — 물음 수·받는 양은 늘지 않고 때만 앞당긴다.
//   답은 메모리에만, 한 번만 쓰고, 사람·작업공간이 다르거나 오래됐으면 버린다(화면이 전처럼 새로 묻는다). 저장으로 알리지 않는 읽기(readOnly)이고 줄을 서지 않는다 — 뒷줄에 두면 누른 뒤에도 앞의 긴 부름(사진 주소 등) 뒤에 갇힌다.
// - '내 PC' 문(바구니 PC 앱)은 첫 그림을 붙들지 않는다: 그 문은 답하기 전에 스스로 인터넷으로 로그인을 확인하고, 답이 없는 번호는 하나에 1.5초씩 기다린다.
//   DOOR_MS 안에 오면 첫 그림에 함께, 늦으면 나무 맨 끝 상자와 미리 잡아 둔 단추 자리에 나중에 들어온다(다른 줄은 움직이지 않는다).
export const STATUS_HOLD_MS = 60000, DOOR_MS = 300, EARLY_WAIT_MS = 1000;
const FN = '/functions/v1/cloud-files';
const scopeOf = rt => { const c = rt?.context?.read?.(); return c?.user?.id && c?.workspace?.id ? `${c.user.id}:${c.workspace.id}` : ''; };
let held = null;
// 물어 둔 사이 이 탭에서 연결을 끊었으면 그 답은 옛것이다(runtime-client.js가 저장 뒤 알린다).
globalThis.window?.addEventListener?.('kptu:api-saved', e => { if (e.detail?.action === 'disconnect') held = null; });
export function askStatusAhead(rt, now = Date.now()) {
  const scope = scopeOf(rt);
  if (!scope || held?.scope === scope && now - held.at < STATUS_HOLD_MS) return false;
  const mine = held = {scope, at: now, job: rt.api(FN, {method: 'POST', body: {action: 'status'}, readOnly: true, turn: false, singleFlight: false, timeoutMs: 30000})};
  mine.job.catch(() => { if (held === mine) held = null; });
  return true;
}
/** 미리 물어 둔 답(약속). 없거나 남의 것·오래된 것이면 null. 한 번 주면 비운다. */
export function takeStatus(rt, now = Date.now()) {
  const got = held; held = null;
  return got && got.scope === scopeOf(rt) && now - got.at < STATUS_HOLD_MS ? got.job : null;
}
/** job을 ms까지만 기다린다(그 뒤에도 job은 계속된다). */
export const waitUpTo = (job, ms) => { let timer; return Promise.race([Promise.resolve(job).catch(() => {}), new Promise(go => { timer = setTimeout(go, ms); })]).finally(() => clearTimeout(timer)); };
// 연결 상태로 읽을 수 있는 답인가: 저장소 하나라도 연결 여부를 말한다. 빈 답·다른 모양(옛 판 서버, 잠깐 다른 것이 답함)을 그대로 쓰면 '연결된 저장소 없음'으로 굳어 나무에 상자가 하나도 안 그려진다.
export const saysLinks = d => ['od', 'gd'].some(name => typeof d?.[name]?.connected === 'boolean');
/** 첫 열기의 연결 상태: 먼저 물어 둔 답이 쓸 만하면 그것, 아니면(없음·실패·다른 모양) 바로 ask()로 새로 묻는다. EARLY_WAIT_MS 안에 안 오면 함께 묻고 먼저 온 쓸 만한 답을 쓴다. */
// 먼저 온 답이 '아무 저장소도 연결 안 됨'이면 믿지 않고 새로 묻는다: 그 사이 연결했을 수 있고, 그대로 쓰면 저장소가 하나도 없는 화면으로 굳는다.
const someLinked = d => ['od', 'gd'].some(name => d?.[name]?.connected === true);
export async function firstStatus(rt, ask, wait = EARLY_WAIT_MS) {
  const early = takeStatus(rt)?.then(d => someLinked(d) ? d : null, () => null);
  if (!early) return ask();
  const got = await Promise.race([early, waitUpTo(early, wait)]);
  if (got) return got;
  const asked = ask();
  return Promise.race([asked, early.then(d => d || asked)]).catch(async e => await early || Promise.reject(e));
}
