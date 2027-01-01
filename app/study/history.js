// STUDY-TAB 한국사(설계 docs/design/study-tab.md 2절): 하루치 = 복습 → 이야기 → 확인 → 문제 → 순서. 섞어 풀기·모의 25문제·요약 노트.
// 진도는 box(study-data.js stateBox)로만 고친다. 어디서 멈췄는지(cur)도 진도라 다른 기기에서 이어 한다.
import {el, button, bar, foot, asker} from './dom.js';
import {makeQuiz} from './quiz.js';
import {LESSONS, QUESTIONS, YEARS, NOTES} from './history-items.mjs';
import {STORIES, RELICS} from './history-stories.mjs';
import {ERAS, REVIEW_MAX, DRILL_MAX, MOCK_MIN, PASS, eraOf, due, nextLesson, learned, least, mockSet, shuffle, paceLine, examLine, dayNo} from '../study-model.mjs';
import {askDate} from '../ask-pick.js';
import {slotImg} from '../img-slot.js';
import {nameOfId} from './marks.js';
import {makeNotes} from './notes.js';

const Q = new Map(QUESTIONS.map(q => [q[0], q])), year = n => YEARS[n - 1];
const STEPS = [['rev', '복습'], ['read', '이야기'], ['card', '확인'], ['q', '문제'], ['ord', '순서']];
const uniq = a => [...new Set(a)];
const cardOf = id => { const [i, j] = id.slice(1).split('-').map(Number); return {lesson: LESSONS[i], pair: LESSONS[i]?.k[j]}; };
const relic = id => RELICS[id.slice(1)], photosOf = i => (STORIES[i] || []).flatMap(x => x[2] || []).map(n => `p${n}`);
const known = id => (id[0] === 'q' ? Q.has(Number(id.slice(1))) : id[0] === 'p' ? !!relic(id) : !!cardOf(id).pair);
const storyText = i => (STORIES[i] ? STORIES[i].flatMap(([h, ps]) => [h, ...ps]) : LESSONS[i].s).join('\n');
// 사진 칸은 크기를 미리 잡아 늦게 와도 글이 밀리지 않는다. 문제에서는 이름을 보이지 않는다(답이라서).
const out = (text, href) => (href ? el('a', {href, target: '_blank', rel: 'noopener noreferrer', textContent: text}) : text);
// 이용 조건이 바라는 표시: 만든 이·기관, 원본, 조건, 고친 것. 한 줄 회색 글로 문제에서도 보인다.
const relicBy = b => el('span', {class: 'st-relic-by'}, b.role && `${b.role} `, out(b.who, b.site), ' · ', out('원본', b.page), ' · ', out(b.terms, b.termsUrl), ` · ${b.edit}`);
// 사진은 공용 그림 칸(img-slot.js): 못 받으면 칸 가운데 ↻로 그 사진만 다시 받는다. onShown은 사진이 다 보일 때.
function relicPic(r, alt, onShown) {
  const pic = el('div', {class: 'st-relic-pic'}), img = el('img', {alt}), load = () => slotImg(pic, img, r.src, {retry: load, onShown});
  load(); return pic;
}
const photo = (r, asked, onShown) => el('figure', {class: 'st-relic'}, relicPic(r, asked ? '문제 사진' : r.t, onShown), !asked && el('figcaption', {}, el('b', {textContent: r.t}), el('span', {textContent: r.look})), relicBy(r.by));
const story = i => el('div', {class: 'st-story'}, STORIES[i] ? STORIES[i].map(([h, ps, pics = []]) => [el('h4', {textContent: h}), ps.map(t => el('p', {textContent: t})), pics.map(n => photo(RELICS[n]))]) : LESSONS[i].s.map(t => el('p', {textContent: t})));
const source = q => el('div', {class: 'st-src', textContent: q[1].replace(/\*\*/g, '')});

