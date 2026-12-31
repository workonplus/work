// 내 프로필·설정이 함께 쓰는 틀(요청 5505번): '첫 화면(묶음별 한 줄 메뉴) → 줄을 누르면 그 장(?view=<화면>&pane=…) → ‹·뒤로가기로 첫 화면'.
// 줄 글자는 settings-list.mjs, 모양은 ui-standard.css 'UI-설정줄'. 이 파일은 장 여닫기·첫 화면 그리기·요약·장 불러오기의 유일한 주인이고,
// 어떤 줄과 장이 있는지는 각 화면(profile-settings.js·settings-view.js)이 넘긴다. 화면 하나에 한 장(data-ps-page)만 보인다(라우터의 sub와 같음).
import {esc, navRow} from './settings-list.mjs';
import {myFeaturesOrNull} from './my-features.js';
import {hasKey} from './full-app.mjs';

/**
 * @param view 라우터 화면 이름(칸 id는 `${view}View`)  @param label 화면 이름  @param rootAttrs 첫 화면 칸에 더할 속성 글
 * @param pages [[key, 이름, 장 본문 html]]  @param summaryKeys 첫 화면에 요약을 알리는 장
 * @param hideable 서버 답이 '없음'이면 줄이 없는 장  @param rowFeature 그 줄을 여는 기능 키(없으면 full_app)
 * @param here {key: () => 이 기기에 그 장이 있는가} — 서버와 무관하게 바로 정해지는 줄(폰 앱·받아쓰기)
 * @param groups(kit) 첫 화면 html  @param prepare(features) 첫 그림 전에 받아 둘 것  @param load(kit) 장·자료 읽기
 * @param live {slot, inner, sum, text(), mount(칸, 다시 그리기)} — 다시 그려도 같은 것을 옮겨 쓰는 '그 자리에서 펴는 줄'
 * @param onShow(key, was)  @param onOpen(key)  @param onReset()  @param onClick(event)
 */
