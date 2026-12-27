// LIB-토글트리 ②: app/library-tree.js(자료실 트리 만들기·그리기, 순수 함수). 화면·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
const m=await import('../app/library-tree.js');

const sortKey=d=>String(d.document_date||d.created_at||'').slice(0,10);
const kindOf=d=>/\.pdf$/i.test(d.file_name||'')?'PDF':/\.hwpx?$/i.test(d.file_name||'')?'HWP':'파일';
const monthLabel=k=>{const x=/^(\d{4})-(\d{2})/.exec(k);return x?`${x[1]}년 ${Number(x[2])}월`:'날짜 없음'};
const categoryOf=c=>c||'기타';
const P=(id,name,parent_id=null,sort_order=0,metadata={})=>({id,name,parent_id,sort_order,metadata});
const tree=[{project:P('a','A'),depth:0},{project:P('a1','A1','a'),depth:1},{project:P('a11','A11','a1'),depth:2},{project:P('a2','A2','a'),depth:1},{project:P('b','B'),depth:0}];
const doc=(id,project_id,extra={})=>({id,project_id,title:id,file_name:id+'.pdf',created_at:'2026-10-01T00:00:00Z',...extra});
const base=extra=>({groupBy:'project',tree,kindOf,sortKey,monthLabel,categoryOf,projectName:id=>'['+id+']',...extra});
const shape=list=>list.map(n=>[n.key,n.count,n.files.map(d=>d.id),shape(n.children)]);

test('프로젝트 묶기: 3단 프로젝트, 빈 하위 숨김, 1단·프로젝트 없음은 늘 보임, 확인 불가 연결은 활성 뒤',()=>{
  const docs=[doc('d1','a'),doc('d2','a11'),doc('d3',null),doc('d4','gone')];
  const out=m.buildTree(base({docs}));
  assert.deepEqual(out.map(n=>n.key),['p:a','p:b','p:gone','p:none']);
  assert.deepEqual(shape(out)[0],['p:a',2,['d1'],[['p:a1',1,[],[['p:a11',1,['d2'],[]]]]]]);
  assert.equal(out[1].count,0);assert.equal(out[2].label,'[gone]');assert.equal(out[3].label,'사업영역 없음');
});

test('폴더: 같은 프로젝트 틀 안 3단 폴더, 하위 프로젝트 다음·파일 앞, 빈 폴더 보임, 어긋난 연결은 프로젝트 바로 아래',()=>{
  const folders=[{id:'f1',project_id:'a',parent_id:null,name:'F1',sort_order:2048},{id:'f0',project_id:'a',parent_id:null,name:'F0',sort_order:1024},{id:'f11',project_id:'a',parent_id:'f1',name:'F11',sort_order:0},{id:'fn',project_id:null,parent_id:null,name:'없음 폴더',sort_order:0}];
  const docs=[doc('d1','a'),doc('d2','a'),doc('d3','b'),doc('d4',null)];
  const items=[{document_id:'d1',folder_id:'f11'},{document_id:'d3',folder_id:'f1'},{document_id:'d4',folder_id:'fn'}];
  const out=m.buildTree(base({docs,folders,items}));
  const a=out[0];
  // 빈 하위 프로젝트(a1·a2)는 숨고, 폴더는 sort_order 순.
  assert.deepEqual(a.children.map(n=>n.key),['f:f0','f:f1']);
  assert.deepEqual(a.files.map(d=>d.id),['d2']);
  assert.equal(a.children[1].children[0].files[0].id,'d1');
  assert.equal(a.count,2);assert.equal(a.children[0].count,0);
  assert.deepEqual(out.find(n=>n.key==='p:b').files.map(d=>d.id),['d3']);
  const none=out.at(-1);assert.equal(none.children[0].key,'f:fn');assert.equal(none.children[0].files[0].id,'d4');
});

test('폴더가 순환으로 들어와도 한 번만 그린다',()=>{
  const folders=[{id:'x',project_id:'b',parent_id:'y',name:'X'},{id:'y',project_id:'b',parent_id:'x',name:'Y'}];
  const out=m.buildTree(base({docs:[],folders}));const keys=m.keys(out);
  assert.equal(keys.filter(k=>k==='f:x').length,1);assert.equal(keys.filter(k=>k==='f:y').length,1);
});

