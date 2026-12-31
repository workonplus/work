// 이슈 5561번: 내 기록 백업 장의 [파일로 받기] 칸을 그리는 유일한 곳. 읽기·묶기는 누를 때 record-file.js가 한다.
// 다 받았을 때만 onDone(받은 날 저장)을 부른다. 빠진 것이 있으면 무엇이 빠졌는지 보이고 '모두 받았어요'라고 하지 않는다.
// 폰 앱 화면(WebView)은 만든 파일을 내려받지 못한다 → 같은 화면을 폰 브라우저에서 여는 줄(external=1: 앱이 브라우저로 보낸다)만 둔다.
import {actionRow, groupHtml, linkRow, noteHtml} from './settings-list.mjs';
import {inPhoneApp} from './app-share.js';
import {word} from './brand/brand.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const GROUP = {title: '내 기기로 받기'};
const NOTE = `노트·${word('조직')}·사업 등 모든 기록을 담아요. 휴지통에 넣은 것은 빠지니 필요하면 먼저 되살려 주세요. 붙인 파일과 사진은 목록만 담아요(원본은 내 드라이브에 그대로 있어요).`;
const DRIVE = '<div class="sl-group-title">내 구글 드라이브로 받기</div>' + noteHtml('구글 검토가 아직 끝나지 않아, 처음 연결할 때 확인되지 않은 앱이라는 안내가 나올 수 있어요.');
const dayText = day => { const [y, m, d] = day.split('-'); return `${y}. ${Number(m)}. ${Number(d)}.`; };
export const browserUrl = (at = location) => { const u = new URL('./', at.href); u.search = '?view=profile&pane=backup&external=1'; u.hash = ''; return u.href; };

export function mountRecordFile(host, {rt, lastDay, onDone}) {
  let busy = false, step = '', done = '', error = '';
  function render() {
    if (inPhoneApp()) {
      host.innerHTML = groupHtml([linkRow({label: '브라우저에서 파일로 받기', desc: '폰 앱 안에서는 파일을 받을 수 없어요. 브라우저에서 한 번 로그인해 받아 주세요', href: browserUrl(), attrs: {'data-rf-browser': true}})], GROUP) + noteHtml(NOTE) + DRIVE;
      return;
    }
    const last = lastDay();
    const desc = busy ? step : last ? `마지막으로 받은 날 ${dayText(last)}` : '구글 연결 없이 zip 파일 하나로';
    host.innerHTML = groupHtml([actionRow({label: '파일로 받기', desc, busy, disabled: busy, attrs: {'data-rf-run': true}, descAttrs: {class: 'rf-desc'}})], GROUP)
      + (done ? `<p class="sl-status rf-done" role="status">${esc(done)}</p>` : '') + (error ? `<p class="sl-status sl-error rf-error" role="alert">${esc(error)}</p>` : '') + noteHtml(NOTE) + DRIVE;
  }
  const showStep = (n, all) => { step = `${Math.floor(n / all * 100)}%`; const el = host.querySelector('.rf-desc'); if (el) el.textContent = step; };
  host.addEventListener('click', async event => {
    if (!event.target.closest?.('[data-rf-run]') || busy) return;
    busy = true; done = error = ''; step = '0%'; render();
    try {
      const [{saveRecordFile}, {resultText}] = await Promise.all([import('./record-file.js'), import('./record-file-model.mjs')]);
      const result = await saveRecordFile(rt, {onStep: showStep});
      if (result.missing.length) error = `${resultText(result)}. 받은 파일에도 빠진 것을 적어 두었어요. 잠시 뒤 다시 받아 주세요.`;
      else { done = result.empty ? '아직 쓴 기록이 없어 받을 것이 없어요.' : resultText(result); onDone(); }
    } catch { error = '파일로 받지 못했어요. 인터넷 연결을 확인한 뒤 다시 해 주세요.'; }
    busy = false; render();
  });
  render();
}
