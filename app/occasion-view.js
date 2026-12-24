// OCCASIONS(설계 docs/design/occasions.md, 결정 docs/design/approved/occasions.md, 가상 사이트 docs/design/prototypes/occasions/): 생활 › 경조사 칸.
// #occasionsView 안(목록: 다가오는 것 · 사람 · 합계)과 겹(#occasionLayer — 한 건·사람·새 경조사)의 유일한 주인.
// - 열면 '다가오는 것'이 먼저다(사용자 결정 B). 넣는 길은 늘 같은 자리의 [＋ 새 경조사] 하나.
// - 겹은 화면 한 겹: 폰·폴드는 화면 전체(하단바는 남음), PC는 오른쪽 칸. 뒤로가기 한 번에 한 겹(공용 createBackLayer).
// - 저장: 누르면 화면에 바로, 서버는 뒤에서(occasion-data.js), 실패하면 되돌리고 알림. 고치기는 내가 본 판을 조건으로 — 다른 기기가 먼저 고쳤으면 새로 읽는다.
// - 삭제 = 휴지통 + 알림 [되돌리기]. 줄 꾹 누르기·우클릭 메뉴와 한 건 화면 아래 [삭제]가 같은 일을 한다(항목 하나짜리 ⋯는 두지 않는다).
// - 청첩장·부고 글 붙여 넣기: 정해진 규칙(occasion-paste.mjs)으로 화면 안에서만 읽어 칸을 채우고, 사람이 [저장]을 눌러야 저장한다. 붙인 글은 보내지도 저장하지도 않는다.
// - 계좌번호는 어디에도 저장하지 않는다: 글자 칸은 저장 전에 숫자 묶음을 지우고(서버도 한 번 더), 지웠으면 알린다.
// - 일정의 원본은 Google: 이미 있는 캘린더 연결로 일정을 만들고·옮기고·지우며 여기에는 일정 번호만 둔다. 일정에는 제목·날짜·장소만 간다(돈·메모 없음).
//   한 건을 열 때 이어 둔 일정을 읽어 날짜·시간·장소가 다르면 일정에 맞춘다. 캘린더를 잇지 않은 사람은 일정 줄만 '일정에 없음'이다.
// - 없는 것: 보내기·송금·화환 주문(예문은 [복사]까지만), AI, 알림(뒤 단계), 사용법 안내 글.
// - 전체 기능 작업공간 전용: 서버가 거절하면(또는 표가 아직 없으면) 칸에 아무것도 그리지 않고 홈으로 돌려보낸다. 메뉴·주소는 menu-model.mjs·view-loader.js가 같은 키로 뺀다.
// 기기 저장 없음.
import {KINDS, kindLabel, kindTone, MAX, QUICK, VIEWS, PHRASES, DIR, dayKey, dday, ddayText, weekday, md, ym, timeText, won, amountOf, lunarNext, lunarReady, nextDate, personOf, whoName, outOf, giftsOf, inSum, upcoming, groups, history, pastLines, personSums, yearSum, newForm, formOk, applyFill, formRows, eventBody, eventDiff, whenLine} from './occasion-model.mjs';
import {readPaste, pasteNote, cleanField} from './occasion-paste.mjs';
import {readOccasions, addRow, editRow, trashRow, restoreRow, dropMoney, StaleError, calendarConnected, calendarAdd, calendarMove, calendarRemove, calendarGone, calendarRead} from './occasion-data.js';
import {chevHtml} from './fold-chevron.mjs';
import {fitAll} from './auto-grow.js';
import {createBackLayer} from './select-mode.js';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {notify} from './small-notice.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const uid = () => crypto.randomUUID();
const empty = () => ({people: [], occasions: [], money: []});
const S = {rt: null, box: null, state: 'idle', d: empty(), view: 'up', year: 0, showPast: false, layers: [], cal: false, links: {}, loading: null, seq: 0, chains: new Map(), revs: new Map(), scope: '', draft: null};
let layerEl = null;
const top = () => S.layers[S.layers.length - 1] || null;
const today = () => dayKey(new Date());
const scopeNow = () => { const c = (S.rt || window.KPTURuntime)?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
// 새 경조사에 적은 것이 있는지: 저장·취소 없이 칸이 닫히면(뒤로가기·다른 화면) 이 화면이 열려 있는 동안 들고 있다가 다시 열면 잇는다.
const written = f => ['raw', 'name', 'date', 'time', 'lm', 'ld', 'place', 'memo', 'out'].some(k => String(f?.[k] ?? '').trim());
const occ = id => S.d.occasions.find(o => o.id === id) || null;
const person = id => personOf(S.d.people, id);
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
        try { [got, cal] = await Promise.all([readOccasions(rt), calendarConnected(rt)]); }
        catch (error) { if (S.scope === scopeNow()) throw error; }
      } while (S.scope !== scopeNow());
      if (!got) { S.state = 'missing'; return 'missing'; }
      S.d = got; S.cal = cal; S.state = 'ready'; S.revs.clear();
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

