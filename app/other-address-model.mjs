// 이슈 5561: bokdoong.com은 전체 기능 작업공간(운영자)의 주소다. 전체 기능이 없는 사람이 이 주소에 로그인하면 보일 안내의 판정(DOM·네트워크 없음).
// 안내일 뿐 보안 경계가 아니다 — 막는 것은 서버(기능 허용 표·RLS)다. 기능 목록을 모르면(아직·실패) 아무것도 하지 않아 운영자 화면이 잠기지 않는다.
import {isFullApp} from './full-app.mjs';
export const OPERATOR_HOST = 'bokdoong.com';
export const belongsElsewhere = (host, features) => host === OPERATOR_HOST && Array.isArray(features) && !isFullApp(features);
// 로그인·연결을 마무리하는 한 번 쓰는 값은 싣지 않는다(시작한 주소에서만 뜻이 있다). # 뒤도 싣지 않는다.
const ONE_TIME = ['handoff', 'code', 'lr', 'state', 'error', 'google', 'drive', 'reason', 'native', 'access_token', 'refresh_token'];
/** 같은 화면의 WORK ON+ 주소. phone: 폰 앱 안(앱은 workonplus.com을 다시 자기 화면으로 바꾸므로, 늘 브라우저로 나가는 www 주소를 쓴다 — Worker가 www를 뗀다). */
export function workonUrl(href, {phone = false} = {}) {
  const at = new URL(href), to = new URL(phone ? 'https://www.workonplus.com/work/app/' : 'https://workonplus.com/work/app/');
  if (at.pathname.startsWith('/work/app/')) to.pathname = at.pathname;
  to.search = at.search;
  for (const name of ONE_TIME) to.searchParams.delete(name);
  return to.href;
}
