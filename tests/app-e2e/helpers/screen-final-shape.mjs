// RULE-한번에그리기 공통 시험 도구(docs/qa/render-debt-20261217.md): 화면이 처음 보인 순간의 '메뉴·줄 구성'을 매 그림마다 적는다.
// 구성 = 화면 안 보이는 조작 요소(단추·고르기 상자·탭·접기 머리·링크·입력칸)의 이름 목록 + 보이는 끝 요소(자식 없는 요소) 개수.
// 앱이 보이고(#appView.kptu-ui-ready) 그 화면이 보인 첫 그림부터 적는다 — 그 앞(위쪽 가는 줄만 보이는 기다림)은 보지 않는다.
// addInitScript로 붙이므로 '주소로 시작'(첫 화면)과 '메뉴로 열기'(앱이 뜬 뒤 라우터로 열기) 모두 같은 기록기를 쓴다.
export async function watchFinalShape(page, viewSel) {
  await page.addInitScript(sel => {
    const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.hidden,[hidden]');
    // 설정 줄(.sl-row) 오른쪽 회색 요약(.sl-sum)은 값이지 구성이 아니다: 줄은 처음부터 다 있고 요약만 서버 답이 오는 대로 그 줄 안에 채운다
    // (12/28 결정 — 내 프로필과 같은 틀. 줄 수·자리가 안 바뀌는 것은 profile-settings-screen.spec.mjs가 지킨다).
    const label = e => String(e.getAttribute('aria-label') || e.querySelector(':scope > .sl-text > .sl-label')?.textContent || e.textContent || e.value || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 24);
    const CTRL = 'button,select,[role=tab],summary,a[href],[role=menuitem],input:not([type=hidden]),textarea';
    const R = window.__finalShape = { first: null, last: null, seen: [] };
    const tick = () => {
      const app = document.querySelector('#appView'), v = document.querySelector(sel);
      if (app?.classList.contains('kptu-ui-ready') && shown(app) && shown(v)) {
        const now = performance.now();
        if (R.first === null) R.first = now;
        const ctrls = [...v.querySelectorAll(CTRL)].filter(shown).map(label);
        const leaves = [...v.querySelectorAll('*')].filter(e => e.children.length === 0 && !e.matches('.sl-sum') && shown(e)).length;
        const s = `조작 ${ctrls.length}개 [${ctrls.join(' | ')}] · 끝 요소 ${leaves}개`;
        if (R.seen.at(-1)?.s !== s) { R.seen.push({ t: Math.round(now - R.first), s }); R.last = now; }
      }
      // 그림 차례 바로 뒤에서 잰다(그 차례의 배치·ResizeObserver 맞춤까지 끝난, 실제로 그려진 모양).
      requestAnimationFrame(() => setTimeout(tick, 0));
    };
    requestAnimationFrame(() => setTimeout(tick, 0));
  }, viewSel);
}

// 처음 보인 뒤 watchMs 동안 본 모양 목록(첫 모양 포함). 화면이 보이지 않았으면 빈 배열.
export async function finalShapeSeen(page, watchMs = 2000) {
  await page.waitForFunction(() => window.__finalShape?.first !== null, null, { timeout: 15000 });
  await page.waitForFunction(ms => performance.now() - window.__finalShape.first > ms, watchMs, { timeout: watchMs + 10000 });
  return page.evaluate(() => window.__finalShape.seen);
}
