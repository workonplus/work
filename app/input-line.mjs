// CAMPOS(요청 4407, 2026-12-14 사용자 결정 "가" + "ㅇ" + "ㅇ"): 공용 입력 줄 부품 하나.
// 모양(시안 docs/design/mockups/camera-position/index.html (가)): 입력칸 + 칸 안 오른쪽 아래 도구 아이콘(카메라 등, 테두리 없음) +
// 칸 아래 줄 [왼쪽: 글자 수·안내 / 오른쪽: 글자 단추([저장]·[추가], 글이 비면 흐림)]. 화면마다 따로 그리지 않는다 —
// 홈 '오늘 한 일'(journal.js)·할 일 빠른 입력(home-quick.js)이 이 한 곳을 쓰고, 일기 쓰기 위 사진 단추(diary.js)는
// 같은 카메라 단추(cameraButtonHtml)를 쓴다. 모양은 ui-standard.css 'CAMPOS' 한 곳. 동작(저장·사진 고르기·Ctrl+Enter)은 부르는 화면이 그대로 둔다.
import {iconSvg} from './tree-icons.js';

const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// 카메라 아이콘 단추(공용 ⑥ icon-btn: 테두리 없음·누를 때만 연한 바탕·누르는 범위 44px). attrs는 부르는 화면의 data-* 표시.
export function cameraButtonHtml({attrs = '', label = '사진', extra = ''} = {}) {
  return `<button type="button" class="icon-btn ds-cam" ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${iconSvg('camera', {size: 18})}${extra}</button>`;
}

// 칸 아래 오른쪽 글자 단추(공용 ③ row-act). submit이면 폼 Enter 저장 길(data-enter-save)이 그대로 이 단추를 누른다.
export function inputLineSaveHtml({label = '저장', attrs = '', type = 'button'} = {}) {
  return `<button type="${type}" class="row-act ds-iline-save" data-iline-save ${attrs}>${esc(label)}</button>`;
}

// input·tools·left·save는 부르는 화면이 만든 HTML 조각. below(상태 글 줄 등)는 meta 줄 아래.
// save가 없으면 칸 아래 줄(meta)을 아예 그리지 않는다 — 입력칸 한 칸만(할 일 빠른 입력: [추가]를 tools에 넣어 칸 안에 두고, 카드가 늘 한 줄 높이).
export function inputLineHtml({input, tools = '', left = '', save, below = '', className = ''}) {
  return `<div class="ds-iline${className ? ' ' + className : ''}" data-iline><div class="ds-iline-box">${input}<span class="ds-iline-tools">${tools}</span></div>`
    + (save ? `<div class="ds-iline-meta"><span class="ds-iline-left">${left}</span>${save}</div>` : '') + `${below}</div>`;
}

// 글이 비면 [저장]을 흐리게(누를 수는 있다 — 지금 화면의 빈 글 안내가 그대로 나온다). 글이 바뀌는 모든 길(입력·불러오기·저장 뒤 비우기)이 부른다.
export function syncInputLine(input) {
  const save = input?.closest('[data-iline]')?.querySelector('[data-iline-save]');
  if (save) save.toggleAttribute('data-empty', !String(input.value ?? '').trim());
}
export function bindInputLine(input) {
  input.addEventListener('input', () => syncInputLine(input));
  syncInputLine(input);
}
