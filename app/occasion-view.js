// OCCASIONS(설계 docs/design/occasions.md, 결정 docs/design/approved/occasions.md, 가상 사이트 docs/design/prototypes/occasions/): 생활 › 경조사 칸.
// #occasionsView 안(목록: 다가오는 것 · 사람 · 합계, 맨 아래 휴지통)과 겹(#occasionLayer — 한 건·사람·새 경조사·새 사람)의 유일한 주인.
// - 열면 '다가오는 것'이 먼저다(사용자 결정 B). 넣는 길은 늘 같은 자리의 단추 하나(사람 보기에서는 [＋ 새 사람]).
// - 겹은 화면 한 겹: 폰·폴드는 화면 전체(하단바는 남음), PC는 오른쪽 칸. 뒤로가기 한 번에 한 겹(공용 createBackLayer).
// - 고치기(이슈 5215번): 적은 칸은 모두 그 자리에서 고친다(종류·누구·달력·해마다·날짜·장소·메모·금액, 받은 돈은 사람마다). 칸에서 나오면 저장한다.
//   쓰던 칸은 S.typed에 들고 있다가 겹을 닫거나(폰 뒤로가기·Esc) 다른 화면·앱으로 갈 때도 먼저 저장한다 — 칸에서 나오는 신호만 믿으면 그때 고친 글이 사라졌다.
// - 저장: 누르면 화면에 바로, 서버는 뒤에서(occasion-data.js). 고치기는 내가 본 판을 조건으로 — 다른 기기가 먼저 고쳤으면 덮지 않고 새로 읽는다.
//   못 저장한 글은 칸에 그대로 두고 '저장 안 됨' 한 줄([다시 시도]·[내 글로 저장]·[취소])을 붙인다(S.bad).
// - 누구인지 바꾸기: 이 기록 하나뿐인 사람이면 이름을 고치고, 다른 기록도 있으면 이 기록만 그 이름의 사람에게 옮긴다(모든 기록의 이름은 사람 칸에서 고친다).
//   이은 사람·누구 것 칸은 서버가 고치기를 받지 않으므로(권한을 넓히지 않는다) 같은 내용으로 새 줄을 만들고 옛 줄을 지운다(reown·regift).
// - 사람 삭제 = 그 사람 한 줄만 휴지통으로. 이어진 경조사·돈은 지우지 않고 함께 가려졌다가, 되살리면 함께 돌아온다.
// - 삭제 = 휴지통 + 알림 [되돌리기], 그 뒤에는 목록 맨 아래 '휴지통 n'에서 되살리기·영구 삭제(공용 trash-row.js 줄). 줄 꾹 누르기·우클릭 메뉴와 한 건 화면 아래 [삭제]가 같은 일을 한다(항목 하나짜리 ⋯는 두지 않는다).
// - 청첩장·부고 글 붙여 넣기: 정해진 규칙(occasion-paste.mjs)으로 화면 안에서만 읽어 칸을 채우고, 사람이 [저장]을 눌러야 저장한다. 붙인 글은 보내지도 저장하지도 않는다.
// - 계좌번호는 어디에도 저장하지 않는다: 글자 칸은 저장 전에 숫자 묶음을 지우고(서버도 한 번 더), 지웠으면 알린다.
// - 일정의 원본은 Google: 이미 있는 캘린더 연결로 일정을 만들고·옮기고·지우며 여기에는 일정 번호만 둔다. 일정에는 제목·날짜·장소만 간다(돈·메모 없음).
//   한 건을 열 때 이어 둔 일정을 읽어 날짜·시간·장소가 다르면 일정에 맞춘다. 캘린더를 잇지 않은 사람은 일정 줄만 '일정에 없음'이다.
// - 없는 것: 보내기·송금·화환 주문(예문은 [복사]까지만), AI, 알림(뒤 단계), 사용법 안내 글.
// - 전체 기능 작업공간 전용: 서버가 거절하면(또는 표가 아직 없으면) 칸에 아무것도 그리지 않고 홈으로 돌려보낸다. 메뉴·주소는 menu-model.mjs·view-loader.js가 같은 키로 뺀다.
// - 정렬(표준 H1): 사람 목록과 내 경조사의 받은 돈 목록은 머리 칸 [이름]·[금액]을 눌러 바꾼다(공용 head-sort.mjs, 순서는 model sortRows 한 곳).
//   고른 정렬은 S.sort에만 있다 — 서버 보기 설정(view_prefs)은 정해진 칸만 받아 새 칸에 DB 변경이 필요하므로, 앱을 새로 열면 이름 가나다순에서 시작한다.
// - 많은 이름(이슈 5215번): 사람 목록·다가오는 것은 맨 위 찾기 칸(screen-find.js)이 거르고, 겹이 그 칸을 덮는 받은 돈 목록은 겹 안 [이름 찾기]가 거른다.
//   판정은 공용 find-match-model.mjs 하나(초성·치는 중인 글자), 순서는 고른 정렬 그대로. 이름은 AI에 보내지 않는다(meaning: false).
// - 받은 돈·지난 기록 줄은 읽는 글자다. 이름은 그 사람으로 가고, 금액을 누른 줄 하나만 칸이 된다(S.editing). 줄에서 나오면 다시 글자.
//   줄들은 [data-occ-rows] 안에만 있어, 찾기·더하기 칸에 글을 쓰는 중에도 칸을 건드리지 않고 줄만 다시 그린다(한글 조합이 끊기지 않게).
// 기기 저장 없음.
import {KINDS, kindLabel, kindTone, MAX, QUICK, VIEWS, PHRASES, DIR, dayKey, dday, ddayText, weekday, md, ym, timeText, won, amountOf, isDay, matchPeople, lunarNext, lunarOf, lunarReady, nextDate, visible, trashRows, tiedTo, personOf, whoName, outOf, giftsOf, inSum, upcoming, groups, history, pastLines, personSums, sortRows, SORT_NAMES, SORT_DOWN_FIRST, SORT_START, yearSum, newForm, formOk, applyFill, formRows, eventBody, eventDiff, whenLine} from './occasion-model.mjs';
import {readPaste, pasteNote, cleanField} from './occasion-paste.mjs';
import {readOccasions, addRow, editRow, trashRow, restoreRow, purgeRow, dropMoney, StaleError, calendarConnected, calendarAdd, calendarMove, calendarRemove, calendarGone, calendarRead} from './occasion-data.js';
import {headCellHtml, nextSort, bindHeadSort} from './head-sort.mjs';
import {compileFind} from './find-match-model.mjs';
import {registerScreenFind, refreshScreenFind, findFor} from './screen-find.js';
import {chevHtml} from './fold-chevron.mjs';
import {fitAll} from './auto-grow.js';
import {createBackLayer} from './select-mode.js';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {notify, askConfirm} from './small-notice.js';
import {trashRowHtml, trashListOpen} from './trash-row.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const uid = () => crypto.randomUUID();
const empty = () => ({people: [], occasions: [], money: []});
// all = 서버에서 읽은 모두(휴지통 줄 포함), d = 그중 화면에 보일 것(model visible). all은 put·swap·drop으로만 바꾼다.
// typed = 쓰던 칸('줄 번호:칸' → 글), bad = 그중 저장하지 못한 까닭('failed' | 'stale' | 'invalid'), touched = 읽는 사이 이 화면에서 바뀐 줄, moved = 새 줄로 옮겨진 줄(reown), unmoved = 구글 일정에 아직 못 옮긴 것.
const sortStart = () => ({people: SORT_START, gifts: SORT_START});
const S = {find: '', editing: '', sort: sortStart(), rt: null, box: null, state: 'idle', all: empty(), d: empty(), view: 'up', year: 0, showPast: false, showTrash: false, layers: [], want: '', cal: false, links: {}, loading: null, chains: new Map(), scope: '', drafts: {}, typed: new Map(), bad: new Map(), touched: new Set(), moved: new Map(), unmoved: new Set(), gifts: new Map()};
let layerEl = null;
const top = () => S.layers[S.layers.length - 1] || null;
const today = () => dayKey(new Date());
const scopeNow = () => { const c = (S.rt || window.KPTURuntime)?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
// 새 경조사에 적은 것이 있는지: 저장·취소 없이 칸이 닫히면(뒤로가기·다른 화면) 이 화면이 열려 있는 동안 들고 있다가 다시 열면 잇는다.
const written = f => ['raw', 'name', 'relation', 'date', 'time', 'lm', 'ld', 'place', 'memo', 'out'].some(k => String(f?.[k] ?? '').trim());
const occ = id => S.d.occasions.find(o => o.id === id) || null;
const person = id => personOf(S.d.people, id);
const real = id => { let v = id; while (S.moved.has(v)) v = S.moved.get(v); return v; };
const fail = error => { console.error('occasion', error?.name || 'Error'); notify('저장하지 못했어요', {error: true}); };

// ── 읽기 ──
// 돌려줌: 'ready' | 'missing'(표가 아직 없거나 서버가 거절) | 'failed'
async function load({fresh = false} = {}) {
  if (S.loading) return S.loading;
  if (S.state === 'ready' && !fresh) return 'ready';
  S.loading = (async () => {
    try {
      const rt = S.rt || window.KPTURuntime;
      let got, cal;
      // 읽는 사이 사람·작업공간이 바뀌었으면 그 답은 버리고 지금 사람 것을 다시 읽는다.
      do {
        S.scope = scopeNow();
        await Promise.allSettled([...S.chains.values()]); // 보내던 것이 끝난 뒤에 읽는다
        S.touched.clear();
        try { [got, cal] = await Promise.all([readOccasions(rt), calendarConnected(rt)]); }
        catch (error) { if (S.scope === scopeNow()) throw error; }
      } while (S.scope !== scopeNow());
      if (!got) { S.state = 'missing'; return 'missing'; }
      // 읽는 사이 이 화면에서 넣거나 고치거나 지운 줄은 읽은 옛 값으로 덮지 않는다(고친 글이 되돌아가거나 두 줄이 되지 않게).
      for (const name of Object.keys(got)) got[name] = [...got[name].filter(x => !S.touched.has(x.id)), ...S.all[name].filter(x => S.touched.has(x.id))];
      S.all = got; S.d = visible(got); S.cal = cal; S.state = 'ready';
      if (!S.year) S.year = +today().slice(0, 4);
      return 'ready';
    } catch (error) { console.error('occasion read', error?.name || 'Error'); if (S.state !== 'ready') S.state = 'failed'; return S.state; }
    finally { S.loading = null; }
  })();
  return S.loading;
}

// ── 조각 ──
const tag = kind => `<span class="occ-tag${kindTone(kind) ? ' occ-' + kindTone(kind) : ''}">${esc(kindLabel(kind))}</span>`;
const chip = (act, v, label, on, extra = '') => `<button type="button" class="ds-chip" data-occ="${act}" data-v="${esc(v)}" aria-pressed="${!!on}"${extra}>${esc(label)}</button>`;
function rowHtml({o, date}, t) {
  const n = dday(date, t), soon = n >= 0 && n <= 3, paid = outOf(o, S.d.money), mine = o.whose === 'mine';
  const money = mine ? (giftsOf(o, S.d.money).length ? `<b>${won(inSum(o, S.d.money))}</b>${DIR.in}` : '') : paid ? `<b>${won(paid.amount)}</b>${DIR.out}` : '';
  const k2 = [timeText(o.at_time), o.place || o.memo, o.lunar_month ? `음력 ${o.lunar_month}/${o.lunar_day}` : ''].filter(Boolean).join(' · ');
  const sel = top()?.t === 'occ' && top().id === o.id;
  return `<div class="occ-row${sel ? ' occ-sel' : ''}" role="button" tabindex="0" data-occ="open" data-v="${o.id}" data-occ-row="occ">
    <span class="occ-d"><b>${md(date)} ${weekday(date)}</b><i${soon ? ' class="occ-soon"' : ''}>${esc(ddayText(date, t)) || '&nbsp;'}</i></span>
    <span class="occ-tx"><span class="occ-nm">${esc(whoName(o, S.d.people))}${tag(o.kind)}</span><span class="occ-k2">${esc(k2) || '&nbsp;'}</span></span>
    ${money ? `<span class="occ-m">${money}</span>` : ''}</div>`;
}
const histRow = h => `<div class="occ-hist"><span>${esc(h.date ? ym(h.date) : '')}</span><span>${esc(h.text)}</span><span>${DIR[h.dir]} ${won(h.amount)}</span></div>`;
const pastHtml = (pid, except) => { const l = pid ? pastLines(pid, S.d.occasions, S.d.money, except) : []; return l.length ? `<div class="occ-past">${l.map(x => `${x.label} <b>${x.amount}</b> · ${esc(x.tail)}`).join('<br>')}</div>` : ''; };

// 정렬 머리 칸 [이름]·[금액](줄이 둘 이상일 때). which = 'people' | 'gifts'.
const sortHead = (which, n) => n > 1 ? `<div class="occ-sorts" role="row" aria-label="정렬">${SORT_NAMES.map(([key, label]) => headCellHtml({key, label, cur: S.sort[which]})).join('')}</div>` : '';
function sortBy(which, key) {
  S.sort = {...S.sort, [which]: nextSort(S.sort[which], key, {descFirst: SORT_DOWN_FIRST})};
  if (which === 'gifts') { renderLayer(); return; }
  renderHome(); S.box?.querySelector(`[data-head-sort="${key}"]`)?.focus({preventScroll: true});
}

// ── 목록 ──
function listHtml() {
  const t = today(), d = S.d, find = findFor('occasions', S.find);
  let body = '', count = '';
  if (S.view === 'up') {
    const all = upcoming(d.occasions, t), hit = ({o}) => find.empty || !!find.best(whoName(o, d.people), kindLabel(o.kind), o.place, o.memo), next = all.next.filter(hit), past = all.past.filter(hit), openPast = S.showPast || !find.empty;
    count = next.length ? `${next.length}건` : '';
    if (!d.occasions.length) body = emptyHtml('경조사가 없어요');
    else {
      body = groups(next, t).map(([name, list]) => `<h3 class="occ-gh">${name}</h3><div class="occ-lst">${list.map(x => rowHtml(x, t)).join('')}</div>`).join('');
      if (!next.length && (find.empty || !past.length)) body += emptyHtml(find.empty ? '다가오는 경조사가 없어요.' : '맞는 경조사가 없어요');
      if (past.length) body += `<h3 class="occ-gh"><button type="button" class="row-act" data-occ="past" aria-expanded="${openPast}">지난 것 ${past.length}건 ${chevHtml(false)}</button></h3>${openPast ? `<div class="occ-lst">${past.map(x => rowHtml(x, t)).join('')}</div>` : ''}`;
    }
  } else if (S.view === 'people') {
    const hits = find.empty ? d.people : d.people.filter(p => find.best(p.name, p.relation));
    count = hits.length ? `${hits.length}명` : '';
    const next = upcoming(d.occasions, t).next, sums = new Map(d.people.map(p => [p.id, personSums(p.id, d.occasions, d.money)]));
    // 사람의 금액 = 받은 돈. 받은 돈이 없는 사람끼리는 낸 돈으로 견준다(줄에 보이는 금액이 없으면 맨 아래).
    const rows = sortRows(hits, S.sort.people, p => ({id: p.id, name: p.name, amounts: [sums.get(p.id).in || null, sums.get(p.id).out || null]}));
    body = !hits.length ? emptyHtml(d.people.length ? '맞는 사람이 없어요' : '적은 사람이 없어요') : `<div class="occ-lst">${sortHead('people', rows.length)}${rows.map(p => {
      const s = sums.get(p.id), nx = next.find(x => x.o.person_id === p.id), sel = top()?.t === 'person' && top().id === p.id;
      return `<div class="occ-row${sel ? ' occ-sel' : ''}" role="button" tabindex="0" data-occ="person" data-v="${p.id}" data-occ-row="person">
        <span class="occ-tx"><span class="occ-nm">${esc(p.name)}</span><span class="occ-k2">${esc([p.relation, nx && `${md(nx.date)} ${kindLabel(nx.o.kind)}`].filter(Boolean).join(' · ')) || '&nbsp;'}</span></span>
        <span class="occ-m">${[s.out ? `${DIR.out} ${won(s.out)}` : '', s.in ? `${DIR.in} ${won(s.in)}` : ''].filter(Boolean).join('<br>')}</span></div>`; }).join('')}</div>`;
  } else {
    const y = yearSum(d.occasions, d.money, S.year);
    body = `<div class="occ-yr"><button type="button" class="icon-btn" data-occ="year" data-v="-1" aria-label="앞 해">‹</button><b>${S.year}</b><button type="button" class="icon-btn" data-occ="year" data-v="1" aria-label="다음 해">›</button></div>
      <div class="occ-sumt"><div><span class="occ-meta">${DIR.out}</span><b>${won(y.out)}</b></div><div><span class="occ-meta">${DIR.in}</span><b>${won(y.in)}</b></div><div><span class="occ-meta">건수</span><b>${y.count}</b></div></div>
      ${y.rows.length ? `<div class="occ-lst"><div class="occ-srow occ-shd"><span>종류</span><span></span><span>${DIR.out}</span><span>${DIR.in}</span></div>${y.rows.map(r => `<div class="occ-srow"><span>${r.label} ${r.count}</span><span class="occ-bars"><i style="width:${r.outPct}%"></i><i class="occ-in" style="width:${r.inPct}%"></i></span><span>${r.out ? won(r.out) : '–'}</span><span>${r.in ? won(r.in) : '–'}</span></div>`).join('')}</div>` : emptyHtml(`${S.year}년에 적은 경조사가 없어요.`)}`;
  }
  const add = S.view === 'people' ? '<button type="button" class="secondary occ-add ds-new" data-occ="add-person">+ 새 사람</button>' : '<button type="button" class="secondary occ-add ds-new" data-occ="add">+ 새 경조사</button>';
  return `<div class="occ-bar"><span class="ds-seg" role="group" aria-label="보기">${VIEWS.map(([v, l]) => `<button type="button" class="ds-seg-btn" data-occ="view" data-v="${v}" aria-pressed="${S.view === v}">${l}</button>`).join('')}</span><span class="occ-n">${count}</span><span class="occ-sp"></span>${add}</div>${body}${S.view === 'sum' ? '' : trashHtml()}`;
}
// 휴지통: 있을 때만 맨 아래 한 줄, 펼치면 공용 휴지통 줄([되살리기]·[영구 삭제] 그림 단추).
function trashHtml() {
  const rows = trashRows(S.all);
  if (!rows.length) return '';
  return `<h3 class="occ-gh"><button type="button" class="row-act" data-occ="trash" aria-expanded="${S.showTrash}">휴지통 ${rows.length} ${chevHtml(false)}</button></h3>`
    + (S.showTrash ? `${trashListOpen('휴지통')}${rows.map(x => { const day = dayKey(new Date(x.row.deleted_at)); return trashRowHtml({id: `${x.name}:${x.row.id}`, name: x.title, whenText: md(day), whenIso: day, restoreHint: x.stuck ? '사람 먼저' : ''}); }).join('')}</div>` : '');
}
function renderHome() {
  const box = S.box;
  if (!box || !box.isConnected) return;
  if (S.state === 'ready') { const keep = box.scrollTop; box.innerHTML = `<div class="occ occ-home">${listHtml()}</div>`; box.scrollTop = keep; writePlace(); }
  else if (S.state === 'failed') box.innerHTML = `<div class="occ">${failHtml({retry: 'data-occ="retry"'})}</div>`;
  else if (S.state === 'missing') box.replaceChildren();
  else box.innerHTML = `<div class="occ">${waitHtml({rows: 5})}</div>`;
}

// ── 겹 ──
const field = (label, inner, attrs = '') => `<div class="occ-f"${attrs}>${label}${inner}</div>`;
const lb = (text, forId = '') => forId ? `<label class="occ-l" for="${forId}">${text}</label>` : `<span class="occ-l">${text}</span>`;
const amountInput = (attrs, value) => `<input class="occ-in occ-amt" type="text" inputmode="numeric" autocomplete="off" maxlength="13" placeholder="0" value="${esc(value ?? '')}" ${attrs}><span class="occ-won">원</span>`;
const quick = act => `<span class="occ-quick">${QUICK.map(v => `<button type="button" class="row-act" data-occ="${act}" data-v="${v}">${v / 10000}만</button>`).join('')}</span>`;
function calLine(o) {
  if (o.event_id) {
    const link = S.links[o.id];
    return field(lb('일정'), `<span class="occ-v">구글 일정에 있음</span><a class="row-act occ-open" data-occ-link href="${esc(link || '#')}" target="_blank" rel="noopener noreferrer"${link ? '' : ' aria-hidden="true" tabindex="-1"'}>열기 ↗</a>`);
  }
  return field(lb('일정'), `<span class="occ-v occ-meta">일정에 없음</span>${S.cal ? '<button type="button" class="row-act" data-occ="cal-add">일정에 넣기</button>' : ''}`);
}
function phrasesHtml(kind) {
  const list = PHRASES[kind] || PHRASES.other;
  return `<details class="occ-fold"><summary>인사말·화환 글 ${list.length} ${chevHtml(false)}</summary>${list.map((p, i) => `<div class="occ-ph"><span class="occ-grow">${esc(p)}</span><button type="button" class="row-act" data-occ="copy" data-v="${i}">복사</button></div>`).join('')}</details>`;
}
// 고치는 칸 하나: 줄 번호와 칸 이름을 들고 있고, 쓰던 글이 있으면 저장된 값보다 먼저 보인다.
const keyOf = (id, key) => `${id}:${key}`;
const shown = (id, key, saved) => S.typed.get(keyOf(id, key)) ?? saved ?? '';
const ed = (id, key, saved, attrs, cls = '') => `<input class="occ-in${cls}" ${attrs} value="${esc(shown(id, key, saved))}" data-occ-edit="${key}" data-id="${id}">`;
const money$ = (id, key, saved, attrs) => `${ed(id, key, saved === '' || saved == null ? '' : Number(saved).toLocaleString('ko-KR'), `type="text" inputmode="numeric" autocomplete="off" maxlength="13" placeholder="0" ${attrs}`, ' occ-amt')}<span class="occ-won">원</span>`;
// 저장하지 못한 칸 아래 한 줄. saved = 지금 서버에 있는 값(다른 곳에서 고친 경우에 보인다).
function keep(id, key, saved = '') {
  const why = S.bad.get(keyOf(id, key));
  if (!why) return '';
  const at = `data-v="${keyOf(id, key)}"`;
  return `<div class="occ-keep" role="status"><span class="occ-grow">저장 안 됨${why === 'stale' ? ` · 다른 곳에서 수정함: ${esc(saved || '비움')}` : ''}</span>${why === 'invalid' ? '' : `<button type="button" class="row-act" data-occ="keep-save" ${at}>${why === 'stale' ? '내 글로 저장' : '다시 시도'}</button>`}<button type="button" class="row-act" data-occ="keep-drop" ${at}>취소</button></div>`;
}
const check = (attrs, on, off = false) => `<label class="occ-check"><input type="checkbox" ${attrs}${on ? ' checked' : ''}${off ? ' disabled' : ''}>해마다</label>`;
const kindRow = (act, kind) => field(lb('종류'), `<div class="occ-chips" role="group" aria-label="종류">${KINDS.map(([k, l]) => chip(act, k, l, kind === k)).join('')}</div>`);
// 겹에서 저장 뒤 바뀌는 글자들. 칸을 쓰는 중에는 겹을 다시 그리지 않고 이것만 바꾼다(renderSoft).
const live = {
  title: L => { if (L.t === 'person') return esc(person(L.id)?.name || ''); const o = occ(L.id); return o ? `${esc(whoName(o, S.d.people))}${tag(o.kind)}` : ''; },
  when: L => { const o = occ(L.id); return o ? esc(whenLine(o, today())) : ''; },
  gifts: L => { const o = occ(L.id); return o ? `${DIR.in} ${won(inSum(o, S.d.money)) || '0원'} · ${giftsOf(o, S.d.money).length}명` : ''; },
  sums: L => { const s = personSums(L.id, S.d.occasions, S.d.money); return `${DIR.in} <b>${won(s.in)}</b> · ${DIR.out} <b>${won(s.out)}</b>`; },
};
// 돈 한 줄(받은 돈·지난 기록)의 금액: 읽을 때는 누르는 글자, 누르면(또는 저장 못 한 글이 있으면) 칸.
const editingRow = id => S.editing === id || ['amount', 'gname'].some(k => S.typed.has(keyOf(id, k)));
const amountCell = (id, amount, name) => editingRow(id) ? money$(id, 'amount', amount, `aria-label="${esc(name)}"`) : `<button type="button" class="row-act occ-read occ-read-amt" data-occ="money-edit" data-v="${id}" aria-label="수정: ${esc(name)} ${won(amount)}">${Number(amount).toLocaleString('ko-KR')}원</button>`;
const delCell = (id, name) => `<button type="button" class="icon-btn" data-occ="money-del" data-v="${id}" aria-label="삭제: ${esc(name)}">✕</button>`;
// 받은 돈 줄들: 고른 정렬 순서 그대로, 찾는 이름만. 고치는 줄은 찾기에 안 맞아도 남긴다.
const FIND_FROM = 10; // 이보다 많으면 [이름 찾기]를 둔다(그 아래는 한눈에 보인다)
function giftRows(L) {
  const find = compileFind(L.find), all = giftsOf(occ(L.id), S.d.money);
  const rows = sortRows(all, S.sort.gifts, g => ({id: g.id, name: person(g.person_id)?.name || '', amounts: [g.amount]})).filter(g => find.empty || editingRow(g.id) || find.test(person(g.person_id)?.name || ''));
  if (!rows.length) return find.empty ? '' : emptyHtml('맞는 사람이 없어요');
  return rows.map(g => {
    const who = person(g.person_id)?.name || '', on = editingRow(g.id);
    return `<div class="occ-f occ-money" data-occ-money="${g.id}">${on ? ed(g.id, 'gname', who, `type="text" maxlength="${MAX.name}" list="occPeople" autocomplete="off" aria-label="이름: ${esc(who)}"`) : `<button type="button" class="row-act occ-read occ-read-name" data-occ="person" data-v="${g.person_id}">${esc(who)}</button>`}${amountCell(g.id, g.amount, `${DIR.in}: ${who}`)}${delCell(g.id, who)}</div>${keep(g.id, 'gname', who)}${keep(g.id, 'amount', won(g.amount))}`;
  }).join('');
}
function recordRows(L) {
  const hs = history(L.id, S.d.occasions, S.d.money);
  return hs.length ? hs.map(h => { const at = `${h.date ? ym(h.date) + ' ' : ''}${h.text}`; return `<div class="occ-f occ-money occ-rec" data-occ-money="${h.money}"><button type="button" class="row-act occ-to" data-occ="open" data-v="${h.occasion}">${esc(at)}</button><span class="occ-meta occ-nowrap">${DIR[h.dir]}</span>${amountCell(h.money, h.amount, `${DIR[h.dir]}: ${at}`)}${delCell(h.money, at)}</div>${keep(h.money, 'amount', won(h.amount))}`; }).join('') : emptyHtml('아직 없어요.');
}
const ROWS = {occ: giftRows, person: recordRows};
function occHtml(L) {
  const o = occ(L.id);
  if (!o) return '';
  const mine = o.whose === 'mine', funeral = o.kind === 'funeral', birthday = o.kind === 'birthday', lunar = !!o.lunar_month, paid = outOf(o, S.d.money), n = mine ? giftsOf(o, S.d.money).length : 0;
  const hs = mine ? [] : history(o.person_id, S.d.occasions, S.d.money, o.id), asks = mine && !L.asTheirs;
  const typed = (k, saved) => +shown(o.id, k, saved);
  return `<p class="occ-sub" data-occ-live="when">${live.when(L)}</p>
    ${kindRow('kind', o.kind)}
    ${field(lb('누구', 'occWho'), `${asks ? '' : ed(o.id, 'name', mine ? '' : whoName(o, S.d.people), `type="text" id="occWho" maxlength="${MAX.name}" list="occPeople" autocomplete="off"`)}<div class="occ-chips occ-fit">${chip('mine', '', '내 경조사', asks)}</div>`)}${keep(o.id, 'name', mine ? '' : whoName(o, S.d.people))}
    ${birthday ? field(lb('달력'), `<div class="occ-chips" role="group" aria-label="달력">${chip('cal', 'solar', '양력', !lunar)}${chip('cal', 'lunar', '음력', lunar)}</div>${check('data-occ-yearly', o.yearly, lunar && o.yearly && !lunarReady())}`) : ''}
    ${lunar ? `${field(lb('음력'), `${ed(o.id, 'lm', o.lunar_month, 'type="text" inputmode="numeric" maxlength="2" aria-label="음력 월"', ' occ-num')}<span>월</span>${ed(o.id, 'ld', o.lunar_day, 'type="text" inputmode="numeric" maxlength="2" aria-label="음력 일"', ' occ-num')}<span>일</span><span class="occ-v occ-meta occ-right" data-occ-lunar>${esc(lunarText({lm: typed('lm', o.lunar_month), ld: typed('ld', o.lunar_day)}))}</span>`)}${keep(o.id, 'lm', `${o.lunar_month}월`)}${keep(o.id, 'ld', `${o.lunar_day}일`)}`
      : `${field(lb(funeral ? '발인' : '날짜'), `${ed(o.id, 'on_date', o.on_date, 'type="date" aria-label="날짜"', ' occ-date')}${ed(o.id, 'at_time', timeText(o.at_time), 'type="time" aria-label="시간"', ' occ-time')}`)}${keep(o.id, 'on_date', o.on_date)}${keep(o.id, 'at_time', timeText(o.at_time))}`}
    ${field(lb('장소', 'occPlace'), ed(o.id, 'place', o.place, `type="text" id="occPlace" maxlength="${MAX.place}"`))}${keep(o.id, 'place', o.place)}
    ${field(lb('내용', 'occMemo'), ed(o.id, 'memo', o.memo, `type="text" id="occMemo" maxlength="${MAX.memo}"`))}${keep(o.id, 'memo', o.memo)}
    <div data-occ-cal>${calLine(o)}</div>
    ${mine ? `<section class="occ-gifts"><div class="occ-gtop"><div class="occ-gh"><h3 data-occ-live="gifts">${live.gifts(L)}</h3>${sortHead('gifts', n)}</div>
        ${n > FIND_FROM || L.find ? `<input type="search" class="occ-find" id="occFind" placeholder="이름 찾기" aria-label="${DIR.in} 이름 찾기" autocomplete="off" enterkeyhint="search" maxlength="${MAX.name}" value="${esc(L.find)}" data-occ-find>` : ''}
        ${field('', `<input class="occ-in" type="text" id="occGiftName" maxlength="${MAX.name}" placeholder="이름" list="occPeople" autocomplete="off" aria-label="이름" value="${esc(L.gift?.name)}" data-occ-gift="name">${amountInput(`id="occGiftAmt" aria-label="${DIR.in}" data-occ-gift="amt"`, L.gift?.amt)}<button type="button" class="row-act" data-occ="gift-add">추가</button>`)}</div>
        <div data-occ-rows>${giftRows(L)}</div></section>`
      : `${field(lb(DIR.out, 'occOut'), `${money$(o.id, 'out', paid ? paid.amount : '', 'id="occOut"')}${quick('quick')}`)}${keep(o.id, 'out', paid ? won(paid.amount) : '')}${pastHtml(o.person_id, o.id)}
        ${hs.length ? `<h3 class="occ-gh">${esc(whoName(o, S.d.people))} 님과의 기록 <button type="button" class="row-act" data-occ="person" data-v="${o.person_id}">모두 ›</button></h3><div>${hs.slice(0, 4).map(histRow).join('')}</div>` : ''}`}
    ${phrasesHtml(o.kind)}
    <div class="occ-foot occ-left save-row"><button type="button" class="danger" data-occ="delete">삭제</button></div>`;
}
function personHtml(L) {
  const p = person(L.id);
  if (!p) return '';
  const t = today(), hs = history(p.id, S.d.occasions, S.d.money), nx = upcoming(S.d.occasions, t).next.filter(x => x.o.person_id === p.id);
  // 아직 이 사람에게 받은 돈을 적지 않은 내 경조사(새 것이 위) — 여기서 바로 받은 돈을 더한다.
  const mine = S.d.occasions.filter(o => o.whose === 'mine' && !S.d.money.some(m => m.occasion_id === o.id && m.person_id === p.id)).sort((a, b) => String(b.on_date || '').localeCompare(String(a.on_date || '')));
  return `<p class="occ-sub occ-sums" data-occ-live="sums">${live.sums(L)}</p>
    ${field(lb('이름', 'occPName'), ed(p.id, 'pname', p.name, `type="text" id="occPName" maxlength="${MAX.name}" autocomplete="off"`))}${keep(p.id, 'pname', p.name)}
    ${field(lb('관계', 'occRel'), ed(p.id, 'relation', p.relation, `type="text" id="occRel" maxlength="${MAX.relation}"`))}${keep(p.id, 'relation', p.relation)}
    ${nx.length ? `<h3 class="occ-gh">다가오는 것</h3><div class="occ-lst">${nx.map(x => rowHtml(x, t)).join('')}</div>` : ''}
    <h3 class="occ-gh">지난 기록 ${hs.length}</h3>
    ${mine.length ? field(lb(DIR.in, 'occInAt'), `<select class="occ-in" id="occInAt" data-occ-gift="at">${mine.map(o => `<option value="${o.id}"${L.gift?.at === o.id ? ' selected' : ''}>${esc([o.on_date && !o.yearly ? ym(o.on_date) : '', o.memo || `내 ${kindLabel(o.kind)}`].filter(Boolean).join(' '))}</option>`).join('')}</select>${amountInput(`id="occGiftAmt" aria-label="${DIR.in} 더하기" data-occ-gift="amt"`, L.gift?.amt)}<button type="button" class="row-act" data-occ="gift-add">추가</button>`) : ''}
    <div data-occ-rows>${recordRows(L)}</div>
    <div class="occ-foot occ-left save-row"><button type="button" class="danger" data-occ="delete">삭제</button></div>`;
}
const newpHtml = L => `${field(lb('이름', 'occNName'), `<input class="occ-in" type="text" id="occNName" maxlength="${MAX.name}" value="${esc(L.f.name)}" autocomplete="off" data-occ-bind="name">`)}
    ${field(lb('관계', 'occNRel'), `<input class="occ-in" type="text" id="occNRel" maxlength="${MAX.relation}" value="${esc(L.f.relation)}" autocomplete="off" data-occ-bind="relation">`)}
    <div class="occ-foot save-row"><button type="button" class="secondary" data-occ="cancel">취소</button><button type="button" class="primary" data-occ="save"${cleanField(L.f.name).text ? '' : ' disabled'}>저장</button></div>`;
// 새 경조사 '누구': 이름 일부만 쳐도 맞는 사람이 칸 아래에 뜨고(지난번 받은 돈·낸 돈과 함께), 고르면 그 이름으로 채운다. 칸을 떠나면 닫힌다.
const PICK_MAX = 5;
function picksHtml(f) {
  if (f.mine || f.picked === f.name) return '';
  const hits = matchPeople(S.d.people, f.name);
  return hits.length ? `<div class="occ-picks" role="group" aria-label="맞는 사람">${hits.slice(0, PICK_MAX).map(p => { const s = personSums(p.id, S.d.occasions, S.d.money); return `<button type="button" class="row-act occ-pick" data-occ="f-pick" data-v="${p.id}"><span class="occ-pick-nm">${esc(p.name)}${p.relation ? ` <i>${esc(p.relation)}</i>` : ''}</span><span>${['in', 'out'].filter(k => s[k]).map(k => `${DIR[k]} ${won(s[k])}`).join(' · ')}</span></button>`; }).join('')}${hits.length > PICK_MAX ? `<span class="occ-pick-more">외 ${hits.length - PICK_MAX}명</span>` : ''}</div>` : '';
}
function drawPicks(on) { const at = layerEl?.querySelector('[data-occ-picks]'), L = top(); if (at) at.innerHTML = on && L?.t === 'add' ? picksHtml(L.f) : ''; }
// 한 번만인 음력은 다음 날짜를 함께 저장해야 해서, 음력 계산을 못 하는 기기에서는 까닭을 보이고 저장을 막는다(model formOk).
const lunarText = f => { if (!lunarReady()) return f.yearly === false ? '이 기기는 음력을 해마다만 저장해요' : '이 기기는 음력 계산을 못 해요'; const a = lunarNext(today(), +f.lm, +f.ld); return a ? `다음 ${a.replace(/-/g, '. ')} (${weekday(a)})` : ''; };
function addHtml(L) {
  const f = L.f, funeral = f.kind === 'funeral', lunar = f.kind === 'birthday' && f.cal === 'lunar';
  const miss = k => f.miss.includes(k) && !(k === 'name' ? f.name : f[k]) ? '<span class="occ-miss">못 읽음</span>' : '';
  const match = f.mine ? null : S.d.people.find(x => x.name === f.name.trim());
  return `<textarea class="occ-paste" data-autogrow="6" rows="2" id="occPaste" maxlength="${MAX.paste}" placeholder="청첩장·부고 글 붙여 넣기" aria-label="청첩장·부고 글 붙여 넣기" data-occ-bind="raw">${esc(f.raw)}</textarea>
    <div class="occ-pline"><span class="occ-meta occ-grow" data-occ-note>${esc(f.note)}</span><button type="button" class="row-act" data-occ="fill"${f.raw.trim() ? '' : ' disabled'}>채우기</button></div>
    ${kindRow('f-kind', f.kind)}
    ${field(lb('누구', 'occName'), `${f.mine ? '' : `<input class="occ-in" type="text" id="occName" maxlength="${MAX.name}" value="${esc(f.name)}" autocomplete="off" data-occ-bind="name">${miss('name')}`}<div class="occ-chips occ-fit">${f.mine ? '' : (f.names.length > 1 ? f.names.map(n => chip('f-name', n, n, f.name === n)).join('') : '')}${chip('f-mine', '', '내 경조사', f.mine)}</div><div data-occ-picks></div>`, ' data-occ-who')}
    <div data-occ-past>${match ? pastHtml(match.id) : ''}</div>
    ${f.kind === 'birthday' ? field(lb('달력'), `<div class="occ-chips" role="group" aria-label="달력">${chip('f-cal', 'solar', '양력', f.cal === 'solar')}${chip('f-cal', 'lunar', '음력', f.cal === 'lunar')}</div>${check('data-occ-bind="yearly"', f.yearly !== false, lunar && f.yearly !== false && !lunarReady())}`) : ''}
    ${lunar ? field(lb('음력'), `<input class="occ-in occ-num" type="text" inputmode="numeric" maxlength="2" id="occLm" value="${esc(f.lm)}" aria-label="음력 월" data-occ-bind="lm"><span>월</span><input class="occ-in occ-num" type="text" inputmode="numeric" maxlength="2" id="occLd" value="${esc(f.ld)}" aria-label="음력 일" data-occ-bind="ld"><span>일</span><span class="occ-v occ-meta occ-right" data-occ-lunar>${esc(lunarText(f))}</span>`)
      : field(lb(funeral ? '발인' : '날짜', 'occDate'), `<input class="occ-in occ-date" type="date" id="occDate" value="${esc(f.date)}" data-occ-bind="date"><input class="occ-in occ-time" type="time" id="occTime" value="${esc(f.time)}" aria-label="시간" data-occ-bind="time">${miss('date')}`)}
    ${field(lb('장소', 'occFPlace'), `<input class="occ-in" type="text" id="occFPlace" maxlength="${MAX.place}" value="${esc(f.place)}" data-occ-bind="place">${miss('place')}`)}
    ${field(lb('내용', 'occFMemo'), `<input class="occ-in" type="text" id="occFMemo" maxlength="${MAX.memo}" value="${esc(f.memo)}" data-occ-bind="memo">`)}
    ${f.mine ? '' : field(lb(DIR.out, 'occFOut'), `${amountInput('id="occFOut" data-occ-bind="out"', f.out)}${quick('f-quick')}`)}
    ${S.cal ? field(lb('일정'), `<div class="occ-chips">${chip('f-tocal', '', '구글 일정에도 넣기', f.toCal)}</div>`) : ''}
    <div class="occ-foot save-row"><button type="button" class="secondary" data-occ="cancel">취소</button><button type="button" class="primary" data-occ="save"${formOk(f) ? '' : ' disabled'}>저장</button></div>`;
}
const LAYER = {occ: occHtml, person: personHtml, add: addHtml, newp: newpHtml};
const TITLE = {occ: '경조사', person: '사람', add: '새 경조사', newp: '새 사람'};
function ensureLayer() {
  if (layerEl?.isConnected) return layerEl;
  layerEl = document.createElement('section');
  layerEl.id = 'occasionLayer'; layerEl.className = 'occ-layer'; layerEl.hidden = true;
  layerEl.addEventListener('click', onClick); layerEl.addEventListener('input', onInput); layerEl.addEventListener('change', onChange); layerEl.addEventListener('keydown', onKey);
  bindHeadSort(layerEl, key => sortBy('gifts', key));
  layerEl.addEventListener('mousedown', event => { pressing = true; if (event.target.closest('[data-occ="f-pick"]')) event.preventDefault(); }, true); // 후보를 누르는 동안 이름 칸이 닫히지 않게
  layerEl.addEventListener('focusin', event => { if (event.target.id === 'occName') drawPicks(true); });
  layerEl.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.closest?.('[data-occ-who]')) drawPicks(false); endEdit(); drawWaiting(); if (waitingField && !inField()) layerLater(); }));
  document.body.append(layerEl);
  return layerEl;
}
// 다시 그린 뒤 초점을 돌려줄 자리(쓰던 칸·누른 단추). 쓰던 글은 S.typed·L.f·L.gift에 있어 다시 그려도 남는다.
function focusKey() {
  const a = document.activeElement;
  if (!layerEl?.contains(a)) return null;
  const d = a.dataset, q = a.id ? `#${a.id}` : d.occEdit ? `[data-occ-edit="${d.occEdit}"][data-id="${d.id}"]` : d.occ ? `[data-occ="${d.occ}"]${d.v ? `[data-v="${d.v}"]` : ''}` : 'occYearly' in d ? '[data-occ-yearly]' : d.occBind ? `[data-occ-bind="${d.occBind}"]` : d.headSort ? `[data-head-sort="${d.headSort}"]` : '';
  let at = null; try { at = [a.selectionStart, a.selectionEnd]; } catch { /* 글자 자리가 없는 칸 */ }
  return q && {q, at};
}
function refocus(root, focus) {
  const a = focus && root.querySelector(focus.q);
  if (!a) return;
  a.focus({preventScroll: true}); if (focus.at?.[0] != null) try { a.setSelectionRange(...focus.at); } catch { /* 글자 자리가 없는 칸 */ }
}
function renderLayer({keepScroll = true} = {}) {
  waitingField = false;
  const L = top(), el = ensureLayer();
  if (!L) { el.hidden = true; el.replaceChildren(); document.body.classList.remove('occ-layer-open'); return; }
  const body = el.querySelector('.occ-layer-body'), was = keepScroll && body ? body.scrollTop : L.scroll || 0, focus = keepScroll ? focusKey() : null;
  el.hidden = false; el.setAttribute('aria-label', TITLE[L.t]);
  document.body.classList.add('occ-layer-open');
  const named = L.t === 'occ' || L.t === 'person';
  el.innerHTML = `<header class="occ-layer-head"><button type="button" class="icon-btn occ-back" data-occ="back" aria-label="뒤로">‹</button><span class="occ-layer-title"${named ? ' role="heading" aria-level="2" data-occ-live="title"' : ''}>${named ? live.title(L) : TITLE[L.t]}</span><button type="button" class="icon-btn occ-close" data-occ="back" aria-label="닫기">✕</button></header>
    <div class="occ-layer-body"><div class="occ">${LAYER[L.t](L)}</div><datalist id="occPeople">${S.d.people.map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist></div>`;
  fitAll(el);
  refocus(el, focus);
  el.querySelector('.occ-layer-body').scrollTop = was;
}
const lost = L => (L.t === 'occ' && !occ(L.id)) || (L.t === 'person' && !person(L.id));
// 저장이 끝나 저절로 다시 그릴 때: 글을 쓰는 중(초점·한글 조합)이거나 단추를 누르고 있는 중(누른 단추가 바뀌면 그 누름이 사라진다)이면
// 겹은 그대로 두고 바뀌는 글자만 고친 뒤, 손을 떼거나 칸에서 나오면 그린다.
const typing = () => { const a = document.activeElement, d = layerEl?.contains(a) && a.dataset; return !!d && ((d.occEdit && S.typed.has(keyOf(d.id, d.occEdit))) || (d.occGift && d.occGift !== 'at' && !!a.value) || ('occFind' in d && !!a.value)); };
// leaving: Tab·자판 [다음]으로 칸에서 나오는 도중(브라우저가 초점을 아직 다음 칸에 놓기 전). 이때 다시 그리면 다음 칸이 사라져 초점을 잃으므로 놓은 뒤에 그린다.
let pressing = false, leaving = false, waitingDraw = false, waitingField = false;
function layerLater() {
  if (!top() || !(pressing || leaving || typing())) { waitingDraw = false; return renderLayer(); }
  waitingDraw = true;
  drawLive();
}
// 겹 전체를 그릴 수 없는 동안: 바뀌는 글자와, 손이 닿아 있지 않으면 줄들까지(되돌린 줄·더한 줄이 바로 맞는 자리에 보이게).
function drawLive() {
  for (const el of layerEl.querySelectorAll('[data-occ-live]')) el.innerHTML = live[el.dataset.occLive](top());
  if (!pressing && !leaving && !rowsBox()?.contains(document.activeElement)) drawRows();
}
const rowsBox = () => layerEl?.querySelector('[data-occ-rows]');
function drawRows() {
  const at = rowsBox(), L = top();
  if (!at || !L || lost(L)) return;
  const focus = at.contains(document.activeElement) ? focusKey() : null;
  at.innerHTML = ROWS[L.t](L);
  refocus(at, focus);
}
// 고치는 줄에서 나왔으면 읽는 글자로 되돌린다(고친 값은 change가 이미 보냈다). 단추를 누르는 중이면 손을 뗀 뒤에 그린다.
const moneyRow = id => layerEl?.querySelector(`[data-occ-money="${id}"]`);
function endEdit() {
  if (!S.editing || moneyRow(S.editing)?.contains(document.activeElement)) return;
  S.editing = '';
  if (pressing) waitingDraw = true; else drawRows();
}
// 금액을 누르면 그 줄만 칸으로. 앞서 고치던 줄이 정렬 자리로 옮겨 가도 누른 줄은 손 밑에 그대로 둔다.
function startEdit(id) {
  const y = moneyRow(id)?.getBoundingClientRect().top;
  S.editing = id; drawRows();
  if (waitingDraw) { waitingDraw = false; waitingField = true; } // 겹 전체는 이 칸에서 나온 뒤에 그린다(폰 자판이 닫히지 않게)
  const row = moneyRow(id), el = row?.querySelector('[data-occ-edit="amount"]');
  if (!el) return;
  if (y != null) layerEl.querySelector('.occ-layer-body').scrollTop += row.getBoundingClientRect().top - y;
  el.focus({preventScroll: true}); el.select();
}
const drawWaiting = () => { if (waitingDraw) layerLater(); };
const render = () => { while (top() && lost(top())) pop(); renderHome(); layerLater(); }; // 보던 줄이 다른 곳에서 지워졌으면 그 겹은 닫는다
// 칸에 초점이 있는 동안(쓰던 글이 없어도)은 날짜 고르기·다음 글을 방해하지 않게 겹을 다시 그리지 않고, 칸에서 나온 뒤에 그린다(고친 줄이 정렬 자리로 간다).
// 줄 끝 ✕도 칸으로 본다 — Tab으로 다음 줄에 넘어가는 길목이라, 거기서 줄이 옮겨 가면 이어 적던 자리를 잃는다.
const inField = () => { const a = document.activeElement; return !!layerEl?.contains(a) && a.matches('input:not([type="checkbox"]),textarea,select,[data-occ="money-del"]'); };
function renderSoft() {
  renderHome();
  if (top() && (leaving || inField())) { waitingField = true; drawLive(); return; }
  layerLater();
}
function push(L) {
  if (top()) top().scroll = layerEl.querySelector('.occ-layer-body')?.scrollTop || 0; // 뒤로 오면 보던 자리
  S.editing = '';
  const under = S.layers.length; // [앞으로]: 지워졌거나 아래 겹이 없으면(아래 것이 지워짐) 열지 않는다
  L.back = createBackLayer(`occasion-${under + 1}-${L.t}`, {onBack: () => { if (top() === L) pop({fromBack: true}); }, reopen: KEEP[L.t] ? () => lost(L) || S.layers.length !== under ? false : push(L) : null});
  S.layers.push(L); L.back.open(); renderLayer({keepScroll: false}); renderHome();
}
function pop({fromBack = false} = {}) {
  flush(); S.editing = '';
  const L = S.layers.pop();
  if (!L) return;
  if (L.f && !L.done) S.drafts[L.t] = written(L.f) ? L.f : null;
  L.back?.close({fromBack});
  renderLayer({keepScroll: false}); renderHome();
}
// 새로고침 제자리(NAV-새로고침제자리와 같은 길, 라우터 setPlace): 고른 보기(ov)·펼친 '지난 것'(of)·연 칸(occ = 아래부터 'o:경조사'·'p:사람', 둘까지)을 주소에 적는다.
// 적던 새 경조사·새 사람은 주소에 남기지 않는다. 읽지 못했거나 아직 열지 못한 자리(S.want)가 있으면 지우지 않는다.
const KEEP = {occ: 'o', person: 'p'};
function writePlace() {
  if (S.want || S.state !== 'ready') return;
  const open = S.layers.every(L => KEEP[L.t]) ? S.layers.slice(-2).map(L => `${KEEP[L.t]}:${L.id}`).join('.') : '';
  window.KPTURouter?.setPlace?.('occasions', {ov: S.view === 'up' ? null : S.view, of: S.showPast ? 'past' : null, occ: open || null});
}
function readPlace() {
  if (S.layers.length) return;
  const at = window.KPTURouter?.place?.('occasions') || {};
  if (['people', 'sum'].includes(at.ov)) S.view = at.ov;
  if (at.of === 'past') S.showPast = true;
  S.want = at.occ || '';
}
// 주소에 적힌 칸을 연다. 없으면 노트와 같은 말로 알린다(다른 것을 대신 열지 않는다). fresh = 방금 서버에서 읽은 뒤.
function openPlace(fresh) {
  if (!S.want || S.state !== 'ready' || window.KPTURouter?.current !== 'occasions') return;
  const list = S.want.split('.').map(x => [x[0], x.slice(2)]), has = ([k, id]) => (k === 'o' ? !!occ(id) : k === 'p' && !!person(id)), last = list.at(-1);
  if (S.layers.length || (!has(last) && fresh)) {
    S.want = ''; writePlace();
    if (!S.layers.length) notify(`${last[0] === 'p' ? '사람을' : '경조사를'} 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.`, {record: false});
    return;
  }
  if (!has(last)) return;
  S.want = '';
  for (const [k, id] of list.filter(has)) { if (k === 'o') openOccasion(id); else push({t: 'person', id, gift: giftDraft(id)}); }
}
const closeAll = () => { while (S.layers.length) pop(); };

