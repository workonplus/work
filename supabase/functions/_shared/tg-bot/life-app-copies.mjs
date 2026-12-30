// 텔레그램 봇 '생활'이 앱과 같은 규칙을 쓰려고 앱 모듈에서 글자 그대로 옮긴 사본(순수 함수, 화면·서버·AI 없음).
// Edge 함수는 app/ 폴더를 묶어 올리지 못해 사본을 둔다. 한쪽만 고치지 않는다 — tests/tg-bot-life.test.mjs가 줄마다 앱 원문과 같은지 본다.
// 원문: app/repeat-meal-model.mjs(음식 이름·양), app/repeat-meal-paste.mjs(영양 표 풀기), app/repeat-exercise-model.mjs(시간 풀기), app/repeat-steps-model.mjs(하루 걸음), app/photo-taken-model.mjs(찍은 때).
// ---- app/repeat-meal-model.mjs ----
export const ONE = '1인분'; // 새로 저장하는 amount 값 하나(화면에는 보이지 않는다)
export const MEAL_ITEMS_MAX = 15, FOOD_NAME_MAX = 40, AMOUNT_MAX = 20;
export const foodName = v => [...String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, FOOD_NAME_MAX).join('');
export function foodLabel(item) {
  const name = foodName(item?.name), amount = foodName(item?.amount), tight = v => v.replace(/\s+/g, '').toLowerCase();
  if (!name || !amount || /^(?:1(?:\.0)?|한)\s*(?:인분)?$/.test(amount) || tight(name).endsWith(tight(amount))) return name;
  return `${[...name].slice(0, FOOD_NAME_MAX - [...amount].length - 1).join('').trim()} ${amount}`;
}
export const mergeAmount = item => ({...item, name: foodLabel(item), amount: ONE});
export const PASTE_KEYS = Object.freeze(['kcal', 'carb_g', 'protein_g', 'fat_g']);
// ---- app/repeat-meal-paste.mjs ----

const HI = {kcal: 5000, carb_g: 1000, protein_g: 1000, fat_g: 1000};
// 머리줄 칸 이름 → 칸. 위에서부터 먼저 맞는 것(‘포화지방’·‘당류’ 같은 다른 칸은 고르지 않는다).
const HEAD = [
  ['kcal', /칼로리|열량|에너지|kcal|calorie/i],
  ['carb_g', /^(?!.*당류)(?:총\s*)?탄수|carb/i],
  ['protein_g', /단백|protein/i],
  ['fat_g', /^(?!.*(?:포화|트랜스|불포화))(?:총\s*)?지방|^fat\b|^total\s*fat/i],
  ['amount', /분량|섭취|중량|^양\b|^양$|amount|serving|portion/i],
  ['name', /메뉴|음식|품목|식품|이름|요리|menu|food|item|name/i],
];
const TOTAL = /^(?:총\s*)?(?:합계|합|총합|총계|계|total|sum)$/i;
const SEP_CELL = /^:?-{2,}:?$/;

