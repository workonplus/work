import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
// 자동 기록 백업이 멈춘 것을 맨 위 알림 줄 한 줄로(app/record-backup.js stoppedLine). 서버는 모두 흉내 내고 값은 가짜다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const NOW=Date.parse('2026-10-06T01:00:00Z'),ago=d=>new Date(NOW-d*86400000).toISOString(); // openHome의 시계
const line=page=>page.locator('#noticeBar [data-notice="record-backup-stopped"]');
const status=over=>({ok:true,connected:true,last_at:ago(15),last_count:3,folder_url:null,folder_name:null,folder_error:null,keep_weeks:4,kinds:[{key:'notes',label:'노트',note:null,count:3,default:true}],...over});

// 앱이 여는 2분을 기다리지 않고 같은 모듈의 자동 백업을 바로 돌린다.
async function open(page,{auto=true,statusReply={json:status()},runReply={status:502,json:{error:'DRIVE_UPLOAD_FAILED'}},width=1280}={}){
  await page.setViewportSize({width,height:844});
  await installViewPrefsServer(page,{record_backup:{auto,intro:true}});
  await openHome(page);
  const calls=[];
  await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/record-backup',route=>{
    const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204});
    const action=new URL(req.url()).searchParams.get('action');calls.push(action);
    return route.fulfill(action==='run'?runReply:statusReply);
  });
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  expect(calls,'첫 화면은 백업 상태를 읽지 않는다').toEqual([]);
  await page.evaluate(async()=>{
    const src=performance.getEntriesByType('resource').map(r=>r.name).find(n=>/\/record-backup\.js/.test(n));
    (await import(src||new URL('./record-backup.js',document.baseURI).href)).startRecordBackup({delay:0});
    await new Promise(done=>setTimeout(done)); // 자동 백업의 0초 차례 뒤 — 켠 사람이면 상태 읽기가 이미 나갔다
  });
  return calls;
}

for(const width of [412,1280])test(`15일째 안 되면 한 줄, [보기]는 내 기록 백업으로 (${width}px)`,async({page})=>{
  const calls=await open(page,{width});
  await expect(line(page)).toBeVisible();
  await expect(line(page).getByRole('status')).toHaveText('자동 백업이 15일째 안 됐어요');
  const g=await page.evaluate(()=>({h:document.getElementById('noticeBar').getBoundingClientRect().height,wide:document.documentElement.scrollWidth>innerWidth}));
  expect(g.h).toBeLessThanOrEqual(34);expect(g.wide).toBe(false);
  expect(calls).toEqual(['status','run']);
  if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/backup-${width}.png`});
  await line(page).getByRole('button',{name:'보기'}).click();
  await expect(page.locator('#psBackupPanel')).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

test('13일이면 이번에 안 됐어도 조용하다',async({page})=>{
  const ran=page.waitForResponse(res=>/record-backup\?action=run/.test(res.url())&&res.request().method()==='POST').then(res=>res.finished());
  const calls=await open(page,{statusReply:{json:status({last_at:ago(13)})}});
  await ran;
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))); // 거절 답을 받은 화면이 그릴 틈
  expect(calls).toEqual(['status','run']);
  await expect(line(page)).toHaveCount(0);
});

test('자동 백업을 끈 사람은 읽지도 알리지도 않는다',async({page})=>{
  const calls=await open(page,{auto:false});
  expect(calls).toEqual([]);
  await expect(line(page)).toHaveCount(0);
});

test('드라이브 연결이 끊기면 날짜 없이 바로 [다시 연결], ✕로 닫힌다',async({page})=>{
  await open(page,{width:412,statusReply:{status:409,json:{error:'DRIVE_AUTH_EXPIRED'}}});
  await expect(line(page).getByRole('status')).toHaveText('구글 드라이브 연결이 끊겨 자동 백업이 멈췄어요');
  await expect(line(page).getByRole('button',{name:'다시 연결'})).toBeVisible();
  // 글꼴에 따라 두 줄이 될 수 있다(다른 알림 줄과 같음). 잘리거나 옆으로 넘치지만 않으면 된다.
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  expect(await line(page).getByRole('status').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/backup-link-412.png`});
  // [다시 연결]은 드라이브 연결 시작을 부른다. 못 받으면 줄은 남고 까닭이 보인다.
  const starts=[];
  await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/public-policy-drive',route=>{
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204});
    starts.push(route.request().postDataJSON().action);return route.fulfill({status:403,json:{error:'시험'}});
  });
  await line(page).getByRole('button',{name:'다시 연결'}).click();
  await expect(line(page).getByRole('status')).toHaveText('드라이브 연결을 시작하지 못했어요. 잠시 뒤 다시 해 주세요');
  expect(starts).toEqual(['drive-start']);
  await line(page).getByRole('button',{name:'닫기'}).click();
  await expect(line(page)).toHaveCount(0);
});

test('이번 자동 백업이 되면 멈춤 줄은 없다',async({page})=>{
  await open(page,{runReply:{json:{ok:true,date:'2026-10-06',count:3,root_name:'복둥닷컴 백업',folder_url:'https://drive.google.com/drive/folders/fakefolder0001',root_url:'https://drive.google.com/drive/folders/fakefolder0000'}}});
  await expect(page.locator('#noticeBar [data-notice="record-backup-done"]')).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

// 요청 4954: 앞선 자동 백업이 실패로 끝났으면 사흘은 앱을 켜도 다시 하지 않는다(한 번에 모든 기록을 읽는다). 14일 넘게 안 된 것은 그대로 알린다.
test('실패한 뒤 사흘은 켤 때마다 다시 하지 않는다',async({page})=>{
  const calls=await open(page,{statusReply:{json:status({tried_at:ago(1)})}});
  await expect(line(page).getByRole('status')).toHaveText('자동 백업이 15일째 안 됐어요');
  expect(calls).toEqual(['status']);
});
test('사흘이 지나면 다시 한다',async({page})=>{
  const calls=await open(page,{statusReply:{json:status({tried_at:ago(4)})}});
  await expect.poll(()=>calls).toEqual(['status','run']);
});
