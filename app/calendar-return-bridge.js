const params=new URLSearchParams(location.search);
const googleResult=params.get('google');
const isCalendarReturn=['connected','error','denied'].includes(googleResult||'');
// 돌아온 주소의 # 뒤에 마무리 표(gfin)가 있으면 여기서 저장하지 않고 앱으로 넘긴다. 연결을 시작한 앱 화면이 마무리한다(google-connect-return.js).
const ticketFound=/(?:^#|&)gfin=([A-Za-z0-9_-]{40,2000})(?:&|$)/.exec(location.hash);
const ticket=ticketFound?ticketFound[1]:'';
const nativeAndroid=params.get('native')==='android';
const isKptuApp=/KPTUAndroid/i.test(navigator.userAgent);

if((isCalendarReturn||ticket)&&nativeAndroid&&!isKptuApp){
  window.__KPTU_CALENDAR_BRIDGE__=true;
  const reason=params.get('reason')||'';
  // 폰 앱이 화면에 넘겨 주는 칸은 google·reason 둘뿐이라 드라이브는 이유 앞의 'drive.'으로 알린다.
  const drive=reason.indexOf('drive.')===0||params.get('view')==='library';
  const q=new URLSearchParams({google:ticket?'finish':googleResult||'error'});
  if(ticket){q.set('reason',(drive?'drive.':'')+ticket);history.replaceState({},'',location.pathname)}
  else if(reason)q.set('reason',reason);
  const target='kptuwork://auth?'+q.toString();
  const ok=googleResult==='connected';
  const app=location.hostname==='workonplus.com'?'WORK ON+':'복둥닷컴'; // 앱 이름(brand/faces.mjs와 같은 글자)
  const service=drive?'Google Drive':'Google Calendar';
  const title=ticket?'구글 연결을 마무리할게요.':ok?service+' 연결이 완료됐어요.':service+' 연결을 완료하지 못했어요.';
  const line=ticket?app+' 앱으로 돌아가 연결을 마무리합니다.':ok?app+' 앱으로 돌아갑니다.':'앱으로 돌아가 연결 상태를 확인합니다.';
  document.documentElement.innerHTML=`<head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:system-ui,sans-serif;padding:28px;line-height:1.6"><h2>${title}</h2><p>${line}</p><p><a id="openKptuApp" style="display:inline-block;padding:12px 16px;border-radius:10px;background:#17324d;color:#fff;text-decoration:none;font-weight:700">${app} 앱 열기</a></p></body>`;
  const link=document.querySelector('#openKptuApp');
  if(link)link.href=target;
  setTimeout(()=>{location.href=target},150);
}
