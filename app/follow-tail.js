const GAP = 12; // 칸 아래 틈(follow-pane.js와 같은 값)
// 요청 5553번 A-9(2027-01-01): 폰 틀(펼친 폴드)에서 나란히 선 칸이 모두 붙은 화면은 칸마다 끝 줄까지 자기 안에서 보이고 칸은 하단바·전환 줄 위에서 끝난다.
// 그런데 화면 하나로 굴러가는 때를 위한 아래 여백(main + 화면 묶음의 전환 줄·[+] 몫)이 그대로 남아 화면이 34~98px 더 굴러가며 두 칸이 같이 올라갔다.
// 그런 화면 묶음에 data-follow-full과 --follow-tail(칸 아래에 떠 있는 줄 + 12px에서 이미 있는 틈을 뺀 값)을 적고, 여백은 desktop-ui.css 한 곳이 그 값으로 바꾼다.
// 옆 본문이 칸이 아닌 화면(노트·사진·드라이브·업무 자료 한 칸 — 본문은 화면 스크롤)은 본문이 짧아 [+]·하단바 위에서 다 끝날 때만 같게 하고(긴 나무 때문에 빈 화면이 굴러갔다),
// 본문이 길거나 칸 아래에 다른 내용이 있는 화면은 앞의 여백 그대로다(마지막 줄을 [+] 위로 올릴 수 있어야 한다).
// 본문이 긴 화면의 칸은 이 여백 앞에서 끝나는 틀 안에만 붙어 있을 수 있어, 맨 끝까지 내리면 틀 끝에 밀려 34~98px 올라갔다. 그래서 그 여백 가운데 떠 있는 줄 몫을 뺀
// 만큼(over)을 틀 안으로 옮긴다: 화면 묶음의 아래 여백을 그만큼 줄이고(--follow-over-end) 틀 안에서 가장 아래까지 가는 본문 아래에 더한다(--follow-body-end). 화면 길이·마지막 줄 자리는 그대로다([+]가 없는 화면은 더하지 않는다).
/** 순수 계산(tests/follow-pane-math.test.mjs): 칸 아래에 둘 화면 끝 여백(px). after = 칸 아래 끝에서 화면 묶음 내용 끝까지. 칸 아래에 다른 내용이 있으면 null. */
export function tailBelow({ below, after }) {
  return after > GAP * 2 ? null : Math.max(0, Math.round(below + GAP - after));
}
/** 순수 계산(tests/follow-pane-math.test.mjs): 틀 안으로 옮길 여백(px). space = 틀의 내용 끝에서 화면(문서) 끝까지, after = 그 가운데 화면 묶음의 여백이 아닌 것. 틀 아래에 다른 내용이 있으면 0.
 *  문서 길이는 브라우저가 1px 단위로 올려 굴리므로, 소수 높이 줄이 있어도 마지막 1px에서 밀리지 않게 다음 정수로 올린다. */
