// STUDY-TAB(설계 docs/design/study-tab.md): '생활 › 공부' 칸 — #studyView 안의 유일한 renderer. [한국사] [NCS] [식물] [텔레마케팅] [영어 말하기] [오답].
// 과목마다 진도 한 줄(study-data.js stateBox)을 읽은 뒤 한 번에 그린다. 푸는 중에는 뒤로가기 한 겹이 '나가기'다. 기기 저장 없음.
import {ownerScope, todayKey} from './diary-data.js';
import {waitHtml, failHtml} from './wait-state.js';
import {notify as smallNotice} from './small-notice.js';
import {createBackLayer} from './select-mode.js';
import {cleanState, isDay} from './study-model.mjs';
import {stateBox, askStudy} from './study-data.js';
import {el} from './study/dom.js';
import {marksReady, marksFailed, bindRead, revealRead, topicOfId} from './study/marks.js';
import {GONE_LINE} from './memo-model.mjs';
import {onPageFind} from './screen-find.js';

const VIEW = 'study', TABS = Object.freeze([['history', '한국사'], ['ncs', 'NCS'], ['plant', '식물'], ['tele', '텔레마케팅'], ['speak', '영어 말하기'], ['wrong', '오답']]);
const examOnly = v => ({exam: isDay(v?.exam) ? v.exam : ''});
// 보기마다 화면 모듈과 진도 줄의 과목 이름. 화면·자료는 그 보기를 처음 열 때만 받는다.
const PARTS = Object.freeze({
  history: ['history', cleanState, async () => (await import('./study/history.js')).mountHistory],
  ncs: ['ncs', cleanState, async () => (await import('./study/ncs.js')).mountNcs],
  plant: ['plant', cleanState, async () => (await import('./study/plant.js')).mountPlant],
  // 텔레마케팅: 문제 자료 없이 노트 폴더의 학습 노트만 읽는 과목(study/notes.js).
  tele: ['tele', cleanState, async () => { const {mountNotesOnly} = await import('./study/notes.js'); return (host, opts) => mountNotesOnly(host, {...opts, label: '텔레마케팅'}); }],
  speak: ['speaking', examOnly, async () => (await import('./study/speak.js')).mountSpeak],
  // 오답: 제 진도 줄이 없다. 문제가 있는 세 과목의 진도 줄을 함께 본다(study/wrong.js).
  wrong: ['', null, async () => (await import('./study/wrong.js')).mountWrong],
});

