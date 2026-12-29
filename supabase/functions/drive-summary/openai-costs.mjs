// AI-비용보기 7단계(요청 #5421 ③): OpenAI 실제 청구액.
// - 공식 문서(2026-12-29 확인): GET https://api.openai.com/v1/organization/costs — 관리자 열쇠(Admin key), 하루 단위(UTC) 금액(달러).
//   https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs/
// - 부르는 주소는 이 한 곳뿐이고, 답에서 날짜·금액 숫자만 꺼낸다. 열쇠·답 원문은 로그·응답·표에 남기지 않는다.
// - 부르는 쪽(core.mjs)이 작업공간 소유자(JWT)를 확인한 뒤에만 부른다.
// - 저장: 이미 있는 표 app_ai_cost_entries의 kind 'bill'(그 달 1일) — 소유자 토큰 + anon 키(소유자 RLS)로 넣는다. 새 표·새 권한 없음.
//   마지막으로 읽은 시각은 그 줄의 created_at이고, 6시간 안이면 다시 부르지 않는다(하루 최대 4번).
//   달 중간에 읽은 줄(그 달 안에 만들어진 줄)만 새 줄로 바꾸고, 달이 끝난 뒤 만들어진 줄(확정·손으로 넣은 청구)은 지우지 않는다.
// - 금액은 OpenAI 계정 전체(Web2 밖 사용 포함)다. 세금 포함 여부는 문서에 없다. 달 경계는 UTC라 서울 날짜와 9시간 어긋날 수 있다.
import { KRW_PER_USD } from '../_shared/ai-prices.mjs';
import { readBoundedJson } from '../_shared/bounded-json.mjs';

export const OPENAI_COSTS_URL = 'https://api.openai.com/v1/organization/costs';
export const ACTUAL_EVERY_MS = 6 * 3600000;
const STALE_MS = 3 * 86400000, SETTLE_MS = 2 * 86400000, MAX_PAGES = 3, TIMEOUT_MS = 8000;
const KEY = /^[\x21-\x7e]{20,400}$/;
const AMOUNT_MAX = 100_000_000;

const monthStart = (month, n = 0) => { const [y, m] = month.split('-').map(Number); return Date.UTC(y, m - 1 + n, 1); };
const monthKey = ms => `${new Date(ms).toISOString().slice(0, 7)}-01`;
const madeAt = e => Date.parse(String(e?.created_at ?? ''));
const billsOf = (entries, month) => entries.filter(e => e?.provider === 'openai' && e?.kind === 'bill' && e.month === month)
  .sort((a, b) => madeAt(b) - madeAt(a));

// 달별 달러 합. 거절(401·403)이면 'rejected', 그 밖의 실패·모양 틀림이면 'unavailable'을 던진다.
export async function fetchOpenAiCosts({ fetcher, adminKey, startMs, endMs }) {
  const sums = new Map();
  let page = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const q = new URLSearchParams({ start_time: String(Math.floor(startMs / 1000)), end_time: String(Math.floor(endMs / 1000)), bucket_width: '1d', limit: '62' });
    if (page) q.set('page', page);
    let body;
    try {
      const r = await fetcher(`${OPENAI_COSTS_URL}?${q}`, { headers: { Authorization: `Bearer ${adminKey}` }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!r.ok) {
        try { await r.body?.cancel(); } catch { /* ignore */ }
        throw new Error(r.status === 401 || r.status === 403 ? 'rejected' : 'unavailable');
      }
      body = await readBoundedJson(r, { maxBytes: 512 * 1024 });
    } catch (e) { throw new Error(e?.message === 'rejected' ? 'rejected' : 'unavailable'); }
    if (!Array.isArray(body?.data)) throw new Error('unavailable');
    for (const bucket of body.data) {
      if (!Number.isSafeInteger(bucket?.start_time) || !Array.isArray(bucket.results)) throw new Error('unavailable');
      const month = monthKey(bucket.start_time * 1000);
      for (const r of bucket.results) {
        const raw = r?.amount?.value, value = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
        if (!Number.isFinite(value) || String(r.amount.currency).toLowerCase() !== 'usd') throw new Error('unavailable');
        sums.set(month, (sums.get(month) || 0) + value);
      }
    }
    if (body.has_more !== true) return sums;
    if (typeof body.next_page !== 'string' || !body.next_page) throw new Error('unavailable');
    page = body.next_page;
  }
  throw new Error('unavailable');
}

