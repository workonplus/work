// 옷장 시트(요청 4756번, 설계 docs/design/wardrobe-sheet.md) — 화면·네트워크 없는 계산 한 곳.
// 시트 줄(글자 칸) → 옷 값, 줄과 옷 잇기, 사람이 수정한 칸 지키기. 시트 글은 자료일 뿐이다(여기서 뜻을 실행하지 않고, 화면은 글자로만 그린다).
// 이음은 코드로 한다: 옷 노트 metadata.wardrobe.sheet = {code, last:{칸 이름: 마지막으로 가져온 값}, at: 그때 종류 폴더, pic, photo, wear, body, ver?, from?}. pic·photo·wear(입은 그림)·body(기준 몸)는 사용자 드라이브 원본의 파일 id(가리키기만).
// ver = {자리: 그때 본 파일 내용의 지문}(달라지면 화면이 새 그림을 받음), from = {자리: 시트에 적힌 링크의 파일 id}(그 파일이 지워져 같은 이름의 새 파일로 갈아 끼웠을 때만).
import {optionOf, setValue, TEXT_MAX} from './note-props-model.mjs';
import {FIT, FITS, SEASONS, colorCss, measureNames, parseMeasure, parsePrice, propNamed, shapeOf} from './note-wardrobe-model.mjs';
import {PAST_DAY, PAST_MEMO, PAST_PRICE, REASON, REASON_MAX} from './life-past-model.mjs';
import {OLD, newerOf, wornFiles, wornName} from './wardrobe-worn-model.mjs';

export const ROWS_MAX = 500, GONE_MAX = 300, TITLE_MAX = 200;
export const NAME = '이름', KIND = '종류', SEASON = '계절', COLOR_NOTE = '색 자세히';
const MEASURES = Object.freeze([...new Set([...measureNames('상의'), ...measureNames('하의')])]);
// 종류 폴더마다 칸이 따로인 것(종류가 바뀌면 칸 id가 달라진다).
const PER_KIND = new Set([FIT, ...MEASURES]);
const TEXTS = Object.freeze(['브랜드', '사이즈', '재질', '특이사항', COLOR_NOTE]);
// 시트가 채우는 칸 가운데 옷장 폴더에 두는 것(핏·실측은 종류 폴더마다 따로 — note-wardrobe-model.mjs withMeasureProps).
export const ROOT_PROPS = Object.freeze(['브랜드', '사이즈', '가격', '산 날', '색', '재질', ...SEASONS, '두께', '특이사항', COLOR_NOTE]);
// 시트 제목 → 옷 칸 이름. 사진·그림·코드는 따로 읽는다.
const HEADS = new Map([['카테고리', KIND], ['제품명', NAME], ...['브랜드', '색', COLOR_NOTE, '사이즈', FIT, SEASON, '재질', '두께', '가격', '산 날', ...MEASURES, '특이사항', '코드', '사진', '그림'].map(n => [n, n]),
  ['처분', REASON], ['판 날', PAST_DAY], ['판 가격', PAST_PRICE], ['처분 이유', PAST_MEMO]]
  .map(([k, v]) => [k.replace(/\s/g, ''), v]));
// 지난 옷(요청 4851번): '처분'에 글이 있는 줄만 네 칸을 함께 읽는다. 사람이 앱에서 [다시 옷장으로]한 옷은 아래 '지금 값 = 마지막으로 가져온 값' 규칙이 지켜 준다.
const PASTS = Object.freeze([REASON, PAST_DAY, PAST_PRICE, PAST_MEMO]);
const DRIVE_ID = /^[A-Za-z0-9_-]{10,128}$/, CODE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u;
export const isFileId = v => typeof v === 'string' && DRIVE_ID.test(v);
const clean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (v, n) => [...v].slice(0, n).join('').trim();
export const codeKey = v => clean(v).toUpperCase();
export {clean as cleanText, cut as cutText, alike}; // 코디 탭(wardrobe-outfit-model.mjs)이 같이 쓴다