export function createSettingsPages({view, label, rootAttrs = '', pages, summaryKeys = [], hideable = [], rowFeature = {}, here = {}, groups, prepare, load: loadAll, live = null, onShow, onOpen, onReset, onClick}) {
  const rt = window.KPTURuntime, router = () => window.KPTURouter;
  const keys = pages.map(([key]) => key), titles = Object.fromEntries(pages.map(([key, title]) => [key, title]));
  const section = () => document.getElementById(`${view}View`);
  const root = () => section()?.querySelector('[data-ps-page=""]');
  const $ = sel => section()?.querySelector(sel);
  let user = null, page = '', entered = false, bound = false, prepared = false, mine = null, rootHtml = '', liveRow = null;
  let drew; const firstDraw = new Promise(resolve => { drew = resolve; });

  // 모듈이 알려 주는 첫 화면 요약(오른쪽 회색 글). show=false면 그 줄을 그리지 않는다(서버 답이 정함).
  // known=false: 아직 서버 답을 못 받음(그동안은 주소로 바로 연 그 장을 닫지 않는다).
  const summaries = {};
  const freshSummaries = () => { for (const k of summaryKeys) summaries[k] = {show: !hideable.includes(k), text: '', known: false}; };
  freshSummaries();
  const isHere = key => !here[key] || here[key]();
  // 답이 오기 전에 줄을 둘지: 그 줄을 여는 기능 키가 있으면 둔다(서버가 같은 키로 막는다). 키를 모르거나 전체 기능이 아닌 사람의 드라이브·AI 연결·사용 현황은 답을 기다려 한 번에 그린다.
  const shown = key => {
    if (!isHere(key)) return false;
    const s = summaries[key];
    if (s?.kept) return true;
    if (!s || s.known || !hideable.includes(key)) return s?.show !== false;
    return Array.isArray(mine) && hasKey(mine, rowFeature[key] || 'full_app');
  };
  const rowsSettled = () => hideable.every(k => summaries[k].known || (Array.isArray(mine) && (rowFeature[k] || hasKey(mine, 'full_app'))));
  /** 그 장으로 들어가는 줄. 이 사람·이 기기에 없는 장이면 false(groupHtml이 뺀다). */
  const nav = (key, sum = summaries[key]?.text || '') => shown(key) && navRow({label: titles[key], sum, disabled: !!summaries[key]?.kept, attrs: {'data-ps-open': key}});

  function install() {
    if (section()) return;
    const pageHtml = ([key, title, body]) => `<div class="sl-page ps-page" data-ps-page="${key}" hidden aria-label="${esc(title)}"><div class="sl-page-head"><button type="button" class="icon-btn sl-back" data-ps-back aria-label="뒤로">‹</button><h2 class="sl-page-title">${esc(title)}</h2></div>${body}</div>`;
    document.querySelector('#appView')?.insertAdjacentHTML('beforeend', `<section id="${view}View" class="view-panel hidden" aria-label="${esc(label)}"><div class="sl-page ps-page ps-root" data-ps-page=""${rootAttrs}></div>${pages.map(pageHtml).join('')}</section>`);
  }

  // 첫 화면: 묶음별 한 줄 메뉴만. 줄은 기능 목록(대개 앱을 켤 때 이미 받음)만 알면 곧바로 다 그리고, 요약은 서버 답이 오는 대로 그 줄 안에서만 채운다.
  function renderRoot() {
    const el = root();
    if (!el || !prepared || !rowsSettled()) return;
    const html = groups({nav, shown});
    // 같은 모양이면 다시 그리지 않는다 — 첫 화면의 그리는 곳은 이 함수 하나이고, 달라진 때만 바꾼다(여러 장이 비슷한 때에 알려도 같은 줄을 두 번 갈아 끼우지 않게).
    if (html !== rootHtml || !el.firstChild) {
      rootHtml = html;
      if (!fillSums(el, html)) { liveRow?.remove(); el.innerHTML = html; keepLive(el); }
    }
    drew();
  }
  function keepLive(el) {
    const slot = live && el.querySelector(live.slot);
    if (!slot) return;
    if (liveRow) { liveRow.querySelector(live.sum).textContent = live.text(); slot.replaceWith(liveRow); return; }
    liveRow = slot;
    Promise.resolve(live.mount(slot.querySelector(live.inner), renderRoot)).catch(e => { liveRow = null; console.error(`${view} live row`, e?.name || 'Error'); });
  }
  // 줄이 그대로이고 요약 글만 다르면 그 글만 바꾼다 — 누르는 중인 줄을 갈아 끼워 누름을 놓치거나 초점을 잃지 않게.
  function fillSums(el, html) {
    if (!el.firstChild) return false;
    const next = el.cloneNode(false); next.innerHTML = html;
    const bare = box => {
      const copy = box.cloneNode(true);
      copy.querySelectorAll('.sl-sum').forEach(x => x.remove());
      if (live) copy.querySelectorAll(live.slot).forEach(x => { x.removeAttribute('open'); x.querySelector(live.inner).replaceChildren(); });
      copy.querySelectorAll('.sl-row').forEach(x => x.removeAttribute('disabled'));
      return copy.innerHTML;
    };
    if (bare(el) !== bare(next)) return false;
    const now = [...el.querySelectorAll('.sl-row')];
    [...next.querySelectorAll('.sl-row')].forEach((row, i) => {
      if (now[i].disabled !== row.disabled) now[i].disabled = row.disabled;
      const from = row.querySelector('.sl-sum'), to = now[i].querySelector('.sl-sum');
      if (from && to) { if (to.textContent !== from.textContent) to.textContent = from.textContent; }
      else if (from) now[i].insertBefore(from.cloneNode(true), now[i].querySelector('.sl-end'));
      else to?.remove();
    });
    return true;
  }
  // 먼저 그려 둔 줄이 '없음'으로 밝혀지면(연결 없음·못 읽음) 지우지 않고 누를 수 없는 줄로 제자리에 둔다 — 보고 있는 동안 아래 줄이 밀려 다른 줄이 눌리지 않게.
  function setSummary(key, next) {
    const gone = next?.show === false, kept = gone && hideable.includes(key) && !!root()?.querySelector(`[data-ps-open="${key}"]`);
    summaries[key] = {show: !gone, kept, text: kept ? '연결 안 됨' : String(next?.text || ''), known: true};
    renderRoot();
    if (page === key && gone && hideable.includes(key)) leavePage();
  }

  const available = key => key === '' || (keys.includes(key) && isHere(key) && (!hideable.includes(key) || summaries[key].show || !summaries[key].known));
  // 장 바꾸기의 하나뿐인 주인.
  function show(key) {
    key = keys.includes(key) ? key : '';
    if (!available(key)) key = '';
    const was = page;
    page = key;
    section()?.querySelectorAll('[data-ps-page]').forEach(el => { el.hidden = el.dataset.psPage !== key; });
    onShow?.(key, was);
    if (was === key) return;
    window.scrollTo?.({top: 0, behavior: 'instant'});
    if (key) $(`[data-ps-page="${key}"] [data-ps-back]`)?.focus({preventScroll: true});
    else root()?.querySelector(`[data-ps-open="${was}"]`)?.focus({preventScroll: true});
  }
  function openPage(key) {
    if (!keys.includes(key)) return;
    if (router()?.current === view && router().setSub?.(view, key)) entered = true;
    show(key);
    onOpen?.(key);
  }
  // ‹: 이 화면 안에서 들어온 장이면 한 걸음 뒤로(폰 뒤로가기와 같음), 주소로 바로 열린 장이면 첫 화면으로 바꿔 쓴다(뒤로 가면 앞 화면).
  function leavePage() {
    // 그 장 안에서 고치던 칸이 열려 있으면(뒤로가기 한 겹) ‹도 폰 뒤로가기처럼 그 칸부터 닫는다.
    if (router()?.current === view && history.state?.kptuLayers?.length) { history.back(); return; }
    if (entered && router()?.current === view && history.state?.kptuView === view) { entered = false; history.back(); return; }
    router()?.setSub?.(view, null, {replace: true});
    show('');
  }

  // 로그인한 사람·작업공간은 앱을 켤 때 이미 확인한 값(runtime-client.js context)을 쓴다. 없거나 다른 사람이면 서버에 묻는다.
  async function context() {
    if (!rt?.session || !(await rt.session.ensure())) return false;
    const known = rt.context?.read?.(), me = rt.session.read?.()?.user?.id;
    if (known?.user?.id && known.workspace?.id && known.user.id === me) { user = known.user; return true; }
    user = await rt.api('/auth/v1/user');
    const rows = await rt.api(`/rest/v1/app_workspace_members?user_id=eq.${user.id}&select=workspace_id&limit=1`);
    return !!rows?.[0]?.workspace_id;
  }
  // 서버 기능 목록을 받은 뒤에 첫 화면을 그린다(묶음·줄이 나중에 끼어들지 않게). 못 읽으면(null) 각 장의 답이 줄을 정한다.
  async function loadFeatures() {
    mine = await myFeaturesOrNull(rt).catch(() => null);
    try { await prepare?.(mine); } catch (e) { console.error(`${view} prepare`, e?.name || 'Error'); }
    prepared = true;
    renderRoot();
  }
  async function load() {
    if (!user && !(await context())) return false;
    await Promise.all([loadFeatures(), loadAll?.()]);
    renderRoot();
    return true;
  }

  // 장마다 각 모듈이 그 자리(host) 안을 그리고 바로 서버에 저장한다. 첫 화면 요약은 onSummary로 받는다.
  const mounted = new Map();
  async function mountOnce(key, sel, mount) {
    const host = $(sel);
    if (!host) return null;
    let m = mounted.get(key);
    if (!m || m.host !== host) {
      const ready = mount(host);
      m = {host, ready}; mounted.set(key, m);
      ready.catch(() => { if (mounted.get(key) === m) mounted.delete(key); });
    }
    return m.ready;
  }
  // 이미 붙은 장의 부품에 알린다(아직 없으면 아무것도 하지 않는다).
  const withPart = (key, use) => mounted.get(key)?.ready.then(part => part && use(part)).catch(() => {});
  // 장마다 지금 돌고 있는 읽기 수. 화면 읽기가 겹치면(처음 열기 + 화면 이동 알림) 같은 장의 읽기도 겹치는데,
  // 밀린 앞 읽기는 요약을 알리지 않고 끝난다(뒤 읽기가 이어서 알린다). 그때 빈 요약으로 정하면 첫 화면이 빈 줄로 먼저 그려진다.
  const inFlight = new Map();
  async function loadPart(key, sel, mount, run = part => part.load()) {
    inFlight.set(key, (inFlight.get(key) || 0) + 1);
    try { const part = await mountOnce(key, sel, mount); if (part) await run(part); }
    catch (e) { console.error(`${view} ${key}`, e?.name || 'Error'); }
    finally { inFlight.set(key, inFlight.get(key) - 1); }
    // 이 장의 마지막 읽기까지 끝났는데도 못 읽었거나 요약을 알리지 않았으면 빈 요약으로 정한다(숨길 수 있는 장은 줄 없이) — 첫 화면이 이 장을 기다리며 멈추지 않게.
    if (!inFlight.get(key) && !summaries[key].known) setSummary(key, {show: summaries[key].show});
  }

  function bind() {
    if (bound) return;
    bound = true;
    section()?.addEventListener('click', e => {
      const open = e.target.closest?.('[data-ps-open]');
      if (open) { openPage(open.dataset.psOpen); return; }
      // 다른 화면으로 가는 줄(통화·블로그·잠금): 메뉴 칸과 같은 길(loader-v2.js openView)로 그 화면. 라우터가 한 걸음 쌓으므로 뒤로가기는 이 화면.
      const to = e.target.closest?.('[data-ps-goto]')?.dataset.psGoto;
      if (to) { const openView = window.KPTUDeferredFeatures?.openView; if (openView) void openView(to); else router()?.go(to, {source: 'delegated'}); return; }
      if (e.target.closest?.('[data-ps-back]')) { leavePage(); return; }
      onClick?.(e);
    });
    router()?.on?.(view, detail => { show(detail?.sub || ''); return load(); });
    window.addEventListener('kptu:sub-changed', e => { if (e.detail?.view !== view) return; if (!e.detail.sub) entered = false; show(e.detail.sub || ''); });
  }
  window.addEventListener('kptu:session-changed', async () => {
    user = null; prepared = false; mine = null; rootHtml = '';
    freshSummaries(); root()?.replaceChildren(); onReset?.();
    if (await context()) { bind(); await load(); }
  });

  /** 처음 붙이기: 칸을 만들고, 주소가 가리킨 장을 보이고, 로그인을 안 뒤 읽는다. beforeLoad = 로그인을 안 뒤·읽기 전에 할 일. */
  async function start({beforeLoad} = {}) {
    install();
    show(router()?.current === view ? router().sub : '');
    if (!(await context())) return false;
    beforeLoad?.();
    bind();
    void load().catch(err => console.error(`${view} load`, err?.name || 'Error'));
    await loadFeatures();
    return true;
  }
  return {start, load, renderRoot, setSummary, loadPart, mountOnce, withPart, firstDraw, summaryTo: key => next => setSummary(key, next),
    known: key => !!summaries[key]?.known, get page() { return page; }, get user() { return user; }};
}
