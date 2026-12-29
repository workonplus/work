import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateNoteText, noteState, visibleNotes, filedProjects, notePlaces, noteClassified, BASKET_PLACES, placeSubOptions, createNote, updateNote, readBasket } from '../app/basket-data.js';

test('text validation rejects whitespace and over 20000 Unicode characters without trimming originals',()=>{
 assert.throws(()=>validateNoteText(' \n\t '),/입력/);
 assert.throws(()=>validateNoteText('가'.repeat(20001)),/20,000/);
 assert.equal(validateNoteText(' \n메모\n '),' \n메모\n ');
 assert.equal(validateNoteText('😀'.repeat(20000)).length,40000);
});
test('archive wins, only confirmed note links count, all destinations remain visible',()=>{
 const links=[{note_id:'n',status:'suggested',project:{name:'제안'}},{note_id:'n',status:'confirmed',project_id:'p',project:{name:'프로젝트'}},{note_id:'n',status:'confirmed',organization_id:'o',organization:null},{note_id:'other',status:'confirmed',project_id:'p',project:{name:'다른 메모'}}];
 assert.deepEqual(noteState({id:'n'},links),{status:'확정',destinations:['사업영역: 프로젝트','연결 대상 없음']});
 assert.equal(noteState({id:'n',archived_at:'now'},links).status,'보관');
 assert.equal(noteState({id:'new'},links).status,'미분류');
 const notes=[{id:'archived',archived_at:'now'},{id:'new'},{id:'n'}];
 assert.deepEqual(visibleNotes(notes,links,'unclassified').map(n=>n.id),['new']);
 assert.deepEqual(visibleNotes(notes,links,'classified').map(n=>n.id),['n']);
 assert.deepEqual(visibleNotes(notes,links,'archived').map(n=>n.id),['archived']);
});
const runtime=api=>({context:{read:()=>({workspace:{id:'w'},user:{id:'u'}})},api});
test('create uses current workspace, preserves text, AI field omitted by default and no task endpoint',async()=>{
 const calls=[];const rt=runtime(async(path,options)=>{calls.push({path,options});return [{id:'n',...options.body}];});
 await createNote({raw_text:' 할일 메모\n ',ai_export_allowed:false},rt);
 assert.equal(calls.length,1);assert.equal(calls[0].path,'/rest/v1/app_notes');
 assert.match(calls[0].options.body.id,/^[0-9a-f-]{36}$/);assert.deepEqual((({id,...rest})=>rest)(calls[0].options.body),{workspace_id:'w',raw_text:' 할일 메모\n ',ai_export_allowed:false}); // 앱 점검 04: 새 줄 id는 화면이 정한다
 assert.equal(calls[0].options.prefer,'return=representation');
 await createNote({raw_text:'메모'},rt);assert.equal(Object.hasOwn(calls[1].options.body,'ai_export_allowed'),false);
});
test('patch updates timestamp, sends only allowed fields and requires an RLS-visible result',async()=>{
 let sent;const rt=runtime(async(path,options)=>{sent={path,options};return [{id:'n',...options.body}];});
 await updateNote('n',{raw_text:' 수정\n ',version:'2026-10-24T00:00:00Z',workspace_id:'forged',ai_export_allowed:false},rt);
 assert.match(sent.path,/id=eq.n&workspace_id=eq.w&updated_at=eq.2026-10-24T00%3A00%3A00Z/);assert.equal(sent.options.method,'PATCH');
 assert.equal(sent.options.body.workspace_id,undefined);assert.equal(sent.options.body.raw_text,' 수정\n ');assert.equal(sent.options.body.doc,null,'a letters-only edit drops a saved form (ED③)');assert.ok(Date.parse(sent.options.body.updated_at));
 await assert.rejects(updateNote('n',{raw_text:'판 없는 글'},rt),{code:'note_changed'}); // 앱 점검 03: 판 없이 글을 덮는 길은 없다
 await assert.rejects(updateNote('n',{archived_at:null},runtime(async()=>[])),/권한|확인/);
 await assert.rejects(createNote({raw_text:'메모'},runtime(async()=>{throw Error('RLS 거부');})),/RLS 거부/);
});
test('read pages notes and note-only links without silently truncating at REST row cap',async()=>{
 const paths=[];const rt=runtime(async path=>{paths.push(path);const u=new URL(path,'https://test');const offset=Number(u.searchParams.get('offset'));if(u.pathname.endsWith('app_notes'))return offset===0?Array.from({length:100},(_,i)=>({id:'n'+i})):offset===100?[{id:'last'}]:[];return offset===0?Array.from({length:100},()=>({note_id:'n0',status:'confirmed'})):[];});
 const result=await readBasket(rt);assert.equal(result.notes.length,101);assert.equal(result.links.length,200);
 assert.ok(paths.filter(p=>p.includes('app_notes')).every(p=>p.includes('order=occurred_at.desc,id.desc')));
 assert.ok(paths.filter(p=>p.includes('app_record_links')).every(p=>p.includes('note_id=in.')&&p.includes('workspace_id=eq.w')));
});

