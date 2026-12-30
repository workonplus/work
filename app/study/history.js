// STUDY-TAB 한국사(설계 docs/design/study-tab.md 2절): 하루치 = 복습 → 이야기 → 확인 → 문제 → 순서. 섞어 풀기·모의 25문제·요약 노트.
// 진도는 box(study-data.js stateBox)로만 고친다. 어디서 멈췄는지(cur)도 진도라 다른 기기에서 이어 한다.
import {el, button, bar, runHead, foot, asker} from './dom.js';
import {LESSONS, QUESTIONS, YEARS, NOTES} from './history-items.mjs';
import {ERAS, REVIEW_MAX, DRILL_MAX, MOCK_MIN, PASS, eraOf, mark, due, nextLesson, learned, least, mockSet, shuffle, paceLine, examLine, dayNo} from '../study-model.mjs';
import {askDate} from '../ask-pick.js';

const Q = new Map(QUESTIONS.map(q => [q[0], q])), year = n => YEARS[n - 1];
const STEPS = [['rev', '복습'], ['read', '이야기'], ['card', '확인'], ['q', '문제'], ['ord', '순서']];
const uniq = a => [...new Set(a)];
const cardOf = id => { const [i, j] = id.slice(1).split('-').map(Number); return {lesson: LESSONS[i], pair: LESSONS[i]?.k[j]}; };
const known = id => (id[0] === 'q' ? Q.has(Number(id.slice(1))) : !!cardOf(id).pair);
const source = q => el('div', {class: 'st-src', textContent: q[1].replace(/\*\*/g, '')});

