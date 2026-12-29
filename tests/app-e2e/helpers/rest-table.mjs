// CC151-B: PostgREST 읽기(GET) 흉내. 주소에 적힌 조건을 하나도 빼지 않고 지킨다 — 모르는 조건이면 던진다(조용히 다 주면 '필요한 만큼만 읽었는데 내용이 같은가'를 볼 수 없다).
// 조건: eq·neq·in·is.null·not.*·gte·lte·gt·lt·like·ilike·cs(JSON 담김), or=(…)·and=(…)(겹쳐 쓰기), 묶어 읽은 줄의 칸(note.kind=…), order, limit(서버 상한 1000)·offset, select(칸 고르기).
// 단위 시험(rt.api 흉내)과 화면 시험(speed-server.mjs answer)이 같이 쓴다. 기기·망을 쓰지 않는다.
const SKIP = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
export const SERVER_MAX = 1000;
// 'a,b(c,d),"e,f"' → 맨 바깥 쉼표로 자른 조각.
export function splitTop(text) {
  const out = []; let depth = 0, quoted = false, cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { cur += c; if (c === '\\') cur += text[++i] ?? ''; else if (c === '"') quoted = false; continue; }
    if (c === '"') quoted = true; else if (c === '(') depth++; else if (c === ')') depth--;
    if (c === ',' && !depth) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
const plain = v => /^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/gs, '$1') : v;
const get = (row, key) => {
  if (key.includes('->>')) { const [at, name] = key.split('->>'); return row[at]?.[name]; }
  return key.split('.').reduce((o, k) => o?.[k], row);
};
const likeRe = (pattern, flags) => new RegExp('^' + [...pattern].map(c => c === '*' || c === '%' ? '[^]*' : c === '_' ? '[^]' : c.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$', flags);
function test(value, op) {
  if (op.startsWith('not.')) return !test(value, op.slice(4));
  const at = op.indexOf('.'), name = op.slice(0, at), raw = op.slice(at + 1);
  if (name === 'is') return raw === 'null' ? value == null : String(value) === raw;
  if (value == null) return false; // SQL null은 어떤 견줌에도 참이 아니다
  if (name === 'in') { const set = new Set(splitTop(raw.slice(1, -1)).map(plain)); return set.has(String(value)); }
  if (name === 'cs') { const want = JSON.parse(raw), has = (a, b) => Array.isArray(b) ? Array.isArray(a) && b.every(y => a.some(x => has(x, y))) : b && typeof b === 'object' ? !!a && typeof a === 'object' && !Array.isArray(a) && Object.keys(b).every(k => has(a[k], b[k])) : a === b; return has(value, want); }
  const want = plain(raw), a = String(value);
  switch (name) {
    case 'eq': return a === want;
    case 'neq': return a !== want;
    case 'gte': return a >= want; case 'lte': return a <= want; case 'gt': return a > want; case 'lt': return a < want;
    case 'like': return likeRe(want, 'u').test(a);
    case 'ilike': return likeRe(want, 'iu').test(a);
    default: throw Error(`rest-table: 모르는 조건 ${name}`);
  }
}
function tree(text) { // or=(…) 안의 한 조각 → 줄 → 참/거짓
  const group = /^(not\.)?(or|and)\((.*)\)$/s.exec(text);
  if (group) { const list = splitTop(group[3]).map(tree), hit = group[2] === 'or' ? row => list.some(f => f(row)) : row => list.every(f => f(row)); return group[1] ? row => !hit(row) : hit; }
  const m = /^([\w.>-]+?)\.((?:not\.)?(?:eq|neq|in|is|gte|lte|gt|lt|like|ilike)\..*)$/s.exec(text);
  if (!m) throw Error(`rest-table: 읽지 못한 조건 ${text}`);
  return row => test(get(row, m[1]), m[2]);
}
export function restRows(tables, address) {
  const url = new URL(address, 'https://rest.invalid'), table = url.pathname.replace(/^\/rest\/v1\//, ''), q = url.searchParams;
  if (!Object.hasOwn(tables, table)) return undefined;
  let rows = tables[table];
  for (const [key, raw] of q) {
    if (SKIP.has(key)) continue;
    const hit = key === 'or' || key === 'and' ? tree(key + raw) : row => test(get(row, key), raw);
    rows = rows.filter(hit);
  }
  const order = (q.get('order') || '').split(',').filter(Boolean).map(o => { const [key, ...how] = o.split('.'); return {key, down: how.includes('desc'), last: how.includes('nullslast') || (!how.includes('desc') && !how.includes('nullsfirst'))}; });
  if (order.length) rows = [...rows].sort((a, b) => {
    for (const {key, down, last} of order) {
      const x = get(a, key), y = get(b, key);
      if (x == null && y == null) continue;
      if (x == null || y == null) return (x == null) === last ? 1 : -1;
      if (x !== y) return (x < y ? -1 : 1) * (down ? -1 : 1);
    }
    return 0;
  });
  const from = Number(q.get('offset') || 0), limit = Math.min(SERVER_MAX, Number(q.get('limit') || SERVER_MAX)), page = rows.slice(from, from + limit);
  const select = q.get('select') || '*';
  if (/[(*:]/.test(select)) return page;
  const cols = select.split(',');
  return page.map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? null])));
}