/**
 * 이번 달 실제 청구를 준비한다. 어떤 경우에도 던지지 않는다.
 * memo: 함수 인스턴스마다 하나({}). 실패했거나 표에 못 넣었을 때도 6시간 안에는 OpenAI를 다시 부르지 않게 한다.
 * @returns {Promise<{ entries: any[], actual: { state: 'ok'|'waiting'|'no_key'|'rejected'|'unavailable', read_at: string|null } }>}
 */
export async function withOpenAiActual({ fetcher, adminKey, baseUrl, anonKey, userAuthorization, workspaceId, entries, now, month, memo }) {
  const at = now.getTime(), current = billsOf(entries, month);
  // 실제를 믿을 수 없을 때는 이번 달 줄을 빼고 추정만 보인다.
  const estimateOnly = state => ({ entries: entries.filter(e => !current.includes(e)), actual: { state, read_at: null } });
  const use = (list, readAt) => ({ entries: list, actual: { state: 'ok', read_at: new Date(readAt).toISOString() } });
  const key = String(adminKey ?? '').trim();
  if (!key) return estimateOnly('no_key');
  if (!KEY.test(key)) return estimateOnly('rejected');

  const saved = current[0], savedAt = saved ? madeAt(saved) : NaN;
  const fallback = state => (state === 'unavailable' && at - savedAt < STALE_MS ? use(entries, savedAt) : estimateOnly(state));
  const mem = memo.month === month && at - memo.at < ACTUAL_EVERY_MS ? memo : null;
  if (mem && mem.state !== 'ok') return fallback(mem.state);
  if (at - savedAt < ACTUAL_EVERY_MS) return use(entries, savedAt);
  const row = (m, krw, ms) => ({ id: null, provider: 'openai', kind: 'bill', amount_krw: krw, month: m, created_at: new Date(ms).toISOString() });
  if (mem) return use([row(month, mem.krw, mem.at), ...entries], mem.at);

  const start = monthStart(month), prev = monthKey(monthStart(month, -1));
  let sums;
  try { sums = await fetchOpenAiCosts({ fetcher, adminKey: key, startMs: monthStart(month, -1), endMs: at }); }
  catch (e) {
    const state = e?.message === 'rejected' ? 'rejected' : 'unavailable';
    Object.assign(memo, { month, at, state, krw: 0 });
    console.warn(JSON.stringify({ fn: 'drive-summary', code: `openai_costs_${state}` }));
    return fallback(state);
  }
  const krwOf = m => Math.min(AMOUNT_MAX, Math.max(0, Math.round((sums.get(m) || 0) * KRW_PER_USD)));
  const added = [];
  const store = async (m, krw, old) => {
    added.push(row(m, krw, at));
    const headers = { apikey: anonKey, Authorization: userAuthorization, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
    const send = async (path, init) => {
      const r = await fetcher(`${baseUrl}/rest/v1/${path}`, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      try { await r.body?.cancel(); } catch { /* ignore */ }
      if (!r.ok) throw new Error('store');
    };
    try {
      await send('app_ai_cost_entries', { method: 'POST', body: JSON.stringify({ workspace_id: workspaceId, provider: 'openai', kind: 'bill', amount_krw: krw, month: m }) });
      const ids = old.map(e => e.id).filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id));
      if (ids.length) await send(`app_ai_cost_entries?workspace_id=eq.${encodeURIComponent(workspaceId)}&provider=eq.openai&kind=eq.bill&month=eq.${m}&id=in.(${ids.join(',')})`, { method: 'DELETE' });
    } catch { console.warn(JSON.stringify({ fn: 'drive-summary', code: 'openai_costs_store_failed' })); }
  };
  // 지난달: 끝나고 이틀 뒤(금액이 다 모인 뒤) 한 번만 확정한다.
  const past = billsOf(entries, prev);
  if (at >= start + SETTLE_MS && krwOf(prev) > 0 && !past.some(e => madeAt(e) >= start + SETTLE_MS)) await store(prev, krwOf(prev), past.filter(e => madeAt(e) < start));
  const krw = krwOf(month);
  // 이번 달 금액이 아직 없으면(달 첫날·집계 전) 0원을 실제로 보이지 않고 추정을 보인다.
  if (!krw) { Object.assign(memo, { month, at, state: 'waiting', krw: 0 }); const r = estimateOnly('waiting'); return { ...r, entries: [...added, ...r.entries] }; }
  await store(month, krw, current);
  Object.assign(memo, { month, at, state: 'ok', krw });
  return use([...added, ...entries], at);
}