export function mountStudy(root, rt = window.KPTURuntime) {
  const router = () => window.KPTURouter, here = () => router()?.current === VIEW, notify = (text, actions = []) => smallNotice(text, {error: true, record: false, actions});
  const seg = el('div', {class: 'ds-seg', role: 'group', 'aria-label': '과목'}), top = el('div', {class: 'st-top'}, seg), body = el('div', {class: 'st-body'});
  root.replaceChildren(el('div', {class: 'st'}, top, body));
  let tab = '', scope = '', parts = {}, boxes = {}, seq = 0, running = false;
  const layer = createBackLayer('study-run', {leaveText: () => parts[tab]?.screen.leaveText?.(), onBack: () => { running = false; top.hidden = false; rest(); }});
  const rest = () => { parts[tab]?.screen.stop(); parts[tab]?.screen.home(); };
  const onRun = on => { running = on; top.hidden = on; layer.sync(on); };
  const failSave = topic => smallNotice('진도를 저장하지 못했어요', {error: true, record: false, actions: [{label: '다시 저장', run: () => boxes[topic]?.flush()}]});
  // 진도 줄마다 저장기 하나: 과목 보기와 오답이 같은 것을 쓴다(한쪽에서 푼 것이 다른 쪽에 바로 있고, 서로 덮지 않는다).
  const boxOf = name => { const [topic, clean] = PARTS[name]; return boxes[topic] ||= stateBox(topic, clean, {rt, onFail: () => failSave(topic)}); };

  async function part(name) {
    if (parts[name]) return parts[name];
    const mod = PARTS[name][2], many = name === 'wrong' && Object.fromEntries(['history', 'ncs', 'plant'].map(k => [k, boxOf(k)]));
    const box = many ? {load: async () => {}, flush: () => Promise.all(Object.values(many).map(b => b.flush()))} : boxOf(name); // 오답은 제 화면(refresh)이 세 줄을 읽는다
    const [mount] = await Promise.all([mod(), box.load()]);
    const host = el('div'), opts = {box, boxes: many, today: todayKey, askStudy: b => askStudy(b, {rt}), onRun, notify};
    const screen = mount(host, opts); await screen.ready?.catch(() => {}); // 노트 목록(제목만)을 받은 뒤 한 번에 그린다
    return parts[name] = {box, host, screen};
  }
  const drawTabs = () => seg.replaceChildren(...TABS.map(([k, name]) => el('button', {type: 'button', class: 'ds-seg-btn', 'aria-pressed': String(k === tab), 'data-st-tab': k, textContent: name, onclick: () => { if (k !== tab) { router()?.setPlace?.(VIEW, placeOf(k)); void open(k); } }})));
  async function open(name) {
    const my = ++seq, was = parts[tab]; if (tab && tab !== name) was?.screen.stop();
    tab = name; drawTabs(); const fresh = !parts[name];
    if (fresh) body.innerHTML = waitHtml({rows: 6, h: 36});
    try {
      // 읽는 글의 형광펜·밑줄·댓글(study/marks.js): 글을 그리기 전에 받는다. 못 읽었으면 들어올 때마다 다시 읽고, 그래도 못 읽으면 한 줄로 알린다(표시가 지워진 것처럼 보이지 않게).
      const [p] = await Promise.all([part(name), name === 'speak' ? null : marksReady()]); if (my !== seq) return;
      if (name !== 'speak') { bindRead(body); if (marksFailed() && !running) smallNotice('형광펜·밑줄·댓글을 불러오지 못했어요 · 남긴 것은 그대로 있고, 공부를 다시 열면 다시 읽어요', {error: true, record: false}); }
      if (!fresh && !running) await Promise.all([p.box.load().catch(() => {}), p.screen.refresh?.().catch(() => {})]); if (my !== seq) return;
      body.replaceChildren(p.host); if (!running) p.screen.home();
    } catch { if (my !== seq) return; body.innerHTML = failHtml({retry: 'data-st-retry'}); body.querySelector('[data-st-retry]').onclick = () => { void open(name); }; }
  }
  // 다른 화면(댓글·밑줄 모아 보기, 홈 다시 보기)에서 공부 글 하나를 열어 달라고 남긴 부탁: {id 글 번호, highlight 밑줄 번호}. 한 번 꺼내 쓴다.
  async function asked() {
    const ask = window.KPTUStudyOpen, name = topicOfId(ask?.id); window.KPTUStudyOpen = null; if (!name) return false;
    if (running) { onRun(false); rest(); }
    router()?.setPlace?.(VIEW, placeOf(name)); await open(name); const my = seq;
    const ok = await parts[name]?.screen.peek?.(ask.id); if (my !== seq) return true;
    if (!ok) smallNotice(GONE_LINE, {record: false}); else revealRead(body, ask.id, ask.highlight);
    return true;
  }
  const placeOf = name => ({st: name === 'history' ? null : name});
  async function enter() {
    const now = ownerScope(rt), ask = !!window.KPTUStudyOpen;
    // 푸는 중에 메뉴의 [공부]를 다시 누름 = [나가기]와 같다: 하던 과목의 처음 화면(하루치는 멈춘 자리에서 이어 한다). 주소에서 빠진 과목도 되적는다.
    // 모의면 여기 오기 전에 아래 '떠나기 묻기'를 지났다.
    if (running && scope === now && !ask) { onRun(false); rest(); router()?.setPlace?.(VIEW, placeOf(tab)); return; }
    if (scope !== now) { for (const p of Object.values(parts)) p.screen.stop(); parts = {}; boxes = {}; tab = ''; scope = now; onRun(false); }
    if (ask && await asked()) return;
    const st = router()?.place?.(VIEW)?.st; await open(PARTS[st] ? st : 'history');
    await parts[tab]?.screen.resume?.(); // 노트를 수정하러 나갔다 돌아왔으면 읽던 과로
  }
  // 화면을 떠나면 마이크·말소리·시계를 바로 멈추고 못 보낸 진도를 보낸다.
  const leave = () => { if (running) onRun(false); parts[tab]?.screen.stop(); };
  // 모의를 푸는 중에 다른 화면으로 가거나 [공부]를 다시 누르면 라우터의 공용 확인창으로 묻는다(뒤로가기·[나가기]와 같은 글).
  window.addEventListener('kptu:before-view-change', e => { const text = here() && running && !e.detail?.hold && parts[tab]?.screen.leaveText?.(); if (text) e.detail.ask?.(text); });
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view !== VIEW) leave(); });
  window.addEventListener('kptu:session-changed', () => { if (ownerScope(rt) !== scope) { if (here()) void enter(); else { leave(); parts = {}; boxes = {}; tab = ''; scope = ''; } } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const p of Object.values(parts)) void p.box.flush(); });
  // 맨 위 찾기 칸 '공부에서 찾기'(화면 안 글자 찾기)에 얹는다: 지금 과목에 이어 둔 노트의 제목과 글도 찾는다. 푸는 중·읽는 중에는 하던 것을 건드리지 않는다.
  onPageFind(VIEW, (text, match) => { if (here() && !running) void parts[tab]?.screen.notes?.find(text, match); });
  let boot = true;
  const ready = enter();
  return {ready, enter() { if (boot) { boot = false; return; } void enter(); }};
}

const box = document.querySelector('#studyView [data-life-study]');
const mounted = box ? mountStudy(box) : null;
window.__KPTU_STUDY_READY__ = mounted?.ready;
export const enterStudy = () => mounted?.enter();
window.KPTUStudy = {open: (id, opts) => { window.KPTUStudyOpen = {id, ...(opts || {})}; return mounted?.enter(); }};
