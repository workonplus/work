import {test,expect} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {bootLibrary,press} from './helpers/library-folder-server.mjs';
import {bigLibrary} from './helpers/big-library.mjs';
// 업무 자료 [정돈 제안]: 폴더 1,000개·자료 수천 개에서 누르면 창 틀과 기다림 표시가 곧바로 뜨고, 찾는 동안에도 화면이 멈추지 않는다.
// 전에는 셈 전체와 줄 수천 개 그리기를 한 번에 돌려 화면이 수십 초 멈췄다. 네트워크 없음, 지어낸 이름만. TIDY_SHOTS에 폴더를 주면 사진을 남긴다.
const modal=page=>page.locator('#libraryTidyModal');
const DOCS=Number(process.env.TIDY_DOCS)||3000; // 잴 때는 TIDY_DOCS=5000(운영과 비슷한 크기)
const SHOTS=process.env.TIDY_SHOTS||'';
const BLOCK_MS=400; // 한 번에 막는 시간의 한도. 목표는 100ms — 시험 기계는 느리고 여럿이 나눠 써서 넉넉히 잡되, 고치기 전(수천 ms)과는 뚜렷이 갈린다
for(const width of [412,1280])test.describe(`큰 자료실 ${width}`,()=>{
  test.use({hasTouch:width<600});
  test(`정돈 제안: 창이 먼저 뜨고 찾는 동안 멈추지 않으며, 찾는 중에 닫을 수 있다 (${width}px)`,async({page})=>{
    const {docs,items,folders,receiveId}=bigLibrary({docs:DOCS});
    const {s,errors}=await bootLibrary(page,width,{folders,items,docs,group:'폴더',init:{viewPrefs:{library_two:false},receiveFolder:receiveId}});
    // 옮긴 기록 답을 붙잡아 '찾는 중'에 머문다(첫 번째로 열 때만).
    let hold=true;const held=[];
    await page.route(/\/rest\/v1\/app_library_move_log/,route=>{if(!hold||route.request().method()!=='GET')return route.fallback();held.push(route)});
    const openMenu=async()=>{await press(page,page.locator('#libraryTopMenuBtn'),width);await expect(page.locator('#luTopMenu [data-lu-top="tidy"]')).toBeVisible()};
    // 누른 순간부터: 창과 기다림이 처음 칠해진 때, 한 번에 화면을 막은 가장 긴 시간.
    const watch=()=>page.evaluate(()=>{
      const w=window.__tidy={long:[],shown:0,wait:false};
      new PerformanceObserver(l=>{for(const e of l.getEntries())w.long.push({at:e.startTime,ms:Math.round(e.duration)})}).observe({type:'longtask'});
      document.addEventListener('click',e=>{if(!e.target.closest?.('[data-lu-top="tidy"]'))return;Object.assign(w,{t0:performance.now(),done:0});
        const look=()=>{const m=document.querySelector('#libraryTidyModal:not(.hidden)');if(m){w.shown=performance.now()-w.t0;w.wait=!!m.querySelector('.lu-tidy-wait');
          const end=()=>{if(m.querySelector('.lu-tidy-wait'))requestAnimationFrame(end);else w.done=performance.now()-w.t0};end();return}requestAnimationFrame(look)};requestAnimationFrame(look)},{capture:true});
    });
    const longest=()=>page.evaluate(()=>Math.max(0,...window.__tidy.long.filter(x=>x.at+x.ms>window.__tidy.t0).map(x=>x.ms)));
    await openMenu();await watch();
    await press(page,page.locator('#luTopMenu [data-lu-top="tidy"]'),width);
    await expect(modal(page)).toBeVisible();
    await expect(modal(page).locator('.lu-tidy-wait kptu-wait')).toBeVisible(); // 공용 기다림 표시(0.4초 늦게 보임)
    await expect(modal(page).locator('[data-tidy-apply]')).toBeDisabled();
    if(SHOTS){mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:`${SHOTS}/tidy-wait-${width}.png`})}
    // 찾는 중에 닫으면 그만둔다: 다시 열면 처음부터 기다림이고 앞 셈이 끼어들지 않는다.
    await modal(page).locator('.modal-head [data-tidy-close]').click();
    await expect(modal(page)).toBeHidden();
    hold=false;for(const route of held)await route.fulfill({json:[]});
    await openMenu();
    await press(page,page.locator('#luTopMenu [data-lu-top="tidy"]'),width);
    await expect(modal(page).locator('#libraryTidySub')).toContainText('을 찾았어요',{timeout:10000});
    await expect(modal(page).locator('.lu-tidy-wait')).toHaveCount(0);
    await expect.poll(()=>page.evaluate(()=>window.__tidy.done)).toBeGreaterThan(0);
    const first=await page.evaluate(()=>window.__tidy);
    const groups=await modal(page).locator('[data-tidy-group]').count(),rows=await modal(page).locator('[data-tidy-row]').count();
    expect(groups).toBeGreaterThan(100);expect(rows).toBeGreaterThan(1000);
    if(SHOTS)await page.screenshot({path:`${SHOTS}/tidy-done-${width}.png`});
    const block=await longest();
    console.log(`정돈 제안 ${width}: 창 ${Math.round(first.shown)}ms, 다 찾음 ${Math.round(first.done)}ms, 가장 길게 막음 ${block}ms, 묶음 ${groups} 줄 ${rows}`);
    expect(first.wait).toBe(true);
    expect(block).toBeLessThan(BLOCK_MS);
    // 묶음 하나를 고칠 때도 줄 수천 개를 다시 그리지 않는다.
    const seg=modal(page).locator('[data-tidy-group]').first();
    await modal(page).locator('[data-tidy-group]').nth(1).evaluate(el=>{el.__same=true});
    await seg.locator('[data-tidy-mode="keep"]').click();
    await expect(seg.locator('[data-tidy-mode="keep"]')).toHaveAttribute('aria-pressed','true');
    expect(await modal(page).locator('[data-tidy-group]').nth(1).evaluate(el=>el.__same)).toBe(true);
    expect(await longest()).toBeLessThan(BLOCK_MS);
    expect(s.writes.filter(w=>w.method!=='GET')).toEqual([]);
    expect(errors).toEqual([]);
  });
});
