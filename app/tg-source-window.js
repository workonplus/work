// 쌓인 텔레그램 기록 보기 창(요청 5420): 텔레그램 소식 화면을 없앤 뒤, 전에 남긴 것(밑줄·메모·찾기 결과·그날 줄·주요 인물 지난 기록)이 가리키는
// 원문을 읽는 창 하나. 메뉴·주소는 없고 source-open.js만 연다. 새 자료는 생기지 않는다(docs/design/tg-ai-off.md).
// - 창은 공용 아래 판(bottom-sheet.js): 바깥·Esc·뒤로가기·밀기로 닫히고 누른 화면 그 자리다. 높이를 미리 정해 두고 다 받은 뒤 한 번에 그린다.
// - 그날 줄은 제목·요약만 받고, 원문은 펼친 줄 하나씩 받는다(docs/design/egress-budget.md). 연 까닭이 된 줄(없으면 첫 줄)은 처음부터 펼쳐 있다.
// - 읽기는 소유자 RLS 그대로(app_feed_items·이름표 표), 고치거나 지우는 길은 없다. 밑줄·메모는 다른 원문과 같은 공용 부품.
// - 잠금: 열기 전 판정은 source-open.js, 열어 둔 사이 다시 잠기면 닫는다. 기기 저장 없음.
import {openBottomSheet} from './bottom-sheet.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {esc} from './notice-box.mjs';
import {partStyles} from './part-styles.js';
import {chevHtml} from './fold-chevron.mjs';
import {readRaw} from './feed-data.js';
import {hhmm, dayLabel, telegramLines} from './feed-model.mjs';
import {buildIndex, rawRows} from './tg-sender-model.mjs';
import {readSenderPeople, readSenderLinks} from './tg-sender-data.js';
import {paintMarks, bindMarks, sourceMarks, loadHighlights, onHighlights, revealMark} from './text-highlights.js';
import {createMemoSlots, memoSlotHtml} from './memo-thread.js';
import {featureLocked} from './source-lock.js';
await partStyles('tg-source-window');

const enc = encodeURIComponent;
const oneLine = v => String(v ?? '').replace(/\s+/g, ' ').trim();
async function readDay(rt, ws, room, day) {
  const rows = await rt.api(`/rest/v1/app_feed_items?workspace_id=eq.${enc(ws)}&source=eq.telegram&room_key=eq.${enc(room)}&day=eq.${enc(day)}&hidden_at=is.null&select=id,room_label,occurred_at,title,summary&order=occurred_at.asc,id.asc&limit=200`, {singleFlight:false});
  if (!Array.isArray(rows)) throw Error('BAD_ROWS');
  return rows.filter(r => r?.id);
}
// 이름표를 못 읽어도 원문은 보인다(A·B 그대로).
const readNames = (rt, room, day) => Promise.all([readSenderPeople(rt), readSenderLinks({pairs:[{room_key:room, day}]}, rt)]).then(([people, links]) => buildIndex(people, links), () => null);
const lineHtml = l => `<div class="tgs-line"><span class="tgs-at">${esc(l.at)}</span><span class="tgs-who">${esc(l.same ? '' : l.shown.text)}</span><span class="tgs-text">${l.forwarded ? '(전달) ' : ''}${esc(l.text)}</span></div>`;
const rawHtml = (raw, index, room, day) => raw ? `<div class="tgs-raw" data-tgs-raw>${rawRows(telegramLines(raw), index, room, day).map(lineHtml).join('')}</div>` : emptyHtml('원문 없음');
const itemHtml = r => `<details class="tgs-item" data-tgs-item="${esc(r.id)}"><summary class="tgs-head"><span class="tgs-at">${esc(hhmm(r.occurred_at))}</span><span class="tgs-sum">${esc(oneLine(r.summary || r.title))}</span>${chevHtml()}</summary><div data-tgs-open></div></details>`;

