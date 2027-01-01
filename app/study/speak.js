// STUDY-TAB 영어 말하기(설계 docs/design/study-tab.md 3절): 문제 → 준비 시간 → 삐 → 녹음 → 저절로 끝 → 받아쓰기 → 채점.
// 녹음은 이 화면에서 다시 듣기만 되고 저장하지 않는다. 받아쓴 글·걸린 시간·점수만 답마다 한 줄로 서버에 둔다.
import {el, button, bar, runHead, askLeave} from './dom.js';
import {READ, QA, INFO, OP, PHOTOS} from './speak-items.mjs';
import {SPEAK_KIND, SPEAK_NO, makeSpeak, pickSpeak, wordCount, sec, examLine, dayNo} from '../study-model.mjs';
import {micBlock, micState, lostWhy, openMic, openMicSettings, inApp, clipOf, photoData} from './mic.js';
import {listSpoken, addRow, putRow} from '../study-data.js';
import {askDate} from '../ask-pick.js';
import {waitHtml, failHtml} from '../wait-state.js';
import {APP_NAME} from '../brand/brand.mjs';

const BANK = {read: READ, photo: PHOTOS, qa: QA, info: INFO, op: OP}, KEY = {read: 'r', photo: 'p', qa: 'q', info: 'i', op: 'o'};
const itemOf = (type, i) => { const d = BANK[type][i], id = KEY[type] + (i + 1); return type === 'photo' ? {id, src: d} : type === 'read' || type === 'op' ? {id, text: d} : {id, ...d}; };
const LOSE = '아직 저장하지 않은 답은 사라져요', UNGRADED = '채점하지 않은 답이 있어요. 다시 채점하면 어림 등급이 나와요.';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BLOCK = {old: '지금 폰 앱은 녹음이 안 돼요. 새 앱을 받으면 녹음할 수 있어요.', play: `플레이 스토어에서 받은 앱은 녹음이 안 돼요. 폰 브라우저나 PC에서 ${APP_NAME} 주소를 열어 주세요.`, none: '이 브라우저는 녹음이 안 돼요. 크롬이나 삼성 인터넷에서 열어 주세요.'};
// 마이크를 열지 못한 까닭(폰 앱은 앱이 알려 준다, mic.js micState).
const NO_MIC = {web: '마이크를 허용해야 연습할 수 있어요. 주소창 옆 자물쇠에서 마이크를 허용해 주세요.', ask: '마이크를 허용해야 연습할 수 있어요. 다시 누르면 허용할지 물어봐요.', blocked: '마이크를 허용해야 연습할 수 있어요. 폰 설정의 권한에서 마이크를 허용해 주세요.', busy: '통화나 말로 남기기가 마이크를 쓰고 있어요. 끝난 뒤 다시 눌러 주세요.', on: '마이크를 열지 못했어요. 잠시 뒤 다시 눌러 주세요.', none: '마이크를 찾지 못했어요.', away: '화면을 벗어나서 마이크를 껐어요.', taken: '통화나 말로 남기기가 마이크를 써서 멈췄어요.', off: '마이크가 꺼져서 멈췄어요.'};