// ---------- 칸 글자 → 값(못 읽으면 undefined = 그 칸은 건드리지 않음) ----------
export function parseSeasons(raw) {
  const t = clean(raw).replace(/\s/g, '');
  if (/사계절|사철|전계절/.test(t)) return SEASONS.join('·');
  return SEASONS.filter(s => t.includes(s)).join('·') || undefined;
}
// 2026-03-05 · 2026.3.5 · 2026/3/5 · 2026년 3월 5일 · 시트 날짜 숫자(1899-12-30부터 센 날). 없는 날(2월 30일)은 버린다.
export function parseDay(raw) {
  const t = clean(raw), m = t.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[일.]?$/);
  let d = null;
  if (m) { d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return undefined; }
  else if (/^\d{5}(\.\d+)?$/.test(t) && +t >= 20000 && +t < 80000) d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5);
  return d && d.getUTCFullYear() >= 1950 && d.getUTCFullYear() <= 2100 ? d.toISOString().slice(0, 10) : undefined;
}
// 엑셀이 55.5를 55.50000000000001로 적는 일이 있어 둘째 자리로 맞춘다.
const decimal = raw => { const t = clean(raw).replace(/cm|㎝|\s/gi, ''); return /^\d+(\.\d+)?$/.test(t) ? String(Math.round(+t * 100) / 100) : t; };
function parseCell(name, raw) {
  const t = clean(raw); if (!t) return undefined;
  if (name === SEASON) return parseSeasons(t);
  if (name === '산 날' || name === PAST_DAY) return parseDay(t);
  if (name === REASON) return cut(t, REASON_MAX);
  if (name === '가격' || name === PAST_PRICE) return parsePrice(t.replace(/[₩￦]/g, '').replace(/\.0+$/, '')) ?? undefined;
  if (MEASURES.includes(name)) return parseMeasure(decimal(t)) ?? undefined;
  if (name === FIT) return FITS.includes(t) ? t : undefined;
  if (name === KIND || name === '색' || name === '두께') return cut(t, 20);
  if (name === '사이즈') return cut(t.replace(/^(\d+)\.0+$/, '$1'), TEXT_MAX); // 시트가 숫자로 본 82는 82.0으로 온다
  return cut(t, name === NAME ? TITLE_MAX : TEXT_MAX);
}
// 사진·그림 칸: 드라이브 링크나 파일 id면 {id}, 파일 이름이면 {name}. 다른 주소는 읽지 않는다.
export function parseFile(raw) {
  const t = clean(raw); if (!t) return null;
  if (/^https?:/i.test(t)) {
    let u; try { u = new URL(t); } catch { return null; }
    const id = /^(drive|docs)\.google\.com$/.test(u.hostname) ? u.pathname.match(/\/d\/([^/]+)/)?.[1] || u.searchParams.get('id') : null;
    return isFileId(id) ? {id} : null;
  }
  return /\.[a-z0-9]{2,5}$/i.test(t) ? {name: t} : isFileId(t) && t.length >= 25 ? {id: t} : {name: t};
}
export const PICS = Object.freeze(['pic', 'photo', 'wear', 'body']);
const bare = name => codeKey(String(name ?? '').replace(/\.[a-z0-9]{2,5}$/i, ''));

