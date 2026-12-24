import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewPrefs,parsePrefs,applyChanges,validValue,THEMES} from '../app/view-prefs.js';

// SET-보기선택서버저장: 서버 저장소(프로필 view_prefs)·기기 값 옮기기·모아 쓰기·실패 시 기본값.
const OWNER='u1';
function env({server=null,status=0,legacy={},patchFail=false,oldCheck=false,refuse=null}={}){
  const calls=[];let row=server;const store=new Map(Object.entries(legacy));
  const rt={context:{read:()=>({user:{id:OWNER}})},ownerCache:{prefix:'kptu_owner_cache:'},
    api:async(path,opts={})=>{calls.push({path,method:opts.method||'GET',body:opts.body});
      if(status){const e=new Error('x');e.status=status;throw e}
      if((opts.method||'GET')==='PATCH'){if(refuse?.(opts.body.view_prefs)){const e=new Error('check');e.status=400;throw e}if(oldCheck&&!['olive','navy','terracotta','sand','mugwort','lavender','ink','rose','teal','mustard',undefined].includes(opts.body.view_prefs?.theme)){const e=new Error('check');e.status=400;throw e}if(patchFail){const e=new Error('x');e.status=500;throw e}row=opts.body.view_prefs;return [{user_id:OWNER}]}
      return [{view_prefs:row}]}};
  const timers=[];
  const api=createViewPrefs({runtime:()=>rt,storage:()=>({getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}),
    setTimer:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimer:id=>{if(timers[id-1])timers[id-1].fn=null},delay:1,retryDelay:2,loadTimeout:50,today:()=>'2026-10-23'}); // FORGET(4686): 보낼 때 지난 하루 숨김 날짜를 버리므로 시험 날짜를 고정
  const fire=async()=>{for(const t of timers.splice(0)){if(t.fn&&t.ms<50)await t.fn()}};
  return {api,calls,store,fire,get row(){return row}};
}
test('parse keeps valid keys only and drops bad ones one by one',()=>{
  assert.deepEqual(parsePrefs(null),{});assert.deepEqual(parsePrefs([]),{});
  assert.deepEqual(parsePrefs({theme:'navy',calendar_view:'day',extra:1,nav_collapsed:'1',split_ratio:{tasks:0.4,projects:2,x:0.3}}),{theme:'navy',split_ratio:{tasks:0.4}});
  assert.ok(validValue('note_folder','f:자료')&&validValue('note_folder','all')&&!validValue('note_folder','f:')&&!validValue('note_folder','f:'+'가'.repeat(21)));
  assert.ok(validValue('collect_hidden_on','2026-10-23')&&!validValue('collect_hidden_on','오늘'));
  assert.deepEqual(applyChanges({split_ratio:{tasks:0.4}},{'split_ratio.tasks':null,theme:'ink'}),{theme:'ink'});
});
test('reads the server value; a missing column or failure means defaults and keeps device values',async()=>{
  const a=env({server:{theme:'navy',split_ratio:{team:0.5}}});assert.equal(await a.api.load(),'ok');
  assert.equal(a.api.get('theme'),'navy');assert.equal(a.api.getSplit('team'),0.5);assert.equal(a.api.get('calendar_view'),undefined);
  for(const status of [400,500]){const b=env({status,legacy:{'kptu-theme':'ink'}});await b.api.load();
    assert.equal(b.api.status(),status===400?'pending':'error');assert.equal(b.api.get('theme'),undefined);assert.equal(b.store.get('kptu-theme'),'ink');assert.equal(b.calls.filter(c=>c.method==='PATCH').length,0)}
});
test('device values move once to the server, then are removed; the server wins when it has a value',async()=>{
  const e=env({server:{calendar_view:'list'},legacy:{'kptu-theme':'teal','kptu-calendar-view':'month','kptu-nav-collapsed':'1','kptu-split-ratio:tasks':'0.4','kptu-split-ratio:projects':'7','kptu_owner_cache:note-folder-v1:u1':'f:자료','kptu_owner_cache:collect-alert-hidden-v1:u1':'2026-10-23','kptu-home-quick-mode':'basket'}});
  await e.api.load();
  assert.equal(e.api.get('theme'),'teal');assert.equal(e.api.get('calendar_view'),'list');
  assert.equal(e.store.has('kptu-calendar-view'),false,'server value wins and device value is removed');
  assert.equal(e.store.has('kptu-home-quick-mode'),false,'unusable device value removed');assert.equal(e.store.has('kptu-split-ratio:projects'),false);
  assert.equal(e.store.get('kptu-theme'),'teal','kept until the server has it');
  await e.fire();await e.api.flush();
  assert.deepEqual(e.row,{calendar_view:'list',theme:'teal',nav_collapsed:true,split_ratio:{tasks:0.4},note_folder:'f:자료',collect_hidden_on:'2026-10-23'});
  assert.deepEqual([...e.store.keys()],[],'every moved key removed after the write');
  assert.equal(e.calls.filter(c=>c.method==='PATCH').length,1);
});
test('quick changes make one write that merges with the latest server value',async()=>{
  const e=env({server:{theme:'olive'}});await e.api.load();
  e.api.set('calendar_view','week');e.api.set('calendar_view','month');e.api.setSplit('tasks',0.3);e.api.set('nav_collapsed',true);
  assert.equal(e.calls.filter(c=>c.method==='PATCH').length,0);
  await e.fire();await e.api.flush();
  assert.equal(e.calls.filter(c=>c.method==='PATCH').length,1);
  assert.deepEqual(e.row,{theme:'olive',calendar_view:'month',split_ratio:{tasks:0.3},nav_collapsed:true});
  assert.equal(e.api.set('theme','dark'),false);assert.equal(e.api.setSplit('meetings',0.3),false);assert.equal(e.api.setSplit('tasks',1),false);
  e.api.setSplit('tasks',null);e.api.set('nav_collapsed',null);await e.api.flush();
  assert.deepEqual(e.row,{theme:'olive',calendar_view:'month'});
});
test('a failed write keeps the screen value and tries again once',async()=>{
  const e=env({patchFail:true});await e.api.load();e.api.set('theme','navy');
  await e.api.flush();assert.equal(e.api.get('theme'),'navy');assert.equal(e.row,null);
});
test('계속 실패하면 한 번만 다시 보내고 멈춘다(쉬지 않고 되풀이하지 않음), 다음 변경 때 함께 간다',async()=>{
  const e=env({patchFail:true}),go=async()=>{await e.fire();await new Promise(r=>setImmediate(r))}; // 예약된 보내기가 끝날 때까지
  await e.api.load();e.calls.length=0;e.api.set('theme','navy');
  await go();assert.equal(e.calls.length,2,'첫 번째: 읽기 1 + 쓰기 1');
  await go();assert.equal(e.calls.length,4,'한 번 더 보내고 멈춤');
  await go();assert.equal(e.calls.length,4,'더 부르지 않음');
  e.api.set('calendar_view','week');await go();assert.equal(e.calls.at(-1).body.view_prefs.theme,'navy','남겨 둔 변경이 함께 감');
});
test('leaving the page sends pending changes at once on top of the last known server value',async()=>{
  const e=env({server:{theme:'olive'}});await e.api.load();
  e.api.set('calendar_view','month');
  await e.api.flushHidden();
  assert.deepEqual(e.row,{theme:'olive',calendar_view:'month'});
  assert.equal(e.calls.filter(c=>c.method==='PATCH').length,1);
  await e.api.flush();assert.equal(e.calls.filter(c=>c.method==='PATCH').length,1,'nothing left to send');
});