test('거르는 중: 맞는 자료가 없는 토글·폴더를 숨기고, 맞는 토글만 펼칠 목록',()=>{
  const folders=[{id:'f',project_id:'a',name:'F'}];
  const out=m.buildTree(base({docs:[doc('d2','a11')],folders,filtering:true}));
  assert.deepEqual(shape(out),[['p:a',1,[],[['p:a1',1,[],[['p:a11',1,['d2'],[]]]]]]]);
  assert.deepEqual([...m.matchedKeys(out)],['p:a','p:a1','p:a11']);
  assert.deepEqual(m.pathTo(out,'d2'),['p:a','p:a1','p:a11']);
});

test('담당조직·종류·월별 묶기는 파일만, 빈 묶음 숨김, 순서',()=>{
  const docs=[doc('d1',null,{organization_id:'o2',category:'교섭',document_date:'2026-09-03'}),doc('d2',null,{organization_id:null,category:'',created_at:'2026-10-02T00:00:00Z'}),doc('d3',null,{organization_id:'o1',category:'교섭',document_date:null,created_at:''})];
  const org=m.buildTree(base({groupBy:'organization',docs,organizations:[{id:'o1',name:'가'},{id:'o2',name:'나'},{id:'o3',name:'다'}]}));
  assert.deepEqual(org.map(n=>[n.label,n.files.map(d=>d.id)]),[['가',['d3']],['나',['d1']],['조직 없음',['d2']]]);
  const cat=m.buildTree(base({groupBy:'category',docs,categories:['교섭','투쟁','기타']}));
  assert.deepEqual(cat.map(n=>[n.label,n.count]),[['교섭',2],['기타',1]]);
  const month=m.buildTree(base({groupBy:'month',docs}));
  assert.deepEqual(month.map(n=>n.label),['2026년 10월','2026년 9월','날짜 없음']);
  assert.ok(org.every(n=>n.children.length===0));
});

test('파일은 날짜 최신순, 종류 점은 계산하지 않는다(S51-28 점 빼기)',()=>{
  const docs=[doc('old','a',{document_date:'2026-01-01'}),doc('new','a',{document_date:'2026-05-01',file_name:'x.hwp'}),doc('mid','a',{document_date:null,created_at:'2026-03-01T00:00:00Z',file_name:'y.zip'})];
  const out=m.buildTree(base({docs}));
  assert.deepEqual(out[0].files.map(d=>d.id),['new','mid','old']);
  assert.equal('kinds' in out[0],false);
});

test('그리기: details/summary, 펼침, 20개 넘으면 n개 더 보기(공용 줄), 이름은 이스케이프',()=>{
  const docs=Array.from({length:23},(_,i)=>doc('d'+i,'b'));
  const out=m.buildTree(base({docs,tree:[{project:P('b','<B>'),depth:0}]}));
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const opts={isOpen:k=>k==='p:b',showAll:()=>false,fileHtml:d=>`<article data-id="${d.id}"></article>`,esc,kindKey:k=>k.toLowerCase()};
  const html=m.treeHtml(out,opts);
  assert.match(html,/<details class="lu-node" data-lu-node="p:b"[^>]* open>/);
  assert.match(html,/&lt;B&gt;/);
  assert.equal((html.match(/<article/g)||[]).length,20);
  // FOLDER-나무새기준(S51-12): 'n개 더 보기'는 공용 줄(folder-tree-ui.mjs ftMoreRowHtml). 폴더가 아닌 묶음에는 두 손가락 안내가 없다.
  assert.match(html,/data-lu-more="p:b" style="--ft-depth:0">3개 더 보기</);assert.doesNotMatch(html,/두 손가락/);
  const all=m.treeHtml(out,{...opts,showAll:()=>true});
  assert.equal((all.match(/<article/g)||[]).length,23);assert.doesNotMatch(all,/더 보기/);
});

