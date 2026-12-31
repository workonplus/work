// SEC-Web2CSP 1단계(보고만 하기) + 2단계(일부 지시어 실제로 막기, 아래 WEB2_ENFORCE_CSP): Web2 첫 화면(app/index.html)과 로그인 화면(app/login/)의 콘텐츠 보안 정책.
// GitHub Pages는 응답 헤더를 못 바꾸고, Content-Security-Policy-Report-Only는 <meta>로 넣으면 브라우저가 무시한다(CSP3 명세).
// 그래서 bokdoong.com 앞의 Worker(bokdoong-router.mjs)가 이 두 화면 응답에만 Report-Only 헤더로 붙인다. 막지 않고 위반만 알린다.
// 같은 문자열을 E2E(tests/app-e2e/web2-csp-report-only.spec.mjs)가 그대로 붙여 16개 메뉴에서 위반 0개를 확인한다.
// 2단계(실제 차단)로 가기 전에 정리할 것은 PR 본문 '남은 일'과 이 파일 주석의 표를 따른다.

// 저장소 안 Supabase 프로젝트 주소(app/runtime-client.js config.url). REST·Auth·Edge Function·Storage가 모두 이 주소다.
export const SUPABASE_ORIGIN = 'https://xmlkxfjeagycwttklxjw.supabase.co';

// 원드라이브 사진(Edge onedrive-photos가 돌려주는 Microsoft 썸네일·재생 주소, app/diary-onedrive.js safeThumbUrl).
// 주소는 서버가 그때그때 주므로 Microsoft 파일 배달 주소 묶음으로 둔다. 실기기에서 빠진 곳이 보이면 여기만 고친다.
export const ONEDRIVE_MEDIA = Object.freeze([
  'https://*.sharepoint.com',
  'https://*.1drv.com',
  'https://*.livefilestore.com',
  'https://*.microsoftpersonalcontent.com',
  'https://*.svc.ms'
]);

// NOTE-유튜브보기(app/video-embed.mjs): 노트 속 유튜브 링크의 작은 그림과 ▶를 누른 뒤의 재생 칸. 이 두 주소만 좁게 연다.
export const YOUTUBE_THUMB = 'https://i.ytimg.com';
export const YOUTUBE_PLAYER = 'https://www.youtube-nocookie.com';

// Cloudflare 방문 통계(Web Analytics): Cloudflare가 응답에 자동으로 붙이는 스크립트와 그 스크립트가 숫자를 보내는 곳.
// 2026-12-18 사용자 결정 "통계 허용"(CSP 2단계 뒤 이 스크립트가 막혀 통계가 끊김). 이 두 주소만 좁게 연다.
export const CF_INSIGHTS_SCRIPT = 'https://static.cloudflareinsights.com';
export const CF_INSIGHTS_BEACON = 'https://cloudflareinsights.com';

// 사진 장소별 보기(이슈 5455번, app/photo-places-map.js): 구글 지도. 장소 화면을 열 때만 부른다. 구글 안내의 넓은 줄(*.googleapis.com, 'unsafe-eval', 'unsafe-inline')은 쓰지 않고 이 주소들만 연다.
//  스크립트·지도 조각·지도 자료 = maps.googleapis.com, 지도 그림(단추·저작권 표시) = maps.gstatic.com, 지도 글자 모양 = fonts.googleapis.com·fonts.gstatic.com.
export const MAPS_API = 'https://maps.googleapis.com';
export const MAPS_IMAGES = 'https://maps.gstatic.com';
export const MAPS_FONT_CSS = 'https://fonts.googleapis.com';
export const MAPS_FONT = 'https://fonts.gstatic.com';

// 텔레그램 찾기 Worker(app/global-search-tg.js, docs/design/tg-search-d1.md): 전체 찾기가 텔레그램 글을 묻는 주소 하나.
export const TG_FIND_ORIGIN = 'https://find.bokdoong.com';
// 큰 자료 저장 Worker(app/photo-thumbs-store.js, docs/design/big-data-off-supabase.md): 작은 사진을 받는 주소 하나.
export const STORE_ORIGIN = 'https://store.bokdoong.com';

