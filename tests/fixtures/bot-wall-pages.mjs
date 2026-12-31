// 글 대신 오는 안내 쪽의 뼈대(실제 쪽의 구조·안내 문장만 줄여 본뜸)와, 막으면 안 되는 진짜 글 쪽(지어낸 글).
export const ANUBIS_TEXT = [
  "Making sure you're not a bot!", 'Loading...', 'Why am I seeing this?',
  'You are seeing this because the administrator of this website has set up Anubis to protect the server against the scourge of AI companies aggressively scraping websites. This can and does cause downtime for the websites, which makes their resources inaccessible for everyone.',
  'Anubis is a compromise. Anubis uses a Proof-of-Work scheme in the vein of Hashcash.',
  'Please note that Anubis requires the use of modern JavaScript features that plugins like JShelter will disable. Please disable JShelter or other such plugins for this domain.',
].join('\n');
const paras = ANUBIS_TEXT.split('\n').slice(3).map(t => `<p>${t}</p>`).join('');
const page = (title, body, head = '') => `<!doctype html><html><head><title>${title}</title>${head}</head><body>${body}</body></html>`;
const anubis = (title, text, head = '') => page(title, `<main><h1 id="title">${title}</h1><div><img src="/.within.website/x/cmd/anubis/static/img/pensive.webp"><p id="status">Loading...</p><script async type="module" src="/.within.website/x/cmd/anubis/static/js/main.mjs"></script><details><summary>Why am I seeing this?</summary>${text}</details></div></main>`,
  `<script id="anubis_version" type="application/json">"v1"</script><script id="anubis_challenge" type="application/json">{"rules":{"difficulty":4}}</script>${head}`);
const w = (kind, html, url = 'https://docs.example.org/a') => ({kind, html, url});
export const ANUBIS = anubis('Making sure you&#39;re not a bot!', paras);
export const JS_SHELL = page('예시 서비스', `<div id="root"></div><div><h1>JavaScript is not available.</h1><p>We've detected that JavaScript is disabled in this browser. Please enable JavaScript or switch to a supported browser to continue using this site.</p><p>You can see a list of supported browsers in our Help Center. This page requires JavaScript to work.</p></div>`);
export const WALLS = {
  Anubis: w('bot', ANUBIS),
  'Anubis(다른 언어·원래 글의 소개 메타를 넘겨준 것)': w('bot', anubis('지어낸 다른 말 제목', '<p>지어낸 다른 말로 적힌 안내 글이다.</p>', '<meta property="og:type" content="article"><meta property="article:published_time" content="2026-12-01T00:00:00Z">')),
  'Cloudflare Just a moment': w('bot', page('Just a moment...', '<noscript>Enable JavaScript and cookies to continue</noscript><script>(function(){window._cf_chl_opt={cType:"managed"};var a=document.createElement("script");a.src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1?ray=0";})();</script>')),
  'Cloudflare 한국어': w('bot', page('잠시만 기다리십시오…', '<h1>example.org</h1><p>계속하려면 확인이 끝나야 한다.</p><script>window._cf_chl_opt={cType:"managed"};</script>')),
  'Cloudflare 막힘 쪽': w('bot', page('Attention Required! | Cloudflare', '<h1>Sorry, you have been blocked</h1><p>Performance &amp; security by Cloudflare</p>')),
  'reCAPTCHA 벽': w('bot', page('Security check', '<form><p>Please confirm you are not a robot.</p><div class="g-recaptcha" data-sitekey="x"></div></form>')),
  'hCaptcha 벽': w('bot', page('잠깐', '<p>계속하려면 아래를 누르세요.</p><p>로봇이 아닙니다.</p><script src="https://js.hcaptcha.com/1/api.js"></script>')),
  '무료 호스팅 쿠키 확인': w('bot', '<html><body><script src="/aes.js"></script><script>document.cookie="__test="+toHex(slowAES.decrypt(c,2,a,b));location.href="/?i=1";</script></body></html>'),
  '자바스크립트 껍데기': w('js', JS_SHELL),
  '빈 껍데기 + noscript': w('js', page('앱', '<noscript>You need to enable JavaScript to run this app.</noscript><div id="root"></div>')),
  '동의 화면(주소)': w('consent', page('계속하기 전에', '<p>쿠키를 쓴다.</p>'), 'https://consent.example.org/m?continue=x'),
};
const long = '지어낸 기자가 지어낸 도시에서 취재한 글이다. 수집 프로그램 때문에 서버가 느려졌다는 운영자들의 이야기를 들었다. '.repeat(4);
const ld = '<meta property="og:type" content="article"><meta property="article:published_time" content="2026-12-01T00:00:00Z">';
export const ABOUT_ANUBIS = page('&#39;Making sure you&#39;re not a bot!&#39; 화면이 뜨는 까닭',
  `<article><h1>확인 화면이 뜨는 까닭</h1><p>"Making sure you're not a bot!"이라는 화면을 본 적이 있는가. ${long}</p><p>운영자가 단 도구의 이름은 Anubis다. 안내에는 "Anubis uses a Proof-of-Work scheme"이라고 적혀 있다.</p><pre>&lt;script id="anubis_challenge" type="application/json"&gt;</pre><p>${long}</p></article>`, ld);
