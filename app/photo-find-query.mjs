// S73-129 PHOTO-찾는말 ③: 사진 찾기 → 서버 한 번에 찾기(app_photo_find) 물음 만들기·답 합치기(순수 모듈, 시험이 그대로 읽는다).
// 설계 docs/design/photo-search-index.md 5-1·5-2절. 서버 함수: 낱말 0~10개(각 30자, 모두 걸려야 함) + 찍은 날 범위 + 상한(1~2000).
// 비슷한 말(공용 찾기 screen-find.js의 also — 서버 AI '비슷한 말')은 친 글 전체의 대신 말이라 따로 묻고 합친다(서버는 낱말끼리 '모두'라서).
export const FIND_LIMIT = 2000;
export const WORDS_MAX = 10, WORD_LEN = 30, ALSO_MAX = 5;

const tidy = s => String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const dayRe = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = v => (typeof v === 'string' && dayRe.test(v.slice(0, 10)) ? v.slice(0, 10) : null);

// 친 글 → 낱말 목록(빈칸으로 나눔, 겹침 하나로, 30자까지 자름, 10개까지).
export function findWords(text) {
  const out = [];
  for (const part of tidy(text).split(' ')) {
    const w = [...part].slice(0, WORD_LEN).join('');
    if (w && !out.some(x => x.toLowerCase() === w.toLowerCase())) out.push(w);
    if (out.length >= WORDS_MAX) break;
  }
  return out;
}
// 서버에 보낼 물음들: 친 글 하나 + 비슷한 말마다 하나(그 말 하나만). 기간(비슷한 말 풀이가 준 것)은 모두에 같이.
export function findQueries(text, {also = [], period = null, limit = FIND_LIMIT} = {}) {
  const words = findWords(text);
  const from = dayOf(period?.from), to = dayOf(period?.to);
  const range = from && to && from > to ? {from: to, to: from} : {from, to};
  const base = {p_from: range.from, p_to: range.to, p_limit: limit};
  const out = [];
  if (words.length) out.push({...base, p_words: words});
  for (const a of (Array.isArray(also) ? also : []).slice(0, ALSO_MAX)) {
    const w = findWords(a);
    if (!w.length) continue;
    const sig = w.join(' ').toLowerCase();
    if (out.some(q => q.p_words.join(' ').toLowerCase() === sig)) continue;
    out.push({...base, p_words: w});
  }
  return out;
}
// 서버 답들 → 한 목록 [{source, key, day, why}](같은 사진 한 번, 찍은 날 최신순). more = 어느 답이든 상한에 걸림.
export function mergeFound(answers, {limit = FIND_LIMIT} = {}) {
  const seen = new Map();
  let more = false;
  for (const a of Array.isArray(answers) ? answers : []) {
    if (a?.more === true) more = true;
    for (const x of Array.isArray(a?.items) ? a.items : []) {
      const source = x?.s, key = typeof x?.k === 'string' ? x.k : '';
      if (!['phone', 'onedrive', 'gdrive'].includes(source) || !key || key.length > 300) continue;
      const id = `${source}\u0000${key}`;
      if (!seen.has(id)) seen.set(id, {source, key, day: dayOf(x.d), why: x.w === 'album' ? 'album' : x.w === 'date' ? 'date' : 'word'});
    }
  }
  const list = [...seen.values()].sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return {list: list.slice(0, limit), more: more || list.length > limit};
}
// 합친 목록 → 출처마다 받을 열쇠(폰 'ms:<번호>' → 번호, 구글 드라이브 'gd:<id>' 그대로, 원드라이브 항목 id 그대로).
export function keysBySource(list) {
  const by = {phone: [], onedrive: [], gdrive: []};
  for (const x of Array.isArray(list) ? list : []) {
    if (x.source === 'phone') { const m = /^ms:(\d{1,18})$/.exec(x.key); if (m) by.phone.push(m[1]); }
    else if (by[x.source]) by[x.source].push(x.key);
  }
  return by;
}
// 찾은 사진 수 글. more = 아직 세는 중(그보다 많음), about = 두 곳에 있는 같은 사진을 아직 다 합치지 않아 조금 줄 수 있음.
export const foundText = (n, {more = false, about = false} = {}) => `찾은 사진 ${about && !more ? '약 ' : ''}${Number(n).toLocaleString('ko-KR')}장${more ? ' 넘게' : ''}`;
