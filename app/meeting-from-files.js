// MEET-파일로만들기(2026-10-17 사용자 결정): 회의 [+] 창의 [파일·글로 만들기].
// 회의자료·회의결과 파일(HWP·PDF 여러 개)과 붙여 넣은 결과 글을 회의별로 묶어 미리보기 표로 보이고, [만들기]로 한 번에 만든다.
// - 묶음 판단은 순수 함수(meeting-file-parse.mjs), 결과 파일 본문 읽기는 meeting-file-text.js(이 기기 안에서만).
// - 저장은 기존 경로만 쓴다: 회의 행은 회의 결과 창과 같은 app_meetings REST(POST·PATCH, owner RLS),
//   파일은 회의자료 올리기와 같은 meeting-files Edge(자료실 '회의자료' 등록 포함). DB·Edge 변경 없음.
// - 이 모듈은 #mffPanel 한 곳만 그린다. 창 열기·닫기·직접 쓰기 칸은 team.js가 그대로 맡고,
//   어느 쪽을 보일지는 #meetingModal의 data-create-mode(이 모듈이 정함)와 meeting-ui.css가 정한다.
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {parseKey,roleOf,splitPasted,firstLineKey,mergeKey,matchKind,kindCandidates,nameKey,groupItems,findExisting,appendResult} from './meeting-file-parse.mjs';
import {readFileText,createHwpReader,kindOf} from './meeting-file-text.js';
import {fileLine,bindDropTarget} from './meeting-compact.js';
import {seoulDateKey,toMeetingISO} from './meeting-time.js';
import {announceRecordSaved} from './record-saved.js';
import {readTextLater} from './document-text-read.js'; // SEARCH ②: 올린 파일 안 글자를 서버가 한 번 읽어 둠
import {uploadTimeoutMs} from './upload-budget.mjs'; // UPLOAD-올리기안됨: 올리기 시간 한도 한 곳
import {sendUploadApi} from './upload-send.mjs';
import {regularNames} from './meeting-name-sorts.mjs';
import {peekSorts} from './meeting-name-sorts.js';
import {paintUploadLine,watchUploads,announceDock} from './upload-progress.js';
import {sendFailLine} from './meeting-send.mjs'; // BIZ-저장먼저닫기 3차: 못 넘긴 묶음의 한 줄 글('자료 n개 못 올렸어요')
import {sameVersionFilter} from './meeting-join-model.mjs'; // REC-한회의로잇기 PR-3: 회의 결과 칸은 읽은 판 그대로일 때만 쓴다
import {word} from './brand/brand.mjs';

