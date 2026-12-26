import {waitHtml} from './wait-state.js';
// MD-표시보완: 바구니 메모의 .html 첨부(ChatGPT HTML)를 칸막이 iframe으로 보여 준다(hwp-frame.js와 같은 sandbox 방식).
// - sandbox="allow-scripts"만 준다(allow-same-origin·forms·popups·top-navigation 없음). 문서는 고유 origin("null")이 되어
//   Web2 창(parent·top)·로그인 정보·저장소·쿠키에 닿지 못하고, 폼 제출·새 창·최상위 이동도 막힌다.
// - 문서 맨 앞에 CSP(default-src 'none', 인라인 스타일·스크립트·data: 이미지·글꼴만)를 붙여 모든 네트워크 요청을 막는다.
// - 높이는 칸막이 안 스크립트가 보낸 숫자만 받는다(보낸 창이 그 iframe일 때만, 범위 제한).
// - 내용은 document-actions `html-view`(읽기 전용, 2MB까지)로 받는다. 요청은 자동으로 다시 보내지 않는다.
// - 메모 읽기(basket.js)와 노트 읽기(basket-notes.js)는 paintHtmlAttachments 하나로 같은 칸막이를 그린다(BUG-노트HTML표시).
import {frameDocument, isHtmlName, HTML_MAX_BYTES} from './chatgpt-html.mjs';
// NOTE-내용확대축소: 칸막이 안 문서 배율 = 노트 내용 배율 하나(note-zoom.js). 바뀌면 칸막이를 새 배율 문서로 다시 그린다(sandbox·CSP 그대로).
// [크게 보기] 안에서도 같은 [−] 100% [+]가 머리 줄에 보인다(작은 보기에서는 노트 머리 줄의 묶음을 쓴다 — 두 번 보이지 않게).
import {noteZoom, zoomScale, zoomControl, bindZoomKeys, NOTE_ZOOM_EVENT} from './note-zoom.js';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('html-frame');

export const HTML_FRAME_TEXT = Object.freeze({
  notReady: 'HTML 보기 서버가 아직 준비되지 않았어요. [Drive에서 열기]로 확인해 주세요.',
  session: '로그인을 확인하지 못했어요. 다시 로그인한 뒤 열어 주세요.',
  tooLarge: '2MB보다 큰 HTML은 화면으로 보지 않아요. [Drive에서 열기]로 확인해 주세요.',
  failed: 'HTML을 불러오지 못했어요.',
  left: '칸막이 안 문서가 다른 주소로 이동하려 해서 닫았어요. [다시 보기]로 처음 화면을 열 수 있어요.',
});
const OLD_SERVER = new Set(['document_id가 필요합니다.', 'Unknown action']);
const MIN_HEIGHT = 120, MAX_HEIGHT = 20000;
const OWN_LOADS = 2; // 안쪽 문서 자체 + HTML을 써 넣은 뒤(show() 설명)
// 써 넣은 문서의 load 뒤 'drawn'을 기다리는 여유. 'drawn'은 그 load를 내는 도중에 보내므로 보통 바로 온다(바쁜 기기 시험: html-frame-reload.spec).
const DRAWN_WAIT_MS = 1500;
const FRAME_HOST_URL = new URL('./html-frame-host.html', import.meta.url).href;
const fail = (kind, message) => Object.assign(new Error(message), {kind});

export async function openBasketHtml(noteId, fileId, options = {}) {
  return requestHtml({note_id: noteId, drive_file_id: fileId}, options);
}

// PRESS-자료실편입: 자료실 자료(.html)도 같은 html-view로 읽는다(document_id). 자료실 .html을 아직 모르는 서버는
// "바구니 메모의 첨부만" 거절을 보낸다 → notReady([Drive에서 열기] 안내).
const LIBRARY_NOT_YET = new Set(['바구니 메모의 첨부만 화면으로 볼 수 있습니다.']);
export async function openLibraryHtml(documentId, options = {}) {
  return requestHtml({document_id: documentId}, {...options, notYet: LIBRARY_NOT_YET});
}

