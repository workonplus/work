// STUDY-TAB(설계 docs/design/study-tab.md): '생활 › 공부' 칸 — #studyView 안의 유일한 renderer. [한국사] [영어 말하기] 두 보기.
// 과목마다 진도 한 줄(study-data.js stateBox)을 읽은 뒤 한 번에 그린다. 푸는 중에는 뒤로가기 한 겹이 '나가기'다. 기기 저장 없음.
import {ownerScope, todayKey} from './diary-data.js';
import {waitHtml, failHtml} from './wait-state.js';
import {notify as smallNotice} from './small-notice.js';
import {createBackLayer} from './select-mode.js';
import {cleanState, isDay} from './study-model.mjs';
import {stateBox, askStudy} from './study-data.js';
import {el} from './study/dom.js';

const VIEW = 'study', TABS = Object.freeze([['history', '한국사'], ['speak', '영어 말하기']]);
const examOnly = v => ({exam: isDay(v?.exam) ? v.exam : ''});

export function mountStudy(root, rt = window.KPTURuntime) {
  const router = () => window.KPTURouter, here = () => router()?.current === VIEW, notify = text => smallNotice(text, {error: true, record: false});
  const seg = el('div', {class: 'ds-seg', role: 'group', 'aria-label': '과목'}), top = el('div', {class: 'st-top'}, seg), body = el('div', {class: 'st-body'});
  root.replaceChildren(el('div', {class: 'st'}, top, body));
  let tab = '', scope = '', parts = {}, seq = 0, running = false;
  const layer = createBackLayer('study-run', {onBack: () => { running = false; top.hidden = false; parts[tab]?.screen.stop(); parts[tab]?.screen.home(); }});
  const onRun = on => { running = on; top.hidden = on; layer.sync(on); };
  const failSave = () => smallNotice('진도를 저장하지 못했어요', {error: true, record: false, actions: [{label: '다시 저장', run: () => parts[tab]?.box.flush()}]});

  async function part(name) {
    if (parts[name]) return parts[name];
    const box = name === 'history' ? stateBox('history', cleanState, {rt, onFail: failSave}) : stateBox('speaking', examOnly, {rt, onFail: failSave});
    const [mod] = await Promise.all([name === 'history' ? import('./study/history.js') : import('./study/speak.js'), box.load()]);
    const host = el('div'), opts = {box, today: todayKey, askStudy: b => askStudy(b, {rt}), onRun, notify};
    return parts[name] = {box, host, screen: name === 'history' ? mod.mountHistory(host, opts) : mod.mountSpeak(host, opts)};
  }
  const drawTabs = () => seg.replaceChildren(...TABS.map(([k, name]) => el('button', {type: 'button', class: 'ds-seg-btn', 'aria-pressed': String(k === tab), 'data-st-tab': k, textContent: name, onclick: () => { if (k !== tab) { router()?.setPlace?.(VIEW, {st: k === 'speak' ? k : null}); void open(k); } }})));
  async function open(name) {
    const my = ++seq, was = parts[tab]; if (tab && tab !== name) was?.screen.stop();
    tab = name; drawTabs(); const fresh = !parts[name];
    if (fresh) body.innerHTML = waitHtml({rows: 6, h: 36});
    try {
      const p = await part(name); if (my !== seq) return;
      if (!fresh && !running) await p.box.load().catch(() => {}); if (my !== seq) return;
      body.replaceChildren(p.host); if (!running) p.screen.home();
    } catch { if (my !== seq) return; body.innerHTML = failHtml({retry: 'data-st-retry'}); body.querySelector('[data-st-retry]').onclick = () => { void open(name); }; }
  }
  function enter() {
    const now = ownerScope(rt); if (scope !== now) { for (const p of Object.values(parts)) p.screen.stop(); parts = {}; tab = ''; scope = now; onRun(false); }
    return open(router()?.place?.(VIEW)?.st === 'speak' ? 'speak' : 'history');
  }
  // 화면을 떠나면 마이크·말소리·시계를 바로 멈추고 못 보낸 진도를 보낸다.
  const leave = () => { if (running) onRun(false); parts[tab]?.screen.stop(); };
  window.addEventListener('kptu:view-changed', e => { if (e.detail?.view !== VIEW) leave(); });
  window.addEventListener('kptu:session-changed', () => { if (ownerScope(rt) !== scope) { if (here()) void enter(); else { leave(); parts = {}; tab = ''; scope = ''; } } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const p of Object.values(parts)) void p.box.flush(); });
  let boot = true;
  const ready = enter();
  return {ready, enter() { if (boot) { boot = false; return; } void enter(); }};
}

const box = document.querySelector('#studyView [data-life-study]');
const mounted = box ? mountStudy(box) : null;
window.__KPTU_STUDY_READY__ = mounted?.ready;
export const enterStudy = () => mounted?.enter();
