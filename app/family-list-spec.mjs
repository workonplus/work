// 줄 모으는 노트(잊지 말기·업무 노트)의 이름·표식·줄 모양·읽기. 규칙 전체는 family-note-send.mjs 머리말에 있다.
import {cleanDoc} from './ed-schema.mjs';
import {plainToDocKeep} from './ed-markdown.mjs';
import {PAST_KEY, PAST_TITLE} from './family-remind-model.mjs';

export const LIST_TITLE = '잊지 말기';
export const LIST_KEY = 'family_list';
export const WORK_TITLE = '업무 노트';
export const LISTS = Object.freeze({
  family: Object.freeze({kind: 'family', listKey: LIST_KEY, pastKey: PAST_KEY, title: LIST_TITLE, pastTitle: PAST_TITLE, head: '가족 · 기억할 것', aiExcluded: true}),
  work: Object.freeze({kind: 'work', listKey: 'work_list', pastKey: 'work_past', title: WORK_TITLE, pastTitle: PAST_TITLE, head: '업무 · 기억할 것', aiExcluded: false}),
});
export const listSpec = kind => LISTS[kind] || LISTS.family;
// REMIND-글만노트(2026-12-13): 노트 행의 본문 모양을 읽는 한 곳. 편집기 서식(doc)이 없고 글(raw_text)만 있는 노트
// (Claude 연결로 본문을 바꾼 노트, 옛 글 노트)도 같은 문단 모양으로 읽는다 — 노트 화면이 여는 규칙(plainToDocKeep)과 같다.
// 읽는 곳(기억할 것 상자)과 쓰는 곳(줄 더하기·빼기)이 모두 이것만 쓴다.
export const listDocOf = row => cleanDoc(row?.doc) || plainToDocKeep(row?.raw_text || '');
// 두 노트 상자(family-remind.js)와 노트 화면이 다시 읽게 하는 알림 이름(줄을 더하거나 옮기거나 되돌리면 보낸다).
export const REMIND_CHANGED = 'kptu:family-remind-changed';
// FORGET-업무노트: 잊지 말기 줄을 노트 맨 아래 한 줄로 — 가족 줄의 노트 한 줄(noteLine)과 같은 체크 목록 모양 '☐ 내용 (꼬리)'.
// 줄바꿈은 띄어쓰기로(한 줄 = 한 문단, 기억할 것 상자가 줄 하나로 본다), 300자 안쪽.
export function listLine(text, tail = '') {
  const one = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const body = one(text), end = one(tail);
  // 300자를 넘으면 내용을 줄이고 꼬리는 남긴다(출처 표시, 옛 잠금 규칙 — 지금은 가림에 쓰지 않음).
  const mark = end ? ` (${end})` : '';
  return body ? ['☐ ', ...[...body].slice(0, Math.max(0, 298 - [...mark].length)), ...mark].join('') : '';
}
