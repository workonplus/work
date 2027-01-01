const GAP = 12; // 칸 아래 틈(follow-pane.js와 같은 값)
// 요청 5553번 A-9(2027-01-01): 폰 틀(펼친 폴드)에서 나란히 선 칸이 모두 붙은 화면은 칸마다 끝 줄까지 자기 안에서 보이고 칸은 하단바·전환 줄 위에서 끝난다.
// 그런데 화면 하나로 굴러가는 때를 위한 아래 여백(main + 화면 묶음의 전환 줄·[+] 몫)이 그대로 남아 화면이 34~98px 더 굴러가며 두 칸이 같이 올라갔다.
// 그런 화면 묶음에 data-follow-full과 --follow-tail(칸 아래에 떠 있는 줄 + 12px에서 이미 있는 틈을 뺀 값)을 적고, 여백은 desktop-ui.css 한 곳이 그 값으로 바꾼다.
// 옆 본문이 칸이 아닌 화면(노트·사진·드라이브·업무 자료 한 칸 — 본문은 화면 스크롤)은 본문이 짧아 [+]·하단바 위에서 다 끝날 때만 같게 하고(긴 나무 때문에 빈 화면이 굴러갔다),
// 본문이 길거나 칸 아래에 다른 내용이 있는 화면은 앞의 여백 그대로다(마지막 줄을 [+] 위로 올릴 수 있어야 한다).
/** 순수 계산(tests/follow-pane-math.test.mjs): 칸 아래에 둘 화면 끝 여백(px). after = 칸 아래 끝에서 화면 묶음 내용 끝까지. 칸 아래에 다른 내용이 있으면 null. */
export function tailBelow({ below, after }) {
  return after > GAP * 2 ? null : Math.max(0, Math.round(below + GAP - after));
}
const shownPane = el => el.classList.contains('kptu-follow-narrow') && el.getClientRects().length > 0;
const lowest = list => Math.max(...list.map(el => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0)));
// 칸이 아닌 옆 본문의 내용이 하단바·전환 줄·[+] 위에서 다 끝나는가. 칸보다 긴 본문은 재지 않고 바로 아니다.
function endsAbove(body, list, dock) {
  const end = lowest(list);
  if (body.getBoundingClientRect().bottom > end + GAP) return false;
  const range = document.createRange(); range.selectNodeContents(body);
  const plus = [...document.querySelectorAll('button.ds-new')].map(b => b.getBoundingClientRect()).filter(r => r.height);
  return range.getBoundingClientRect().bottom + Math.max(0, ...plus.map(r => window.innerHeight - r.top - dock)) <= end;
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
/** panes: 붙인 칸 Map, covered(칸 정보) → 칸 아래를 가리는 높이, cells(틀) → 나란히 선 후보, beside(a, b) → 옆에 나란히 섰나(모두 follow-pane.js가 넘긴다 — 여기서 그 파일을 부르면 서로 부르기가 되어 배포 빌드가 멈춘다). */
export function fitTails(panes, covered, cells, beside) {
  const views = new Map(); // 화면 묶음 -> 그 안에 보이는 폰 틀 칸들
  for (const el of panes.keys()) {
    const panel = el.closest('.view-panel');
    if (panel?.getClientRects().length) { if (!views.has(panel)) views.set(panel, []); if (shownPane(el)) views.get(panel).push(el); }
  }
  for (const [panel, list] of views) {
    let tail = null;
    const dock = Math.max(0, ...list.map(el => covered(panes.get(el))));
    if (list.length && window.innerWidth <= 760 && list.every(el => allPanes(el, list, dock, cells, beside))) {
      const end = panel.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(panel).paddingBottom) || 0);
      tail = tailBelow({ below: dock, after: Math.max(0, end - lowest(list)) });
    }
    const v = tail === null ? '' : `${tail}px`;
    if (panel.style.getPropertyValue('--follow-tail') === v && panel.hasAttribute('data-follow-full') === !!v) continue;
    panel.toggleAttribute('data-follow-full', !!v);
    if (v) panel.style.setProperty('--follow-tail', v); else panel.style.removeProperty('--follow-tail');
  }
}