test('폴더 편집 규칙: 깊이·옮길 곳(자기 아래·100단 초과·다른 틀 제외)·위로/아래로·이름·오류 문구',()=>{
  const F=[{id:'a',project_id:'p',parent_id:null,sort_order:1024},{id:'b',project_id:'p',parent_id:'a',sort_order:0},{id:'c',project_id:'p',parent_id:'b',sort_order:0},{id:'d',project_id:'p',parent_id:null,sort_order:2048},{id:'e',project_id:null,parent_id:null,sort_order:0}];
  assert.equal(m.folderDepth(F,'c'),3);assert.equal(m.folderHeight(F,'a'),3);
  assert.equal(m.canAddChild(F,'c'),true,'LIB-폴더100단: 3단 아래도 만든다');assert.equal(m.canAddChild(F,'b'),true);assert.equal(m.canAddChild(F,null),true);
  assert.deepEqual(m.folderMoveTargets(F,'b'),[null,'d']);
  assert.deepEqual(m.folderMoveTargets(F,'a'),['d'],'3단 묶음도 다른 폴더 안으로(합쳐 4단)');
  assert.deepEqual(m.folderMoveTargets(F,'d'),['a','b','c']);
  assert.deepEqual(m.folderReorderPlan(F,'d','up'),[{id:'d',sort_order:1024},{id:'a',sort_order:2048}]);
  assert.deepEqual(m.folderReorderPlan(F,'a','up'),[]);
  const same=[{id:'x',project_id:null,parent_id:null,sort_order:0,created_at:'1'},{id:'y',project_id:null,parent_id:null,sort_order:0,created_at:'2'}];
  assert.deepEqual(m.folderReorderPlan(same,'y','up'),[{id:'y',sort_order:1024},{id:'x',sort_order:2048}]);
  assert.equal(m.nextSortOrder([]),1024);assert.equal(m.nextSortOrder([{sort_order:2048}]),3072);
  // 휴지통으로 가는 묶음: 아래 폴더 전부와 그 안 자료를 센다(a > b > c).
  assert.deepEqual(m.folderTrashCounts(F,[{document_id:'1',folder_id:'a'},{document_id:'2',folder_id:'c'},{document_id:'3',folder_id:'d'}],'a'),{folders:2,files:2});
  assert.deepEqual(m.folderTrashCounts(F,[],'d'),{folders:0,files:0});
  // 요청 3885 바로 반영: 휴지통에 넣을 폴더들 + 그 아래 폴더 전부(서버 묶음과 같은 모양).
  assert.deepEqual([...m.folderSubtreeIds(F,['a'])].sort(),['a','b','c']);
  assert.deepEqual([...m.folderSubtreeIds(F,['b','d'])].sort(),['b','c','d']);
  assert.deepEqual([...m.folderSubtreeIds(F,[])],[]);
  // 휴지통 폴더에 든 자료는 자료실 목록에서만 숨긴다: 연결된 폴더가 보이는 목록에 없을 때. 목록을 못 읽었으면 숨기지 않는다.
  const shown=F.filter(f=>f.id!=='a'&&f.id!=='b'&&f.id!=='c'),links=[{document_id:'1',folder_id:'a'},{document_id:'2',folder_id:'c'},{document_id:'3',folder_id:'d'},{document_id:'4',folder_id:null}];
  assert.deepEqual([...m.documentsInTrashedFolders(shown,links)].sort(),['1','2']);
  assert.deepEqual([...m.documentsInTrashedFolders(F,links)],[]);
  assert.deepEqual([...m.documentsInTrashedFolders([],links,false)],[]);
  assert.equal(m.cleanFolderName('  가 \n'),'가');assert.equal(m.cleanFolderName('   '),null);assert.equal(m.cleanFolderName('가'.repeat(41)),null);
  assert.equal(m.folderErrorText({message:'LIB_FOLDER_CYCLE: x'}),'폴더를 자기 안으로 옮길 수 없어요.');
  assert.equal(m.folderErrorText({message:'LIB_FOLDER_DEPTH: x'}),'폴더는 100단까지만 만들 수 있어요.');
  // DB 적용 전 서버가 3단으로 거절하면 그 숫자 그대로 알린다.
  assert.equal(m.folderErrorText({message:'LIB_FOLDER_DEPTH: folders are limited to 3 levels'}),'폴더는 3단까지만 만들 수 있어요.');
});

