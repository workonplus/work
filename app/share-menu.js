// PC공유메뉴(요청함 10/30 10:27, 사용자 결정 '위 추천안대로'): 넓은 화면(761px~: PC·펼친 폴드)의 [공유]는 윈도우 공유 창 대신
// 누른 자리에 Web2 작은 메뉴(공용 anchored-menu)를 연다: [사진 복사] [일기에 넣기] [다운로드] [다른 앱으로 공유…](= 지금의 기기 공유 창).
// 항목 이름·순서는 공용 목록 하나(photo-menu-items.mjs, S49-9 PHOTO-메뉴항목통일)에서 읽는다.
// - [사진 복사]: navigator.clipboard.write(image/png) → 텔레그램·카톡·Claude 입력칸에 Ctrl+V. PNG가 아닌 그림은 이 화면 메모리에서 PNG로 바꾼다.
//   ClipboardItem에는 바이트를 기다리는 약속(Promise)을 넘겨, 받는 동안에도 누른 효력(사용자 동작)이 이어지게 한다.
// - SHARE-노트로(2026-11-28 사용자 결정): 옛 [업데이트로 보내기](잊지 말기로 보냄)는 없앴다.
// - [다운로드]: 이 화면 메모리의 바이트를 파일로(photo-share.js saveBlobFile). 동영상은 원본 받기(부르는 쪽이 준 download)로 안내한다.
// - 동영상은 [사진 복사]·[일기에 넣기] 줄이 없다(이 화면에 동영상 바이트가 없음).
// 좁은 화면(≤760px: 폰·접은 폴드)은 지금처럼 바로 기기(안드로이드) 공유 창이다(native()).
// 데스크톱 브라우저는 폭과 상관없이 작은 메뉴이고 [다른 앱으로 공유…] 줄이 없다(2026-12-25 사용자 결정 — 윈도우 공유 창이 빈 채 멈춰 닫히지 않음).
// 바이트는 메모리에만 두고 브라우저 저장소에 두지 않는다. 원드라이브 임시 주소를 글자로 넘기지 않는다.
import {createAnchoredMenu} from './anchored-menu.js';
import {notify} from './small-notice.js';
import {saveBlobFile} from './photo-share.js';
import {appShare, inPhoneApp} from './app-share.js';
import {PHOTO_ACT_TEXT, SEND_ROWS} from './photo-menu-items.mjs';
import {WIDE_SHARE_QUERY, wideShare, desktopBrowser} from './link-share-model.mjs';

// 넓은 화면 기준은 link-share-model.mjs 한 곳(기사 [공유]도 같은 값).
export {WIDE_SHARE_QUERY, wideShare};
export const SHARE_ROW_TEXT = Object.freeze({copy: PHOTO_ACT_TEXT.copy, diary: PHOTO_ACT_TEXT.diary, plant: PHOTO_ACT_TEXT.plant, download: PHOTO_ACT_TEXT.download, native: PHOTO_ACT_TEXT.native, delete: PHOTO_ACT_TEXT.delete});
export const SHARE_NOTE = Object.freeze({
  copied: '복사했어요',
  copyFail: `복사하지 못했어요. [${PHOTO_ACT_TEXT.download}]로 받아 주세요.`,
  copyUnsupported: `이 브라우저는 사진 복사를 못 해요. [${PHOTO_ACT_TEXT.download}]로 받아 주세요.`,
  none: '사진이 아직 뜨지 않았어요. 사진이 뜬 뒤 다시 눌러 주세요.',
  // 폰 앱 화면(WebView)은 메모리의 그림을 파일로 받지 못한다(photo-share.js) — 아무 일 없이 끝나지 않게 말한다.
  appDownload: `이 앱에서는 사진을 파일로 저장하지 못해요. [${PHOTO_ACT_TEXT.native}]로 보내 주세요.`,
  videoDownload: `동영상은 [ⓘ 정보]의 [⤓ ${PHOTO_ACT_TEXT.original}]로 받아 주세요.`,
});

// 메뉴 줄(순서는 photo-menu-items.mjs PHOTO_MENUS.viewerShare): 동영상은 복사·보내기 없음, 여러 장이면 복사 없음(클립보드는 그림 한 장), 기기 공유 창이 없으면 그 줄 없음.
// S48-56: [일기에 넣기]는 부르는 쪽이 diary()를 줄 때만(찍은 날 일기에 넣는 일은 사진 화면이 안다).
export function shareRows({video = false, count = 1, native = false, diary = false, plant = false, remove = false} = {}) {
  const rows = [];
  if (!video && count === 1) rows.push('copy');
  const send = {diary, plant}; // 부르는 쪽이 준 것만, 순서는 SEND_ROWS
  if (!video) rows.push(...SEND_ROWS.filter(id => send[id]));
  rows.push('download');
  if (native) rows.push('native');
  if (remove) rows.push('delete'); // 부르는 쪽이 remove()를 줄 때만(식물 기록 사진 [삭제]), 늘 맨 아래
  return rows;
}

// 그림 바이트 → PNG(클립보드는 image/png만 받는다). 이미 PNG면 그대로.
export async function pngBlob(blob, {createBitmap = globalThis.createImageBitmap, doc = globalThis.document} = {}) {
  if (!blob) return null;
  if (blob.type === 'image/png') return blob;
  if (typeof createBitmap !== 'function' || !doc) return null;
  const bitmap = await createBitmap(blob);
  const canvas = doc.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return await new Promise(ok => canvas.toBlob(b => ok(b && b.size ? b : null), 'image/png'));
}

