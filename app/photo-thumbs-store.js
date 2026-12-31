// 작은 사진의 바깥 저장(Cloudflare, 이슈 #5560, docs/design/big-data-off-supabase.md 7~9절). photo-thumbs.js가 쓸 때만 받는다.
// - 넣기·지우기(syncKeys): 이름만 Edge store-copy에 알린다. 그림은 서버가 Supabase 표에서 읽어 보내므로 두 곳이 갈라지지 않는다.
// - 받기(readKeys): Worker에 로그인 열쇠로 묻는다. 작업공간은 보내지 않는다(서버가 정함). 없거나 답이 없으면 빈칸으로 돌려주고, 부르는 쪽이 전부터 있던 길로 간다.
export const STORE_ORIGIN = 'https://store.bokdoong.com', READ = 12, SYNC = 20, WAIT_MS = 6000, REST_MS = 300000;
const KEY = /^[A-Za-z0-9_-]{10,128}$/;
const parts = (list, size) => Array.from({length: Math.ceil(list.length / size)}, (_, i) => list.slice(i * size, (i + 1) * size));
export async function syncKeys(keys, rt = window.KPTURuntime) {
  for (const part of parts([...new Set(keys)].filter(k => KEY.test(k)), SYNC)) {
    const got = await rt.api('/functions/v1/store-copy', {method: 'POST', body: {action: 'sync', keys: part}, singleFlight: false});
    if (got?.off) return;
  }
}
let restUntil = 0; // Worker가 답하지 않거나 한도를 넘으면 5분 동안 묻지 않는다(장마다 기다리지 않게)
/** Map(이름 → base64 WebP). 받은 것만 들어 있다. */
export async function readKeys(keys, rt = window.KPTURuntime, {fetcher = globalThis.fetch, now = Date.now} = {}) {
  const out = new Map(), list = keys.filter(k => KEY.test(k));
  if (!list.length || now() < restUntil || !(await rt.session.ensure())) return out;
  const token = rt.session.read()?.access_token;
  if (!token) return out;
  await Promise.all(parts(list, READ).map(async part => {
    try {
      const res = await fetcher(`${STORE_ORIGIN}/thumbs/get`, {method: 'POST', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body: JSON.stringify({keys: part}), credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(WAIT_MS)});
      if (!res.ok) throw new Error('store');
      const got = await res.json();
      for (const r of Array.isArray(got?.rows) ? got.rows : []) if (part.includes(r?.key) && typeof r.image === 'string') out.set(r.key, r.image);
    } catch { restUntil = now() + REST_MS; }
  }));
  return out;
}
