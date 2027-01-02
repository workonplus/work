// 사진 화면의 설명 잇기(photos.js에서 떼어 낸 덩어리 — docs/rules/big-files.md, 이슈 5643번 설계 docs/design/photo-desc-all.md).
// 읽고 쓰는 곳은 photo-desc-store.js, 여러 장에 붙이기·[수정 ▾] 창은 photo-desc.js(누를 때 받는다). 여기는 크게 보기 그림 밑 한 줄과 [정보] 칸 '설명' 줄.
// [정보] 칸: 글을 누르면(없으면 [+]) 그 자리가 글 칸이 된다. 칸을 떠나면(다른 곳 누르기·다음 사진·크게 보기 닫기·뒤로가기) 저장, Esc = 취소, 줄바꿈 = Enter, Ctrl+Enter = 저장.
// 저장 뒤 알림에 [되돌리기]. 저장하지 못하면 쓰던 글을 그 사진 칸에 그대로 두고 알린다(화면 메모리만).
import {createDescStore, descErrorText, savedText} from './photo-desc-store.js';
import {DESC_MAX, tidyDesc, descLength} from './photo-desc-model.mjs';
import {notify} from './small-notice.js';

const WAIT_MS = 4000, AROUND = 20;
// cx: rt, owner(), gdUsable(), copies(사진), list()(크게 보기의 목록), readOnly()(휴지통), caption()(그림 밑 줄 다시), info()(정보 칸 다시), loaded()(표를 읽음), saved()(찾는 중이면 다시 찾기), added()(여러 장 뒤)
export function createDescLink(cx) {
  const store = createDescStore({rt: cx.rt, gdUsable: cx.gdUsable, copies: cx.copies});
  const drafts = new Map(), pending = new Map(), late = new Set(), asked = new Set(); // 사진 칸 id → 못 저장한 글 / 저장 중인 글, 늦은 사진, 물은 사진
  let edit = null, down = false, queued = false;
  const shown = item => pending.get(item.id) ?? store.peek(item);
  const changed = () => { cx.caption(); cx.info(); };
  // 처음 보는 사진: 표 한 번 + 둘레 사진의 지문 + 드라이브 설명. 오면 그림 밑 줄과 정보 칸을 맞춘다. 못 읽은 사진은 저절로 다시 묻지 않는다(다시 그릴 때마다 물으면 끝없이 돈다 — 줄의 [다시]나 크게 보기를 새로 열 때).
  function ask(item) {
    if (asked.has(item.id)) return;
    asked.add(item.id);
    const list = cx.list?.() || [], i = list.indexOf(item);
    void store.prime(i < 0 ? [item] : list.slice(Math.max(0, i - AROUND), i + AROUND + 1));
    const timer = setTimeout(() => { late.add(item.id); cx.info(); }, WAIT_MS);
    store.read(item).catch(() => { late.add(item.id); }).then(() => { clearTimeout(timer); changed(); });
  }
  const can = item => store.can(item) && !cx.readOnly();

  const box = () => edit?.dd.querySelector('textarea');
  async function save(item, text) {
    pending.set(item.id, text); drafts.delete(item.id); changed();
    try {
      const r = await store.save([item], text, 'set');
      if (!r.done) throw Object.assign(new Error('desc'), {desc: r.failed[0]});
      pending.delete(item.id);
      const again = async () => { await r.undo(); changed(); cx.saved(); };
      notify(savedText(r, 'set', text), {deleted: !text, ...(r.undo ? {undo: again} : {})});
      changed(); cx.saved();
    } catch (error) {
      pending.delete(item.id); drafts.set(item.id, text);
      notify(`설명을 저장하지 못했어요. ${descErrorText(error)}`, {error: true});
      changed();
    }
  }
  /** 쓰던 칸을 끝낸다: 저장(기본) 또는 취소. */
  function finish({cancel = false} = {}) {
    if (!edit) return;
    const {item, before} = edit, text = tidyDesc(box()?.value);
    unwatch(); edit = null;
    if (cancel || text === before) { drafts.delete(item.id); cx.info(); return; }
    if (descLength(text) > DESC_MAX) { drafts.set(item.id, text); notify(`설명은 ${DESC_MAX}자까지 쓸 수 있어요.`, {error: true}); cx.info(); return; }
    void save(item, text);
  }
  // 칸을 떠나게 한 누르기가 끝난 뒤에 저장한다: 누르는 도중 줄 높이가 바뀌면 누른 단추가 달아난다.
  const press = () => { down = true; };
  const lift = () => { down = false; if (edit?.left) setTimeout(finish, 0); };
  const WATCH = [['pointerdown', press], ['pointerup', lift], ['pointercancel', lift]];
  const watch = () => { for (const [n, f] of WATCH) document.addEventListener(n, f, true); };
  const unwatch = () => { down = false; for (const [n, f] of WATCH) document.removeEventListener(n, f, true); };

  function editor(item, value, focus) {
    const dd = document.createElement('dd'); dd.dataset.stripDesc = 'edit';
    const area = Object.assign(document.createElement('textarea'), {className: 'photos-desc-input', value, rows: 1, maxLength: DESC_MAX});
    area.dataset.autogrow = '8'; area.setAttribute('aria-label', '설명');
    dd.append(area);
    edit = {item, dd, before: store.peek(item), left: false, focus};
    watch();
    // 글 칸의 키(←→·S·Esc)가 크게 보기의 넘기기·별표·닫기로 가지 않게.
    area.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); finish({cancel: true}); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(); }
    });
    area.addEventListener('focus', () => { if (edit) edit.left = false; });
    area.addEventListener('blur', () => { if (edit?.dd !== dd || !document.hasFocus()) return; edit.left = true; if (!down) setTimeout(() => { if (edit?.left) finish(); }, 0); });
    return dd;
  }
  function start(item) {
    if (!can(item) || edit) return;
    editor(item, shown(item), true); cx.info();
    const area = box();
    if (area) { area.focus({preventScroll: true}); area.setSelectionRange(area.value.length, area.value.length); area.scrollIntoView({block: 'nearest'}); }
  }
  const dd = (...nodes) => { const el = document.createElement('dd'); el.dataset.stripDesc = ''; el.append(...nodes); return el; };
  const button = (className, textContent, label, run) => { const b = Object.assign(document.createElement('button'), {type: 'button', className, textContent}); b.setAttribute('aria-label', label); b.addEventListener('click', e => { e.stopPropagation(); run(); }); return b; };
  return {
    /** 사진 목록이 나온 뒤 한가할 때 미리 읽는다 — 크게 보기를 열 때 그림 밑 줄이 이미 있게. */
    load() { if (queued) return; queued = true; (window.requestIdleCallback || setTimeout)(() => { queued = false; void store.load().then(() => cx.loaded()); }); },
    /** 크게 보기를 열 때: 오래됐으면 다시 읽는다. */
    opened() { asked.clear(); late.clear(); },
    /** 크게 보기 그림 밑 한 줄(아는 만큼). */
    caption(item) { ask(item); return shown(item); },
    peek: item => shown(item),
    /** 정보 칸 줄: null = 줄 없음, 'wait' = 곧 온다(cx.info로 다시 그리게 함), dd = 줄. */
    row(item) {
      if (edit && edit.item.id !== item.id) finish();
      if (edit) return edit.dd;
      ask(item);
      if (drafts.has(item.id) && can(item)) return editor(item, drafts.get(item.id), false);
      const text = shown(item);
      if (!text && store.waiting(item) && !late.has(item.id)) return 'wait';
      if (!text && (store.waiting(item) || (store.state() === 'failed' && item.kind !== 'gdrive'))) return dd(button('photos-desc-text', '불러오지 못했어요 · 다시', '설명 다시', () => { late.delete(item.id); asked.delete(item.id); cx.info(); }));
      if (!can(item)) return text ? dd(text) : null;
      return dd(text ? button('photos-desc-text', text, `설명 ${text}, 수정`, () => start(item)) : button('pi-chip-add', '+', '설명 추가', () => start(item)));
    },
    /** 쓰는 중이면 정보 칸을 다시 그리지 않는다(초점·한글 짓기가 끊기지 않게). */
    writing: item => edit?.item.id === item?.id && edit.dd.isConnected,
    leave: () => finish(),
    /** 메뉴 항목 '설명'(한 장)·'설명 붙이기'(고른 사진들)을 보일지. */
    avail(id, group, {on, busy, why}) {
      if (id === 'desc' && group.length !== 1) return {hidden: true};
      const ok = !cx.readOnly() && group.some(store.offers), gdOff = !ok && !cx.readOnly() && group.some(x => x.kind === 'gdrive') && !cx.gdUsable();
      return {hidden: !on || (!ok && !gdOff), disabled: busy && ok, ...(gdOff ? {why} : {})};
    },
    open(trigger, group, mode) {
      return void Promise.all([import('./photo-desc.js'), store.load()]).then(([m]) => {
        const list = group.filter(can); if (!list.length) throw new Error('desc');
        return m.openPhotoDesc(trigger, mode === 'set' ? [list[0]] : list, {store, mode, owner: cx.owner(),
          current: mode === 'set' && !store.waiting(list[0]) ? store.peek(list[0]) : undefined,
          onSaved: () => { if (mode === 'add') cx.added(); changed(); cx.saved(); }});
      }).catch(() => notify('설명 창을 열지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true}));
    },
    reset() { unwatch(); edit = null; store.reset(); for (const m of [drafts, pending, late, asked]) m.clear(); },
  };
}
