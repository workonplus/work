// STUDY-TAB 오답(설계 docs/design/study-tab.md 2-6절): 모든 과목에서 틀린 문제를 모아 본다. 새 저장소는 없다 — 과목마다의 진도 줄(box)에 이미 쌓인 결과를 읽기만 한다.
// 오답 = 마지막으로 푼 결과가 틀림. 다시 맞히면 아래 '맞힌 것'으로 간다. 푸는 화면·채점·복습 간격은 과목의 것 그대로다(quiz.js).
import {el, button, runHead, foot} from './dom.js';
import {makeQuiz} from './quiz.js';
import {paintRead} from './marks.js';
import {wrongList, byWrongDay, redoOrder, DAY_MS} from '../study-model.mjs';
import {failEl, emptyEl} from '../wait-state.js';

// 과목의 문제 자료는 그 과목에 틀린 것이 있을 때만 받는다.
const TOPICS = Object.freeze([['history', '한국사', () => import('./history.js')], ['ncs', 'NCS', () => import('./ncs.js')], ['plant', '식물', () => import('./plant.js')]]);
const NAMES = Object.fromEntries(TOPICS), dayText = n => { const d = new Date(n * DAY_MS); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };

export function mountWrong(host, {boxes, today, askStudy, onRun}) {
  const quizzes = {}, banks = {}, opened = new Set(); let failed = false, only = '', back = '', rightOpen = false, turn = 0;
  const stop = () => { turn++; for (const q of Object.values(quizzes)) q.stop(); };
  const quit = () => { stop(); onRun(false); home(); };
  const show = (...kids) => { host.replaceChildren(...kids.flat(3).filter(Boolean)); host.closest('.st')?.scrollIntoView({block: 'start'}); };

  async function load() {
    const my = ++turn;
    try {
      await Promise.all(TOPICS.map(async ([topic, , mod]) => {
        await boxes[topic].load(); const ids = wrongList(boxes[topic].value).map(r => r.id); if (!ids.length) return;
        const {bank} = await mod(); await bank.ready?.(ids); banks[topic] = bank;
        quizzes[topic] ||= makeQuiz(host, {box: boxes[topic], today, askStudy, onRun, home: () => home(), spec: bank.spec, goal: bank.goal, easy: bank.easy, topic});
      })); if (my === turn) failed = false;
    } catch { if (my === turn) failed = true; }
  }
  const retry = async () => { await load(); if (host.isConnected) home(); };
  const all = () => TOPICS.flatMap(([topic]) => (banks[topic] ? wrongList(boxes[topic].value, banks[topic].known).map(r => ({...r, topic, key: `${topic}/${r.id}`})) : [])).sort(byWrongDay);

  /** 줄 하나: 문제 한 줄 · 과목 · 틀린 횟수 · 마지막으로 틀린 날. 펼칠 때 글을 그린다. */
  function rowEl(r) {
    const meta = [NAMES[r.topic], `${r.w}번`, r.day != null && dayText(r.day)].filter(Boolean).join(' · ');
    const fold = el('details', {class: 'st-fold', 'data-st-wrong': r.key}, el('summary', {}, el('span', {class: 'st-wrong-line'}, el('span', {class: 'st-grow st-clip', textContent: banks[r.topic].line(r.id).replace(/\s+/g, ' ')}), el('span', {class: 'st-dim', textContent: meta}))));
    const fill = () => { if (fold.childElementCount > 1) return; fold.append(el('div', {class: 'st-wrong-body'}, quizzes[r.topic].solved(r.id, banks[r.topic].spec(r.id), r.a), button('원래 문제', 'row-act', () => whole(r), {'data-st-whole': ''}))); paintRead(fold); };
    if (opened.has(r.key)) { fold.open = true; fill(); }
    fold.addEventListener('toggle', () => { if (fold.open) { opened.add(r.key); fill(); } else opened.delete(r.key); });
    return fold;
  }
  /** 원래 문제: 지문·보기까지 모두. [나가기]·뒤로가기는 보던 줄. */
  function whole(r) { back = r.key; onRun(true); quizzes[r.topic].look(r.id, {whole: true, a: r.a}); }

  /** 다시 풀기: 모인 것을 과목의 푸는 화면으로 차례로. 하나 풀 때마다 저장된다. */
  function redo(rows) {
    const list = redoOrder(rows), mine = ++turn; let n = 0, ok = 0; onRun(true);
    const next = () => {
      if (mine !== turn) return;
      if (n >= list.length) return show(el('h3', {class: 'st-title', textContent: '다시 풀기 끝'}), el('p', {textContent: `${list.length}개 가운데 ${ok}개를 맞혔어요.`}), foot('처음으로', quit));
      const {topic, id} = list[n]; quizzes[topic].item(id, runHead(`${NAMES[topic]} · 다시 풀기 ${n + 1}/${list.length}`, n / list.length, quit), right => { n++; if (right) ok++; next(); });
    };
    next();
  }

  function home() {
    if (failed) return show(failEl({onRetry: retry}));
    const rows = all(), topics = TOPICS.filter(([t]) => rows.some(r => r.topic === t)); if (!topics.some(([t]) => t === only)) only = '';
    if (!rows.length) return show(emptyEl('틀린 문제가 없어요'));
    const count = t => rows.filter(r => r.now && (!t || r.topic === t)).length, mine = rows.filter(r => !only || r.topic === only), wrong = mine.filter(r => r.now), right = mine.filter(r => !r.now);
    const pick = (t, name) => button(`${name} ${count(t)}`, 'ds-seg-btn', () => { only = t; home(); host.querySelector(`[data-st-only="${t}"]`)?.focus({preventScroll: true}); }, {'aria-pressed': String(only === t), 'data-st-only': t});
    show(el('div', {class: 'st-line st-wrong-head'}, el('div', {class: 'ds-seg ds-seg-tight', role: 'group', 'aria-label': '과목 거르기'}, topics.length > 1 && pick('', '전체'), topics.map(([t, name]) => pick(t, name))),
      wrong.length > 0 && button('다시 풀기', 'secondary', () => redo(wrong), {'data-st-go': ''})),
    wrong.length ? wrong.map(rowEl) : emptyEl('틀린 문제가 없어요'),
    right.length > 0 && el('details', {class: 'st-fold st-wrong-right', open: rightOpen, 'data-st-right': '', ontoggle: e => { if (e.target === e.currentTarget) rightOpen = e.target.open; }}, el('summary', {}, '맞힌 것', el('span', {class: 'st-dim', textContent: ` ${right.length}`})), right.map(rowEl)));
    const at = back && host.querySelector(`[data-st-wrong="${back}"]`); back = '';
    if (at) { at.scrollIntoView({block: 'nearest'}); at.querySelector('[data-st-whole]')?.focus({preventScroll: true}); }
  }
  return {home, stop, ready: load(), refresh: load};
}
