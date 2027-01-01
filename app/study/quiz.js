// STUDY-TAB: 한국사와 직업기초능력(NCS)이 함께 쓰는 푸는 틀 — 한 문항(보기 → 정답·해설 → 묻기), 이어 풀기, 시간을 재는 모의, 나가기.
// 과목마다 다른 것은 spec(문항 id → {picked(고른 보기 번호 → 글. 보기 차례가 섞이는 문항만), body, ask(물음), options([글, 정답인가, 섞기 전 번호]), answer, why, about, label, goal(그 문제만의 목표 초), set(딸린 지문 {key, name, body()}), wait(문제 사진이 보일 때 끝나는 약속. 그 전에는 답을 못 누른다)})과 모의 결과 줄뿐이다. 진도는 box(study-data.js stateBox)로만 고친다.
import {el, button, runHead, foot, asker, askLeave} from './dom.js';
import {mark, dayNo, clockText, NO_IDEA, LEFT} from '../study-model.mjs';
import {closeAsk} from '../small-notice.js';
import {reader, paintRead, turnRead} from './marks.js';

const LEAVE = '모의를 그만할까요? 지금까지 푼 답은 저장되지 않아요';

/** goal: 한 문제 목표 시간(초). 0이면 걸린 시간을 보이지 않는다. easy: [더 쉽게 설명]이 보내는 물음(없으면 기본). */
// 읽는 글(문제·지문·해설)은 형광펜·밑줄·댓글을 남기는 글 칸이다(marks.js). 풀기 전의 문제와 지문은 꺼 두고 답을 고르면 켠다 — 전에 칠한 자리나 댓글로 답이 드러나지 않게. 모의는 채점한 뒤에만 켠다.
export function makeQuiz(host, {box, today, askStudy, onRun, home, spec, goal: usual = 0, easy, topic}) {
  let clock = 0, run = 0, testing = false;
  const read = reader(topic), titleOf = x => `${x.label} · ${x.ask}`.replace(/\s+/g, ' ').slice(0, 120), setName = x => `set-${x.set.key}`, setTitle = x => `${x.label} · ${x.set.name}`;
  const whyBox = (id, x) => read.box(read.whyName(id), titleOf(x), [el('b', {textContent: `정답: ${x.answer}`}), el('p', {textContent: x.why})], {cls: 'st-why'});
  const day = () => dayNo(today());
  // 고른 보기 → 기록에 남길 번호, 그 번호 → 보일 글('' = 기록에 없음).
  const keyOf = (x, at) => (at < 0 ? NO_IDEA : x.options[at][2] ?? at);
  const saidText = (x, a) => { if (a === NO_IDEA) return '내 답: 모르겠어요'; if (a === LEFT) return '안 풀었어요.'; const t = Number.isInteger(a) ? (x.picked ? x.picked(a) : x.options[a]?.[0]) : ''; return t && t !== x.answer ? `내 답: ${t}` : ''; };
  const passage = x => x.set && read.box(setName(x), setTitle(x), x.set.body());
  /** 푼 문제를 펼쳐 볼 때의 글: 문제 → 내 답 → 정답·해설. */
  const solved = (id, x, a) => [read.box(id, titleOf(x), x.body), saidText(x, a) && el('p', {'data-st-said': '', textContent: saidText(x, a)}), whyBox(id, x)];
  const show = (...kids) => { host.replaceChildren(...kids.flat(3).filter(Boolean)); paintRead(host); host.closest('.st')?.scrollIntoView({block: 'start'}); };
  const halt = () => { clearInterval(clock); clock = 0; };
  const begin = () => { run++; onRun(true); };
  function stop() { run++; halt(); testing = false; void box.flush(); }
  const quit = () => { stop(); onRun(false); home(); };
  // 모의를 푸는 중이면 나가기 전에 묻는다. 뒤로가기·다른 화면으로 가기는 라우터가 leaveText로 같은 것을 묻는다.
  async function askQuit(e) {
    const mine = run; if (await askLeave(e.currentTarget, testing ? LEAVE : '') && mine === run) quit();
  }
  const head = (text, share) => runHead(text, share, askQuit);

  // 지문 칸. 폰에서는 접었다 펼 수 있다(넓은 화면은 늘 펼친 채 옆에 — study.css).
  function source({name, body}, x) {
    const fold = button(`${name} 접기`, 'row-act', () => { const off = pane.classList.toggle('is-folded'); fold.textContent = `${name} ${off ? '펼치기' : '접기'}`; fold.setAttribute('aria-expanded', String(!off)); }, {'aria-expanded': 'true', 'data-st-fold': ''});
    const pane = el('div', {class: 'st-set-src'}, fold, read.box(setName(x), setTitle(x), body(), {on: false, cls: 'st-set-body'})); return pane;
  }
  /** 문제 한 장: 위 줄들(top) + 문제(kids). 지문이 딸린 문제는 지문 칸과 문제 칸으로 나누고, 같은 지문이 이어지면 지문 칸은 건드리지 않고 문제만 바꾼다(접어 둔 것·읽던 자리 그대로). */
  function put(x, top, kids) {
    const list = a => a.flat(3).filter(Boolean), was = host.querySelector(':scope > .st-set');
    if (!x.set) return show(top, kids);
    if (was?.getAttribute('data-set') !== x.set.key) return show(top, el('div', {class: 'st-set', 'data-set': x.set.key}, source(x.set, x), el('div', {class: 'st-set-q'}, kids)));
    turnRead(was.firstChild, false); // 같은 지문의 다음 문제: 풀기 전이라 지문의 표시를 다시 걷는다
    while (was.previousSibling) was.previousSibling.remove();
    was.before(...list(top)); was.lastChild.replaceChildren(...list(kids));
    // 두 칸이면 첫 문제와 같은 자리(머리 줄부터)로, 위아래면 새 물음이 보일 만큼만 옮긴다. 지문 칸 안의 읽던 자리는 어느 쪽도 그대로다.
    if (getComputedStyle(was).display === 'grid') host.closest('.st')?.scrollIntoView({block: 'start'}); else was.querySelector('.st-q').scrollIntoView({block: 'nearest'});
  }

  /** 한 문항. next(맞음, 걸린 초). 묶음을 이어 풀 때는 aim(묶음 목표 초)·base(앞 문제까지 걸린 초)로 묶음의 시간을 보인다. */
  function item(id, top, next, {aim = 0, base = 0} = {}) {
    halt(); const x = spec(id), goal = aim || x.goal || usual, from = Date.now(), after = el('div'), skip = button('모르겠어요', 'secondary', () => finish(-1));
    const passed = () => Math.round((Date.now() - from) / 1000), time = goal > 0 && el('b', {class: 'st-num'});
    const tick = () => { const n = base + passed(); time.textContent = clockText(n); time.classList.toggle('is-warn', n > goal); };
    const picks = x.options.map(([t], i) => button(t, 'st-opt', () => finish(i)));
    function finish(at) {
      if (time) tick(); halt(); const used = passed(), ok = !!x.options[at]?.[1];
      picks.forEach((b, i) => { b.disabled = true; if (x.options[i][1]) b.classList.add('is-right'); else if (i === at) b.classList.add('is-wrong'); }); skip.hidden = true;
      const now = day(); box.change(v => mark(v, id, ok, now, keyOf(x, at)));
      const why = read.box(read.whyName(id), titleOf(x), [el('b', {textContent: ok ? '맞았어요' : `정답: ${x.answer}`}), el('p', {textContent: x.why})], {cls: 'st-why'}); why.setAttribute('role', 'status');
      after.append(why, asker(x.about, askStudy, easy), foot('다음', () => next(ok, used))); turnRead(host, true); paintRead(after);
      after.querySelector('[data-st-next]').focus({preventScroll: true}); if (!ok) after.scrollIntoView({block: 'nearest'});
    }
    put(x, [top, time && el('p', {class: 'st-dim', 'data-st-time': ''}, '걸린 시간 ', time, ` · ${aim ? '묶음 목표' : '목표'} ${clockText(goal)}`)], [read.box(id, titleOf(x), x.body, {on: false}), picks, skip, after]);
    if (time) { tick(); clock = setInterval(tick, 500); }
    if (x.wait) { const all = [...picks, skip], lock = off => all.forEach(b => { b.disabled = off; }); lock(true); void x.wait.then(() => lock(false)); } // 못 본 사진으로 틀려서 복습에 쌓이지 않게
  }

  /** 문항들을 이어 풀기(복습·섞어 풀기). */
  function drill(name, ids) {
    begin(); let n = 0, ok = 0;
    const next = () => (n >= ids.length ? show(el('h3', {class: 'st-title', textContent: `${name} 끝`}), el('p', {textContent: `${ids.length}개 가운데 ${ok}개를 맞혔어요.`}), foot('처음으로', quit))
      : item(ids[n], head(`${name} ${n + 1}/${ids.length}`, n / ids.length), r => { n++; if (r) ok++; next(); }));
    next();
  }

  /** 모의: 앞뒤로 오가며 풀고 시간이 끝나면 저절로 채점. extra: 점수 기록에 더할 칸, result({p, ids, right(id), spent(id)}) → 점수 아래에 보일 것. */
  function mock({ids, minutes, extra = {}, result}) {
    begin(); testing = true; const mine = run, specs = new Map(ids.map(id => [id, spec(id)])), pick = new Map(), used = new Map(), end = Date.now() + minutes * 6e4, left = el('b', {class: 'st-num'}); let n = 0, since = Date.now();
    const lap = () => { used.set(ids[n], (used.get(ids[n]) || 0) + Date.now() - since); since = Date.now(); };
    const tick = () => { if (mine !== run) return; const r = Math.max(0, Math.round((end - Date.now()) / 1000)); left.textContent = clockText(r); if (!r) grade(); };
    halt(); clock = setInterval(tick, 500);
    const move = by => { lap(); n += by; draw(); };
    function draw() {
      const id = ids[n], x = specs.get(id), last = n === ids.length - 1, endText = () => `채점하기${pick.size < ids.length ? ` (안 푼 문제 ${ids.length - pick.size})` : ''}`;
      const go = last ? button(endText(), 'primary', grade, {'data-st-next': ''}) : button('다음 문제', 'primary', () => move(1), {'data-st-next': ''});
      const picks = x.options.map(([t], i) => button(t, `st-opt${pick.get(id) === i ? ' is-on' : ''}`, () => { pick.set(id, i); picks.forEach((b, j) => b.classList.toggle('is-on', j === i)); if (last) go.textContent = endText(); }));
      put(x, [head(`모의 ${n + 1}/${ids.length}`, n / ids.length), el('p', {class: 'st-dim'}, '남은 시간 ', left)], [x.body, picks,
        el('div', {class: 'st-foot'}, button('앞 문제', 'secondary', () => move(-1), {disabled: !n}), go)]);
      tick();
    }
    function grade() {
      if (mine !== run || !testing) return;
      lap(); halt(); testing = false; closeAsk(); // 묻는 창이 떠 있는 사이 시간이 끝났으면 그 창은 닫고 채점한다
      const now = day(), said = id => (pick.has(id) ? keyOf(specs.get(id), pick.get(id)) : LEFT), right = id => !!specs.get(id).options[pick.get(id)]?.[1], wrong = ids.filter(id => !right(id)), p = Math.round((ids.length - wrong.length) / ids.length * 100);
      box.change(v => { for (const id of ids) mark(v, id, right(id), now, said(id)); v.mocks = [...v.mocks, {d: now, p, ...extra}].slice(-20); }, {now: true});
      show(el('h3', {class: 'st-title', textContent: `${p}점`}), result({p, ids, right, spent: id => (used.get(id) || 0) / 1000}),
        el('p', {class: 'st-dim', textContent: '새로 쓴 문제라 실제 시험과 난이도가 다를 수 있어요.'}),
        wrong.map(id => { const x = specs.get(id); return el('details', {class: 'st-fold'}, el('summary', {class: 'st-clip', textContent: `${x.label} · ${x.ask}`}), passage(x), solved(id, x, said(id))); }), foot('처음으로', quit));
    }
    draw();
  }
  /** 문제 하나를 답·해설과 함께 다시 본다(댓글·밑줄 모아 보기에서 그 글을 열 때). 진도는 건드리지 않고, 푸는 중이 아니라 뒤로가기 한 번이 떠나온 목록이다.
   *  whole: 보기까지 모두 보인다(오답의 [원래 문제]). a = 틀릴 때 고른 답. */
  function look(id, {whole = false, a} = {}) {
    const x = spec(id), picks = () => x.options.map((o, i) => button(o[0], `st-opt${o[1] ? ' is-right' : keyOf(x, i) === a ? ' is-wrong' : ''}`, null, {disabled: true}));
    show(el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: x.label}), button('나가기', 'row-act', quit, {'data-st-quit': ''})),
      passage(x), whole ? [read.box(id, titleOf(x), x.body), picks(), whyBox(id, x)] : solved(id, x), foot('처음으로', quit));
  }
  return {show, begin, stop, quit, askQuit, head, item, drill, mock, look, solved, read, day, leaveText: () => (testing ? LEAVE : '')};
}