export function overBelow({ space, below, after }) {
  const over = space - below - GAP;
  return after > GAP * 2 || over <= 0 ? 0 : Math.floor(over) + 1;
}
const num = v => parseFloat(v) || 0;
const moved = new Map(); // 여백을 안으로 옮긴 화면 묶음 -> {over, body, pad}
// 화면 묶음·main이 원래 갖는 아래 여백. 옮긴 동안에도 화면 CSS 값이 바뀔 수 있어([+]가 생김 등) 옮긴 표시를 잠깐 떼고 읽는다.
function ownPad(el) {
  const on = el.hasAttribute('data-follow-over');
  if (on) el.removeAttribute('data-follow-over');
  const pad = num(getComputedStyle(el).paddingBottom);
  if (on) el.setAttribute('data-follow-over', '');
  return pad;
}
const setEnd = (el, px) => { el.style.setProperty('--follow-over-end', `${px}px`); el.setAttribute('data-follow-over', ''); };
const dropEnd = el => { el.removeAttribute('data-follow-over'); el.style.removeProperty('--follow-over-end'); };
function putOver(panel, { over = 0, inside = 0, body = null, pad = 0, main = null, mainPad = 0 } = {}) {
  const was = moved.get(panel);
  if (was ? was.over === over && was.inside === inside && was.pad === pad && was.mainPad === mainPad && was.body === body && body.hasAttribute('data-follow-body') : !over) return;
  if (was) {
    moved.delete(panel);
    dropEnd(panel); if (was.main) dropEnd(was.main);
    was.body.removeAttribute('data-follow-body'); was.body.style.removeProperty('--follow-body-end');
  }
  if (!over) return;
  body.style.setProperty('--follow-body-end', `${num(getComputedStyle(body).marginBottom) + inside}px`); body.setAttribute('data-follow-body', '');
  setEnd(panel, Math.max(0, pad - over));
  // 떠 있는 줄이 없을 때(자판이 열려 하단바가 숨음)는 옮길 몫이 화면 묶음의 여백보다 크다 — 나머지는 main의 여백에서 뺀다.
  if (main && over > pad) setEnd(main, Math.max(0, mainPad - (over - pad))); else main = null;
  moved.set(panel, { over, inside, body, pad, main, mainPad });
}
// 긴 본문 옆에 붙은 칸 하나: 틀의 내용 끝 아래에 남는 여백을 재어 옮길 몫과, 그 몫을 받을 본문(틀 안에서 가장 아래까지 가는 것)을 찾는다. 옮긴 뒤에 다시 재도 값이 같다.
function seatOver(el, panel, below, cells) {
  if (getComputedStyle(el).position !== 'sticky') return null;
  const box = el.parentElement, low = c => c.getBoundingClientRect().bottom;
  const bodies = cells(box).filter(c => c !== el && c.getClientRects().length && !c.matches('.split-resize-handle,[role="separator"],.kptu-follow-pane') && !/(absolute|fixed)/.test(getComputedStyle(c).position));
  if (!bodies.length) return null;
  const cs = getComputedStyle(box), main = panel.closest('main'), last = low(panel), end = low(box) - num(cs.borderBottomWidth) - num(cs.paddingBottom);
  const after = last - num(getComputedStyle(panel).paddingBottom) - end, pad = ownPad(panel), mainPad = main ? ownPad(main) : 0;
  const over = overBelow({ space: after + pad + mainPad, below, after });
  // 떠 있는 [+] 몫(--ds-new-room)이 없는 화면(드라이브)은 마지막 줄 아래를 비울 까닭이 없다 — 옮기지 않고 줄여, 다른 칸처럼 떠 있는 줄 위 12px에서 끝난다.
  const inside = getComputedStyle(panel).getPropertyValue('--ds-new-room').trim() ? over : 0;
  return over ? { over, inside, pad, main, mainPad, body: bodies.reduce((a, c) => (low(c) > low(a) ? c : a)) } : null;
}
const shownPane = el => el.classList.contains('kptu-follow-narrow') && el.getClientRects().length > 0;
const lowest = list => Math.max(...list.map(el => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0)));
// 칸이 아닌 옆 본문의 내용이 하단바·전환 줄·[+] 위에서 다 끝나는가. 칸보다 긴 본문은 재지 않고 바로 아니다.
// 굴리지 않은 자리로 잰다 — 긴 본문도 맨 끝까지 내리면 끝이 칸 위로 올라와, 짧은 본문으로 잘못 보고 그때만 여백을 줄여 화면 길이가 바뀌었다.
function endsAbove(body, list, dock) {
  const end = lowest(list);
  if (body.getBoundingClientRect().bottom + window.scrollY > end + GAP) return false;
  const range = document.createRange(); range.selectNodeContents(body);
  const plus = [...document.querySelectorAll('button.ds-new')].map(b => b.getBoundingClientRect()).filter(r => r.height);
  return range.getBoundingClientRect().bottom + window.scrollY + Math.max(0, ...plus.map(r => window.innerHeight - r.top - dock)) <= end;
}
// 칸 양옆에 선 것이 모두 칸(또는 칸을 품은 틀)이거나 다 보이는 짧은 본문인가. 칸이 화면 폭을 다 쓰면(업무 자료 두 칸 틀) 옆에 선 것이 없다.
function allPanes(el, list, dock, cells, beside) {
  for (let node = el; node.parentElement && !node.classList.contains('view-panel'); node = node.parentElement) {
    const r = node.getBoundingClientRect();
    for (const sib of cells(node.parentElement)) {
      if (sib === node || sib.contains(node) || !sib.getClientRects().length || sib.matches('.split-resize-handle,[role="separator"]')) continue;
      if (/(absolute|fixed)/.test(getComputedStyle(sib).position) || !beside(r, sib.getBoundingClientRect())) continue;
      if (!list.some(p => sib.contains(p)) && !endsAbove(sib, list, dock)) return false;
    }
  }
  return true;
}
const marked = new Set(); // 여백을 바꿔 둔 화면 묶음 — 칸이 모두 풀리면(unfollowPane) 여기서 찾아 앞의 여백으로 되돌린다
/** panes: 붙인 칸 Map, covered(칸 정보) → 칸 아래를 가리는 높이, cells(틀) → 나란히 선 후보, beside(a, b) → 옆에 나란히 섰나(모두 follow-pane.js가 넘긴다 — 여기서 그 파일을 부르면 서로 부르기가 되어 배포 빌드가 멈춘다). */
export function fitTails(panes, covered, cells, beside) {
  const views = new Map(); // 화면 묶음 -> 그 안에 보이는 폰 틀 칸들
  for (const el of panes.keys()) {
    const panel = el.closest('.view-panel');
    if (panel?.getClientRects().length) { if (!views.has(panel)) views.set(panel, []); if (shownPane(el)) views.get(panel).push(el); }
  }
  for (const panel of marked) if (!views.has(panel) && panel.getClientRects().length) views.set(panel, []);
  marked.clear();
  for (const [panel, list] of views) {
    if (list.length) marked.add(panel);
    let tail = null;
    const dock = Math.max(0, ...list.map(el => covered(panes.get(el)))), narrow = window.innerWidth <= 760;
    if (list.length && narrow && list.every(el => allPanes(el, list, dock, cells, beside))) {
      putOver(panel);
      const end = panel.getBoundingClientRect().bottom - num(getComputedStyle(panel).paddingBottom);
      tail = tailBelow({ below: dock, after: Math.max(0, end - lowest(list)) });
    }
    const v = tail === null ? '' : `${tail}px`;
    if (panel.style.getPropertyValue('--follow-tail') !== v || panel.hasAttribute('data-follow-full') !== !!v) {
      panel.toggleAttribute('data-follow-full', !!v);
      if (v) panel.style.setProperty('--follow-tail', v); else panel.style.removeProperty('--follow-tail');
    }
    let seat = null;
    if (!v && narrow) for (const el of list) if ((seat = seatOver(el, panel, covered(panes.get(el)), cells))) break;
    putOver(panel, seat || {});
  }
}