// room·day: 그 방의 그날 기록 전부. item: 그 기록 자리로. highlight: 그 밑줄 자리로(없으면 원문 맨 위와 짧은 안내 — revealMark).
export function openTelegramWindow({room, day, item = '', highlight = '', rt = window.KPTURuntime, trigger = document.activeElement} = {}) {
  const ws = rt?.context?.read?.()?.workspace?.id;
  if (!room || !day || !ws) return null;
  const who = () => { const c = rt.context.read() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; }, scope = who();
  let rows = null, index = null, run = 0;
  const raws = new Map(); // 기록 id → 원문 글(못 읽었으면 없음)
  const memos = createMemoSlots();
  const sheet = openBottomSheet({id:'tgSourceSheet', className:'tg-source', label:'텔레그램 원문', trigger, host:document.querySelector('#appView') || document.body,
    html:`<div class="bottom-sheet-head tgs-top"><b data-tgs-title>텔레그램</b><span class="tgs-day">${esc(dayLabel(day))}</span><button type="button" class="icon-btn" data-tgs-close aria-label="닫기">✕</button></div><div class="tgs-body" data-tgs-body></div>`,
    onClick:b => { if (b.matches('[data-tgs-close]')) void sheet.close(); else if (b.matches('[data-tgs-retry]')) void load(); else if (b.matches('[data-tgs-raw-retry]')) void openItem(b.closest('[data-tgs-item]')); },
    onClose:() => { run++; offMarks(); memos.reset(); window.removeEventListener('kptu:feature-lock-changed', check); window.removeEventListener('kptu:session-changed', check); }});
  const panel = sheet.panel, body = panel.querySelector('[data-tgs-body]');
  panel.setAttribute('role', 'dialog'); // 밑줄·메모 메뉴가 이 창 안에 뜨게
  const rowEl = id => [...body.querySelectorAll('[data-tgs-item]')].find(d => d.dataset.tgsItem === id) || null, zoneOf = id => rowEl(id)?.querySelector('[data-tgs-raw]') || null;
  const paintAll = () => { for (const r of rows || []) { const zone = zoneOf(r.id); if (zone) paintMarks(zone, sourceMarks('telegram', r.id)); } };
  const offMarks = onHighlights(paintAll);
  const check = () => { if (scope !== who() || featureLocked('telegram')) void sheet.close({focus:false}); };
  window.addEventListener('kptu:feature-lock-changed', check); window.addEventListener('kptu:session-changed', check);
  bindMarks(body);
  body.addEventListener('toggle', e => { if (e.target.matches?.('[data-tgs-item]') && e.target.open) void openItem(e.target); }, true);
  panel.querySelector('[data-tgs-close]').focus({preventScroll:true});
  void load();
  return sheet;

  function drawRaw(d) {
    const r = rows.find(x => x.id === d.dataset.tgsItem), box = d.querySelector('[data-tgs-open]');
    box.innerHTML = rawHtml(raws.get(r.id), index, room, day) + memoSlotHtml('telegram', r.id);
    const zone = zoneOf(r.id); if (zone) paintMarks(zone, sourceMarks('telegram', r.id));
    memos.mount(body, key => memoOf(key.slice('telegram:'.length)));
  }
  function memoOf(id) { const r = rows.find(x => x.id === id); return r ? {type:'telegram', id:r.id, title:[oneLine(r.room_label) || '텔레그램', oneLine(r.summary || r.title)].filter(Boolean).join(' · ')} : null; }
  // 펼친 줄의 원문. 한 번 받은 것은 이 창이 떠 있는 동안 다시 받지 않는다.
  async function openItem(d) {
    const id = d.dataset.tgsItem, box = d.querySelector('[data-tgs-open]'), me = run;
    if (box.childElementCount && !box.querySelector('[data-tgs-raw-retry]')) return;
    if (!raws.has(id)) {
      box.innerHTML = waitHtml({rows:3});
      try { raws.set(id, (await readRaw(id, rt))?.raw_text || ''); } catch { if (me === run) box.innerHTML = failHtml({retry:'data-tgs-raw-retry'}); return; }
    }
    if (me === run && d.isConnected) drawRaw(d);
  }
  async function load() {
    const me = ++run;
    body.innerHTML = waitHtml({rows:5});
    let got = null, first = null;
    try {
      got = await readDay(rt, ws, room, day);
      first = got.find(r => r.id === item) || got[0] || null;
      let raw = null;
      [raw, index] = await Promise.all([first ? readRaw(first.id, rt) : null, first ? readNames(rt, room, day) : null, loadHighlights().catch(() => null)]);
      if (first) raws.set(first.id, raw?.raw_text || '');
    } catch { got = null; }
    if (me !== run || !panel.isConnected) return;
    if (!got) { body.innerHTML = failHtml({retry:'data-tgs-retry'}); return; }
    rows = got;
    panel.querySelector('[data-tgs-title]').textContent = oneLine(rows[0]?.room_label) || '텔레그램';
    body.innerHTML = rows.length ? rows.map(itemHtml).join('') : emptyHtml('남은 기록 없음');
    if (!first) return;
    const at = rowEl(first.id);
    drawRaw(at); at.open = true;
    if (first.id !== item) return;
    at.scrollIntoView({block:'start', behavior:'instant'}); at.querySelector('summary').focus({preventScroll:true});
    if (highlight) void revealMark(zoneOf(item), highlight, {final:true});
  }
}
