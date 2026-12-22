import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewPrefs,parsePrefs} from '../app/view-prefs.js';
import {compactPrefs,jsonbText,jsonbTextBytes,VIEW_PREFS_BYTES_MAX,RESURFACE_SEEN_DAYS} from '../app/view-prefs-size.mjs';
import {addMark,doneKey} from '../app/forget-upcoming-model.mjs';

// FORGET(요청 4686): 화면 기억 전체 크기 한도가 꽉 찬 사용자도 [알림 끄기]·[준비됨] 표시를 저장한다.
// 서버 흉내: DB 검사처럼 jsonb 글자 바이트가 한도를 넘으면 400(검사 위반).
const OWNER='u1',TODAY='2026-12-17';
function env({server,limit}){
  const calls=[];let row=server;
  const rt={context:{read:()=>({user:{id:OWNER}})},ownerCache:{prefix:'kptu_owner_cache:'},
    api:async(path,opts={})=>{calls.push({method:opts.method||'GET',body:opts.body});
      if((opts.method||'GET')==='PATCH'){const v=opts.body.view_prefs;if(v&&jsonbTextBytes(v)>limit){const e=new Error('check');e.status=400;throw e}row=v}
      return [{view_prefs:row}]}};
  const timers=[];
  const api=createViewPrefs({runtime:()=>rt,storage:()=>({getItem:()=>null,setItem:()=>{},removeItem:()=>{}}),today:()=>TODAY,
    setTimer:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimer:id=>{if(timers[id-1])timers[id-1].fn=null},delay:1,retryDelay:2,loadTimeout:50});
  return {api,calls,get row(){return row}};
}
const day=n=>new Date(Date.UTC(2026,11,17+n)).toISOString().slice(0,10);
const key=i=>String(i).padStart(8,'0').slice(-8).replace(/^0/,'a');
// 가짜 자료(실제 폴더·이름 아님): 폰 폴더 끄기·아는 폴더·지난 '다시 볼 밑줄' 본 기록·지난 표시가 쌓인 화면 기억.
function crowded(){
  return {theme:'ink',
    phone_folders_off:Array.from({length:49},(_,i)=>`DCIM/가상 폴더 ${String(i).padStart(2,'0')}/`),
    phone_folders_known:Array.from({length:120},(_,i)=>(0x10000000+i).toString(16)),
    resurface:{seen:Object.fromEntries(Array.from({length:15},(_,i)=>[day(-20+i),Array.from({length:5},(_,j)=>key(i*10+j))]))},
    collect_hidden_on:day(-2)};
}

test('jsonb text shape: comma and colon followed by one space, same escape as JSON',()=>{
  assert.equal(jsonbText({a:1,b:[1,'가'],c:{d:true,e:null}}),'{"a": 1, "b": [1, "가"], "c": {"d": true, "e": null}}');
  assert.equal(jsonbTextBytes({a:'가'}),'{"a": "가"}'.length+2);
});

test('compact drops only expired keys and keeps every setting',()=>{
  const v=crowded(),out=compactPrefs(v,TODAY);
  assert.equal(out.collect_hidden_on,undefined,'yesterday’s one-day hide is meaningless');
  assert.equal(compactPrefs({...v,upcoming_done:[doneKey('o','old-1',day(-3)),doneKey('d','old-2',day(-1))]},TODAY).upcoming_done,undefined,'past marks dropped (key removed when empty)');
  assert.deepEqual(compactPrefs({upcoming_done:[doneKey('o','old',day(-1)),doneKey('d','new',TODAY)]},TODAY).upcoming_done,[doneKey('d','new',TODAY)]);
  assert.deepEqual(Object.keys(out.resurface.seen).sort()[0],day(-RESURFACE_SEEN_DAYS),'seen days older than 14 days dropped');
  assert.deepEqual(out.phone_folders_off,v.phone_folders_off);assert.deepEqual(out.phone_folders_known,v.phone_folders_known);assert.equal(out.theme,'ink');
  assert.deepEqual(v,crowded(),'input untouched');
  assert.deepEqual(compactPrefs({upcoming_done:[doneKey('o','x',TODAY)],link_hidden_on:TODAY},TODAY),{upcoming_done:[doneKey('o','x',TODAY)],link_hidden_on:TODAY},'today stays');
  assert.deepEqual(compactPrefs(v,''),v,'no date known → nothing dropped');
});

test('over the limit, only record-type keys shrink, oldest first; settings never shrink',()=>{
  const v={theme:'ink',phone_folders_off:['DCIM/가상/'],resurface:{seen:{[day(-2)]:['aaaaaaaa'],[day(-1)]:['bbbbbbbb'],[TODAY]:['cccccccc']},skip:['dddddddd','eeeeeeee']},files_dest_recent:[{source:'gd',id:'gdFolder1',name:'새'},{source:'gd',id:'gdFolder2',name:'옛'}]};
  const full=jsonbTextBytes(v);
  const out=compactPrefs(v,TODAY,full-1);
  assert.deepEqual(Object.keys(out.resurface.seen),[day(-1),TODAY],'one oldest seen day dropped, nothing more');
  const tiny=compactPrefs(v,TODAY,10);
  assert.equal(tiny.resurface,undefined);assert.deepEqual(tiny.files_dest_recent,undefined);
  assert.equal(tiny.theme,'ink');assert.deepEqual(tiny.phone_folders_off,['DCIM/가상/'],'settings stay even when still over (the server refuses and the screen is told)');
});

