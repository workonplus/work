import {autoLink} from './video-embed.mjs';
import {emptyHtml,waitInlineHtml} from './wait-state.js';
// UI-모바일업데이트겹쳐보기: on a phone (760px or less) tapping a linked note in project or organization
// detail does not leave the screen. The record comes up as a card (sheet) over the detail; ✕, a tap outside the card, swiping
// the card's top down, Esc and the phone's back button close it, and the detail stays where it was (nothing under it changes).
// The sheet is a .modal, so mobile-modal-history.js gives it its one history entry (back closes it first, BUG-뒤로가기).
// [노트 열기] closes the sheet and then hands over to the screen's existing full open (the PC behaviour).
// It only shows what the detail already read (readLinkRecords: summary, original text, date); it reads and writes nothing.
import {formatSeoulTime} from './meeting-time.js';
import {noteMark,recordText,recordLocked,isNoteRecord,shownRecord,LOCKED_RECORD_TEXT} from './basket-link-records.js';
import {markdownSource} from './note-preview.mjs';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
import {mountLinkLine,detachLinkLine} from './link-line.js';
await partStyles('record-sheet');

const ID='kptuRecordSheet';
const phone=()=>typeof window.matchMedia==='function'&&window.matchMedia('(max-width:760px)').matches;
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=null;

export const recordSheetWanted=()=>phone();
export const recordSheetOpen=()=>!!state;

function install(){
  let sheet=document.getElementById(ID);
  if(!sheet){
    sheet=document.createElement('div');sheet.id=ID;sheet.className='modal record-sheet hidden';
    sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.setAttribute('aria-hidden','true');sheet.setAttribute('aria-labelledby',ID+'Title');
    sheet.innerHTML=`<div class="modal-card record-sheet-card" data-record-sheet-card><div class="record-sheet-head" data-record-sheet-grab><span class="record-sheet-grip" aria-hidden="true"></span><div class="record-sheet-titlebar"><h2 id="${ID}Title" data-record-sheet-title></h2><button type="button" class="icon-btn record-sheet-close" data-record-sheet-close aria-label="닫기">×</button></div><small data-record-sheet-meta></small></div><div class="record-sheet-body" data-record-sheet-body></div><div class="record-sheet-foot"><button type="button" class="secondary" data-record-sheet-full></button></div></div>`;
    sheet.addEventListener('click',onClick);sheet.addEventListener('keydown',onKey);
    const grab=sheet.querySelector('[data-record-sheet-grab]');
    grab.addEventListener('pointerdown',onDown);grab.addEventListener('pointermove',onMove);grab.addEventListener('pointerup',onUp);grab.addEventListener('pointercancel',onCancel);
    // Closed from outside (the shared back handling hides it directly): finish here.
    new MutationObserver(()=>{if(state&&sheet.classList.contains('hidden'))finish()}).observe(sheet,{attributes:true,attributeFilter:['class']});
  }
  // Last in the document so it sits over the detail it was opened from (same z-index, later wins) and back closes it first.
  if(!sheet.isConnected||sheet.nextElementSibling)document.body.append(sheet);
  return sheet;
}

