// JOURNAL-회의종류표시: which kinds of meeting go into the weekly report (업무일지 [주간 정리] and the draft copy).
// A kind = the meeting's series_name (title when there is none) with spaces removed and lower-cased — the same rule as
// app/team.js meetingNameKey (a classic script, so the rule is repeated here and pinned by tests/journal-meeting-kinds.test.mjs).
// The list of kinds NOT to report lives in my own profile row (app_profiles.weekly_hidden_meeting_kinds, migration
// 20261022090000; new rows start empty since 20261117190000). Anything not in the list is reported, so a new kind is reported by itself,
// and a list that cannot be read (an older answer, a failed read) means "report everything" — the screen never hides on a guess.
// Reads and writes go through the existing owner-RLS REST path (my profile row, this one column only).
// WEEKLY-내부회의사람별(11/17 사용자): the same list also holds "word" entries written '*단어*' (e.g. '*상집*') = leave out every meeting
// whose kind name contains that word. They used to be a fixed list in code that hit everyone; now they live only in the owner's own row
// (migration 20261117190000; new rows start with an empty list). The ⋯ switch writes exact kinds only; word entries are added and removed one by one
// in the weekly report's '늘 빼기 목록' (요청 4726, weekly-detail-tables.js → ruleEntry·changeRule).
import {hasSkipWord} from './weekly-major-schedule.mjs';

export const KIND_MAX = 100;
export const KIND_LIST_MAX = 100;
const encode = encodeURIComponent;

export const meetingKindKey = name => String(name ?? '').replace(/\s+/g, '').toLowerCase();
export const meetingKindName = meeting => String(meeting?.series_name || meeting?.title || '').trim();
// What the database CHECK accepts for one kind: 1~100 characters, no space, comma or control character.
export const validKindKey = key => typeof key === 'string' && /^[^,\s\p{Cc}]+$/u.test(key) && [...key].length <= KIND_MAX;
// The column as the screen uses it: a clean list of keys, or null when the answer is not a valid list (then nothing is hidden).
export function parseKinds(value) {
  if (!Array.isArray(value) || value.length > KIND_LIST_MAX) return null;
  return value.every(validKindKey) && new Set(value).size === value.length ? [...value] : null;
}
// A word entry: '*' + word + '*' (word = 1+ characters without '*'). wordsOf = the words (without the stars) of a list.
const WORD = /^\*([^*]+)\*$/u;
export const isWordEntry = entry => typeof entry === 'string' && WORD.test(entry);
export const wordsOf = hidden => Array.isArray(hidden) ? hidden.filter(isWordEntry).map(entry => entry.slice(1, -1)) : [];
// Whether a meeting goes into the weekly report. hidden = parseKinds() result; null (not read) → every meeting is reported.
// WEEKLY-주요일정기준 ④ → WEEKLY-내부회의사람별: 내부 정례 회의를 빼는 말은 내 목록의 '*단어*' 항목이다(코드에 고정된 말 없음).
export function reportsMeeting(meeting, hidden) {
  if (!hidden?.length) return true;
  const name = meetingKindName(meeting), key = meetingKindKey(name);
  if (hasSkipWord(name, wordsOf(hidden))) return false;
  return !key || !hidden.includes(key);
}
// The list after turning one kind off (hide) or on (show). Order is kept; no kind twice; null when the change cannot be written.
// A key shaped like a word entry is refused (the switch writes exact kinds only, so it never turns into a word rule).
export function withKind(hidden, key, hide) {
  if (!validKindKey(key) || isWordEntry(key) || !Array.isArray(hidden)) return null;
  const next = hide ? (hidden.includes(key) ? [...hidden] : [...hidden, key]) : hidden.filter(k => k !== key);
  return next.length <= KIND_LIST_MAX ? next : null;
}

// ---- 늘 빼기 목록(요청 4726): 낱말·이름 하나씩 보고 더하고 지우기 ----
export const WORD_MIN = 2; // 한 글자 낱말은 거의 모든 회의에 걸린다
// 화면에 쓴 글 → 저장할 항목. mode 'word' = 이름에 든 낱말('*낱말*') | 'name' = 그 이름의 회의만. 쓸 수 없으면 ''.
export function ruleEntry(mode, text) {
  const key = meetingKindKey(text);
  if (!key || key.includes('*') || (mode === 'word' && [...key].length < WORD_MIN)) return '';
  const entry = mode === 'word' ? `*${key}*` : key;
  return validKindKey(entry) ? entry : '';
}
export const ruleText = entry => (isWordEntry(entry) ? entry.slice(1, -1) : String(entry ?? ''));
// 이 회의를 빼는 항목(낱말 먼저, 다음 이름). 빼지 않는 회의면 ''. reportsMeeting 과 같은 규칙.
export function ruleOf(meeting, hidden) {
  if (!hidden?.length) return '';
  const name = meetingKindName(meeting), key = meetingKindKey(name);
  return hidden.find(e => isWordEntry(e) && hasSkipWord(name, [ruleText(e)])) ?? (key && hidden.includes(key) && !isWordEntry(key) ? key : '');
}
export function withRuleEntry(hidden, entry, on) {
  if (!validKindKey(entry) || !Array.isArray(hidden)) return null;
  const next = on ? (hidden.includes(entry) ? [...hidden] : [...hidden, entry]) : hidden.filter(e => e !== entry);
  return next.length <= KIND_LIST_MAX ? next : null;
}

const profileUrl = rt => {
  const user = rt?.context?.read?.()?.user?.id;
  return user ? `/rest/v1/app_profiles?user_id=eq.${encode(user)}` : '';
};
// Reads my list: {status:'ok', list} or {status:'unknown'} (no profile row, no such column yet, a failed read).
export async function readKinds(rt = window.KPTURuntime) {
  const url = profileUrl(rt);
  if (!url) return {status:'unknown'};
  try {
    const rows = await rt.api(`${url}&select=weekly_hidden_meeting_kinds&limit=1`);
    const list = Array.isArray(rows) ? parseKinds(rows[0]?.weekly_hidden_meeting_kinds) : null;
    return list ? {status:'ok', list} : {status:'unknown'};
  } catch { return {status:'unknown'}; }
}
// 늘 빼기 목록의 항목 하나 더하기·지우기(낱말 항목 포함). 쓰기 길은 changeKind 와 같다.
export const changeRule = (entry, on, rt = window.KPTURuntime) => writeList(entry, list => withRuleEntry(list, entry, on), rt);
// Turns one kind off/on in my profile row. The list is read again right before writing so a change made on another device is kept;
// only this column is sent. Returns {ok:true, list} or {ok:false}.
export const changeKind = (key, hide, rt = window.KPTURuntime) => writeList(key, list => withKind(list, key, hide), rt);
async function writeList(key, change, rt) {
  const url = profileUrl(rt);
  if (!url || !validKindKey(key)) return {ok:false};
  try {
    const fresh = await readKinds(rt);
    if (fresh.status !== 'ok') return {ok:false};
    const next = change(fresh.list);
    if (!next) return {ok:false};
    if (next.length === fresh.list.length && next.every((k, i) => k === fresh.list[i])) return {ok:true, list:next};
    const saved = await rt.api(url, {method:'PATCH', prefer:'return=representation', body:{weekly_hidden_meeting_kinds:next}});
    const list = Array.isArray(saved) && saved.length === 1 ? parseKinds(saved[0]?.weekly_hidden_meeting_kinds) : null;
    return list ? {ok:true, list} : {ok:false};
  } catch { return {ok:false}; }
}
