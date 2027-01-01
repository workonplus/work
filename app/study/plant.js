// STUDY-TAB 식물보호(설계 docs/design/study-tab.md 2-3절): 병 이름을 보고 병원체 맞히기 — 퀴즈 10문제와 카드 넘기기.
// 푸는 틀·진도 모양·복습 간격은 한국사와 같다(quiz.js·study-model.mjs). 퀴즈와 카드는 같은 문항(q번호)이라 복습도 함께 쌓인다.
import {el, button, bar} from './dom.js';
import {makeQuiz} from './quiz.js';
import {ITEMS, KINDS, TIPS, TWINS} from './plant-items.mjs';
import {mark, due, least, shuffle} from '../study-model.mjs';
import {nameOfId} from './marks.js';
import {makeNotes} from './notes.js';

const Q = new Map(ITEMS.map(x => [`q${x[0]}`, x])), COUNT = 10, TRAPS = ITEMS.filter(x => x[4]).map(x => `q${x[0]}`);
const ASK = '이 병의 병원체는?', name = id => Q.get(id)[1];
const spec = id => { const [, t, kind, why] = Q.get(id); return {body: [el('p', {class: 'st-dim', textContent: ASK}), el('p', {class: 'st-face', textContent: t})], ask: t, options: KINDS.map(k => [k, k === kind]), answer: kind, why, label: '병원체', about: `과목: 식물보호산업기사 식물병리학 · 병 이름과 병원체\n${t}\n정답: ${kind}\n${why}`}; };
/** 오답(wrong.js)이 쓰는 것. */
export const bank = {spec, known: id => Q.has(id), line: name};

const tips = rows => el('dl', {class: 'st-kv is-year is-tips'}, rows.map(([k, line, list]) => el('div', {}, el('dt', {textContent: k}), el('dd', {}, el('b', {textContent: line}), el('span', {class: 'st-dim is-block', textContent: list})))));

export function mountPlant(host, {box, today, askStudy, onRun, notify}) {
  const quiz = makeQuiz(host, {box, today, askStudy, onRun, home: () => home(), spec, topic: 'plant'}), {show, begin, stop, quit, head, drill, day, read} = quiz;
  // 노트 폴더에 써 둔 학습 노트(notes.js): 퀴즈·카드 아래에 권·과 목록, 누르면 이 칸 안에서 읽는다.
  const lib = makeNotes(host, {topic: 'plant', box, today, show, begin, quit: () => { lib.stop(); quit(); }, home: () => home(), notify, label: '식물'});
  const wait = () => due(box.value, day()).filter(id => Q.has(id));
  /** 오늘 복습할 것 먼저, 모자라면 덜 푼 것으로 채운다. */
  const pick = () => shuffle([...new Set([...wait(), ...least(box.value, ITEMS.map(x => x[0])).map(n => `q${n}`)])].slice(0, COUNT));

  // ---------- 카드 넘기기: 이름을 보고 말한 뒤 뒤집어 맞았는지 스스로 고른다 ----------
  function cards(ids) {
    begin(); let n = 0; const miss = [];
    const face = () => {
      if (n >= ids.length) return show(el('h3', {class: 'st-title', textContent: '카드 끝'}), el('p', {textContent: `${ids.length}장 가운데 ${ids.length - miss.length}장을 알고 있었어요.${miss.length ? ` 헷갈린 ${miss.length}장은 내일 복습에 다시 나와요.` : ''}`}),
        miss.length > 0 && el('ul', {class: 'st-ul'}, miss.map(id => el('li', {textContent: `${name(id)} → ${Q.get(id)[2]}`}))),
        el('div', {class: 'st-foot'}, miss.length > 0 && button('헷갈린 것만 다시', 'secondary', () => cards(shuffle(miss)), {'data-st-again': ''}), button('처음으로', 'primary', quit, {'data-st-next': ''})));
      const id = ids[n], [, t, kind, why] = Q.get(id), top = head(`카드 ${n + 1}/${ids.length}`, n / ids.length);
      const say = ok => { const now = day(); box.change(v => mark(v, id, ok, now)); if (!ok) miss.push(id); n++; face(); };
      const flip = () => { const back = read.box(read.whyName(id), `병원체 · ${t}`, [el('span', {class: 'st-dim', textContent: t}), el('b', {class: 'st-face', textContent: kind}), el('p', {textContent: why})], {cls: 'st-flip is-back'}); back.setAttribute('role', 'status');
        show(top, back,
        el('div', {class: 'st-foot'}, button('헷갈렸어요', 'secondary', () => say(false), {'data-st-no': ''}), button('알고 있었어요', 'primary', () => say(true), {'data-st-next': ''}))); host.querySelector('[data-st-next]').focus({preventScroll: true}); };
      show(top, el('button', {type: 'button', class: 'st-flip', onclick: flip, 'data-st-flip': ''}, el('span', {class: 'st-dim', textContent: ASK}), el('b', {class: 'st-face', textContent: t}), el('span', {class: 'st-dim', textContent: '먼저 말해 보고 눌러서 뒤집기'})));
    };
    face();
  }

  // ---------- 처음 화면 ----------
  function home() {
    if (lib.query) { show(lib.section()); return; } // 찾기 칸에 글이 있으면 찾은 노트만
    const v = box.value, back = wait().length, know = ITEMS.filter(([n]) => v.box[`q${n}`]?.b > 0).length;
    show(el('div', {class: 'st-card'}, el('p', {}, el('b', {textContent: '병 이름 보고 병원체 맞히기'}), el('span', {class: 'st-dim is-block', textContent: back ? `오늘 복습할 것 ${back}개부터 나와요.` : '틀린 것은 내일, 맞힌 것은 며칠 뒤에 다시 나와요.'})),
      el('div', {class: 'st-row'}, button(`퀴즈 ${COUNT}문제`, 'primary', () => drill('퀴즈', pick()), {'data-st-go': ''}), button(`카드 ${COUNT}장`, 'secondary', () => cards(pick()), {'data-st-cards': ''}), button(`함정만 ${TRAPS.length}문제`, 'secondary', () => drill('함정', shuffle(TRAPS)), {'data-st-traps': ''})),
      bar(know / ITEMS.length), el('span', {class: 'st-dim', textContent: `${ITEMS.length}개 가운데 ${know}개를 알아요.`})),
      lib.section(),
      el('h4', {textContent: '외울 문장'}), read.box('tips', '외울 문장', tips(TIPS)), el('h4', {textContent: '이름은 같은데 병원체가 다른 것'}), read.box('twins', '이름은 같은데 병원체가 다른 것', tips(TWINS)),
      el('p', {class: 'st-dim', textContent: '문제는 실제 기출이 아니라 새로 쓴 거예요. 교재와 다르면 교재를 따르세요.'}));
    lib.settle();
  }
  // 댓글·밑줄 모아 보기에서 그 글 열기: 외울 문장은 처음 화면에 있고, 문항은 답·까닭과 함께 다시 본다.
  function peek(id) {
    const name = nameOfId('plant', id, ['tips', 'twins', ...[...Q.keys()].flatMap(x => [x, read.whyName(x)])]); if (!name) return false;
    if (name === 'tips' || name === 'twins') home(); else quiz.look(name.replace(/\.why$/, ''));
    return true;
  }
  return {home, stop() { lib.stop(); stop(); }, peek, ready: lib.load(), refresh: lib.load, resume: lib.resume, notes: lib, leaveText: quiz.leaveText};
}
