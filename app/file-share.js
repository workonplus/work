// 파일 [공유](요청 5274): 파일 자체를 기기 공유 창(카톡·텔레그램 등)으로 보내는 길 하나 — 드라이브(files.js)와 업무 자료(library-upload.js)가 같이 쓴다.
// 폰 앱(WebView)은 navigator.share가 없어 앱 다리(app-share.js), 폰·태블릿 브라우저는 navigator.share. 바이트는 이 화면 메모리에만 둔다.
// 업무 자료는 마우스 PC에 [공유]를 두지 않는다(2026-12-25 사용자 결정 — 윈도우 공유 창이 빈 채 멈춤).
import {MENU_WORDS} from './menu-words.mjs';
import {appShare, docMimeOf, OUT_FILE_MAX} from './app-share.js';

export const FILE_SHARE_TEXT = Object.freeze({
  kind: `이 종류는 공유 창으로 못 보내요. [${MENU_WORDS.download}]를 써 주세요.`,
  big: '파일이 너무 커서 공유 창으로 못 보내요.',
  wait: '공유 창을 준비해요…',
  busy: '앞 공유가 끝나는 중이에요. 잠시 뒤 다시 눌러 주세요.',
  fail: '공유하지 못했어요. 잠시 뒤 다시 해 주세요.',
  again: '파일을 받았어요. [공유]를 한 번 더 눌러 주세요.',
});
const nativeShare = nav => typeof nav?.share === 'function' && typeof nav.canShare === 'function';

// 폰 앱 다리로 파일 하나. file: {name, mime, size}, getBlob() → Blob, say(글 — '' 이면 지움).
export async function shareFileByApp({name = '', mime = '', size = 0}, getBlob, say, {app = appShare()} = {}) {
  if (!docMimeOf(name) && !/^image\//.test(mime || '')) { say(FILE_SHARE_TEXT.kind); return 'kind'; }
  if (Number(size) > OUT_FILE_MAX) { say(FILE_SHARE_TEXT.big); return 'big'; }
  say(FILE_SHARE_TEXT.wait, true);
  const blob = await getBlob();
  if (blob.size > OUT_FILE_MAX) { say(FILE_SHARE_TEXT.big); return 'big'; }
  const result = await app.share([{file: new File([blob], name, {type: blob.type || mime || ''})}]);
  say(result === 'shared' ? '' : result === 'busy' ? FILE_SHARE_TEXT.busy : FILE_SHARE_TEXT.fail);
  return result;
}

// 받는 동안 누른 효력이 끝나 브라우저가 공유 창을 거절하면(큰 파일·느린 연결) 받은 파일을 1분 들고 있다가 다시 누를 때 바로 연다.
const READY_MS = 60000;
let ready = null;
export async function shareFile({key = '', name = '', mime = '', size = 0}, getBlob, say, {nav = globalThis.navigator, app = appShare(), now = Date.now} = {}) {
  if (!nativeShare(nav)) {
    if (!await app.ready()) { say(FILE_SHARE_TEXT.fail); return 'failed'; }
    return shareFileByApp({name, mime, size}, getBlob, say, {app});
  }
  let file = ready && ready.key === key && now() - ready.at < READY_MS ? ready.file : null;
  ready = null;
  if (!file) {
    if (Number(size) > OUT_FILE_MAX) { say(FILE_SHARE_TEXT.big); return 'big'; }
    say(FILE_SHARE_TEXT.wait, true);
    const blob = await getBlob();
    file = new File([blob], name, {type: docMimeOf(name) || mime || blob.type || 'application/octet-stream'});
  }
  if (!nav.canShare({files: [file]})) { say(FILE_SHARE_TEXT.kind); return 'kind'; }
  try { await nav.share({files: [file], title: name}); say(''); return 'shared'; }
  catch (e) {
    if (e?.name === 'AbortError') { say(''); return 'closed'; }
    if (e?.name === 'NotAllowedError') { ready = {key, file, at: now()}; say(FILE_SHARE_TEXT.again); return 'again'; }
    say(FILE_SHARE_TEXT.fail); return 'failed';
  }
}
