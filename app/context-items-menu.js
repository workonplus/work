// 우클릭했을 때만 받는 작은 메뉴(context-menu.js가 누른 자리를 정하고, 판·닫기·키보드는 공용 줄 메뉴 row-menu.js).
import {openRowMenu, ROW_MENU_ICON} from './row-menu.js';
const alive = el => !!el?.isConnected && !el.disabled && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0;

// 이미 있는 단추들로 만든 메뉴: 고르면 그 단추를 그대로 누른다(화면마다 메뉴 목록을 따로 두지 않음). list = [{el, label, icon}].
// 화면 빈 곳 = '새로 만들기' 단추(data-ctx-screen-item), 읽는 글 칸 = data-ctx-read-item="이름"(+ data-ctx-read-icon) 단추.
export function openButtons(owner, list, x, y, {key, label}) {
  if (!owner.isConnected) return;
  openRowMenu(owner, {key, label, row: owner, at: {x, y},
    items: list.map((it, i) => ({id: 'item-' + i, label: it.label, icon: ROW_MENU_ICON[it.icon] || ''})),
    run: id => { const el = list[Number(id.slice(5))]?.el; if (alive(el)) el.click(); }});
}
export const openReadItems = (read, els, x, y) => openButtons(read, els.map(el => ({el, label: el.dataset.ctxReadItem, icon: el.dataset.ctxReadIcon})), x, y, {key: 'read-items', label: '이 글'});

// C15 휴지통 우클릭: 항목 하나 [휴지통 비우기]. 고르면 그 자리에서 'kptu:trash-empty'를 올려 보낸다 — 확인·서버 일은 그 휴지통 화면의 길 그대로. 건수 0이면 흐린 줄.
export function openTrashMenu(host, x, y) {
  if (!host.isConnected) return;
  const empty = host.dataset.ctxTrashN === '0';
  openRowMenu(host, {key: 'trash-empty', label: '휴지통', row: host, at: {x, y},
    items: [{id: 'trash-empty', label: '휴지통 비우기', icon: ROW_MENU_ICON.trash, last: true, off: empty}],
    run: () => { if (host.isConnected) host.dispatchEvent(new CustomEvent('kptu:trash-empty', {bubbles: true, detail: {key: host.dataset.ctxTrash, anchor: host, empty}})); }});
}
