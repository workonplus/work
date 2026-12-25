// 하루 기록 해시태그(2026-12-25 사용자 결정)의 규칙 한 곳. 화면 없이 도는 계산만(Node 시험이 돈다). 화면은 diary-tags.js, 읽기는 diary-tags-data.js.
// - 태그의 원본은 하루 기록 글 그 자체다: 글에 '#낱말'이라고 쓰면 태그고, 글을 고치면 바뀐다(따로 저장하는 칸·이름 한꺼번에 바꾸기 없음). 옛 글도 그대로 잡힌다.
//   노트는 다르다 — 노트 태그의 원본은 태그 칸이고 본문의 #글자는 그냥 글자다(note-tags.mjs). 이 규칙은 하루 기록에만 쓴다.
// - 태그: '#' 바로 뒤에 붙은 글자·숫자·_ (40자까지, 글자가 하나는 있어야 함). 다듬기·같은 태그 판정은 note-tags.mjs와 같다(대소문자 안 가림).
// - 태그가 아닌 것: 주소 속 '#', 색 값(#fff·#1a2b3c), 번호(#1), 제목 표시('# ' — 뒤가 빈칸), '##', 글자·숫자·/·&·=·?·%·@ 바로 뒤의 '#'(C#, a#b).
//   앞 태그에 바로 이어 쓴 '#가#나'는 태그 둘이다.
// - 판단은 공백으로 나눈 한 낱말 안에서만 한다. 그래서 서버(app_diary_tag_words)가 '#'이 든 낱말만 보내도 글 전체로 볼 때와 같은 태그가 나온다.
import {cleanTagInput, tagKey} from './note-tags.mjs';

const MARK = /#([\p{L}\p{N}_]+)/gu;
const NOT_BEFORE = /[\p{L}\p{N}_#/&=?%@]/u;
const COLOR = /^(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// 한 낱말 안에서 주소가 시작되는 곳: https://… · www.… · example.com/… · example.com#…
const URL_START = /[a-z][a-z0-9+.-]*:\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}(?=[/#?:])/i;
export const DIARY_WORD_MAX = 200; // 서버가 보내는 낱말 하나의 길이(migration 20261229140000)
export const diaryTagKey = tag => tagKey(String(tag ?? '').normalize('NFC'));

// 글 → [{tag, key, from, to}] (from은 '#' 자리, to는 태그 끝 다음)
export function tagsInText(text) {
  const s = String(text ?? ''), out = [];
  for (const part of s.matchAll(/\S+/g)) {
    if (!part[0].includes('#')) continue;
    const url = part[0].search(URL_START);
    let last = -1;
    for (const m of part[0].matchAll(MARK)) {
      if (url >= 0 && m.index >= url) break;
      const before = part[0].slice(0, m.index).match(/.$/su)?.[0] || '';
      if (before && m.index !== last && NOT_BEFORE.test(before)) continue;
      const tag = cleanTagInput(m[1].normalize('NFC'));
      if (!tag || COLOR.test(m[1])) continue;
      last = m.index + m[0].length;
      out.push({tag, key: diaryTagKey(tag), from: part.index + m.index, to: part.index + last});
    }
  }
  return out;
}

// 서버 답([[날짜, 낱말들]]) → Map(날짜 → [{tag, key}], 같은 태그는 하나). 200자에서 잘린 낱말의 맨 끝 태그는 온전하지 않을 수 있어 버린다.
export function daysOfWords(list) {
  const days = new Map();
  for (const row of Array.isArray(list) ? list : []) {
    const [day, words] = Array.isArray(row) ? row : [];
    if (typeof day !== 'string' || !Array.isArray(words)) continue;
    const seen = new Map();
    for (const word of words) for (const t of tagsInText(word)) {
      if ([...String(word)].length >= DIARY_WORD_MAX && t.to === String(word).length) continue;
      if (!seen.has(t.key)) seen.set(t.key, {tag: t.tag, key: t.key});
    }
    if (seen.size) days.set(day, [...seen.values()]);
  }
  return days;
}

// 지금까지 쓴 태그: 많이 쓴 순, 같으면 이름 차례 [{tag, key, count}]
export function tagGroupsOf(days) {
  const groups = new Map();
  for (const tags of days.values()) for (const {tag, key} of tags) { const g = groups.get(key); if (g) g.count += 1; else groups.set(key, {tag, key, count: 1}); }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ko'));
}

// 태그가 모두 든 날들. 똑같은 태그가 하나도 없으면 그렇게 시작하는 태그로(찾기 칸에 치는 중).
export function daysWithTags(days, keys) {
  const all = new Set([...days.values()].flatMap(tags => tags.map(t => t.key)));
  const fits = keys.map(key => (all.has(key) ? k => k === key : k => k.startsWith(key)));
  return new Set([...days].filter(([, tags]) => fits.every(fit => tags.some(t => fit(t.key)))).map(([day]) => day));
}

// 찾기 칸 글 → {tags:[{tag, key}], rest: 나머지 글}. '#낱말' 하나하나가 태그 조건, 나머지는 원래 찾기 글.
export function splitTagQuery(query) {
  const tags = new Map(), rest = [];
  for (const word of String(query ?? '').split(/\s+/).filter(Boolean)) {
    const got = tagsInText(word);
    if (got.length && got[0].from === 0 && got.at(-1).to === word.length) for (const t of got) tags.set(t.key, {tag: t.tag, key: t.key}); else rest.push(word);
  }
  return {tags: [...tags.values()], rest: rest.join(' ')};
}

// 커서 앞 글 → 치는 중인 태그 {length: '#'부터 커서까지 글자 수, query} | null. '#'만 쳐도 연다(뒤가 빈칸이면 제목 표시라 닫힌다).
export function tagTyping(before) {
  const word = /\S*$/.exec(String(before ?? ''))[0], m = /#([\p{L}\p{N}_]*)$/u.exec(word);
  if (!m) return null;
  // 빈 글자·숫자만 친 때도 자리는 태그 자리인지 같은 규칙으로 본다('가'를 붙여 판정).
  const probe = tagsInText(word.slice(0, m.index) + '#가').at(-1);
  return probe && probe.from === m.index ? {length: m[0].length, query: m[1]} : null;
}
export const suggestTags = (groups, query, max = 6) => {
  const q = diaryTagKey(query);
  return (groups || []).filter(g => g.key !== q && g.key.startsWith(q)).concat(q ? (groups || []).filter(g => !g.key.startsWith(q) && g.key.includes(q)) : []).slice(0, max);
};
