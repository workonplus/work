// STUDY-TAB: 공부 칸이 함께 쓰는 작은 화면 부품. 글은 모두 글자로만 넣는다(HTML로 넣는 곳 없음).
import {askConfirm} from '../small-notice.js';

export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in props) { if (k === 'class') e.className = props[k]; else if (k.includes('-')) e.setAttribute(k, props[k]); else e[k] = props[k]; }
  e.append(...kids.flat(3).filter(x => x != null && x !== false && x !== ''));
  return e;
};
export const button = (text, cls, onclick, props = {}) => el('button', {type: 'button', class: cls, textContent: text, onclick, ...props});
export const bar = share => { const i = el('i'); i.style.width = `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`; return el('div', {class: 'st-bar', 'aria-hidden': 'true'}, i); };
export const runHead = (text, share, onQuit) => el('div', {class: 'st-run-head'}, el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: text}), button('나가기', 'row-act', onQuit, {'data-st-quit': ''})), bar(share));
/** 나가기 전에 묻기(모의처럼 푼 답이 사라질 때). text가 비면 묻지 않고 참. */
export const askLeave = (at, text, ok = '나가기') => (text ? askConfirm(at, {text, ok, cancel: '머물기', danger: true}) : Promise.resolve(true));
export const foot = (text, onclick) => el('div', {class: 'st-foot'}, button(text, 'primary', onclick, {'data-st-next': ''}));
/** 자료 표 {n: 이름, h: 머리 칸, r: 줄}. 숫자 칸은 오른쪽에 맞춘다. */
export const grid = t => el('div', {class: 'st-table'}, t.n && el('b', {textContent: t.n}), el('table', {}, el('tr', {}, t.h.map(c => el('th', {textContent: c}))), t.r.map(r => el('tr', {}, r.map(c => el('td', {class: /^[\d,.]+$/.test(c) ? 'is-num' : '', textContent: c}))))));
const EASY = '무슨 말인지 모르겠어요. 앞뒤 사정부터 아주 쉽게 설명하고, 외우는 요령도 하나 알려 주세요.';
/** 묻기 줄: [더 쉽게 설명] + 질문 칸. about(보고 있는 내용)만 보낸다. */
export function asker(about, askStudy, easy = EASY) {
  const out = el('p', {class: 'st-answer', role: 'status', hidden: true}), field = el('input', {type: 'text', maxLength: 300, placeholder: '궁금한 것 묻기', 'aria-label': '궁금한 것'});
  const ask = async question => {
    all.forEach(b => { b.disabled = true; }); out.hidden = false; out.textContent = '답을 만드는 중…';
    const got = await askStudy({kind: 'study_ask', about: String(about).slice(0, 11000), question});
    out.textContent = got.ok ? got.data.answer : got.message; all.forEach(b => { b.disabled = false; });
  };
  const send = () => { const q = field.value.trim(); if (q) void ask(q); };
  const all = [button('더 쉽게 설명', 'secondary', () => ask(easy)), button('묻기', 'secondary', send)];
  field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && !all[1].disabled) { e.preventDefault(); send(); } });
  return el('div', {class: 'st-ask'}, el('div', {class: 'st-ask-row'}, all[0], field, all[1]), out);
}