// row: a readLinkRecords row. place: the project or organization name. trigger: the tapped line (focus returns there).
// onOpenFull: the existing full open (basket note or note view), run once the sheet's history entry is gone.
// S71-57 RECORD-잊지말기연결표시삭제: 노트가 아닌 기록은 제목 '기록'·표시 아이콘 없음·머리말에 출처 표시 없음(잊지 말기에서 왔어도 같다).
// RECORD-한줄: title·meta·summaryLabel = 조직 기록 [원문 보기](record-raw-view.js)처럼 연결 기록이 아닌 글을 같은 창으로 볼 때(표시 아이콘 없음).
// S69-95 NOTE-메모넓히기: memo = {type,id,title}이면 글 아래에 같은 메모 칸(memo-thread.js)을 붙인다(자료실 자료 창·담당조직 기록 창).
// 글이 비었고 메모 칸이 있으면 '없음' 대신 글 칸을 뺀다. fullLabel = 아래 [열기] 단추 글자(주면 그 글자, 없으면 기록 종류에 따른 옛 글자).
// source: 글이 온 곳 — {kind:'note'|'basket',id} = 그 노트(글자에 사진·넣은 기록 자리가 있을 때만 열면서 한 번 읽는다), {doc} = 이미 읽은 서식 본문(조직 기록).
// 노트 읽기와 같은 부품(note-read-body.js drawNoteText)으로 그 자리에 사진·넣은 기록을 보인다. 못 읽으면 글자 그대로.
let memoThread=null;
const PLACES=/\[사진(?::[^\]\n]*)?\]|\[넣은 기록\]|!\[[^\]\n]*\]\(drive:/;
async function drawSource(box,source,raw,{from,isCurrent}){
  const [read,data]=await Promise.all([import('./note-read-body.js'),source.id?import('./basket-data.js'):null]);
  const note=!source.id?{id:'',raw_text:raw,doc:source.doc,attachments:[]}:await (source.kind==='note'?data.readNoteDoc:data.readBasketNote)(source.id);
  if(!note)throw new Error('gone');
  if(!isCurrent())return;
  if(source.kind==='note'&&recordLocked({note_kind:'note',note_folder:note.metadata})){box.textContent=LOCKED_RECORD_TEXT;return}
  await read.drawNoteText(box,note,{from,isCurrent});
}
export function openRecordSheet({row,place='',trigger=null,onOpenFull=null,title:ownTitle=null,meta=null,summaryLabel='기록 요약',memo=null,fullLabel=null,tie=null,gather=null,memoLine=false,source=null,history:back=false,reuse=false}={}){
  if(!row)return false;
  row=shownRecord(row); // S69 보드잠금가림 전수: 잠긴 폴더 노트면 제목·요약·원문 대신 '잠김'만
  const sheet=install();if(state)close({focus:false,immediate:true});
  if(back)sheet.dataset.kptuHistoryAll='1';else delete sheet.dataset.kptuHistoryAll; // LINK: 연결에서 연 창·담당조직 기록 창은 PC에서도 뒤로 한 번 = 닫기
  // LINK(요청 4325): 아래 '연결' 줄의 끝점 — 담당조직 기록, 또는 부른 쪽이 준 것(밑줄·메모의 [연결 N개 보기]·업무 자료).
  const ties=tie||(memo?.type==='org_record'||memo?.type==='record_link'?{type:memo.type,ref:memo.id,title:memo.title}:null); // 요청 4977: 사진·파일을 넣어 저장한 기록(연결 기록)에도
  const note=isNoteRecord(row),summary=recordText(row)||'',raw=String(row.raw_text??''),title=note&&String(row.title||'').trim()?row.title:(note?'노트':'기록');
  const date=Number.isFinite(Date.parse(row.occurred_at))?formatSeoulTime(row.occurred_at,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}):'';
  sheet.querySelector('[data-record-sheet-title]').innerHTML=ownTitle!=null?`<span>${escape(ownTitle)}</span>`:(note?`${noteMark('record-sheet-mark')} <span>${escape(title)}</span>`:`<span>${escape(title)}</span>`);
  sheet.querySelector('[data-record-sheet-meta]').textContent=meta!=null?meta:[note?'노트 연결':'',date,place].filter(Boolean).join(' · ');
  const showSummary=row.summary!=null&&String(row.summary).trim()&&String(row.summary).trim()!==raw.trim();
  sheet.querySelector('[data-record-sheet-body]').innerHTML=`${memo&&memoLine?'<div class="record-sheet-memoline" data-record-sheet-memoline aria-label="댓글 한 줄"></div>':''}${showSummary?`<p class="record-sheet-summary"><b>${escape(summaryLabel)}</b> ${escape(summary)}</p>`:''}${gather?'<section class="record-sheet-gather" data-record-sheet-gather aria-label="'+(gather.view==='map'?'연결 지도':'연결 모아 보기')+'"></section>':''}${(memo||gather)&&!raw.trim()?'':`<div class="record-sheet-text" data-record-sheet-text>${raw.trim()?escape(raw):emptyHtml()}</div>`}${ties?'<section class="record-sheet-links" data-record-sheet-links aria-label="연결"></section>':''}${memo?'<section class="memo-th record-sheet-memos" data-record-sheet-memos aria-label="댓글"></section>':''}`;
  autoLink(sheet.querySelector('.record-sheet-summary'));
  // BUG-미리보기기호: the opened sheet shows the written text as headings and tables (the plain text stays until the view is ready).
  const textBox=sheet.querySelector('[data-record-sheet-text]');
  const letters=()=>{
    autoLink(textBox); // 요청 4944
    if(raw.trim()&&markdownSource(raw))import('./markdown-view.js').then(view=>view.renderMarkdownInto(textBox,raw,{isCurrent:()=>state?.row===row})).catch(()=>{});
  };
  const drawn=!!textBox&&!!source&&(source.id?PLACES.test(raw):!!source.doc); // 글자를 먼저 보였다가 바꾸지 않는다: 그릴 것이 있으면 기다림 표시부터
  if(drawn)textBox.innerHTML=waitInlineHtml();else if(textBox)letters();
  const full=sheet.querySelector('[data-record-sheet-full]');full.textContent=fullLabel||(note?'노트 열기':'열기');full.hidden=typeof onOpenFull!=='function';full.closest('.record-sheet-foot').hidden=full.hidden; // 여는 곳이 없으면(RECORD-한줄 [원문 보기]) 아래 줄째 감춘다(record-sheet.css [hidden])
  state={row,trigger,onOpenFull,drag:null};
  const card=sheet.querySelector('[data-record-sheet-card]');card.style.transform='';card.scrollTop=0;
  sheet.classList.remove('hidden');sheet.setAttribute('aria-hidden','false');
  sheet.querySelector('[data-record-sheet-close]').focus({preventScroll:true});
  // LINK-서로연결(요청 4325): 담당조직 기록 맨 아래 '연결' 줄(공용 link-line.js). 기록 글은 그대로, 이 칸만 읽는다.
  // 머리 줄은 창이 뜨는 그때 최종 모양이고 줄만 읽은 뒤 그 칸 안에 채운다.
  const again={row,place,onOpenFull,title:ownTitle,meta,summaryLabel,memo,fullLabel,tie,gather,memoLine,source,history:back};
  sheet.kptuReopen=()=>openRecordSheet({...again,reuse:true}); // 담긴 기록을 다시 열기(link-open.js: 이 창에 다른 기록을 담았다 돌아올 때)
  if(drawn){const mine=state,isCurrent=()=>state===mine;void drawSource(textBox,source,raw,{from:{kind:'sheet',back:sheet.kptuReopen},isCurrent}).catch(()=>{if(isCurrent()){textBox.textContent=raw;letters()}})}
  if(ties)mountLinkLine(sheet.querySelector('[data-record-sheet-links]'),{me:{type:ties.type,ref:ties.ref},title:ties.title,from:{kind:'sheet',back:sheet.kptuReopen},reuse});
  // LINK 연결 모아 보기(설계 5-1): 글 대신 종류별 묶음(link-gather.js가 그 칸의 유일한 renderer).
  if(gather){const host=sheet.querySelector('[data-record-sheet-gather]'),mine=state;const map=gather.view==='map';void (map?import('./link-map.js'):import('./link-gather.js')).then(m=>{if(state!==mine||!host.isConnected)return;(map?m.mountMap:m.mountGather)(host,{me:{type:gather.type,ref:gather.ref,title:gather.title},from:{kind:'sheet',back:sheet.kptuReopen}})}).catch(()=>{if(host.isConnected)host.textContent='연결을 읽지 못했어요.'})}
  if(memo){const host=sheet.querySelector('[data-record-sheet-memos]'),mine=state;void import('./memo-thread.js').then(m=>{if(state!==mine||!host.isConnected)return;memoThread||=m.createMemoThread();memoThread.attach(host,memo,{line:sheet.querySelector('[data-record-sheet-memoline]')})}).catch(()=>{if(host.isConnected)host.textContent='댓글을 읽지 못했어요.'})}
  return true;
}