async function requestHtml(target, {rt = window.KPTURuntime, fetcher = fetch, timeoutMs = 60000, notYet = null} = {}) {
  if (!(await rt.session.ensure())) throw fail('session', HTML_FRAME_TEXT.session);
  const session = rt.session.read();
  if (!session?.access_token) throw fail('session', HTML_FRAME_TEXT.session);
  let timer, response;
  try {
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(fail('failed', HTML_FRAME_TEXT.failed)), timeoutMs); });
    response = await Promise.race([fetcher(rt.config.url + '/functions/v1/document-actions', {
      method: 'POST', cache: 'no-store',
      headers: {apikey: rt.config.key, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'html-view', ...target}),
    }), deadline]);
  } catch (err) {
    throw err?.kind ? err : fail('failed', HTML_FRAME_TEXT.failed + ' 네트워크를 확인해 주세요.');
  } finally { clearTimeout(timer); }
  let data = null;
  try { data = await response.json(); } catch {}
  if (response.ok) {
    if (data?.ok !== true || typeof data.html !== 'string') throw fail('failed', HTML_FRAME_TEXT.failed);
    return {html: data.html, fileName: String(data.file_name || '')};
  }
  if (response.status === 401) throw fail('session', HTML_FRAME_TEXT.session);
  // The gateway refuses these before the function runs; an older function does not know the action.
  const error = String(data?.error || '');
  if ([403, 404, 405].includes(response.status) || OLD_SERVER.has(error) || notYet?.has(error)) throw fail('notReady', HTML_FRAME_TEXT.notReady);
  if (data?.code === 'FILE_TOO_LARGE') throw fail('tooLarge', HTML_FRAME_TEXT.tooLarge);
  throw fail('failed', [HTML_FRAME_TEXT.failed, data?.error].filter(Boolean).join(' '));
}

// One listener for every frame: a height is accepted only from that frame's own window.
const frames = new Set();
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('message', event => {
    for (const frame of frames) {
      if (!frame.isConnected) { frames.delete(frame); continue; }
      if (event.source !== frame.contentWindow) continue;
      const data = event.data;
      if (data?.type !== 'web2-html-height' || !Number.isFinite(data.height)) return;
      // 칸막이 테두리는 안쪽 높이에 들지 않는다: 더해 주지 않으면 안쪽이 늘 2px 모자라 조금씩 줄어드는 알림이 되풀이됐다(이슈 4945번).
      frame.style.height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(data.height))) + Math.max(0, frame.offsetHeight - frame.clientHeight) + 'px';
      return;
    }
  });
}