// UI-바구니거르기: with [전체] gone, a memo with only a stored suggestion waits in [미분류] (row says "정리 제안 있음")
// instead of disappearing from every segment; it is not [분류] until confirmed.
test('persisted suggested links stay in unclassified until confirmed, confirmed wins',()=>{
 const links=[{note_id:'n',status:'suggested',project_id:'p'}];
 assert.equal(noteState({id:'n'},links).status,'분류 제안됨');
 assert.deepEqual(visibleNotes([{id:'n'}],links,'unclassified').map(n=>n.id),['n']);
 assert.deepEqual(visibleNotes([{id:'n'}],links,'classified'),[]);
});

// BUG-자료넣기미분류: [자료로 넣기] makes no record link; the memo's files as a project's documents classify it.
test('a memo whose files are a project document is classified, and follows where the document is now',()=>{
 const note={id:'n',attachments:[{drive_file_id:'drive-a'},{drive_file_id:'drive-b'}]};
 const docs=[{file_id:'drive-a',project_id:'p',project:{name:'민자철도'}},{file_id:'drive-b',project_id:'p',project:{name:'민자철도'}}];
 assert.deepEqual(filedProjects(note,docs),[{project_id:'p',name:'민자철도'}]);
 assert.deepEqual(noteState(note,[],docs),{status:'확정',destinations:['사업영역 자료: 민자철도']});
 assert.deepEqual(visibleNotes([note,{id:'plain'}],[],'unclassified',docs).map(n=>n.id),['plain']);
 // Moved to another project: the line follows; taken out of every project: unclassified again.
 assert.deepEqual(filedProjects(note,[{file_id:'drive-a',project_id:'q',project:{name:'궤도'}}]),[{project_id:'q',name:'궤도'}]);
 assert.equal(noteState(note,[],[]).status,'미분류');
 assert.equal(noteState({...note,archived_at:'now'},[],docs).status,'보관');
 // Without docs the old two-argument calls behave as before.
 assert.equal(noteState(note,[]).status,'미분류');
});
test('the basket read asks for these attachments\' documents and their project names only, and survives a failed read',async()=>{
 const paths=[];
 const handler=fail=>async path=>{paths.push(path);const u=new URL(path,'https://test');
  if(u.pathname.endsWith('app_notes'))return [{id:'n1',attachments:[{drive_file_id:'drive-a'},{drive_file_id:'bad id'}]},{id:'n2',attachments:[]}];
  if(u.pathname.endsWith('app_record_links'))return [];
  if(u.pathname.endsWith('app_documents')){if(fail)throw Error('x');return [{id:'d1',file_id:'drive-a',project_id:'p'},{id:'d2',file_id:'drive-a',project_id:'q'}];}
  if(u.pathname.endsWith('app_spaces'))return [{id:'p',name:'민자철도'}];
  return [];};
 const result=await readBasket(runtime(handler(false)));
 assert.deepEqual(result.docs,[{id:'d1',file_id:'drive-a',project_id:'p',organization_id:null,category:null,project:{name:'민자철도'},organization:{name:''}}]);
 const doc=paths.find(p=>p.startsWith('/rest/v1/app_documents')),space=paths.find(p=>p.startsWith('/rest/v1/app_spaces'));
 assert.match(doc,/^\/rest\/v1\/app_documents\?workspace_id=eq\.w&file_id=in\.\(drive-a\)&select=id,file_id,project_id,organization_id,category&order=created_at\.asc,id\.asc/);
 assert.match(space,/^\/rest\/v1\/app_spaces\?workspace_id=eq\.w&id=in\.\(p\)&select=id,name/);
 const failed=await readBasket(runtime(handler(true)));
 assert.equal(failed.notes.length,2);assert.deepEqual(failed.docs,[]);
});