function finish(){
  const sheet=document.getElementById(ID),s=state;state=null;if(!sheet||!s)return s;
  memoThread?.detach();
  const tied=sheet.querySelector('[data-record-sheet-links]');if(tied)detachLinkLine(tied);
  if(sheet.querySelector('[data-record-sheet-gather]'))void (async()=>{if(sheet.querySelector('.lm-box'))(await import('./link-map.js')).detachMap();else(await import('./link-gather.js')).detachGather()})().catch(()=>{});
  sheet.classList.add('hidden');sheet.setAttribute('aria-hidden','true');
  const card=sheet.querySelector('[data-record-sheet-card]');if(card){card.style.transform='';card.classList.remove('dragging')}
  if(s.focus!==false&&s.trigger?.isConnected)s.trigger.focus({preventScroll:true});
  return s;
}
// then: runs after the sheet's history entry (if any) has been popped, so the next step starts from the detail's own entry.
export function closeRecordSheet({focus=true,then=null,immediate=false}={}){return close({focus,then,immediate})}
function close({focus=true,then=null,immediate=false}={}){
  const sheet=document.getElementById(ID);if(!state||!sheet){then?.();return}
  if(!immediate&&!then&&sheet.kptuStep){sheet.kptuStep();return} // 앞 기록 위에 담은 것이면 닫기 = 그 기록으로(link-open.js)
  state.focus=focus;
  const waitBack=sheet.dataset.kptuHistoryOpen==='1'&&history.state?.kptuOverlay===ID;
  if(then&&waitBack)window.addEventListener('popstate',()=>queueMicrotask(then),{once:true});
  finish();
  if(then&&!waitBack)then();
}