// ---------- 한 문항(문제 q · 단서 카드 k · 유물 사진 p) ----------
function spec(id) {
  if (id[0] === 'q') {
    const q = Q.get(Number(id.slice(1))), answer = q[3][q[4] - 1];
    return {body: [source(q), el('p', {class: 'st-q', textContent: q[2]})], ask: q[2], options: q[3].map((t, i) => [t, i + 1 === q[4]]), answer, why: q[5], label: eraOf(q[0]), about: `${q[1]}\n${q[2]}\n${q[3].join('\n')}\n정답: ${answer}\n해설: ${q[5]}`};
  }
  if (id[0] === 'p') {
    const r = relic(id), all = [r.answer, ...r.others], why = `${r.t}: ${r.look}`; let shown; const wait = new Promise(done => { shown = done; });
    return {wait, body: [photo(r, true, shown), el('p', {class: 'st-q', textContent: r.ask})], ask: r.ask, options: shuffle(all.map((t, i) => [t, !i, i])), picked: i => all[i], answer: r.answer, why, label: r.t, about: `${r.ask}\n정답: ${r.answer}\n${why}`};
  }
  const {lesson, pair} = cardOf(id), answer = pair[1], why = `${pair[0]} → ${answer}`;
  return {body: [el('p', {class: 'st-dim', textContent: lesson.t}), el('p', {class: 'st-q', textContent: pair[0]})], ask: pair[0], options: shuffle([answer, ...shuffle(uniq(lesson.k.map(x => x[1]).filter(x => x !== answer))).slice(0, 3)]).map(t => [t, t === answer, lesson.k.findIndex(x => x[1] === t)]), picked: i => lesson.k[i]?.[1], answer, why, label: lesson.t, about: `${lesson.t}\n${lesson.s.join('\n')}\n${why}`};
}
/** 오답(wrong.js)이 과목마다 쓰는 것: 문항 → 문제, 이 앱이 아는 문항인가, 목록에 보일 한 줄(물음이 서로 비슷한 문제는 자료 글). */
export const bank = {spec, known, line: id => (id[0] === 'q' ? Q.get(Number(id.slice(1)))[1].replace(/\*\*/g, '') : id[0] === 'p' ? `유물 사진 · ${relic(id).ask}` : cardOf(id).pair[0])};