// LIB-그림형식: 그림(JPG·JPEG·PNG·GIF·WEBP·HEIC·BMP, image/*)도 한 종류. 접힌 줄 색 점 순서는 PPT 다음, 파일 앞.
test('파일 형식: 확장자를 먼저, 없으면 mime. 그림은 확장자 일곱 가지와 image/*',()=>{
  for(const name of ['a.jpg','a.JPEG','a.png','a.gif','a.webp','a.heic','a.bmp'])assert.equal(m.fileKindOf(name,null),'그림',name);
  assert.equal(m.fileKindOf('사진','image/jpeg'),'그림');
  assert.equal(m.fileKindOf('a.hwpx',''),'HWP');assert.equal(m.fileKindOf('a.docx',''),'DOC');
  assert.equal(m.fileKindOf('집계','application/vnd.google-apps.spreadsheet'),'XLS');
  assert.equal(m.fileKindOf('a.zip','application/zip'),'파일');assert.equal(m.fileKindOf('noext',''),'파일');
  // 확장자가 알려진 문서면 mime이 image여도 문서가 먼저.
  assert.equal(m.fileKindOf('a.pdf','image/png'),'PDF');
  assert.equal(m.KIND_ORDER,undefined);
  // LIB-정리보충 ⑤: 웹 페이지 원본은 '웹'.
  for(const name of ['a.html','a.HTM','성명.mhtml'])assert.equal(m.fileKindOf(name,''),'웹',name);assert.equal(m.fileKindOf('noext','text/html'),'웹');
});

// LIB-종류표잘림: treeHtml이 파일 줄을 그릴 때 그 줄이 든 토글(node)도 넘긴다(종류로 묶은 토글에서 같은 종류 표를 빼는 데 쓴다).
test('treeHtml: fileHtml에 파일과 그 파일이 든 토글을 넘긴다',()=>{
  const out=m.buildTree(base({groupBy:'category',docs:[doc('c1',null,{category:'교섭'}),doc('c2',null,{category:'기타'})]}));
  const seen=[];
  m.treeHtml(out,{isOpen:()=>true,showAll:()=>true,esc:s=>String(s),kindKey:k=>k,fileHtml:(d,n)=>{seen.push([d.id,n.category]);return ''}});
  assert.deepEqual(seen.sort(),[['c1','교섭'],['c2','기타']]);
});

// LIB-폴더탐색기(설계 12절): 폴더 묶기는 프로젝트 틀을 보지 않고 parent_id만 따라 한 나무로 그린다. 맨 위 '폴더 밖'.
test('폴더 묶기: 맨 위 폴더 밖, 프로젝트가 달라도 parent_id를 따라 한 나무, 연결은 틀과 무관, 빈 폴더 보임',()=>{
  assert.deepEqual([...m.GROUP_BY],['project','organization','category','month','folder']);assert.equal(m.GROUP_LABELS.folder,'폴더');
  const folders=[{id:'f2',project_id:'b',parent_id:'f1',name:'F2',sort_order:0},{id:'f1',project_id:'a',parent_id:null,name:'F1',sort_order:1024},{id:'f0',project_id:null,parent_id:null,name:'F0',sort_order:0},{id:'orphan',project_id:'a',parent_id:'gone',name:'고아',sort_order:5}];
  const docs=[doc('d1','a'),doc('d2','b'),doc('d3',null),doc('d4','a')];
  const items=[{document_id:'d1',folder_id:'f2'},{document_id:'d3',folder_id:'f1'},{document_id:'d4',folder_id:'missing'}];
  const out=m.buildTree({...base({docs,folders,items}),groupBy:'folder'});
  assert.deepEqual(out.map(n=>n.key),['x:out','f:f0','f:orphan','f:f1']);
  assert.equal(out[0].label,'폴더 밖');assert.deepEqual(out[0].files.map(d=>d.id).sort(),['d2','d4']);
  assert.deepEqual(shape(out.slice(3,4)),[['f:f1',2,['d3'],[['f:f2',1,['d1'],[]]]]]);
  assert.equal(out[1].count,0,'빈 폴더도 보임');
  assert.equal(out[3].children[0].projectId,'b','폴더의 project_id는 그대로 담기지만 나무 모양은 바꾸지 않는다');
  assert.equal(out[3].depth,0);assert.equal(out[3].children[0].depth,1);
  // 거르는 중이면 맞는 파일이 없는 폴더·'폴더 밖'을 숨긴다.
  const filtered=m.buildTree({...base({docs:[doc('d1','a')],folders,items}),groupBy:'folder',filtering:true});
  assert.deepEqual(shape(filtered),[['f:f1',1,[],[['f:f2',1,['d1'],[]]]]]);
  // 폴더가 하나도 없어도 '폴더 밖'은 남아 첫 폴더를 만들 자리가 된다.
  assert.deepEqual(m.buildTree({...base({docs:[]}),groupBy:'folder'}).map(n=>n.key),['x:out']);
  // LIB-정리보충: 폴더가 있고 '폴더 밖'이 비면(0개) 그 줄은 없다. 하나라도 남으면 다시 보인다.
  const allIn=m.buildTree({...base({docs:[doc('d1','a'),doc('d3',null)],folders,items}),groupBy:'folder'});
  assert.deepEqual(allIn.map(n=>n.key),['f:f0','f:orphan','f:f1']);
  assert.deepEqual(m.buildTree({...base({docs:[doc('d1','a'),doc('d2','b')],folders,items}),groupBy:'folder'}).map(n=>n.key),['x:out','f:f0','f:orphan','f:f1']);
});