const clean = v => String(v ?? '').replace(/\*\*|__|`/g, '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const r1 = n => Math.round(n * 10) / 10;

// 마크다운 한 줄 → 칸들('| a | b |' → ['a','b']). 표 줄이 아니면 null.
function mdCells(line) {
  const s = line.trim();
  if (!s.startsWith('|') && (s.match(/\|/g) || []).length < 2) return null;
  const inner = s.replace(/^\|/, '').replace(/\|$/, '');
  const cells = inner.split('|').map(clean);
  return cells.length >= 2 ? cells : null;
}
const tabCells = line => (line.includes('\t') ? line.split('\t').map(clean) : null);

// 숫자 칸 하나 → 숫자(없으면 null, 못 읽으면 NaN). '~152'·'약 3.0'·'1,234'·'480~520'(가운데)·'33.3g'·'≈ 20'.
export function pasteNumber(raw) {
  // 숫자 뒤 괄호는 설명이다: '약 980 kcal (국물 반 정도 남길 시 약 900 kcal)' = 980.
  let s = clean(raw).replace(/(\S)\s*[(（].*$/, '$1').replace(/,/g, '').replace(/^(?:약|대략|approx\.?)\s*/i, '').replace(/^[~≈∼〜±]\s*/, '');
  s = s.replace(/\s*(?:kcal|cal|g|그램|칼로리)\s*$/i, '').replace(/\s*(?:kcal|g)\s*(?=[~\-–—∼〜])/i, '').trim();
  if (!s || /^[-–—]$/.test(s)) return null;
  const range = /^(\d+(?:\.\d+)?)\s*(?:[~\-–—∼〜]|to)\s*(?:약\s*)?(\d+(?:\.\d+)?)$/i.exec(s);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  return /^\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
}

// 머리줄 칸들 → {kcal: 칸 번호, …}. 이름 칸과 숫자 칸 하나 이상이 있어야 머리줄.
function headerMap(cells) {
  const map = {};
  cells.forEach((c, i) => {
    const k = HEAD.find(([key, re]) => !(key in map) && re.test(c))?.[0];
    if (k) map[k] = i;
  });
  if (!('name' in map)) return null;
  return PASTE_KEYS.some(k => k in map) ? map : null;
}

// 붙여 넣은 글 → 표가 없으면 null. 있으면 {rows: [{item, bad}], total: {kcal,…}|null, over: 15줄을 넘어 뺀 줄 수}.
// bad = 숫자 칸을 못 읽은 줄(이름·읽은 숫자만 채우고 나머지 0 — 화면이 그 줄만 표시해 손으로 고치게).
// 채팅에서 복사하면 줄 앞에 보이지 않는 글자(폭 없는 빈칸 등)가 딸려 온다: '칼로리'가 '칼로리'로 읽히게 먼저 뺀다.
const HIDDEN = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
export function parseMealPaste(value) {
  const text = String(value ?? '').replace(HIDDEN, '');
  const table = parseTable(text);
  if (table) return table;
  const kv = parseKeyValue(text);
  if (kv && !kv.rows.some(r => r.bad)) return kv;
  const free = parseFree(text);
  return free && (!kv || (free.rows.length >= kv.rows.length && free.rows.filter(r => r.bad).length < kv.rows.filter(r => r.bad).length)) ? free : kv;
}
function parseTable(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  for (let h = 0; h < lines.length; h++) {
    const kind = tabCells(lines[h]) ? 'tab' : mdCells(lines[h]) ? 'md' : '';
    if (!kind) continue;
    const cellsOf = kind === 'tab' ? tabCells : mdCells;
    const map = headerMap(cellsOf(lines[h]));
    if (!map) continue;
    const rows = [];
    let total = null;
    for (let i = h + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) { if (rows.length || total) break; continue; }
      const cells = cellsOf(line);
      if (!cells) break; // 표가 끝났다 — 뒤 설명 글은 버린다
      if (cells.every(c => !c || SEP_CELL.test(c))) continue; // |---|---| 줄
      const name = foodName(cells[map.name]);
      const nums = {};
      let bad = false;
      for (const k of PASTE_KEYS) {
        if (!(k in map)) continue;
        const n = pasteNumber(cells[map[k]]);
        if (n === null) continue;
        if (!Number.isFinite(n) || n < 0 || n > HI[k]) { bad = true; continue; }
        nums[k] = k === 'kcal' ? Math.round(n) : r1(n);
      }
      if (TOTAL.test(name.replace(/\s+/g, ''))) { total = {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...nums}; continue; }
      if (!name) continue;
      if (PASTE_KEYS.some(k => k in map && !(k in nums))) bad = true; // 빈 숫자 칸도 손으로 채우게 표시
      const amount = 'amount' in map ? [...clean(cells[map.amount])].slice(0, AMOUNT_MAX).join('').trim() : '';
      const item = {...mergeAmount({name, amount}), kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...nums}; // 분량은 이름 뒤에('맥주 2병')
      rows.push({item, bad});
    }
    if (!rows.length) continue;
    return {rows: rows.slice(0, MEAL_ITEMS_MAX), total, over: Math.max(0, rows.length - MEAL_ITEMS_MAX)};
  }
  return null;
}

// MEALPASTE3: '항목: 값' 줄 모양(표가 아닌 채팅 글). 이름 줄 하나 뒤에 '칼로리: 960 kcal' 같은 줄이 이어지고, 새 이름 줄(또는 빈 줄 뒤 이름)이 오면 다음 음식.
//   홍소육덮밥 / 칼로리: 960 kcal / 탄수화물: 86 g / 단백질: 43 g / 지방: 48 g   (이름 줄에 '음식: ○○'·'양: 1그릇' 줄도 받는다)
// 합계 줄('합계 칼로리: …')은 줄로 넣지 않고 total로 돌려준다. 숫자가 하나도 없는 이름 줄·설명 글은 버린다. 같은 결과 모양({rows,total,over}).
const KV_HEAD = HEAD.filter(([k]) => k !== 'name');
const KV_NAME = /^(?:음식|메뉴|이름|품목|요리|menu|food|name)$/i;
const KV_TOTAL = /^(?:총\s*)?(?:합계|합|총합|총계|total|sum)/i;
const KV_LINE = /^(.{1,30}?)\s*[:：]\s*(\S.*)$/;
const stripLead = l => clean(l).replace(/^(?:[-*•·▪◦▶►>]+|#+|\d{1,2}[.)])\s+/, '').trim();
function parseKeyValue(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let cur = null, total = null;
  const flush = () => { if (cur && cur.name && PASTE_KEYS.some(k => k in cur.nums)) blocks.push(cur); cur = null; };
  for (const raw of lines) {
    const line = stripLead(raw);
    if (!line) { flush(); continue; }
    const m = KV_LINE.exec(line);
    if (!m) { if (/[:：]\s*$/.test(line)) continue; flush(); cur = {name: foodName(line), amount: '', nums: {}, bad: false}; continue; }
    const label = m[1].replace(/\s+/g, ''), val = m[2];
    if (KV_TOTAL.test(label)) {
      const k = KV_HEAD.find(([key, re]) => PASTE_KEYS.includes(key) && re.test(label))?.[0];
      const n = k ? pasteNumber(val) : null;
      if (k && Number.isFinite(n) && n >= 0 && n <= HI[k]) { total = total || {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0}; total[k] = k === 'kcal' ? Math.round(n) : r1(n); }
      continue;
    }
    if (KV_NAME.test(label)) { flush(); cur = {name: foodName(val), amount: '', nums: {}, bad: false}; continue; }
    const key = KV_HEAD.find(([, re]) => re.test(label))?.[0];
    if (!key) continue; // 다른 설명 줄('참고: …')은 버린다
    if (!cur) cur = {name: '', amount: '', nums: {}, bad: false};
    if (key === 'amount') { cur.amount = [...clean(val)].slice(0, AMOUNT_MAX).join('').trim(); continue; }
    const n = pasteNumber(val);
    if (n === null) continue;
    if (!Number.isFinite(n) || n < 0 || n > HI[key]) { cur.bad = true; continue; }
    cur.nums[key] = key === 'kcal' ? Math.round(n) : r1(n);
  }
  flush();
  // '총합 (다 드셨을 때)' 제목 밑의 숫자: 음식 줄이 따로 있으면 합계로만 쓰고(두 번 더하지 않게), 그것뿐이면 그 한 끼의 줄로 넣는다.
  const isSum = b => TOTAL.test(b.name.replace(/[(（].*$/, '').replace(/\s+/g, '')), foods = blocks.filter(b => !isSum(b)), sums = blocks.filter(isSum);
  if (foods.length && sums.length) total = total || {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...sums.at(-1).nums};
  const rows = (foods.length ? foods : sums).map(b => ({item: {...mergeAmount({name: b.name, amount: b.amount}), kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...b.nums}, bad: b.bad || PASTE_KEYS.some(k => !(k in b.nums))}));
  if (!rows.length) return null;
  return {rows: rows.slice(0, MEAL_ITEMS_MAX), total, over: Math.max(0, rows.length - MEAL_ITEMS_MAX)};
}

// MEALPASTE4(2026-12-28): 정해진 모양이 없는 채팅 글. 줄 모양을 맞추지 않고 '이름표 + 숫자'를 글 어디서든 찾는다.
//   '총 약 825 kcal야.' / '탄 105g / 단 30g / 지 31g' · '가상 김밥 450kcal (탄 70, 단 12, 지 14)' · '탄단지 105/30/31' · '105g 탄수화물'
// 음식 이름이 없으면 합계로 보고 한 줄('한 끼')로 넣는다(nameless — 화면이 이름만 적힌 앞 줄이 있으면 거기에 숫자를 채운다).
//   이름을 못 찾았는데 다른 말이 더 있으면 prose — 화면은 AI가 이름까지 읽게 먼저 묻고, 안 되면 이 숫자를 쓴다.
const N1 = '(?:약|대략|~|≈|∼)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*(?:kcal|g)?\\s*[~\\-–—∼〜]\\s*(?:약\\s*)?(\\d[\\d,]*(?:\\.\\d+)?))?';
const GAP = '\\s*(?:[은는이가]\\s*)?[:：=]?\\s*\\(?\\s*';
const NOT_KO = '(?<![가-힣a-z])', NOT_PART = '(?<!(?:포화|트랜스|콜레스테롤)\\s*)';
const FREE = [
  ['kcal', [`${N1}\\s*(?:kcal|㎉|킬로\\s*칼로리|칼로리)`, `${NOT_KO}(?:총\\s*)?(?:칼로리|열량|에너지|calories?)${GAP}${N1}`]],
  ['carb_g', [`${NOT_KO}(?:순\\s*)?(?:탄수화물|탄수|탄|carbohydrates?|carbs?)${GAP}${N1}\\s*(?:g|그램)?`, `${N1}\\s*(?:g|그램)\\s*(?:의\\s*)?(?:탄수화물|carbs?)`]],
  ['protein_g', [`${NOT_KO}(?:단백질|단백|단|proteins?)${GAP}${N1}\\s*(?:g|그램)?`, `${N1}\\s*(?:g|그램)\\s*(?:의\\s*)?(?:단백질|proteins?)`]],
  ['fat_g', [`${NOT_KO}${NOT_PART}(?:총\\s*)?(?:지방|지|fats?)${GAP}${N1}\\s*(?:g|그램)?`, `${N1}\\s*(?:g|그램)\\s*(?:의\\s*)?(?:지방|fats?)`]],
].map(([k, list]) => [k, list.map(r => new RegExp(r, 'i'))]);
const TRIPLE = /탄\s*[·/,:]?\s*단\s*[·/,:]?\s*지\D{0,8}(\d+(?:\.\d+)?)\s*g?\s*[/·,:\s-]\s*(\d+(?:\.\d+)?)\s*g?\s*[/·,:\s-]\s*(\d+(?:\.\d+)?)\s*g?/;
const FREE_SUM = /(?:^|[\s(])(?:총|합계|합산|총합|총계|전체|모두|다\s*합(?:치|하)\S*|total)(?=[\s:：()약\d]|$)/i;
const OTHER = /(?:포화\s*지방|불포화\s*지방|트랜스\s*지방|당류|식이\s*섬유|나트륨|콜레스테롤|sodium|sugars?|fiber)\s*[:：]?\s*(?:약\s*)?\d[\d,.]*\s*(?:m?g|그램)?/gi; // 앱이 받지 않는 칸은 먼저 뺀다
const FILLER = /(?:^|\s)(?:\d+\s*인분\s*기준|기준|한\s*끼|식사|예상|추정|총|합계|합산|총합|총계|전체|모두|대략|약|정도|및|그리고|영양\s*성분|영양소|탄단지|(?:칼로리|열량|탄수화물|단백질|지방)[은는이가]?|추정치|예상치|야|이야|예요|이에요|입니다|임|에요|kcal|total|g)(?=\s|$)/gi;
const num1 = (a, b) => { const x = Number(String(a).replace(/,/g, '')); return b ? (x + Number(String(b).replace(/,/g, ''))) / 2 : x; };
function freeLine(line) {
  const nums = {}; let rest = ` ${line.replace(OTHER, ' ')} `, bad = false, cut = Infinity;
  const drop = m => { const at = rest.indexOf(m); cut = Math.min(cut, at); rest = rest.slice(0, at) + ' '.repeat(m.length) + rest.slice(at + m.length); };
  const put = (k, n) => { if (!Number.isFinite(n) || n < 0 || n > HI[k]) bad = true; else nums[k] = k === 'kcal' ? Math.round(n) : r1(n); };
  const t = TRIPLE.exec(rest);
  if (t) { put('carb_g', +t[1]); put('protein_g', +t[2]); put('fat_g', +t[3]); drop(t[0]); }
  for (const [k, list] of FREE) for (const re of list) {
    if (k in nums) break;
    const m = re.exec(rest); if (!m) continue;
    put(k, num1(m[1], m[2])); drop(m[0]);
  }
  const sum = FREE_SUM.test(line);
  // 이름은 첫 숫자 앞에 적힌 것만(뒤에 남은 말은 설명이다).
  let name = rest.slice(0, cut).replace(/[()（）[\]{}|/·•,:：=~≈+→\-–—*#.!?"']+/g, ' ').replace(/\s+/g, ' ');
  for (let was = ''; was !== name;) { was = name; name = name.replace(FILLER, ' '); }
  name = name.replace(/\s+/g, ' ').trim();
  return {nums, bad, sum, name: /[가-힣a-z]{2}/i.test(name) ? name : ''};
}
// 이름으로 볼 만한 줄인가: 짧고, 말로 끝나는 문장이 아니다('…먹었어요', '…계산했습니다').
const nameLike = v => !!v && [...v].length <= 30 && !/(?:요|다|죠|네|까|야|음|함|됨|세요)$/.test(v);
function parseFree(text) {
  const blocks = [], has = b => b && PASTE_KEYS.some(k => k in b.nums);
  let cur = null, wait = '', prose = false;
  const flush = () => { if (has(cur)) blocks.push(cur); cur = null; };
  for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = stripLead(raw);
    if (!line) continue;
    const got = freeLine(line), found = PASTE_KEYS.some(k => k in got.nums);
    if (got.name && !nameLike(got.name)) prose = true;
    if (!found) { if (nameLike(got.name) && !/[:：]\s*$/.test(line) && !got.sum) { flush(); wait = got.name; } else if (got.sum) { flush(); wait = ''; cur = {name: '', sum: true, nums: {}, bad: false}; } continue; }
    const name = nameLike(got.name) ? got.name : '';
    if (!cur || (name && !got.sum && has(cur)) || (got.sum && !cur.sum) || PASTE_KEYS.some(k => k in got.nums && k in cur.nums)) { flush(); cur = {name: got.sum ? '' : name || wait, sum: got.sum, nums: {}, bad: false}; if (!got.sum) wait = ''; }
    Object.assign(cur.nums, got.nums); cur.bad ||= got.bad;
  }
  flush();
  // 단위 하나만 우연히 걸린 글('닭가슴살 200g')은 여기까지 오지 않지만, 열량도 없이 한 칸뿐이면 영양 글로 보지 않는다.
  const ok = blocks.filter(b => 'kcal' in b.nums || Object.keys(b.nums).length >= 2);
  const foods = ok.filter(b => b.name && !b.sum), sums = ok.filter(b => !b.name || b.sum);
  const use = foods.length ? foods : sums.slice(-1);
  if (!use.length) return null;
  const nameless = !foods.length && !wait;
  const rows = use.map(b => ({item: {...mergeAmount({name: foodName(b.name || wait || '한 끼'), amount: ''}), kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...b.nums}, bad: b.bad || PASTE_KEYS.some(k => !(k in b.nums))}));
  const total = foods.length && sums.length ? {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0, ...sums.at(-1).nums} : null;
  return {rows: rows.slice(0, MEAL_ITEMS_MAX), total, over: Math.max(0, rows.length - MEAL_ITEMS_MAX), ...(nameless ? {nameless: true, prose} : {})};
}
// ---- app/repeat-meal-model.mjs(붙여 넣기와 함께) ----
// 붙여 넣은 합계와 앱이 다시 더한 값이 10% 넘게 다른 칸들(붙여 넣은 합계가 0인 칸은 보지 않는다).
export function pasteTotalDiff(items, total) {
  if (!total) return [];
  const sum = {kcal: 0, carb_g: 0, protein_g: 0, fat_g: 0};
  for (const it of items || []) for (const k of PASTE_KEYS) sum[k] += Number(it?.[k]) || 0;
  return PASTE_KEYS.filter(k => Number(total[k]) > 0 && Math.abs(sum[k] - total[k]) / total[k] > 0.1).map(k => ({key: k, pasted: total[k], sum: k === 'kcal' ? Math.round(sum[k]) : r1(sum[k])}));
}

// 사람이 준 값(붙여 넣음·손으로 넣음)인 칸인가: 참고 표 코드(ref) 없이 숫자가 하나라도 있는 칸. 이런 칸은 이름을 바꿔도
// 참고 표·AI 추정으로 덮지 않는다(요청 4323 결정 '붙여넣기 없을 때만 추측해서 채워'). 서버에 따로 표시 칸을 두지 않아 다시 불러와도 같은 판정.
export const userValues = it => !!it && !it.ref && PASTE_KEYS.some(k => Number(it[k]) > 0);
// ---- app/repeat-exercise-model.mjs ----
export function parseDuration(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some(p => !/^\d{1,3}$/.test(p))) return null;
  const n = parts.map(Number);
  const sec = parts.length === 1 ? n[0] * 60 : parts.length === 2 ? n[0] * 60 + n[1] : n[0] * 3600 + n[1] * 60 + n[2];
  if (parts.length > 1 && n.slice(1).some(v => v > 59)) return null;
  return sec >= 1 && sec <= 86400 ? sec : null;
}
// ---- app/photo-taken-model.mjs ----
export function exifTimeIso(text, offset = '') {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text || '').trim());
  if (!m) return null;
  const off = /^[+-]\d{2}:\d{2}$/.test(String(offset || '').trim()) ? String(offset).trim() : '+09:00';
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${off}`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[3]) < 1 || Number(m[3]) > 31) return null;
  return new Date(ms).toISOString();
}