// UI-바구니거르기: [미분류][분류][보류] and, under [분류], where the memo went.
test('segments split unclassified, classified and on-hold memos; place chips follow links, filed documents and tasks',()=>{
 assert.deepEqual(BASKET_PLACES.map(([v])=>v),['all','organization','project','library','task','journal']);
 assert.deepEqual(BASKET_PLACES.map(([,l])=>l),['전체','담당조직','사업영역','업무 자료','할 일','한 일 재료']);
 const task={task_id:'t1',task_list_id:'l',title:'할 일',created_at:'2026-10-18T00:00:00Z'};
 const notes=[
  {id:'org'},{id:'proj'},{id:'doc'},{id:'meet'},{id:'filed',attachments:[{drive_file_id:'drive-a'}]},
  {id:'task',metadata:{tasks:[task]}},{id:'bad-task',metadata:{tasks:[{task_id:''}]}},{id:'plain'},{id:'suggest'},
  {id:'held',archived_at:'now'},{id:'held-linked',archived_at:'now'},
 ];
 const links=[
  {note_id:'org',status:'confirmed',organization_id:'o'},{note_id:'proj',status:'confirmed',project_id:'p'},
  {note_id:'doc',status:'confirmed',document_id:'d'},{note_id:'meet',status:'confirmed',meeting_id:'m'},
  {note_id:'suggest',status:'suggested',project_id:'p'},{note_id:'held-linked',status:'confirmed',project_id:'p'},
 ];
 const docs=[{file_id:'drive-a',project_id:'p',project:{name:'민자철도'}}];
 const ids=(filter,place)=>visibleNotes(notes,links,filter,docs,place).map(n=>n.id);
 assert.deepEqual(ids('unclassified'),['bad-task','plain','suggest']);
 assert.deepEqual(ids('classified'),['org','proj','doc','meet','filed','task']);
 assert.deepEqual(ids('classified','all'),ids('classified'));
 assert.deepEqual(ids('classified','organization'),['org']);
 // #671 "자료로 넣음" (a project's library document) counts for both 프로젝트 and 자료실.
 assert.deepEqual(ids('classified','project'),['proj','filed']);
 assert.deepEqual(ids('classified','library'),['doc','filed']);
 assert.deepEqual(ids('classified','task'),['task']);
 assert.deepEqual(ids('archived'),['held','held-linked']);
 // Every memo is in exactly one segment.
 assert.equal(ids('unclassified').length+ids('classified').length+ids('archived').length,notes.length);
 assert.deepEqual([...notePlaces(notes[4],links,docs)].sort(),['library','project']);
 assert.equal(noteClassified(notes[5],[],[]),true);assert.equal(noteClassified(notes[9],links,docs),false);
 // An unknown place (an old value) narrows to nothing rather than throwing; the screen only offers the five above.
 assert.deepEqual(ids('classified','unknown'),[]);
 // noteState itself (shared with drive-summary) is unchanged by tasks.
 assert.equal(noteState(notes[5],[]).status,'미분류');
});