export function mountHistory(host, {box, today, askStudy, onRun}) {
  let clock = 0, run = 0;
  const s = () => box.value, day = () => dayNo(today());
  const show = (...kids) => { host.replaceChildren(...kids.flat(3).filter(Boolean)); host.closest('.st')?.scrollIntoView({block: 'start'}); };
  const begin = () => { run++; onRun(true); }, quit = () => { stop(); onRun(false); home(); };
  function stop() { run++; clearInterval(clock); clock = 0; void box.flush(); }

  // ---------- 한 문항 ----------
  function item(id, head, next) {
    let options, answer, why, body, about;
    if (id[0] === 'q') {
      const q = Q.get(Number(id.slice(1))); answer = q[3][q[4] - 1]; why = q[5]; options = q[3].map((t, i) => [t, i + 1 === q[4]]);
      body = [source(q), el('p', {class: 'st-q', textContent: q[2]})]; about = `${q[1]}\n${q[2]}\n${q[3].join('\n')}\n정답: ${answer}\n해설: ${why}`;
    } else {
      const {lesson, pair} = cardOf(id); answer = pair[1]; why = `${pair[0]} → ${answer}`;
      options = shuffle([answer, ...shuffle(uniq(lesson.k.map(x => x[1]).filter(x => x !== answer))).slice(0, 3)]).map(t => [t, t === answer]);
      body = [el('p', {class: 'st-dim', textContent: lesson.t}), el('p', {class: 'st-q', textContent: pair[0]})]; about = `${lesson.t}\n${lesson.s.join('\n')}\n${why}`;
    }
    const after = el('div'), skip = button('모르겠어요', 'secondary', () => finish(null, false));
    const picks = options.map(([t, right]) => button(t, 'st-opt', () => finish(t, right)));
    function finish(text, ok) {
      picks.forEach((b, i) => { b.disabled = true; if (options[i][1]) b.classList.add('is-right'); else if (options[i][0] === text) b.classList.add('is-wrong'); }); skip.hidden = true;
      const now = day(); box.change(v => mark(v, id, ok, now));
      after.append(el('div', {class: 'st-why', role: 'status'}, el('b', {textContent: ok ? '맞았어요' : `정답: ${answer}`}), el('p', {textContent: why})), asker(about, askStudy), foot('다음', () => next(ok)));
      after.querySelector('[data-st-next]').focus({preventScroll: true}); if (!ok) after.scrollIntoView({block: 'nearest'});
    }
    show(head, body, picks, skip, after);
  }

  // ---------- 하루치 ----------
  function start(i) {
    const c = LESSONS[i], now = day();
    const cur = {i, s: 0, n: 0, ok: 0, all: 0, rev: due(s(), now).filter(known).slice(0, REVIEW_MAX), cards: shuffle(c.k.map((_, j) => `k${i}-${j}`)), qs: c.q.map(n => `q${n}`), again: []};
    box.change(v => { v.cur = structuredClone(cur); }, {now: true}); go();
  }
  function go() { begin(); step(); }
  function step() {
    const u = s().cur, c = u && LESSONS[u.i]; if (!c) return quit();
    const at = STEPS[u.s]; if (!at) return done();
    const list = {rev: u.rev, card: u.cards, q: u.qs}[at[0]], total = list ? list.length : 1;
    const forward = () => { box.change(v => { v.cur.s++; v.cur.n = 0; }, {now: true}); step(); };
    if (list && u.n >= total) return forward();
    const head = runHead(`${u.i + 1}일차 · ${at[1]}${list ? ` ${u.n + 1}/${total}` : ''}`, (u.s + u.n / total) / STEPS.length, quit);
    if (list) return item(list[u.n], head, ok => { const id = list[u.n]; box.change(v => {
      const w = v.cur; if (at[0] !== 'rev') { w.all++; if (ok) w.ok++; }
      if (at[0] === 'card' && !ok && !w.again.includes(id)) { w.again.push(id); w.cards.push(id); } // 틀린 카드는 그 자리에서 한 번 더
      w.n++;
    }); step(); });
    if (at[0] === 'read') return show(head, el('p', {class: 'st-dim', textContent: c.e}), el('h3', {class: 'st-title', textContent: c.t}), el('div', {class: 'st-story'}, c.s.map(t => el('p', {textContent: t}))),
      el('h4', {textContent: '이 단서가 나오면'}), el('dl', {class: 'st-kv'}, c.k.map(x => el('div', {}, el('dt', {textContent: x[0]}), el('dd', {textContent: x[1]})))),
      el('h4', {textContent: '헷갈리는 것'}), el('ul', {class: 'st-ul'}, c.p.map(t => el('li', {textContent: t}))),
      c.y.length > 0 && [el('h4', {textContent: '오늘 연도'}), years(c.y)], asker(`${c.t}\n${c.s.join('\n')}`, askStudy), foot('확인하러 가기', forward));
    // 순서 맞히기: 그날 연도에 앞에서 배운 연도를 섞어 넷.
    const old = shuffle(LESSONS.slice(0, u.i).flatMap(x => x.y)), pool = shuffle([...c.y, ...old.slice(0, Math.max(0, 4 - c.y.length))]).slice(0, 4);
    if (pool.length < 3) return forward();
    order(head, pool, ok => { box.change(v => { v.cur.all++; if (ok) v.cur.ok++; }); forward(); });
  }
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
      miss.length > 0 && el('ul', {class: 'st-ul'}, miss.map(id => { if (id[0] === 'q') return el('li', {textContent: Q.get(Number(id.slice(1)))[5]}); const {pair} = cardOf(id); return el('li', {textContent: `${pair[0]} → ${pair[1]}`}); })), foot('처음으로', quit));
  }

  // ---------- 복습·섞어 풀기·모의 ----------
  function drill(name, ids) {
    begin(); let n = 0, ok = 0;
    const next = () => (n >= ids.length ? show(el('h3', {class: 'st-title', textContent: `${name} 끝`}), el('p', {textContent: `${ids.length}개 가운데 ${ok}개를 맞혔어요.`}), foot('처음으로', quit))
      : item(ids[n], runHead(`${name} ${n + 1}/${ids.length}`, n / ids.length, quit), r => { n++; if (r) ok++; next(); }));
    next();
  }
  function mock() {
    begin(); const mine = run, ids = mockSet(s()), pick = new Map(), end = Date.now() + MOCK_MIN * 6e4, left = el('b', {class: 'st-num'}); let n = 0;
    const tick = () => { if (mine !== run) return; const r = Math.max(0, Math.round((end - Date.now()) / 1000)); left.textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; if (!r) grade(); };
    clock = setInterval(tick, 500);
    function draw() {
      const q = Q.get(ids[n]), picks = q[3].map((t, i) => button(t, `st-opt${pick.get(q[0]) === i + 1 ? ' is-on' : ''}`, () => { pick.set(q[0], i + 1); picks.forEach((b, j) => b.classList.toggle('is-on', j === i)); }));
      show(runHead(`모의 ${n + 1}/${ids.length}`, n / ids.length, quit), el('p', {class: 'st-dim'}, '남은 시간 ', left), source(q), el('p', {class: 'st-q', textContent: q[2]}), picks,
        el('div', {class: 'st-foot'}, button('앞 문제', 'secondary', () => { n--; draw(); }, {disabled: !n}), n < ids.length - 1 ? button('다음 문제', 'primary', () => { n++; draw(); }, {'data-st-next': ''}) : button(`채점하기${pick.size < ids.length ? ` (안 푼 문제 ${ids.length - pick.size})` : ''}`, 'primary', grade, {'data-st-next': ''})));
      tick();
    }
    function grade() {
      clearInterval(clock); clock = 0; if (mine !== run) return;
      const now = day(), wrong = ids.filter(x => pick.get(x) !== Q.get(x)[4]), p = Math.round((ids.length - wrong.length) / ids.length * 100);
      box.change(v => { for (const x of ids) mark(v, `q${x}`, !wrong.includes(x), now); v.mocks = [...v.mocks, {d: now, p}].slice(-20); }, {now: true});
      show(el('h3', {class: 'st-title', textContent: `${p}점`}), el('p', {textContent: `${ids.length}문제 가운데 ${ids.length - wrong.length}개를 맞혔어요. ${p >= 80 ? '1급 점수대예요.' : p >= PASS ? '2급 점수대예요.' : '2급은 70점부터예요. 틀린 문제는 내일부터 복습에 나와요.'}`}),
        el('p', {class: 'st-dim', textContent: '새로 쓴 문제라 실제 시험과 난이도가 다를 수 있어요.'}),
        wrong.map(x => { const q = Q.get(x); return el('details', {class: 'st-fold'}, el('summary', {textContent: `${eraOf(x)} · ${q[3][q[4] - 1]}`}), source(q), el('p', {class: 'st-q', textContent: q[2]}), el('p', {textContent: pick.has(x) ? `내 답: ${q[3][pick.get(x) - 1]}` : '안 풀었어요.'}), el('p', {textContent: q[5]})); }), foot('처음으로', quit));
    }
    draw();
  }

  // ---------- 요약 노트 ----------
  function note([title, text]) {
    begin(); const out = [], ls = text.split('\n'), cells = x => x.replace(/^\||\|\s*$/g, '').split('|').map(t => t.trim()), item = /^(- |\d+\. )/;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i]; if (!l.trim()) continue;
      if (l.startsWith('## ')) out.push(el('h4', {textContent: l.slice(3)}));
      else if (l[0] === '|') { const rows = []; while (ls[i]?.[0] === '|') rows.push(ls[i++]); i--; out.push(el('div', {class: 'st-table'}, el('table', {}, el('tr', {}, cells(rows[0]).map(c => el('th', {textContent: c}))), rows.slice(2).map(r => el('tr', {}, cells(r).map(c => el('td', {textContent: c}))))))); }
      else if (item.test(l)) { const u = el(l[0] === '-' ? 'ul' : 'ol', {class: 'st-ul'}); while (item.test(ls[i] || '')) u.append(el('li', {textContent: ls[i++].replace(item, '')})); i--; out.push(u); }
      else out.push(el('p', {textContent: l}));
    }
    show(el('div', {class: 'st-line'}, el('h3', {class: 'st-title', textContent: title}), button('나가기', 'row-act', quit, {'data-st-quit': ''})), out);
  }

  // ---------- 처음 화면 ----------
  function home() {
    const v = s(), now = day(), n = nextLesson(v, LESSONS.length), left = LESSONS.filter((_, i) => !v.done[i]).length, wait = due(v, now).filter(known), cur = v.cur && LESSONS[v.cur.i] ? v.cur : null;
    const todayDone = Object.values(v.done).some(x => x.d === now), ready = learned(v, LESSONS);
    const main = cur ? [el('p', {}, el('b', {textContent: `${cur.i + 1}일차 · ${LESSONS[cur.i].t}`}), el('span', {class: 'st-dim', textContent: ' 하다 멈춤'})), button('이어서 하기', 'primary', go, {'data-st-go': ''})]
      : n >= 0 ? [el('p', {}, el('b', {textContent: `${n + 1}일차 · ${LESSONS[n].t}`}), el('span', {class: 'st-dim is-block', textContent: `${wait.length ? `복습 ${Math.min(REVIEW_MAX, wait.length)}개 → ` : ''}이야기 → 확인 ${LESSONS[n].k.length}개 → 문제 ${LESSONS[n].q.length}개`})), button(todayDone ? '하나 더 하기' : '오늘 공부 시작', todayDone ? 'secondary' : 'primary', () => start(n), {'data-st-go': ''})]
      : [el('p', {textContent: wait.length ? `복습할 것이 ${wait.length}개 있어요.` : '오늘 복습할 것은 없어요.'}), wait.length > 0 && button('복습하기', 'primary', () => drill('복습', wait.slice(0, DRILL_MAX)), {'data-st-go': ''})];
    const date = button(v.exam ? examLine(v.exam, now) : '시험일 정하기', 'row-act', async () => { const got = await askDate(date, {text: '한국사 시험일', value: v.exam || ''}); if (got) { box.change(b => { b.exam = got; }, {now: true}); home(); } }, {'data-st-exam': ''});
    show(el('div', {class: 'st-card'}, main, bar(1 - left / LESSONS.length), el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: paceLine(left, v.exam, now)}), date)),
      el('div', {class: 'st-row'}, wait.length > 0 && n >= 0 && button(`복습만 ${Math.min(DRILL_MAX, wait.length)}개`, 'secondary', () => drill('복습', wait.slice(0, DRILL_MAX))), ready.length > 0 && button('배운 데까지 10문제', 'secondary', () => drill('섞어 풀기', least(v, ready).slice(0, 10).map(x => `q${x}`))), button(`모의 25문제 (${MOCK_MIN}분)`, 'secondary', mock)),
      v.mocks.length > 0 && el('p', {class: 'st-dim', textContent: `모의 점수: ${v.mocks.slice(-6).map(m => `${m.p}점`).join(' → ')}`}),
      ERAS.map(([era]) => {
        const rows = LESSONS.map((c, i) => [c, i]).filter(x => x[0].e === era), fin = rows.filter(x => v.done[x[1]]).length; let a = 0, b = 0; for (const k in v.qs) if (eraOf(Number(k)) === era) { a += v.qs[k][0]; b += v.qs[k][1]; }
        return el('details', {class: 'st-fold', open: n >= 0 && LESSONS[n].e === era}, el('summary', {}, era, el('span', {class: 'st-dim', textContent: ` ${fin}/${rows.length}${b ? ` · 정답률 ${Math.round(a / b * 100)}%` : ''}`})),
          rows.map(([c, i]) => el('button', {type: 'button', class: 'st-lesson', onclick: () => (cur?.i === i ? go() : start(i))}, el('span', {class: `st-num${v.done[i] ? ' is-done' : ''}`, textContent: String(i + 1)}), el('span', {class: 'st-grow', textContent: c.t}), el('span', {class: 'st-dim', textContent: v.done[i] ? `${v.done[i].ok}/${v.done[i].all}` : ''}))));
      }),
      el('details', {class: 'st-fold'}, el('summary', {textContent: '요약 노트'}), el('div', {class: 'st-row'}, NOTES.map(x => button(x[0].replace(/ \(.*/, ''), 'secondary', () => note(x))))),
      el('p', {class: 'st-dim', textContent: '문제는 실제 기출이 아니라 새로 쓴 거예요.'}));
  }
  return {home, stop};
}
