// S52-09 UI-요청상자통일(요청함 11/07 10:52, 시안 docs/design/mockups/home-asks-box.html, 사용자 'ㅇ'): 홈 '나한테 온 요청'과 '잊지 말기'가 함께 쓰는
// 알림 상자 부품 하나. 상자·머리 줄·줄·버튼 모양은 여기 한 곳이 만들고, 색만 tone('ask' = 톤다운 파랑, 'forget' = 톤다운 노랑)으로 나눈다.
// - 머리 줄: 제목 · 개수(있을 때) · 흐린 글(출처 또는 '새 … 없음') · 오른쪽 [열기 ›](③ 글자 버튼).
// - 줄: 내용 한 줄 + 아래 작은 줄(왼쪽 누가·출처·날짜, 오른쪽 줄 버튼(③ 글자 버튼 — UI-줄버튼 '줄 안 동작 버튼') ×·⋯(⑥ 아이콘)). 폰·PC 보이는 법은 아래 rowHtml 'UI-잊지말기줄단추'.
// - 줄 아래 흐린 한 줄(foot, 상자마다 있을 때만), 맨 아래 상태 줄(5초 되돌리기 포함).
// 순수 HTML 조각만 만든다(DOM·네트워크 없음). 글은 모두 esc()로 글자로만. 상자를 그리는 쪽(잊지 말기 상자·asks-box.js)이 이 조각만 쓴다.
import {telegramInline} from './md-telegram.mjs';
import {MENU_WORDS, subLabel} from './menu-words.mjs';
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// S59-20 잊지 말기 `**` 표시: 줄에 보이는 글(내용·이유)에서 굵게(`**글**`)·기울임·코드 같은 마크다운 기호를 뺀 글자만 보인다.
// 새 파서 없이 기존 공용 함수(md-telegram.mjs telegramInline = 앱의 [텔레그램용 복사]가 쓰는 같은 규칙)를 그대로 쓴다. 글자 굵기는 목록 줄 규칙(400·500)이 정하므로
// 줄 안에서 굵게를 따로 그리지 않는다. 읽을 글·할 일 제목·읽기 프로그램 이름은 모두 이 함수 하나를 거친다.
export const plainText = v => telegramInline(String(v ?? ''));
// 줄 버튼 + ×. 순서·이름은 모든 줄이 같다(사용자 10:52 '노트로 버튼도 넣어', S52-20 시안 forget-one-list.html: [할 일로][일정으로][노트로][이미 함] ×).
// FORGET-참고함(2026-11-29 사용자 결정 "참고함은 무시와 구분하기 위한 개념. 도움은 됐다는 소리. 무시는 도움도 안 됐다는 소리. 조직 사업 삭제 잘 안 씀"):
// [이미 함] 옆에 [참고함] — 할 일·일정·노트로 옮기진 않지만 알려 준 게 도움이 됨([무시] = 도움 안 됨과 다른 값으로 저장). 옛 [조직][사업](NB_REPORT_ACTS)은 없앴다.
export const NB_ACTS = Object.freeze([['task', '할 일로'], ['event', '일정으로'], ['note', '노트로'], ['done', '이미 함'], ['noted', '참고함']]);
// list = 상자 바탕·테두리 없이 화면 목록으로 쓰는 같은 줄(S52-20 '잊지 말기' 한 목록, 정리함 화면 안).
export const NB_TONES = Object.freeze(['ask', 'forget', 'list']);
export const NB_UNDO_MS = 5000;

