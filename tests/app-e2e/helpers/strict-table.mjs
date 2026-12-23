// 앱 점검 03: 한 표를 서버(PostgREST)처럼 흉내 낸다 — 주소에 붙은 조건(eq.·is.null)이 모두 맞는 줄만 고치고, 고친 줄만 돌려준다(없으면 0줄).
// 화면이 '그 칸이 그대로일 때만' 저장하는지 보는 시험에 쓴다. rows = 줄들(시험이 직접 바꾸면 '다른 기기에서 고침'), patches = 실제로 들어간 고침.
const SKIP = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
const fits = (row, q) => [...q].every(([k, v]) => SKIP.has(k) || k.includes('.') || k === 'or' || (v === 'is.null' ? row[k] == null
  : v === 'not.is.null' ? row[k] != null : v.startsWith('eq.') ? String(row[k] ?? '\0') === v.slice(3) : v.startsWith('in.(') ? v.slice(4, -1).split(',').includes(String(row[k])) : true));
export async function strictTable(page, name, rows, {read = null} = {}) {
  const s = {rows, patches: [], fail: 0, cut: 0, wait: null};
  await page.route(new RegExp(`/rest/v1/${name}(\\?|$)`), async route => {
    await s.wait?.(); // 시험이 답을 붙잡아 둔다
    const req = route.request(), q = new URL(req.url()).searchParams, method = req.method();
    if (method === 'GET') { const out = read?.(q, s.rows); return route.fulfill({json: out ?? (Number(q.get('offset') || 0) ? [] : s.rows.filter(r => fits(r, q)))}); }
    if (method !== 'PATCH') return route.fallback();
    if (s.fail) { s.fail--; return route.fulfill({status: 500, json: {message: '합성 실패'}}); }
    const body = req.postDataJSON(), hit = s.rows.filter(r => fits(r, q));
    if (hit.length) s.patches.push(body);
    hit.forEach(r => Object.assign(r, structuredClone(body)));
    if (s.cut) { s.cut--; return route.abort(); } // 서버에는 들어갔는데 답이 끊김
    return route.fulfill({json: hit});
  });
  return s;
}