// UI-화면색10·재정리: 허용 목록은 THEMES 한 곳, 서버 검사가 새 색을 거절하면(DB 적용 전) 그 칸만 되돌리고 알린다.
// THEME-흙빛·탭색(사용자 2026-11-30): 아홉 가지(오트밀·올리브·카키·국방색·베이지·세이지·모카·남색·먹·청록), 라벤더·하늘·민트·코랄·레몬·빨강은 뺐다.
test('all nine colors are accepted, anything else is not',()=>{
  assert.equal(THEMES.length,9);assert.equal(new Set(THEMES).size,9);
  for(const t of THEMES){assert.ok(validValue('theme',t),t);assert.deepEqual(parsePrefs({theme:t}),{theme:t})}
  for(const t of ['dark','Olive','','red ',null,5,['red']])assert.equal(validValue('theme',t),false,String(t));
});
test('colors taken out in the refresh are not allowed; a server value with one shows the default and the other fields are kept',()=>{
  assert.deepEqual([...THEMES],['olive','khaki','army','beige','sage','mocha','navy','ink','teal']);
  for(const t of ['terracotta','sand','mugwort','rose','mustard','lavender','sky','mint','coral','lemon','red']){assert.equal(validValue('theme',t),false,t);assert.deepEqual(parsePrefs({theme:t,calendar_view:'month'}),{calendar_view:'month'},t)}
});
test('a saved removed color does not come back when another field is saved',async()=>{
  for(const old of ['lavender','sky','mint','coral','lemon','red']){
    const r=env({server:{theme:old,pick_tone:'mint',nav_collapsed:true}});await r.api.load();
    assert.equal(r.api.get('theme'),undefined,old+' shows the default color');assert.equal(r.api.get('pick_tone'),undefined,'retired tone shows the default gray');
    r.api.set('calendar_view','week');await r.api.flush();
    assert.deepEqual(r.row,{nav_collapsed:true,calendar_view:'week'},old+' is replaced on the next save');
  }
  const e=env({server:{theme:'rose',nav_collapsed:true}});await e.api.load();
  assert.equal(e.api.get('theme'),undefined,'default color');
  e.api.set('calendar_view','week');await e.api.flush();
  assert.deepEqual(e.row,{nav_collapsed:true,calendar_view:'week'},'the removed value is not written back');
});
test('a color the server check refuses goes back to the old value and is announced; other changes are kept',async()=>{
  const heard=[];const had=globalThis.window;
  globalThis.window={dispatchEvent:event=>{heard.push([event.type,event.detail]);return true}};
  try{
    const e=env({server:{theme:'navy'},oldCheck:true});await e.api.load();heard.length=0;
    e.api.set('theme','khaki',{rejectable:true});e.api.set('nav_collapsed',true);
    assert.equal(e.api.get('theme'),'khaki','the screen shows the new color first');
    await e.api.flush();
    assert.equal(e.api.get('theme'),'navy','back to the value the server knows');
    assert.deepEqual(heard.find(h=>h[0]==='kptu:view-prefs-rejected')?.[1],{paths:['theme']});
    assert.deepEqual(e.row,{theme:'navy',nav_collapsed:true},'the other change was still saved');
    assert.equal(e.api.status(),'ok','later saves still work');
    e.api.set('theme','ink',{rejectable:true});await e.api.flush();
    assert.equal(e.api.get('theme'),'ink');assert.deepEqual(e.row,{theme:'ink',nav_collapsed:true});
    // 앱 점검 03: 거절 알림을 따로 청하지 않은 칸이 거절돼도 그 칸만 되돌리고, 함께 보낸 칸과 그 뒤에 바꾼 칸은 저장된다(전에는 그 접속의 뒤 변경까지 말없이 멈췄다).
    heard.length=0;const q=env({server:{},oldCheck:true});await q.api.load();
    q.api.set('theme','mocha');q.api.set('nav_collapsed',true);await q.api.flush();
    assert.equal(q.api.get('theme'),undefined);assert.equal(q.api.status(),'ok');assert.deepEqual(heard.find(h=>h[0]==='kptu:view-prefs-rejected')?.[1],{paths:['theme']});assert.deepEqual(q.row,{nav_collapsed:true});
    q.api.set('calendar_view','week');await q.api.flush();assert.deepEqual(q.row,{nav_collapsed:true,calendar_view:'week'});
  }finally{if(had===undefined)delete globalThis.window;else globalThis.window=had}
});
test('a newer choice made while the refusal was on its way is not undone',async()=>{
  const heard=[];const had=globalThis.window;
  globalThis.window={dispatchEvent:event=>{heard.push(event.type);return true}};
  try{
    const e=env({server:{theme:'navy'},oldCheck:true});await e.api.load();heard.length=0;
    e.api.set('theme','khaki',{rejectable:true});
    const sending=e.api.flush();
    e.api.set('theme','ink',{rejectable:true});
    await sending;await e.api.flush();
    assert.equal(e.api.get('theme'),'ink');assert.equal(heard.includes('kptu:view-prefs-rejected'),false);
    assert.equal(e.row.theme,'ink');
  }finally{if(had===undefined)delete globalThis.window;else globalThis.window=had}
});