// ── 저장 ──
const list = name => S.all[name];
const rowOf = (name, id) => list(name).find(x => x.id === id) || null;
const setRows = (name, rows, id) => { S.touched.add(id); S.all = {...S.all, [name]: rows}; S.d = visible(S.all); };
const put = (name, row) => setRows(name, [...list(name).filter(x => x.id !== row.id), row], row.id);
const swap = (name, id, change) => setRows(name, list(name).map(x => x.id === id ? {...x, ...change} : x), id);
const drop = (name, id) => setRows(name, list(name).filter(x => x.id !== id), id);
// 한 줄의 고치기는 차례로 보낸다(판 번호가 하나씩 오르므로).
function chain(id, fn) {
  const next = (S.chains.get(id) || Promise.resolve()).then(fn, fn);
  S.chains.set(id, next.catch(() => {}));
  return next;
}
async function stale() { if (S.loading) await S.loading; await load({fresh: true}); render(); notify('다른 곳에서 먼저 수정했어요. 새로 읽었어요.', {error: true}); }
// 화면에 바로 + 서버 뒤. 돌려줌 저장하지 못한 까닭('' = 됨 | 'failed' | 'stale').
async function patch(name, rid, change) {
  const id = real(rid), old = rowOf(name, id);
  if (!old) return 'failed';
  swap(name, id, change); renderSoft();
  const why = await chain(id, async () => {
    const at = real(id), base = rowOf(name, at);
    if (!base) return 'stale';
    try {
      const got = await editRow(name, base, change, S.rt);
      swap(name, at, {rev: got.rev, ...Object.fromEntries(Object.keys(change).filter(k => rowOf(name, at)?.[k] === change[k]).map(k => [k, got[k]]))}); renderSoft();
      return '';
    } catch (error) {
      if (error instanceof StaleError) return 'stale';
      const now = rowOf(name, at) || {};
      swap(name, at, Object.fromEntries(Object.keys(change).filter(k => now[k] === change[k]).map(k => [k, old[k]]))); render(); fail(error);
      return 'failed';
    }
  });
  if (why === 'stale') await stale();
  return why;
}
// 이름으로 사람을 찾고 없으면 만든다. 돌려줌 {row, made}.
async function personFor(name) {
  const found = S.d.people.find(p => p.name === name);
  if (found) return {row: found, made: false};
  const row = await addRow('people', {id: uid(), name}, S.rt);
  put('people', row);
  return {row, made: true};
}
const tied = (id, except) => S.all.occasions.some(o => o.person_id === id && o.id !== except) || S.all.money.some(m => m.person_id === id && m.occasion_id !== except);
// 되돌린 뒤 방금 만든 사람에게 아무 기록도 없으면 그 사람도 치운다.
async function dropMade(p) {
  const row = p?.made && !tied(p.row.id) && rowOf('people', p.row.id);
  if (!row || row.deleted_at) return;
  swap('people', row.id, {deleted_at: new Date().toISOString()});
  await chain(row.id, () => trashRow('people', rowOf('people', row.id), {}, S.rt)).then(got => swap('people', row.id, got), () => swap('people', row.id, {deleted_at: null}));
}
const eventOf = o => eventBody(o, S.d.people, today());
// 구글 일정에 넣고 번호를 이어 둔다. 돌려줌 true | false.
async function linkCalendar(id) {
  const o = occ(id), body = o && eventOf(o);
  if (!o || !body || !S.cal) return false;
  try {
    const made = await calendarAdd(body, S.rt);
    S.links[id] = made.link;
    if (await patch('occasions', id, {cal_id: made.cal_id, event_id: made.event_id})) { await calendarRemove(made, S.rt).catch(() => {}); return false; }
    return true;
  } catch (error) { console.error('occasion calendar', error?.name || 'Error'); return false; }
}
// 고친 뒤 이어 둔 일정도 옮긴다(제목·날짜·시간·장소). 못 옮겼으면 다음에 열 때 옛 일정에 맞추지 않고 한 번 더 옮긴다.
function moveCalendar(rid) {
  const id = real(rid);
  return chain(`cal:${id}`, async () => {
    const o = occ(id), body = o?.event_id && eventOf(o);
    if (!body) return false;
    try { await calendarMove(o, body, S.rt); S.unmoved.delete(id); return true; } catch (error) { S.unmoved.add(id); console.error('occasion calendar', error?.name || 'Error'); notify('구글 일정은 옮기지 못했어요', {error: true}); return false; }
  });
}
// 한 건의 값을 고치고 이어 둔 일정도 맞춘다. 돌려줌 저장하지 못한 까닭.
async function edit(id, change, {undo = false} = {}) {
  const o = occ(id);
  if (!o) return 'failed';
  const before = Object.fromEntries(Object.keys(change).map(k => [k, o[k]])), day = nextDate(o, today());
  const why = await patch('occasions', id, change);
  if (why || !occ(real(id))?.event_id) return why;
  if (await moveCalendar(id) && (undo || nextDate(occ(real(id)) || o, today()) !== day)) notify('구글 일정도 옮겼어요', {label: '날짜 바꿈', undo: async () => { if (await patch('occasions', id, before)) return false; await moveCalendar(id); renderLayer(); }});
  return '';
}
async function saveNew(L) {
  const f = L.f, rows = formRows(f, today());
  if (!rows && !(f.mine && formOk({...f, name: '나'}))) return;
  // 돈을 읽을 수 없는데 경조사만 저장하면 적은 금액이 말없이 버려진다: 저장 전에 멈추고 그 칸으로(한 건 화면의 금액 칸과 같은 말).
  if (!f.mine && String(f.out).trim() && amountOf(f.out) == null) { bad('금액을 확인해 주세요'); const el = layerEl.querySelector('#occFOut'); el?.focus({preventScroll: true}); el?.scrollIntoView({block: 'nearest'}); return; }
  const r = rows || formRows({...f, name: '나'}, today()), mine = !!f.mine, wantCal = f.toCal && S.cal, scope = scopeNow();
  L.done = true; pop();
  let p = null, o = null;
  try {
    p = mine ? null : await personFor(r.person.name);
    o = await addRow('occasions', {id: uid(), ...r.occasion, whose: mine ? 'mine' : 'theirs', person_id: p ? p.row.id : null}, S.rt);
    put('occasions', o);
    if (!mine && r.out != null) put('money', await addRow('money', {id: uid(), occasion_id: o.id, person_id: p.row.id, dir: 'out', amount: r.out}, S.rt));
  } catch (error) {
    // 저장 실패: 적은 것을 버리지 않고, 서버에 들어간 것은 화면에도 남긴다(다시 넣어 두 건이 되지 않게).
    console.error('occasion', error?.name || 'Error');
    if (o) { if (S.view === 'sum') S.view = 'up'; render(); notify('경조사는 저장했어요 · 금액은 저장하지 못했어요', {error: true}); return; }
    render(); notify('저장하지 못했어요', {error: true});
    if (scope !== scopeNow()) return;
    L.done = false;
    if (!S.layers.length) push(L); else S.drafts.add ||= f; // 쓰던 칸 그대로 다시 연다. 다른 칸을 보고 있으면 다음에 [＋ 새 경조사]를 열 때 잇는다
    return;
  }
  if (S.view === 'sum') S.view = 'up';
  render();
  const inCal = wantCal ? await linkCalendar(o.id) : false;
  const said = `${mine ? '내' : r.person.name} ${kindLabel(o.kind)} 저장${inCal ? ' · 일정에 넣음' : ''}${r.cut ? ' · 계좌번호는 뺌' : ''}`;
  notify(said, {label: said, note: wantCal && !inCal ? '구글 일정에는 넣지 못했어요' : '', undo: async () => { await removeOccasion(real(o.id), {quiet: true}); await dropMade(p); render(); }});
  if (window.matchMedia('(min-width: 1100px)').matches) openOccasion(o.id);
}
async function savePerson(L) {
  const c = cleanField(L.f.name), name = c.text.slice(0, MAX.name), relation = cleanField(L.f.relation).text.slice(0, MAX.relation);
  if (!name || L.busy) return;
  if (S.d.people.some(p => p.name === name)) { notify('같은 이름이 이미 있어요', {error: true}); return; }
  L.busy = true;
  try { put('people', await addRow('people', {id: uid(), name, relation}, S.rt)); } catch (error) { fail(error); return; } finally { L.busy = false; }
  L.done = true; if (top() === L) pop(); else render();
  const row = S.d.people.find(p => p.name === name);
  notify(`${name} 저장`, {label: `${name} 저장`, undo: async () => { await dropMade({row, made: true}); render(); }});
}
// 되살린 경조사의 구글 일정: 지울 때 이어 둔 일정 번호를 휴지통 줄에 그대로 남겨 두므로(일정은 지웠다), 번호가 있으면 일정이 있던 경조사다.
// 남아 있을지 모르는 옛 일정을 먼저 지우고(이미 없으면 그대로) 새로 만든다 — 둘이 되지 않게. 옛 일정을 못 지웠으면 그 일정에 이은 채 둔다. 돌려줌 일정이 있는지.
async function remake(id, {gone = false} = {}) {
  const o = occ(id);
  if (!o?.event_id) return false;
  if (S.cal && !gone && !await calendarRemove(o, S.rt).then(() => true, error => calendarGone(error))) return true;
  if (await linkCalendar(id)) return true;
  await patch('occasions', id, {cal_id: null, event_id: null});
  return false;
}
// 삭제 = 휴지통. 이어 둔 일정도 지우고, 되돌리거나 휴지통에서 되살리면 다시 만든다.
async function removeOccasion(id, {quiet = false} = {}) {
  if (top()?.t === 'occ' && top().id === id) pop();
  const o = occ(id);
  if (!o) return;
  const linked = !!o.event_id, name = `${whoName(o, S.d.people)} ${kindLabel(o.kind)}`;
  swap('occasions', id, {deleted_at: new Date().toISOString()}); render();
  try {
    swap('occasions', id, await chain(id, () => trashRow('occasions', rowOf('occasions', id), {}, S.rt)));
  } catch (error) {
    swap('occasions', id, {deleted_at: null}); render();
    if (error instanceof StaleError) await stale(); else fail(error);
    return;
  }
  // 구글 일정을 지우지 못했으면 지웠다고 하지 않는다. 되돌릴 때도 남아 있는 그 일정에 다시 잇는다(둘이 되지 않게).
  const gone = linked && await calendarRemove(o, S.rt).then(() => true, error => calendarGone(error));
  if (quiet && (gone || !linked)) return;
  if (quiet) { notify('구글 일정은 삭제하지 못했어요', {error: true}); return; }
  const said = `${name} 삭제${gone ? ' · 구글 일정도 삭제' : ''}`;
  notify(said, {deleted: true, label: said, note: linked && !gone ? '구글 일정은 삭제하지 못했어요' : '', undo: async () => {
    if (!await restore('occasions', id)) return false;
    if (gone) await remake(id, {gone});
  }});
}
// 사람 삭제: 그 사람 한 줄만 휴지통으로 보낸다(한 번의 저장). 이어진 경조사·돈은 서버에 그대로 있고 화면에서만 함께 빠졌다가, 꺼내면 함께 돌아온다.
async function removePerson(id) {
  while (top() && (top().id === id || occ(top().id)?.person_id === id)) pop();
  const p = person(id);
  if (!p) return;
  const with_ = tiedTo(id, S.all), linked = S.d.occasions.filter(o => o.person_id === id && o.event_id);
  swap('people', id, {deleted_at: new Date().toISOString()}); render();
  try { swap('people', id, await chain(id, () => trashRow('people', rowOf('people', id), {}, S.rt))); }
  catch (error) { swap('people', id, {deleted_at: null}); render(); if (error instanceof StaleError) await stale(); else fail(error); return; }
  render();
  // 이어 둔 구글 일정은 함께 지운다. 일정 번호는 남겨 두어 되살릴 때 다시 만든다(remake).
  const done = await Promise.all(linked.map(o => calendarRemove(o, S.rt).then(() => true, error => calendarGone(error))));
  const n = done.filter(Boolean).length, said = `${p.name} 삭제${with_ ? ` · ${with_}도 함께` : ''}${n ? ' · 구글 일정도 삭제' : ''}`;
  notify(said, {deleted: true, label: said, note: n < linked.length ? '구글 일정은 삭제하지 못했어요' : '', undo: async () => {
    if (!await restore('people', id)) return false;
    for (const [i, o] of linked.entries()) if (done[i]) await remake(o.id, {gone: true});
    renderLayer();
  }});
}
// 휴지통에서 꺼내기. 돌려줌 됐는지.
async function restore(name, id) {
  if (!rowOf(name, id)?.deleted_at) return false;
  try { swap(name, id, await chain(id, () => restoreRow(name, rowOf(name, id), S.rt))); render(); return true; }
  catch (error) { if (error instanceof StaleError) await stale(); return false; }
}
// 휴지통에서 되살린 뒤: 일정이 있던 경조사(사람이면 그 사람의 것 모두)는 구글 일정도 다시 만들고 함께 알린다.
async function backInCalendar(ok, it, name, id) {
  if (!ok) { notify('되살리지 못했어요', {error: true}); return; }
  const tied = S.d.occasions.filter(o => o.event_id && (name === 'people' ? o.person_id === id : o.id === id));
  let n = 0; for (const o of tied) if (await remake(o.id)) n++;
  if (tied.length) renderLayer();
  notify(`되살렸어요: ${it.title}${n ? ' · 일정에 넣음' : ''}`, {note: n < tied.length ? '구글 일정에는 넣지 못했어요' : ''});
}
async function trashAct(button) {
  const [name, id] = (button.dataset.trRestore || button.dataset.trPurge).split(':'), it = trashRows(S.all).find(x => x.name === name && x.row.id === id);
  if (!it) return;
  if (button.dataset.trRestore) { button.disabled = true; const ok = await restore(name, id); if (!ok) render(); await backInCalendar(ok, it, name, id); return; }
  if (!await askConfirm(button, {text: `'${it.title}' 영구 삭제할까요? 되돌릴 수 없어요`, ok: '영구 삭제', danger: true})) return;
  try {
    // 사람은 이어진 줄이 남아 있으면 서버가 지우지 않는다: 돈 → 경조사 → 사람 차례. 중간에 끊겨도 그 사람은 휴지통에 남아 다시 할 수 있다.
    if (name === 'people') {
      for (const m of S.all.money.filter(m => m.person_id === id)) { await dropMoney(m.id, S.rt); drop('money', m.id); }
      for (const o of S.all.occasions.filter(o => o.person_id === id)) { if (!o.deleted_at) swap('occasions', o.id, await trashRow('occasions', o, {}, S.rt)); await purgeRow('occasions', o.id, S.rt); drop('occasions', o.id); }
    }
    await purgeRow(name, id, S.rt); drop(name, id);
    if (name === 'occasions') for (const m of S.all.money.filter(m => m.occasion_id === id)) drop('money', m.id);
    render(); notify('영구 삭제했어요', {record: false});
  } catch (error) { console.error('occasion', error?.name || 'Error'); render(); notify('영구 삭제하지 못했어요', {error: true}); }
}
// 이은 사람·누구 것을 바꾼다: 같은 내용의 새 줄 → 낸 돈 → 옛 줄 지우기. 하나라도 안 되면 새 줄을 치우고 그대로 둔다. 돌려줌 저장하지 못한 까닭.
async function reown(rid, who) {
  const id = real(rid);
  let error = null;
  await chain(id, async () => {
    const o = rowOf('occasions', id), paid = outOf(o, S.all.money), nu = uid();
    let made = null, pay = null;
    try {
      made = await addRow('occasions', {id: nu, ...who, kind: o.kind, on_date: o.on_date, at_time: timeText(o.at_time) || null, yearly: o.yearly, lunar_month: o.lunar_month, lunar_day: o.lunar_day, place: o.place, memo: o.memo, alerts: o.alerts || [], cal_id: o.cal_id, event_id: o.event_id}, S.rt);
      if (paid) pay = await addRow('money', {id: uid(), occasion_id: nu, person_id: who.person_id, dir: 'out', amount: paid.amount}, S.rt);
      await trashRow('occasions', o, {cal_id: null, event_id: null}, S.rt);
    } catch (e) {
      error = e;
      if (made) await trashRow('occasions', made, {cal_id: null, event_id: null}, S.rt).then(() => purgeRow('occasions', nu, S.rt)).catch(() => {});
      return;
    }
    await purgeRow('occasions', id, S.rt).catch(() => {}); // 못 지웠으면 서버 휴지통에 남을 뿐이다
    S.moved.set(id, nu); S.links[nu] = S.links[id];
    if (S.unmoved.delete(id)) S.unmoved.add(nu);
    S.chains.set(nu, S.chains.get(id));
    for (const map of [S.typed, S.bad]) for (const [k, v] of [...map]) if (k.startsWith(`${id}:`)) { map.delete(k); map.set(k.replace(id, nu), v); }
    for (const L of S.layers) if (L.id === id) { L.id = nu; L.asTheirs = false; }
    if (paid) drop('money', paid.id);
    const now = rowOf('occasions', id); // 보내는 사이 화면에서 더 고친 값은 이어지는 저장이 새 줄로 보낸다
    drop('occasions', id); put('occasions', {...now, ...who, id: nu, rev: made.rev, created_at: made.created_at}); if (pay) put('money', pay);
  });
  if (error instanceof StaleError) { await stale(); return 'stale'; }
  if (error) { render(); fail(error); return 'failed'; }
  render(); void moveCalendar(id);
  return '';
}
// 돈 한 줄 지우기(받은 돈·낸 돈). 되돌리기는 같은 줄을 다시 넣는다.
async function removeMoney(id) {
  const g = rowOf('money', id), o = g && occ(g.occasion_id);
  if (!g || !o) return;
  drop('money', id); render();
  try { await chain(id, () => dropMoney(id, S.rt)); } catch (error) { put('money', g); render(); fail(error); return; }
  const said = `${person(g.person_id)?.name || ''} ${DIR[g.dir]} 삭제`;
  notify(said, {deleted: true, label: said, undo: async () => { put('money', await addRow('money', {id: g.id, occasion_id: real(g.occasion_id), person_id: g.person_id, dir: g.dir, amount: g.amount}, S.rt)); render(); }});
}
// 받은 돈 더하기: 한 사람은 한 경조사에 한 줄. 이미 적은 사람이면 그 줄의 금액을 바꾸고 알린다(두 번 세지 않게).
async function addGift(L) {
  const g = L.gift, onPerson = L.t === 'person', name = onPerson ? person(L.id)?.name : cleanField(g.name).text.slice(0, MAX.name), amount = amountOf(g.amt);
  const at = onPerson ? layerEl.querySelector('#occInAt')?.value : L.id;
  if (!name || amount == null) { notify(onPerson ? '금액을 확인해 주세요' : '이름과 금액을 적어 주세요', {error: true}); return; }
  if (L.busy || !occ(at)) return;
  L.busy = true;
  try {
    const p = onPerson ? {row: person(L.id)} : await personFor(name), had = S.d.money.find(m => m.occasion_id === at && m.dir === 'in' && m.person_id === p.row.id);
    if (had) {
      if (had.amount !== amount) {
        if (await patch('money', had.id, {amount})) return;
        notify(`${name} ${DIR.in} ${won(had.amount)} → ${won(amount)}`, {label: `${name} ${DIR.in} 수정`, undo: async () => !await patch('money', had.id, {amount: had.amount})});
      }
    } else put('money', await addRow('money', {id: uid(), occasion_id: real(at), person_id: p.row.id, dir: 'in', amount}, S.rt));
    g.name = g.amt = ''; g.at = '';
    // 다 적은 칸은 비워야 '글을 쓰는 중'으로 보지 않고 새 줄을 바로 그린다. 더한 사람이 찾는 이름이 아니면 찾기를 비워 새 줄이 보이게 한다.
    if (top() === L) for (const el of layerEl.querySelectorAll('#occGiftName,#occGiftAmt')) el.value = '';
    if (L.find && !compileFind(L.find).test(name)) L.find = '';
    render();
    if (top() === L && !onPerson) layerEl.querySelector('#occGiftName')?.focus({preventScroll: true});
  } catch (error) { render(); fail(error); } // 적은 이름·금액은 칸에 남는다
  finally { L.busy = false; }
}