test('폴더 보기 편집 규칙(free): 형제·옮길 곳·위로/아래로가 프로젝트 틀을 보지 않는다',()=>{
  const F=[{id:'a',project_id:'p',parent_id:null,sort_order:1024},{id:'b',project_id:null,parent_id:null,sort_order:2048},{id:'c',project_id:'q',parent_id:'a',sort_order:0}];
  assert.deepEqual(m.folderSiblings(F,{projectId:'p',parentId:null}).map(f=>f.id),['a']);
  assert.deepEqual(m.folderSiblings(F,{projectId:'p',parentId:null,free:true}).map(f=>f.id),['a','b']);
  assert.deepEqual(m.folderMoveTargets(F,'b'),[]);
  assert.deepEqual(m.folderMoveTargets(F,'b',true),['a','c']);
  assert.deepEqual(m.folderMoveTargets(F,'c',true),[null,'b']);
  assert.deepEqual(m.folderReorderPlan(F,'b','up'),[]);
  assert.deepEqual(m.folderReorderPlan(F,'b','up',true),[{id:'b',sort_order:1024},{id:'a',sort_order:2048}]);
  assert.match(m.folderErrorText({message:'new row violates row-level security policy for table "app_library_folder_items"'}),/준비 중/);
  assert.match(m.folderErrorText({message:'LIB_FOLDER_SCOPE: x'}),/준비 중/);
});

test('폴더 밖 자료의 폴더 추천: 제목 첫 낱말·분류·프로젝트가 같은 자료가 든 폴더, 헷갈리면 추천 없음',()=>{
  const folders=[{id:'fa'},{id:'fb'}];
  const docs=[doc('in1','p',{title:'투쟁속보 10호',category:'투쟁'}),doc('in2','q',{title:'교섭 요구안',category:'교섭'}),doc('in3','q',{title:'교섭 결과',category:'교섭'})];
  const items=[{document_id:'in1',folder_id:'fa'},{document_id:'in2',folder_id:'fb'},{document_id:'in3',folder_id:'gone'}];
  const out=[doc('o1','x',{title:'투쟁속보 11호',category:'선전'}),doc('o2','q',{title:'임금 자료',category:'교섭'}),doc('o3','z',{title:'회의록',category:'기타'}),{...doc('o4','p'),photoset:true}];
  const got=m.folderSuggestions(out,{docs:[...docs,...out],items,folders});
  // o2는 제목 첫 낱말이 같은 자료가 없어 추천 없음(분류·프로젝트만 같아서는 추천하지 않음).
  assert.deepEqual([...got],[['o1','fa']]);
  // 흔한 첫 낱말('자료')은 건너뛰고 다음 낱말로 본다.
  assert.deepEqual([...m.folderSuggestions([doc('o6','q',{title:'자료 임단협 3차'})],{docs:[doc('c','q',{title:'임단협 1차'})],items:[{document_id:'c',folder_id:'fb'}],folders})],[['o6','fb']]);
  assert.equal(m.folderSuggestions([doc('o7','q',{title:'자료 a-1'})],{docs:[doc('d','q',{title:'자료 a-2'})],items:[{document_id:'d',folder_id:'fb'}],folders}).size,0);
  // 두 폴더가 같은 점수면 추천하지 않는다.
  const tie=m.folderSuggestions([doc('o5','q',{title:'투쟁 교섭',category:'투쟁'})],{docs:[doc('a','q',{title:'투쟁 일지',category:'기타'}),doc('b','q',{title:'투쟁 소식',category:'기타'})],items:[{document_id:'a',folder_id:'fa'},{document_id:'b',folder_id:'fb'}],folders});
  assert.equal(tie.size,0);
});