// JPEG 앞부분(ArrayBuffer) → EXIF 찍은 시각 ISO 또는 null. 틀린 바이트는 모두 null(던지지 않음).
export function exifTakenAt(buffer) {
  try {
    const v = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer?.buffer ?? new ArrayBuffer(0));
    if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
    let at = 2;
    while (at + 4 <= v.byteLength) {
      if (v.getUint8(at) !== 0xFF) return null;
      const marker = v.getUint8(at + 1), size = v.getUint16(at + 2);
      if (marker === 0xDA || marker === 0xD9) return null; // 그림 바이트 시작 = EXIF 없음
      if (marker === 0xE1 && at + 10 <= v.byteLength && v.getUint32(at + 4) === 0x45786966 && v.getUint16(at + 8) === 0) return tiffTime(v, at + 10, Math.min(v.byteLength, at + 2 + size));
      at += 2 + size;
    }
  } catch { /* 틀린 파일 */ }
  return null;
}
function tiffTime(v, start, end) {
  const order = v.getUint16(start);
  if (order !== 0x4949 && order !== 0x4D4D) return null;
  const le = order === 0x4949;
  const u16 = o => v.getUint16(start + o, le), u32 = o => v.getUint32(start + o, le);
  const len = end - start;
  const ascii = (count, off) => {
    const from = count > 4 ? off : null;
    if (from === null || from + count > len) return '';
    let s = ''; for (let i = 0; i < count; i++) { const c = v.getUint8(start + from + i); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  const read = ifd => {
    const out = {};
    if (!ifd || ifd + 2 > len) return out;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > len) break;
      const tag = u16(e), count = u32(e + 4), off = u32(e + 8);
      if (tag === 0x8769) out.exif = off;
      else if (tag === 0x0132 || tag === 0x9003 || tag === 0x9011) out[tag] = count <= 4 ? '' : ascii(count, off);
    }
    return out;
  };
  const ifd0 = read(u32(4));
  const exif = ifd0.exif ? read(ifd0.exif) : {};
  return exifTimeIso(exif[0x9003], exif[0x9011]) || exifTimeIso(ifd0[0x0132]);
}
// ---- app/repeat-steps-model.mjs ----
export const STEP_MAX = 200000;
// 손으로 적어 둔 옛 했음 줄 → 하루 값(숫자가 없으면 null).
export function handData(check) {
  const v = check?.num, n = v == null || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? {steps: Math.min(STEP_MAX, Math.round(n)), edited: ['steps']} : null;
}
export const stepsValue = (entry, check) => entry?.data || handData(check);
