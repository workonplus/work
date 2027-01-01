// 이슈 5561(2027-01-01 사용자 결정 '복둥닷컴은 운영자만, 기존 이용자는 workonplus.com에서 WORK ON+'): workonplus.com에서 내주는 HTML과 설치 정보의
// 이름·아이콘·주소를 WORK ON+ 것으로 바꾼다. 화면 파일은 두 주소가 같은 하나다. 자바스크립트가 그리는 이름은 앱이 스스로 고른다(app/brand/faces.mjs onHost).
// - 첫 그림부터 맞아야 하므로(깜박임 없음) 응답을 내보낼 때 글자로 바꾼다. 바꾸는 것은 아래 네 가지뿐이고, 스크립트 글·보안 머리글은 그대로다.
// - 안쪽 스크립트에는 이름이 없다(tests/workon-face.test.mjs가 본다). 막는 CSP의 안쪽 스크립트 지문이 어긋나지 않게.
export const WORKON_HOST = 'workonplus.com';
export const WORKON_NAME = 'WORK ON+';
// The operator's app name in the Pages files. The originals of both names are app/brand/faces.mjs NAME and WORKON_NAME; tests/brand-server-name.test.mjs pins these copies.
export const APP_NAME = '복둥닷컴';
// '복둥닷컴은' → 'WORK ON+는': 받침이 달라지는 조사.
const PARTICLE = Object.freeze({ 으로: '로', 은: '는', 이: '가', 을: '를', 과: '와' });
const NAME = new RegExp(`${APP_NAME}(?:(으로|은|이|을|과)(?![가-힣]))?`, 'g');
const ICON = /((?:\.\.?\/)*)(?:icons\/)?(app-icon(?:-maskable)?(?:-\d{1,3})?\.(?:svg|png))(?:\?v=[A-Za-z0-9-]*)?(?=["')\s])/g;

export const workonText = text => text.replace(NAME, (_, josa) => WORKON_NAME + (josa ? PARTICLE[josa] : ''));
const workonIcons = text => text.replace(ICON, (_, up, file) => `${up}icons/workon/${file}`);

// 소개·처리방침·약관·삭제 안내의 머리 그림과 탭 아이콘(about/logo-120.png, ./ 또는 ../로 부름) → WORK ON+의 기존 아이콘.
const aboutLogo = text => text.replace(/(href|src)="(\.\/|\.\.\/)logo-120\.png"/g, (_, attr, up) => `${attr}="../${up === './' ? '' : up}app/icons/app-icon-192.png"`); // 이어지는 workonIcons가 icons/workon/으로 바꾼다

export function workonHtml(html) {
  return workonIcons(workonText(aboutLogo(html)
    // 옮김 안내처럼 이 주소에는 맞지 않는 줄(HTML에 data-operator-only로 표시).
    .replace(/[ \t]*<p data-operator-only>[\s\S]*?<\/p>\r?\n?/g, '')
    // 소개·처리방침·약관·계정 삭제 안내와 앱 링크는 이 주소의 같은 화면으로.
    .replaceAll('https://work.bokdoong.com/work/about/', `https://${WORKON_HOST}/work/about/`)
    .replace(/(?<![\w.-])bokdoong\.com/g, WORKON_HOST)));
}
export const workonManifest = json => workonIcons(workonText(json));

const MANIFEST = '/work/app/windows-manifest.json';
/** 이 주소에서 바꿔 내줄 수 있는 주소인가(응답을 받기 전). HWP 편집기 틀(vendored)과 화면이 아닌 파일은 그대로 둔다. 조건부 요청(304)이면 바꿀 몸이 없어 옛 이름이 남으므로 늘 새로 받는다. */
export const workonMayRewrite = (host, path) => host === WORKON_HOST && !path.startsWith('/work/app/hwp-lab/')
  && (path === MANIFEST || path.endsWith('/') || path.endsWith('.html') || !path.slice(path.lastIndexOf('/') + 1).includes('.'));
/** 받은 응답을 무엇으로 바꾸나: 'manifest' | 'html' | null(그대로). */
export function workonKind(host, path, contentType) {
  if (!workonMayRewrite(host, path)) return null;
  if (path === MANIFEST) return 'manifest';
  return /^text\/html\b/i.test(contentType || '') ? 'html' : null;
}

/** 공유 페이지 미리보기 카드의 앱 그림·주소: share.workonplus.com에서는 WORK ON+ 것. */
export const workonShareCard = html => html
  .replaceAll('https://bokdoong.com/work/app/icons/app-icon-512.png', `https://${WORKON_HOST}/work/app/icons/workon/app-icon-512.png`)
  .replaceAll('https://share.bokdoong.com/', 'https://share.workonplus.com/');
