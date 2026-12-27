// DAY-기록줄(2026-12-27 사용자 결정 "보여 주는 디자인은 돌아보기 것이 좋으니 하루 기록에도 같은 부품을"): 그날 기록 한 줄의 안쪽 모양 한 곳.
// [종류 칸] 시각 제목 — 돌아보기 '그날' 펼침(review-day-panel.js)과 하루 기록 [이 날 기록](diary-day-lines.js)이 같이 쓴다. 모양은 day-record-line.css.
// cls: 화면마다 덧붙일 이름 {kind, time, text}.
import {partStyles} from './part-styles.js';
await partStyles('day-record-line');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const recordInner = (line, {kind = '', time = '', text = ''} = {}) =>
  `<span class="drl-kind${kind ? ' ' + kind : ''}">${esc(line.label)}</span><span class="drl-text">${line.time ? `<time class="drl-time${time ? ' ' + time : ''}">${esc(line.time)}</time> ` : ''}<span${text ? ` class="${text}"` : ''}>${esc(line.title)}</span></span>`;