export const ARTICLES = {
  'Anubis를 다룬 기사(문장·코드 인용)': ABOUT_ANUBIS,
  'Cloudflare 화면을 다룬 짧은 블로그 글(기사 메타 없음)': page('Just a moment... 화면 없애는 법', `<h1>확인 화면</h1><p>사이트를 열면 "Just a moment..."와 "Checking your browser before accessing"이 보일 때가 있다. ${long}</p><p>코드에는 <code>window._cf_chl_opt = {}</code>와 <code>/cdn-cgi/challenge-platform/h/b/</code>가 있다. ${long}</p>`),
  '제목이 "Just a moment..."인 수필': page('Just a moment...', `<article><h1>Just a moment...</h1><p>${long.repeat(2)}</p></article>`),
  '댓글 칸에 reCAPTCHA가 있는 짧은 글': page('짧은 소식', `<article><p>내일 지어낸 모임이 열린다. 장소는 지어낸 회관이다.</p></article><form><div class="g-recaptcha"></div><p>로봇이 아닙니다.</p></form>`, ld),
  'Cloudflare 측정 스크립트가 든 짧은 글': page('짧은 소식', `<article><p>내일 지어낸 모임이 열린다.</p></article><script>a.src='/cdn-cgi/challenge-platform/scripts/jsd/main.js';b.src='/cdn-cgi/challenge-platform/h/g/scripts/jsd/x/main.js'</script>`),
  '로그인 암호용 aes.js를 쓰는 기관 글': page('공지', `<script src="/js/lib/aes.js"></script><article><p>내일 지어낸 설명회가 열린다.</p></article>`),
  '자바스크립트 안내가 noscript에 있는 글': page('공지', `<noscript>이 사이트는 자바스크립트를 사용합니다.</noscript><article><p>${long}</p></article>`),
  '자바스크립트를 켜는 법 글': page('자바스크립트 켜는 법', `<article><p>설정에서 자바스크립트를 켜면 된다. ${long}</p></article>`),
};
// 진짜 짧은 글(지어낸 문장): 자바스크립트·DDoS·보안·로봇 확인을 말하지만 안내 쪽이 아니다. 하나도 막히거나 가려지면 안 된다.
export const SHORT_REAL = [
  'Verify that you are human before you argue about robots, the essay says.',
  '이번 교육은 자바스크립트를 사용해 실습한다.',
  '예시사는 모든 고객에게 DDoS protection by default를 제공한다.',
  'Our new widget works without JavaScript.',
  '자바스크립트 허용 여부를 묻는 창이 뜨면 허용을 누른다.',
  '사람인지 확인해 주세요 — 요즘 화면마다 뜬다.',
  'Please enable JavaScript.',
  '자바스크립트를 켜 주세요.',
  'JavaScript is required for this course.\nYou must enable JavaScript before the first lesson.',
  '설정에서 자바스크립트를 활성화한다.\n지원하지 않는 브라우저면 자바스크립트를 사용할 수 없다.',
  "I'm not a robot",
  '로봇이 아닙니다.',
  '로봇이 아닙니다. 지어낸 소설의 첫 문장이다.',
  'Verify you are human: a short poem.',
  'Just a moment...',
  'Just a moment... I need to think about that.',
  "Making sure you're not a bot! That line greets me on every site now.",
  'Protected by Anubis, the ancient tomb stayed closed for years.',
  'Anubis uses a Proof-of-Work scheme.',
  'DDoS protection by Cloudflare is one option among many.',
  'Performance and security by design is our promise.',
  'Checking your browser before accessing the lab computers is the first step.',
  '지어낸 기관이 디도스 공격을 받아 누리집이 한 시간 멈췄다.',
  '보안 점검 때문에 내일 새벽 누리집을 쓸 수 없다.',
  'Complete the security check at the gate, then walk to building B.',
  'We noticed unusual traffic from your computer network last week, the memo said.',
  '연결의 보안을 확인해야 하는 까닭을 짧게 적었다.',
  'This process is automatic.',
  'Press and hold to confirm the order on the new machine.',
  '캡차가 어려워 시각장애인이 가입하지 못한다는 지적이 나왔다.',
  'Without JavaScript the page still loads. That was the goal.',
];