// ── 칸 하나 저장 ── 돌려줌 저장하지 못한 까닭('' = 됨·바뀐 것 없음)
const setField = (id, key, value) => { const el = layerEl?.querySelector(`[data-occ-edit="${key}"][data-id="${id}"]`); if (el) el.value = value; };
const bad = text => { notify(text, {error: true}); return 'invalid'; };
function tidy(id, key, value, max) {
  const c = cleanField(value), v = c.text.slice(0, max);
  if (c.cut) { setField(id, key, v); notify('계좌번호는 빼고 저장했어요'); }
  return v;
}
async function saveText(name, id, key, value) {
  const row = rowOf(name, id), v = tidy(id, key, value, MAX[key]);
  if (v === row[key]) return '';
  return name === 'occasions' && key === 'place' ? edit(id, {place: v}) : patch(name, id, {[key]: v});
}
async function rename(id, v) {
  if (S.d.people.some(p => p.name === v && p.id !== id)) return bad('같은 이름이 이미 있어요');
  const why = await patch('people', id, {name: v});
  if (!why) for (const o of S.d.occasions.filter(x => x.person_id === id && x.event_id)) await moveCalendar(o.id); // 일정 제목의 이름도
  return why;
}
async function saveWho(id, value) {
  const o = occ(id), now = o.whose === 'mine' ? '' : whoName(o, S.d.people), v = tidy(id, 'name', value, MAX.name);
  if (!v) { setField(id, 'name', now); return ''; }
  if (v === now) return '';
  if (now && !S.d.people.some(p => p.name === v) && !tied(o.person_id, id)) return rename(o.person_id, v);
  const p = await personFor(v), back = {whose: o.whose, person_id: o.person_id};
  const why = await reown(id, {whose: 'theirs', person_id: p.row.id});
  if (!why) notify(`이 경조사만 바꿈: ${now || '내 경조사'} → ${v}`, {label: '누구 바꿈', undo: async () => { if (await reown(id, back)) return false; await dropMade(p); render(); }});
  return why;
}
async function saveGiver(id, value) {
  const g = rowOf('money', id), now = person(g.person_id)?.name || '', v = tidy(id, 'gname', value, MAX.name);
  if (!v) { setField(id, 'gname', now); return ''; }
  if (v === now) return '';
  const to = S.d.people.find(p => p.name === v);
  if (to && S.d.money.some(m => m.occasion_id === g.occasion_id && m.dir === 'in' && m.person_id === to.id)) return bad('이미 적은 사람이에요');
  if (!to && !tied(g.person_id, g.occasion_id)) return rename(g.person_id, v);
  // 새 줄을 넣고 옛 줄을 지운다. 지우지 못하면 새 줄을 치운다(두 번 세지 않게).
  const move = async (from, who) => chain(from.id, async () => {
    const amount = rowOf('money', from.id)?.amount ?? from.amount, row = await addRow('money', {id: uid(), occasion_id: from.occasion_id, person_id: who, dir: 'in', amount}, S.rt);
    try { await dropMoney(from.id, S.rt); } catch (error) { await dropMoney(row.id, S.rt).catch(() => {}); throw error; }
    drop('money', from.id); put('money', row); S.moved.set(from.id, row.id); follow(from.id, row.id); render();
    return row;
  });
  const p = await personFor(v), row = await move(g, p.row.id);
  notify(`${DIR.in} 준 사람: ${now} → ${v}`, {label: '준 사람 바꿈', undo: async () => { await move(row, g.person_id); await dropMade(p); render(); }});
  return '';
}
// 줄이 새 번호로 옮겨졌다: 그 줄에서 이어 쓰던 칸(금액)이 새 줄에 저장되게 한다.
function follow(from, to) {
  for (const map of [S.typed, S.bad]) for (const [k, v] of [...map]) if (k.startsWith(`${from}:`)) { map.delete(k); map.set(k.replace(from, to), v); }
  if (S.editing === from) S.editing = to;
  const row = moneyRow(from); if (row) { row.dataset.occMoney = to; for (const el of row.querySelectorAll(`[data-id="${from}"]`)) el.dataset.id = to; for (const el of row.querySelectorAll(`[data-v="${from}"]`)) el.dataset.v = to; }
}
async function saveOut(id, value) {
  const o = occ(id), amount = amountOf(value), cur = outOf(o, S.d.money);
  if (String(value).trim() && amount == null) return bad('금액을 확인해 주세요');
  if (cur && amount == null) { await removeMoney(cur.id); return ''; }
  if (cur) return amount === cur.amount ? '' : patch('money', cur.id, {amount});
  if (amount == null) return '';
  const row = {id: uid(), occasion_id: o.id, person_id: o.person_id, dir: 'out', amount};
  put('money', {...row, rev: 1, created_at: new Date().toISOString()}); renderSoft();
  try { const got = await chain(row.id, () => addRow('money', row, S.rt)); swap('money', row.id, {rev: got.rev, created_at: got.created_at}); return ''; } catch (error) { drop('money', row.id); throw error; }
}
const SAVE = {
  place: (id, v) => saveText('occasions', id, 'place', v), memo: (id, v) => saveText('occasions', id, 'memo', v), relation: (id, v) => saveText('people', id, 'relation', v),
  name: saveWho, gname: saveGiver, out: saveOut,
  pname: (id, value) => { const v = tidy(id, 'pname', value, MAX.name), now = person(id).name; if (!v) { setField(id, 'pname', now); return ''; } return v === now ? '' : rename(id, v); },
  amount: (id, value) => { const g = rowOf('money', id), amount = amountOf(value); return amount == null ? bad('금액을 확인해 주세요') : amount === g.amount ? '' : patch('money', id, {amount}); },
  on_date: (id, v) => { const o = occ(id); if (!isDay(v)) { setField(id, 'on_date', o.on_date || ''); return ''; } return v === o.on_date ? '' : edit(id, {on_date: v}, {undo: true}); },
  at_time: (id, v) => { const o = occ(id), t = v ? v.slice(0, 5) : null; return (t || '') === timeText(o.at_time) ? '' : edit(id, {at_time: t}, {undo: true}); },
  lm: (id, v) => saveLunar(id, 'lunar_month', v, 12), ld: (id, v) => saveLunar(id, 'lunar_day', v, 30),
};
function saveLunar(id, col, value, max) {
  const o = occ(id), n = +value;
  if (!(Number.isInteger(n) && n >= 1 && n <= max)) return bad('음력 월·일을 확인해 주세요');
  if (n === o[col]) return '';
  if (!o.yearly && !lunarReady()) return bad('이 기기는 음력 계산을 못 해요');
  const next = {...o, [col]: n};
  return edit(id, {[col]: n, ...(o.yearly ? {} : {on_date: lunarNext(today(), next.lunar_month, next.lunar_day) || o.on_date})});
}
const holds = {place: 'occasions', memo: 'occasions', name: 'occasions', out: 'occasions', on_date: 'occasions', at_time: 'occasions', lm: 'occasions', ld: 'occasions', relation: 'people', pname: 'people', gname: 'money', amount: 'money'};
const saving = new Map();
// 쓰던 칸 하나를 저장한다. 못 하면 글을 칸에 되돌려 놓고 까닭을 붙인다.
async function commit(k) {
  const value = S.typed.get(k), i = k.indexOf(':'), id = real(k.slice(0, i)), key = k.slice(i + 1);
  if (value === undefined || saving.get(k) === value) { if (value !== undefined) S.typed.delete(k); return; }
  if (!rowOf(holds[key], id) || rowOf(holds[key], id).deleted_at) { S.typed.delete(k); S.bad.delete(k); return; }
  saving.set(k, value); S.typed.delete(k);
  if (S.bad.delete(k)) layerLater();
  let why;
  try { why = await SAVE[key](id, value); } catch (error) { why = 'failed'; render(); fail(error); } finally { saving.delete(k); }
  const now = keyOf(real(id), key);
  if (why && !S.typed.has(now)) { S.typed.set(now, value); S.bad.set(now, why); layerLater(); }
}
// 겹을 닫거나 화면·앱을 떠날 때: 아직 보내지 않은 칸을 저장한다(못 저장한 것은 사람이 정할 때까지 그대로 둔다).
const flush = () => { for (const k of [...S.typed.keys()]) if (!S.bad.has(k)) void commit(k); };

