(()=>{
  'use strict';
  const auth=window.KPTUAuth;
  if(!auth)return;
  const ua=navigator.userAgent||'';
  // S62-34·S69-10: 플레이 스토어 판은 사용자 에이전트에 WorkOnPlay를 붙인다 → 로그인 복귀를 플레이 판(com.workonplus.app)으로.
  auth.nativePlatform=/WorkOnPlay/.test(ua)?'android-play':/KPTUAndroid/i.test(ua)||/;\s*wv\)/i.test(ua)||/\bwv\b/i.test(ua)?'android':'';
})();