function button(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'secondary'; b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

// Shows html in host. Returns {close()}. The frame never reaches Web2: no same-origin, no network, no top navigation.
// showTitle=false: 둘러싼 창 머리가 이미 제목을 보여 줄 때(자료실 HTML 보기) 같은 제목을 두 번 그리지 않는다.
export function mountHtmlFrame(host, html, {title = 'ChatGPT HTML', showTitle = true} = {}) {
  listen();
  const box = document.createElement('div'), bar = document.createElement('div'), note = document.createElement('p');
  box.className = 'html-frame'; bar.className = 'html-frame-bar'; note.className = 'html-frame-note'; note.setAttribute('role', 'status');
  const name = document.createElement('b');
  name.className = 'html-frame-title'; name.textContent = title;
  let frame = null, full = false, shownZoom = noteZoom(), stopWaitingNow = () => {};
  const big = button('크게 보기', () => setFull(!full));
  const zoom = zoomControl(); zoom.node.classList.add('html-frame-zoom');
  const unbindKeys = bindZoomKeys(box, {active: () => full});
  const onZoom = () => { if (noteZoom() !== shownZoom && frame) show(); };
  window.addEventListener(NOTE_ZOOM_EVENT, onZoom);
  // Escape leaves the full view only; the memo screen around it must not also close.
  const onKey = event => { if (event.key === 'Escape' && full) { event.preventDefault(); event.stopPropagation(); setFull(false); } };
  box.addEventListener('keydown', onKey);
  const onOutsideKey = event => { if (!box.contains(event.target)) onKey(event); };
  function setFull(on) {
    full = on;
    box.classList.toggle('html-frame-full', on);
    big.textContent = on ? '작게 보기' : '크게 보기';
    big.setAttribute('aria-pressed', String(on));
    if (on) { box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title); document.addEventListener('keydown', onOutsideKey); }
    else { box.removeAttribute('role'); box.removeAttribute('aria-modal'); box.removeAttribute('aria-label'); document.removeEventListener('keydown', onOutsideKey); }
    big.focus();
  }
  function show() {
    note.textContent = '';
    // 다시 그릴 때 높이는 배율 비율만큼 미리 맞춰 둔다(안 문서가 새 높이를 보내면 그 값으로).
    const was = frame ? parseFloat(frame.style.height) || 360 : 0, ratio = noteZoom() / shownZoom;
    shownZoom = noteZoom();
    stopWaitingNow(); frame?.remove(); frames.delete(frame);
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('loading', 'lazy');
    frame.title = title;
    frame.className = 'html-frame-view';
    frame.style.height = was ? Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(was * ratio))) + 'px' : '360px';
    // 이 칸막이가 스스로 내는 load는 정확히 두 번이다: ① 안쪽 문서(host) 자체 ② 넘겨받은 HTML을 document.write/close로 쓴 뒤.
    // host는 자기 load가 끝난 뒤에야 준비 신호를 보내므로(html-frame-host.js) ①·②가 하나로 합쳐지지 않는다(이슈 4934번의 원인이 이 순서였다).
    // 두 번째 준비 신호(안쪽 문서가 다시 만들어짐)면 바로 닫는다. 세 번째부터의 load는 이동·새로고침이거나, 문서가 스스로 document.open으로 다시 쓴 것이다(이슈 4945번 ③).
    // 다시 쓴 것이면 창 안의 host 스크립트가 그대로 살아 있고, 이동했으면 그 창의 스크립트와 port가 함께 사라진다. 그래서 port로 물어 답이 올 때만 그대로 둔다.
    // 묻는 동안에는 감춰 두고(이동해 간 문서가 보이거나 눌리지 않게) 답이 없으면 닫는다. 답의 수를 물음의 수와 맞춰, 앞 물음의 답으로 뒤의 이동을 넘기지 않는다.
    // 두 번째 load가 써 넣은 문서의 것인지는 host에만 넘긴 MessagePort의 'drawn'으로 안다. 써 넣은 문서가 자기 load 전에 이동하면
    // 'drawn'이 오지 않으므로 DRAWN_WAIT_MS 뒤에 닫는다. 창 message로 오는 신호는 안쪽 HTML이 흉내 낼 수 있어 쓰지 않는다.
    // 같은 port의 'leaving'(문서가 떠나려는 순간)이 오면 load를 기다리지 않고 바로 닫는다 — 끝나지 않는 주소는 load가 오지 않는다(이슈 4945번 ②).
    // 앱 화면 자체가 움직이려 할 때(새로고침·앱의 전화 링크)도 안쪽 문서에 beforeunload가 난다. 그것은 문서의 이동이 아니라서 세지 않는다(안쪽 문서는 앱 화면을 움직일 수 없다).
    let loads = 0, readies = 0, drawn = false, port = null, drawnTimer = 0, asked = 0, pageMoving = false, pageTimer = 0;
    const view = frame;
    const onPageMove = () => { pageMoving = true; clearTimeout(pageTimer); pageTimer = setTimeout(() => { pageMoving = false; }, 1000); };
    const stopWaiting = () => { window.removeEventListener('message', onReady); window.removeEventListener('beforeunload', onPageMove); clearTimeout(drawnTimer); clearTimeout(pageTimer); port?.close(); };
    // 부모 화면이 칸막이를 옮겨 붙이면(폴드 펼침·창 폭: 노트 상세 칸이 두 칸 ↔ 한 화면 자리로 옮겨 감, 요청 4945번) 브라우저는 iframe 창을 버리고 새 창으로
    // 다시 불러온다. 이것은 문서의 이동이 아니라서, 새 칸막이로 처음 HTML을 다시 그린다. 창 객체(WindowProxy)는 안쪽 문서가 어디로 이동해도 같고
    // 부모 DOM에서 떼었다 붙일 때만 바뀐다. 안쪽 문서(고유 origin)는 부모 DOM에 손댈 수 없어 이 판정을 만들어 낼 수 없다.
    let shell = null;
    const redrawIfMoved = () => {
      if (frame !== view || !view.isConnected || !shell || view.contentWindow === shell) return false;
      show();
      return true;
    };
    const leave = () => {
      if (frame !== view || redrawIfMoved()) return;
      stopWaiting(); frames.delete(frame); frame.remove(); frame = null;
      note.textContent = HTML_FRAME_TEXT.left;
      again.hidden = false;
    };
    frame.addEventListener('load', () => {
      if (frame !== view || redrawIfMoved()) return;
      if (++loads > OWN_LOADS) {
        if (!drawn || !port) return leave();
        asked++; view.style.visibility = 'hidden'; clearTimeout(drawnTimer); drawnTimer = setTimeout(leave, DRAWN_WAIT_MS);
        return port.postMessage({type: 'same'});
      }
      if (loads === OWN_LOADS && !drawn) drawnTimer = setTimeout(leave, DRAWN_WAIT_MS);
    });
    // OPS1(요청 3646): srcdoc이 아니라 같은 주소의 안쪽 문서를 열고, 그 문서가 준비됐다고 알리면 HTML을 한 번 넘긴다(html-frame-host.js).
    // srcdoc은 Web2 화면의 CSP를 물려받아 화면이 스크립트를 막으면 HTML 속 스크립트도 막히기 때문이다.
    const doc = frameDocument(html, {zoom: zoomScale(shownZoom)});
    const onReady = event => {
      if (event.source !== view.contentWindow || event.data?.type !== 'web2-html-frame-ready') return;
      if (++readies > 1) return leave();
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = ({data}) => {
        if (data?.type === 'leaving' && !pageMoving) return leave();
        if (data?.type === 'drawn') { drawn = true; clearTimeout(drawnTimer); }
        if (data?.type === 'same' && asked && !--asked) { clearTimeout(drawnTimer); view.style.visibility = ''; }
      };
      view.contentWindow.postMessage({type: 'web2-html-frame', html: doc}, '*', [channel.port2]);
    };
    window.addEventListener('message', onReady);
    window.addEventListener('beforeunload', onPageMove);
    stopWaitingNow = stopWaiting;
    frame.src = FRAME_HOST_URL;
    frames.add(frame);
    again.hidden = true;
    box.append(frame);
    shell = view.contentWindow;
  }
  const again = button('다시 보기', show);
  again.hidden = true;
  if (showTitle) bar.append(name);
  bar.append(zoom.node, big, again);
  box.append(bar, note);
  host.replaceChildren(box);
  show();
  return {close() { if (full) setFull(false); stopWaitingNow(); frames.delete(frame); window.removeEventListener(NOTE_ZOOM_EVENT, onZoom); zoom.destroy(); unbindKeys(); box.remove(); }};
}


