// BOARD-사진칸(요청 3642 ⑤, 사용자 결정 2026-12-11 "⑤ 사진 = 노트 없는 사진 칸(파일 칸처럼 사진을 가리킴, 노트 목록에서 빠짐)",
// "[이미지]에 출처(폰·원드라이브·구글 드라이브) 고르기"): 노트 › 보드 [이미지] › [원드라이브]·[구글 드라이브]가 여는 사진 고르기 창과
// 판 위 사진 칸 그림·크게 보기. 사진 목록·그림은 사진 메뉴와 같은 길(diary-onedrive.js·gdrive-photos.js — 내 연결, 기존 Edge 함수)만 쓴다.
// - 고르기 창: 그 출처의 최신 사진(한 쪽 60장, [더 보기]로 다음 쪽), 눌러 고르기·다시 눌러 빼기(50장까지), [넣기 n]. 사진 파일·노트는 만들지 않는다.
// - 사진 칸 그림(photoCell): 출처 + 열쇠(원드라이브 항목 id · 구글 드라이브 파일 id)로 사진 메뉴 사진 칸을 만든다(보일 때 받음, 못 받으면 ↻).
// - 크게 보기(viewPhotoCell): 공용 크게 보기(photo-view.js openDocumentPhotoView).
// 기기 저장 없음(그림 주소는 사진 메뉴처럼 이 탭 메모리만). 폰 사진은 그 폰 앱 안에만 있어 여기서 가리키지 않는다(보드 [이미지] › [폰]은 지금처럼 올려서 사진 카드).
const PAGE = 60, MAX = 50;
const NAMES = Object.freeze({onedrive:'원드라이브', gdrive:'구글 드라이브'});
const deps = () => Promise.all([import('./diary-onedrive.js'), import('./gdrive-photos.js'), import('./photo-sources-model.mjs'), import('./photo-view.js'), import('./wait-state.js'), import('./photo-grid-drag.js')])
  .then(([od, gd, model, view, wait, drag]) => ({od, gd, model, view, wait, drag}));

// 사진 칸 그림: 바로 빈 칸을 돌려주고 그림 부품을 불러온 뒤 그 안에 사진 칸을 넣는다(판 그리기를 기다리게 하지 않음).
export function photoCell(src, key, size = 'small', {rt = window.KPTURuntime} = {}) {
  const host = document.createElement('span');
  host.className = 'nb-pcell-in';
  void deps().then(({od, gd}) => {
    const el = src === 'onedrive' ? od.odPhotoElement({id:key}, size, {rt, label:'사진'}) : src === 'gdrive' ? gd.gdPhotoElement({gdId:key}, size, {rt, label:'사진'}) : null;
    if (el) host.append(el);
  }, () => { host.dataset.failed = ''; });
  return host;
}

export async function viewPhotoCell(t, trigger = null, {rt = window.KPTURuntime} = {}) {
  const {od, gd, view} = await deps();
  const getUrl = () => (t.photo_src === 'onedrive' ? od.odPhotoUrl(t.photo_key, 'large', {rt}) : gd.gdThumbUrl(rt, t.photo_key, 'large').promise);
  return view.openDocumentPhotoView({file:{name:'사진'}, getUrl, trigger});
}

