// [할 일] 화면 머리 ⓘ '할 일 목록 안내' 창. 눌러야 쓰는 창이라 첫 화면과 함께 받지 않는다(google-tasks.js가 누를 때 import — 첫 화면 무게).
const SCOPE_NOTE='Google "내 할 일"만 표시합니다. 다른 목록은 표시하지 않으며, 다른 목록으로 옮기면 연결이 끊길 수 있습니다.';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function closeScope(){const modal=document.querySelector('#gtScopeModal');if(!modal)return;modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(modal,{restoreFocus:true})}
export function openScope(){
  let modal=document.querySelector('#gtScopeModal');
  if(!modal){document.body.insertAdjacentHTML('beforeend',`<div id="gtScopeModal" data-kptu-history-all="1" class="modal hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="gtScopeTitle"><div class="modal-card small-card"><div class="modal-head"><h2 id="gtScopeTitle">할 일 목록 안내</h2><button type="button" class="icon-btn" data-gt-scope-close data-close="gtScopeModal" aria-label="닫기">×</button></div><p class="gt-scope-note">${esc(SCOPE_NOTE)}</p></div></div>`);modal=document.querySelector('#gtScopeModal');modal.querySelector('[data-gt-scope-close]').onclick=closeScope;}
  modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');window.KPTUA11y?.dialog.activate(modal,{trigger:document.activeElement,initialFocus:'[data-gt-scope-close]',onRequestClose:closeScope});
}
