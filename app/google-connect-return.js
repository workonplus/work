// 구글 연결(캘린더·할 일·드라이브)의 마지막 단계. 구글에서 돌아온 주소에 실린 마무리 표를 꺼내 지우고, 로그인한 이 화면이 서버에 마무리를 부른다.
// 서버는 연결을 시작한 계정과 지금 부른 계정이 같을 때만 저장한다(public-policy-drive finish). 원드라이브 연결과 같은 모양이다.
// 이 파일은 알림을 띄우지 않는다: 주소를 결과 모양으로 바꾸면 지금 있는 세 곳(team.js · google-calendar-return-status.js · library-upload.js)이 알린다.
// 표가 오는 두 모양: 바깥 주소 #gfin=<표>, 폰 앱이 넘긴 ?google=finish&reason=[drive.]<표>(calendar-return-bridge.js가 만든다).
const TICKET=/^[A-Za-z0-9_-]{40,2000}$/;
const NAME=/^[a-z_]{1,60}$/;
const FINISH_MS=30000;
const KEYS=['google','drive','photos','reason','native'];

// 결과 칸만 바꾼 새 주소. 다른 물음표 칸과 다른 # 값은 그대로 둔다.
function put(loc,hist,view,result,hash=loc.hash){
  const q=new URLSearchParams(loc.search);
  for(const key of KEYS)q.delete(key);
  q.set('view',view);
  for(const [key,value] of Object.entries(result))if(value)q.set(key,value);
  hist.replaceState({},'',loc.pathname+'?'+q+hash);
}
const failed=(view,reason)=>view==='library'?{drive:'error',reason}:{google:'error',reason};

// 로그인 확인보다 먼저, 동기로: 표를 읽고 그 자리에서 주소에서 지운다. 남는 주소는 '아직 끝나지 않음'이라
// 로그인이 풀려 있거나 도중에 새로 고쳐도 조용히 사라지지 않고 다시 연결하라는 안내가 뜬다.
export function takeGoogleReturn(loc=location,hist=history){
  const q=new URLSearchParams(loc.search),h=new URLSearchParams(loc.hash.replace(/^#/,''));
  const reason=q.get('reason')||'',google=q.get('google');
  const prefixed=reason.startsWith('drive.'),value=prefixed?reason.slice(6):reason;
  const view=prefixed||q.get('view')==='library'||q.has('drive')?'library':'calendar';
  if(h.has('gfin')){
    const ticket=h.get('gfin');
    h.delete('gfin');
    const rest=h.toString();
    put(loc,hist,view,failed(view,'not_finished'),rest?'#'+rest:'');
    return TICKET.test(ticket)?{ticket,view}:null;
  }
  if(google==='finish'){
    put(loc,hist,view,failed(view,'not_finished'));
    return TICKET.test(value)?{ticket:value,view}:null;
  }
  // 폰 앱은 google·reason 두 칸만 넘긴다: 드라이브 실패를 자료실이 읽는 모양으로 바꾼다.
  if(google==='error'&&prefixed)put(loc,hist,view,failed(view,NAME.test(value)?value:'callback_failed'));
  return null;
}

// 로그인 확인 뒤: 마무리를 한 번 부르고 주소를 결과 모양으로 바꾼다. 던지지 않는다(앱은 그대로 열린다).
export async function finishGoogleReturn(rt,taken,loc=location,hist=history){
  try{
    const data=await rt.api('/functions/v1/public-policy-drive',{method:'POST',body:{action:'finish',ticket:taken.ticket},singleFlight:false,timeoutMs:FINISH_MS});
    if(data?.ok!==true)throw new Error('google finish');
    if(data.kind==='drive')put(loc,hist,'library',{drive:'connected',photos:data.photos==='scope_missing'?'scope_missing':''});
    else put(loc,hist,'calendar',{google:'connected'});
  }catch(e){
    // 서버가 까닭을 말했으면 그 이름, 답을 못 들었으면(끊김·시간 초과·5xx) 끝났는지 모르므로 '아직 끝나지 않음' 그대로.
    const known=e?.status>=400&&e.status<500&&e.status!==401;
    put(loc,hist,taken.view,failed(taken.view,!known?'not_finished':NAME.test(e.serverCode||'')?e.serverCode:'callback_failed'));
  }
}

// 실패 글(일정·자료실 알림이 같은 말을 쓴다). 모르는 이유는 ''(부르는 쪽의 지금 글).
const AGAIN='연결 시간이 지났어요. 처음부터 다시 눌러 주세요.';
const TEXT={
  owner_mismatch:'연결을 시작한 계정과 지금 로그인한 계정이 달라서 연결하지 않았어요. 이 화면에서 다시 연결해 주세요.',
  state_used:AGAIN,ticket_invalid:AGAIN,
  not_finished:'구글 연결이 끝났는지 확인하지 못했어요. 연결 상태를 보고, 안 되어 있으면 다시 연결해 주세요.'
};
export const googleReturnText=reason=>Object.hasOwn(TEXT,reason)?TEXT[reason]:'';
