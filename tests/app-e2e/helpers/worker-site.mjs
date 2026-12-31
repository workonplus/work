// 이슈 5561: 저장소 파일을 '운영 주소'로 열어 보는 시험 도구. 브라우저가 workonplus.com·bokdoong.com을 부르면 진짜 Worker(cloudflare/bokdoong-router.mjs)를
// 지나게 하고, Worker가 Pages에 묻는 것은 저장소 파일로 답한다. 네트워크로 나가지 않는다. API 흉내(Supabase)는 부르는 시험이 따로 한다.
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import router from '../../../cloudflare/bokdoong-router.mjs';

const ROOT = new URL('../../../', import.meta.url), PAGES = 'https://workonplus.github.io/work/';
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm'};
export const WORKER_SITES = Object.freeze(['workonplus.com', 'www.workonplus.com', 'bokdoong.com']);
async function pagesFile(url) {
  let path = decodeURIComponent(url.href.slice(PAGES.length).split(/[?#]/)[0]);
  if (!path || path.endsWith('/')) path += 'index.html';
  try { return new Response(await readFile(new URL(path, ROOT)), {headers: {'Content-Type': TYPES[extname(path)] || 'application/octet-stream', ETag: '"repo"'}}); }
  catch { return new Response('not found', {status: 404}); }
}
// Worker는 전역 fetch를 쓴다. Pages 주소만 저장소 파일로 답하고 그 밖은 원래대로 둔다(한 번만 건다).
const real = globalThis.fetch;
globalThis.fetch = (input, init) => { const url = new URL(input?.url || String(input)); return url.href.startsWith(PAGES) ? pagesFile(url) : real(input, init); };
/** page의 요청 가운데 위 호스트를 모두 Worker로 보낸다. 답한 주소 목록을 돌려준다. */
export async function serveWorkerSites(page) {
  const seen = [];
  await page.route(url => WORKER_SITES.includes(url.hostname), async route => {
    const request = route.request(), url = request.url();
    seen.push(url);
    const response = await router.fetch(new Request(url, {method: request.method(), headers: request.headers(), redirect: 'manual'}));
    const headers = Object.fromEntries(response.headers), body = Buffer.from(await response.arrayBuffer());
    await route.fulfill({status: response.status, headers, body});
  });
  return seen;
}
