// 일정 창: 자세한 값을 읽어 오는 동안 사용자가 만진 칸을 읽어 온 값이 덮지 않는다. 만지지 않은 칸은 읽어 온 값으로 맞춘다. 합성 자료만.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {openPicker,pressNamesAndSave,chosenKeys} from './helpers/area-org-picker.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 달력이 아는 값(목록)과 읽어 오는 값(자세한 값)이 다르다: 장소·메모·시간이 다른 곳에서 바뀐 일정.
const DETAIL={id:'event',title:'읽어 온 제목',start:'2026-10-06T13:00:00+09:00',end:'2026-10-06T14:00:00+09:00',allDay:false,calendarId:'c',recurring:false,organizationIds:[],location:'읽어 온 장소',description:'읽어 온 메모',color:null,colorId:null};
test.use({timezoneId:'Asia/Seoul',viewport:{width:412,height:915}});

async function open(page,detail=DETAIL){
  const s={writes:[],reads:0,release:null,detail};s.gate=new Promise(r=>{s.release=r});
  await openHome(page,{query:'?view=calendar'});
  await page.route(SB+'/functions/v1/google-calendar**',async route=>{
    const req=route.request(),action=new URL(req.url()).searchParams.get('action');
    if(action==='event'){s.reads++;await s.gate;return route.fulfill({json:{event:s.detail}})}
    if(req.method()==='POST'){const b=req.postDataJSON();s.writes.push(b);return route.fulfill({json:{ok:true,event:{...s.detail,title:b.title,location:b.location,description:b.memo,organizationIds:b.organization_ids||[]}}})}
    return route.fallback();
  });
  await page.waitForFunction(()=>window.__KPTU_RELOAD_SUBORGANIZATIONS__&&window.KPTUCalendarPlus);
  await expect(page.locator('[data-google-event="event"]').first()).toBeVisible();
  // 목록이 가진 사본에 반복 여부가 없으면 창이 자세한 값을 읽는다(저장본·묶음 일정과 같은 길).
  await page.evaluate(()=>{for(const e of window.__KPTU_GOOGLE_EVENTS__)if(e.id==='event')delete e.recurring});
  await page.locator('[data-google-event="event"]').first().click();
  await expect(page.locator('#ciGoogleModal')).toBeVisible();await expect.poll(()=>s.reads).toBe(1);
  await expect(page.locator('#ciGoogleSave')).toBeDisabled();
  return s;
}
const f=(page,id)=>page.locator('#ciGoogle'+id);
const ready=async(page,s)=>{s.release();await expect(f(page,'Save')).toBeEnabled()};

test('제목만 만졌으면 제목은 그대로, 나머지 칸은 읽어 온 값 — 저장도 그 값으로, 닫으려 하면 묻는다',async({page})=>{
  const s=await open(page);
  await expect(f(page,'Title')).toHaveValue('오전 일정'); // 달력이 아는 값이 바로 보인다
  await f(page,'Title').fill('내가 쓴 제목');await ready(page,s);
  await expect(f(page,'Title')).toHaveValue('내가 쓴 제목');
  await expect(f(page,'Location')).toHaveValue('읽어 온 장소');await expect(f(page,'Memo')).toHaveValue('읽어 온 메모');
  await expect(f(page,'StartTime')).toHaveValue('13:00');await expect(f(page,'EndTime')).toHaveValue('14:00');
  await f(page,'Close').click();await expect(page.getByText('쓰던 내용을 저장하지 않고 닫을까요?')).toBeVisible();
  await page.getByRole('button',{name:'계속 쓰기'}).click();
  await f(page,'Save').click();await expect(page.locator('#ciGoogleModal')).toBeHidden();
  expect(s.writes[0]).toMatchObject({title:'내가 쓴 제목',location:'읽어 온 장소',memo:'읽어 온 메모',start_iso:'2026-10-06T04:00:00.000Z',end_iso:'2026-10-06T05:00:00.000Z'});
});