function setKind(o, kind) {
  if (kind === o.kind) return;
  if (kind === 'birthday') return void edit(o.id, {kind, yearly: true});
  const on_date = o.on_date || nextDate(o, today());
  if (!on_date) return notify('이 기기는 음력 계산을 못 해요', {error: true});
  void edit(o.id, {kind, ...(o.kind === 'birthday' ? {yearly: false, lunar_month: null, lunar_day: null, on_date} : {})});
}
function setCal(o, cal) {
  if ((cal === 'lunar') === !!o.lunar_month) return;
  const lu = cal === 'lunar' ? lunarOf(o.on_date) : null, on_date = o.on_date || nextDate(o, today());
  if (cal === 'lunar' ? !lu : !on_date) return notify('이 기기는 음력 계산을 못 해요', {error: true});
  void edit(o.id, cal === 'lunar' ? {lunar_month: lu.m, lunar_day: lu.d} : {lunar_month: null, lunar_day: null, on_date});
}
// 해마다 끄기 = 이번 한 번만: 음력은 다음에 오는 그 날짜를 함께 적어 둔다.
const setYearly = (o, on) => edit(o.id, on || !o.lunar_month ? {yearly: on} : {yearly: false, on_date: lunarNext(today(), o.lunar_month, o.lunar_day)});
async function toggleMine(L, o) {
  if (o.whose === 'mine') {
    if (giftsOf(o, S.d.money).length) return notify(`${DIR.in}을 먼저 삭제해 주세요`, {error: true});
    L.asTheirs = !L.asTheirs; renderLayer(); layerEl.querySelector('#occWho')?.focus({preventScroll: true}); return;
  }
  if (outOf(o, S.d.money)) return notify(`${DIR.out}을 먼저 비워 주세요`, {error: true});
  const back = {whose: 'theirs', person_id: o.person_id};
  if (!await reown(o.id, {whose: 'mine', person_id: null})) notify('내 경조사로 바꿨어요', {label: '누구 바꿈', undo: async () => !await reown(o.id, back)});
}
// 한 건을 열 때: 이어 둔 일정을 읽어 다르면 일정에 맞춘다(일정이 원본). 일정이 지워졌으면 이음을 푼다.
// 보내던 고침이 끝난 뒤에 읽고, 읽는 사이 여기서 고친 것은 옛 일정으로 덮지 않는다.
async function syncCalendar(id) {
  if (!occ(id)?.event_id || !S.cal) return;
  await Promise.allSettled([S.chains.get(id), S.chains.get(`cal:${id}`)]);
  if (S.unmoved.has(id) && !await moveCalendar(id)) return;
  const o = occ(id);
  if (!o?.event_id) return;
  const ev = await calendarRead(o, S.rt), now = occ(id);
  if (ev === undefined || !now || now.event_id !== o.event_id) return;
  const paintLine = () => { if (top()?.t === 'occ' && top().id === id) { const at = layerEl.querySelector('[data-occ-cal]'); if (at) at.innerHTML = calLine(occ(id)); } };
  if (ev === null) { if (!await patch('occasions', id, {cal_id: null, event_id: null})) paintLine(); return; }
  if (ev.htmlLink && /^https:\/\//.test(ev.htmlLink)) { S.links[id] = ev.htmlLink; paintLine(); }
  if (['on_date', 'at_time', 'place', 'yearly', 'kind'].some(k => now[k] !== o[k]) || ['on_date', 'at_time', 'place'].some(k => S.typed.has(keyOf(id, k)))) return;
  const diff = eventDiff(now, ev);
  if (diff && !await patch('occasions', id, diff)) { notify('구글 일정에 맞췄어요'); if (top()?.t === 'occ' && top().id === id) renderLayer(); }
}
const giftDraft = id => { if (!S.gifts.has(id)) S.gifts.set(id, {name: '', amt: '', at: ''}); return S.gifts.get(id); };
function openOccasion(id) {
  if (!occ(id)) return;
  if (top()?.t === 'occ') pop();
  push({t: 'occ', id, gift: giftDraft(id)});
  void syncCalendar(id);
}

// ── 동작 ──
function syncSave() { const L = top(), b = layerEl?.querySelector('[data-occ="save"]'); if (L?.t === 'newp' && b) b.disabled = !cleanField(L.f.name).text; if (L?.t === 'add' && b) b.disabled = !formOk(L.f.mine ? {...L.f, name: '나'} : L.f); }
function onInput(event) {
  const L = top(), t = event.target, d = t.dataset || {}, key = d.occBind;
  if (d.occEdit) {
    S.typed.set(keyOf(d.id, d.occEdit), t.value);
    if (d.occEdit === 'lm' || d.occEdit === 'ld') { const o = occ(d.id), at = layerEl.querySelector('[data-occ-lunar]'); if (o && at) at.textContent = lunarText({lm: shown(o.id, 'lm', o.lunar_month), ld: shown(o.id, 'ld', o.lunar_day)}); }
    return;
  }
  if ('occFind' in d && L) {
    L.find = t.value; drawRows();
    const box = layerEl.querySelector('.occ-layer-body'), up = layerEl.querySelector('.occ-gifts').getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (up < 0) box.scrollTop += up; // 내려 보던 중이면 찾은 첫 줄이 보이게
    return;
  }
  if (d.occGift && L?.gift) { L.gift[d.occGift] = t.value; return; }
  if (!key || !L?.f) return;
  L.f[key] = t.type === 'checkbox' ? t.checked : t.value;
  if (key === 'raw') { const b = layerEl.querySelector('[data-occ="fill"]'); if (b) b.disabled = !L.f.raw.trim(); return; }
  if (key === 'name') { const m = S.d.people.find(x => x.name === L.f.name.trim()), at = layerEl.querySelector('[data-occ-past]'); if (at) at.innerHTML = m ? pastHtml(m.id) : ''; drawPicks(true); }
  if (key === 'lm' || key === 'ld' || key === 'yearly') { const at = layerEl.querySelector('[data-occ-lunar]'); if (at) at.textContent = lunarText(L.f); }
  syncSave();
}
function onChange(event) {
  const t = event.target, d = t.dataset || {};
  if (d.occEdit) { const k = keyOf(d.id, d.occEdit); S.typed.set(k, t.value); leaving = document.activeElement !== t; void commit(k); leaving = false; return; }
  if ('occYearly' in d) { const o = occ(top()?.id); if (o) void setYearly(o, t.checked); }
}
function onKey(event) {
  const t = event.target;
  if (event.isComposing) return;
  const row = t.closest?.('[data-occ-money]');
  // 고치는 줄: Esc = 그만두기(저장하지 않음), Enter = 저장하고 읽는 글자로. 초점은 그 금액에 남는다.
  if (row && row.dataset.occMoney === S.editing && t.matches('input') && (event.key === 'Escape' || event.key === 'Enter')) {
    event.preventDefault();
    if (event.key === 'Escape') { t.value = t.defaultValue; for (const k of ['amount', 'gname']) { S.typed.delete(keyOf(S.editing, k)); S.bad.delete(keyOf(S.editing, k)); } }
    const id = S.editing; t.blur(); endEdit(); moneyRow(real(id))?.querySelector('.occ-read-amt')?.focus({preventScroll: true});
    return;
  }
  if (t.id === 'occFind' && (event.key === 'Enter' || (event.key === 'Escape' && t.value))) {
    event.preventDefault();
    if (event.key === 'Enter') t.blur(); else { t.value = ''; top().find = ''; drawRows(); }
    return;
  }
  const picks = [...(layerEl?.querySelectorAll('[data-occ-picks] button') || [])];
  if (picks.length && t.closest?.('[data-occ-who]')) {
    if (event.key === 'Escape') { event.preventDefault(); layerEl.querySelector('#occName').focus({preventScroll: true}); drawPicks(false); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); const i = picks.indexOf(t) + (event.key === 'ArrowDown' ? 1 : -1); (picks[Math.min(i, picks.length - 1)] || layerEl.querySelector('#occName')).focus({preventScroll: true}); return; }
  }
  if ((event.key === 'Enter' || event.key === ' ') && t.matches?.('[role="button"][data-occ]')) { event.preventDefault(); t.click(); return; }
  if (event.key === 'Enter' && !event.isComposing && t.matches?.('input[data-occ-edit]')) { event.preventDefault(); t.blur(); return; }
  if (event.key === 'Enter' && !event.isComposing && top()?.t === 'newp' && t.matches?.('input')) { event.preventDefault(); void savePerson(top()); return; }
  if (event.key === 'Enter' && !event.isComposing && (t.id === 'occGiftAmt' || t.id === 'occGiftName')) { event.preventDefault(); layerEl.querySelector('[data-occ="gift-add"]')?.click(); }
}
const copy = async text => { try { await navigator.clipboard.writeText(text); notify('복사했어요'); } catch { notify('복사하지 못했어요', {error: true}); } };
async function onClick(event) {
  if (event.target.closest('[data-occ-link]')) { if (!S.links[top()?.id]) event.preventDefault(); return; }
  const tr = event.target.closest('[data-tr-restore],[data-tr-purge]');
  if (tr) { if (!tr.disabled) void trashAct(tr); return; }
  const b = event.target.closest('[data-occ]');
  if (!b || b.disabled) return;
  const a = b.dataset.occ, v = b.dataset.v, fromList = !!S.box?.contains(b);
  const L = top();
  switch (a) {
    case 'retry': S.state = 'idle'; renderHome(); await load(); render(); openPlace(true); return;
    case 'back': pop(); return;
    case 'cancel': if (L) L.done = true; pop(); return;
    case 'view': S.view = v; if (v === 'sum' && S.find) { S.find = ''; refreshScreenFind(); } renderHome(); return;
    case 'past': S.showPast = !S.showPast; renderHome(); return;
    case 'trash': S.showTrash = !S.showTrash; renderHome(); return;
    case 'year': S.year += +v; renderHome(); return;
    case 'add': if (L?.t === 'add') return; { closeAll(); const f = S.drafts.add || {...newForm(), mine: false, toCal: S.cal}; S.drafts.add = null; push({t: 'add', f}); } layerEl.querySelector('#occPaste')?.focus({preventScroll: true}); return;
    case 'add-person': if (L?.t === 'newp') return; closeAll(); push({t: 'newp', f: S.drafts.newp || {name: '', relation: ''}}); S.drafts.newp = null; layerEl.querySelector('#occNName')?.focus({preventScroll: true}); return;
    case 'open': if (fromList) closeAll(); openOccasion(v); return;
    case 'person': if (!person(v)) return; if (fromList) closeAll(); else if (L && L.t !== 'occ') pop(); push({t: 'person', id: v, gift: giftDraft(v)}); return;
    case 'delete': if (L?.t === 'occ') void removeOccasion(L.id); else if (L?.t === 'person') void removePerson(L.id); return;
    case 'keep-save': void commit(v); return;
    case 'keep-drop': S.typed.delete(v); S.bad.delete(v); renderLayer(); return;
    case 'copy': if (L?.t === 'occ') void copy((PHRASES[occ(L.id)?.kind] || PHRASES.other)[+v] || ''); return;
    case 'cal-add': if (L?.t === 'occ') { b.disabled = true; const ok = await linkCalendar(L.id); notify(ok ? '구글 일정에 넣었어요' : '구글 일정에 넣지 못했어요', {error: !ok}); renderLayer(); } return;
    case 'quick': { const el = layerEl.querySelector('#occOut'), o = L?.t === 'occ' ? occ(L.id) : null; if (el && o) { el.value = v; const k = keyOf(o.id, 'out'); S.typed.set(k, v); void commit(k); } return; }
    case 'gift-add': if (L?.gift) void addGift(L); return;
    case 'money-edit': startEdit(v); return;
    case 'money-del': void removeMoney(v); return;
    case 'kind': case 'cal': case 'mine': { const o = L?.t === 'occ' ? occ(L.id) : null; if (!o) return; if (a === 'kind') setKind(o, v); else if (a === 'cal') setCal(o, v); else void toggleMine(L, o); return; }
    case 'save': if (L?.t === 'add') void saveNew(L); else if (L?.t === 'newp') void savePerson(L); return;
    default: break;
  }
  if (L?.t !== 'add') return;
  const f = L.f;
  switch (a) {
    case 'fill': { const r = readPaste(f.raw, today()); L.f = {...applyFill(f, r, pasteNote(r)), mine: false, toCal: f.toCal}; L.f.picked = L.f.name; break; }
    case 'f-kind': f.kind = v; if (v !== 'birthday') f.cal = 'solar'; break;
    case 'f-name': f.name = f.picked = v; break;
    case 'f-pick': f.name = f.picked = person(v)?.name || f.name; document.activeElement?.blur?.(); break;
    case 'f-mine': f.mine = !f.mine; break;
    case 'f-cal': f.cal = v; break;
    case 'f-tocal': f.toCal = !f.toCal; break;
    case 'f-quick': f.out = v; break;
    default: return;
  }
  renderLayer();
}
// 줄 메뉴(꾹 누르기·우클릭): [삭제] 한 갈래 — 한 건 화면 아래 [삭제]와 같은 일.
function openMenu(row, at) {
  const id = row.dataset.v, o = occ(id), p = row.dataset.occRow === 'person' ? person(id) : null;
  if (!o && !p) return;
  openRowMenu(row, {key: `occasion:${id}`, label: p ? p.name : `${whoName(o, S.d.people)} ${kindLabel(o.kind)}`, at, row, items: [{id: 'delete', label: '삭제', last: true}], run: act => { if (act === 'delete') void (p ? removePerson(id) : removeOccasion(id)); }});
}