// 바구니 PC 앱 문 번호(app/pc-files-model.mjs PC_PORTS와 같게, tests/pc-files-model.test.mjs가 맞춰 본다).
export const PC_DOOR = Object.freeze(['http://127.0.0.1:47620', 'http://127.0.0.1:47621', 'http://127.0.0.1:47622']);

// 첫 줄 테마 스크립트(<script data-kptu-theme-bootstrap>) 내용의 SHA-256. 두 화면이 같은 내용이다.
// 내용이 바뀌면 tests/web2-csp.test.mjs가 실패하므로 값을 함께 고친다.
export const THEME_BOOTSTRAP_HASH = "'sha256-b7PNGgw4xbtYSKK7nSnLN9sA0vY8I0CPIiMV/REfMUs='";

// SEC-Web2CSP 보고 받는 곳(I-5, 2026-11-25 사용자 결정 "추천대로"): 위반을 2주 모아 숫자로 본 뒤 막는 단계를 따로 정한다.
// 브라우저가 위반을 Edge 함수 csp-report로 보낸다. 그 함수는 지시어·막힌 주소의 출처(origin)·날짜·개수만 남긴다(쿼리·경로·토큰·사용자 id 없음).
// report-to(새 방식, Reporting-Endpoints 머리와 짝)를 아는 브라우저는 report-uri를 무시하고, 모르는 브라우저(옛 Firefox 등)는 report-uri로 보낸다.
export const CSP_REPORT_URL = `${SUPABASE_ORIGIN}/functions/v1/csp-report`;
export const CSP_REPORT_GROUP = 'web2-csp';
export const web2ReportingEndpoints = (url = CSP_REPORT_URL) => `${CSP_REPORT_GROUP}="${url}"`;
export const WEB2_REPORTING_ENDPOINTS = web2ReportingEndpoints();

const DIRECTIVES = Object.freeze([
  ['default-src', ["'self'"]],
  // 'wasm-unsafe-eval': 저장소 안 pdf.js(app/pdf-lib)가 WebAssembly를 쓸 수 있다. eval·new Function은 허용하지 않는다.
  ['script-src', ["'self'", THEME_BOOTSTRAP_HASH, "'wasm-unsafe-eval'", CF_INSIGHTS_SCRIPT, MAPS_API]],
  // on…= 속성은 두 화면 어디에도 없다(PR 본문 표). 생기면 위반으로 바로 보인다.
  ['script-src-attr', ["'none'"]],
  // 2단계 정리 대상: 화면 코드의 style="…" 약 50곳·JS가 만드는 <style> 7곳과 편집기·수식(KaTeX)·도표(mermaid)가 쓰는 인라인 스타일.
  ['style-src', ["'self'", "'unsafe-inline'", MAPS_FONT_CSS]],
  ['img-src', ["'self'", 'data:', 'blob:', SUPABASE_ORIGIN, ...ONEDRIVE_MEDIA, YOUTUBE_THUMB, MAPS_API, MAPS_IMAGES]],
  ['media-src', ["'self'", 'blob:', ...ONEDRIVE_MEDIA]],
  ['font-src', ["'self'", 'data:', MAPS_FONT]],
  // OPS1(#3646): 옛 Web1 게시판 원문 읽기(raw.githubusercontent.com, app/web1-board.js 삭제됨)와 쓰지 않던 Supabase 실시간(wss:)은 뺐다.
  // www.googleapis.com: [파일] 올리기(FILES-통합 2-④) — 서버가 연 구글 이어 올리기 자리로 조각을 직접 보낸다. 원드라이브 자리(*.1drv.com·*.sharepoint.com)는 ONEDRIVE_MEDIA에 있다.
  // http://127.0.0.1:47620~47622: [파일] '내 PC'(S50-27) — 그 PC 안 바구니 PC 앱 문(basket-pc PcDoor.cs, app/pc-files-model.mjs PC_PORTS). 그 PC 안에서만 열리고 문이 Origin·로그인을 본다.
  ['connect-src', ["'self'", 'blob:', 'data:', SUPABASE_ORIGIN, 'https://www.googleapis.com', ...ONEDRIVE_MEDIA, ...PC_DOOR, TG_FIND_ORIGIN, STORE_ORIGIN, CF_INSIGHTS_BEACON, MAPS_API]],
  // pdf.js worker(app/pdf-lib), 서비스워커(app/sw.js).
  ['worker-src', ["'self'", 'blob:']],
  // HWP 편집기(app/hwp-lab, 같은 주소)와 srcdoc 칸막이(HTML 보기·공유 페이지 상세). blob:은 HWP 미리보기 여유분.
  // youtube-nocookie: 노트 속 유튜브 영상 재생 칸(NOTE-유튜브보기, ▶를 누른 뒤에만 생김).
  ['frame-src', ["'self'", 'blob:', YOUTUBE_PLAYER]],
  ['manifest-src', ["'self'"]],
  ['object-src', ["'none'"]],
  ['base-uri', ["'self'"]],
  ['form-action', ["'self'"]],
  ['frame-ancestors', ["'self'"]]
]);

