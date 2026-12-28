import {test,expect} from '@playwright/test';
import {openEmphasisFixture} from './helpers/calendar-task-emphasis.mjs';
// UI-디자인기준 2/3(8-9d): 머리줄 버튼은 높이 하나(--ds-control-height 46px; UI-버튼크기부터 보기 전환·[오늘]은 32px, 누르는 범위 44px), 고른 보기는 테마 주 버튼 색(UI-테마선택색, 올리브 기본 rgb(92,106,53)+흰 글자), 보기 칸은 같은 폭 44px로 정확히 나눔(UI-선택표시통일), 상자 선 0.5px.
for(const width of [360,390,686,760,761,1023,1024,1280,1440])test(`toolbar one row, accessible icons and persistence at ${width}`,async({page})=>{
  await page.setViewportSize({width,height:844});const {prefs}=await openEmphasisFixture(page,{view:'default'});
  const toolbar=page.locator('.calendar-toolbar');
  await expect(toolbar.locator('.calendar-view-switch')).toHaveCount(1);
  expect(await toolbar.evaluate(el=>[...el.children].map(e=>e.id||e.className))).toEqual(['prevMonthBtn','monthTitle','nextMonthBtn','calendarTodayBtn','calendar-toolbar-divider','calendar-view-switch ds-seg','newEventBtn']);
  const switchXs=[]; // BASKET-전환버튼고정: 보기를 바꿔도(제목 글자 길이가 달라도) 보기 전환 버튼 자리는 같다
  for(const [view,name] of (width<761?[['list','목록 보기'],['month','월간 보기']]:[['list','목록 보기'],['week','주간 보기'],['month','월간 보기']])){
    const button=toolbar.getByRole('button',{name,exact:true});await expect(button).toBeVisible();await expect(button.locator('svg')).toHaveCount(1);
    const rect=await button.boundingBox();expect(rect.width).toBe(44);expect(rect.height).toBe(32); // VIEW-탭거르기통일: 공용 ⑤ — 붙은 네모 칸 32px, 아이콘 칸 폭은 누르는 폭과 같은 44px, 누르는 범위는 아래 targets에서 44px
    // VIEW-탭거르기통일: 칸은 같은 폭, 묶음 양끝에 붙고 이웃 칸과 선 하나(0.5px, 화면 배율에 따라 0~1px로 그려짐)로 겹친다.
    const cells=await toolbar.locator('.calendar-view-switch').evaluate(el=>{const r=el.getBoundingClientRect(),bs=[...el.querySelectorAll('button')].filter(b=>!b.hidden).map(b=>b.getBoundingClientRect());return {left:r.left,right:r.right,bs:bs.map(b=>({left:b.left,right:b.right,width:b.width}))};});
    expect(cells.bs[0].left-cells.left).toBe(0);expect(cells.right-cells.bs.at(-1).right).toBe(0);
    for(let i=1;i<cells.bs.length;i++){const gap=cells.bs[i].left-cells.bs[i-1].right;expect(gap).toBeLessThanOrEqual(0);expect(gap).toBeGreaterThanOrEqual(-1);expect(cells.bs[i].width).toBe(cells.bs[0].width);}
    await button.click();await expect(button).toHaveAttribute('aria-pressed','true');
    await expect(toolbar.locator('[data-calendar-view][aria-pressed="true"]')).toHaveCount(1);
    const surface=await page.evaluate(()=>{const e=document.createElement('span');e.style.backgroundColor='var(--kptu-surface)';document.body.append(e);const c=getComputedStyle(e).backgroundColor;e.remove();return c;});
    for(const inactive of await toolbar.locator('[data-calendar-view][aria-pressed="false"]').all())await expect(inactive).toHaveCSS('background-color',surface);
    const colors=await button.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,color:s.color,stroke:getComputedStyle(el.querySelector('svg')).stroke}});const sel=await page.evaluate(()=>{const e=document.createElement('span');e.style.cssText='background-color:var(--ds-pick-bg);color:var(--ds-pick-ink)';document.body.append(e);const s=getComputedStyle(e),r={background:s.backgroundColor,color:s.color};e.remove();return r});expect(colors.background).toBe(sel.background);expect(colors.color).toBe(sel.color);expect(colors.stroke).toBe(colors.color);
    await expect.poll(()=>prefs.value?.calendar_view).toBe(view);
    const at=await toolbar.locator('.calendar-view-switch').boundingBox();switchXs.push({x:at.x,width:at.width});
  }
  for(const at of switchXs){expect(at.x).toBe(switchXs[0].x);expect(at.width).toBe(switchXs[0].width);}
  // Do not seed on reload: the selection saved on the (simulated) server must survive.
  await page.reload();await expect(page.locator('#calendarGrid')).toBeVisible();await expect(toolbar.locator('[data-calendar-view="month"]')).toHaveAttribute('aria-pressed','true');
  const geometry=await toolbar.evaluate(el=>{const r=el.getBoundingClientRect(),children=[...el.children].map(e=>({name:e.id||e.className,...e.getBoundingClientRect().toJSON()}));return {width:r.width,left:r.left,right:r.right,children,overflow:document.documentElement.scrollWidth,remaining:r.width-children.reduce((s,c)=>s+c.width,0)-parseFloat(getComputedStyle(el).columnGap)*(el.children.length-1)-[...el.children].filter(e=>e.id!=='newEventBtn').reduce((sum,e)=>sum+parseFloat(getComputedStyle(e).marginLeft)+parseFloat(getComputedStyle(e).marginRight),0)}});
  console.log('TOOLBAR',width,JSON.stringify(geometry));
  expect(geometry.overflow).toBe(width);for(const c of geometry.children){if(width<=760&&c.name==='newEventBtn')continue; /* 8-9e-2: 폰은 하단 탭 위 동그란 [+] */expect(c.left).toBeGreaterThanOrEqual(geometry.left-.5);expect(c.right).toBeLessThanOrEqual(geometry.right+.5);expect(c.height).toBeLessThanOrEqual(46)}
  const targets=await toolbar.locator('button:visible').evaluateAll(bs=>bs.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),p=getComputedStyle(el,'::after'),active=p.content!=='none';const left=active?r.left+parseFloat(s.borderLeftWidth)+parseFloat(p.left):r.left,top=active?r.top+parseFloat(s.borderTopWidth)+parseFloat(p.top):r.top,w=active?parseFloat(p.width):r.width,h=active?parseFloat(p.height):r.height;return {name:el.id||el.dataset.calendarView,left,top,w,h,hits:[[left+1,top+h/2],[left+w-1,top+h/2],[left+w/2,top+1],[left+w/2,top+h-1]].map(([x,y])=>document.elementFromPoint(x,y)?.closest('button')===el)}}));
  for(const target of targets){expect(target.w,target.name).toBeGreaterThanOrEqual(44);expect(target.h,target.name).toBeGreaterThanOrEqual(44);expect(target.hits,target.name).toEqual([true,true,true,true])}
  expect(await toolbar.evaluate(el=>el.getBoundingClientRect().height)).toBe(48);/* UI-버튼전수조사: 머리줄 버튼이 32px이 되어 줄도 32+위아래 8px */
  const iconShapes=await toolbar.locator('.calendar-view-switch button:visible svg path').evaluateAll(ps=>ps.map(p=>({width:p.getBBox().width,height:p.getBBox().height,verticals:(p.getAttribute('d').match(/v10/g)||[]).length})));
  expect(iconShapes[0]).toMatchObject({width:16,height:12});
  if(width>=761){expect(iconShapes[1]).toEqual({width:21,height:10,verticals:7});expect(iconShapes[2].height).toBeGreaterThan(iconShapes[1].height)}else{expect(iconShapes).toHaveLength(2);expect(iconShapes[1].height).toBeGreaterThan(12)}
  const appearance=await toolbar.evaluate(el=>{const group=el.querySelector('.calendar-view-switch'),gs=getComputedStyle(group),divider=el.querySelector('.calendar-toolbar-divider'),ds=getComputedStyle(divider),ts=getComputedStyle(el);return {padding:[ts.paddingTop,ts.paddingBottom],group:{outline:gs.outlineWidth,style:gs.outlineStyle,color:gs.outlineColor,height:group.getBoundingClientRect().height},divider:{width:divider.getBoundingClientRect().width,height:divider.getBoundingClientRect().height,color:ds.borderLeftColor},buttons:[...el.querySelectorAll('button:not([hidden])')].map(b=>({height:b.getBoundingClientRect().height,border:getComputedStyle(b).borderTopWidth,seg:b.classList.contains('ds-seg-btn')})),icons:[...group.querySelectorAll('button:not([hidden]) svg')].map(s=>({width:s.getBoundingClientRect().width,stroke:getComputedStyle(s).strokeWidth})),border:getComputedStyle(document.documentElement).getPropertyValue('--kptu-border').trim()}});
  expect(appearance.padding).toEqual(['8px','8px']);expect(appearance.group).toMatchObject({style:'none',height:44}); // VIEW-탭거르기통일: 묶음 자체는 테두리(outline) 없음, 보이는 32px + 위아래 누르는 범위 여백 6px
  expect(appearance.divider.width).toBe(1);expect(appearance.divider.height).toBe(20);
  for(const b of appearance.buttons)if(!(width<=760&&b.height===44)&&!b.seg)expect(b.height).toBe(32); // UI-버튼전수조사: 머리줄 버튼은 모두 보이는 32px(누르는 범위 44px); // LOOK-다섯가지 ④: 폰의 떠 있는 [+]는 44pxfor(const icon of appearance.icons)expect(icon).toEqual({width:16,stroke:'1.7px'});
  // UI-PC다듬기묶음: PC(≥1024)의 [+ 일정 등록]은 같은 줄 [오늘]·보기 전환과 같은 높이·글자 크기·위쪽 위치(누르는 범위 44px은 위 targets), 중간 폭(761~1023)은 46px 그대로.
  const sameRow=await toolbar.evaluate(el=>{const h=id=>el.querySelector(id).getBoundingClientRect(),add=el.querySelector('#newEventBtn'),today=el.querySelector('#calendarTodayBtn'),group=el.querySelector('.calendar-view-switch');return {add:add.getBoundingClientRect().height,today:today.getBoundingClientRect().height,group:group.getBoundingClientRect().height-12,addTop:add.getBoundingClientRect().top,todayTop:today.getBoundingClientRect().top,addFont:getComputedStyle(add).fontSize,todayFont:getComputedStyle(today).fontSize}});
  if(width>=761){expect(sameRow.add).toBe(sameRow.today);expect(sameRow.add).toBe(sameRow.group);expect(Math.abs(sameRow.addTop-sameRow.todayTop)).toBeLessThanOrEqual(.5);expect(sameRow.addFont).toBe(sameRow.todayFont)}
  else if(width>=761)expect(sameRow.add).toBe(32);/* UI-버튼전수조사 */
  for(const b of await toolbar.locator('.calendar-view-switch button').all())await expect(b).toHaveCSS('border-top-width','0px');
  for(const id of ['prevMonthBtn','nextMonthBtn']){await expect(page.locator('#'+id)).toHaveCSS('border-top-width','0px');await expect(page.locator('#'+id)).toHaveCSS('background-color','rgba(0, 0, 0, 0)')}
  for(let i=0;i<targets.length;i++)for(let j=i+1;j<targets.length;j++){const a=targets[i],b=targets[j];expect(Math.min(a.left+a.w,b.left+b.w)-Math.max(a.left,b.left),a.name+'/'+b.name).toBeLessThanOrEqual(.5)}
  const buttonCenters=await toolbar.locator(width<=760?'button:visible:not(#newEventBtn)':'button:visible').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return r.top+r.height/2}));expect(Math.max(...buttonCenters)-Math.min(...buttonCenters)).toBeLessThan(1);
  await expect(page.locator('#monthTitle')).toHaveAccessibleName('2026년 10월');
  if(width<=760)await expect(page.locator('.calendar-title-compact')).toHaveText('10월');
  const old=await page.locator('#monthTitle').getAttribute('aria-label');await page.locator('#nextMonthBtn').click();await expect(page.locator('#monthTitle')).not.toHaveAttribute('aria-label',old);await page.locator('#prevMonthBtn').click();await expect(page.locator('#monthTitle')).toHaveAttribute('aria-label',old);await page.locator('#calendarTodayBtn').click();await expect(page.locator('#monthTitle')).toHaveAttribute('aria-label',old);
  await page.locator('#newEventBtn').click();await expect(page.locator('#eventModal')).toBeVisible();
});
for(const view of ['month','list'])test(`compact ${view} title stacks another year without widening`,async({page})=>{
  await page.setViewportSize({width:360,height:844});await openEmphasisFixture(page,{view:'default'});await page.locator(`[data-calendar-view="${view}"]`).click();
  const compact=page.locator('.calendar-title-compact');await expect(compact).toHaveText('10월');
  for(let i=0;i<(view==='month'?12:view==='week'?52:26);i++)await page.locator('#nextMonthBtn').click();
  await expect(compact.locator('.calendar-title-year')).toHaveText('2027');await expect(compact.locator('.calendar-title-year')).toHaveCSS('font-size','12px');
  await expect(page.locator('#monthTitle')).toHaveAccessibleName(/2027년/);
  const g=await compact.evaluate(el=>({width:el.getBoundingClientRect().width,month:el.querySelector('.calendar-title-month').getBoundingClientRect().width,year:el.querySelector('.calendar-title-year').getBoundingClientRect().toJSON(),monthRect:el.querySelector('.calendar-title-month').getBoundingClientRect().toJSON()}));expect(g.width).toBeCloseTo(g.month,1);expect(g.year.bottom).toBeLessThanOrEqual(g.monthRect.top+.5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
});