// [사진 복사] 한 번. 돌려주는 값: 'copied' · 'unsupported'(클립보드 쓰기 없음) · 'none'(바이트 없음) · 'failed'(브라우저가 거절).
export async function copyImage(getBlob, {nav = globalThis.navigator, Item = globalThis.ClipboardItem, toPng = pngBlob, app = appShare()} = {}) {
  // PHOTO-꾹누르기메뉴(S49-18): 폰 앱(WebView)은 clipboard.write가 없거나 막혀 있어 앱 다리로 안드로이드 클립보드에 그림을 넣는다.
  if (app?.known?.()) {
    let file = null;
    try { file = await getBlob(); } catch { file = null; }
    if (!file) return 'none';
    const r = await app.copy(file);
    return r === 'copied' ? 'copied' : r === 'none' ? 'none' : 'failed';
  }
  if (typeof nav?.clipboard?.write !== 'function' || typeof Item !== 'function') return 'unsupported';
  let empty = false;
  const png = Promise.resolve().then(getBlob).then(blob => { if (!blob) { empty = true; throw new Error('none'); } return toPng(blob); })
    .then(blob => { if (!blob) { empty = true; throw new Error('none'); } return blob; });
  try {
    await nav.clipboard.write([new Item({'image/png': png})]);
    return 'copied';
  } catch {
    await png.catch(() => {});
    return empty ? 'none' : 'failed';
  }
}

let ctx = null, menu = null;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function ensureMenu() {
  menu ||= createAnchoredMenu({id:'shareMenu', className:'od-link-menu share-menu', label:'공유', historyKey:'kptuShareMenu',
    // 크게 보기(dialog) 안에서 연 메뉴는 그 dialog 안에 둔다(가려지지 않게).
    parent:trigger => trigger.closest('[role="dialog"]') || document.body,
    key:() => 'share',
    // [삭제]는 공용 지우기 모양(base-ui.css RC1-06: 경고색 + 위 구분선).
    render:() => (ctx?.rows || []).map(id => `<button type="button"${id === 'delete' ? ' class="od-link-danger"' : ''} data-share-act="${id}">${esc(SHARE_ROW_TEXT[id])}</button>`).join(''),
    onAction:button => runRow(button.dataset.shareAct)});
  return menu;
}
async function runRow(id) {
  const c = ctx; if (!c) return;
  const say = c.note || ((text, ms) => notify(text, {ms}));
  if (id === 'native') return c.native?.();
  if (id === 'diary') return c.diary?.();
  if (id === 'plant') return c.plant?.();
  if (id === 'delete') return c.remove?.();
  if (id === 'copy') {
    const result = await copyImage(async () => (await c.getFiles())?.[0] || null);
    say(result === 'copied' ? SHARE_NOTE.copied : result === 'none' ? SHARE_NOTE.none : result === 'unsupported' ? SHARE_NOTE.copyUnsupported : SHARE_NOTE.copyFail, 4000);
    return;
  }
  if (id === 'download') return downloadRow(c, say);
}
// [다운로드] 줄. 부르는 쪽이 준 길(download)이 먼저, 동영상은 원본 받기 안내, 그 밖에는 이 화면 메모리의 그림을 파일로.
// 폰 앱 화면에서는 그 파일 저장이 되지 않으므로 받지도 않고 안 된다고 말한다(조용히 끝나거나 저장했다고 하지 않는다).
export async function downloadRow(c, say, {inApp = inPhoneApp(), save = saveBlobFile} = {}) {
  if (c.download) return c.download();
  if (c.video) { say(SHARE_NOTE.videoDownload, 5000); return 'video'; }
  if (inApp) { say(SHARE_NOTE.appDownload, 6000); return 'app'; }
  const files = await c.getFiles();
  if (!files?.length) { say(SHARE_NOTE.none, 4000); return 'none'; }
  files.forEach(file => save(file, file.name));
  return 'saved';
}

// [공유]를 눌렀을 때 하나의 입구. 넓은 화면이면 메뉴를 열고 'menu', 좁은 화면이면 native()를 그대로 부르고 'native'.
// opts: {video, count, getFiles: () => Promise<File[]>, native: () => void, download?: () => void, diary?: () => void, plant?: () => void, note?: (text, ms) => void, remove?: () => void}
// PHOTO-폰앱공유: 폰 앱(0.4.7+)은 navigator.share 대신 앱 다리로 안드로이드 공유 창을 띄우므로, 펼친 폴드 메뉴에도 [다른 앱으로 공유…]가 있다.
export function shareFrom(trigger, opts = {}, {wide = wideShare(), nav = globalThis.navigator, app = appShare(), desktop = desktopBrowser()} = {}) {
  if ((!wide && !desktop) || !trigger) { opts.native?.(); return 'native'; }
  const canNative = !desktop && typeof opts.native === 'function' && (typeof nav?.share === 'function' || app.known());
  ctx = {...opts, rows:shareRows({video:!!opts.video, count:opts.count ?? 1, native:canNative, diary:typeof opts.diary === 'function', plant:typeof opts.plant === 'function', remove:typeof opts.remove === 'function'})};
  ensureMenu().open(trigger);
  return 'menu';
}
