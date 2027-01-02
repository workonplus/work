// STUDY-TAB 직업기초능력(NCS)(설계 docs/design/study-tab.md 2-1절): 하루치 = 복습 → 유형 하나의 푸는 법 → 그 유형 문제. 영역 골라 풀기·실전 묶음(지문 하나에 문제 2~3개)·모의 둘.
// 푸는 틀·진도 모양·복습 간격은 한국사와 같다(quiz.js·study-model.mjs). 어디서 멈췄는지(cur)도 진도라 다른 기기에서 이어 한다.
import {el, button, bar, foot, asker, grid} from './dom.js';
import {makeQuiz} from './quiz.js';
import {LESSONS, QUESTIONS} from './ncs-items.mjs';
import {AREAS, NCS_GOAL, NCS_DAY, NCS_MOCKS, NCS_SETS, REVIEW_MAX, DRILL_MAX, areaOf, areaOfKey, setOf, leastSets, together, ncsMock, due, nextLesson, nextTopic, least, paceLine, examLine, dayNo, clockText} from '../study-model.mjs';
import {askDate} from '../ask-pick.js';
import {barHtml} from '../wait-state.js';
import {nameOfId} from './marks.js';

const Q = new Map(QUESTIONS.map(q => [q[0], q])), no = id => Number(id.slice(1)), known = id => (id[0] === 'q' ? Q.has(no(id)) : !!setOf(id));
// 실전 묶음 자료(ncs-sets.json)는 묶음 문제를 처음 풀 때만 받는다. import가 아니라 fetch다: 브라우저는 한 번 못 받은 import를 기억해 다시 받지 않기도 해서, 그러면 화면을 새로 열어야 하고 풀던 모의가 사라진다.
// 앱이 아는 묶음(NCS_SETS)과 문제 수가 다르면(덜 받음·옛 자료) 못 받은 것으로 본다.
let SETS = null;
async function loadSets() {
  const res = await fetch(new URL('./ncs-sets.json', import.meta.url).href, {cache: 'no-cache', credentials: 'omit'}); if (!res.ok) throw new Error('STUDY_SETS');
  const got = new Map((await res.json()).map(x => [x.id, x])); if (NCS_SETS.some(x => got.get(x.id)?.questions.length !== x.q.length)) throw new Error('STUDY_SETS');
  SETS = got;
}
const SET_AREAS = [...new Set(NCS_SETS.map(x => x.area))], areaOfId = id => areaOfKey(id[0] === 'q' ? id.slice(1) : id);
const kindOf = new Map(LESSONS.flatMap(c => c.q.map(n => [n, c.t]))), idsOf = area => QUESTIONS.map(q => q[0]).filter(n => areaOf(n) === area);
const STEPS = [['rev', '복습'], ['read', '푸는 법'], ['q', '문제']], NAME = '직업기초능력(NCS)';
const tableText = t => (t ? `${t.n || ''}\n${[t.h, ...t.r].map(r => r.join(' | ')).join('\n')}\n` : '');
const EASY = '왜 이 답인지 모르겠어요. 푸는 차례를 아주 쉽게 하나씩 설명하고, 다음에 더 빨리 푸는 요령도 하나 알려 주세요.';
/** 문제의 자료: 글과 표. 둘 다 없을 수 있다. */
const material = (text, table) => [text && el('div', {class: 'st-src', textContent: text}), table && grid(table)];

function setSpec(id) {
  const {id: key, area, passage, tables, questions} = SETS.get(setOf(id).id), {t, q, o, a, w, sec} = questions[Number(id.split('-')[1]) - 1], grids = tables.map(x => ({n: x.cap, h: x.h, r: x.r})), answer = o[a - 1];
  return {set: {key, name: area === '의사소통' ? '지문' : '자료', body: () => [el('div', {class: 'st-src'}, passage.map(x => el('p', {textContent: x}))), grids.map(grid)]},
    body: el('p', {class: 'st-q', textContent: q}), ask: q, options: o.map((x, i) => [x, i + 1 === a]), answer, why: w, goal: sec, label: `${area} · ${t}`,
    about: `과목: ${NAME} ${area} · ${t}\n${passage.join('\n')}\n${grids.map(tableText).join('')}${q}\n${o.join('\n')}\n정답: ${answer}\n해설: ${w}`};
}
function spec(id) {
  if (id[0] === 's') return setSpec(id);
  const [n, text, q, opts, a, why, table] = Q.get(no(id)), answer = opts[a - 1];
  return {body: [material(text, table), el('p', {class: 'st-q', textContent: q})], ask: q, options: opts.map((t, i) => [t, i + 1 === a]), answer, why, label: `${areaOf(n)} · ${kindOf.get(n)}`,
    about: `과목: ${NAME} ${areaOf(n)} · ${kindOf.get(n)}\n${text}\n${tableText(table)}${q}\n${opts.join('\n')}\n정답: ${answer}\n해설: ${why}`};
}
/** 오답(wrong.js)이 쓰는 것. ready: 묶음 문제가 있으면 그 자료를 먼저 받는다. */
const lineOf = id => { if (id[0] === 'q') { const [, text, q] = Q.get(no(id)); return text || q; } const x = SETS.get(setOf(id).id); return x.area === '의사소통' ? x.passage[0] : x.questions[Number(id.split('-')[1]) - 1].q; };
export const bank = {spec, known, line: lineOf, goal: NCS_GOAL, easy: EASY, ready: async ids => { if (!SETS && ids.some(id => id[0] === 's')) await loadSets(); }};