// UI-작은결정묶음 ④: 칸 폭은 화면마다 따로(텔레그램·통화·참고 묶음·사업 보고 3단도 자기 이름). 옛 기기 키는 원래 네 화면만 옮긴다.
test('split ratio accepts every screen name of its own and moves only the original device keys',async()=>{
  assert.deepEqual(parsePrefs({split_ratio:{telegram:0.3,calls:0.35,refs:0.4,reports3:0.350571,chat:0.2}}),{split_ratio:{telegram:0.3,calls:0.35,refs:0.4,reports3:0.350571}});
  assert.equal(validValue('split_ratio',{telegram:0.3}),true);assert.equal(validValue('split_ratio',{telegram:1}),false);
  const e=env({server:{},legacy:{'kptu-split-ratio:telegram':'0.3','kptu-split-ratio:tasks':'0.4'}});
  assert.equal(await e.api.load(),'ok');assert.equal(e.api.getSplit('tasks'),0.4);assert.equal(e.api.getSplit('telegram'),undefined);
  assert.equal(e.api.setSplit('calls',0.45),true);assert.equal(e.api.getSplit('calls'),0.45);
});

// UI-칸폭끌기전수: 사진 폴더·아스날·노트 폴더·노트 보드도 자기 이름. DB가 새 이름을 아직 모르면(400) 그 칸 폭만 되돌리고 다른 칸은 저장한다.
test('the four new split screens are accepted, and a server that does not know them yet only drops that width',async()=>{
  for(const name of ['photos','arsenal','notes','noteboard'])assert.equal(validValue('split_ratio',{[name]:0.3}),true,name);
  // S55-11 LIB-두칸보기: library는 이제 자기 이름(migration 20261109193000). 모르는 이름은 여전히 거절.
  assert.equal(validValue('split_ratio',{library:0.3}),true);assert.equal(validValue('split_ratio',{nowhere:0.3}),false);
  const heard=[];const had=globalThis.window;
  globalThis.window={dispatchEvent:event=>{heard.push([event.type,event.detail]);return true}};
  try{
    const NEW=['photos','arsenal','notes','noteboard'];
    const e=env({server:{split_ratio:{tasks:0.4}},refuse:v=>NEW.some(n=>v?.split_ratio&&n in v.split_ratio)});await e.api.load();heard.length=0;
    assert.equal(e.api.setSplit('photos',0.3),true);e.api.set('nav_collapsed',true);
    assert.equal(e.api.getSplit('photos'),0.3,'the screen keeps the dragged width first');
    await e.api.flush();
    assert.equal(e.api.getSplit('photos'),undefined,'back to the default width');
    assert.deepEqual(heard.find(h=>h[0]==='kptu:view-prefs-rejected')?.[1],{paths:['split_ratio.photos']});
    assert.deepEqual(e.row,{split_ratio:{tasks:0.4},nav_collapsed:true},'the other change and old widths were still saved');
    assert.equal(e.api.status(),'ok','later saves still work');
    e.api.setSplit('tasks',0.35);await e.api.flush();assert.deepEqual(e.row.split_ratio,{tasks:0.35});
    const ok=env({server:{}});await ok.api.load();
    for(const name of NEW)ok.api.setSplit(name,0.25);await ok.api.flush();
    assert.deepEqual(ok.row,{split_ratio:{photos:0.25,arsenal:0.25,notes:0.25,noteboard:0.25}});
  }finally{if(had===undefined)delete globalThis.window;else globalThis.window=had}
});

