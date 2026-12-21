// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html) — 화면 없는 계산 한 곳.
// 저장은 식물 노트 metadata.plant(새 칸 없음): {sci, family, origin, life, size, winter, tmin, tmax, year, grow, story, q, at, mine}.
// q = 채울 때 쓴 이름, at = AI가 마지막으로 채운 때(ISO), mine = 사람이 고친 칸 이름 목록(다시 채우기에서 덮지 않음).
// 칸 검사 기준은 서버(supabase/functions/plant-info/model.mjs)와 같다. 앱에서도 다시 본다(사람이 고친 값·옛 값).

export const TEXT_FIELDS = Object.freeze({sci: 80, family: 20, origin: 40, life: 30, size: 60, year: 80, grow: 60, story: 400});
export const WINTER_PLACES = Object.freeze(['실외 노지', '실외 화분', '베란다', '실내']);
export const FIELDS = Object.freeze([...Object.keys(TEXT_FIELDS), 'winter', 'tmin', 'tmax']);
export const BG_DAILY = 10; // 빈 식물을 차례로 채우는 길의 하루 그루 수(서울 날짜). 새 식물·연 식물은 따로.

const clean = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');
const temp = v => (typeof v === 'number' && Number.isInteger(v) && v >= -40 && v <= 50 ? v : null);
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const nameKey = v => clean(v).toLowerCase();

// 노트 → 정보(모양 맞춘 사본). 없으면 null.
export function readInfo(note) {
  const p = plain(note?.metadata) && plain(note.metadata.plant) ? note.metadata.plant : null;
  if (!p) return null;
  const out = {};
  for (const [k, max] of Object.entries(TEXT_FIELDS)) { const s = clean(p[k]); out[k] = [...s].length > max ? [...s].slice(0, max).join('') : s; }
  out.winter = WINTER_PLACES.includes(p.winter) ? p.winter : '';
  out.tmin = temp(p.tmin); out.tmax = temp(p.tmax);
  out.q = clean(p.q); out.at = typeof p.at === 'string' && Number.isFinite(Date.parse(p.at)) ? p.at : '';
  out.mine = Array.isArray(p.mine) ? [...new Set(p.mine.filter(k => FIELDS.includes(k)))] : [];
  return out;
}
export const hasFacts = info => !!info && FIELDS.some(k => info[k] !== '' && info[k] != null);

// 저절로 채울 차례인가: 한 번도 안 채웠거나, 이름이 채울 때 이름과 다르다(이름을 새로 적음).
export function needsFill(note) {
  const name = nameKey(note?.title); if (!name) return false;
  const info = readInfo(note);
  return !info?.at || nameKey(info.q) !== name;
}

// AI 답 + 지금 정보 → 저장할 새 정보. 사람이 고친 칸(mine)은 그대로 둔다.
export function mergeFill(old, got, {name, now = new Date().toISOString()} = {}) {
  const base = old ? {...old} : {}, mine = new Set(old?.mine || []), out = {};
  const empty = k => (k === 'tmin' || k === 'tmax' ? null : '');
  for (const k of FIELDS) out[k] = (mine.has(k) ? base[k] : got?.[k]) ?? empty(k);
  return {...out, q: clean(name), at: now, mine: [...mine]};
}

