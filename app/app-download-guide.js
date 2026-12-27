// 앱 내려받기 안내 창 — 요청 4140(2026-12-11 사용자 결정): 기기별 탭·단계 설명 없이 지금 기기 한 줄만.
// 안드로이드 = [안드로이드 앱 내려받기] 단추 하나(최신 폰 앱, app-download.mjs), 윈도우(그 밖 PC) = [PC에 앱 설치] 단추 하나(pwa-install.mjs),
// 아이폰·맥 = '공유 → …에 추가' 한 줄. 글은 guide-content.mjs 한 곳. 계정 메뉴 '앱 내려받기'(topbar-actions.js, 브라우저일 때만)가 연다.
// 윈도우 PC에서는 보조 프로그램(WORK ON+ 파일 올리기) 받는 작은 글자 링크를 단추 아래 한 줄로 둔다(이 창 말고는 로그인 뒤 받을 곳이 없다).
import {APP_GUIDE, deviceOf} from './guide-content.mjs';
import {apkFromInfo, loadPhoneAppInfo, RELEASES_PAGE, setupFromInfo, loadPcAppInfo, PC_RELEASES_PAGE, PC_BUTTON, PC_WARN, isWindowsPc} from './app-download.mjs';
import {INSTALL_BUTTON, INSTALL_FALLBACK, runInstall} from './pwa-install.mjs';

const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };

function androidButton() {
  const a = el('a', 'secondary mini adg-link', '안드로이드 앱 다운로드'); a.href = RELEASES_PAGE; a.rel = 'noopener'; a.dataset.adgAndroid = '';
  void loadPhoneAppInfo().then(info => { const apk = apkFromInfo(info); if (apk) { a.href = apk.url; a.textContent = `안드로이드 앱 다운로드 (${apk.version})`; } });
  return a;
}
function installButton(note) {
  const b = el('button', 'secondary mini adg-link', INSTALL_BUTTON); b.type = 'button'; b.dataset.adgInstall = '';
  b.addEventListener('click', async () => { if (await runInstall() === 'fallback') { note.textContent = INSTALL_FALLBACK; note.hidden = false; } });
  return b;
}
function helperLink() {
  const a = el('a', 'adg-sub', PC_BUTTON); a.href = PC_RELEASES_PAGE; a.rel = 'noopener'; a.title = PC_WARN; a.dataset.adgPc = '';
  void loadPcAppInfo().then(info => { const s = setupFromInfo(info); if (s) { a.href = s.url; a.textContent = `${PC_BUTTON} (${s.version})`; } });
  return a;
}

/** 지금 기기 한 줄. ua로 기기를 정한다. */
export function appGuideEl({ua = navigator.userAgent || ''} = {}) {
  const device = deviceOf(ua), g = APP_GUIDE[device];
  const root = el('div', 'adg'); root.dataset.appGuide = ''; root.dataset.device = device;
  if (g.line) { root.append(el('p', 'adg-line', g.line)); return root; }
  if (g.action === 'android') { root.append(androidButton()); return root; }
  const note = el('p', 'adg-line adg-hint'); note.hidden = true; note.dataset.adgHint = '';
  root.append(installButton(note), note);
  if (isWindowsPc(ua)) root.append(helperLink());
  return root;
}

/** 계정 메뉴 '앱 내려받기'(브라우저일 때만): 작은 창으로 지금 기기 한 줄을 연다. */
export async function openAppGuide(trigger) {
  const {openFormModal} = await import('./small-form-modal.js');
  openFormModal({id: 'appGuideModal', title: '앱 다운로드', ok: false, trigger, className: 'adg-modal',
    fill(body) { const g = appGuideEl(); body.append(g); return g.querySelector('.adg-link') ? '.adg-link' : null; },
    onSubmit: async () => true});
}