// UI-바구니거르기2: under [분류]·[담당조직]/[프로젝트]/[자료실], one more row of names or the 7 document categories.
test('second row: organization and project names by memo count, the 7 categories for 업무 자료, none for 전체·할 일',()=>{
 const notes=[{id:'o1'},{id:'o2'},{id:'o3'},{id:'o4'},{id:'p1'},{id:'p2',attachments:[{drive_file_id:'drive-a'}]},{id:'d1'},{id:'d2'},{id:'held',archived_at:'now'}];
 const links=[
  {note_id:'o1',status:'confirmed',organization_id:'org-b',organization:{name:'나지부'}},
  {note_id:'o2',status:'confirmed',organization_id:'org-a',organization:{name:'가지부'}},
  {note_id:'o3',status:'confirmed',organization_id:'org-b',organization:{name:'나지부'}},
  {note_id:'o3',status:'confirmed',organization_id:'org-a',organization:{name:'가지부'}},
  {note_id:'o4',status:'confirmed',organization_id:'org-b',organization:{name:'나지부'}},
  {note_id:'p1',status:'suggested',organization_id:'org-c',organization:{name:'제안만'}},
  {note_id:'p1',status:'confirmed',project_id:'pr-1',project:{name:'임단협'}},
  {note_id:'d1',status:'confirmed',document_id:'doc-1',document:{title:'요구안',category:'교섭자료'}},
  {note_id:'d2',status:'confirmed',document_id:'doc-2',document:{title:'결과',category:'회의결과'}},
  {note_id:'held',status:'confirmed',organization_id:'org-z',organization:{name:'보류 조직'}},
 ];
 const docs=[{id:'x',file_id:'drive-a',project_id:'pr-2',category:'정책',project:{name:'궤도'}}];
 assert.equal(placeSubOptions(notes,links,docs,'all'),null);assert.equal(placeSubOptions(notes,links,docs,'task'),null);
 // Most memos first; a suggested or archived link never makes a chip.
 assert.deepEqual(placeSubOptions(notes,links,docs,'organization'),[{value:'all',label:'모든 조직 4'},{value:'org-b',label:'나지부'},{value:'org-a',label:'가지부'}]);
 // Ties break by name.
 assert.deepEqual(placeSubOptions(notes,links,docs,'project'),[{value:'all',label:'모든 사업영역 2'},{value:'pr-2',label:'궤도'},{value:'pr-1',label:'임단협'}]);
 assert.deepEqual(placeSubOptions(notes,links,docs,'library').map(o=>o.label),['모든 자료 3','교섭','투쟁','교육','선전','정책','회의','기타']);
 const ids=(place,sub)=>visibleNotes(notes,links,'classified',docs,place,sub).map(n=>n.id);
 assert.deepEqual(ids('organization','org-a'),['o2','o3']);assert.deepEqual(ids('organization','org-b'),['o1','o3','o4']);
 assert.deepEqual(ids('organization','all'),['o1','o2','o3','o4']);
 assert.deepEqual(ids('project','pr-2'),['p2']);assert.deepEqual(ids('project','pr-1'),['p1']);
 // Old category names map onto the 7 (교섭자료→교섭, 회의결과→회의); a filed document counts by its own category.
 assert.deepEqual(ids('library','교섭'),['d1']);assert.deepEqual(ids('library','회의'),['d2']);assert.deepEqual(ids('library','정책'),['p2']);
 assert.deepEqual(ids('library','투쟁'),[]);
 // A document read without a category is 기타 (categoryOf), not dropped.
 assert.deepEqual(visibleNotes([{id:'n'}],[{note_id:'n',status:'confirmed',document_id:'d',document:{title:'t'}}],'classified',[],'library','기타').map(n=>n.id),['n']);
 // [전체]·[할 일] ignore a leftover sub value.
 assert.deepEqual(ids('all','org-a'),ids('all'));
});

