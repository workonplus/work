// MEALPASTE(요청 4483, 요청 4323): 다른 AI 채팅에서 받은 영양 표를 식사 칸에 붙여 넣으면 줄마다 읽는 곳 한 곳(순수 함수, DOM·서버·AI 없음).
// 같은 글 → 같은 결과. 받는 모양 두 가지:
//   ① 탭으로 칸이 나뉜 표(화면에 그려진 표를 복사한 것) ② 마크다운 표(| 메뉴 | 섭취 분량 | … |, |---| 줄)
// 머리줄 이름으로 칸을 찾는다(칼로리/열량, kcal 괄호 없음, 칸 순서 바뀜도). 표 앞뒤 설명 글은 버린다.
// 숫자 칸: '~'·'약'·쉼표·단위 떼고 숫자만, 범위(480~520)는 가운데 값. 합계 줄은 줄로 넣지 않고 따로 돌려준다(화면이 다시 더해 비교).
// 기록 줄 모양은 repeat-meal-model.mjs·서버 검사 private.app_repeat_data_ok와 같다(이름 1~40자, kcal 0~5000, g 0~1000).
import {foodName, mergeAmount, MEAL_ITEMS_MAX, AMOUNT_MAX} from './repeat-meal-model.mjs';

export const PASTE_KEYS = Object.freeze(['kcal', 'carb_g', 'protein_g', 'fat_g']);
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
  return parseTable(text) || parseKeyValue(text);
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