// 보고 받는 주소만 바꿔 같은 정책을 만든다. 시험(E2E)은 운영 주소로 보고가 가지 않게 시험 서버 주소를 넣는다.
export function web2Csp(reportUrl = CSP_REPORT_URL) {
  const directives = [...DIRECTIVES, ['report-uri', [reportUrl]], ['report-to', [CSP_REPORT_GROUP]]];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
export const WEB2_CSP = web2Csp();

// OPS1(#3646) CSP 2단계(docs/design/web2-security-headers.md 4절 4·5번, 4-2절): 첫 화면·로그인 화면에서 실제로 막는 지시어.
// 첫 판(2-1)은 스크립트 쪽 6개, 둘째 판(2-2, 2026-12-27)은 스타일·글꼴·manifest·form 보내는 곳 4개를 더했다.
// 값은 위 1단계 정책(DIRECTIVES)에서 그대로 골라 쓰므로 두 정책이 어긋날 수 없다. 여기 없는 것(그림·연결·영상·칸막이)은 계속 보고만 한다.
// 되돌리기: 뒤의 4개를 WEB2_ENFORCE_DIRECTIVES에서 빼는 되돌리기 PR 하나(merge하면 Worker가 저절로 배포된다).
// 보고 지시어(report-uri·report-to)는 붙이지 않는다: 같은 지시어·같은 값이 보고 전용 정책에도 있어 위반은 거기서 한 번만 보고된다(두 번 세지 않게).
// frame-ancestors 'self'를 함께 넣어, 이 두 화면에서는 SEC-보안헤더의 막는 CSP(frame-ancestors 한 줄)를 이 값이 대신한다.
// worker-src를 함께 넣는 까닭: 없으면 브라우저가 작업자(pdf.js blob: worker·서비스워커)를 script-src로 판정해 blob: 작업자가 막힌다.
export const WEB2_ENFORCE_DIRECTIVES = Object.freeze(['script-src', 'script-src-attr', 'worker-src', 'object-src', 'base-uri', 'frame-ancestors',
  'style-src', 'font-src', 'manifest-src', 'form-action']);
export const WEB2_ENFORCE_CSP = WEB2_ENFORCE_DIRECTIVES
  .map(name => DIRECTIVES.find(([directive]) => directive === name))
  .map(([name, values]) => `${name} ${values.join(' ')}`)
  .join('; ');
// OPS(#3646) CSP 다음 판 준비(아직 켜지 않음 — Worker는 위 WEB2_ENFORCE_CSP를 붙인다): 연결·영상/소리·칸막이(frame)까지 막기.
// 켜는 방법: 운영 위반 개수 표에서 그 지시어의 줄이 0(또는 브라우저 확장 같은 바깥 것뿐)인지 보고 아래 걸림을 푼 뒤, 이름을 하나씩 위 목록으로 옮긴다.
// 지금 켜지 않는 까닭(코드로 확실하다고 말할 수 없음 — 막으면 올리기·받기·재생이 끊긴다):
//  - connect-src: [파일] 원드라이브 올리기 자리는 서버(cloud-files safeUploadUrl)가 graph.microsoft.com·*.onedrive.com도 내줄 수 있는데 정책에는 없다.
//  - frame-src: HTML 보기 칸막이(html-frame.js) 속 메일·전화 링크를 누르면 브라우저가 그 주소도 칸막이 이동으로 보고 막아, 보던 HTML이 닫힌다
//    (시험 html-frame-reload.spec.mjs '떠나지 않는 누름'이 이 정책을 붙이면 실패). 그 누름을 먼저 풀고 켠다.
//  - connect-src·media-src: [사진]의 원드라이브 원본·재생 주소(diary-onedrive.js safeThumbUrl)는 호스트 묶음으로 거르지 않는다.
// 넣지 않는 것과 까닭:
//  - img-src: 읽을 거리 원문 보기(app/now-detail.js)가 기사 본문 사진을 기사 사이트 주소에서 바로 불러온다(주소가 정해져 있지 않음). 보고만 한다.
//  - default-src: 넣으면 여기 없는 지시어(img-src 등)가 'self'로 떨어져 위 사진이 함께 막힌다. img-src를 정한 뒤 마지막에 넣는다.
export const WEB2_ENFORCE_NEXT_DIRECTIVES = Object.freeze([...WEB2_ENFORCE_DIRECTIVES, 'connect-src', 'media-src', 'frame-src']);
export const WEB2_ENFORCE_CSP_NEXT = WEB2_ENFORCE_NEXT_DIRECTIVES
  .map(name => DIRECTIVES.find(([directive]) => directive === name))
  .map(([name, values]) => `${name} ${values.join(' ')}`)
  .join('; ');
export const WEB2_REFERRER_POLICY = 'strict-origin-when-cross-origin';

// 이 정책을 붙이는 Web2 화면: 첫 화면·로그인 화면과, 로그인 상태로 열리는 작은 화면 넷(저장 창·연결 동의·폰 앱 로그인 복귀·원드라이브 복귀).
// 넷도 인라인 스크립트는 없거나 테마 첫 줄 하나뿐이다(tests/web2-csp.test.mjs가 본다). 공유 페이지(/work/share/)는 자기 meta CSP가 있고, HTML 칸막이 안쪽 문서·HWP 편집기는 범위 밖.
const CSP_PAGES = new Set(['/work/app/', '/work/app/index.html', '/work/app/login/', '/work/app/login/index.html',
  '/work/app/save/', '/work/app/save/index.html', '/work/app/oauth-consent/', '/work/app/oauth-consent/index.html',
  '/work/app/native-callback.html', '/work/app/onedrive-return.html']);
// OPS-기능갈래미리보기: 기능 갈래 미리보기(/work/app/preview/<이름>/, scripts/build-previews.mjs)의 첫 화면·로그인 화면도 운영과 같은 정책을 받는다
// (같은 주소에서 미리보기만 보호가 얇아지지 않게).
export const PREVIEW_CSP_PAGE = /^\/work\/app\/preview\/[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?\/(?:index\.html|login\/(?:index\.html)?)?$/;
export function web2CspPage(pathname) {
  return CSP_PAGES.has(pathname) || PREVIEW_CSP_PAGE.test(pathname);
}

// SEC-보안헤더: Web2(/work/app/**) 모든 응답에 붙이는 막는 헤더. 위 보고 전용 CSP와 별개로 지금 바로 적용한다.
// - frame-ancestors 'self': 다른 사이트가 로그인된 Web2를 자기 페이지 안(iframe)에 끼워 넣지 못하게(클릭재킹 방지).
//   Web2 안 칸막이(HWP 편집기·내 업무 현황)는 같은 주소라 그대로 된다. 폰 앱은 WebView로 직접 열어 영향 없다.
// - X-Frame-Options: frame-ancestors를 모르는 옛 브라우저용 같은 뜻.
// - nosniff: 파일 형식(Content-Type)과 다르게 해석하지 않게(스크립트·스타일로 몰래 실행 방지).
export const WEB2_FRAME_ANCESTORS_CSP = "frame-ancestors 'self'";
export const WEB2_SECURITY_HEADERS = Object.freeze([
  ['Content-Security-Policy', WEB2_FRAME_ANCESTORS_CSP],
  ['X-Frame-Options', 'SAMEORIGIN'],
  ['X-Content-Type-Options', 'nosniff']
]);
