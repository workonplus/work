// LINK-서로연결 1단계 화면 시험(요청 #4325)의 가짜 서버: app_record_ties(함수 셋)와 app_record_links를 메모리에서 흉내 낸다. 이름은 모두 지어낸 것.
import {expect} from '@playwright/test';
import {openHome} from './home-entry.mjs';
import {openKindMenu,basketKindButton} from './basket-kind.mjs';

export const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const stamp='2026-10-06T01:00:00Z';
export const U=(a,n)=>`${a}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
export const O=U(3,1),N1=U(7,1),N2=U(7,2),NL=U(7,3),NM=U(7,4),NO=U(7,5),R1=U(5,1),R2=U(5,2),UP=U(4,1),D1=U(9,1),H1=U(6,1),H2=U(6,2),P1=U(2,1),FOLD=U(1,1);
const note=(id,title,over={})=>({id,workspace_id:'w',kind:'note',title,raw_text:`${title} 본문`,doc:null,attachments:[],ai_export_allowed:true,archived_at:null,deleted_at:null,occurred_at:stamp,created_at:stamp,updated_at:stamp,tags:[],metadata:{},parent_note_id:null,record_kind:null,record_ref:null,...over});
const meeting=(id,title)=>({id,workspace_id:'w',title,series_name:title,meeting_at:stamp,project_id:P1,transcript_text:'가상 보고 결과',notes:'',deleted_at:null,created_at:stamp,updated_at:stamp,created_by:'home-test'});

export const highlight=(id,over={})=>({id,workspace_id:'w',source_type:'note',source_id:N1,quote:'가상 첫 노트',quote_prefix:'',quote_suffix:'',memo:null,source_title:'가상 첫 노트',source_media:'노트',source_date:stamp,source_url:'',created_at:stamp,updated_at:stamp,...over});
export const memo=(id,over={})=>({id,workspace_id:'w',target_type:'note',target_id:N1,target_title:'가상 첫 노트',body:'가상 메모 글',quote:null,kind:null,created_at:stamp,updated_at:stamp,...over});

// 서버처럼 select에 적은 칸만 준다(받은 크기를 잴 수 있게, 빠뜨린 칸이 시험에서 드러나게). 이름이 다른 표 끼워 읽기는 row[이름]을 그대로 쓴다.
const cols=text=>{const out=[];let depth=0,at='';for(const c of text){if(c===','&&!depth){out.push(at);at='';continue;}if(c==='(')depth++;if(c===')')depth--;at+=c;}if(at)out.push(at);return out;};
function project(row,select){
  if(!row||!select)return row;
  const out={};
  for(const one of cols(select)){
    if(one==='*'){Object.assign(out,Object.fromEntries(Object.entries(row).filter(([,v])=>v===null||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)===Object.prototype)));continue;}
    const m=one.match(/^(?:([a-z_]+):)?([^(]+)(?:\((.*)\))?$/s);if(!m)continue;
    const [,alias,name,inner]=m,key=alias||name.split('!')[0].split('->').pop();
    if(inner!==undefined){const v=row[key];out[key]=Array.isArray(v)?v.map(x=>project(x,inner)):project(v,inner)??null;continue;}
    const path=name.split(/->>?/);out[key]=path.slice(1).reduce((v,k)=>v?.[k]??null,row[path[0]]??null);
  }
  return out;
}

// 저장한 글 한 줄(가짜). 본문은 select에 body가 있을 때만 나간다(project).
export const reading=(id,title,over={})=>({id,workspace_id:'w',url:`https://example.com/${id.slice(-4)}`,title,site:'example.com',saved_at:stamp,read_at:stamp,body:`${title} 첫 문단\n\n둘째 문단`,body_state:'ok',body_at:stamp,business_area_id:null,folder_id:null,origin:'direct',news_article_id:null,outside_article_id:null,note_id:null,deleted_at:null,updated_at:stamp,...over});