export function mountNcs(host, {box, today, askStudy, onRun, notify}) {
  const s = () => box.value, quiz = makeQuiz(host, {box, today, askStudy, onRun, home: () => home(), spec, goal: NCS_GOAL, easy: EASY, topic: 'ncs'}), {show, begin, stop, quit, head: headOf, item, drill, day, read} = quiz;

  // 풀 문제에 묶음 문제가 있으면 자료를 받은 뒤에 시작한다. 기다리는 사이 다른 것을 눌렀거나 화면을 떠났으면 시작하지 않는다. 받는 동안은 공용 맨 위 막대가 돈다.
  let asked = 0;
  async function ready(ids, run) {
    const mine = ++asked;
    if (!SETS && ids.some(id => id[0] === 's')) {
      host.insertAdjacentHTML('beforeend', barHtml()); const wait = host.lastElementChild;
      try { await loadSets(); } catch { if (mine === asked) notify('문제를 불러오지 못했어요 · 다시 눌러 주세요'); return; } finally { wait.remove(); }
      if (mine !== asked) return;
    }
    run();
  }
  const review = max => together(due(s(), day()).filter(known).slice(0, max));
  const practice = (name, ids) => ready(ids, () => drill(name, ids));

  // ---------- 하루치 ----------
  function start(i) {
    const cur = {i, s: 0, n: 0, ok: 0, all: 0, sec: 0, rev: review(REVIEW_MAX), qs: least(s(), LESSONS[i].q).slice(0, NCS_DAY).sort((a, b) => a - b).map(n => `q${n}`)};
    void ready(cur.rev, () => { box.change(v => { v.cur = structuredClone(cur); }, {now: true}); begin(); step(); });
  }
  const go = () => ready(s().cur?.rev || [], () => { begin(); step(); });
  function step() {
    const u = s().cur, c = u && LESSONS[u.i]; if (!c) return quit();
    const at = STEPS[u.s]; if (!at) return done();
    const list = {rev: u.rev, q: u.qs}[at[0]], total = list ? list.length : 1;
    const forward = () => { box.change(v => { v.cur.s++; v.cur.n = 0; }, {now: true}); step(); };
    if (list && u.n >= total) return forward();
    const head = headOf(`${u.i + 1}일차 · ${at[1]}${list ? ` ${u.n + 1}/${total}` : ''}`, (u.s + u.n / total) / STEPS.length);
    if (list) return item(list[u.n], head, (ok, sec) => { box.change(v => { const w = v.cur; if (at[0] === 'q') { w.all++; w.sec += sec; if (ok) w.ok++; } w.n++; }); step(); });
    show(head, lessonPage(u.i), foot('문제 풀기', forward));
  }
  /** 유형 하나의 읽는 글(푸는 법 세 줄과 보기 문제): 글 칸 하나. */
  const lessonPage = i => { const c = LESSONS[i], {x} = c; return [el('p', {class: 'st-dim', textContent: c.e}), read.box(`lesson-${i + 1}`, `${c.e} · ${c.t}`, [el('h3', {class: 'st-title', textContent: c.t}), el('ol', {class: 'st-ul'}, c.s.map(t => el('li', {textContent: t}))),
    el('h4', {textContent: '보기 문제'}), material(x.s, x.tb), el('p', {class: 'st-q', textContent: x.q}), el('p', {}, el('b', {textContent: `답: ${x.a}`})), el('p', {textContent: x.w})]),
    asker(`과목: ${NAME} ${c.e} · ${c.t}\n${c.s.join('\n')}\n보기 문제\n${x.s}\n${tableText(x.tb)}${x.q}\n답: ${x.a}\n${x.w}`, askStudy, EASY)]; };
  function done() {
    const u = structuredClone(s().cur), now = day(); box.change(v => { v.done[u.i] = {d: now, ok: u.ok, all: u.all}; v.cur = null; }, {now: true});
    const miss = u.qs.filter(id => s().box[id]?.b === 0);
    show(el('h3', {class: 'st-title', textContent: `${u.i + 1}일차 끝 · ${LESSONS[u.i].t}`}), el('p', {textContent: `${u.all}문제 가운데 ${u.ok}개를 맞혔고, 한 문제에 평균 ${clockText(u.sec / Math.max(1, u.all))} 걸렸어요.${miss.length ? ` 틀린 ${miss.length}개는 내일 복습에 다시 나와요.` : ''}`}),
      miss.length > 0 && el('ul', {class: 'st-ul'}, miss.map(id => el('li', {textContent: Q.get(no(id))[5]}))), foot('처음으로', quit));
  }

  // ---------- 실전 묶음 ----------
  // 누를 때마다 묶음 하나: 하다 멈춘 것 → 안 푼 것 → 덜 푼 것. 문제를 넘길 때마다 어디까지 했는지 진도(sets)에 남긴다.
  const paused = area => { const u = s().sets[area], x = u && setOf(u.id); return x?.area === area && u.n > 0 && u.n < x.q.length ? u : null; };
  const openSet = area => { const u = paused(area) || {id: leastSets(s(), area)[0].id, n: 0, ok: 0, sec: 0}; return ready([u.id], () => { begin(); setStep(area, u); }); };
  function setStep(area, {id, n, ok, sec}) {
    const ids = setOf(id).q, count = ids.length, aim = SETS.get(id).questions.reduce((t, q) => t + q.sec, 0);
    if (n < count) return item(ids[n], headOf(`${area} 실전 묶음 · 문제 ${n + 1}/${count}`, n / count), (right, used) => {
      const now = {id, n: n + 1, ok: ok + (right ? 1 : 0), sec: sec + used}; box.change(v => { if (now.n < count) v.sets[area] = {...now}; else delete v.sets[area]; }); setStep(area, now);
    }, {aim, base: sec});
    show(el('h3', {class: 'st-title', textContent: `${area} 실전 묶음 끝`}), el('p', {textContent: `${count}문제 가운데 ${ok}개를 맞혔고 ${clockText(sec)} 걸렸어요. 묶음 목표는 ${clockText(aim)}이에요.${ok < count ? ` 틀린 ${count - ok}개는 내일 복습에 다시 나와요.` : ''}`}), foot('처음으로', quit));
  }

  // ---------- 모의 ----------
  const mock = m => { const list = ncsMock(s(), m); return ready(list, () => runMock(m, list)); };
  const runMock = (m, list) => quiz.mock({ids: list, minutes: m.min, extra: {k: m.k}, result: ({ids, right, spent}) => {
    const line = (name, list) => [name, `${list.filter(right).length}/${list.length}`, clockText(list.reduce((t, id) => t + spent(id), 0))];
    return grid({h: ['영역', '맞은 수', '걸린 시간'], r: [...AREAS.map(([a]) => [a, ids.filter(id => areaOfId(id) === a)]).filter(x => x[1].length).map(x => line(...x)), line('모두', ids)]});
  }});

  // ---------- 처음 화면 ----------
  function home() {
    asked++; const v = s(), now = day(), n = nextTopic(v, LESSONS.length), all = nextLesson(v, LESSONS.length) < 0, left = LESSONS.filter((_, i) => !v.done[i]).length, wait = due(v, now).filter(known), cur = v.cur && LESSONS[v.cur.i] ? v.cur : null;
    const todayDone = Object.values(v.done).some(x => x.d === now), next = LESSONS[n], solved = NCS_SETS.filter(x => x.q.every(q => v.qs[q])).length;
    const main = cur ? [el('p', {}, el('b', {textContent: `${cur.i + 1}일차 · ${LESSONS[cur.i].e} · ${LESSONS[cur.i].t}`}), el('span', {class: 'st-dim', textContent: ' 하다 멈춤'})), button('이어서 하기', 'primary', go, {'data-st-go': ''})]
      : [el('p', {}, el('b', {textContent: `${n + 1}일차 · ${next.e} · ${next.t}`}), el('span', {class: 'st-dim is-block', textContent: `${wait.length ? `복습 ${Math.min(REVIEW_MAX, wait.length)}개 → ` : ''}푸는 법 → 문제 ${Math.min(NCS_DAY, next.q.length)}개`})), button(todayDone ? '하나 더 하기' : '오늘 공부 시작', todayDone ? 'secondary' : 'primary', () => start(n), {'data-st-go': ''})];
    const date = button(v.exam ? examLine(v.exam, now) : '시험일 정하기', 'row-act', async () => { const got = await askDate(date, {text: `${NAME} 시험일`, value: v.exam || ''}); if (got) { box.change(b => { b.exam = got; }, {now: true}); home(); } }, {'data-st-exam': ''});
    const marks = m => v.mocks.filter(x => x.k === m.k).slice(-6).map(x => `${x.p}점`).join(' → ');
    show(el('div', {class: 'st-card'}, main, bar(1 - left / LESSONS.length), el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: all ? '유형을 모두 한 번씩 했어요. 오래된 것부터 다시 해요.' : paceLine(left, v.exam, now)}), date)),
      el('div', {class: 'st-row'}, wait.length > 0 && button(`복습만 ${Math.min(DRILL_MAX, wait.length)}개`, 'secondary', () => practice('복습', review(DRILL_MAX))), NCS_MOCKS.map(m => button(`모의 ${m.name} (${m.min}분)`, 'secondary', () => mock(m), {'data-st-mock': String(m.k)}))),
      NCS_MOCKS.map(m => marks(m) && el('p', {class: 'st-dim', textContent: `${m.name}: ${marks(m)}`})),
      el('h4', {}, '영역별 풀기', el('span', {class: 'st-dim', textContent: ' 한 번에 10문제까지'})),
      el('div', {class: 'st-row'}, AREAS.map(([a]) => button(a, 'secondary', () => practice(a, least(s(), idsOf(a)).slice(0, 10).map(x => `q${x}`)), {'data-st-area': a}))),
      el('h4', {}, '실전 묶음', el('span', {class: 'st-dim', textContent: ` 지문이나 표 하나에 2~3문제${solved ? ` · ${NCS_SETS.length}개 중 ${solved}개 풀었어요` : ''}`})),
      el('div', {class: 'st-row'}, SET_AREAS.map(a => button(`${a} ${NCS_SETS.filter(x => x.area === a).length}${paused(a) ? ' · 이어서' : ''}`, 'secondary', () => openSet(a), {'data-st-sets': a}))),
      el('h4', {textContent: '유형'}),
      AREAS.map(([area]) => {
        const rows = LESSONS.map((c, i) => [c, i]).filter(x => x[0].e === area), fin = rows.filter(x => v.done[x[1]]).length; let a = 0, b = 0; for (const k in v.qs) if (areaOfKey(k) === area) { a += v.qs[k][0]; b += v.qs[k][1]; }
        return el('details', {class: 'st-fold', open: next.e === area}, el('summary', {}, area, el('span', {class: 'st-dim', textContent: ` ${fin}/${rows.length}${b ? ` · 정답률 ${Math.round(a / b * 100)}%` : ''}`})),
          rows.map(([c, i]) => el('button', {type: 'button', class: 'st-lesson', onclick: () => (cur?.i === i ? go() : start(i))}, el('span', {class: `st-num${v.done[i] ? ' is-done' : ''}`, textContent: String(i + 1)}), el('span', {class: 'st-grow', textContent: c.t}), el('span', {class: 'st-dim', textContent: v.done[i] ? `${v.done[i].ok}/${v.done[i].all}` : ''}))));
      }),
      el('p', {class: 'st-dim', textContent: '문제는 실제 기출이 아니라 새로 쓴 거예요.'}));
  }
  // 댓글·밑줄 모아 보기에서 그 글 열기(한국사와 같은 길). 묶음 지문은 그 묶음의 첫 문제와 함께 본다.
  function peek(id) {
    const qs = [...QUESTIONS.map(q => `q${q[0]}`), ...NCS_SETS.flatMap(x => x.q)];
    const name = nameOfId('ncs', id, [...LESSONS.map((_, i) => `lesson-${i + 1}`), ...NCS_SETS.map(x => `set-${x.id}`), ...qs.flatMap(x => [x, read.whyName(x)])]); if (!name) return false;
    if (name.startsWith('lesson-')) { const n = Number(name.slice(7)) - 1; show(el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: LESSONS[n].e}), button('나가기', 'row-act', quit, {'data-st-quit': ''})), lessonPage(n), foot('처음으로', quit)); return true; }
    const item = name.startsWith('set-') ? `${name.slice(4)}-1` : name.replace(/\.why$/, ''); return ready([item], () => quiz.look(item)).then(() => true);
  }
  return {home, stop() { asked++; stop(); }, peek, leaveText: quiz.leaveText};
}