function onClick(e){
  const sheet=e.currentTarget;
  if(e.target===sheet){close();return}
  if(e.target.closest('[data-record-sheet-close]')){close();return}
  if(e.target.closest('[data-record-sheet-full]')){const go=state?.onOpenFull;close({focus:false,then:go?()=>go():null})}
}
function onKey(e){
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
  if(e.key!=='Tab')return;
  const items=[...e.currentTarget.querySelectorAll('button:not([hidden]):not([disabled]),a[href],textarea:not([disabled])')].filter(el=>el.getClientRects().length);
  if(!items.length)return;e.stopPropagation();
  const first=items[0],last=items[items.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
}
// Swipe down on the card's top (grip, title, date) to close. Short pulls snap back.
const CLOSE_PULL=80;
function card(){return document.querySelector(`#${ID} [data-record-sheet-card]`)}
function onDown(e){if(!state||e.button>0||e.target.closest('button'))return;state.drag={id:e.pointerId,y:e.clientY,dy:0,t:performance.now()};try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}card()?.classList.add('dragging')}
function onMove(e){const d=state?.drag;if(!d||d.id!==e.pointerId)return;d.dy=Math.max(0,e.clientY-d.y);const c=card();if(c)c.style.transform=d.dy?`translateY(${d.dy}px)`:''}
function onUp(e){const d=state?.drag;if(!d||d.id!==e.pointerId)return;state.drag=null;const c=card();c?.classList.remove('dragging');const fast=d.dy>40&&d.dy/(Math.max(1,performance.now()-d.t))>0.6;if(d.dy>=CLOSE_PULL||fast){close();return}if(c)c.style.transform=''}
function onCancel(e){const d=state?.drag;if(!d||d.id!==e.pointerId)return;state.drag=null;const c=card();if(c){c.classList.remove('dragging');c.style.transform=''}}

// The detail under the sheet is gone (another tab, sign-out): the sheet goes with it.
window.addEventListener('kptu:view-changed',()=>{if(state)close({focus:false,immediate:true})});
window.addEventListener('kptu:session-changed',()=>{if(state)close({focus:false,immediate:true})});
