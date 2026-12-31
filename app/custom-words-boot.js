// APP-기록+이름바꾸기(S67-44): 고친 이름이 있으면 앱 바탕(index.html 글자)에 한 번 입힌다. loader-v2.js가 화면 모듈을 부르기 전에 한 번만 부른다.
// brand.mjs는 고친 이름 약속(loader의 window.__KPTU_CUSTOM_WORDS__)을 기다린 뒤 끝나므로, 이 모듈이 끝나면 이름이 정해져 있다.
// 고친 이름이 없으면(대부분) 아무것도 하지 않는다. 바꾸는 범위와 규칙은 brand/custom-words-shell.mjs.
import {CUSTOMIZED, word} from './brand/brand.mjs';
import {isFullApp} from './full-app.mjs';

// 이슈 5561: 전체 기능이 없는 사람이 운영자 주소(bokdoong.com)에 로그인했으면 앱 대신 안내 한 장. 판정은 other-address-model.mjs와 같다
// (여기서는 그 파일을 받지 않아도 되게 같은 조건만 먼저 본다 — 운영자는 안내 파일을 받지 않는다). 목록을 모르면 그대로 연다.
const known = location.hostname === 'bokdoong.com' ? (await Promise.resolve(globalThis.__KPTU_CUSTOM_WORDS__).catch(() => null))?.features : null;
export const LEFT = Array.isArray(known) && !isFullApp(known) ? (await import('./other-address.js')).showOtherAddress() : false;

if (CUSTOMIZED) {
  const {applyShellWords} = await import('./brand/custom-words-shell.mjs');
  applyShellWords(document.body, word);
}