// similar(p_type,p_ref,db) = 비슷한 기록 서버 답의 줄 [[type,ref,title,[까닭]]](없으면 서버에 그 함수가 아직 없는 때 = 404). 이은 것·뺀 것은 여기서 뺀다(진짜 서버처럼).
// map(p_type,p_ref,p_all,db) = 연결 지도 답 {nodes,edges,more}(없으면 404).
// readings = 저장한 글 줄. features = 서버 허용 기능 목록([] = 운영자가 아닌 계정, 없으면 운영자 계정 기본). lateReading = 서버가 아직 저장한 글을 끝점으로 받지 않는 때(끝점 보강 DB 적용 전). home = 홈 열기 옵션.
export async function linkFixture(page,width,{ties=[],links=[],notes=[],highlights=[],memos=[],events=[],readings=[],lateReading=false,features=null,readFail=false,similar=null,map=null,locks=null,home={}}={}){
  await page.setViewportSize({width,height:width>900?800:900});
  await openHome(page,features?{...home,features}:home);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const db={
    ties:ties.map((t,i)=>({id:U('a',i+1),origin:'manual',...t})),
    links:links.map((l,i)=>({id:U(8,i+1),workspace_id:'w',note_id:null,organization_id:null,project_id:null,meeting_id:null,document_id:null,status:'confirmed',summary:null,source_meeting_id:null,...l})),
    calls:[],hidden:[],similarAsks:0,mapAsks:[],fail:readFail,
  };
  const tables={
    app_notes:[note(N1,'가상 첫 노트'),note(N2,'가상 둘째 노트'),...notes],
    app_suborganizations:[{id:O,workspace_id:'w',name:'가상지부',active:true,created_by:'home-test',deleted_at:null}],
    app_suborganization_assignees:[{organization_id:O,user_id:'home-test'}],
    app_suborganization_updates:[{id:UP,organization_id:O,raw_text:'가상 간담회 기록',detail_text:null,doc:null,occurred_at:stamp,created_at:stamp,end_day:null,deleted_at:null,source_kind:null,source_id:null}],
    app_meetings:[meeting(R1,'가상 교섭 회의'),meeting(R2,'가상 다른 회의')],
    app_spaces:[{id:P1,workspace_id:'w',owner_id:'home-test',created_by:'home-test',name:'가상 임금 교섭',status:'active',visibility:'private',sort_order:10,parent_id:null,created_at:stamp,updated_at:stamp,metadata:{project_system:'v2'}}],
    app_documents:[{id:D1,workspace_id:'w',title:'가상 초안 파일',file_name:'draft.pdf',deleted_at:null,created_at:stamp}],
    app_news_highlights:[...highlights],app_memos:[...memos],app_reading_items:[...readings],app_reading_folders:[],app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_milestones:[],app_project_comments:[],
  };
  const one=(type,ref)=>{
    if(type==='note'){const n=tables.app_notes.find(x=>x.id===ref);return n&&{title:n.title,state:n.deleted_at?'trash':'live'};}
    if(type==='meeting'){const m=tables.app_meetings.find(x=>x.id===ref);return m&&{title:m.title,state:'live'};}
    if(type==='org_record'){const u=tables.app_suborganization_updates.find(x=>x.id===ref);return u&&{title:'가상지부 · '+u.raw_text,state:'live'};}
    if(type==='document'){const d=tables.app_documents.find(x=>x.id===ref);return d&&{title:d.title,state:'live'};}
    if(type==='highlight'){const h=tables.app_news_highlights.find(x=>x.id===ref);return h&&{title:h.source_title||null,quote:h.quote,home_type:h.source_type,home_ref:h.source_id,state:'live'};}
    if(type==='memo'){const m=tables.app_memos.find(x=>x.id===ref);return m&&{title:m.target_title||null,quote:m.body,home_type:m.target_type,home_ref:m.target_id,state:'live'};}
    // #4977: 저장한 글(직접 쓴 글 줄은 서버가 그 노트로 맞춘다 — ends 참고), 연결 기록(업데이트를 조직·사업에 놓은 줄 + 놓인 곳).
    if(type==='reading'){const r=tables.app_reading_items.find(x=>x.id===ref);return r&&{title:r.title||r.site||r.url,state:r.deleted_at?'trash':'live'};}
    if(type==='record_link'){const l=db.links.find(x=>x.id===ref&&x.status==='confirmed'&&(x.organization_id||x.project_id));return l&&{title:l.summary||'가상 연결 기록',place:l.organization_id?'organization':'project',state:'live'};}
    return null;
  };
  const ends=t=>[t.a,t.b].map(([type,ref])=>({type,ref}));
  const same=(x,y)=>x.type===y.type&&x.ref===y.ref;
  await page.route(SB+'/rest/v1/rpc/app_ties_read',async route=>{
    if(db.fail)return route.fulfill({status:500,json:{message:'QA failure'}});
    const refs=route.request().postDataJSON().p_refs,rows=[];
    if(lateReading&&refs.some(r=>r.type==='reading'))return route.fulfill({status:400,json:{code:'22023',message:'TIE_BAD_INPUT'}});
    for(const me of refs)for(const t of db.ties){
      const [a,b]=ends(t),mine=same(a,me)?a:same(b,me)?b:null;if(!mine)continue;
      const other=mine===a?b:a,now=one(other.type,other.ref);
      if(now?.state==='trash')continue;
      rows.push({id:t.id,for:me,other:{...other,state:other.type==='event'?'event':now?'live':'gone',calendar:other.type==='event'?t.calendar||'primary':null,title:now?.title??t.title??null,quote:now?.quote??t.quote??null,home_type:now?.home_type??t.home_type??null,home_ref:now?.home_ref??t.home_ref??null,...(now?.place?{place:now.place}:{})},origin:t.origin,started:mine===a,created_at:stamp});
    }
    return route.fulfill({json:{rows,more:false}});
  });
  await page.route(SB+'/rest/v1/rpc/app_ties_similar',async route=>{
    const {p_type,p_ref}=route.request().postDataJSON();db.similarAsks++;
    if(!similar)return route.fulfill({status:404,json:{code:'PGRST202',message:'not found'}});
    const got=await similar(p_type,p_ref,db);if(!Array.isArray(got))return route.fulfill({status:500,json:{message:'QA failure'}});
    const me=p_type+':'+p_ref,away=new Set([...db.ties,...(db.dismissed||[])].flatMap(t=>{const e=ends(t).map(x=>x.type+':'+x.ref);return e[0]===me?[e[1]]:e[1]===me?[e[0]]:[];}));
    for(const l of db.links)if(l.note_id===p_ref)for(const [k,c] of [['meeting','meeting_id'],['document','document_id']])if(l[c])away.add(k+':'+l[c]);
    for(const h of db.hidden)if(h.note_id===p_ref)away.add(h.target_kind+':'+h.target_id);
    return route.fulfill({json:{rows:got.filter(([t,r])=>!away.has(t+':'+r)).slice(0,6).map(([type,ref,title,why])=>({type,ref,title,why}))}});
  });
  await page.route(SB+'/rest/v1/rpc/app_ties_map',async route=>{
    const {p_type,p_ref,p_all}=route.request().postDataJSON();db.mapAsks.push(p_all);
    const got=map&&await map(p_type,p_ref,p_all,db);
    return got?route.fulfill({json:got}):route.fulfill({status:map?500:404,json:{message:'QA failure'}});
  });
  await page.route(SB+'/rest/v1/app_note_related_hidden**',route=>{
    const m=route.request().method(),q=new URL(route.request().url()).searchParams;
    if(m==='POST'){const b=route.request().postDataJSON();db.calls.push(['hide',b.target_kind,b.target_id]);db.hidden.push(b);return route.fulfill({status:201,json:[]});}
    if(m==='DELETE'){db.calls.push(['unhide']);db.hidden=db.hidden.filter(h=>'eq.'+h.target_id!==q.get('target_id'));return route.fulfill({status:204,body:''});}
    return route.fulfill({json:db.hidden});
  });
  await page.route(SB+'/rest/v1/rpc/app_tie_add',route=>{
    const b=route.request().postDataJSON();db.calls.push([b.p_dismiss?'dismiss':'add',b.p_a,b.p_b]);
    const asNote=x=>{const r=x.type==='reading'&&tables.app_reading_items.find(i=>i.id===x.ref);return r?.note_id?{...x,type:'note',ref:r.note_id}:x;};
    const [a,c]=[asNote(b.p_a),asNote(b.p_b)];
    if([a,c].some((x,i)=>x.type==='note'&&['meeting','document'].includes([a,c][1-i].type)))return route.fulfill({status:400,json:{message:'USE_RECORD_LINKS'}});
    const had=db.ties.find(t=>{const e=ends(t);return (same(e[0],a)&&same(e[1],c))||(same(e[0],c)&&same(e[1],a));});
    if(had)return route.fulfill({json:{ok:true,id:had.id,status:'confirmed',result:'kept'}});
    if(b.p_dismiss){const id=U('a',100+db.calls.length);(db.dismissed||=[]).push({id,a:[a.type,a.ref],b:[c.type,c.ref]});return route.fulfill({json:{ok:true,id,status:'dismissed',result:'dismissed'}});}
    const row={id:U('a',100+db.calls.length),a:[a.type,a.ref],b:[c.type,c.ref],calendar:a.calendar||c.calendar||null,origin:b.p_origin};db.ties.push(row);
    return route.fulfill({json:{ok:true,id:row.id,result:'added'}});
  });
  await page.route(SB+'/rest/v1/rpc/app_tie_remove',route=>{
    const {p_id}=route.request().postDataJSON();db.calls.push(['remove',p_id]);
    db.dismissed=(db.dismissed||[]).filter(t=>t.id!==p_id);const before=db.ties.length;db.ties=db.ties.filter(t=>t.id!==p_id);
    return route.fulfill({json:{ok:true,removed:before-db.ties.length}});
  });
  await page.route(SB+'/rest/v1/rpc/app_tie_move',route=>{
    const b=route.request().postDataJSON();db.calls.push(['move',b.p_type,b.p_from,b.p_to]);
    let moved=0;for(const t of db.ties)for(const k of ['a','b'])if(t[k][0]===b.p_type&&t[k][1]===b.p_from){t[k]=[b.p_type,b.p_to];moved++;}
    return route.fulfill({json:{ok:true,moved,merged:0}});
  });
  // 가짜 Google 캘린더. events에 없는 id는 없는 일정: 실제 함수처럼 HTTP 400 + 글로 답한다(app/calendar-gone.mjs).
  await page.route('**/functions/v1/google-calendar**',route=>{
    if(route.request().method()==='POST'){ // 일정 창의 저장·삭제
      const b=route.request().postDataJSON(),at=events.findIndex(x=>x.id===b.event_id);db.calls.push(['google-write',b.action,b.event_id]);
      if(b.action==='update-event'&&at>=0){events[at]={...events[at],title:b.title,location:b.location||'',description:b.memo||''};return route.fulfill({json:{ok:true,event:events[at]}});}
      if(b.action==='delete-event'){if(at>=0)events.splice(at,1);return route.fulfill({json:{ok:true}});}
      return route.fulfill({json:{ok:true}});
    }
    const q=new URL(route.request().url()).searchParams,action=q.get('action');db.calls.push(['google',action,q.get('eventId')]);
    if(action==='events')return route.fulfill({json:{events,colors:{}}});
    if(action==='event'){const e=events.find(x=>x.id===q.get('eventId'));return e?route.fulfill({json:{event:e,eventColors:{}}}):route.fulfill({status:400,json:{error:'Google Calendar 요청 실패 (404)'}});}
    return route.fulfill({json:{connected:true,enabled:true,selected:['primary'],calendars:[{id:'primary',summary:'가상 캘린더',primary:true,accessRole:'owner'}],colors:{},eventColors:{}}});
  });
  const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>!(key in row)||(value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key])):value==='is.null'?row[key]==null:value==='not.is.null'?row[key]!=null:true)));
  await page.route(SB+'/rest/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop();
    if(url.pathname.includes('/rpc/'))return route.fallback();
    if(table==='app_record_links'&&req.method()==='POST'){const b=req.postDataJSON();db.calls.push(['link',b]);db.links.push({id:U(8,100+db.calls.length),organization_id:null,project_id:null,meeting_id:null,document_id:null,summary:null,source_meeting_id:null,...b});return route.fulfill({status:201,json:[]});}
    if(table==='app_record_links'&&req.method()==='DELETE'){db.calls.push(['unlink']);const gone=matching(db.links,url.searchParams);db.links=db.links.filter(l=>!gone.includes(l));return route.fulfill({json:[]});}
    if(table==='app_notes'&&req.method()==='POST'){const b=req.postDataJSON(),row=note(U(7,100+db.calls.length),b.title,{...b,workspace_id:'w'});db.calls.push(['note',b]);tables.app_notes.push(row);return route.fulfill({status:201,json:[row]});}
    if(table==='app_news_highlights'&&req.method()==='POST'){const b=req.postDataJSON(),row={...highlight(U(6,100+db.calls.length)),...b};db.calls.push(['highlight',row.id]);tables.app_news_highlights.push(row);return route.fulfill({status:201,json:[row]});}
    if(table==='app_news_highlights'&&req.method()==='DELETE'){const gone=matching(tables.app_news_highlights,url.searchParams);tables.app_news_highlights=tables.app_news_highlights.filter(x=>!gone.includes(x));return route.fulfill({status:204,body:''});}
    if(table==='app_memos'&&req.method()==='POST'){const row=memo(U(8,600+db.calls.length),req.postDataJSON());db.calls.push(['memo',row.id]);tables.app_memos.push(row);return route.fulfill({status:201,json:[row]});}
    if(table==='app_memos'&&req.method()==='PATCH'){const rows=matching(tables.app_memos,url.searchParams);rows.forEach(m=>Object.assign(m,req.postDataJSON()));return route.fulfill({json:rows});}
    if(table==='app_memos'&&req.method()==='DELETE'){const gone=matching(tables.app_memos,url.searchParams);tables.app_memos=tables.app_memos.filter(x=>!gone.includes(x));return route.fulfill({json:gone});}
    if(table==='app_notes'&&req.method()==='DELETE'){db.calls.push(['trash-note']);for(const n of matching(tables.app_notes,url.searchParams))n.deleted_at=stamp;return route.fulfill({json:[]});}
    if(req.method()!=='GET')return route.fallback();
    let rows;
    if(table==='app_record_links'){
      if(url.searchParams.has('google_task_id'))rows=[];
      else rows=matching(db.links,url.searchParams).map(r=>{const s=tables.app_spaces.find(x=>x.id===r.project_id),o=tables.app_suborganizations.find(x=>x.id===r.organization_id),m=tables.app_meetings.find(x=>x.id===r.meeting_id),d=tables.app_documents.find(x=>x.id===r.document_id);
        return {...r,note:tables.app_notes.find(n=>n.id===r.note_id),project:s?{name:s.name,status:s.status}:null,organization:o?{name:o.name}:null,meeting:m?{title:m.title,series_name:m.series_name}:null,document:d?{title:d.title}:null};});
    }else if(Object.hasOwn(tables,table)){
      rows=matching(tables[table],url.searchParams);
      if(table==='app_meetings'&&url.searchParams.get('select')?.includes('note_links:'))rows=rows.map(m=>({...m,note_links:db.links.filter(l=>l.meeting_id===m.id&&l.note_id&&l.status==='confirmed').map(l=>({...l,note:tables.app_notes.find(n=>n.id===l.note_id)||null}))}));
      if(table==='app_suborganization_updates')rows=rows.map(r=>({...r,organization:{name:'가상지부',workspace_id:'w'}}));
    }else return route.fallback();
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||rows.length||1);
    return route.fulfill({json:rows.slice(offset,offset+limit).map(r=>project(r,url.searchParams.get('select')))});
  });
  if(locks)await locks(page);
  return {errors,db,tables};
}