// S49-4 FILES-칸폭: split_ratio.files(폴더 나무 | 목록)와 col_widths(표 칸 폭 px, 화면별)를 서버에만 기억한다.
test('files split ratio and col_widths: shape, merge by screen, and a server that does not know them yet only drops that width', async()=>{
  assert.equal(validValue('split_ratio',{files:0.25}),true);
  assert.equal(validValue('col_widths',{files:{day:132,path:180}}),true);
  for(const bad of [{files:{day:39}},{files:{day:801}},{files:{Day:100}},{files:{day:'100'}},{files:{}},{Files:{day:100}},{files:[100]},[],'x'])assert.equal(validValue('col_widths',bad),false,JSON.stringify(bad));
  assert.deepEqual(parsePrefs({col_widths:{files:{day:132,bad:5},other:'x'}}),{col_widths:{files:{day:132}}},'a bad column is dropped, the others are kept');
  assert.deepEqual(applyChanges({col_widths:{files:{day:100}}},{'col_widths.files':{day:120,kind:90}}),{col_widths:{files:{day:120,kind:90}}});
  assert.deepEqual(applyChanges({col_widths:{files:{day:100}}},{'col_widths.files':null}),{});
  const heard=[];const had=globalThis.window;
  globalThis.window={dispatchEvent:event=>{heard.push([event.type,event.detail]);return true}};
  try{
    const ok=env({server:{}});await ok.api.load();
    assert.equal(ok.api.setCols('files',{day:140}),true);assert.equal(ok.api.setCols('files',{day:5}),false,'out of range is refused before sending');
    ok.api.setSplit('files',0.3);await ok.api.flush();
    assert.deepEqual(ok.row,{split_ratio:{files:0.3},col_widths:{files:{day:140}}});
    assert.deepEqual(ok.api.getCols('files'),{day:140});
    const old=env({server:{nav_collapsed:false},refuse:v=>!!v?.col_widths});await old.api.load();heard.length=0;
    old.api.setCols('files',{day:140});old.api.set('nav_collapsed',true);await old.api.flush();
    assert.equal(old.api.getCols('files'),undefined,'back to the default widths');
    assert.deepEqual(old.row,{nav_collapsed:true},'the other change was still saved');
  }finally{if(had===undefined)delete globalThis.window;else globalThis.window=had}
});
// 앱 점검 06 다(이슈 #4488): 앱 시작 때 loader-v2.js가 읽은 내 프로필 줄을 넘겨받으면 같은 줄을 다시 읽지 않는다.
test('시작 때 넘겨받은 프로필 줄이 있으면 다시 읽지 않고, 없거나 못 쓰는 줄이면 전처럼 스스로 읽는다',async()=>{
  const hand=row=>{globalThis.window={__KPTU_BOOT_PROFILE__:{userId:OWNER,row:Promise.resolve(row)}}};
  try{
    hand({custom_words:null,view_prefs:{theme:'ink'}});
    const a=env({server:{theme:'navy'}});assert.equal(await a.api.load(),'ok');
    assert.equal(a.api.get('theme'),'ink','넘겨받은 값');assert.equal(a.calls.length,0,'읽기 0번');
    // 고칠 때는 전처럼 서버 값을 새로 읽고 보낸다(넘겨받은 줄은 첫 읽기 한 번만 쓴다).
    a.api.set('calendar_view','list');await a.fire();await a.api.flush();
    assert.deepEqual(a.calls.map(c=>c.method),['GET','PATCH']);
    // view_prefs 칸이 없는 줄(칸이 아직 없는 서버에서 custom_words만 다시 읽은 줄)·못 읽음(null)·다른 사람 것이면 스스로 읽는다.
    for(const row of [{custom_words:null},null]){hand(row);const b=env({server:{theme:'navy'}});assert.equal(await b.api.load(),'ok');assert.equal(b.api.get('theme'),'navy');assert.equal(b.calls.filter(c=>c.method==='GET').length,1)}
    globalThis.window={__KPTU_BOOT_PROFILE__:{userId:'other',row:Promise.resolve({view_prefs:{theme:'ink'}})}};
    const c=env({server:{theme:'navy'}});await c.api.load();assert.equal(c.api.get('theme'),'navy');assert.equal(c.calls.length,1);
    // 넘겨받기가 실패한 뒤의 읽기 실패는 전과 같은 상태(기본값으로 연다).
    hand(null);const d=env({status:500});await d.api.load();assert.equal(d.api.status(),'error');
    // 넘겨받은 줄은 한 번만 쓴다.
    hand({view_prefs:{theme:'ink'}});const e1=env({server:{theme:'navy'}});await e1.api.load();const e2=env({server:{theme:'navy'}});await e2.api.load();
    assert.equal(e1.calls.length,0);assert.equal(e2.calls.length,1);
  }finally{delete globalThis.window}
});