// 사람이 줄 하나를 고침: 값들을 넣고 그 칸들을 mine에 더한다. 기온 글('−5', '35')은 정수로.
export function editInfo(old, values) {
  const base = old ? {...old} : {sci: '', family: '', origin: '', life: '', size: '', winter: '', tmin: null, tmax: null, year: '', grow: '', story: '', q: '', at: '', mine: []};
  const mine = new Set(base.mine || []);
  for (const [k, v] of Object.entries(values)) {
    if (!FIELDS.includes(k)) continue;
    if (k === 'tmin' || k === 'tmax') base[k] = tempIn(v);
    else if (k === 'winter') base[k] = WINTER_PLACES.includes(v) ? v : '';
    else base[k] = [...clean(v)].slice(0, TEXT_FIELDS[k]).join('');
    mine.add(k);
  }
  if (base.tmin != null && base.tmax != null && base.tmin > base.tmax) [base.tmin, base.tmax] = [base.tmax, base.tmin];
  return {...base, mine: [...mine]};
}
export function tempIn(v) {
  const s = String(v ?? '').replace(/[−–—]/g, '-').replace(/[℃°c\s]/gi, '');
  if (!/^-?\d{1,2}$/.test(s)) return null;
  return temp(Number(s));
}
const tempText = n => (n < 0 ? `−${-n}` : String(n));
export const winterRange = info => (info?.tmin != null && info?.tmax != null ? `(${tempText(info.tmin)}℃ ~ ${tempText(info.tmax)}℃)` : info?.tmin != null ? `(${tempText(info.tmin)}℃ ~)` : info?.tmax != null ? `(~ ${tempText(info.tmax)}℃)` : '');

// 카드 줄(시안 순서): key = 고칠 때 여는 칸들, parts = [{text, sci?}] (빈 칸은 빠짐), text = 고칠 때 보이는 한 줄.
export const ROWS = Object.freeze([
  {key: 'name', label: '이름', fields: ['sci', 'family']},
  {key: 'origin', label: '원산지', fields: ['origin', 'life']},
  {key: 'size', label: '크기', fields: ['size']},
  {key: 'winter', label: '겨울나기', fields: ['winter', 'tmin', 'tmax']},
  {key: 'year', label: '한 해', fields: ['year']},
  {key: 'grow', label: '번식', fields: ['grow']},
]);
export function rowParts(info, key) {
  if (!info) return [];
  if (key === 'name') return [info.sci && {text: info.sci, sci: true}, info.family && {text: info.family}].filter(Boolean);
  if (key === 'origin') return [info.origin, info.life].filter(Boolean).map(text => ({text}));
  if (key === 'winter') { const w = [info.winter ? `서울 ${info.winter}` : '', winterRange(info)].filter(Boolean).join(' '); return w ? [{text: w}] : []; }
  return info[key] ? [{text: info[key]}] : [];
}
// 고치는 칸 이름(화면 말).
export const FIELD_LABEL = Object.freeze({sci: '학명', family: '과', origin: '원산지', life: '생활형', size: '크기', winter: '서울 겨울나기', tmin: '최저 ℃', tmax: '최고 ℃', year: '한 해', grow: '번식', story: '이야기'});

// 자세히 링크(저장하지 않고 이름·학명으로 만든다). 학명이 없으면 영어 위키는 뺀다.
export function infoLinks(name, info) {
  const n = clean(name), sci = clean(info?.sci).replace(/\s*'.*$/, '').trim(); if (!n) return [];
  return [
    {label: '위키백과', href: `https://ko.wikipedia.org/wiki/${encodeURIComponent(n)}`},
    sci && {label: 'Wikipedia', href: `https://en.wikipedia.org/wiki/${encodeURIComponent(sci.replace(/ /g, '_'))}`},
    {label: '국가생물종지식정보', href: `https://www.nature.go.kr/kbi/plant/pilbk/selectPlantPilbkList.do?searchWrd=${encodeURIComponent(n)}`},
  ].filter(Boolean);
}

// 서울 날짜(YYYY-MM-DD).
export const seoulDayOf = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10) : ''; };
// 빈 식물 차례로 채우기: 오늘 AI가 채운 그루 수를 빼고 남은 만큼, 아직 채울 차례인 식물(이번 접속에 해 본 것 제외) id. 차례 = 받은 목록 차례.
export function backlog(notes, {today, tried = new Set(), cap = BG_DAILY} = {}) {
  const done = (notes || []).filter(n => { const i = readInfo(n); return i?.at && seoulDayOf(i.at) === today; }).length;
  const room = Math.max(0, cap - done);
  return (notes || []).filter(n => !tried.has(n.id) && needsFill(n) && !readInfo(n)?.at).slice(0, room).map(n => n.id);
}
