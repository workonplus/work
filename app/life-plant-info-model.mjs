// 식물 정보 카드(요청 4910번, 설계 docs/design/plant-info.md, 확정 시안 docs/design/approved/plant-info.html) — 화면 없는 계산 한 곳.
// 저장은 식물 노트 metadata.plant(새 칸 없음): {sci, family, origin, life, size, winter, tmin, tmax, year, grow, story, q, at, mine, tried, tq}.
// q = 채울 때 쓴 이름, at = AI가 마지막으로 채운 때(ISO), mine = 사람이 고친 칸 이름 목록(다시 채우기에서 덮지 않음).
// tried = AI에 묻기 직전에 적는 '시도한 때'(ISO), tq = 그때 쓴 이름. tried 뒤에 at이 없으면 실패(또는 도중에 끊김) — 따로 실패 표시를 쓰지 않아 끊겨도 기록이 맞다.
// 칸 검사 기준은 서버(supabase/functions/plant-info/model.mjs)와 같다. 앱에서도 다시 본다(사람이 고친 값·옛 값).

export const TEXT_FIELDS = Object.freeze({sci: 80, family: 20, origin: 40, life: 30, size: 60, year: 80, grow: 60, story: 400});
export const WINTER_PLACES = Object.freeze(['실외 노지', '실외 화분', '베란다', '실내']);
export const FIELDS = Object.freeze([...Object.keys(TEXT_FIELDS), 'winter', 'tmin', 'tmax']);
export const BG_DAILY = 10; // 빈 식물을 차례로 채우는 길의 하루 그루 수(서울 날짜, 서버에 적힌 시도 기준). 새 식물·연 식물은 상한과 상관없이 채우지만 그날 센 수에는 든다.
const BLANK = Object.freeze({sci: '', family: '', origin: '', life: '', size: '', winter: '', tmin: null, tmax: null, year: '', grow: '', story: '', q: '', at: '', mine: [], tried: '', tq: ''});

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
  const time = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : '');
  out.q = clean(p.q); out.at = time(p.at); out.tried = time(p.tried); out.tq = clean(p.tq);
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

// 지금 저절로 물어도 되나: 채울 차례이고, 오늘(서울) 같은 이름으로 이미 물어보지 않았을 때만. 실패한 식물은 다음 날 다시.
export function canTry(note, {today}) {
  if (!needsFill(note)) return false;
  const info = readInfo(note);
  return !(info?.tried && seoulDayOf(info.tried) === today && nameKey(info.tq) === nameKey(note?.title));
}
// 묻기 직전에 저장할 정보: 다른 칸은 그대로, 시도한 때와 이름만.
export const markTry = (old, {name, now = new Date().toISOString()} = {}) => ({...(old || BLANK), tried: now, tq: clean(name)});

// AI 답 + 지금 정보 → 저장할 새 정보. 사람이 고친 칸(mine)은 그대로 둔다.
export function mergeFill(old, got, {name, now = new Date().toISOString()} = {}) {
  const base = old ? {...old} : {}, mine = new Set(old?.mine || []), out = {};
  const empty = k => (k === 'tmin' || k === 'tmax' ? null : '');
  for (const k of FIELDS) out[k] = (mine.has(k) ? base[k] : got?.[k]) ?? empty(k);
  return {...out, q: clean(name), at: now, mine: [...mine], tried: old?.tried || '', tq: old?.tq || ''};
}

// 사람이 줄 하나를 고침: 값들을 넣고 그 칸들을 mine에 더한다. 기온 글('−5', '35')은 정수로.
export function editInfo(old, values) {
  const base = {...(old || BLANK)};
  const mine = new Set(base.mine || []);
  for (const [k, v] of Object.entries(values)) {
    if (!FIELDS.includes(k)) continue;
    if (k === 'tmin' || k === 'tmax') base[k] = tempIn(v);
    else if (k === 'winter') base[k] = WINTER_PLACES.includes(v) ? v : '';
    else base[k] = [...clean(v)].slice(0, TEXT_FIELDS[k]).join('');
    mine.add(k);
  }
  if (base.tmin != null && base.tmax != null && base.tmin > base.tmax) { [base.tmin, base.tmax] = [base.tmax, base.tmin]; mine.add('tmin').add('tmax'); }
  return {...base, mine: [...mine]};
}
// 고치는 칸을 닫을 때: 연 때의 글(opened)과 달라진 칸만. 열어 보기만 한 칸·그사이 AI가 채운 칸은 들어가지 않는다.
export const changedValues = (opened, values) => Object.fromEntries(Object.entries(values).filter(([k, v]) => String(v ?? '') !== String(opened?.[k] ?? '')));
// 식물 합치기: 남는 식물(keep)의 빈 칸만 합칠 식물(from) 값으로. 사람이 일부러 비운 칸(mine)은 그대로, 기온은 둘 다 비었을 때만 함께. 바뀔 것이 없으면 null.
export function joinInfo(keep, from) {
  if (!from) return null;
  const out = {...(keep || BLANK)}, mine = new Set(out.mine), blank = k => (out[k] === '' || out[k] == null) && !mine.has(k);
  const keys = FIELDS.filter(k => k !== 'tmin' && k !== 'tmax' && blank(k)).concat(blank('tmin') && blank('tmax') ? ['tmin', 'tmax'] : []).filter(k => from[k] !== '' && from[k] != null);
  for (const k of keys) { out[k] = from[k]; if (from.mine.includes(k)) mine.add(k); }
  return keys.length ? {...out, mine: [...mine]} : null;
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
// 오늘 물어본(시도했거나 채운) 그루 수. 받은 줄 = {tried, at}.
export const triesOn = (rows, today) => (rows || []).filter(r => [r?.tried, r?.at].some(v => v && seoulDayOf(v) === today)).length;
// 오늘 저절로 채울 수 있는 남은 그루 수.
export const roomLeft = (rows, today, cap = BG_DAILY) => Math.max(0, cap - triesOn(rows, today));
// 남은 자리가 이 수 이하로 줄면 채우기 전에 서버를 다시 읽는다(그 위에서는 처음 읽은 수에서 줄여 가며 쓴다).
export const ROOM_RECHECK = 2;
// 빈 식물 차례로 채우기: 오늘 물어본 그루 수를 빼고 남은 만큼, 지금 물어도 되는 식물(이번 접속에 해 본 것 제외) id. 한 번도 안 물은 식물 먼저, 그다음 오래전에 실패한 것부터.
export function backlog(notes, {today, tried = new Set(), cap = BG_DAILY} = {}) {
  const all = notes || [], room = Math.max(0, cap - triesOn(all.map(readInfo), today)), last = n => readInfo(n)?.tried || '';
  return all.filter(n => !tried.has(n.id) && canTry(n, {today}) && !readInfo(n)?.at).sort((a, b) => last(a).localeCompare(last(b))).slice(0, room).map(n => n.id);
}