// 그림 폴더 파일 → {good, files: 이름(코드) → id, worn, old: 이름 끝이 _OLD인 옷 그림 id}. 입은 그림·기준 몸·_OLD는 이름으로 찾지 않는다.
// 같은 이름이 둘이면(확장자만 달라도) 가장 새 파일 — 옛 파일을 지우지 않고 또 올리는 일이 많다(입은 그림과 같은 규칙).
function folderFiles(pics) {
  const good = (pics || []).filter(f => isFileId(f?.id)), worn = wornFiles(good), files = new Map(), old = new Set();
  for (const f of good) if (OLD.test(bare(f.name)) && !wornName(bare(f.name).replace(OLD, '') + '.png')) old.add(f.id);
  for (const f of [...good].sort((a, b) => newerOf(b) - newerOf(a))) if (!worn.not.has(f.id)) for (const k of [bare(f.name), codeKey(f.name)]) if (k && !files.has(k)) files.set(k, f.id);
  return {good, files, worn, old};
}
// 서버가 알려 준 드라이브 파일의 지금 모습: ver = id → 내용 지문, time = id → 고친 시각, now = 지워졌거나 이름이 _OLD로 바뀐 id → 같은 이름의 새 파일 id, gone = 볼 수 없는 id, files = 이름 → id,
// names = 그림 폴더 파일 id → 이름(확장자·_OLD 뺌), who = 파일 id → 그 파일을 쓰는 옷 코드들(시트 줄 items와 옷 노트 notes에서). 끼울지는 swapOf가 정한다.
// 예전 서버 함수는 지문과 links를 주지 않는다 — 그러면 모두 비어 예전처럼만 움직인다.
export function fileNews(pics = [], links = [], {items = [], notes = []} = {}) {
  const folder = folderFiles(pics), out = {ver: new Map(), time: new Map(), now: new Map(), gone: new Set(), files: folder.files, names: new Map(), who: new Map()}, put = (id, f) => { if (typeof f.v === 'string' && f.v) out.ver.set(id, f.v.slice(0, 40)); if (f.time) out.time.set(id, f.time); };
  for (const f of pics || []) if (isFileId(f?.id)) put(f.id, f);
  for (const f of folder.good) if (!folder.worn.not.has(f.id) || folder.old.has(f.id)) { const name = bare(f.name).replace(OLD, ''), next = folder.files.get(name); out.names.set(f.id, name); if (folder.old.has(f.id) && next) out.now.set(f.id, next); }
  for (const f of Array.isArray(links) ? links : []) { if (!isFileId(f?.id)) continue; if (isFileId(f.now)) { out.now.set(f.id, f.now); put(f.now, f); } else if (f.gone === true) out.gone.add(f.id); else put(f.id, f); }
  const use = (id, code) => { if (isFileId(id)) out.who.set(id, (out.who.get(id) || new Set()).add(code)); };
  for (const i of items) { use(i.pic, i.key); use(i.photo, i.key); }
  for (const n of notes) { const s = sheetOf(n); if (s) for (const id of [s.pic, s.photo, s.from?.pic, s.from?.photo]) use(id, codeKey(s.code)); }
  return out;
}
// 그 파일(to)을 쓰는 다른 옷이 있나. from을 함께 쓰던 옷은 다른 옷으로 보지 않는다.
const usedByOther = (news, to, from, code) => [...news.who.get(to) || []].some(c => c !== code && !news.who.get(from)?.has(c));
// 옷 code의 파일 id를 갈아 끼울 새 파일, 없으면 null. 살아 있는 파일은 시트 링크가 이긴다 — 지워졌거나 이름이 _OLD로 바뀐 것만 끼운다.
// 다만 그림 폴더에서 이름이 그 옷의 코드 자체인 파일은 늘 같은 코드의 가장 새 파일. 다른 옷이 쓰는 파일, 두 옷의 옛 파일이 함께 가리키는 파일은 누구 것인지 몰라 끼우지 않는다.
export function swapOf(news, id, code) {
  if (!news || !id) return null;
  if (news.names.get(id) === code) { const next = news.files.get(code); return next && next !== id ? next : null; }
  const next = news.now.get(id); if (!next || news.names.get(next) === code) return next || null;
  if (usedByOther(news, next, id, code)) return null;
  const same = [...news.now].filter(([, to]) => to === next).map(([from]) => from), codes = new Set(same.flatMap(from => [...news.who.get(from) || []]));
  return same.length > 1 && codes.size > 1 ? null : next;
}
// 작은 사본을 다시 만들어야 할 파일: changed = 적어 둔 지문과 다른 것(지문을 모르던 사본은 무엇으로 만들었는지 알 수 없으니 한 번 새로), ask = 서버가 지문을 안 준 것(예전 함수) — 고친 시각으로 본다 [{id, time}],
// was = 이제 쓰지 않는 지문 [{id, ver, which(자리)}](그 지문으로 남긴 사본을 치운다).
export function staleFiles(notes = [], news) {
  const changed = new Set(), ask = new Map(), was = new Map();
  for (const n of notes) for (const which of PICS) {
    const id = sheetFile(n, which), had = sheetOf(n)?.ver?.[which], v = id && news.ver.get(id); if (!id) continue;
    if (v ? had !== v : news.now.has(id)) { changed.add(id); if (had) was.set(`${id} ${had} ${which}`, {id, ver: had, which}); } else if (!v && news.time.has(id)) ask.set(id, news.time.get(id));
  }
  return {changed: [...changed], ask: [...ask].filter(([id]) => !changed.has(id)).map(([id, time]) => ({id, time})), was: [...was.values()]};
}