// LIB-정리보충 ②: 사진 묶음 줄은 묶음 안 사진이 모두 같은 폴더면 그 폴더 안에, 하나라도 다르면(일부만·없음) 폴더 밖에 한 줄.
test('폴더 묶기: 사진 묶음 줄은 사진이 모두 같은 폴더일 때만 그 폴더 안',()=>{
  const folders=[{id:'f1',project_id:null,parent_id:null,name:'F1',sort_order:0}];
  const set=(id,photos)=>({...doc(id,null),photoset:true,photos:photos.map(p=>({id:p}))});
  const docs=[set('photoset:m1',['p1','p2']),set('photoset:m2',['p3','p4']),set('photoset:m3',['p5'])];
  const items=[{document_id:'p1',folder_id:'f1'},{document_id:'p2',folder_id:'f1'},{document_id:'p3',folder_id:'f1'}];
  const out=m.buildTree({...base({docs,folders,items}),groupBy:'folder'});
  assert.deepEqual(out.find(n=>n.key==='f:f1').files.map(d=>d.id),['photoset:m1']);
  assert.deepEqual(out.find(n=>n.key==='x:out').files.map(d=>d.id).sort(),['photoset:m2','photoset:m3']);
});

// LIB-소분류 ②: 종류 묶기에서 소분류는 큰 분류 바로 뒤 '선전 › 투쟁속보' 이름의 묶음이고, 묶음 값(끌어 분류 바꾸기 대상)은 전체 이름이다.
test('종류 묶기: 소분류 묶음 이름과 값',()=>{
  const docs=[doc('s1',null,{category:'선전›투쟁속보'}),doc('s2',null,{category:'선전'})];
  const cat=m.buildTree(base({groupBy:'category',docs,categoryOf:c=>c,categories:['선전','선전›투쟁속보','기타'],categoryLabel:n=>n.split('›').join(' › ')}));
  assert.deepEqual(cat.map(n=>[n.label,n.category,n.count]),[['선전','선전',1],['선전 › 투쟁속보','선전›투쟁속보',1]]);
});

// LIB-외줄합치기없애기(사용자 11/26 08:43 '합치기를 없애기'): 하위 폴더 하나뿐인 폴더도 접지 않는다 — 자기 이름 · 자기 개수, '›' 경로 없음.
test('하위 폴더 하나뿐인 폴더: 자기 이름·자기 개수로 한 줄, 하위 폴더는 안쪽 자기 줄',()=>{
  const folders=[{id:'g1',project_id:null,parent_id:null,name:'07. 사업',sort_order:0},{id:'g2',project_id:null,parent_id:'g1',name:'2026 사업',sort_order:0},{id:'g3',project_id:null,parent_id:'g2',name:'집행위<',sort_order:0},{id:'h1',project_id:null,parent_id:null,name:'갈래',sort_order:1},{id:'h2',project_id:null,parent_id:'h1',name:'가',sort_order:0},{id:'h3',project_id:null,parent_id:'h1',name:'나',sort_order:1}];
  const docs=[doc('d1','a'),doc('d2','a')];
  const items=[{document_id:'d1',folder_id:'g3'},{document_id:'d2',folder_id:'h2'}];
  const out=m.buildTree({...base({docs,folders,items}),groupBy:'folder'});
  const g1=out.find(n=>n.key==='f:g1'),h1=out.find(n=>n.key==='f:h1');
  assert.equal(m.folderChain,undefined,'외줄 접기 함수는 없앰');
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
  const html=m.treeHtml([g1,h1],{isOpen:()=>false,showAll:()=>false,fileHtml:()=>'',esc,kindKey:k=>k,emoji:true});
  assert.doesNotMatch(html,/lu-chain-rest|data-lu-chain| › /);
  assert.match(html,/data-lu-node="f:g1" data-lu-node-kind="folder" style=/);
  assert.match(html,new RegExp(`<span class="lu-node-name">07\\. 사업</span><span class="lu-node-count" aria-label="${m.folderCountOf(g1).label}">${m.folderCountOf(g1).text}</span>`));
  assert.match(m.folderCountOf(g1).text,/폴더 1/,'개수는 그 폴더 자신의 것(하위 폴더 1)');
  assert.match(html,/data-lu-node="f:g2" data-lu-node-kind="folder" style=[^>]*>[\s\S]*?<span class="lu-node-name">2026 사업<\/span>/,'누르면 안에 하위 폴더 줄');
  assert.match(html,/<span class="lu-node-name">집행위&lt;<\/span>/);
});

