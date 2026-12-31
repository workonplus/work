// 이슈 5561: '이 주소는 쓰지 않아요' 한 장(판정은 other-address-model.mjs). 앱 화면을 그리기 전에 한 번 그리고 끝난다 — 저절로 넘기지 않는다.
import {workonUrl} from './other-address-model.mjs';
import {WORKON_NAME} from './brand/faces.mjs';

export function showOtherAddress({href = location.href, phone = /KPTUAndroid\//.test(navigator.userAgent || '')} = {}) {
  window.KPTUAuthGate?.lock?.(); // 앱 바탕·메뉴를 가리고 읽어 둔 것을 비운다(로그아웃은 하지 않음)
  document.querySelector('.shell')?.remove();
  const box = document.createElement('main');
  box.className = 'other-address';
  box.innerHTML = '<style>.other-address{box-sizing:border-box;max-width:420px;margin:0 auto;padding:48px 16px;color:var(--kptu-ink)}.other-address h1{margin:0 0 8px;font-size:var(--ds-text-title)}.other-address p{margin:0 0 16px;line-height:1.6;word-break:keep-all}.other-address a{display:inline-flex;align-items:center;text-decoration:none}</style><h1>이 주소는 쓰지 않아요</h1><p></p><a class="primary" data-other-go></a>';
  box.querySelector('p').textContent = phone
    ? `${WORKON_NAME}에서 이어서 쓰세요. 누르면 인터넷 브라우저로 열려요. 기록은 그대로이고, 한 번만 다시 로그인하면 돼요.`
    : `${WORKON_NAME}에서 이어서 쓰세요. 기록은 그대로이고, 한 번만 다시 로그인하면 돼요.`;
  box.querySelector('a').textContent = `${WORKON_NAME} 열기`;
  box.querySelector('a').href = workonUrl(href, {phone});
  document.body.append(box);
  document.title = `${WORKON_NAME}에서 이어서 쓰세요`;
  return true;
}