export function mountHistory(host, {box, today, askStudy, onRun, notify}) {
  const s = () => box.value, quiz = makeQuiz(host, {box, today, askStudy, onRun, home: () => home(), spec, topic: 'history'}), {show, begin, stop, quit, head: headOf, item, drill, day, read} = quiz;

  // 노트 폴더에 써 둔 학습 노트(notes.js): 처음 화면 아래에 권·과 목록, 누르면 이 칸 안에서 읽는다.
  const lib = makeNotes(host, {topic: 'history', box, today, show, begin, quit: () => { lib.stop(); quit(); }, home: () => home(), notify, label: '한국사'});

  // ---------- 하루치 ----------
  function start(i) {
    const c = LESSONS[i], now = day();
    const cur = {i, s: 0, n: 0, ok: 0, all: 0, rev: due(s(), now).filter(known).slice(0, REVIEW_MAX), cards: shuffle([...c.k.map((_, j) => `k${i}-${j}`), ...photosOf(i)]), qs: c.q.map(n => `q${n}`), again: []};
    box.change(v => { v.cur = structuredClone(cur); }, {now: true}); go();
  }
  function go() { begin(); step(); }
  function step() {
    const u = s().cur, c = u && LESSONS[u.i]; if (!c) return quit();
    const at = STEPS[u.s]; if (!at) return done();
    const list = {rev: u.rev, card: u.cards, q: u.qs}[at[0]], total = list ? list.length : 1;
    const forward = () => { box.change(v => { v.cur.s++; v.cur.n = 0; }, {now: true}); step(); };
    if (list && u.n >= total) return forward();
    const head = headOf(`${u.i + 1}일차 · ${at[1]}${list ? ` ${u.n + 1}/${total}` : ''}`, (u.s + u.n / total) / STEPS.length);
    if (list) return item(list[u.n], head, ok => { const id = list[u.n]; box.change(v => {
      const w = v.cur; if (at[0] !== 'rev') { w.all++; if (ok) w.ok++; }
      if (at[0] === 'card' && !ok && !w.again.includes(id)) { w.again.push(id); w.cards.push(id); } // 틀린 카드는 그 자리에서 한 번 더
      w.n++;
    }); step(); });
    if (at[0] === 'read') return show(head, lessonPage(u.i), foot('확인하러 가기', forward));
    // 순서 맞히기: 그날 연도에 앞에서 배운 연도를 섞어 넷.
    const old = shuffle(LESSONS.slice(0, u.i).flatMap(x => x.y)), pool = shuffle([...c.y, ...old.slice(0, Math.max(0, 4 - c.y.length))]).slice(0, 4);
    if (pool.length < 3) return forward();
    order(head, pool, ok => { box.change(v => { v.cur.all++; if (ok) v.cur.ok++; }); forward(); });
  }
  /** 하루치의 읽는 글(이야기·단서·헷갈리는 것·연도): 글 칸 하나. 하루치 안에서도, 댓글·밑줄에서 다시 열 때도 같은 것을 그린다. */
  const lessonPage = i => { const c = LESSONS[i]; return [el('p', {class: 'st-dim', textContent: c.e}), read.box(`lesson-${i + 1}`, `${i + 1}일차 · ${c.t}`, [el('h3', {class: 'st-title', textContent: c.t}), story(i),
    el('h4', {textContent: '이 단서가 나오면'}), el('dl', {class: 'st-kv'}, c.k.map(x => el('div', {}, el('dt', {textContent: x[0]}), el('dd', {textContent: x[1]})))),
    el('h4', {textContent: '헷갈리는 것'}), el('ul', {class: 'st-ul'}, c.p.map(t => el('li', {textContent: t}))),
    c.y.length > 0 && [el('h4', {textContent: '오늘 연도'}), years(c.y)]]), asker(`${c.t}\n${storyText(i)}`, askStudy)]; };
  const years = list => el('dl', {class: 'st-kv is-year'}, list.map(n => el('div', {}, el('dt', {textContent: year(n)[1]}), el('dd', {textContent: year(n)[2]}))));
  function order(head, pool, next) {
    const right = [...pool].sort((a, b) => a - b), got = [], after = el('div');
    const picks = pool.map(n => button(year(n)[2], 'st-opt', () => {
      const i = got.indexOf(n); if (i >= 0) got.splice(i, 1); else got.push(n);
      picks.forEach((b, j) => { const at = got.indexOf(pool[j]); b.textContent = (at >= 0 ? `${at + 1}. ` : '') + year(pool[j])[2]; b.classList.toggle('is-on', at >= 0); });
      if (got.length < pool.length) return;
      const ok = got.every((x, k) => x === right[k]); picks.forEach(b => { b.disabled = true; b.classList.remove('is-on'); b.classList.add(ok ? 'is-right' : 'is-wrong'); });
      after.append(el('div', {class: 'st-why', role: 'status'}, el('b', {textContent: ok ? '맞았어요' : '순서가 달라요'}), years(right)), foot('다음', () => next(ok)));
      after.scrollIntoView({block: 'nearest'});
    }));
    show(head, el('p', {class: 'st-q', textContent: '먼저 일어난 일부터 차례로 누르세요.'}), picks, after);
  }
  function done() {
    const u = structuredClone(s().cur), now = day(); box.change(v => { v.done[u.i] = {d: now, ok: u.ok, all: u.all}; v.cur = null; }, {now: true});
    const miss = u.qs.concat(uniq(u.cards)).filter(id => s().box[id]?.b === 0);
    show(el('h3', {class: 'st-title', textContent: `${u.i + 1}일차 끝 · ${LESSONS[u.i].t}`}), el('p', {textContent: `${u.all}개 가운데 ${u.ok}개를 맞혔어요.${miss.length ? ` 틀린 ${miss.length}개는 내일 복습에 다시 나와요.` : ''}`}),
      miss.length > 0 && el('ul', {class: 'st-ul'}, miss.map(id => { if (id[0] === 'q') return el('li', {textContent: Q.get(Number(id.slice(1)))[5]}); if (id[0] === 'p') return el('li', {textContent: `${relic(id).t}: ${relic(id).look}`}); const {pair} = cardOf(id); return el('li', {textContent: `${pair[0]} → ${pair[1]}`}); })), foot('처음으로', quit));
  }

  // ---------- 모의 ----------
  const mock = () => quiz.mock({ids: mockSet(s()).map(n => `q${n}`), minutes: MOCK_MIN, result: ({p, ids, right}) => el('p', {textContent: `${ids.length}문제 가운데 ${ids.filter(right).length}개를 맞혔어요. ${p >= 80 ? '1급 점수대예요.' : p >= PASS ? '2급 점수대예요.' : '2급은 70점부터예요. 틀린 문제는 내일부터 복습에 나와요.'}`})});

  // ---------- 요약 노트 ----------
  function note([title, text], at, peeked = false) {
    if (!peeked) begin(); const out = [], ls = text.split('\n'), cells = x => x.replace(/^\||\|\s*$/g, '').split('|').map(t => t.trim()), item = /^(- |\d+\. )/;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i]; if (!l.trim()) continue;
      if (l.startsWith('## ')) out.push(el('h4', {textContent: l.slice(3)}));
      else if (l[0] === '|') { const rows = []; while (ls[i]?.[0] === '|') rows.push(ls[i++]); i--; out.push(el('div', {class: 'st-table'}, el('table', {}, el('tr', {}, cells(rows[0]).map(c => el('th', {textContent: c}))), rows.slice(2).map(r => el('tr', {}, cells(r).map(c => el('td', {textContent: c}))))))); }
      else if (item.test(l)) { const u = el(l[0] === '-' ? 'ul' : 'ol', {class: 'st-ul'}); while (item.test(ls[i] || '')) u.append(el('li', {textContent: ls[i++].replace(item, '')})); i--; out.push(u); }
      else out.push(el('p', {textContent: l}));
    }
    show(el('div', {class: 'st-line'}, el('h3', {class: 'st-title', textContent: title}), button('나가기', 'row-act', quit, {'data-st-quit': ''})), read.box(`note-${at + 1}`, `요약 노트 · ${title}`, out));
  }

  // ---------- 처음 화면 ----------
  function home() {
    if (lib.query) { show(lib.section()); return; } // 찾기 칸에 글이 있으면 찾은 노트만
    const v = s(), now = day(), n = nextLesson(v, LESSONS.length), left = LESSONS.filter((_, i) => !v.done[i]).length, wait = due(v, now).filter(known), cur = v.cur && LESSONS[v.cur.i] ? v.cur : null;
    const todayDone = Object.values(v.done).some(x => x.d === now), ready = learned(v, LESSONS);
    const main = cur ? [el('p', {}, el('b', {textContent: `${cur.i + 1}일차 · ${LESSONS[cur.i].t}`}), el('span', {class: 'st-dim', textContent: ' 하다 멈춤'})), button('이어서 하기', 'primary', go, {'data-st-go': ''})]
      : n >= 0 ? [el('p', {}, el('b', {textContent: `${n + 1}일차 · ${LESSONS[n].t}`}), el('span', {class: 'st-dim is-block', textContent: `${wait.length ? `복습 ${Math.min(REVIEW_MAX, wait.length)}개 → ` : ''}이야기 → 확인 ${LESSONS[n].k.length + photosOf(n).length}개 → 문제 ${LESSONS[n].q.length}개`})), button(todayDone ? '하나 더 하기' : '오늘 공부 시작', todayDone ? 'secondary' : 'primary', () => start(n), {'data-st-go': ''})]
      : [el('p', {textContent: wait.length ? `복습할 것이 ${wait.length}개 있어요.` : '오늘 복습할 것은 없어요.'}), wait.length > 0 && button('복습하기', 'primary', () => drill('복습', wait.slice(0, DRILL_MAX)), {'data-st-go': ''})];
    const date = button(v.exam ? examLine(v.exam, now) : '시험일 정하기', 'row-act', async () => { const got = await askDate(date, {text: '한국사 시험일', value: v.exam || ''}); if (got) { box.change(b => { b.exam = got; }, {now: true}); home(); } }, {'data-st-exam': ''});
    show(el('div', {class: 'st-card'}, main, bar(1 - left / LESSONS.length), el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: paceLine(left, v.exam, now)}), date)),
      el('div', {class: 'st-row'}, wait.length > 0 && n >= 0 && button(`복습만 ${Math.min(DRILL_MAX, wait.length)}개`, 'secondary', () => drill('복습', wait.slice(0, DRILL_MAX))), ready.length > 0 && button('배운 데까지 10문제', 'secondary', () => drill('섞어 풀기', least(v, ready).slice(0, 10).map(x => `q${x}`))), button(`유물 사진 ${Object.keys(RELICS).length}장`, 'secondary', () => drill('유물 사진', shuffle(Object.keys(RELICS)).map(x => `p${x}`)), {'data-st-relics': ''}), button(`모의 25문제 (${MOCK_MIN}분)`, 'secondary', mock)),
      v.mocks.length > 0 && el('p', {class: 'st-dim', textContent: `모의 점수: ${v.mocks.slice(-6).map(m => `${m.p}점`).join(' → ')}`}),
      ERAS.map(([era]) => {
        const rows = LESSONS.map((c, i) => [c, i]).filter(x => x[0].e === era), fin = rows.filter(x => v.done[x[1]]).length; let a = 0, b = 0; for (const k in v.qs) if (eraOf(Number(k)) === era) { a += v.qs[k][0]; b += v.qs[k][1]; }
        return el('details', {class: 'st-fold', open: n >= 0 && LESSONS[n].e === era}, el('summary', {}, era, el('span', {class: 'st-dim', textContent: ` ${fin}/${rows.length}${b ? ` · 정답률 ${Math.round(a / b * 100)}%` : ''}`})),
          rows.map(([c, i]) => el('button', {type: 'button', class: 'st-lesson', onclick: () => (cur?.i === i ? go() : start(i))}, el('span', {class: `st-num${v.done[i] ? ' is-done' : ''}`, textContent: String(i + 1)}), el('span', {class: 'st-grow', textContent: c.t}), el('span', {class: 'st-dim', textContent: v.done[i] ? `${v.done[i].ok}/${v.done[i].all}` : ''}))));
      }),
      el('details', {class: 'st-fold'}, el('summary', {textContent: '요약 노트'}), el('div', {class: 'st-row'}, NOTES.map((x, i) => button(x[0].replace(/ \(.*/, ''), 'secondary', () => note(x, i))))),
      lib.section(), el('p', {class: 'st-dim', textContent: '문제는 실제 기출이 아니라 새로 쓴 거예요.'}));
    lib.settle();
  }
  // 댓글·밑줄 모아 보기에서 그 글 열기: 번호 → 이 과목이 아는 글 이름. 하루치 글·요약 노트는 그 글을, 문항은 답·해설과 함께 다시 본다(진도는 그대로).
  const items = () => [...QUESTIONS.map(q => `q${q[0]}`), ...LESSONS.flatMap((c, i) => c.k.map((_, j) => `k${i}-${j}`)), ...Object.keys(RELICS).map(x => `p${x}`)];
  function peek(id) {
    const name = nameOfId('history', id, [...LESSONS.map((_, i) => `lesson-${i + 1}`), ...NOTES.map((_, i) => `note-${i + 1}`), ...items().flatMap(x => [x, read.whyName(x)])]); if (!name) return false;
    const n = Number(name.split('-')[1]) - 1;
    if (name.startsWith('lesson-')) { show(el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: `${n + 1}일차`}), button('나가기', 'row-act', quit, {'data-st-quit': ''})), lessonPage(n), foot('처음으로', quit)); }
    else if (name.startsWith('note-')) note(NOTES[n], n, true); else quiz.look(name.replace(/\.why$/, ''));
    return true;
  }
  return {home, stop() { lib.stop(); stop(); }, peek, ready: lib.load(), refresh: lib.load, resume: lib.resume, notes: lib, leaveText: quiz.leaveText};
}
