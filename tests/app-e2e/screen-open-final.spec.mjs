import { test, expect } from '@playwright/test';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { watchFinalShape, finalShapeSeen } from './helpers/screen-final-shape.mjs';

// RULE-한번에그리기(AGENTS.md 4절 '화면은 열 때 한 번에 최종 모양으로 그린다', 5절 시작 순서·한 영역 한 renderer).
// 조사·고칠 묶음: docs/qa/render-debt-20261217.md. 머리 줄만 늦춰 보는 정밀 시험은 screen-open-once.spec.mjs(그대로 둔다).
//
// 이 시험은 메뉴 화면 전체를 본다: 서버가 늦게 답하는 계정(읽기 200ms, Edge 함수 500ms)으로
//   ① 메뉴로 열기 — 앱이 뜬 뒤 라우터로 그 화면을 처음 연다,
//   ② 주소로 시작 — 그 화면 주소(?view=…)로 앱을 처음 연다,
// 두 길에서 화면이 처음 보인 그림의 구성(조작 요소 이름·개수 + 보이는 끝 요소 개수)이 2초 동안 한 가지인지 확인한다.
// 처음 그린 뒤 줄·단추·글자가 더해지거나 바뀌면(늦게 온 서버 값·늦게 불러온 모듈이 덮어씀) 실패다.
//
// SCREENS 표에는 지금 이 규칙을 지키는 화면만 둔다(기대 실패·skip 없음). 고침 PR은 고친 화면을 이 표에 한 줄 더한다 —
// 아직 못 지키는 화면과 고칠 묶음 번호는 docs/qa/render-debt-20261217.md 3절 표에 있다.
// 이름·자료는 모두 지어낸 값이고 서버 쓰기는 없다(가짜 서버, tests/app-e2e/helpers/home-entry.mjs).

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const REST_MS = 200, FN_MS = 500;
const WIDTHS = [412, 1280];

// [이름, 라우터 이름, 화면 요소, 운영자 기능 답(없으면 기본 운영자 메뉴 기능)]
// 받은 의견·가입자 현황은 운영자 기능 키 dev_inbox가 있는 계정이라야 열린다(view-loader.js VIEW_FEATURES).
const INBOX = [...OPERATOR_MENU_FEATURES, 'dev_inbox'];
const SCREENS = [
  ['설정', 'settings', '#settingsView'],
  ['잠금', 'lock', '#lockView'],
  ['파일', 'files', '#filesView'],
  ['업무 자료', 'library', '#libraryView'],
  ['저장한 글', 'reading', '#readingView'],
  // DEBT-RENDER ①(docs/qa/render-debt-20261217.md 6절): 첫 그림 약속(view-loader.js screen())으로 고친 화면.
  ['통화', 'calls', '#callsView'],
  ['추천', 'recs', '#recsView'],
  ['받은 의견', 'feedback', '#feedbackView', INBOX],
  ['가입자 현황', 'signups', '#signupsView', INBOX],
  ['업데이트 소식', 'whatsnew', '#whatsnewView'],
];

const slowServer = page => page.route(`${SB}/**`, async route => {
  const path = new URL(route.request().url()).pathname;
  await new Promise(r => setTimeout(r, path.startsWith('/functions/') ? FN_MS : REST_MS));
  return route.fallback();
});

for (const [name, view, sel, features] of SCREENS) {
  for (const width of WIDTHS) {
    for (const how of ['메뉴로 열기', '주소로 시작']) {
      test(`한 번에 최종 모양: ${name} ${width} ${how}`, async ({ page }) => {
        test.setTimeout(60000);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.setViewportSize({ width, height: 860 });
        await watchFinalShape(page, sel);
        await openHome(page, { query: how === '주소로 시작' ? `?view=${view}` : '', beforeLoad: () => slowServer(page), ...(features ? { features } : {}) });
        if (how === '메뉴로 열기') {
          expect(await page.evaluate(() => window.KPTURouter.current)).toBe('home'); // 그 화면은 이때 처음 연다(화면 모듈도 이때 받는다)
          await page.evaluate(v => window.KPTURouter.go(v), view);
        }
        const seen = await finalShapeSeen(page, 2000);
        expect(seen.length, `처음 보인 뒤 바뀐 구성:\n${seen.map(x => `${x.t}ms ${x.s}`).join('\n')}`).toBe(1);
        expect(seen[0].s).not.toMatch(/조작 0개 \[\] · 끝 요소 0개/); // 빈 틀만 보인 것은 '최종 모양'이 아니다
        expect(errors).toEqual([]);
      });
    }
  }
}