test('장소·내용·날짜·시간·색·담당조직도 만진 것은 그대로, 제목은 읽어 온 값',async({page})=>{
  const s=await open(page);
  await f(page,'Location').fill('내 장소');await f(page,'Memo').fill('내 메모');
  await f(page,'StartDate').fill('2026-10-07');await f(page,'StartTime').fill('1500');await f(page,'EndTime').fill('1630');
  const color=page.locator('#ciGoogleColor [role="radio"][aria-checked="false"]').first(),hex=await color.getAttribute('data-color-hex');await color.click();
  const BOX='#soGoogleEditOrgChecks',orgs=async()=>(await chosenKeys(page,BOX)).filter(k=>k.startsWith('o:'));
  await openPicker(page,BOX,'org');const name=await page.locator('[data-sheet-value^="o:"]').first().innerText();await pressNamesAndSave(page,[name.trim()]);
  const picked=await orgs();expect(picked).toHaveLength(1);
  await ready(page,s);
  await expect(f(page,'Title')).toHaveValue('읽어 온 제목');
  await expect(f(page,'Location')).toHaveValue('내 장소');await expect(f(page,'Memo')).toHaveValue('내 메모');
  await expect(f(page,'StartDate')).toHaveValue('2026-10-07');await expect(f(page,'StartTime')).toHaveValue('15:00');await expect(f(page,'EndTime')).toHaveValue('16:30');
  expect(await orgs()).toEqual(picked);
  await f(page,'Save').click();await expect(page.locator('#ciGoogleModal')).toBeHidden();
  expect(s.writes[0]).toMatchObject({title:'읽어 온 제목',location:'내 장소',memo:'내 메모',color_hex:hex,start_iso:'2026-10-07T06:00:00.000Z',end_iso:'2026-10-07T07:30:00.000Z',organization_ids:picked.map(k=>k.slice(2))});
});

test('종일도 만졌으면 그대로',async({page})=>{
  const s=await open(page);await f(page,'AllDay').check();await ready(page,s);
  await expect(f(page,'AllDay')).toBeChecked();await expect(f(page,'StartTime')).toBeHidden();await expect(f(page,'Title')).toHaveValue('읽어 온 제목');
});

test('아무것도 만지지 않으면 모두 읽어 온 값이고, 묻지 않고 닫힌다',async({page})=>{
  const s=await open(page,{...DETAIL,description:'첫 줄\r\n둘째 줄'});await ready(page,s);
  await expect(f(page,'Title')).toHaveValue('읽어 온 제목');await expect(f(page,'Memo')).toHaveValue('첫 줄\n둘째 줄');
  await f(page,'Close').click();await expect(page.locator('#ciGoogleModal')).toBeHidden();
});

test('달력이 모르는 일정: 앞 일정의 값 없이 빈칸으로 열리고, 시작만 고치면 끝은 읽어 온 길이대로',async({page})=>{
  const s=await open(page);await ready(page,s);await f(page,'Close').click();await expect(page.locator('#ciGoogleModal')).toBeHidden();
  s.gate=new Promise(r=>{s.release=r});s.detail={...DETAIL,id:'far',title:'먼 일정',location:'',description:''};
  await page.evaluate(()=>window.KPTUCalendarEvents.open('far','c'));await expect.poll(()=>s.reads).toBe(2);
  await expect(f(page,'Title')).toHaveValue('');await expect(f(page,'Location')).toHaveValue('');
  await f(page,'StartDate').fill('2026-10-08');await f(page,'StartTime').fill('0900');
  await ready(page,s);
  await expect(f(page,'Title')).toHaveValue('먼 일정');await expect(f(page,'StartTime')).toHaveValue('09:00');
  await expect(f(page,'EndDate')).toHaveValue('2026-10-08');await expect(f(page,'EndTime')).toHaveValue('10:00');
});