let open = null;
// onPick([{photo_src, photo_key, w, h}]) — 고른 순서대로. 닫으면(취소·Esc·뒤로) 아무것도 하지 않는다.
export async function openPhotoPick({src, trigger = null, rt = window.KPTURuntime, onPick = () => {}} = {}) {
  if (open || !NAMES[src]) return false;
  const {od, gd, model, wait, drag} = await deps(); // 기다림·없음·실패 표시는 공용 wait-state.js
  const dlg = document.createElement('dialog');
  dlg.className = 'nb-ppick'; dlg.setAttribute('aria-label', `${NAMES[src]} 사진 선택`);
  dlg.innerHTML = `<div class="nb-ppick-head"><span class="nb-ppick-title">${NAMES[src]} 사진</span><button type="button" class="icon-btn" data-ppick-close aria-label="닫기" title="닫기">✕</button></div>`
    + '<div class="nb-ppick-note" data-ppick-note></div><div class="nb-ppick-grid" data-ppick-grid role="listbox" aria-multiselectable="true" aria-label="사진"></div>'
    // 아래 줄 = 창 아래 버튼 줄 공용 부품(.save-row 가족, UI-창아래버튼통일): [더 보기]·[취소]는 글자(secondary), [넣기]만 채움(primary). 아이콘 단추(icon-btn)를 쓰면 32×32에 갇혀 글자가 세로로 꺾였다.
    + '<div class="nb-ppick-foot save-row"><button type="button" class="secondary" data-ppick-more hidden>더 보기</button><span class="nb-ppick-gap"></span><button type="button" class="secondary" data-ppick-cancel>취소</button><button type="button" class="primary nb-ppick-ok" data-ppick-ok disabled>넣기</button></div>';
  document.body.append(dlg);
  const grid = dlg.querySelector('[data-ppick-grid]'), note = dlg.querySelector('[data-ppick-note]'), more = dlg.querySelector('[data-ppick-more]'), ok = dlg.querySelector('[data-ppick-ok]');
  const picked = new Map(); // key → {photo_src, photo_key, el}
  let cursor = null, busy = false, done = false, layer = null;
  const paintOk = () => { ok.disabled = !picked.size; ok.textContent = picked.size ? `넣기 ${picked.size}` : '넣기'; };
  const close = () => {
    if (done) return; done = true; open = null;
    const l = layer; layer = null; l?.close?.();
    if (dlg.open) dlg.close(); dlg.remove();
    trigger?.focus?.({preventScroll:true});
  };
  async function page() {
    if (busy) return; busy = true; more.hidden = true; note.innerHTML = wait.waitHtml({rows:1});
    try {
      let list, next;
      if (src === 'onedrive') { const got = await od.odLibrary(rt, {cursor, limit:PAGE}); list = got.items.filter(p => !p.video).map(p => ({key:p.id, item:p})); next = got.next; }
      else { const got = await gd.gdList(rt, {before:cursor, limit:PAGE}); const items = (Array.isArray(got?.items) ? got.items : []).map(model.gdriveToItem).filter(Boolean); list = items.filter(p => !p.video).map(p => ({key:p.gdId, item:p})); next = got?.more === true && items.length ? model.gdriveBefore(items[items.length - 1]) : null; }
      if (done) return;
      for (const {key, item} of list) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'nb-ppick-cell'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false'); b.dataset.ppickKey = key;
        b.setAttribute('aria-label', item.name || '사진');
        b.append(src === 'onedrive' ? od.odPhotoElement(item, 'small', {rt, label:item.name || '사진'}) : gd.gdPhotoElement(item, 'small', {rt, label:item.name || '사진'}));
        grid.append(b);
      }
      cursor = next; more.hidden = !next;
      note.innerHTML = grid.childElementCount ? '' : wait.emptyHtml('사진 없음');
    } catch (error) {
      if (done) return;
      const code = String(error?.code || error?.message || '');
      note.innerHTML = wait.failHtml({reason:src === 'gdrive' && model.GDRIVE_RECONNECT.includes(code) ? '구글 드라이브 연결이 필요해요(사진 메뉴에서 연결)' : ''});
    } finally { busy = false; }
  }
  grid.addEventListener('click', e => {
    const b = e.target.closest?.('[data-ppick-key]'); if (!b) return;
    const key = b.dataset.ppickKey;
    if (picked.has(key)) { picked.delete(key); b.setAttribute('aria-selected', 'false'); }
    else { if (picked.size >= MAX) { note.innerHTML = wait.emptyHtml(`한 번에 ${MAX}장까지`); return; } picked.set(key, {photo_src:src, photo_key:key, el:b}); b.setAttribute('aria-selected', 'true'); }
    paintOk();
  });
  // 꾹 눌러 끌기·Shift+누르기로 여러 장 한꺼번에(사진 격자와 같은 부품).
  drag.bindToggleGrid(grid, {keyOf:t => t.closest('[data-ppick-key]')?.dataset.ppickKey ?? null, order:() => [...grid.children].map(b => b.dataset.ppickKey), items:() => new Set(picked.keys()), apply:next => {
    for (const key of [...picked.keys()]) if (!next.has(key)) picked.delete(key);
    for (const b of grid.children) { const key = b.dataset.ppickKey; if (next.has(key) && !picked.has(key) && picked.size < MAX) picked.set(key, {photo_src:src, photo_key:key, el:b}); b.setAttribute('aria-selected', String(picked.has(key))); }
    if (next.size > MAX) note.innerHTML = wait.emptyHtml(`한 번에 ${MAX}장까지`);
    paintOk();
  }});
  more.addEventListener('click', () => void page());
  dlg.querySelector('[data-ppick-close]').addEventListener('click', close);
  dlg.querySelector('[data-ppick-cancel]').addEventListener('click', close);
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); // Esc
  ok.addEventListener('click', () => {
    if (!picked.size) return;
    const list = [...picked.values()].map(({photo_src, photo_key, el}) => { const img = el.querySelector('img'); return {photo_src, photo_key, w:img?.naturalWidth || 0, h:img?.naturalHeight || 0}; });
    close(); onPick(list);
  });
  open = dlg;
  dlg.showModal();
  layer = window.KPTURouter?.layer?.open('note-board-photo-pick', {close:() => { layer = null; close(); return true; }}) || null; // 뒤로가기 = 닫기(겹 하나)
  void page();
  return true;
}