(()=>{
'use strict';
if(window.__KPTU_MEETING_FROM_FILES__)return;
window.__KPTU_MEETING_FROM_FILES__=true;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MAX_FILE=100*1024*1024;
const ROLE_LABEL={result:'결과',material:'자료'};

let files=[],textItems=[],lastText='',seq=0,saving=false,generation=0,hwp=null,readQueue=Promise.resolve(),typingTimer=0,checking=0;
const confirmed=new Set(),opened=new Map(),renderedOpen=new Map(),textOverride=new Map(),textSaved=new Map();
let runMessage='',painting=false;

const modal=()=>$('#meetingModal');
const rt=()=>window.KPTURuntime;
const meetings=()=>window.KPTUTeamData?.meetings?.()||[];
const kinds=()=>[...new Set(meetings().map(m=>String(m.series_name||m.title||'').trim()).filter(Boolean))];
// handed: 회의 글이 저장된 뒤 공용 뒤 줄로 넘긴 파일(BIZ-저장먼저닫기 3차) — 이 창에서는 끝난 것으로 보고 다시 보내지 않는다(못 올리면 아래 한 줄의 [다시 올리기]).
const isSaved=item=>item.kind==='file'?item.handed:textSaved.has(item.text);
const shortDate=v=>v?v.slice(2).replace(/-/g,'.'):'';
function toast(message){const t=$('#toast');if(!t)return;t.textContent=message;kptuHoldToast(t)}

function install(){
  const host=modal();
  if(!host||$('#mffPanel'))return !!host;
  const head=host.querySelector('.modal-head');
  if(!head)return false;
  head.insertAdjacentHTML('afterend','<div class="meeting-create-modes ds-seg" role="group" aria-label="만드는 방법"><button type="button" class="ds-seg-btn" data-meeting-mode="manual" aria-pressed="true">직접 쓰기</button><button type="button" class="ds-seg-btn" data-meeting-mode="files" aria-pressed="false">파일·글로 만들기</button></div>');
  const modes=host.querySelector('.meeting-create-modes');
  modes.insertAdjacentHTML('afterend',`<section id="mffPanel" class="mff-panel" data-enter-save aria-label="파일·글로 회의 만들기">
<section class="mtg-group" aria-labelledby="mffFilesHead"><div class="mtg-group-head"><h3 id="mffFilesHead">파일</h3><button id="mffPick" class="mtg-add-plus icon-btn" type="button" aria-label="회의자료·회의결과 파일 선택">+</button><input id="mffFiles" type="file" multiple accept=".hwp,.hwpx,.pdf" hidden></div>
</section>
<label class="mff-text-label">회의 결과 글 <span class="optional">붙여 넣기</span><textarea data-autogrow id="mffText" rows="5" placeholder="회의 결과 글을 붙여 넣으세요. 회의가 여럿이면 회의 제목 줄(예: 제5차 중앙집행위원회 결과 2025.10.15)로 나눠요."></textarea></label>
<div id="mffList" class="mff-list" aria-live="polite"></div>
<datalist id="mffKinds"></datalist>
<div class="modal-action-footer mff-footer"><div id="mffStatus" class="status" role="status"></div><button id="mffCreate" data-enter-save-submit class="primary wide" type="button" disabled>만들기</button></div>
</section>`);
  modes.addEventListener('click',e=>{const b=e.target.closest('[data-meeting-mode]');if(b)setMode(b.dataset.meetingMode,true)});
  $('#mffPick').onclick=()=>$('#mffFiles').click();
  $('#mffFiles').addEventListener('change',()=>{const input=$('#mffFiles'),picked=Array.from(input.files||[]);input.value='';void addFilesChecked(picked)});
  // 글이 바뀐 때만 다시 그린다. 글 칸을 떠나며 생기는 change는 초점이 옮겨 간 뒤에 그려서, 막 누른 표의 칸이 바뀌지 않게 한다.
  const textChanged=()=>{clearTimeout(typingTimer);if(($('#mffText')?.value||'')===lastText)return;rebuildText();paint()};
  $('#mffText').addEventListener('input',()=>{clearTimeout(typingTimer);typingTimer=setTimeout(textChanged,300)});
  $('#mffText').addEventListener('change',()=>{clearTimeout(typingTimer);typingTimer=setTimeout(textChanged,0)});
  $('#mffCreate').onclick=()=>void run();
  const list=$('#mffList');
  list.addEventListener('change',onListChange);
  list.addEventListener('click',onListClick);
  // 다시 그리는 동안 이어 쓰던 칸(아래 restoreFocus의 data-mff-pending)은 칸을 떠날 때 고친 값으로 반영한다.
  // 고친 글을 코드로 되돌려 넣은 칸은 브라우저가 change를 내지 않으므로 여기서 같은 반영 길(onListChange)로 보낸다.
  list.addEventListener('focusout',e=>{const f=e.target.closest?.('[data-mff-pending]');if(!f||painting||!f.isConnected)return;delete f.dataset.mffPending;if(f.value!==f.defaultValue)onListChange({target:f})});
  list.addEventListener('toggle',e=>{const row=e.target.closest?.('[data-mff-anchor]');if(row)opened.set(row.dataset.mffAnchor,row.open)},true);
  bindDropTarget($('#mffPanel'),files=>void addFilesChecked(files),()=>!saving&&mode()==='files');
  setMode('manual');
  return true;
}
const mode=()=>modal()?.dataset.createMode==='files'?'files':'manual';
function setMode(next,focus=false){
  const host=modal();if(!host)return;
  if(saving&&next!=='files')return;
  host.dataset.createMode=next==='files'?'files':'manual';
  host.querySelectorAll('[data-meeting-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.meetingMode===host.dataset.createMode)));
  if(next==='files'){paint();if(focus)$('#mffPick')?.focus()}
}

// UX-이미있는파일알림: 같은 이름·크기 파일이 내 작업공간에 있으면 넣기 전에 묻는다(same-file.js 공용). 찾지 못하면 그대로 넣는다.
// 묻고 찾는 동안(checking)은 고른 파일이 아직 목록에 없다. 그 사이 [만들기]를 누르면 파일이 조용히 빠진 채 저장되므로 본문 읽기와 같이 [만들기]를 잠근다(이슈 #3383).
async function addFilesChecked(picked){
  let keep=Array.from(picked||[]);if(!keep.length||saving)return;
  const gen=generation;checking++;paint();
  try{const {screenSameFiles}=await import('./same-file.js');keep=(await screenSameFiles(keep,{anchor:document.querySelector('#mffPanel')})).files}catch{}
  finally{if(gen===generation)checking--}
  if(gen!==generation)return; // 창을 닫았거나 새로 열었다
  if(keep.length)addFiles(keep);else paint();
}
function addFiles(picked){
  if(saving)return;
  const rejected=[];
  for(const file of picked||[]){
    if(file.size>MAX_FILE){rejected.push(file.name);continue}
    const item={id:'f'+(++seq),kind:'file',file,role:roleOf(file.name),fileKey:parseKey(file.name),bodyKey:null,text:'',read:'none',readNote:'',override:{},meetingId:null,handed:false,textSaved:false,error:''};
    files.push(item);
    if(item.role==='result')queueRead(item);
  }
  runMessage=rejected.length?`100MB가 넘는 파일은 뺐어요: ${rejected.join(', ')}`:'';
  paint();
}
function queueRead(item){
  if(item.read!=='none')return;
  if(!kindOf(item.file.name)){item.read='failed';item.readNote='PDF·HWP만 본문을 읽어요';return}
  item.read='reading';
  const gen=generation;
  readQueue=readQueue.then(async()=>{
    if(gen!==generation||!files.includes(item))return;
    if(kindOf(item.file.name)==='hwp'&&!hwp)hwp=createHwpReader();
    const result=await readFileText(item.file,{hwp});
    if(gen!==generation)return;
    item.text=result.text;item.readNote=result.error;item.read=result.text?'done':'failed';
    item.bodyKey=result.text?firstLineKey(result.text):null;
    paint();
  }).catch(err=>console.warn('meeting file read queue',err));
}
function rebuildText(){
  lastText=$('#mffText')?.value||'';
  const chunks=splitPasted(lastText);
  textItems=chunks.map((chunk,index)=>({id:'t'+index+':'+chunk.text.length,kind:'text',role:'result',text:chunk.text,key:chunk.key,override:textOverride.get(chunk.text)||{},meetingId:textSaved.get(chunk.text)||null}));
}

function plan(){
  const known=kinds(),all=meetings();
  // 파일 이름 속 회의 이름은 띄어쓰기·기호·꼬리말을 무시하고 등록된 종류와 맞춘다: 후보 1개면 그 종류로, 2개 이상이면 비워 두고 고르게 한다.
  for(const item of files){
    const cands=kindCandidates(item.file.name,known),fileKey={...item.fileKey};
    if(cands.length===1)fileKey.name=cands[0];
    item.cands=cands;
    item.key=mergeKey(fileKey,item.bodyKey);
    if(cands.length>1)item.key.name='';
  }
  return groupItems([...textItems,...files]).map(g=>{
    const items=[...g.results,...g.materials,...g.undecided];
    const matched=matchKind(g.name,known),kind=matched||g.name;
    const saved=items.find(i=>i.meetingId)?.meetingId||null;
    const existing=saved?(all.find(m=>m.id===saved)||{id:saved}):findExisting({name:kind,round:g.round,date:g.date},all,seoulDateKey);
    const date=g.date||(existing?.meeting_at?seoulDateKey(existing.meeting_at):'');
    const done=items.length>0&&items.every(isSaved);
    const error=items.find(i=>i.error&&!isSaved(i))?.error||'';
    let state='ready',note=existing?'기존 회의에 결과·자료 더하기':'새로 만들기';
    if(done){state='done';note=existing?'더했어요':'만들었어요'}
    else if(g.undecided.length){state='pick';note='결과인지 자료인지 선택해 주세요'}
    else if(!g.results.length){state='no-result';note='결과를 더해 주세요'}
    else if(!kind){state='pick';note='회의 종류를 선택해 주세요'}
    else if(!existing&&!date){state='pick';note='날짜를 선택해 주세요'}
    else if(!existing&&!matched&&!confirmed.has(nameKey(kind))){state='new-kind';note='처음 보는 회의명이에요'}
    if(error&&state==='ready')note='실패 · '+error;
    const reading=g.results.some(i=>i.kind==='file'&&i.read==='reading');
    const candidates=kind?[]:[...new Set(items.flatMap(i=>i.cands||[]))];
    if(state==='pick'&&candidates.length>1&&!g.undecided.length)note='회의 종류 후보가 여럿이에요. 선택해 주세요';
    return {...g,candidates,items,anchor:items[0]?.id||g.key,kind,isNew:!matched,existing,date,state,note,reading};
  });
}

function rowHtml(g){
  const done=g.state==='done',locked=done||saving;
  const open=opened.has(g.anchor)?opened.get(g.anchor):['pick','new-kind','no-result'].includes(g.state);
  renderedOpen.set(g.anchor,open);
  const result=g.results.length?'있음':'없음';
  const label=[g.date||'날짜 없음',g.kind||'종류 없음',g.round?g.round+'차':'',`자료 ${g.materials.length}개`,`결과 ${result}`,g.note].filter(Boolean).join(', ');
  const fileRows=g.items.map(item=>{
    if(item.kind==='text'){const first=item.text.split('\n').find(Boolean)||'';return `<div class="file-line mff-text-line"><span class="file-kind" data-kind="other" aria-hidden="true">글</span><span class="file-line-main"><b>${esc(first.slice(0,60))}</b><small>붙여 넣은 결과 글 · ${item.text.length}자</small></span><span class="file-line-state">결과</span></div>`}
    const meta=item.role==='result'?({done:'본문을 결과 칸에 넣어요',failed:(item.readNote||'본문 못 읽음')+' · 파일만 첨부'}[item.read]||''):'';
    const state=item.handed?'올리는 중':item.error?'실패':'';
    const end=locked||item.handed?'':`<select class="mff-role" data-mff-role="${esc(item.id)}" aria-label="${esc(item.file.name)} 결과·자료 선택">${item.role?'':'<option value="" selected>선택</option>'}<option value="result"${item.role==='result'?' selected':''}>결과</option><option value="material"${item.role==='material'?' selected':''}>자료</option></select><button class="icon-btn file-line-x" type="button" data-mff-remove="${esc(item.id)}" aria-label="${esc(item.file.name)} 빼기">×</button>`;
    return fileLine({name:item.file.name,meta,state:item.error?'error':item.handed||item.read==='reading'?'uploading':'',label:state||(locked?ROLE_LABEL[item.role]||'':''),end,attrs:` data-mff-item="${esc(item.id)}"`});
  }).join('');
  const fields=`<div class="mff-fields"><label>종류<input type="text" data-mff-field="name" list="mffKinds" value="${esc(g.kind)}" autocomplete="off"${locked?' disabled':''}></label><label>차수<input type="number" min="1" inputmode="numeric" data-mff-field="round" value="${esc(g.round||'')}"${locked?' disabled':''}></label><label>날짜<input type="date" data-mff-field="date" value="${esc(g.date)}"${locked?' disabled':''}></label></div>`;
  const confirm=g.state==='new-kind'&&!saving?`<p class="mff-confirm">"${esc(g.kind)}"은 처음 보는 회의명이에요. <button type="button" class="secondary" data-mff-confirm="${esc(g.kind)}">새 종류로 만들기</button></p>`:'';
  const choose=g.candidates.length>1&&!locked?`<p class="mff-confirm">회의 종류 후보: ${g.candidates.map(c=>`<button type="button" class="secondary" data-mff-candidate="${esc(c)}">${esc(c)}</button>`).join(' ')}</p>`:'';
  return `<details class="mff-row" data-mff-anchor="${esc(g.anchor)}" data-state="${g.state}"${open?' open':''}><summary aria-label="${esc(label)}"><span class="mff-cell mff-date">${esc(shortDate(g.date)||'—')}</span><span class="mff-cell mff-kind">${esc(g.kind||'—')}</span><span class="mff-cell mff-round">${esc(g.round?g.round+'차':'—')}</span><span class="mff-cell mff-count">${g.materials.length}</span><span class="mff-cell mff-result" data-has="${g.results.length?1:0}">${result}</span><span class="mff-note">${esc(g.note)}</span></summary><div class="mff-body">${choose}${confirm}${fields}<div class="mtg-file-list">${fileRows}</div></div></details>`;
}

// UI-올리기진행표시 ②: 올리는 파일 줄 안에 공용 막대 + % + ✕(paintUploadLine). 창을 닫았거나 다른 화면이면 하단바 위 한 줄.
// BIZ-저장먼저닫기 3차: 뒤 줄로 넘긴 파일(handed)도 창이 열려 있는 동안은 그 줄 안에 그린다(올리는 표시가 열쇠 — 끝나면 지워진다).
function paintMffUploads(){
  $('#mffList')?.querySelectorAll('[data-mff-item]').forEach(row=>{const item=files.find(i=>i.id===row.dataset.mffItem);paintUploadLine(row,item?.handed?item.file:null)});
}
watchUploads(()=>{if(files.some(i=>i.handed)&&!modal()?.classList.contains('hidden'))paintMffUploads()});
function paint(){
  const list=$('#mffList');if(!list)return;
  painting=true;try{paintList(list)}finally{painting=false}
}
function paintList(list){
  // 사람이 방금 연·접은 행은 브라우저의 toggle 알림이 오기 전에 다시 그려질 수 있다(알림은 비동기). 그려 둔 모양과 다른 행은
  // 사람이 바꾼 것이므로 지금 화면에서 직접 읽어 기억한다(알림만 믿으면 연 행이 닫힌 채 그려져 칸이 숨는다).
  list.querySelectorAll('[data-mff-anchor]').forEach(row=>{const id=row.dataset.mffAnchor;if(renderedOpen.has(id)&&row.open!==renderedOpen.get(id))opened.set(id,row.open)});
  renderedOpen.clear();
  const focus=document.activeElement&&list.contains(document.activeElement)?focusKey(document.activeElement):null;
  const groups=plan();
  // S53-20 MTG-비정기회의접기: 종류 칸 추천 목록에는 정기 회의명만(비정기·지운 회의명은 안 보임, 회의명 창에서 정리를 읽은 뒤). 이미 있는 회의와 맞추기(kinds)는 모두 그대로.
  const sorted=peekSorts()?.status==='ok'?peekSorts().sorts:null; // 이미 읽은 정리만 쓴다(이 창을 연다고 서버에 묻지 않음)
  // S57-14: 정리를 읽었으면 회의명 고르기 창과 같은 이름·같은 순서(조직 순서 → 조직 안 순서, 미리 넣은 회의 포함). 추천 목록이라 머리글은 없다.
  const dl=$('#mffKinds');if(dl)dl.innerHTML=(sorted?regularNames(meetings().map(m=>({name:String(m.series_name||m.title||'').trim(),at:String(m.meeting_at||'')})),sorted):kinds()).map(k=>`<option value="${esc(k)}"></option>`).join('');
  list.innerHTML=groups.length?`<div class="mff-head" aria-hidden="true"><span>날짜</span><span>종류</span><span>차수</span><span>자료</span><span>결과</span></div>${groups.map(rowHtml).join('')}`:'<p class="mtg-empty">파일을 선택하거나 결과 글을 붙여 넣으면 회의별로 묶어 보여 줘요.</p>';
  if(focus)restoreFocus(focus);
  paintMffUploads();
  const ready=groups.filter(g=>g.state==='ready'),reading=checking>0||groups.some(g=>g.reading)||files.some(i=>i.read==='reading');
  const skipped=groups.filter(g=>!['ready','done'].includes(g.state)).length,retry=ready.some(g=>g.items.some(i=>i.error));
  const button=$('#mffCreate');
  button.disabled=saving||reading||!ready.length;
  button.textContent=saving?'만드는 중…':ready.length?`회의 ${ready.length}건 ${retry?'다시 ':''}만들기`:'만들기';
  if(saving||reading)button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');
  const status=$('#mffStatus');
  status.textContent=runMessage||(skipped&&!saving?`확인이 필요한 ${skipped}건은 만들지 않아요`:'');
  status.className='status'+(runMessage&&/실패/.test(runMessage)?' error':'');
  const text=$('#mffText');if(text)text.readOnly=saving||textSaved.size>0;
  const pick=$('#mffPick');if(pick)pick.disabled=saving;
}
// STAB-회의자료이름시험: 결과 파일 본문 읽기가 끝나면 표를 다시 그린다. 그때 사람이 종류·차수·날짜 칸에 쓰던 글(아직 반영 전)이
// 처음 값으로 돌아가 사라지던 문제 — 초점과 함께 쓰던 글·커서도 새 칸에 옮기고, 반영은 칸을 떠날 때(focusout) 한다.
function focusKey(el){
  const row=el.closest('[data-mff-anchor]');
  if(el.dataset.mffRole)return {sel:`[data-mff-role="${CSS.escape(el.dataset.mffRole)}"]`};
  if(el.dataset.mffField&&row){
    const typed=el.value!==el.defaultValue?el.value:null;
    let caret=null;try{caret=[el.selectionStart,el.selectionEnd]}catch{}
    return {sel:`[data-mff-field="${el.dataset.mffField}"]`,items:groupIds(row),typed,caret};
  }
  if(row&&el.matches('summary'))return {sel:'summary',items:groupIds(row)};
  return null;
}
function groupIds(row){return [...row.querySelectorAll('[data-mff-item]')].map(n=>n.dataset.mffItem).concat(row.dataset.mffAnchor)}
function restoreFocus(key){
  const list=$('#mffList');
  if(!key.items){list.querySelector(key.sel)?.focus({preventScroll:true});return}
  const row=[...list.querySelectorAll('[data-mff-anchor]')].find(r=>key.items.includes(r.dataset.mffAnchor)||groupIds(r).some(id=>key.items.includes(id)));
  const el=row?.querySelector(key.sel);
  if(!el)return;
  if(key.typed!=null&&!el.disabled){el.value=key.typed;el.dataset.mffPending='1'}
  el.focus({preventScroll:true});
  if(key.typed!=null&&key.caret?.[0]!=null)try{el.setSelectionRange(key.caret[0],key.caret[1])}catch{}
}
function rowItems(row){
  const groups=plan(),g=groups.find(x=>x.anchor===row.dataset.mffAnchor);
  return g?g.items:[];
}
function onListChange(e){
  if(saving)return;
  const role=e.target.closest('[data-mff-role]');
  if(role){const item=files.find(i=>i.id===role.dataset.mffRole);if(item){item.role=role.value;if(item.role==='result')queueRead(item);paint()}return}
  const field=e.target.closest('[data-mff-field]');
  if(!field)return;
  delete field.dataset.mffPending;
  const row=field.closest('[data-mff-anchor]'),name=field.dataset.mffField;
  const value=name==='round'?(Number(field.value)>0?Math.floor(Number(field.value)):null):field.value.trim();
  for(const item of rowItems(row)){
    item.override={...item.override,[name]:value};
    if(item.kind==='text')textOverride.set(item.text,item.override);
  }
  opened.set(row.dataset.mffAnchor,true);
  paint();
}
function onListClick(e){
  if(saving)return;
  const remove=e.target.closest('[data-mff-remove]');
  if(remove){files=files.filter(i=>i.id!==remove.dataset.mffRemove);paint();$('#mffPick')?.focus();return}
  const candidate=e.target.closest('[data-mff-candidate]');
  if(candidate){
    const row=candidate.closest('[data-mff-anchor]');
    for(const item of rowItems(row)){item.override={...item.override,name:candidate.dataset.mffCandidate};if(item.kind==='text')textOverride.set(item.text,item.override)}
    opened.set(row.dataset.mffAnchor,true);paint();return;
  }
  const confirm=e.target.closest('[data-mff-confirm]');
  if(confirm){confirmed.add(nameKey(confirm.dataset.mffConfirm));paint()}
}

async function api(path,options){const runtime=rt();if(!runtime?.api)throw new Error('공용 런타임을 불러오지 못했어요.');return runtime.api(path,options)}
async function saveGroup(g,scope){
  let meetingId=g.existing?.id||null;
  const pendingText=g.results.filter(i=>i.kind==='text'?!textSaved.has(i.text):!i.textSaved&&i.text).map(i=>i.text);
  const combined=pendingText.join('\n\n');
  const markText=id=>{for(const i of g.results){if(i.kind==='text')textSaved.set(i.text,id);else if(i.text)i.textSaved=true}};
  if(!meetingId){
    const rows=await api('/rest/v1/app_meetings',{method:'POST',prefer:'return=representation',body:{workspace_id:scope.workspace,project_id:null,title:g.kind,series_name:g.kind,round_no:g.round||null,meeting_at:toMeetingISO(`${g.date}T${g.time||'00:00'}`),notes:'',transcript_text:combined,result_status:'final',finalized_at:new Date().toISOString(),created_by:scope.user}});
    const row=rows?.[0];if(!row?.id)throw new Error('저장된 회의를 확인하지 못했어요.');
    meetingId=row.id;
    for(const i of g.items)i.meetingId=meetingId;
    markText(meetingId);
    announceRecordSaved({kind:'meeting',id:meetingId,project_id:null,day:seoulDateKey(row.meeting_at||g.date),title:g.kind,text:combined}); // MTG-기록겹침거르기: 새로 만든 사업 보고만
  }else{
    for(const i of g.items)i.meetingId=meetingId;
    // REC-한회의로잇기 PR-3(설계 docs/design/rec-join.md 3-5절): 회의 결과 칸은 읽은 판 그대로일 때만 쓴다. 그 사이 녹음 잇기 등으로 바뀌었으면
    // 새 글을 다시 읽어 그 뒤에 더한다(세 번까지) — 옛 글로 덮어 이은 글을 잃지 않게.
    if(combined){
      let saved=false;
      for(let i=0;i<3&&!saved;i++){
        const current=(await api(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(meetingId)}&workspace_id=eq.${encodeURIComponent(scope.workspace)}&select=id,transcript_text,updated_at`))?.[0];
        if(!current)throw new Error('기존 회의를 찾지 못했어요.');
        const next=appendResult(current.transcript_text,combined);
        if(next===String(current.transcript_text||'')){saved=true;break}
        const rows=await api(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(meetingId)}&workspace_id=eq.${encodeURIComponent(scope.workspace)}&select=id${sameVersionFilter(current.updated_at)}`,{method:'PATCH',prefer:'return=representation',body:{transcript_text:next,updated_at:new Date().toISOString()}});
        if(Array.isArray(rows)&&!rows.length&&current.updated_at!==undefined)continue;
        if(!Array.isArray(rows)||rows.length!==1)throw new Error(word('사업 보고 저장을 확인하지 못했어요.'));
        saved=true;
      }
      if(!saved)throw new Error('그 사이 회의가 계속 바뀌었어요. 잠시 뒤 다시 저장해 주세요.');
    }
    markText(meetingId);
  }
  return meetingId;
}
// BIZ-저장먼저닫기 3차(S59-18, 요청함 'BIZ-저장먼저닫기' 할 일 4): [만들기]는 회의 글(행·결과 글)만 먼저 저장하고 창을 닫는다. 회의자료·결과 파일은
// 새 사업 보고 [저장](1차)과 같은 들머리(library-upload.js KPTULibrary.sendForMeeting — 공용 뒤 줄 luBackTail, meeting-send.mjs)로 넘겨
// 뒤에서 하나씩 끝까지 올린다(화면을 옮겨도). 서버 입구는 예전 그대로 meeting-files(sendTo — 묶음 대상이 들고 가는 보내기). 진행·끝 글·[다시 올리기](못 올린 것만)는 하단바 위 한 줄.
// 자료실 올리기를 불러오지 못하면 그 한 줄에 까닭 + [다시 올리기]. 파일은 그 탭 메모리에만 둔다.
// 파일 하나를 그 회의로 올린다(공용 뒤 줄이 차례가 오면 부른다). 서버 입구·요청 모양은 예전 그대로: meeting-files에 meeting_id + 파일
// (그 회의의 Drive 폴더에 두고 자료실 '회의자료'로 등록). 한 회의의 Drive 폴더를 처음 만드는 일이 겹치지 않게 한 번에 한 파일씩(뒤 줄이 지킴).
// 다 보낸 뒤 답이 없으면 결과 불명(timeout·network_error)으로 던진다 — 저절로 다시 보내지 않고 [다시 올리기] 때 확인을 받는다.
const sendTo=meetingId=>async(file,{job=null,gone=()=>false}={})=>{
  const changed=()=>Object.assign(new Error('로그인 계정이 바뀌어 올리지 않았어요.'),{status:401,code:'session_changed'});
  if(gone())throw changed();
  let form=new FormData();
  try{
    form.append('meeting_id',meetingId);form.append('file',await rt().copyUploadFile(file));
    if(gone())throw changed();
    // UPLOAD-올리기안됨: 올리기는 불러오기 기본 15초 한도가 아니라 파일 크기에 맞춘 공용 올리기 한도로.
    const d=await sendUploadApi(rt(),'/functions/v1/meeting-files',{body:form,size:file.size,job,timeoutMs:uploadTimeoutMs(file.size)});
    if(d?.error)throw new Error(d.error);
    readTextLater(d?.document);job?.done?.();
    return d?.document||null;
  }catch(err){
    if(err?.code==='note_save_result_unknown')throw Object.assign(err,{code:err.via==='timeout'?'timeout':'network_error'});
    throw err;
  }finally{form.delete('file');form=null}
};
async function libraryReady(){
  const loader=window.KPTUViewLoader;
  if(loader?.load&&!loader.isLoaded?.('library'))await loader.load('library');
  if(!(await window.__KPTU_LIBRARY_UPLOAD_READY__)||typeof window.KPTULibrary?.sendForMeeting!=='function')throw new Error('업무 자료 업로드를 불러오지 못했어요.');
}
function sendBehind(send,ready=null){
  void Promise.resolve(ready||libraryReady()).then(()=>window.KPTULibrary.sendForMeeting(send.meeting,send.files)).catch(err=>{
    console.warn('meeting files hand-off failed',err?.message||err);
    announceDock({text:sendFailLine({badFiles:send.files.length}),note:'업무 자료 업로드를 불러오지 못했어요. 잠시 후 다시 올려 주세요.',error:true,ms:0,
      actions:[{label:'다시 올리기',aria:'못 올린 파일 다시 올리기',run:()=>sendBehind(send)}]});
  });
}
async function run(){
  if(saving||checking)return;
  const ready=plan().filter(g=>g.state==='ready');
  if(!ready.length)return;
  const context=rt()?.context?.read?.();
  const scope={workspace:context?.workspace?.id,user:context?.user?.id};
  if(!scope.workspace||!scope.user){runMessage='로그인 상태를 확인하지 못했어요.';paint();return}
  saving=true;runMessage='';paint();
  // 파일이 있으면 자료실 올리기를 미리 불러 둔다(글을 저장하는 동안).
  const library=ready.some(g=>g.items.some(i=>i.kind==='file'&&!isSaved(i)))?libraryReady():null;library?.catch(()=>{});
  let ok=0,fail=0;const sends=[];
  try{
    for(const g of ready){
      try{
        const id=await saveGroup(g,scope);ok++;
        // 글이 저장된 묶음의 파일만 넘긴다(글 저장이 실패한 묶음의 파일은 보내지 않고 창에 남긴다).
        const list=g.items.filter(i=>i.kind==='file'&&!isSaved(i));
        for(const i of list){i.handed=true;i.error=''}
        if(list.length)sends.push({meeting:{id,project_id:null,kind:'meeting',day:g.date||'',send:sendTo(id)},files:list.map(i=>i.file)});
      }
      catch(err){fail++;const msg=err?.message||'실패';for(const i of g.items)if(!isSaved(i)&&!i.error)i.error=msg}
      paint();
    }
  }finally{saving=false}
  for(const send of sends)sendBehind(send,library);
  try{await window.__KPTU_RELOAD_MEETINGS__?.()}catch(err){console.warn('meeting list refresh failed',err)}
  window.dispatchEvent(new CustomEvent('kptu:meetings-changed'));
  window.dispatchEvent(new CustomEvent('kptu:documents-changed'));
  const left=plan().filter(g=>g.state!=='done').length;
  if(!fail&&!left){
    // 파일을 뒤로 넘겼으면 진행·끝은 하단바 위 한 줄이 알린다(위쪽 작은 알림을 겹쳐 띄우지 않는다).
    if(!sends.length)toast(`회의 ${ok}건을 만들었어요.`);
    reset();
    modal()?.querySelector('[data-close="meetingModal"]')?.click();
    return;
  }
  runMessage=fail?`회의 ${ok}건 완료 · ${fail}건 실패. 실패한 묶음만 다시 만들 수 있어요.`:`회의 ${ok}건 완료 · 확인이 필요한 ${left}건은 남겨 두었어요`;
  paint();
}

function reset(){
  generation++;checking=0;clearTimeout(typingTimer);
  files=[];textItems=[];lastText='';confirmed.clear();opened.clear();renderedOpen.clear();textOverride.clear();textSaved.clear();runMessage='';
  const text=$('#mffText');if(text){text.value='';text.readOnly=false}
  // 읽던 것은 generation이 바뀌어 결과를 버린다. 숨은 편집기는 바로 닫는다(다음 읽기 때 새로 연다).
  hwp?.close();hwp=null;readQueue=Promise.resolve();
  paint();
}
// 사업 보고 칸을 [회의]가 아닌 것으로 바꾸면 이 길(회의 만들기)은 닫고 직접 쓰기로 돌아간다.
window.addEventListener('kptu:report-entry-kind',e=>{if(e.detail?.kind!=='meeting'&&mode()==='files')setMode('manual')});
window.addEventListener('kptu:dialog-opened',e=>{if(e.detail?.modal?.id!=='meetingModal'||saving)return;install();reset();setMode('manual')});
window.addEventListener('kptu:dialog-closed',e=>{if(e.detail?.modal?.id!=='meetingModal'||saving)return;generation++;checking=0;hwp?.close();hwp=null;readQueue=Promise.resolve()});
window.addEventListener('kptu:before-reload',e=>{if(saving)e.preventDefault();else if(files.length||textItems.length)e.detail.otherDraft=true});
install();
})();