// 시트 글자 줄들(첫 줄 = 제목) → {items:[{code, key, values, pic, photo}], noCode, twice, ready}. 제목은 이름으로만 찾는다(차례·빠진 열·모르는 열 상관없음).
// pics = 그림 폴더 파일 [{id,name,time,w,h}]. 입은 그림('-w')·기준 몸·_OLD는 옷의 대표 그림이 되지 않는다(wardrobe-worn-model.mjs).
// 같은 코드 두 줄이면 먼저 나온 줄만 쓴다. ready = 코드 열이 있나.
export function readItems(rows = [], pics = []) {
  const cols = new Map();
  (rows[0] || []).forEach((h, i) => { const name = HEADS.get(clean(h).replace(/[([（].*$/, '').replace(/\s/g, '')); if (name && !cols.has(name)) cols.set(name, i); });
  const out = {items: [], noCode: 0, twice: 0, ready: cols.has('코드')};
  if (!out.ready) return out;
  const {files, worn, old} = folderFiles(pics);
  const named = name => files.get(/\.(png|jpe?g|webp|gif)$/i.test(name) ? bare(name) : codeKey(name)) || files.get(bare(name));
  const fileOf = ref => (ref?.id && !worn.not.has(ref.id) ? ref.id : null) || (ref?.name && named(ref.name)) || null;
  const photoOf = ref => fileOf(ref) || (old.has(ref?.id) ? ref.id : null); // 이름이 _OLD로 바뀐 사진 링크는 mergeItem이 새 파일로 잇는다
  const seen = new Set();
  for (const row of rows.slice(1, ROWS_MAX + 1)) {
    const at = name => (cols.has(name) ? row?.[cols.get(name)] : ''), code = clean(at('코드')), key = codeKey(code);
    if (!CODE.test(code)) { if ((row || []).some(v => clean(v))) out.noCode++; continue; }
    if (seen.has(key)) { out.twice++; continue; }
    seen.add(key);
    const values = {};
    for (const name of cols.keys()) { if (name === '코드' || name === '사진' || name === '그림') continue; const v = parseCell(name, at(name)); if (v !== undefined && v !== '') values[name] = v; }
    if (!values[REASON]) for (const name of PASTS) delete values[name];
    out.items.push({code, key, values, pic: fileOf(parseFile(at('그림'))) || files.get(key) || null, photo: photoOf(parseFile(at('사진'))), wear: worn.wear.get(key) || null, body: worn.wear.has(key) ? worn.body : null});
  }
  return out;
}

// ---------- 옷 노트에 적힌 이음 ----------
export function sheetOf(note) {
  const s = note?.metadata?.wardrobe?.sheet;
  return s && typeof s === 'object' && !Array.isArray(s) && typeof s.code === 'string' && s.code ? s : null;
}
export const sheetFile = (note, which) => { const id = sheetOf(note)?.[which]; return isFileId(id) ? id : null; };

// 시트 종류 낱말 → 종류 고르기 하나(kindChoices 값). 같은 이름 → 같은 모양(니트 = 상의) → 없으면 null.
export function kindFor(word, choices = []) {
  const t = clean(word); if (!t) return null;
  const same = choices.find(c => c.name === t); if (same) return same;
  const shape = shapeOf(t); if (shape === 'hanger') return null;
  return choices.find(c => shapeOf(c.name) === shape) || (shape === 'hat' && choices.find(c => shapeOf(c.name) === 'acc')) || null; // 모자 폴더가 없던 옷장은 소품에
}
// 시트 색 낱말 → 그 옷장 색 칸의 항목 이름. 같은 이름 → 같은 색 계열(네이비 = 남색) → 없으면 undefined.
export function colorName(prop, word) {
  const options = prop?.options || [], t = clean(word), same = options.find(o => o.name === t); if (same) return same.name;
  const css = colorCss(t); return css ? options.find(o => colorCss(o.name) === css)?.name : undefined;
}
const tight = v => String(v ?? '').replace(/\s/g, '');
// 옷의 지금 값(칸 이름으로, 빈 값은 null). cloth = {title, props}, defs = 그 옷 폴더의 칸, kind = 종류 이름.
function nowOf(name, {title, props}, defs, kind) {
  if (name === NAME) return clean(title) || null;
  if (name === KIND) return kind || null;
  if (name === SEASON) return SEASONS.filter(s => props?.[propNamed(defs, s, 'check')?.id] === true).join('·') || null;
  const p = propNamed(defs, name), v = p && props?.[p.id];
  return v == null || v === '' ? null : p.type === 'select' ? optionOf(p, v)?.name ?? null : v;
}
// 시트 값을 그 옷장이 받는 값으로. 칸이 없거나 받지 못하는 낱말이면 undefined.
function wantOf(name, v, defs) {
  if (v === undefined || name === NAME || name === KIND) return v;
  if (name === SEASON) { const got = v.split('·').filter(s => propNamed(defs, s, 'check')).join('·'); return got || undefined; }
  const p = propNamed(defs, name); if (!p) return undefined;
  if (p.type === 'select') return name === '색' ? colorName(p, v) : (p.options || []).find(o => tight(o.name) === tight(v))?.name;
  const type = {number: 'number', text: 'string', date: 'string'}[p.type];
  return typeof v === type ? v : undefined;
}
function put(props, name, value, defs) {
  if (name === SEASON) return SEASONS.reduce((out, s) => { const p = propNamed(defs, s, 'check'); return p ? setValue(out, p.id, value && value.split('·').includes(s) ? true : null) : out; }, props);
  const p = propNamed(defs, name); if (!p) return props;
  return setValue(props, p.id, p.type === 'select' ? (p.options || []).find(o => o.name === value)?.id ?? null : value);
}
// 옷 한 벌에 시트 줄을 반영한 결과. note = 서버에서 막 읽은 옷(새 옷이면 null), from = {id, name, defs} 지금 종류 폴더, to = 시트 종류의 폴더(모르면 from).
// 돌려줌 {title, props, kind(옮길 종류 폴더 또는 null), sheet, changed(눈에 보이는 바뀜이 있나), same(쓸 것이 하나도 없나)}.
// 규칙: 빈 시트 칸·못 읽는 칸은 건드리지 않음 / 처음 잇는 칸은 비어 있을 때만 채움 / 그 뒤로는 지금 값이 마지막으로 가져온 값과 같을 때만 바꿈(다르면 사람이 수정한 것).
// news = fileNews() — 파일의 지문과, 지워지고 같은 이름으로 다시 올라온 파일.
export function mergeItem(note, item, from, to = null, news = null) {
  const old = sheetOf(note), last = {...(old && codeKey(old.code) === item.key ? old.last : null)};
  const base = {title: note?.title || '', props: note?.props || null}, word = note && from ? from.name : null;
  const take = (name, want, now, moved = false) => {
    if (want === undefined) return now;
    const first = !Object.hasOwn(last, name) || (moved && now === null), free = first ? now === null : now === last[name];
    last[name] = want;
    return free ? want : now;
  };
  const kindNow = word || null, kindNext = to ? take(KIND, to.name, kindNow) : kindNow;
  const place = to && kindNext === to.name && kindNext !== kindNow ? to : from || to, moving = !!note && place !== from;
  const defs = place?.defs || [], oldDefs = from?.defs || defs;
  // 사람이 앱에서 종류를 옮기면 핏·실측 칸이 새로 비어 있다 — 사람이 지운 것이 아니므로 다시 채운다.
  const movedByHand = !!old && !!from && typeof old.at === 'string' && old.at !== from.id;
  const title = take(NAME, item.values[NAME], nowOf(NAME, base, defs, null)) || (note ? base.title : cut([item.values['브랜드'], item.values[KIND]].filter(Boolean).join(' '), TITLE_MAX) || item.code);
  let props = base.props;
  for (const name of [SEASON, '색', '두께', '가격', '산 날', ...TEXTS, ...PER_KIND, ...PASTS]) {
    const now = nowOf(name, base, oldDefs, null), next = take(name, wantOf(name, item.values[name], defs), now, movedByHand && PER_KIND.has(name));
    if (next !== now || (moving && next !== null && PER_KIND.has(name))) props = put(props, name, next, defs);
  }
  // 그림이 잠깐 안 보여도 이음은 남는다. 시트 링크가 가리키는 파일이 살아 있으면 늘 그것(끼웠던 것도 되돌아옴). 지워졌거나 _OLD로 바뀌었으면 새 파일로 잇고(swapOf), 시트 링크가 그대로인 동안 그 새 파일을 지킨다.
  const was = {}, keep = key => {
    const want = item[key], had = (isFileId(old?.[key]) && old[key]) || null, held = want && had && old.from?.[key] === want; if (!want && !had) return null;
    const fresh = now => swapOf(news, now, item.key) || (news?.gone.has(now) && key === 'pic' && news.files.get(item.key)) || now;
    const stay = held && !news?.ver.has(want) && !swapOf(news, want, item.key) && !(news && usedByOther(news, had, want, item.key)); // 링크한 파일을 아직 볼 수 없음
    const id = fresh(stay ? had : want || had);
    if (want && id !== want) was[key] = want;
    return id;
  };
  const pic = keep('pic'), photo = keep('photo'), wear = item.wear || null, body = wear && item.body || null; // 입은 그림은 폴더에 지금 있는 것만(바꿔 그리면 옛것은 뺀다)
  const sheet = {code: item.code, last, ...(place?.id ? {at: place.id} : {}), ...(pic ? {pic} : {}), ...(photo ? {photo} : {}), ...(wear ? {wear} : {}), ...(body ? {body} : {})}, ver = {};
  for (const key of PICS) { const id = sheet[key], v = id && (news?.ver.get(id) || (id === old?.[key] && old.ver?.[key])); if (v) ver[key] = v; }
  if (Object.keys(ver).length) sheet.ver = ver; if (Object.keys(was).length) sheet.from = was;
  const changed = !note || title !== base.title || moving || !alike(props, base.props) || pic !== sheetFile(note, 'pic') || photo !== sheetFile(note, 'photo') || wear !== sheetFile(note, 'wear') || body !== sheetFile(note, 'body');
  return {title, props, kind: moving ? place : null, sheet, changed, same: !changed && alike(sheet, old)};
}
// 열쇠 차례와 상관없이 같은 값인가(서버 jsonb는 열쇠 차례를 바꾼다).
function alike(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return (a ?? null) === (b ?? null);
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && alike(a[k], b[k]));
}

// ---------- 줄과 옷 잇기 ----------
const plain = v => clean(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const nameKey = (name, brand) => { const n = plain(name), b = plain(brand); return b && n.startsWith(b) && n.length > b.length ? n.slice(b.length) : n; };
// 사이즈는 단위·'표기사이즈' 같은 덧말을 떼고 본다(33 = 33인치).
const sizeKey = v => plain(clean(v).replace(/(\d)\.0+$/, '$1').replace(/표기|사이즈|인치|inch|호$|["″]/gi, ''));
// 옷 이름에 덧붙인 것(괄호 글, 색 낱말, 사이즈)을 떼고 남는 이름. 색·사이즈는 따로 견주므로 이름에서는 없는 것으로 본다.
function coreName(name, brand, size) {
  const words = clean(name).replace(/[([（][^)\]）]*[)\]）]/g, ' ').split(/\s+/).filter(w => w && sizeKey(w) !== (sizeKey(size) || ' ') && !(colorCss(w) && !shapeWord(w)) && !/^(라이트|다크|연|진)$/.test(w));
  return nameKey(words.join(' '), brand);
}
const shapeWord = w => shapeOf(w) !== 'hanger';
function compare(item, cloth) {
  const a = item.values, b = cloth.now, brand = [plain(a['브랜드']), plain(b['브랜드'])], size = [sizeKey(a['사이즈']), sizeKey(b['사이즈'])];
  const color = [a['색'] && (colorCss(a['색']) || plain(a['색'])), b['색'] && (colorCss(b['색']) || plain(b['색']))];
  const names = [nameKey(a[NAME], a['브랜드'] || b['브랜드']), nameKey(b[NAME], a['브랜드'] || b['브랜드'])];
  const eq = ([x, y]) => !!x && x === y, clash = ([x, y]) => !!x && !!y && x !== y;
  const words = v => new Set(clean(v).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1)), mine = words(a[NAME]);
  const near = eq(names) || (names[0] && names[1] && (names[0].includes(names[1]) || names[1].includes(names[0]))) || [...words(b[NAME])].some(w => mine.has(w));
  const broad = k => { const s = k ? shapeOf(k) : 'hanger'; return s === 'hat' ? 'acc' : s; }, shape = [broad(a[KIND]), broad(b[KIND])], other = !shape.includes('hanger') && shape[0] !== shape[1];
  const core = [coreName(a[NAME], a['브랜드'] || b['브랜드'], a['사이즈']), coreName(b[NAME], a['브랜드'] || b['브랜드'], b['사이즈'])];
  const equal = [brand, size, color].filter(eq).length, clashes = [brand, size, color].filter(clash).length;
  return {
    sure: !other && !clashes && equal > 0 && (eq(names) || (eq(core) && eq(color) && equal > 1)),
    maybe: !other && (near || (!clash(brand) && !clash(size) && (!clash(color) || eq(brand)))),
    score: (eq(names) ? 8 : eq(core) ? 6 : near ? 4 : 0) + equal * 2 - clashes,
  };
}
// items = readItems().items, clothes = [{id, code(이어진 코드 또는 null), past(지난 옷인가), now:{이름·종류·브랜드·색·사이즈 글자}}], gone = 앱에서 삭제한 옷의 코드.
// → {linked:[{item,id}] 코드로 이미 이어진 줄(처음 확실히 맞은 줄 포함), fresh:[item] 새 옷, ask:[{item, ids}] 사람이 고를 줄(맞을 것 같은 차례)}.
// 확실히 = 이름이 같고, 브랜드·색·사이즈가 어긋나지 않으면서 하나 이상 같고, 양쪽 모두 상대가 하나뿐. 비슷한 옷이 하나라도 있으면 새로 만들지 않고 묻는다(같은 옷 두 벌 막기).
// 지난 옷은 코드나 확실한 짝으로만 잇고(같은 옷이 또 생기지 않게), 묻는 목록에는 '처분'이 적힌 줄에만 나온다.
export function planItems(items = [], clothes = [], gone = []) {
  const byCode = new Map(); for (const c of clothes) if (c.code && !byCode.has(codeKey(c.code))) byCode.set(codeKey(c.code), c.id);
  const dropped = new Set((gone || []).map(codeKey)), out = {linked: [], fresh: [], ask: []}, open = [];
  for (const item of items) { if (byCode.has(item.key)) out.linked.push({item, id: byCode.get(item.key)}); else if (!dropped.has(item.key)) open.push(item); }
  const free = clothes.filter(c => !c.code), hits = open.map(item => free.map(c => ({id: c.id, past: c.past === true, ...compare(item, c)})));
  const times = new Map(); for (const row of hits) for (const h of row) if (h.sure) times.set(h.id, (times.get(h.id) || 0) + 1);
  const taken = new Set(), left = [];
  open.forEach((item, i) => {
    const sure = hits[i].filter(h => h.sure);
    if (sure.length === 1 && times.get(sure[0].id) === 1) { taken.add(sure[0].id); out.linked.push({item, id: sure[0].id}); } else left.push(i);
  });
  for (const i of left) {
    const ids = hits[i].filter(h => h.maybe && !taken.has(h.id) && (!h.past || open[i].values[REASON])).sort((a, b) => b.score - a.score).map(h => h.id);
    if (ids.length) out.ask.push({item: open[i], ids}); else out.fresh.push(open[i]);
  }
  return out;
}
// 잇기에 쓰는 옷의 지금 값.
export const clothNow = (note, defs, kind) => Object.fromEntries([NAME, KIND, '브랜드', '색', '사이즈'].map(n => [n, nowOf(n, note, defs, kind) ?? '']));

// ---------- 연결 설정(옷장 폴더 보기 설정 table_view.wardrobe.source) ----------
// {sheet, folder?, stamp?, gone?}. stamp = 마지막으로 끝까지 반영한 판, gone = 앱에서 삭제한 옷의 코드(시트에 줄이 남아 있어도 다시 만들지 않음).
// 판 앞에 이 앱이 시트를 읽는 방법의 번호를 붙여 적는다: 앱이 새 열을 읽게 되면 번호를 올린다 → 시트가 그대로여도 한 번은 다시 읽는다(서버 함수 변경 없음).
// a2 = 처분·판 날·판 가격·처분 이유(요청 4851번). a3 = 그림·사진의 내용 지문(요청 4857번). a4 = 코디 탭의 니트·셔츠·티셔츠 칸(요청 4873번). a5 = 기본 무지티 그림(요청 5277번). 서버에는 번호를 뗀 판만 보낸다.
export const READ_MARK = 'a5:', STAMP_MAX = 100;
const stampIn = v => (typeof v === 'string' && v.startsWith(READ_MARK) ? v.slice(READ_MARK.length) : '');
export function sourceOf(folder) {
  const s = folder?.table_view?.wardrobe?.source;
  if (!s || typeof s !== 'object' || !isFileId(s.sheet)) return null;
  return {sheet: s.sheet, folder: isFileId(s.folder) ? s.folder : null, stamp: stampIn(s.stamp), gone: Array.isArray(s.gone) ? s.gone.filter(c => typeof c === 'string').slice(-GONE_MAX) : []};
}
export function sourceValue({sheet, folder = null, stamp = '', gone = []}) {
  return {sheet, ...(folder ? {folder} : {}), ...(stamp && READ_MARK.length + stamp.length <= STAMP_MAX ? {stamp: READ_MARK + stamp} : {}), ...(gone.length ? {gone: [...new Set(gone.map(codeKey))].slice(-GONE_MAX)} : {})};
}
// 같은 옷장의 같은 코드는 늘 같은 노트 id — 두 기기가 함께 새 옷을 만들어도 하나만 남는다(둘째는 서버가 거절).
export const clothId = (workspaceId, rootId, code) => stableNoteId('wardrobe-sheet', workspaceId, rootId, codeKey(code));
export async function stableNoteId(kind, workspaceId, rootId, key) {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${kind}:${workspaceId}:${rootId}:${key}`)))].slice(0, 16);
  h[6] = h[6] & 15 | 128; h[8] = h[8] & 63 | 128;
  const x = h.map(b => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