test('the whole limit fits every key filled to its own cap with realistic lengths (why 16000)',()=>{
  const uuid=i=>`0a1b2c3d-4e5f-4a6b-8c7d-${String(i).padStart(12,'0')}`;
  const v={theme:'mocha',nav_collapsed:true,calendar_view:'week',home_quick_mode:'task',note_folder:'f:'+'가'.repeat(20),
    split_ratio:Object.fromEntries(['tasks','projects','team','reports','telegram','calls','refs','reports3','photos','arsenal','notes','noteboard','now','files','library','reading','brief','plants','wardrobe'].map(k=>[k,0.3333])),
    menu_layout:{bar:Array.from({length:6},(_,i)=>'menu'+i),rest:Array.from({length:24},(_,i)=>'menu-item-'+i)},home_cards:Array.from({length:24},(_,i)=>'card-name-'+i),home_off:Array.from({length:12},(_,i)=>'card-off-'+i),
    note_boards:Array.from({length:12},(_,i)=>({id:'b'+String(i).padStart(8,'0'),name:'가'.repeat(20)})),note_board_bg:Object.fromEntries(Array.from({length:12},(_,i)=>['b'+String(i).padStart(8,'0'),'sand'])),
    phone_folders_off:Array.from({length:80},(_,i)=>`DCIM/가상 폴더 이름 ${String(i).padStart(2,'0')}/`),phone_folders_known:Array.from({length:120},(_,i)=>(0x10000000+i).toString(16)),
    phone_folders_new:Array.from({length:20},(_,i)=>`Pictures/가상 새 폴더 ${i}/`),
    col_widths:Object.fromEntries(Array.from({length:12},(_,i)=>['screen_'+i,{name:240,day:90,size:80,kind:70,where:120}])),
    resurface:{seen:Object.fromEntries(Array.from({length:14},(_,i)=>[day(-i),Array.from({length:5},(_,j)=>key(i*10+j))])),skip:Array.from({length:30},(_,i)=>key(500+i))},
    upcoming_done:Array.from({length:20},(_,i)=>doneKey('o','e'+i,TODAY)),
    forget_seen:{at:'2026-12-21T01:02:03.456Z',keys:Array.from({length:20},(_,i)=>`ab12cd${String(i).padStart(2,'0')}:${TODAY}`)},
    files_pins:Array.from({length:12},(_,i)=>'gd:1FakeDriveFolderId_'+String(i).padStart(10,'0')),
    files_dest_recent:Array.from({length:3},(_,i)=>({source:'gd',id:'1FakeDriveFolderId_'+i,name:'가'.repeat(20)})),
    org_order:{groups:Array.from({length:12},(_,i)=>({name:'가상 묶음 '+i,orgs:Array.from({length:4},(_,j)=>'가상 조직 '+i+'-'+j)})),hidden:Array.from({length:40},(_,i)=>'가상 숨긴 조직 '+i)},
    note_open:{tree:Array.from({length:12},(_,i)=>uuid(i)),pane:Array.from({length:12},(_,i)=>uuid(100+i))},
    share_folder:uuid(999),category_roles:{weekly_team:'가상 보고›팀 판'}};
  const bytes=jsonbTextBytes(v);
  assert.ok(bytes<=VIEW_PREFS_BYTES_MAX,`every key at its cap = ${bytes} bytes must fit ${VIEW_PREFS_BYTES_MAX}`);
  assert.ok(bytes>4000,`the old 4000 limit was smaller than what the per-key caps allow (${bytes})`);
});

test('a crowded memory near the old 4000-byte limit still saves [알림 끄기], and it survives a reload',async()=>{
  const server=crowded();
  assert.ok(jsonbTextBytes(server)>3900&&jsonbTextBytes(server)<=4000,`fixture is near the old limit (${jsonbTextBytes(server)})`);
  const e=env({server,limit:4000});
  await e.api.load();
  e.api.set('upcoming_done',addMark(e.api.get('upcoming_done'),doneKey('o','evt-1',TODAY),TODAY),{rejectable:true});
  let refused=false;const on=()=>{refused=true};globalThis.addEventListener?.('kptu:view-prefs-rejected',on);
  await e.api.flush();
  globalThis.removeEventListener?.('kptu:view-prefs-rejected',on);
  assert.equal(refused,false);
  assert.deepEqual(e.row.upcoming_done,[doneKey('o','evt-1',TODAY)],'saved on the server');
  assert.ok(jsonbTextBytes(e.row)<=4000);
  assert.deepEqual(e.row.phone_folders_off,server.phone_folders_off,'settings kept');
  const again=env({server:e.row,limit:4000});await again.api.load();
  assert.deepEqual(again.api.get('upcoming_done'),[doneKey('o','evt-1',TODAY)],'after reload the mark is still there');
  assert.deepEqual(parsePrefs(e.row),e.row,'nothing unknown is written');
});