export const detailOf=page=>page.locator('[data-note-detail]');
export const linksOf=page=>page.locator('[data-note-links]');
export async function openNotes(page){
  // 화면 묶음을 다 받은 뒤에 옮긴다: 받는 시간(기계가 바쁘면 몇 초)이 아래 '보임' 기다림에 섞이지 않게.
  await page.evaluate(()=>window.KPTUViewLoader.load('basket'));
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
  await expect(page.locator(`[data-note-row="${N1}"]`).first()).toBeVisible();
}
export const openNote=async(page,id)=>{await page.locator(`[data-note-row="${id}"]`).first().click();await expect(detailOf(page).locator('[data-basket-read-text]')).toContainText('본문');};
export const onNote=async(page,title)=>expect(detailOf(page).locator('[data-basket-read-text]')).toContainText(`${title} 본문`);
export const sheet=page=>page.locator('#linkPickSheet');
export async function pick(page,addButton,chip,keys){
  await addButton.click();await expect(sheet(page)).toBeVisible();
  await sheet(page).locator(`[data-link-chip="${chip}"]`).click();
  for(const key of keys)await sheet(page).locator(`[data-sheet-value="${key}"]`).click();
  await sheet(page).locator('[data-sheet-save]').click();
  await expect(sheet(page)).toBeHidden();
}