export function mountSpeak(host, {box, today, askStudy, onRun, notify}) {
  let past = [], rows = new Map(), loaded = false, run = 0, turn = 0, mic = null, skip = null, items = [], urls = [], losing = null, verdict = null;
  const show = (...kids) => { host.replaceChildren(...kids.flat(3).filter(Boolean)); host.closest('.st')?.scrollIntoView({block: 'start'}); };
  const quiet = () => { window.speechSynthesis?.cancel(); mic?.close(); mic = null; };
  function stop() { run++; losing = null; skip = null; quiet(); void box.flush(); }
  const quit = () => { stop(); for (const u of urls) URL.revokeObjectURL(u); urls = []; items = []; onRun(false); home(); };
  // 전체 모의는 답이 글로 저장되기 전에 나가면 사라지므로 묻는다(뒤로가기·메뉴는 라우터가 leaveText로 같은 것을 묻는다). losing() = 지금 나가면 잃는 것을 적은 글(없으면 ''). 전체 모의가 아니면 null. verdict = 이 문제들의 마지막 채점(어림 등급).
  const asks = head => { const lost = losing?.(); return lost ? `${head} ${lost}` : ''; }, leaveText = () => asks('모의를 그만할까요?');
  const askQuit = async e => { const mine = run; if (await askLeave(e.currentTarget, leaveText()) && mine === run) quit(); };

  async function load() {
    const list = await listSpoken();
    past = list.map(r => ({...r.body, row: r})); rows = new Map(list.map(r => [r.item, r])); loaded = true;
  }
  /** 영어로 읽어 준다. 읽을 수 없으면 false(화면은 글로 보인다). */
  function say(text) {
    const s = window.speechSynthesis; if (!s) return Promise.resolve(false);
    return new Promise(done => { const u = new SpeechSynthesisUtterance(text); let on = false; u.lang = 'en-US'; u.onstart = () => { on = true; }; u.onend = () => done(true); u.onerror = () => done(false); s.speak(u); setTimeout(() => { if (!on) { s.cancel(); done(false); } }, 2500); setTimeout(() => done(on), 25000); });
  }

  // ---------- 문제 풀기 ----------
  // 이미 녹음한 문제(x.r)는 건너뛴다(끊긴 뒤 이어서 하기). 마이크를 연 다음에야 보던 화면을 접는다: 못 열면 답 확인 화면과 녹음이 그대로 남는다.
  async function begin(list, mock = false) {
    const why = micBlock(); if (why) return notify(BLOCK[why]);
    const was = run, mine = ++turn, here = () => was === run && mine === turn; let my = 0, gone = null, got;
    try { got = await openMic(window, w => { if (my) lost(my, w); else gone = w; }); } catch (error) { if (here()) void noMic(error, was); return; }
    if (!here() || gone != null) { got.close(); if (here()) tellLost(gone); return; }
    stop(); my = ++run; mic = got; if (list !== items) verdict = null; items = list;
    losing = mock ? () => LOSE : null; onRun(true);
    const body = el('div', {class: 'st-stage-body'}), phase = el('span', {class: 'st-phase', role: 'status'}), left = el('b', {class: 'st-clock'}), fill = el('i'), wave = el('canvas', {class: 'st-wave', height: 30, 'aria-hidden': 'true'}), end = button('다 말했어요', 'secondary', () => skip?.(), {hidden: true, 'data-st-done': ''}), head = el('div');
    const stage = el('div', {class: 'st-stage'}, body, wave, el('div', {class: 'st-time'}, phase, el('div', {class: 'st-bar'}, fill), left), el('div', {class: 'st-foot'}, end));
    show(head, stage);
    const count = async (label, total, rec = false) => {
      phase.textContent = label; stage.classList.toggle('is-rec', rec); end.hidden = !rec; let cut = false; skip = () => { cut = true; }; const from = performance.now();
      for (;;) { if (my !== run) return false; const t = (performance.now() - from) / 1000; if (cut || t >= total) break; left.textContent = String(Math.ceil(total - t)); fill.style.width = `${t / total * 100}%`; await sleep(80); }
      left.textContent = ''; fill.style.width = '0'; end.hidden = true; skip = null; return true;
    };
    const paint = levels => { const c = wave.getContext('2d'), w = wave.width = wave.clientWidth, n = Math.floor(w / 4); c.fillStyle = getComputedStyle(stage).getPropertyValue('--st-rec'); levels.slice(-n).forEach((v, i) => { const h = Math.max(1, Math.min(28, v * 170)); c.fillRect(i * 4, 15 - h / 2, 2.5, h); }); };
    for (const [n, x] of list.entries()) {
      if (x.r) continue;
      head.replaceChildren(runHead(`${x.no}번 · ${SPEAK_KIND[x.type]} · 답변 ${x.ans}초`, n / list.length, askQuit)); body.replaceChildren(); wave.width = wave.clientWidth;
      if (x.type === 'photo') { const img = el('img', {src: x.src, alt: '묘사할 사진'}); body.append(img); await img.decode().catch(() => {}); }
      else if (x.type === 'read' || x.type === 'op') body.append(el('p', {textContent: x.q}), x.type === 'op' ? el('p', {textContent: 'Give reasons or examples to support your opinion.'}) : '');
      else {
        if (x.table) body.append(table(x.table));
        if (x.first && x.type === 'info' && !await count('표 읽기', 45)) return;
        if (x.first) { phase.textContent = '듣기'; const p = el('p', {textContent: x.say}); if (x.type === 'qa') body.append(p); if (!await say(x.say)) { if (!p.isConnected) body.append(p); await sleep(wordCount(x.say) * 330); } p.remove(); if (my !== run) return; }
        phase.textContent = '질문 듣기'; const p = el('p', {textContent: x.q}); if (x.type === 'qa') body.append(p);
        const heard = await say(x.q); if (my !== run) return;
        if (!heard) { if (!p.isConnected) body.append(p); await sleep(wordCount(x.q) * 330); } else if (x.twice) { await sleep(500); await say(`Please listen again. ${x.q}`); }
        if (my !== run) return;
      }
      if (!await count('준비', x.prep)) return;
      mic.beep(); await sleep(300); if (my !== run) return;
      const finish = mic.record(paint), kept = await count('녹음 중', x.ans, true); if (!kept) { void finish(); return; }
      phase.textContent = '녹음 끝'; const r = await finish(); if (my !== run) return; x.r = r; x.t = Date.now(); x.cut = x.r.sec >= x.ans - .3 && (x.r.end ?? 0) >= x.ans - .6; x.text = ''; await sleep(400); if (my !== run) return;
    }
    quiet(); result(my);
  }
  async function noMic(error, my) {
    const why = error?.name === 'NotFoundError' ? 'none' : error?.away ? 'away' : inApp() ? await micState() || 'on' : 'web';
    if (my === run) notify(NO_MIC[why], why === 'blocked' ? [{label: '설정 열기', run: ({close}) => { close(); openMicSettings(); }}] : []);
  }
  /** 폰 앱: 앱이 뒤로 가거나 통화·말로 남기기가 마이크를 가져감. 바로 놓고, 끝낸 답이 있으면 그 답까지 확인으로 넘긴다(남은 문제는 거기서 이어서 한다). */
  function lost(my, why) {
    if (my !== run) return;
    run++; skip = null; quiet(); if (items.some(x => x.r)) void result(run); else quit();
    tellLost(why);
  }
  async function tellLost(why) {
    const text = NO_MIC[await lostWhy(why)], say = () => { if (document.hidden) document.addEventListener('visibilitychange', say, {once: true}); else notify(text); };
    say();
  }
  const table = d => el('div', {class: 'st-table'}, el('b', {textContent: d.title}), d.sub.map(t => el('div', {textContent: t})), el('table', {}, d.rows.map(r => el('tr', {}, r.map(c => el('td', {textContent: c}))))));

  // ---------- 답 확인·채점 ----------
  function metrics(x) {
    const r = x.r, words = wordCount(x.text), span = r.end == null ? 0 : r.end - r.start;
    return el('div', {class: 'st-facts'}, [['끝난 때', x.cut ? `${x.ans}초에 잘림` : `${sec(r.end)} / ${x.ans}초`, x.cut], ['입 떼기까지', sec(r.start), r.start > 2], ['가장 긴 멈춤', sec(r.pause), r.pause >= 2], ['낱말', `${words}개`, false], ...(span > 3 && words ? [['빠르기', `1분에 ${Math.round(words / span * 60)}개`, false]] : [])].map(([k, v, warn]) => el('span', {}, `${k} `, el('b', {class: warn ? 'is-warn' : '', textContent: v}))));
  }
  async function result(my) {
    const mock = !!losing, done = items.filter(x => x.r), rest = items.filter(x => !x.r), msg = el('p', {class: 'st-dim', role: 'status'}), sum = el('div');
    const again = button('같은 문제 다시', 'secondary', async () => { if (await askLeave(again, asks('다시 시작할까요?'), '다시 하기') && my === run) void begin(items.map(({r, text, key, g, cut, ...x}) => x), mock); }), grade = button('채점하기', 'primary', () => gradeAll(), {disabled: !done.some(x => x.text), 'data-st-grade': ''}), hear = button('받아쓰기 다시', 'secondary', () => hearAll(), {hidden: true});
    const more = button(`남은 ${rest.length}문제 이어서 하기`, 'secondary', () => begin(items, mock), {'data-st-rest': ''});
    const draws = done.map(x => {
      const url = URL.createObjectURL(x.r.blob); urls.push(url);
      const facts = el('div', {}, metrics(x)), field = el('textarea', {'aria-label': `${x.no}번 답변`, placeholder: '받아쓴 글이 여기에 들어와요.', maxLength: 2500, value: x.text}), mark = el('div', {}, x.g && marked(x.g));
      field.oninput = () => { x.text = field.value.trim(); facts.replaceChildren(metrics(x)); grade.disabled = !done.some(i => i.text); }; field.onchange = () => { void keep(x); };
      return {x, field, facts, mark, node: el('section', {class: 'st-one'}, el('b', {textContent: `${x.no}번 · ${SPEAK_KIND[x.type]}`}), x.type === 'photo' ? el('img', {src: x.src, alt: '묘사한 사진'}) : el('p', {class: 'st-dim', textContent: x.q}), el('audio', {controls: true, src: url}), facts, field, mark)};
    });
    show(el('div', {class: 'st-line'}, el('h3', {class: 'st-title', textContent: '답 확인'}), button('나가기', 'row-act', askQuit, {'data-st-quit': ''})), el('p', {class: 'st-dim', textContent: '받아쓰기가 잘못 적은 낱말만 수정하세요. 틀리게 말한 것은 그대로 두세요. 녹음은 이 화면을 나가면 사라져요.'}), rest.length > 0 && el('div', {class: 'st-note st-line'}, el('span', {textContent: `${rest[0].no}번에서 멈췄어요. 끝낸 답은 그대로 있어요.`}), more), el('div', {class: 'st-row'}, grade, hear, again), msg, sum, draws.map(d => d.node));
    // 말한 답이 하나라도 글로 저장되지 않았으면(받아쓰는 중·일부만 받아씀) 나갈 때 묻는다. 직접 적어 저장한 답은 저장한 것이다.
    // 답이 다 저장됐어도 멈춘 모의는 나가면 남은 문제를 이어서 할 수 없으므로 그것도 묻는다.
    if (mock) losing = () => [done.some(x => x.r.end != null && !(x.text && x.key)) && LOSE, rest.length > 0 && `남은 ${rest.length}문제는 이어서 할 수 없어요`].filter(Boolean).join('. ');
    // 등급은 그때 채점한 답들의 것이다: 그 뒤 새로 한 답이 있으면 옛 등급 대신 다시 채점하라고 알리고, 늘어난 답이 없으면 그대로 보인다.
    if (verdict) sum.replaceChildren(done.some(x => x.r.end != null && !x.g) ? el('p', {class: 'st-dim', textContent: UNGRADED}) : levelCard(verdict));
    async function hearAll() {
      hear.hidden = true; const todo = draws.filter(d => !d.field.value.trim() && d.x.r.end != null); if (!todo.length) { msg.textContent = done.some(x => x.text) ? '' : '들린 말이 없어요. 마이크를 가까이 두고 다시 해 보세요.'; return; }
      msg.textContent = '받아쓰는 중…'; const got = await askStudy({kind: 'study_hear', clips: await Promise.all(todo.map(d => clipOf(d.x.r)))}); if (my !== run) return;
      if (!got.ok) { msg.textContent = got.message; hear.hidden = false; return; }
      let missed = 0; todo.forEach((d, i) => { const t = got.data.texts?.[i]; if (typeof t === 'string' && t) { d.field.value = d.x.text = t; d.facts.replaceChildren(metrics(d.x)); void keep(d.x); } else missed++; });
      grade.disabled = !done.some(x => x.text); hear.hidden = !missed; msg.textContent = missed ? `${missed}개는 받아쓰지 못했어요. 다시 하거나 직접 적어 주세요.` : '';
    }
    // 채점하는 동안은 이어서 하기·다시 하기를 막는다: 화면을 접으면 받은 점수를 붙일 곳이 없어 버려진다.
    async function gradeAll() {
      const hold = on => { for (const b of [grade, more, again]) b.disabled = on; }; hold(true);
      try { await gradeNow(); } finally { if (my === run) hold(false); }
    }
    async function gradeNow() {
      const list = draws.filter(d => d.x.text); msg.textContent = '채점하는 중…';
      const got = await askStudy({kind: 'study_grade', images: await Promise.all(list.filter(d => d.x.type === 'photo').map(d => photoData(d.x.src))), items: list.map(({x}) => ({no: x.no, type: x.type, q: x.q, about: x.about, ans: x.ans, start: x.r.start, end: x.r.end, pause: x.r.pause, cut: x.cut, text: x.text}))});
      if (my !== run) return; if (!got.ok) { msg.textContent = got.message; return; }
      list.forEach((d, i) => { d.x.g = {...got.data.items[i], level: got.data.level}; d.mark.replaceChildren(marked(d.x.g)); void keep(d.x); });
      verdict = got.data; sum.replaceChildren(levelCard(verdict)); msg.textContent = '발음은 채점에 들어가지 않아요.';
    }
    void hearAll();
  }
  const levelCard = v => el('div', {class: 'st-card'}, el('b', {textContent: `어림 등급 ${v.level}`}), el('p', {textContent: v.why}), el('p', {textContent: `다음에는: ${v.next}`}));
  const marked = g => el('div', {class: 'st-card'}, el('b', {textContent: `${g.max}점 중 ${g.score}점`}), el('p', {textContent: g.good}), g.cut.length > 0 && el('ul', {class: 'st-ul'}, g.cut.map(t => el('li', {textContent: t}))), g.fix.map(([a, b]) => el('p', {}, el('span', {class: 'is-warn', textContent: a}), ' → ', el('b', {textContent: b}))), g.better && [el('h4', {textContent: '이렇게 말하면'}), el('p', {class: 'st-story', lang: 'en', textContent: g.better}), window.speechSynthesis && button('들어 보기', 'secondary', () => { window.speechSynthesis.cancel(); void say(g.better); })]);
  // 답 하나 = 한 줄. 시각(t)은 녹음이 끝난 때다(다시 한 답·이어서 한 답도 저마다, 받아쓰기가 늦어도 그대로). 같은 답의 저장은 차례로(판 번호가 부딪히지 않게).
  function keep(x) {
    const body = {t: x.t, type: x.type, no: x.no, ans: x.ans, qid: x.qid, q: x.q, text: x.text, start: x.r.start, end: x.r.end, pause: x.r.pause, cut: x.cut, g: x.g || null};
    x.key ||= `${body.t.toString(36)}-${x.no}-${Math.random().toString(36).slice(2, 6)}`;
    // 기록에는 곧바로 넣는다: 저장 답을 기다렸다 넣으면, 그 사이 [나가기]로 그린 처음 화면에는 방금 한 답이 없고 나중에도 나타나지 않는다. 저장이 안 되면 서버에 남은 대로 되돌린다.
    const put = now => { past = [...(now ? [now] : []), ...past.filter(p => p.row.item !== x.key)]; };
    put({...body, row: rows.get(x.key) || {item: x.key}});
    x.saving = (x.saving || Promise.resolve()).then(async () => { const row = rows.get(x.key); rows.set(x.key, row ? await putRow('speaking', row, body) : await addRow('speaking', x.key, body)); })
      .catch(() => { const row = rows.get(x.key); put(row && {...row.body, row}); notify('답 기록을 저장하지 못했어요'); if (loaded && !items.length) home(); });
    return x.saving;
  }

  // ---------- 처음 화면 ----------
  const pick = (type, count) => pickSpeak(BANK[type].map((_, i) => KEY[type] + (i + 1)), past, count).map((id, i) => makeSpeak[type](itemOf(type, Number(id.slice(1)) - 1), type === 'photo' ? 3 + i : 1 + i)).flat();
  async function fresh(type, b) {
    const was = b.textContent; b.disabled = true; b.textContent = '만드는 중…';
    const got = await askStudy({kind: 'study_new', type, old: past.filter(p => p.type === type).slice(0, 8).map(p => String(p.q).slice(0, 120))}); b.disabled = false; b.textContent = was;
    if (!got.ok) return notify(got.message); if (b.isConnected) void begin(makeSpeak[type]({id: `n${Date.now().toString(36)}`, sub: [], ...got.data.made}));
  }
  function own() { const f = el('input', {type: 'file', accept: 'image/*'}); f.onchange = () => { if (!f.files[0]) return; const src = URL.createObjectURL(f.files[0]); void begin(makeSpeak.photo({id: 'mine', src})); urls.push(src); }; f.click(); }
  function home() {
    if (!loaded) { host.innerHTML = waitHtml({rows: 5, h: 36}); load().then(() => { if (!items.length) home(); }, () => { host.innerHTML = failHtml({retry: 'data-st-retry'}); host.querySelector('[data-st-retry]').onclick = home; }); return; }
    const now = dayNo(today()), why = micBlock(), exam = box.value.exam || '', date = button(exam ? examLine(exam, now) : '시험일 정하기', 'row-act', async () => { const got = await askDate(date, {text: '말하기 시험일', value: exam}); if (got) { box.change(b => { b.exam = got; }, {now: true}); home(); } }, {'data-st-exam': ''});
    const days = new Map(); for (const p of past) { const k = new Date(p.t + 9 * 36e5).toISOString().slice(0, 10); if (!days.has(k)) days.set(k, []); days.get(k).push(p); }
    const rate = list => { const g = list.filter(p => p.g); return g.length ? Math.round(g.reduce((s, p) => s + p.g.score / p.g.max, 0) / g.length * 100) : null; };
    const info = why === 'old' && button('앱 정보', 'secondary', () => window.KPTUAccountActions?.openAppInfo(info), {'data-st-app-info': ''});
    show(why && el('div', {class: 'st-note st-line'}, el('span', {textContent: BLOCK[why]}), info),
      el('div', {class: 'st-card'}, el('div', {class: 'st-line'}, el('span', {class: 'st-dim', textContent: '문제를 보고 시간에 맞춰 말하면 저절로 녹음돼요.'}), date), el('div', {class: 'st-row'}, button('3문제 (약 5분)', 'primary', () => begin([...pick('photo', 1), {...pick('qa', 1)[2], first: true}, ...pick('op', 1)]), {disabled: !!why, 'data-st-go': ''}), button('전체 모의 11문제 (약 20분)', 'secondary', () => begin([...pick('read', 2), ...pick('photo', 2), ...pick('qa', 1), ...pick('info', 1), ...pick('op', 1)], true), {disabled: !!why, 'data-st-mock': ''}))),
      el('div', {class: 'st-kinds'}, Object.keys(SPEAK_KIND).map(type => {
        const list = past.filter(p => p.type === type).slice(0, 6), r = rate(list), cut = list.filter(p => p.cut).length, make = type === 'photo' ? button('내 사진', 'secondary', own, {disabled: !!why}) : button('새 문제', 'secondary', () => fresh(type, make), {disabled: !!why});
        return el('div', {class: 'st-kind'}, el('div', {class: 'st-grow'}, el('b', {textContent: `${SPEAK_KIND[type]} (${SPEAK_NO[type]})`}), el('span', {class: 'st-dim is-block', textContent: list.length ? `최근 ${list.length}번${r == null ? '' : ` · 점수 ${r}%`}${cut ? ` · 시간 넘김 ${cut}번` : ''}` : '아직 기록 없음'}), r != null && bar(r / 100)), make, button('시작', 'secondary', () => begin(pick(type, type === 'read' || type === 'photo' ? 2 : 1)), {disabled: !!why, 'data-st-kind': type}));
      })),
      [...days].slice(0, 30).map(([d, list]) => { const r = rate(list); return el('details', {class: 'st-fold'}, el('summary', {textContent: `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 · ${list.length}문제${r == null ? '' : ` · 점수 ${r}%`}`}), list.map(p => el('section', {class: 'st-one'}, el('b', {textContent: `${p.no}번 · ${SPEAK_KIND[p.type] || ''}`}), el('span', {class: 'st-dim is-block', textContent: `${p.cut ? `${p.ans}초에 잘림` : `${sec(p.end)} / ${p.ans}초`}${p.type === 'photo' ? '' : ` · ${p.q}`}`}), el('p', {textContent: p.text}), p.g && marked(p.g)))); }),
      el('p', {class: 'st-dim', textContent: '문제는 실제 기출이 아니라 새로 쓴 거예요. 점수와 등급은 AI가 어림한 값이에요.'}));
  }
  return {home, stop, leaveText, forget() { loaded = false; past = []; rows.clear(); }};
}