// ── 바깥에서 부르는 것 ──
/** 생활 › 경조사 칸에 붙인다(life.js). */
export function mountOccasions(box, rt = window.KPTURuntime) {
  S.rt = rt; S.box = box;
  if (!box.dataset.occBound) {
    box.dataset.occBound = '1';
    box.addEventListener('click', onClick); box.addEventListener('keydown', onKey);
    bindHeadSort(box, key => sortBy('people', key));
    bindRowMenuInput(box, {item: '[data-occ-row]', open: openMenu});
  }
  return {enter: enterOccasions};
}
/** 칸에 들어올 때마다: 새로 읽고 그린다. 서버가 거절하거나 표가 없으면 아무것도 그리지 않고 홈으로. */
export async function enterOccasions() {
  readPlace(); renderHome(); openPlace(false);
  const state = await load({fresh: S.state === 'ready'});
  render(); openPlace(state === 'ready');
  leaveIfMissing();
  return state;
}
// 표가 아직 없거나 서버가 거절: 이 칸을 보고 있으면 홈으로 보낸다(아무것도 그리지 않는다).
// 라우터는 홈을 아직 받지 않았으면 받은 뒤에 옮기고(그때도 false를 돌려준다), 앱 첫 화면이 준비 전이면 받지 않는다(false) — 둘을 가를 수 없어
// 준비됐다는 알림(kptu:app-ui-ready)에 한 번 더 보낸다(같은 이동을 다시 청하는 것이라 해롭지 않다).
function leaveIfMissing() {
  if (S.state !== 'missing' || window.KPTURouter?.current !== 'occasions') return;
  if (window.KPTURouter.go?.('home', {source: 'delegated'}) === false) window.addEventListener('kptu:app-ui-ready', leaveIfMissing, {once: true});
}
// Esc = 맨 위 겹 하나 닫기(아래 창·확인창·메뉴가 열려 있으면 그쪽이 먼저 받는다).
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || !top() || document.querySelector('dialog[open], .kptu-ask, #rowMenu:not([hidden])')) return;
  event.preventDefault(); pop();
});
// 다른 화면으로 가면 겹을 닫는다(겹은 보던 화면 위의 한 겹이다). 로그인한 사람·작업공간이 바뀌면 받은 것을 버린다.
// 이 알림은 같은 사람의 로그인 이어 가기(약 1시간마다)에도 온다 — 그때는 쓰던 칸·받은 목록을 그대로 둔다.
window.addEventListener('mouseup', () => setTimeout(() => { pressing = false; drawWaiting(); }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('kptu:view-changed', event => { if (event.detail?.view === 'occasions') leaveIfMissing(); else if (S.layers.length) closeAll(); });
window.addEventListener('kptu:session-changed', () => { if (S.scope === scopeNow()) return; S.scope = scopeNow(); for (const m of [S.typed, S.bad, S.gifts]) m.clear(); closeAll(); S.want = ''; S.drafts = {}; S.state = 'idle'; S.all = empty(); S.d = empty(); S.links = {}; S.cal = false; S.view = 'up'; S.find = S.editing = ''; S.sort = sortStart(); S.showPast = S.showTrash = false; for (const m of [S.chains, S.touched, S.moved, S.unmoved]) m.clear(); if (S.scope.split(':')[1] && window.KPTURouter?.current === 'occasions') void enterOccasions(); else renderHome(); });
// 맨 위 찾기 칸 = 경조사에서 찾기: 치면 보던 목록(사람·다가오는 것과 지난 것)이 맞는 줄만 남는다. 합계에는 이름이 없으므로 찾으면 사람 보기로 간다.
registerScreenFind('occasions', {label: '경조사에서 찾기', meaning: false, active: () => window.KPTURouter?.current === 'occasions', value: () => S.find, marks: '#occasionsView .occ-nm, #occasionsView .occ-k2',
  apply: raw => { const next = String(raw ?? ''); if (next === S.find) return; S.find = next; if (next.trim() && S.view === 'sum') S.view = 'people'; renderHome(); }});
// 자판이 올라와 겹이 낮아지면 쓰던 칸을 보이는 곳으로(붙어 있는 줄 밑에 숨지 않게 — occasions.css scroll-margin).
window.visualViewport?.addEventListener('resize', () => { const a = document.activeElement; if (layerEl?.contains(a) && a.matches('input,textarea')) requestAnimationFrame(() => { if (document.activeElement === a) a.scrollIntoView({block: 'nearest'}); }); });
// 화면 불러오기(view-loader occasions)가 기다리는 첫 그림 약속: life.js가 만든 자리에 붙고, 자료를 다 받은 뒤 한 번 그린다.
const firstBox = typeof document !== 'undefined' ? document.querySelector('#occasionsView [data-life-occasions]') : null;
window.__KPTU_OCCASIONS_READY__ = firstBox ? (mountOccasions(firstBox), readPlace(), load().then(() => { renderHome(); leaveIfMissing(); })) : null;