// open: {attr: 'data-…', label: '정리함 열기 ›'} — 머리 줄 오른쪽 글자 버튼. faint: 흐린 글(예 '· 텔레그램 ·', '· 새 요청 없음 ·').
// countAttr: 개수 칸에 붙일 data 이름(시험·다른 화면이 읽음, 없으면 생략).
// badge: 빨간 바탕 흰 글자 숫자 동그라미(앱 안 읽은 알림처럼, S52-20 홈 '잊지 말기' 한 줄). 0이면 그리지 않는다. 99를 넘으면 '99+'.
// titleOpen: {attr} — 제목(과 숫자) 자체가 여는 버튼(오른쪽 [열기 ›] 없음). 사용자 11/07 22:31 홈 '잊지 말기': "그냥 잊지말기 텍스트 클릭하면 되게, 열기 텍스트는 삭제".
// end: 머리 줄 맨 오른쪽에 더 붙일 HTML(이미 esc된 것, 예 '내일 약속 n ›').
export function headHtml({title, count = 0, faint = '', open = null, countAttr = '', badge = 0, titleOpen = null, end = ''}) {
  const n = Number.isInteger(count) && count > 0 ? `<span class="nbx-n"${countAttr ? ` ${countAttr}` : ''}>${count}</span>`
    : Number.isInteger(badge) && badge > 0 ? `<span class="nbx-badge" data-nbx-badge>${badge > 99 ? '99+' : badge}</span>` : '';
  const btn = open ? `<button type="button" class="row-act nbx-open" ${open.attr}>${esc(open.label)}</button>` : '';
  const lead = titleOpen
    ? `<button type="button" class="row-act nbx-title-btn" ${titleOpen.attr}><span class="nbx-title">${esc(title)}</span>${n}</button>`
    : `<span class="nbx-title">${esc(title)}</span>${n}`;
  return `<div class="nbx-head${n ? '' : ' is-one'}">${lead}${faint ? `<span class="nbx-faint">${esc(faint)}</span>` : ''}${btn}${end}</div>`;
}
// 줄 하나. id는 줄 표시(data-nbx-row), prefix는 내용 앞 작은 꼬리표(HTML, 이미 esc된 것), meta는 아래 작은 줄 왼쪽 글.
// S52-20 HOME-잊지말기한목록(시안 docs/design/mockups/forget-one-list.html): 들어오는 곳이 달라도 같은 줄 하나.
// - src: 아래 작은 줄 맨 앞 흐린 출처 꼬리표('텔레그램'·'소식'·'가족'·'AI 제안'). 빈 글자면 꼬리표를 그리지 않는다(잊지 말기에 직접 넣은 줄, WORD-업데이트정리).
// - hint: AI가 고른 맞는 버튼 하나(act 이름)를 굵게(누르는 건 사람 — 자동 처리 없음). why: 내용 아래 흐린 이유 한 줄('조직보고 · ○○').
// - done: 처리한 줄(처리 전이 아닌 보기)은 버튼 대신 오른쪽 작은 상태 글('할 일로 보냄 · 11/7' 등).
// - open: {attrs, label} 내용 줄을 누르면 원래 기록을 여는 글자 버튼(업데이트 줄). attrs는 이미 esc된 속성 글.
// - attrs: li에 더 붙일 속성(이미 esc된 글), below: 줄 아래 더 붙일 HTML(연결된 곳 칩).
// - more: 줄 ⋯(⑥ 아이콘)에 붙일 속성(이미 esc된 글, 예 data-forget-more="c:…") — 이 줄의 ⋯ 메뉴(우클릭도 같은 메뉴, context-menu.js)를 그리는 쪽이 연다.
//   dots:false(PCM2 넓은 화면)면 ⋯ 없이 그 속성을 줄(li)에 단다 — 그리는 쪽이 줄 우클릭·꾹 누르기로 같은 메뉴를 연다.
// - tail: 줄이 제 ⋯를 따로 가진 경우(업데이트 줄 — basket.js 메뉴) 그 ⋯ HTML. 있으면 위 more ⋯는 그리지 않는다(줄마다 ⋯ 하나).
// - acts: 버튼 목록과 × 대신 쓸 버튼 목록(같은 ③ 글자 버튼, 없앨 수 없는 줄만 — 상대 약속 [원장으로]).
// UI-잊지말기줄단추 → FORGET-줄단추정리(2026-11-29 사용자 결정 20:27, 폴드 접힘 시안을 보고 "나는 밖에 이미함 참고함 무시 세개가 나와있고 ... 안에 할일로 업무노트에 가족노트에 세개 있으면"):
//   모든 폭(폰·폴드 접힘·폴드 펼침·PC) 같은 규칙. 줄에 늘 보이는 단추는 [이미 함][참고함][무시] 세 개(NB_ROW_ACTS, 이 순서) + 그 오른쪽 ⋯.
//   메뉴 항목이 하나뿐인 줄은 ⋯ 대신 그 항목 단추(FORGET-보낼곳바깥단추, 아래 soloItem).
//   ⋯ 메뉴는 아래 forgetMenu() 한 곳(MU2-2: [할 일로][보낼 곳…] — 노트 갈래·[일정으로] 등 보낼 곳은 하위 창, 옛 '⋯ 맨 위 노트 갈래'를 대체).
//   같은 일을 두 곳에 두지 않는다: [참고함]·[무시]는 ⋯ 안에 없다. 옛 '폰은 접기·380px 이하는 [참고함]도 접기·PC는 마우스 올린 줄만'은 이 결정으로 대체.
//   모양 규칙은 ui-standard.css 'FORGET-줄단추정리' 한 곳(작은 줄은 꺾지 않고 출처·날짜 글이 먼저 '…'로 준다).
export const NB_ROW_ACTS = Object.freeze([['done', '이미 함'], ['noted', '참고함'], ['dismissed', '무시']]);
const NB_LABEL = Object.fromEntries(NB_ACTS);
// FORGET-업무노트(2026-11-28 사용자 결정 "아예 업무 노트로·가정 노트로 나눠 달라"): 잊지 말기 줄의 [노트로](고르기 창)를 노트 갈래 버튼으로 나눈다.
// 고르기 창 없이 그 노트 맨 아래 한 줄([업무 노트에]·[가족 노트에]) — [보낼 곳…] 하위 창 맨 위(MU2-2).
// 노트를 직접 고르는 옛 길은 같은 하위 창의 [다른 노트에]로 남는다(같은 act 'note').
export const NB_NOTE_ACTS = Object.freeze({work: ['note-work', '업무 노트에'], family: ['note-family', '가족 노트에']});
export const NB_NOTE_OTHER = '다른 노트에';
// MU2-2 FORGET-보낼곳(2026-12-08 사용자 결정 16:50 '모두 ㅇ' 결정 2 "'할 일로'는 맨 위에 두고 나머지 보낼 곳을 하위 창으로", 조사 docs/qa/menu-audit-20261208.md 가-2):
// 잊지 말기 줄 ⋯ 항목 표 한 곳 — AI 제안·소식·가족 줄(forget-list.js)과 업데이트 줄(basket.js)이 같이 쓴다(옛 두 정의 menuActs·rowMenuItems를 합침).
//   FORGET-보낼곳순서(2026-12-18 사용자 결정 "가족노트 업무노트 일정 할일 이 순서대로였음"): 보낼 곳 창 순서 = [가족 노트에][업무 노트에][일정으로][할 일로] · 그 밖. [할 일로]는 창 안으로 옮겨 ⋯ 맨 위에서 뺐다.
//   ⋯ = [보낼 곳…] ─ (업데이트 줄) [복사][수정][연결하기][한 일 재료로 남기기][삭제] / (챙길 것 줄) [내 일 아님]
//   [보낼 곳…] 하위 창(공용 고르기 창 choice-sheet.js) = 노트 갈래([가족 노트에][업무 노트에], 줄마다 되는 것만) · [일정으로] · [할 일로] · [다른 노트에](업데이트 줄은 [노트로]) ·
//   (업데이트 줄) [일기로][사업 보고로 옮기기 — 사람마다 고친 이름, 부르는 쪽 word()]. 메뉴 규칙 MN1~MN4(standard-interactions.md 19절)는 menuRuleIssues가 시험에서 지킨다.
// notes: 그 줄의 노트 갈래(NB_NOTE_ACTS 값 목록, forget-list.js noteActsFor). update: 업데이트 줄이면 {copy, link, journal:'journal'|'unjournal'|'', report:글자}.
// notMine: 챙길 것(할 일 후보) 줄만의 [내 일 아님].
export const NB_SEND_ACT = 'send';
export const NB_SEND_LABEL = subLabel('보낼 곳');
export function forgetMenu({notes = null, update = null, notMine = false} = {}) {
  const split = Array.isArray(notes) && notes.length;
  const send = [...(split ? notes : []), ['event', NB_LABEL.event], ['task', NB_LABEL.task],
    ...(update ? [['to-note', MENU_WORDS.toNote], ['to-diary', MENU_WORDS.toDay], ['to-report', update.report]] : [['note', split ? NB_NOTE_OTHER : NB_LABEL.note]])]
    .map(([act, label]) => ({act, label}));
  const items = [{act: NB_SEND_ACT, label: NB_SEND_LABEL, popup: true}];
  if (update) {
    const rest = [update.copy && {act: 'copy', label: '복사'}, {act: 'edit', label: '수정'}, update.link && {act: 'link', label: MENU_WORDS.link},
      update.journal && {act: update.journal, label: update.journal === 'unjournal' ? '한 일 재료에서 빼기' : '한 일 재료로 남기기'}, {act: 'delete', label: MENU_WORDS.delete, danger: true}].filter(Boolean);
    items.push(...rest.map((it, i) => i ? it : {...it, sep: true}));
  }
  if (notMine) items.push({act: 'not-mine', label: '내 일 아님', sep: true});
  return {items, send};
}
// FORGET-보낼곳바깥단추(2026-12-18 사용자 결정 "바깥으로 빼는 방법도 좋겠는데. 어차피 하나만 더 나오는 거잖아"): 메뉴 항목이 하나뿐인 줄은 ⋯ 대신 그 항목을 줄 단추로 둔다(MN3).
// 하나면 그 항목(rowHtml solo에 넘김), 둘 이상이면 null(⋯ 그대로). 줄 단추 글자는 메뉴 표시 '…'를 뺀 이름([보낼 곳]).
export const soloItem = ({items = []} = {}) => items.length === 1 ? {...items[0], label: items[0].label.replace(/…$/, '')} : null;
// AI가 고른 동작(hint)이 하위 창 안이면 메뉴에서는 [보낼 곳…]을 굵게(창 안에서는 그 항목을 굵게 — sendHtml).
export const menuHint = ({items = [], send = []}, hint) => !hint ? '' : items.some(it => it.act === hint) ? hint : send.some(it => it.act === hint) ? NB_SEND_ACT : '';
// 메뉴 HTML(⋯ 안). 항목은 ③ 글자 버튼(row-act)이고 메뉴 안 모양(높이·폭·글자)은 메뉴 쪽 CSS(todo-radar.css .radar-row-menu·ui-standard.css .basket-more-menu)가 정한다.
// attr: 항목 act 속성 이름, hint: AI가 고른 동작(menuHint), danger: 빨간 항목 class(업데이트 줄 [삭제]).
export function menuHtml(menu, {attr = 'data-nbx-menu-act', hint = '', danger = 'basket-menu-danger'} = {}) {
  const bold = menuHint(menu, hint);
  return (menu.items || []).map(it => `${it.sep ? '<hr class="nbx-menu-sep" role="separator">' : ''}<button type="button" class="row-act${it.act === bold ? ' nbx-hint' : ''}${it.danger ? ` ${danger}` : ''}" ${attr}="${esc(it.act)}"${it.popup ? ' aria-haspopup="dialog"' : ''}>${esc(it.label)}</button>`).join('');
}
// [보낼 곳…] 하위 창 안의 줄(공용 고르기 창 줄 모양 home-choice-row, 고르면 data-sheet-value = act). AI가 고른 항목은 창 안에서도 굵게.
export function sendHtml(send = [], hint = '') {
  return send.map(({act, label}) => `<button type="button" class="home-choice-row${act === hint ? ' nbx-hint' : ''}" style="--home-choice-depth:0" data-depth="0" data-sheet-value="${esc(act)}" data-nbx-send="${esc(act)}"><span class="home-choice-name">${esc(label)}</span></button>`).join('');
}
export function rowHtml({id, body: rawBody, meta = '', prefix = '', busy = false, src = '', hint = '', why: rawWhy = '', done = '', open = null, attrs = '', tail = '', more = '', dots: drawDots = true, below = '', acts = null, notes = null, solo = null}) {
  const body = plainText(rawBody), why = plainText(rawWhy), dis = busy ? ' disabled' : '';
  // FORGET-줄단추정리: 줄 버튼은 [이미 함][참고함][무시](acts를 준 줄 — 상대 약속 — 만 그 목록). 나머지는 ⋯ 메뉴(forgetMenu). notes는 메뉴를 그리는 쪽이 쓴다.
  void notes;
  const list = acts || NB_ROW_ACTS;
  const btn = ([act, label]) => act === hint
    ? `<button type="button" class="row-act nbx-act nbx-hint" data-nbx-act="${act}" data-nbx-hint${dis}>${esc(label)}</button>`
    : `<button type="button" class="row-act nbx-act" data-nbx-act="${act}"${dis}>${esc(label)}</button>`;
  // AI가 고른 버튼이 ⋯ 안에 있으면 ⋯에 그 이름을 적어 둔다(메뉴를 그리는 쪽이 그 항목을 굵게).
  const menuHint = hint && !list.some(([a]) => a === hint) ? ` data-nbx-menu-hint="${esc(hint)}"` : '';
  // solo(soloItem): ⋯ 자리에 그 항목 단추 하나 — 다른 줄 단추와 같은 부품이고 모든 폭에서 보인다(넓은 화면에서 안 그리는 것은 ⋯뿐).
  const dots = acts || tail || !more ? '' : solo
    ? `<button type="button" class="row-act nbx-act${menuHint ? ' nbx-hint' : ''}" data-nbx-act="${esc(solo.act)}" ${more}${menuHint}${solo.popup ? ' aria-haspopup="dialog"' : ''}${dis}>${esc(solo.label)}</button>`
    : drawDots ? `<button type="button" class="icon-btn nbx-more" ${more}${menuHint} aria-label="메뉴: ${esc(body)}" aria-haspopup="true" aria-expanded="false"${dis}><span class="more-dots" aria-hidden="true">⋯</span></button>` : '';
  const right = done
    ? `<span class="nbx-done">${esc(done)}</span>${tail}`
    : `<span class="nbx-acts" role="group" aria-label="${esc(body)}">${list.map(btn).join('')}${tail}${dots}</span>`;
  // open.href: 앱 밖에서 열리는 줄(텔레그램의 그 메시지) — 같은 모양의 링크, 끝 표시는 ↗.
  const text = open?.href ? `<a class="row-act nbx-body-btn" href="${esc(open.href)}" target="_blank" rel="noopener noreferrer" ${open.attrs}>${esc(body)}</a>` : open ? `<button type="button" class="row-act nbx-body-btn" ${open.attrs}>${open.label == null ? esc(body) : esc(plainText(open.label))}</button>` : esc(body);
  const metaIn = `${src ? `<span class="nbx-src">${esc(src)}</span>` : ''}${esc(meta)}`;
  // FORGET-원문열기·뒤로가기: 원문이 있는 줄(open)은 출처 꼬리표 줄 끝에 작은 ›를 달고, 그 줄을 누르면 위 내용 버튼을 누른 것과 같다
  // (data-nbx-open → openFromMeta: 내용 버튼의 click 하나로, 여는 길은 줄마다 하나). 키보드·화면 읽기는 내용 버튼 하나로 충분하므로
  // 이 버튼은 탭 순서·읽기에서 뺀다(같은 이름 두 번 읽지 않게). 원문 없는 줄은 그대로 글.
  const metaHtml = open
    ? `<button type="button" class="row-act nbx-meta nbx-meta-open" data-nbx-open tabindex="-1" aria-hidden="true">${metaIn}${open.mark === false ? '' : `<span class="nbx-open-mark">${open.href ? '↗' : '›'}</span>`}</button>`
    : `<span class="nbx-meta">${metaIn}</span>`;
  // PCM2: ⋯를 그리지 않는 줄(dots:false — 넓은 화면, input-kind.mjs rowDotsShown)은 ⋯의 표시(more·메뉴 굵게)를 줄 자체에 단다 — 줄이 메뉴 주인이고
  // 우클릭·꾹 누르기(row-menu.js bindRowMenuInput)가 그 줄로 같은 메뉴를 연다. 처리 중(busy)인 줄은 ⋯가 꺼지듯 메뉴 주인 표시도 달지 않는다.
  const own = !acts && !tail && more && !drawDots && !busy ? ` ${more}${menuHint}` : '';
  return `<li class="nbx-item" data-nbx-row="${esc(id)}"${own}${attrs ? ' ' + attrs : ''}><p class="nbx-body">${prefix}${text}</p>${why ? `<p class="nbx-why">${esc(why)}</p>` : ''}`
    + `<div class="nbx-row2">${metaHtml}${right}</div>${below}</li>`;
}
// 출처 꼬리표 줄([data-nbx-open])을 누르면 그 줄의 내용 버튼을 누른다. 처리했으면 true(부르는 쪽은 그 click을 더 보지 않는다).
export function openFromMeta(button) {
  if (!button?.hasAttribute?.('data-nbx-open')) return false;
  button.closest('[data-nbx-row]')?.querySelector('.nbx-body-btn')?.click();
  return true;
}
// FORGET-기본이미함(S70-20b): 줄 여러 개를 접힌 한 줄로 묶는다(네이티브 <details>, 키보드·화면 읽기 그대로). rows: rowHtml 조각 목록,
// label: 묶음 이름(글), faint: 뒤 흐린 글, key: data-nbx-group 값(다시 그려도 펼친 채로 두는 데 씀), open: 펼친 채로 그릴지.
// tool: 머리 줄 오른쪽 단추 하나(HTML). 접는 머리(summary) 밖에 두어 누름이 접기와 섞이지 않는다.
export function groupHtml({key, label, faint = '', rows = [], open = false, kind = '', count = null, tool = ''}) {
  // V89-HM2 FORGET-두묶음 · V90-HM5 FORGET-색으로묶기: kind(work·family)가 있으면 머리 줄이 '업무 · 잊지 말기 제안 3' 꼴(기억할 것 상자 머리와 같은 꼴).
  // 앞 표시(■·●)는 없다 — 업무·가족은 바탕색(CSS ui-standard.css)과 '업무'·'가족' 글자로 가르고, 색만으로 가르지 않는다.
  const head = kind ? `${esc(label)} <span class="nbx-gcount">${esc(count ?? rows.length)}</span>` : esc(label);
  return `<li class="nbx-group" data-nbx-group="${esc(key)}"${kind ? ` data-nbx-kind="${esc(kind)}"` : ''}>${tool}<details${open ? ' open' : ''}><summary class="nbx-group-head">${head}`
    + `${faint ? `<span class="nbx-faint">&nbsp;${esc(faint)}</span>` : ''}</summary><ul class="nbx-group-rows">${rows.join('')}</ul></details></li>`;
}
// 상자 안쪽 전체. rows: rowHtml 조각 목록. status: 상태 글, undo: 되돌리기 버튼을 보일지. foot: 맨 아래 흐린 한 줄(HTML).
export function boxHtml({head, rows = [], status = '', undo = false, foot = ''}) {
  const undoBtn = undo ? ` <button type="button" class="row-act nbx-undo" data-nbx-undo>되돌리기</button>` : '';
  // 상태 줄(되돌리기)은 맨 아래: 흐린 한 줄의 누르는 범위(44px)가 [되돌리기]를 덮지 않게 뒤에 둔다.
  return head + (rows.length ? `<ul class="nbx-list">${rows.join('')}</ul>` : '') + foot
    + `<p class="nbx-status" role="status" aria-live="polite">${esc(status)}${undoBtn}</p>`;
}
// 상자 바탕(host)에 붙일 표시. 모양 규칙은 ui-standard.css 'UI-요청상자통일' 한 곳.
export function markBox(host, tone) {
  host.classList.add('nbx');
  host.dataset.nbxTone = NB_TONES.includes(tone) ? tone : 'ask';
}