// ── 목록 ──
function listHtml() {
  const t = today(), d = S.d;
  let body = '', count = '';
  if (S.view === 'up') {
    const {next, past} = upcoming(d.occasions, t);
    count = next.length ? `${next.length}건` : '';
    if (!d.occasions.length) body = emptyHtml('아직 적은 경조사가 없어요.');
    else {
      body = groups(next, t).map(([name, list]) => `<h3 class="occ-gh">${name}</h3><div class="occ-lst">${list.map(x => rowHtml(x, t)).join('')}</div>`).join('');
      if (!next.length) body += emptyHtml('다가오는 경조사가 없어요.');
      if (past.length) body += `<h3 class="occ-gh"><button type="button" class="row-act" data-occ="past" aria-expanded="${S.showPast}">지난 것 ${past.length}건 ${chevHtml(false)}</button></h3>${S.showPast ? `<div class="occ-lst">${past.map(x => rowHtml(x, t)).join('')}</div>` : ''}`;
    }
  } else if (S.view === 'people') {
    count = d.people.length ? `${d.people.length}명` : '';
    const next = upcoming(d.occasions, t).next;
    body = !d.people.length ? emptyHtml('아직 적은 사람이 없어요.') : `<div class="occ-lst">${[...d.people].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(p => {
      const s = personSums(p.id, d.occasions, d.money), nx = next.find(x => x.o.person_id === p.id), sel = top()?.t === 'person' && top().id === p.id;
      return `<div class="occ-row${sel ? ' occ-sel' : ''}" role="button" tabindex="0" data-occ="person" data-v="${p.id}">
        <span class="occ-tx"><span class="occ-nm">${esc(p.name)}</span><span class="occ-k2">${esc([p.relation, nx && `${md(nx.date)} ${kindLabel(nx.o.kind)}`].filter(Boolean).join(' · ')) || '&nbsp;'}</span></span>
        <span class="occ-m">${[s.out ? `${DIR.out} ${won(s.out)}` : '', s.in ? `${DIR.in} ${won(s.in)}` : ''].filter(Boolean).join('<br>')}</span></div>`; }).join('')}</div>`;
  } else {
    const y = yearSum(d.occasions, d.money, S.year);
    body = `<div class="occ-yr"><button type="button" class="icon-btn" data-occ="year" data-v="-1" aria-label="앞 해">‹</button><b>${S.year}</b><button type="button" class="icon-btn" data-occ="year" data-v="1" aria-label="다음 해">›</button></div>
      <div class="occ-sumt"><div><span class="occ-meta">${DIR.out}</span><b>${won(y.out)}</b></div><div><span class="occ-meta">${DIR.in}</span><b>${won(y.in)}</b></div><div><span class="occ-meta">건수</span><b>${y.count}</b></div></div>
      ${y.rows.length ? `<div class="occ-lst"><div class="occ-srow occ-shd"><span>종류</span><span></span><span>${DIR.out}</span><span>${DIR.in}</span></div>${y.rows.map(r => `<div class="occ-srow"><span>${r.label} ${r.count}</span><span class="occ-bars"><i style="width:${r.outPct}%"></i><i class="occ-in" style="width:${r.inPct}%"></i></span><span>${r.out ? won(r.out) : '–'}</span><span>${r.in ? won(r.in) : '–'}</span></div>`).join('')}</div>` : emptyHtml(`${S.year}년에 적은 경조사가 없어요.`)}`;
  }
  return `<div class="occ-bar"><span class="ds-seg" role="group" aria-label="보기">${VIEWS.map(([v, l]) => `<button type="button" class="ds-seg-btn" data-occ="view" data-v="${v}" aria-pressed="${S.view === v}">${l}</button>`).join('')}</span><span class="occ-n">${count}</span><span class="occ-sp"></span><button type="button" class="row-act" data-occ="add">＋ 새 경조사</button></div>${body}`;
}
function renderHome() {
  const box = S.box;
  if (!box || !box.isConnected) return;
  if (S.state === 'ready') { const keep = box.scrollTop; box.innerHTML = `<div class="occ occ-home">${listHtml()}</div>`; box.scrollTop = keep; }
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
function occHtml(L) {
  const o = occ(L.id);
  if (!o) return '';
  const t = today(), mine = o.whose === 'mine', funeral = o.kind === 'funeral', paid = outOf(o, S.d.money), gifts = giftsOf(o, S.d.money);
  const hs = mine ? [] : history(o.person_id, S.d.occasions, S.d.money, o.id);
  return `<h2 class="occ-h1">${esc(whoName(o, S.d.people))}${tag(o.kind)}</h2>
    <p class="occ-sub" data-occ-when>${esc(whenLine(o, t))}</p>
    ${o.lunar_month ? '' : field(lb(funeral ? '발인' : '날짜'), `<input class="occ-in occ-date" type="date" value="${esc(o.on_date || '')}" data-occ-edit="on_date" aria-label="날짜"><input class="occ-in occ-time" type="time" value="${esc(timeText(o.at_time))}" data-occ-edit="at_time" aria-label="시간">`)}
    ${field(lb('장소', 'occPlace'), `<input class="occ-in" type="text" id="occPlace" maxlength="${MAX.place}" value="${esc(o.place)}" data-occ-edit="place">`)}
    ${field(lb('메모', 'occMemo'), `<input class="occ-in" type="text" id="occMemo" maxlength="${MAX.memo}" value="${esc(o.memo)}" data-occ-edit="memo">`)}
    <div data-occ-cal>${calLine(o)}</div>
    ${mine ? `<h3 class="occ-gh">${DIR.in} ${won(inSum(o, S.d.money)) || '0원'} · ${gifts.length}명</h3>
        ${gifts.map(g => `<div class="occ-hist"><span></span><span>${esc(person(g.person_id)?.name || '')}</span><span>${won(g.amount)}</span><button type="button" class="icon-btn" data-occ="gift-del" data-v="${g.id}" aria-label="삭제: ${esc(person(g.person_id)?.name || '')}">✕</button></div>`).join('')}
        ${field('', `<input class="occ-in" type="text" id="occGiftName" maxlength="${MAX.name}" placeholder="이름" list="occPeople" autocomplete="off" aria-label="이름">${amountInput('id="occGiftAmt" aria-label="받은 돈"', '')}<button type="button" class="row-act" data-occ="gift-add">추가</button>`)}`
      : `${field(lb(DIR.out, 'occOut'), `${amountInput('id="occOut" data-occ-edit="out"', paid ? paid.amount : '')}${quick('quick')}`)}${pastHtml(o.person_id, o.id)}
        ${hs.length ? `<h3 class="occ-gh">${esc(whoName(o, S.d.people))} 님과의 기록 <button type="button" class="row-act" data-occ="person" data-v="${o.person_id}">모두 ›</button></h3><div>${hs.slice(0, 4).map(histRow).join('')}</div>` : ''}`}
    ${phrasesHtml(o.kind)}
    <div class="occ-foot occ-left save-row"><button type="button" class="danger" data-occ="delete">삭제</button></div>`;
}
function personHtml(L) {
  const p = person(L.id);
  if (!p) return '';
  const t = today(), hs = history(p.id, S.d.occasions, S.d.money), s = personSums(p.id, S.d.occasions, S.d.money), nx = upcoming(S.d.occasions, t).next.filter(x => x.o.person_id === p.id);
  return `<h2 class="occ-h1">${esc(p.name)}</h2>
    ${field(lb('관계', 'occRel'), `<input class="occ-in" type="text" id="occRel" maxlength="${MAX.relation}" value="${esc(p.relation)}" data-occ-edit="relation">`)}
    <div class="occ-sumt occ-gap"><div><span class="occ-meta">${DIR.out}</span><b>${won(s.out)}</b></div><div><span class="occ-meta">${DIR.in}</span><b>${won(s.in)}</b></div></div>
    ${nx.length ? `<h3 class="occ-gh">다가오는 것</h3><div class="occ-lst">${nx.map(x => rowHtml(x, t)).join('')}</div>` : ''}
    <h3 class="occ-gh">지난 기록 ${hs.length}</h3>${hs.length ? `<div>${hs.map(histRow).join('')}</div>` : emptyHtml('아직 없어요.')}`;
}
const lunarText = f => { if (!lunarReady()) return '이 기기는 음력 계산을 못 해요'; const a = lunarNext(today(), +f.lm, +f.ld); return a ? `다음 ${a.replace(/-/g, '. ')} (${weekday(a)})` : ''; };
function addHtml(L) {
  const f = L.f, funeral = f.kind === 'funeral', lunar = f.kind === 'birthday' && f.cal === 'lunar';
  const miss = k => f.miss.includes(k) && !(k === 'name' ? f.name : f[k]) ? '<span class="occ-miss">못 읽음</span>' : '';
  const match = f.mine ? null : S.d.people.find(x => x.name === f.name.trim());
  return `<textarea class="occ-paste" data-autogrow="6" rows="2" id="occPaste" maxlength="${MAX.paste}" placeholder="청첩장·부고 글 붙여 넣기" aria-label="청첩장·부고 글 붙여 넣기" data-occ-bind="raw">${esc(f.raw)}</textarea>
    <div class="occ-pline"><span class="occ-meta occ-grow" data-occ-note>${esc(f.note)}</span><button type="button" class="row-act" data-occ="fill"${f.raw.trim() ? '' : ' disabled'}>채우기</button></div>
    ${field(lb('종류'), `<div class="occ-chips" role="group" aria-label="종류">${KINDS.map(([k, l]) => chip('f-kind', k, l, f.kind === k)).join('')}</div>`)}
    ${field(lb('누구', 'occName'), `${f.mine ? '' : `<input class="occ-in" type="text" id="occName" maxlength="${MAX.name}" value="${esc(f.name)}" list="occPeople" autocomplete="off" data-occ-bind="name">${miss('name')}`}<div class="occ-chips occ-fit">${f.mine ? '' : (f.names.length > 1 ? f.names.map(n => chip('f-name', n, n, f.name === n)).join('') : '')}${chip('f-mine', '', '내 경조사', f.mine)}</div>`)}
    <div data-occ-past>${match ? pastHtml(match.id) : ''}</div>
    ${f.kind === 'birthday' ? field(lb('달력'), `<div class="occ-chips" role="group" aria-label="달력">${chip('f-cal', 'solar', '양력', f.cal === 'solar')}${chip('f-cal', 'lunar', '음력', f.cal === 'lunar')}</div><span class="occ-meta occ-nowrap">해마다</span>`) : ''}
    ${lunar ? field(lb('음력'), `<input class="occ-in occ-num" type="text" inputmode="numeric" maxlength="2" id="occLm" value="${esc(f.lm)}" aria-label="음력 월" data-occ-bind="lm"><span>월</span><input class="occ-in occ-num" type="text" inputmode="numeric" maxlength="2" id="occLd" value="${esc(f.ld)}" aria-label="음력 일" data-occ-bind="ld"><span>일</span><span class="occ-v occ-meta occ-right" data-occ-lunar>${esc(lunarText(f))}</span>`)
      : field(lb(funeral ? '발인' : '날짜', 'occDate'), `<input class="occ-in occ-date" type="date" id="occDate" value="${esc(f.date)}" data-occ-bind="date"><input class="occ-in occ-time" type="time" id="occTime" value="${esc(f.time)}" aria-label="시간" data-occ-bind="time">${miss('date')}`)}
    ${field(lb('장소', 'occFPlace'), `<input class="occ-in" type="text" id="occFPlace" maxlength="${MAX.place}" value="${esc(f.place)}" data-occ-bind="place">${miss('place')}`)}
    ${field(lb('메모', 'occFMemo'), `<input class="occ-in" type="text" id="occFMemo" maxlength="${MAX.memo}" value="${esc(f.memo)}" data-occ-bind="memo">`)}
    ${f.mine ? '' : field(lb(DIR.out, 'occFOut'), `${amountInput('id="occFOut" data-occ-bind="out"', f.out)}${quick('f-quick')}`)}
    ${S.cal ? field(lb('일정'), `<div class="occ-chips">${chip('f-tocal', '', '구글 일정에도 넣기', f.toCal)}</div>`) : ''}
    <div class="occ-foot save-row"><button type="button" class="secondary" data-occ="cancel">취소</button><button type="button" class="primary" data-occ="save"${formOk(f) ? '' : ' disabled'}>저장</button></div>`;
}
const LAYER = {occ: occHtml, person: personHtml, add: addHtml};
const TITLE = {occ: '경조사', person: '사람', add: '새 경조사'};
function ensureLayer() {
  if (layerEl?.isConnected) return layerEl;
  layerEl = document.createElement('section');
  layerEl.id = 'occasionLayer'; layerEl.className = 'occ-layer'; layerEl.hidden = true;
  layerEl.addEventListener('click', onClick); layerEl.addEventListener('input', onInput); layerEl.addEventListener('change', onChange); layerEl.addEventListener('keydown', onKey);
  document.body.append(layerEl);
  return layerEl;
}
function renderLayer({keepScroll = true} = {}) {
  const L = top(), el = ensureLayer();
  if (!L) { el.hidden = true; el.replaceChildren(); document.body.classList.remove('occ-layer-open'); return; }
  const body = el.querySelector('.occ-layer-body'), keep = keepScroll && body ? body.scrollTop : 0;
  el.hidden = false; el.setAttribute('aria-label', TITLE[L.t]);
  document.body.classList.add('occ-layer-open');
  el.innerHTML = `<header class="occ-layer-head"><button type="button" class="icon-btn occ-back" data-occ="back" aria-label="뒤로">‹</button><span class="occ-layer-title">${L.t === 'add' ? TITLE.add : ''}</span><button type="button" class="icon-btn occ-close" data-occ="back" aria-label="닫기">✕</button></header>
    <div class="occ-layer-body"><div class="occ">${LAYER[L.t](L)}</div><datalist id="occPeople">${S.d.people.map(p => `<option value="${esc(p.name)}"></option>`).join('')}</datalist></div>`;
  fitAll(el);
  el.querySelector('.occ-layer-body').scrollTop = keep;
}
const render = () => { renderHome(); renderLayer(); };
// 칸을 고치는 중에는 겹을 통째로 다시 그리지 않는다(초점을 빼앗지 않음) — 목록과 날짜 한 줄만.
function renderSoft() {
  renderHome();
  const L = top(), o = L?.t === 'occ' ? occ(L.id) : null, at = layerEl?.querySelector('[data-occ-when]');
  if (o && at) at.textContent = whenLine(o, today());
  if (layerEl?.contains(document.activeElement) && document.activeElement.matches('input,textarea')) return;
  renderLayer();
}
function push(L) {
  L.back = createBackLayer(`occasion-${L.t}-${++S.seq}`, {onBack: () => { if (top() === L) pop({fromBack: true}); }});
  S.layers.push(L); L.back.open(); renderLayer({keepScroll: false}); renderHome();
}
function pop({fromBack = false} = {}) {
  const L = S.layers.pop();
  if (!L) return;
  if (L.t === 'add' && !L.done) S.draft = written(L.f) ? L.f : null;
  L.back?.close({fromBack});
  renderLayer({keepScroll: false}); renderHome();
}
const closeAll = () => { while (S.layers.length) pop(); };

// ── 저장 ──
const list = name => S.d[name];
const swap = (name, id, row) => { S.d[name] = list(name).map(x => x.id === id ? row : x); };
const drop = (name, id) => { S.d[name] = list(name).filter(x => x.id !== id); };
// 한 줄의 고치기는 차례로 보낸다(판 번호가 하나씩 오르므로).
function chain(id, fn) {
  const next = (S.chains.get(id) || Promise.resolve()).then(fn, fn);
  S.chains.set(id, next.catch(() => {}));
  return next;
}
async function stale() { await load({fresh: true}); render(); notify('다른 곳에서 먼저 수정했어요. 새로 읽었어요.', {error: true}); }
// 화면에 바로 + 서버 뒤. 돌려줌 고친 줄 | false.
function patch(name, id, change) {
  const old = list(name).find(x => x.id === id);
  if (!old) return Promise.resolve(false);
  swap(name, id, {...old, ...change}); renderSoft();
  return chain(id, async () => {
    const base = list(name).find(x => x.id === id);
    if (!base) return false;
    try {
      const got = await editRow(name, {id, rev: S.revs.get(id) ?? base.rev}, change, S.rt);
      S.revs.set(id, got.rev);
      swap(name, id, {...list(name).find(x => x.id === id), ...got}); renderSoft();
      return got;
    } catch (error) {
      if (error instanceof StaleError) { await stale(); return false; }
      swap(name, id, {...list(name).find(x => x.id === id), ...Object.fromEntries(Object.keys(change).map(k => [k, old[k]]))}); render(); fail(error);
      return false;
    }
  });
}
// 이름으로 사람을 찾고 없으면 만든다. 돌려줌 {row, made}.
async function personFor(name) {
  const found = S.d.people.find(p => p.name === name);
  if (found) return {row: found, made: false};
  const row = await addRow('people', {id: uid(), name}, S.rt);
  S.d.people = [...S.d.people, row];
  return {row, made: true};
}
const eventOf = o => eventBody(o, S.d.people, today());
// 구글 일정에 넣고 번호를 이어 둔다. 돌려줌 true | false.
async function linkCalendar(id) {
  const o = occ(id), body = o && eventOf(o);
  if (!o || !body || !S.cal) return false;
  try {
    const made = await calendarAdd(body, S.rt);
    S.links[id] = made.link;
    const got = await patch('occasions', id, {cal_id: made.cal_id, event_id: made.event_id});
    if (!got) { await calendarRemove(made, S.rt).catch(() => {}); return false; }
    return true;
  } catch (error) { console.error('occasion calendar', error?.name || 'Error'); return false; }
}
// 날짜·시간·장소를 고친 뒤 이어 둔 일정도 옮긴다.
async function moveCalendar(id) {
  const o = occ(id), body = o?.event_id && eventOf(o);
  if (!body) return false;
  try { await calendarMove(o, body, S.rt); return true; } catch (error) { console.error('occasion calendar', error?.name || 'Error'); notify('구글 일정은 옮기지 못했어요', {error: true}); return false; }
}
async function saveNew(L) {
  const f = L.f, rows = formRows(f);
  if (!rows && !(f.mine && formOk({...f, name: '나'}))) return;
  const r = rows || formRows({...f, name: '나'}), mine = !!f.mine, wantCal = f.toCal && S.cal, scope = scopeNow();
  L.done = true; pop();
  let made = null, o = null;
  try {
    const p = mine ? null : await personFor(r.person.name);
    made = p?.made ? p.row : null;
    o = await addRow('occasions', {id: uid(), ...r.occasion, whose: mine ? 'mine' : 'theirs', person_id: p ? p.row.id : null}, S.rt);
    S.d.occasions = [...S.d.occasions, o];
    if (!mine && r.out != null) S.d.money = [...S.d.money, await addRow('money', {id: uid(), occasion_id: o.id, person_id: p.row.id, dir: 'out', amount: r.out}, S.rt)];
  } catch (error) {
    // 저장 실패: 적은 것을 버리지 않고, 서버에 들어간 것은 화면에도 남긴다(다시 넣어 두 건이 되지 않게).
    console.error('occasion', error?.name || 'Error');
    if (o) { if (S.view === 'sum') S.view = 'up'; render(); notify('경조사는 저장했어요 · 금액은 저장하지 못했어요', {error: true}); return; }
    render(); notify('저장하지 못했어요', {error: true});
    if (scope !== scopeNow()) return;
    L.done = false;
    if (!S.layers.length) push(L); else S.draft ||= f; // 쓰던 칸 그대로 다시 연다. 다른 칸을 보고 있으면 다음에 [＋ 새 경조사]를 열 때 잇는다
    return;
  }
  if (S.view === 'sum') S.view = 'up';
  render();
  const inCal = wantCal ? await linkCalendar(o.id) : false;
  const said = `${mine ? '내' : r.person.name} ${kindLabel(o.kind)} 저장${inCal ? ' · 일정에 넣음' : ''}${r.cut ? ' · 계좌번호는 뺌' : ''}`;
  notify(said, {label: said, note: wantCal && !inCal ? '구글 일정에는 넣지 못했어요' : '', undo: async () => {
    await removeOccasion(o.id, {quiet: true});
    if (made && !S.d.occasions.some(x => x.person_id === made.id) && !S.d.money.some(m => m.person_id === made.id)) {
      const pr = person(made.id);
      if (pr) { drop('people', pr.id); await trashRow('people', pr, {}, S.rt).catch(() => {}); }
    }
    render();
  }});
  if (window.matchMedia('(min-width: 1100px)').matches) push({t: 'occ', id: o.id});
}
// 삭제 = 휴지통. 이어 둔 일정도 지우고, 되돌리면 다시 만든다(두 번 생기지 않게 지운 것만).
async function removeOccasion(id, {quiet = false} = {}) {
  const o = occ(id);
  if (!o) return;
  if (top()?.t === 'occ' && top().id === id) pop();
  const linked = !!o.event_id, name = `${whoName(o, S.d.people)} ${kindLabel(o.kind)}`;
  drop('occasions', id); render();
  let trashed;
  try {
    trashed = await chain(id, () => trashRow('occasions', {id, rev: S.revs.get(id) ?? o.rev}, linked ? {cal_id: null, event_id: null} : {}, S.rt));
  } catch (error) {
    S.d.occasions = [...S.d.occasions, o]; render();
    if (error instanceof StaleError) await stale(); else fail(error);
    return;
  }
  // 구글 일정을 지우지 못했으면 지웠다고 하지 않는다. 되돌릴 때도 남아 있는 그 일정에 다시 잇는다(둘이 되지 않게).
  const gone = linked && await calendarRemove(o, S.rt).then(() => true, error => calendarGone(error));
  if (quiet && (gone || !linked)) return;
  if (quiet) { notify('구글 일정은 삭제하지 못했어요', {error: true}); return; }
  const said = `${name} 삭제${gone ? ' · 구글 일정도 삭제' : ''}`;
  notify(said, {deleted: true, label: said, note: linked && !gone ? '구글 일정은 삭제하지 못했어요' : '', undo: async () => {
    const back = await restoreRow('occasions', trashed, S.rt);
    S.revs.set(id, back.rev);
    S.d.occasions = [...S.d.occasions, {...o, ...back}]; render();
    if (gone) await linkCalendar(id); else if (linked) await patch('occasions', id, {cal_id: o.cal_id, event_id: o.event_id});
  }});
}
async function saveOut(o, value) {
  const amount = amountOf(value), cur = outOf(o, S.d.money);
  if (String(value).trim() && amount == null) { notify('금액을 확인해 주세요', {error: true}); renderLayer(); return; }
  if (cur && amount == null) {
    drop('money', cur.id); renderSoft();
    try { await chain(cur.id, () => dropMoney(cur.id, S.rt)); } catch (error) { S.d.money = [...S.d.money, cur]; render(); fail(error); }
  } else if (cur && amount !== cur.amount) await patch('money', cur.id, {amount});
  else if (!cur && amount != null) {
    const row = {id: uid(), occasion_id: o.id, person_id: o.person_id, dir: 'out', amount, rev: 1};
    S.d.money = [...S.d.money, row]; renderSoft();
    try { swap('money', row.id, await chain(row.id, () => addRow('money', {id: row.id, occasion_id: row.occasion_id, person_id: row.person_id, dir: 'out', amount}, S.rt))); } catch (error) { drop('money', row.id); render(); fail(error); }
  }
}
async function addGift(o) {
  const nameEl = layerEl.querySelector('#occGiftName'), amtEl = layerEl.querySelector('#occGiftAmt');
  const name = cleanField(nameEl.value).text.slice(0, MAX.name), amount = amountOf(amtEl.value);
  if (!name || amount == null) { notify('이름과 금액을 적어 주세요', {error: true}); return; }
  try {
    const p = await personFor(name), had = S.d.money.find(m => m.occasion_id === o.id && m.dir === 'in' && m.person_id === p.row.id);
    if (had) await patch('money', had.id, {amount});
    else S.d.money = [...S.d.money, await addRow('money', {id: uid(), occasion_id: o.id, person_id: p.row.id, dir: 'in', amount}, S.rt)];
    render();
    layerEl.querySelector('#occGiftName')?.focus({preventScroll: true});
  } catch (error) { render(); fail(error); }
}
async function removeGift(id) {
  const g = S.d.money.find(m => m.id === id);
  if (!g) return;
  drop('money', id); render();
  try { await chain(id, () => dropMoney(id, S.rt)); } catch (error) { S.d.money = [...S.d.money, g]; render(); fail(error); return; }
  notify('받은 돈 삭제', {deleted: true, label: '받은 돈 삭제', undo: async () => { S.d.money = [...S.d.money, await addRow('money', {id: g.id, occasion_id: g.occasion_id, person_id: g.person_id, dir: g.dir, amount: g.amount}, S.rt)]; render(); }});
}
// 한 건 칸 하나를 고친다(칸에서 나올 때).
async function saveField(L, key, el) {
  if (L.t === 'person') {
    const p = person(L.id), c = cleanField(el.value), v = c.text.slice(0, MAX.relation);
    if (!p || key !== 'relation') return;
    if (c.cut) { el.value = v; notify('계좌번호는 빼고 저장했어요'); }
    if (v !== p.relation) await patch('people', p.id, {relation: v});
    return;
  }
  const o = occ(L.id);
  if (!o) return;
  if (key === 'out') return saveOut(o, el.value);
  if (key === 'place' || key === 'memo') {
    const c = cleanField(el.value), v = c.text.slice(0, MAX[key]);
    if (c.cut) { el.value = v; notify('계좌번호는 빼고 저장했어요'); }
    if (v === o[key]) return;
    const got = await patch('occasions', o.id, {[key]: v});
    if (got && key === 'place') void moveCalendar(o.id);
    return;
  }
  if (key === 'on_date' || key === 'at_time') {
    const before = {on_date: o.on_date, at_time: o.at_time};
    const next = key === 'on_date' ? {on_date: el.value || null} : {at_time: el.value ? el.value.slice(0, 5) : null};
    if (key === 'on_date' && !next.on_date) { el.value = o.on_date || ''; return; }
    if ((next[key] || '') === (key === 'at_time' ? timeText(o.at_time) : o.on_date || '')) return;
    const got = await patch('occasions', o.id, next);
    if (!got || !occ(o.id)?.event_id) return;
    if (await moveCalendar(o.id)) notify('구글 일정도 옮겼어요', {label: '날짜 바꿈', undo: async () => { if (await patch('occasions', o.id, before)) { await moveCalendar(o.id); renderLayer(); } }});
  }
}
// 한 건을 열 때: 이어 둔 일정을 읽어 다르면 일정에 맞춘다(일정이 원본). 일정이 지워졌으면 이음을 푼다.
async function syncCalendar(id) {
  const o = occ(id);
  if (!o?.event_id || !S.cal) return;
  const ev = await calendarRead(o, S.rt), now = occ(id);
  if (ev === undefined || !now || now.event_id !== o.event_id) return;
  const paintLine = () => { if (top()?.t === 'occ' && top().id === id) { const at = layerEl.querySelector('[data-occ-cal]'); if (at) at.innerHTML = calLine(occ(id)); } };
  if (ev === null) { if (await patch('occasions', id, {cal_id: null, event_id: null})) paintLine(); return; }
  if (ev.htmlLink && /^https:\/\//.test(ev.htmlLink)) { S.links[id] = ev.htmlLink; paintLine(); }
  const diff = eventDiff(now, ev);
  if (diff && await patch('occasions', id, diff)) { notify('구글 일정에 맞췄어요'); if (top()?.t === 'occ' && top().id === id) renderLayer(); }
}
function openOccasion(id) {
  if (!occ(id)) return;
  if (top()?.t === 'occ') pop();
  push({t: 'occ', id});
  void syncCalendar(id);
}

// ── 동작 ──
function syncSave() { const L = top(), b = layerEl?.querySelector('[data-occ="save"]'); if (L?.t === 'add' && b) b.disabled = !formOk(L.f.mine ? {...L.f, name: '나'} : L.f); }
function onInput(event) {
  const L = top(), key = event.target.dataset?.occBind;
  if (!key || L?.t !== 'add') return;
  L.f[key] = event.target.value;
  if (key === 'raw') { const b = layerEl.querySelector('[data-occ="fill"]'); if (b) b.disabled = !L.f.raw.trim(); return; }
  if (key === 'name') { const m = S.d.people.find(x => x.name === L.f.name.trim()), at = layerEl.querySelector('[data-occ-past]'); if (at) at.innerHTML = m ? pastHtml(m.id) : ''; }
  if (key === 'lm' || key === 'ld') { const at = layerEl.querySelector('[data-occ-lunar]'); if (at) at.textContent = lunarText(L.f); }
  syncSave();
}
function onChange(event) {
  const L = top(), key = event.target.dataset?.occEdit;
  if (!key || !L || L.t === 'add') return;
  void saveField(L, key, event.target);
}
function onKey(event) {
  const t = event.target;
  if ((event.key === 'Enter' || event.key === ' ') && t.matches?.('[role="button"][data-occ]')) { event.preventDefault(); t.click(); return; }
  if (event.key === 'Enter' && !event.isComposing && t.matches?.('input[data-occ-edit]')) { event.preventDefault(); t.blur(); return; }
  if (event.key === 'Enter' && !event.isComposing && (t.id === 'occGiftAmt' || t.id === 'occGiftName')) { event.preventDefault(); layerEl.querySelector('[data-occ="gift-add"]')?.click(); }
}
const copy = async text => { try { await navigator.clipboard.writeText(text); notify('복사했어요'); } catch { notify('복사하지 못했어요', {error: true}); } };
async function onClick(event) {
  if (event.target.closest('[data-occ-link]')) { if (!S.links[top()?.id]) event.preventDefault(); return; }
  const b = event.target.closest('[data-occ]');
  if (!b || b.disabled) return;
  const a = b.dataset.occ, v = b.dataset.v, fromList = !!S.box?.contains(b);
  const L = top();
  switch (a) {
    case 'retry': S.state = 'idle'; renderHome(); await load(); render(); return;
    case 'back': pop(); return;
    case 'cancel': if (L) L.done = true; pop(); return;
    case 'view': S.view = v; renderHome(); return;
    case 'past': S.showPast = !S.showPast; renderHome(); return;
    case 'year': S.year += +v; renderHome(); return;
    case 'add': if (L?.t === 'add') return; { closeAll(); const f = S.draft || {...newForm(), mine: false, toCal: S.cal}; S.draft = null; push({t: 'add', f}); } layerEl.querySelector('#occPaste')?.focus({preventScroll: true}); return;
    case 'open': if (fromList) closeAll(); openOccasion(v); return;
    case 'person': if (!person(v)) return; if (fromList) closeAll(); else if (L && L.t !== 'occ') pop(); push({t: 'person', id: v}); return;
    case 'delete': if (L?.t === 'occ') void removeOccasion(L.id); return;
    case 'copy': if (L?.t === 'occ') void copy((PHRASES[occ(L.id)?.kind] || PHRASES.other)[+v] || ''); return;
    case 'cal-add': if (L?.t === 'occ') { b.disabled = true; const ok = await linkCalendar(L.id); notify(ok ? '구글 일정에 넣었어요' : '구글 일정에 넣지 못했어요', {error: !ok}); renderLayer(); } return;
    case 'quick': { const el = layerEl.querySelector('#occOut'), o = L?.t === 'occ' ? occ(L.id) : null; if (el && o) { el.value = v; void saveOut(o, v); } return; }
    case 'gift-add': { const o = L?.t === 'occ' ? occ(L.id) : null; if (o) void addGift(o); return; }
    case 'gift-del': void removeGift(v); return;
    case 'save': if (L?.t === 'add') void saveNew(L); return;
    default: break;
  }
  if (L?.t !== 'add') return;
  const f = L.f;
  switch (a) {
    case 'fill': { const r = readPaste(f.raw, today()); L.f = {...applyFill(f, r, pasteNote(r)), mine: false, toCal: f.toCal}; break; }
    case 'f-kind': f.kind = v; if (v !== 'birthday') f.cal = 'solar'; break;
    case 'f-name': f.name = v; break;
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
  const id = row.dataset.v, o = occ(id);
  if (!o) return;
  openRowMenu(row, {key: `occasion:${id}`, label: `${whoName(o, S.d.people)} ${kindLabel(o.kind)}`, at, row, items: [{id: 'delete', label: '삭제', last: true}], run: act => { if (act === 'delete') void removeOccasion(id); }});
}

// ── 바깥에서 부르는 것 ──
/** 생활 › 경조사 칸에 붙인다(life.js). */
export function mountOccasions(box, rt = window.KPTURuntime) {
  S.rt = rt; S.box = box;
  if (!box.dataset.occBound) {
    box.dataset.occBound = '1';
    box.addEventListener('click', onClick); box.addEventListener('keydown', onKey);
    bindRowMenuInput(box, {item: '[data-occ-row]', open: openMenu});
  }
  return {enter: enterOccasions};
}
/** 칸에 들어올 때마다: 새로 읽고 그린다. 서버가 거절하거나 표가 없으면 아무것도 그리지 않고 홈으로. */
export async function enterOccasions() {
  renderHome();
  const state = await load({fresh: S.state === 'ready'});
  render();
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
window.addEventListener('kptu:view-changed', event => { if (event.detail?.view === 'occasions') leaveIfMissing(); else if (S.layers.length) closeAll(); });
window.addEventListener('kptu:session-changed', () => { if (S.scope === scopeNow()) return; S.scope = scopeNow(); closeAll(); S.draft = null; S.state = 'idle'; S.d = empty(); S.links = {}; S.cal = false; S.view = 'up'; S.showPast = false; S.chains.clear(); S.revs.clear(); if (S.scope.split(':')[1] && window.KPTURouter?.current === 'occasions') void enterOccasions(); else renderHome(); });
// 화면 불러오기(view-loader occasions)가 기다리는 첫 그림 약속: life.js가 만든 자리에 붙고, 자료를 다 받은 뒤 한 번 그린다.
const firstBox = typeof document !== 'undefined' ? document.querySelector('#occasionsView [data-life-occasions]') : null;
window.__KPTU_OCCASIONS_READY__ = firstBox ? (mountOccasions(firstBox), load().then(() => { renderHome(); leaveIfMissing(); })) : null;
