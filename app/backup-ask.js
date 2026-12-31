// 이슈 5561번: 전체 기능이 없는 작업공간에 들어오면 보이는 '기록 받기' 안내의 주인 하나. 운영자는 이 파일을 받지도 않는다(view-prefs.js showBackupAsk가 판정 뒤에 부른다).
// - 홈: 맨 위(#homeView의 업무일지 앞)에 칸 하나. 화면을 공개하기 전에 넣어 두므로 나중에 밀려 내려오지 않는다.
// - 홈이 아닌 화면으로 들어오면 같은 안내를 맨 위 알림 줄(notice-bar.js) 한 줄로. 내 프로필(받는 화면)과 잠금 화면에서는 보이지 않는다.
// - [지금 받기] 내 프로필 › 내 기록 백업 · [나중에] 이레 뒤 다시 · 끝까지 받으면 사라진다. 저장은 서버 화면 기억 record_backup(later·got)뿐(기기 저장 없음).
import {seoulDateKey} from './meeting-time.js';
import {putNotice, removeNotice} from './notice-bar.js';
import {APP_NAME} from './brand/brand.mjs';
import {askDue} from './backup-ask-model.mjs';

// view-prefs.js가 켤 때 이 파일을 부르므로 서로 import하지 않는다(app-icon.js와 같은 길 — 창에 걸어 둔 같은 것).
const viewPrefs = window.KPTUViewPrefs;
const KEY = 'backup-ask';
export const ASK_TITLE = '쓴 기록을 받아 두세요';
export const ASK_TEXT = `${APP_NAME}에 쓴 기록을 내 컴퓨터나 내 구글 드라이브에 받아 두세요. 쓴 기록은 그대로 있고 나만 볼 수 있어요.`;
const LINE_TEXT = `${APP_NAME}에 쓴 기록을 받아 두세요. 쓴 기록은 그대로 있고 나만 볼 수 있어요.`;
const QUIET = new Set(['profile', 'lock']);
let mounted = false;

const saved = () => viewPrefs.get('record_backup') || {};
function styles() {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = './backup-ask.css';
  return new Promise(done => { link.onload = link.onerror = done; document.head.append(link); });
}
export async function mountBackupAsk() {
  if (mounted || viewPrefs.status?.() !== 'ok' || !askDue(saved(), seoulDateKey(Date.now()))) return;
  mounted = true;
  await styles();
  const home = document.querySelector('#homeView'), journal = home?.querySelector('#journalRoot');
  const card = document.createElement('section');
  card.id = 'backupAsk'; card.className = 'backup-ask'; card.setAttribute('aria-labelledby', 'backupAskTitle');
  card.innerHTML = '<h2 id="backupAskTitle"></h2><p></p><div class="backup-ask-acts"><button type="button" class="primary" data-ask-now>지금 받기</button><button type="button" class="secondary" data-ask-later>나중에</button></div>';
  card.querySelector('h2').textContent = ASK_TITLE;
  card.querySelector('p').textContent = ASK_TEXT;
  const line = document.createElement('aside');
  line.className = 'kptu-notice-line'; line.dataset.notice = KEY; line.setAttribute('aria-label', '기록 받기 안내');
  line.innerHTML = '<span role="status"></span><button type="button" class="row-act kptu-notice-line-action" data-ask-now>지금 받기</button><button type="button" class="row-act kptu-notice-line-action" data-ask-later>나중에</button>';
  line.querySelector('span').textContent = LINE_TEXT;
  const place = view => {
    if (!view || view === 'home') { if (journal && !card.isConnected) journal.before(card); } else card.remove();
    if (!view || view === 'home' || QUIET.has(view)) removeNotice(KEY); else putNotice(KEY, {priority: 15, element: line});
  };
  const onView = event => place(event.detail?.view || window.KPTURouter?.current);
  const close = () => { window.removeEventListener('kptu:view-changed', onView); window.removeEventListener('kptu:record-got', close); card.remove(); removeNotice(KEY); mounted = false; };
  for (const el of [card, line]) {
    el.querySelector('[data-ask-now]').onclick = () => window.KPTURouter?.go?.('profile', {sub: 'backup'});
    el.querySelector('[data-ask-later]').onclick = () => { viewPrefs.set('record_backup', {...saved(), later: seoulDateKey(Date.now())}, {rejectable: true}); void viewPrefs.flush?.(); close(); };
  }
  window.addEventListener('kptu:view-changed', onView);
  window.addEventListener('kptu:record-got', close); // 백업 화면에서 끝까지 받았다(record-backup.js markGot)
  place(document.querySelector('#appView.kptu-shell-ready') ? window.KPTURouter?.current : null); // 아직 화면을 열기 전이면 홈 자리에만 넣어 두고, 첫 화면이 정해지면(view-changed) 맞춘다
}
