const kptuHoldToast=(el,opt)=>{el.classList.remove('hidden');import('./small-notice.js').then(m=>m.holdToast(el,opt)).catch(()=>{})}; // UI-작은알림자리: 일반 스크립트라 동적 import(#toast 위쪽·2초·올려 두면 멈춤)
const gcrsNotify=(text,opt)=>import('./small-notice.js').then(m=>m.notify(text,opt)).catch(()=>{}); // UI-알림창정리: 일반 스크립트라 공용 작은 알림을 동적 import로
function gcrsToast(message,type=''){
  const t=document.querySelector('#toast');
  if(t){t.textContent=message;if(type)t.dataset.type=type;else delete t.dataset.type;kptuHoldToast(t);return}
  gcrsNotify(message);
}
async function gcrsRun(){
  const url=new URL(location.href),result=url.searchParams.get('google');
  if(!result||result==='connected')return;
  const reason=url.searchParams.get('reason')||'';
  let message='구글 캘린더 연결을 끝내지 못했어요. 다시 시도해 주세요.';
  if(/access_denied|denied/i.test(reason)||result==='denied')message='구글 캘린더 연결이 취소됐거나 이 구글 계정은 연결할 수 없어요.';
  if(/token/i.test(reason))message='구글에서 연결 정보를 받지 못했어요. 다시 시도해 주세요.';
  url.searchParams.delete('google');url.searchParams.delete('reason');
  history.replaceState({},'',url.pathname+(url.searchParams.toString()?'?'+url.searchParams.toString():'')+url.hash);
  const known=await import('./google-connect-return.js').then(m=>m.googleReturnText(reason)).catch(()=>''); // 마무리 실패 글 한 곳(자료실과 같은 말)
  gcrsToast(known||message,'error');
  const label=document.querySelector('#googleAccountLabel');if(label&&reason!=='not_finished')label.textContent='연결 실패 · 다시 시도 필요';
}
setTimeout(gcrsRun,350);
