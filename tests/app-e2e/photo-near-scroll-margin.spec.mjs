import { test, expect } from '@playwright/test';

// 사진 미리 받기(app/photo-queue.mjs whenNear): 따로 스크롤되는 칸(두 칸 상세 .lw-detail 같은 상자) 경계 바로 아래 사진도 상자를 스크롤하기 전에 받기 시작한다.
// 고치기 전에는 화면 둘레(rootMargin)만 넓혀서, 상자 밖으로 조금 잘린 사진이 상자를 스크롤해 보일 때까지 받아지지 않았다. 가짜 칸·가짜 시작 함수만 쓴다(서버·사진 없음).
const BASE = process.env.APP_E2E_ORIGIN || 'http://127.0.0.1:8123';

test('따로 스크롤되는 칸 경계 바로 아래 칸은 칸을 스크롤하지 않아도 미리 시작, 멀리 있는 칸은 아직 안 시작', async ({ page }) => {
  await page.goto(BASE + '/404.html');
  const r = await page.evaluate(async base => {
    if (!('scrollMargin' in IntersectionObserver.prototype)) return {unsupported: true};
    document.body.innerHTML = '<div id="pane" style="height:300px;overflow:auto;border:1px solid #000"><div style="height:340px"></div><div id="near" style="height:50px">a</div><div style="height:1500px"></div><div id="far" style="height:50px">b</div></div>';
    const Q = await import(base + '/app/photo-queue.mjs');
    const started = [];
    Q.whenNear(document.getElementById('near'), () => started.push('near'));
    Q.whenNear(document.getElementById('far'), () => started.push('far'));
    await new Promise(res => setTimeout(res, 400));
    return {started, scrolled: document.getElementById('pane').scrollTop};
  }, BASE);
  test.skip(r.unsupported, '이 브라우저는 scrollMargin을 모른다(예전처럼 동작)');
  expect(r.scrolled).toBe(0);
  expect(r.started).toEqual(['near']);
});

// 문서 전체가 스크롤되는 화면(사진 목록 등)에서는 여유 폭이 화면 둘레에 한 번만 붙는다. rootMargin과 scrollMargin을 같이 주면 두 번 붙어
// 화면 아래 여유(300px)의 두 배 거리에 있는 칸까지 받았다(photos-speed 시험이 사진 목록에서 잡은 것).
test('문서가 스크롤되는 화면에서는 여유 폭이 한 번만: 화면 아래 여유 안 칸은 시작, 여유 밖 칸은 아직 안 시작', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto(BASE + '/404.html');
  const r = await page.evaluate(async base => {
    document.body.innerHTML = '<div style="height:900px"></div><div id="in" style="height:20px">a</div><div style="height:180px"></div><div id="out" style="height:20px">b</div><div style="height:3000px"></div>';
    document.body.style.margin = '0';
    const Q = await import(base + '/app/photo-queue.mjs');
    const started = [];
    Q.whenNear(document.getElementById('in'), () => started.push('in'));   // 화면(700) 아래 200px: 여유 300px 안
    Q.whenNear(document.getElementById('out'), () => started.push('out')); // 화면 아래 400px: 여유 300px 밖(두 번 붙으면 600px 안이라 시작됨)
    await new Promise(res => setTimeout(res, 400));
    return {started, scrolled: scrollY};
  }, BASE);
  expect(r.scrolled).toBe(0);
  expect(r.started).toEqual(['in']);
});
