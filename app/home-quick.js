import {holdToast as kptuHoldToast, notify} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import { createGoogleTask } from './quick-save.js';
import {sendNewTask, retryNewTask, dropNewTask, unsavedNewTasks, onNewTask} from './task-new.mjs';
import { inputLineHtml, inputLineSaveHtml, bindInputLine, syncInputLine } from './input-line.mjs'; // CAMPOS: 공용 입력 줄
import { createUploadBatch, mountBasketPicker } from './basket-upload.js';
import { dayKey } from './home-read-model.js';
import { newTaskDue } from './task-due.mjs';
import { whenInText } from './when-in-text.mjs';
// PERF-첫로딩 ③(S61-32): 클립 자리 답·개수 한도만 작은 task-files-ready.js에서 받는다. 파일 보내기(task-files.js sendTaskFilesBehind)는 그 큰 사슬을
// 첫 화면 전에 받지 않도록 [할 일]에서 클립이 보일 때 미리 받기 시작하고, 저장 때 그 받기를 기다린다(taskFilesModule).
import { taskFilesKnown, onTaskFilesReady, MAX_TASK_FILES } from './task-files-ready.js';
let taskFilesFlight=null;
const taskFilesModule=()=>taskFilesFlight||=import('./task-files.js').catch(e=>{taskFilesFlight=null;throw e;});

// QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰', '잊지 말기는 입력한 자체를 없애'): 이 빠른 입력칸은 [할 일] 화면에만 있다.
//   - [할 일] 화면 입력칸(UI-할일입력). 넣는 할 일은 오늘(KST) 기한, 같은 만들기 길(quick-save.js createGoogleTask).
// 옛 홈 막대([잊지 말기 ▾ | 할 일] + 잊지 말기 칩)와 잊지 말기 화면의 손 입력칸은 부르는 곳째 지웠다.
// NQ1(2026-12-09 사용자 결정 요청 3950 '노트 빠른 입력창 안씀 … 없애줘'): 노트 목록 입력칸(옛 노트 모드)도 부르는 곳째 지웠다 —
// 노트는 보기 탭 줄 [+ 새 노트](basket-notes.js)가 처음부터 큰 쓰기 창을 연다.
// TASK-넣자마자보임(2026-12-25 사용자 지적): 엔터를 누르면 줄이 목록에 바로 보이고 입력칸은 비워져 이어서 쓸 수 있다. 저장은 뒤에서 차례로 간다(task-new.mjs).
// 저장하지 못하면 쓴 글이 든 그 줄에 '저장 안 됨 [다시 시도]'가 남는다. 줄을 보일 목록이 없으면(구글 연결 안내 등) 글을 입력칸으로 돌려준다.
//   readTasks: 지금 구글 목록 새로 읽기, knownIds: 목록에 이미 있는 번호(들어갔는지 모르는 저장을 다시 보내기 전에 견준다), rowShown(id): 그 줄이 목록에 있는지.
export function mountQuick({root, readTasks, knownIds=()=>[], rowShown=()=>true, idPrefix="tasks"}) {
  const box=root.querySelector('.home-quick-placeholder');
  box.removeAttribute('aria-hidden'); box.className='home-quick'; box.dataset.homeQuick='';
  // QUICK-한줄(2026-12-21 사용자 결정 '빠른 입력창은 1칸. 입력해도 한칸. 저장해도 한칸'): 카드는 입력칸 한 줄뿐이다. [추가] 단추·칸 아래 줄은 없고
  // 엔터(폰 자판의 엔터 포함)가 저장이다. '저장 중…'·결과는 카드 안 글자가 아니라 목록의 그 줄과 공용 작은 알림(#toast)으로 보여 카드 높이가 변하지 않는다.
  const quickScope=()=>{const c=window.KPTURuntime.context.read();return `${c?.user?.id||''}:${c?.workspace?.id||''}`;};
  let quickOwner=quickScope();
  const mode='task';
  // Whether the clip and drop take files for this save: a new task once the task-file table answers
  // (TASK-추가창파일, as ⋯ → 파일 붙이기; they go up after Google made the task).
  // TEST-홈빠른입력안정화: while this load's task-file table answer is not in, the clip's place is kept (unseen, unusable), so the
  // input does not narrow once the answer comes. A no frees the place.
  let taskFilesOn=false,taskFilesWait=false;
  const takesFiles=()=>taskFilesOn;
  let upload = createUploadBatch();
  // CAMPOS(요청 4407): 입력칸·칸 안 도구는 공용 입력 줄(input-line.mjs) 한 곳이 그린다. 첨부 클립은 칸 안 왼쪽 그대로.
  // QUICK-추가칸안(2026-12-27 사용자 지적 '추가 버튼은 없고 크게 버튼만 있네'): [추가]는 칸 안 오른쪽 끝(⤢ 다음)에 늘 있다. 칸 아래 줄은 없어 카드는 늘 한 줄(QUICK-한줄 그대로).
  const quickDetailTool=`<button type="button" class="icon-btn ds-iline-tool" data-quick-detail aria-label="상세 설정으로 추가" aria-haspopup="dialog"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  box.innerHTML=inputLineHtml({className:'home-quick-entry',input:`<div class="home-quick-input-wrap"><div data-quick-file-picker hidden></div><textarea data-quick-input aria-label="빠른 입력" rows="1" placeholder="할 일을 입력하세요"></textarea></div>`,tools:quickDetailTool+inputLineSaveHtml({label:'추가',attrs:'data-quick-save'})})+`<div data-quick-basket-options hidden><div data-quick-files></div></div>`;
  const input=box.querySelector('[data-quick-input]');
  const pickerFiles=mountBasketPicker(box.querySelector('[data-quick-file-picker]'),{id:idPrefix+'QuickBasketFiles',filesHost:box.querySelector('[data-quick-files]'),dropTarget:box,pasteTarget:input,isActive:()=>takesFiles(),getBatch:()=>upload,isBusy:()=>false,onError:message=>{say(message);},onChange:()=>paint()});
  // NOTE-입력줄높이(S71-67, 사용자 결정 2026-11-26 'B인데 위로 화살표는 추가로'): the clip is the input's own left icon at every width.
  // One row = [입력칸(📎 … ⤢)] [추가]; the two are one height (ui-standard.css 'NOTE-입력줄높이', --quick-row-h).
  function paint(){
    pickerFiles.render();syncInputLine(input);
    // BIZ-저장먼저닫기 2차(S59-10): the files of a save always go to the note's or task's own line behind (the input gets a fresh batch
    // at once), so the input never holds a saved or unconfirmed batch and never locks.
    box.dataset.mode=mode; input.rows=1;
    input.placeholder='할 일을 입력하세요';
    const filesWait=!takesFiles()&&taskFilesWait;
    const filePicker=box.querySelector('[data-quick-file-picker]');filePicker.hidden=!takesFiles()&&!filesWait;filePicker.toggleAttribute('data-quick-files-wait',filesWait);
    // TASK-추가창파일: a task takes up to 10 files (the ⋯ → 파일 붙이기 limit); say where they go.
    const fileHint=box.querySelector('[data-basket-hint]');if(fileHint)fileHint.textContent=`파일당 100MB · ${MAX_TASK_FILES}개까지 · 추가하면 Drive "자료실/할 일 첨부"에 올라갑니다`;
    box.querySelector('[data-quick-basket-options]').hidden=!takesFiles()||!upload.entries.length;
  }
  bindInputLine(input); // CAMPOS: 글이 비면 [추가] 흐림(입력·저장 뒤 비움은 paint()가 다시 맞춘다)
  // The clip shows in [할 일] only when the task-file table answers for this owner (only a yes is kept). The [할 일] screen's input does
  // not ask itself: the task list below it reads the table anyway, and its answer (onTaskFilesReady, a failed read too) turns the clip on.
  const filesAnswer=on=>{taskFilesWait=false;if(on){taskFilesOn=true;void taskFilesModule().catch(()=>{});}paint();};
  const checkTaskFiles=()=>{
    if(taskFilesOn)return;
    if(taskFilesKnown()){filesAnswer(true);return;}
    taskFilesWait=true;paint();
  };
  onTaskFilesReady((owner,yes)=>{if(taskFilesOn||!owner||owner!==window.KPTURuntime.context.read()?.user?.id)return;if(yes)checkTaskFiles();else if(taskFilesWait)filesAnswer(false);});
  const taskRuntime=window.KPTURuntime;
  function say(message){const toast=document.querySelector('#toast');if(!toast)return;toast.textContent=message;kptuHoldToast(toast)}
  const ownerNow=()=>taskRuntime.context.read()?.user?.id||'';
  const sent=new Map(); // 이 칸에서 보낸 것(임시 번호 → 고른 파일). 저장되면 파일을 그 할 일의 뒤 줄로 넘기고 지운다.
  // BIZ-저장먼저닫기 3차(S59-18): 할 일이 생기면 고른 파일은 그 할 일의 뒤 줄로 넘긴다 — 진행·끝·못 올림·[다시 올리기]는 하단바 위 한 줄 하나(task-files.js
  // sendTaskFilesBehind). 그래서 파일이 있으면 위쪽 작은 알림은 띄우지 않는다.
  function sendFiles(task,files){
    // 보통은 클립이 보일 때 이미 받았다. 받기에 실패하면 파일이 말없이 사라지지 않게 알린다(할 일 자체는 이미 저장됨).
    taskFilesModule().then(m=>m.sendTaskFilesBehind({task,files,count:0,rt:taskRuntime})).catch(()=>{say('파일 보내기 프로그램을 받지 못했어요. 할 일은 저장됐어요. 할 일 ⋯ → 파일 붙이기로 다시 붙여 주세요.');});
  }
  function saveTask(){
    const ctx=taskRuntime.context.read();if(!ctx?.user?.id||!ctx?.workspace?.id)return;
    const title=input.value.trim();if(!title)return;
    const files=takesFiles()?upload.entries.filter(e=>e.kind!=='success').map(e=>e.file):[];
    if(files.length>MAX_TASK_FILES){say(`한 할 일에는 파일을 ${MAX_TASK_FILES}개까지 붙일 수 있습니다.`);return}
    // S50-35: 기한은 오늘(task-due.mjs newTaskDue 한 곳). 다시 보낼 때도 처음 정한 오늘 그대로다.
    const made=sendNewTask({title,due:newTaskDue('',dayKey(Date.now())),owner:ctx.user.id,read:readTasks,knownIds:knownIds(),
      send:body=>createGoogleTask({...body,quick:true,expectedSessionEpoch:taskRuntime.session.epoch()})});
    sent.set(made.key,files);
    input.value='';if(files.length)upload=createUploadBatch();paint();say('저장 중…');
  }
  onNewTask(e=>{
    if(!sent.has(e.key)||(e.owner!==ownerNow()&&e.type!=='drop'))return;
    if(e.type==='drop'){sent.delete(e.key);return}
    if(e.type==='saved'){
      const files=sent.get(e.key);sent.delete(e.key);
      if(files.length)sendFiles(e.task,files);else say('할 일을 추가했습니다.');
      window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed',{detail:{source:'created',task:e.task}}));
    }else if(e.type==='failed'){
      // 줄을 보일 목록이 없다(구글 연결 안내 등): 줄 대신 글을 입력칸으로 돌려준다. 다음 글을 쓰고 있으면 그대로 두고 알림의 [다시 시도]로.
      if(!rowShown(e.key)&&!input.value&&!sent.get(e.key).length){input.value=e.task.title;dropNewTask(e.key);paint();say('할 일을 저장하지 못했어요. '+e.error);return}
      notify('할 일을 저장하지 못했어요. '+e.error,{error:true,record:false,actions:[{label:'다시 시도',run:({close})=>{close();retryNewTask(e.key)}}]});
    }
  });
  const save=()=>saveTask();
  // 누르는 동안 입력칸이 초점을 잃지 않아 폰 자판이 그대로 있다(이어 쓰기). 빈 칸에서 누르면 입력칸으로 간다.
  const addBtn=box.querySelector('[data-quick-save]');
  addBtn.addEventListener('pointerdown',e=>e.preventDefault());addBtn.addEventListener('mousedown',e=>e.preventDefault());
  addBtn.onclick=()=>{if(input.value.trim())save();else input.focus();};
  // UI-할일빠른추가상세: [할 일] 화면의 입력 칸 안 오른쪽 끝 [+]는 새 창 없이 일정 화면의 기존 [할 일 등록] 창(프로젝트·날짜 등)을 연다.
  // 입력한 글은 그 창의 제목으로 미리 채운다. 입력 칸 글은 그 창에서 저장될 때 비운다(같은 글이 두 번 남지 않게). 저장 경로는 기존 그대로.
  const detailBtn=box.querySelector('[data-quick-detail]');
  if(detailBtn){
    let detailTitle=null;
    detailBtn.onclick=async()=>{
      const title=input.value.trim();
      try{
        await window.KPTUDeferredFeatures?.loadView?.('calendar');
        if(!window.KPTUEventCreate?.open)throw new Error('missing');window.KPTUEventCreate.open({title,when:whenInText([title])}); // 요청 4814: 글 속 날짜로 처음부터
        document.querySelector('#eventModal [data-event-mode="task"]')?.click();
        document.querySelector('#eventTitle')?.dispatchEvent(new Event('input',{bubbles:true}));
        detailTitle=title||null;
      }catch(e){say('상세 설정 창을 열지 못했어요. 잠시 뒤 다시 눌러 주세요.');}
    };
    // 창에서 저장되면 입력 칸 글을 비운다.
    window.addEventListener('kptu:google-tasks-changed',()=>{if(detailTitle!==null&&input.value.trim()===detailTitle){input.value='';detailTitle=null;paint();}});
    window.addEventListener('kptu:dialog-closed',e=>{if(e.detail?.modal?.id==='eventModal')setTimeout(()=>{detailTitle=null;},0);});
  }
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();void save();}});
  // 저장 중에는 새로고침을 막고, 저장 못 한 줄·쓰던 글이 있으면 묻는다.
  window.addEventListener('kptu:before-reload',e=>{const left=unsavedNewTasks(ownerNow());if(left.some(x=>x.state==='saving'))e.preventDefault();else if(left.length||input.value.length||upload.entries.some(e=>e.kind!=='success'))e.detail.otherDraft=true;});
  window.addEventListener('kptu:session-changed',()=>{const nextOwner=quickScope();if(nextOwner===quickOwner)return;quickOwner=nextOwner;taskFilesOn=false;sent.clear();input.value='';upload=createUploadBatch();paint();checkTaskFiles();});
  input.setAttribute('aria-label','오늘 할 일 입력');box.dataset.taskOnly='';
  // Phone (ui-standard.css): this box is docked above the bottom tabs. Its height keeps the
  // last card and the toast clear of it.
  new ResizeObserver(()=>{const height=box.getBoundingClientRect().height;if(height)document.documentElement.style.setProperty('--kptu-quick-dock',Math.ceil(height)+'px');}).observe(box);
  paint();checkTaskFiles();
}