// BASKET-드롭제목: names cut by the old upload reader (Deno formData before #925) keep a leading '"'. The display drops it;
// a name with nothing left shows the fallback. The stored row is not changed.
test('attachment names cut by the old upload reader display without the stray quote',async()=>{
 const { attachmentName } = await import('../app/attachment-name.mjs');
 const { suggestNoteTitle } = await import('../app/basket-data.js');
 assert.equal(attachmentName({file_name:'"'}),'파일');
 assert.equal(attachmentName({file_name:'"'},''),'');
 assert.equal(attachmentName({file_name:'"회의록'}),'회의록');
 assert.equal(attachmentName({file_name:'"a\\"b"'}),'a"b');
 assert.equal(attachmentName({file_name:'회의록; 최종=v2.hwp'}),'회의록; 최종=v2.hwp');
 assert.equal(attachmentName({}),'파일');
 assert.equal(attachmentName(null,'첨부'),'첨부');
 assert.equal(suggestNoteTitle({raw_text:'',attachments:[{file_name:'"'}]}),'');
 assert.equal(suggestNoteTitle({raw_text:'',attachments:[{file_name:'"회의록'}]}),'회의록');
 const original={file_name:'"'};attachmentName(original);assert.equal(original.file_name,'"');
});

// REF-참고묶음 화면 1: a reference-bundle link is a place ("참고: 묶음 이름"), read and shown only.
test('REF-참고묶음: basket state "참고: ○○", [참고] place chip and bundle name chips; organization/project checks unchanged',async()=>{
 const {noteHasOrgOrProject,LINK_KINDS}=await import('../app/basket-data.js');
 const notes=[{id:'r1'},{id:'r2'},{id:'r3'},{id:'o'}];
 const links=[
  {note_id:'r1',status:'confirmed',bundle_id:'b1',bundle:{name:'가상 묶음 갑'}},
  {note_id:'r2',status:'confirmed',bundle_id:'b1',bundle:{name:'가상 묶음 갑'}},{note_id:'r2',status:'confirmed',bundle_id:'b2',bundle:{name:'가상 묶음 을'}},
  {note_id:'r3',status:'confirmed',bundle_id:'b2',bundle:null},
  {note_id:'o',status:'confirmed',organization_id:'org',organization:{name:'가상 지부'}},
 ];
 assert.deepEqual(LINK_KINDS.at(-1),['bundle','참고']);
 assert.deepEqual(noteState(notes[0],links),{status:'확정',destinations:['참고: 가상 묶음 갑']});
 assert.deepEqual(noteState(notes[1],links).destinations,['참고: 가상 묶음 갑','참고: 가상 묶음 을']);
 assert.deepEqual(noteState(notes[2],links).destinations,['연결 대상 없음']);
 assert.deepEqual([...notePlaces(notes[0],links)],['reference']);
 assert.equal(noteClassified(notes[0],links),true);
 assert.deepEqual(visibleNotes(notes,links,'classified',[],'reference').map(n=>n.id),['r1','r2','r3']);
 assert.deepEqual(visibleNotes(notes,links,'classified',[],'organization').map(n=>n.id),['o']);
 assert.deepEqual(visibleNotes(notes,links,'classified',[],'reference','b2').map(n=>n.id),['r2','r3']);
 assert.deepEqual(placeSubOptions(notes,links,[],'reference'),[{value:'all',label:'모든 참고 3'},{value:'b1',label:'가상 묶음 갑'},{value:'b2',label:'가상 묶음 을'}]);
 // [업무일지에 남기기] stays possible: a reference is not an organization or a project.
 assert.equal(noteHasOrgOrProject(notes[0],links),false);assert.equal(noteHasOrgOrProject(notes[3],links),true);
});
test('REF-참고묶음: the basket read asks for bundle_id and the bundle name in the same link read',async()=>{
 const paths=[];const rt={context:{read:()=>({user:{id:'u'},workspace:{id:'w'}})},api:async path=>{paths.push(path);return path.includes('app_notes')?[{id:'n1'}]:[];}};
 await readBasket(rt);
 const link=paths.find(p=>p.includes('app_record_links'));const select=new URL(link,'https://x.invalid').searchParams.get('select');
 assert.match(select,/(^|,)bundle_id(,|$)/);assert.match(select,/bundle:app_reference_bundles\(name\)/);
});