// The .html attachments a note shows as frames, in attachment order.
export const htmlAttachments = attachments => (Array.isArray(attachments) ? attachments : [])
  .filter(file => isHtmlName(file?.file_name) && typeof file.drive_file_id === 'string' && file.drive_file_id);

// BUG-노트HTML표시: one painter for the memo and note read views. Each .html attachment gets one
// [data-basket-html-view] box in host; a box already shown is kept (read once per opened note, never re-sent).
// isCurrent() is false once the view moved to another note or account; a late answer is then dropped.
export function paintHtmlAttachments(host, {noteId, attachments, isCurrent = () => true, rt = window.KPTURuntime}) {
  if (!host) return 0;
  const files = htmlAttachments(attachments);
  const wanted = new Set(files.map(file => file.drive_file_id));
  host.querySelectorAll('[data-basket-html-view]').forEach(box => { if (!wanted.has(box.dataset.basketHtmlView)) box.remove(); });
  const shown = new Set(Array.from(host.querySelectorAll('[data-basket-html-view]'), box => box.dataset.basketHtmlView));
  for (const file of files) {
    if (shown.has(file.drive_file_id)) continue;
    const box = document.createElement('section');
    box.className = 'basket-html-view'; box.dataset.basketHtmlView = file.drive_file_id; box.setAttribute('aria-label', `${file.file_name || 'HTML'} 화면`);
    host.append(box); void loadHtmlView(box, file, {noteId, isCurrent, rt});
  }
  return files.length;
}
async function loadHtmlView(box, file, {noteId, isCurrent, rt}) {
  const live = () => box.isConnected && isCurrent();
  const say = text => { const p = document.createElement('p'); p.className = 'basket-html-message'; p.setAttribute('role', 'status'); p.textContent = `${file.file_name || 'HTML'}: ${text}`; box.replaceChildren(p); };
  if (Number(file.size_bytes) > HTML_MAX_BYTES) return say(HTML_FRAME_TEXT.tooLarge);
  box.innerHTML = waitHtml({rows:4});
  try { const {html} = await openBasketHtml(noteId, file.drive_file_id, {rt}); if (live()) mountHtmlFrame(box, html, {title: file.file_name || 'ChatGPT HTML'}); }
  catch (err) { if (live()) say(err?.message || HTML_FRAME_TEXT.failed); }
}