// FOLDER-순서·색 ③-1(S49-47): 폴더 노드가 색 번호(fc)를 달고 머리 그림이 색을 따른다. 안 고른 폴더(색 없음·틀린 값)는 지금 모양 그대로.
test('폴더 색: 노드 fc는 1~8만, 머리 그림은 칠한 폴더(폴더 보기)·테두리 폴더(프로젝트 보기)에 data-fc가 붙고 안 고른 폴더는 그대로',()=>{
  const folders=[{id:'f1',project_id:null,parent_id:null,name:'가상 1',sort_order:1,color:4},{id:'f2',project_id:null,parent_id:null,name:'가상 2',sort_order:2,color:null},{id:'f3',project_id:null,parent_id:null,name:'가상 3',sort_order:3,color:9},{id:'f4',project_id:null,parent_id:null,name:'가상 4',sort_order:4}];
  const nodes=m.buildTree({groupBy:'folder',docs:[],folders,items:[],kindOf,sortKey,filtering:false});
  const byKey=Object.fromEntries(nodes.map(n=>[n.key,n]));
  assert.equal(byKey['f:f1'].fc,4);assert.equal(byKey['f:f2'].fc,null);assert.equal(byKey['f:f3'].fc,null);assert.equal(byKey['f:f4'].fc,null);
  const opts={isOpen:()=>false,showAll:()=>false,fileHtml:()=>'',esc:s=>String(s),kindKey:k=>k};
  const emoji=m.treeHtml(nodes,{...opts,emoji:true});
  // FOLDER-나무새기준(S51-12): 모든 폴더가 공용 폴더 그림(ft-ico). 색을 고른 폴더만 data-fc, 안 고른 폴더는 기본 노랑(속성 없음). 빈 폴더는 닫힌 그림만.
  assert.match(emoji,/<span class="lu-folder-emoji lu-folder-shape" aria-hidden="true"><span class="ft-ico lu-fe-closed lu-fe-only" data-fc="4" data-ft-shape="closed"[^>]*><svg/);
  assert.equal((emoji.match(/data-fc=/g)||[]).length,1);
  assert.equal((emoji.match(/class="ft-ico/g)||[]).length,4);assert.doesNotMatch(emoji,/\u{1F4C1}|\u{1F4C2}/u);
  const outline=m.treeHtml(nodes,{...opts,emoji:false});
  assert.equal((outline.match(/data-fc=/g)||[]).length,1);assert.equal((outline.match(/class="ft-ico/g)||[]).length,4);
});

// S68-16: 제목 정리(날짜·괄호 번호·대괄호 떼기)와 폴더 이름 포함 찾기, 같은 회차 낱말 따라가기. 폴더 밖 추천(자료실)도 같은 규칙.
test('폴더 추천 S68-16: 제목 정리·폴더 이름 포함·같은 회차 낱말, 헷갈리면 여전히 추천 없음',()=>{
  assert.equal(m.cleanTitle('20261113 철도공사 제8차노사정.pdf'),'철도공사 제8차노사정');
  assert.equal(m.cleanTitle('2026년11월11일7차임시대의원대회자료집'),'7차임시대의원대회자료집');
  assert.equal(m.cleanTitle('[취재요청]철도 기자회견 (2)'),'취재요청 철도 기자회견');
  // 폴더 이름 포함: 붙은 낱말 안에서도('제8차노사정' ⊃ '노사정'), 가장 긴 이름, 같은 길이면 더 안쪽 폴더.
  const F=[{id:'n',name:'노사정',parent_id:null},{id:'k',name:'교섭',parent_id:null},{id:'k2',name:'교섭',parent_id:'k'},{id:'x',name:'자료',parent_id:null},{id:'y',name:'2026',parent_id:null}];
  const r=m.folderSuggestionReasons([doc('a','q',{title:'20261113 테크 제8차노사정'}),doc('b','q',{title:'임금 교섭 결과'}),doc('c','q',{title:'2026 자료 모음'})],{folders:F});
  assert.deepEqual([...r].map(([k,v])=>[k,v.folder]),[['a','n'],['b','k2']],'흔한 말·숫자 이름 폴더(자료·2026)는 이름으로 고르지 않음');
  // 같은 길이 이름 두 폴더가 서로 위아래가 아니면 이름으로는 고르지 않는다.
  const tie=m.folderSuggestions([doc('t','q',{title:'투쟁 교섭'})],{folders:[{id:'p',name:'투쟁',parent_id:null},{id:'q',name:'교섭',parent_id:null}]});
  assert.equal(tie.size,0);
  // 같은 회차 낱말: 폴더 이름이 맞지 않아도 '제7차노사정'이 든 폴더로 '제8차노사정'이 따라간다(첫 낱말이 회사 이름이라 달라도).
  const folders=[{id:'g',name:'가나',parent_id:null},{id:'h',name:'다라',parent_id:null}];
  const inside=[doc('i1','q',{title:'20261020 철도공사 제7차노사정'}),doc('i2','q',{title:'임금 요구안'})];
  const items=[{document_id:'i1',folder_id:'g'},{document_id:'i2',folder_id:'h'}];
  const got=m.folderSuggestionReasons([doc('o1','q',{title:'20261113 테크 제8차노사정'})],{docs:inside,items,folders});
  assert.deepEqual(got.get('o1'),{folder:'g',why:m.WHY_LIKE});
  // 낱말 하나만 겹치면(회차 낱말 아님) 따라가지 않는다.
  assert.equal(m.folderSuggestions([doc('o2','q',{title:'철도공사 체육대회'})],{docs:[doc('i3','q',{title:'한국 철도공사'})],items:[{document_id:'i3',folder_id:'g'}],folders}).size,0);
});

// 앱 점검 07(이슈 #4488): lazy=true면 접힌 묶음의 속을 만들지 않고 data-lu-unfilled 표시만 둔다. only=키는 그 묶음 속만 돌려준다(펼치기 직전 채우기).
test('treeHtml lazy: 접힌 묶음은 속 없이 표시만, 열린 묶음은 그대로, only는 그 묶음 속만(통째 그리기와 같은 줄)',()=>{
  const docs=[doc('x1','a'),doc('x2','a'),doc('y1','b')];
  const out=m.buildTree(base({docs}));
  const esc=s=>String(s);
  const opts={isOpen:k=>k===out[1]?.key,showAll:()=>false,fileHtml:d=>`<article data-id="${d.id}"></article>`,esc,kindKey:k=>k};
  const full=m.treeHtml(out,opts),lazy=m.treeHtml(out,{...opts,lazy:true});
  assert.equal((full.match(/<article/g)||[]).length,3,'lazy가 아니면 접힌 속도 그대로 만든다(옛 동작)');
  assert.doesNotMatch(full,/data-lu-unfilled/);
  const closed=out.filter(n=>n.key!==out[1]?.key),openFiles=out[1]?out[1].files.length:0;
  assert.equal((lazy.match(/<article/g)||[]).length,openFiles,'접힌 묶음의 줄은 만들지 않는다');
  assert.equal((lazy.match(/data-lu-unfilled/g)||[]).length,closed.length,'접힌 묶음마다 표시 하나');
  for(const n of out){const body=m.treeHtml(out,{...opts,lazy:true,only:n.key});assert.deepEqual((body.match(/data-id="[^"]+"/g)||[]).map(x=>x.slice(9,-1)),n.files.map(d=>d.id),`only=${n.key}: 그 묶음의 줄만`);assert.doesNotMatch(body,/<summary/)}
  assert.equal(m.treeHtml(out,{...opts,lazy:true,only:'없는 키'}),'');
});
