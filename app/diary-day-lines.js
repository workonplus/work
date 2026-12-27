// DAY-타임라인(요청 4520번, 고른 안 docs/design/approved/day-timeline.md): 하루 기록 날짜 화면의 [글｜그날 줄] 탭 중 '그날 줄' 칸.
// 그날 기록을 `시각 · 종류 글자 · 한 줄`로 시간순으로 보여 주기만 한다(쓰기·고치기·지우기 없음). 줄 목록은 day-timeline-model.mjs 한 곳.
// - 서버 줄: 읽기 함수 app_day_lines(내 작업공간 하나, 앱 잠금·운영자 기능·원장 S2는 서버가 거름 — 화면은 받은 줄만 그린다).
// - Google 일정·끝낸 할 일: 원본이 Google이라 '그날 맥락'·업무일지와 같은 읽기(diary-context.js 주 단위 기억, journal-data.js)로 받는다.
// - 마음(MIND-한장): 원본은 마음챙김이고 그날 것만 읽어(ctx.mind — mind-day.js) 종류 '마음'으로 함께 보인다. 누르면 마음챙김의 그 기록.
// - 읽기를 모두 받은 뒤 한 번에 그린다(늦게 온 일정이 끼어들며 줄이 밀리지 않게). 받는 동안은 회색 빈 줄(빈 날 '없음'과 다름).
// - 한 번 받은 날은 이 접속 동안 메모리에 둔다(같은 날을 다시 열어도 다시 받지 않는다. 오늘은 5분, 하루 기록이 바뀐 날은 다시 받는다). 기기 저장 없음.
// - 종류 줄: 글자만(공용 ④ button.ds-chip — 고른 것 굵게 + 아래 짧은 줄). [전체] 또는 종류 하나. 고른 종류는 이 접속 동안만 기억한다.
// - 줄을 누르면 원래 화면(일정·사업 보고·조직 기록은 이 화면 위 창, 통화·텔레그램·노트·할 일은 그 화면으로 — 뒤로가기 한 번이면 이 날 이 줄).
//   원장(사건·결정)·사업 기록 줄·업데이트는 보기만: 누르면 그 자리에서 펼친다(원장 화면·고치기 칸은 없다, AGENTS.md 2절).
//   약속 줄은 잊지 말기 '지난 약속'과 같이 누르면 약속 이력 한 장(요청 4696번), 펼치기는 줄 끝 표시.
import {timelineLines, groupCounts, visibleLines} from './day-timeline-model.mjs';
import {waitHtml, emptyHtml, failHtml} from './wait-state.js';
import {chevHtml} from './fold-chevron.mjs';
import {bindSideSwipe} from './side-swipe.js';
import {claimGesture} from './gesture-claim.js';
import {fullApp} from './my-features.js';
import {recordInner} from './day-record-line.js';

const RPC = '/rest/v1/rpc/app_day_lines';
const KEEP_DAYS = 14, TODAY_MS = 5 * 60 * 1000, TASKS_MS = 5 * 60 * 1000;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 이 화면 위에 창으로 여는 종류와 다른 화면으로 가는 종류. 그 밖(원장·사업 기록 줄·업데이트)은 여는 화면이 없어 그 자리에서 펼치기만 한다.
const OPENS = new Set(['habit', 'diary', 'photo', 'event', 'task', 'report', 'org', 'call', 'telegram', 'note', 'mind']);
const LEAVES = new Set(['habit', 'task', 'call', 'telegram', 'note', 'mind']);

/**
 * ctx: {rt, owner(): 주인 열쇠, today(): 오늘 날짜, showText(): [글] 탭으로, moveDay(step): 전날(-1)·다음 날(1), note(text): 한 줄 알림,
 *       mind(day): 그날 마음 줄 약속 {lines, failed}, mindHeld(day): 받아 둔 마음 줄(아직이면 null), openMind(kind, ref): 마음챙김의 그 기록}
 */
export function createDayLines(ctx) {
  const {rt} = ctx;
  const host = document.createElement('div');
  host.className = 'ddl'; host.dataset.diaryLines = '';
  const reads = new Map(); // 주인|날 → {p, at, sign, data}
  let tasksRead = null, shown = {key:'', state:''}, pick = 'all', back = null, seq = 0;
  const open = new Set(); // 펼친 줄(날|줄 열쇠)
  const isPromise = line => line.open.kind === 'ledger' && line.open.sub === 'commitment' && !!line.open.ref && !line.s2 && fullApp(rt); // S2(교섭·전략) 약속은 이 탭에서 제목만(설계 day-timeline.md) — 열지도 않는다
  const keyOf = day => `${ctx.owner()}|${day}`;

  async function readTasks(day) {
    const {readDoneTasksWindow, tasksOn, doneCoverFrom} = await import('./journal-data.js');
    if (!tasksRead || tasksRead.owner !== ctx.owner() || Date.now() - tasksRead.at > TASKS_MS) {
      const mine = tasksRead = {owner:ctx.owner(), at:Date.now(), p:readDoneTasksWindow(rt)};
      mine.p.catch(() => { if (tasksRead === mine) tasksRead = null; });
    }
    const got = await tasksRead.p;
    return day >= doneCoverFrom(got.days, ctx.today()) && day <= ctx.today() ? tasksOn(got.tasks, day) : [];
  }
  async function readDay(day) {
    const [server, events, tasks, life] = await Promise.allSettled([
      rt.api(RPC, {method:'POST', singleFlight:false, body:{p_day:day, p_kinds:null}}),
      import('./diary-context.js').then(m => m.readDayEvents(day, rt)),
      readTasks(day),
      import('./day-life-lines.js').then(m => m.readLifeLines(day, rt, {today:ctx.today()})),
    ]);
    if (server.status === 'rejected' || !Array.isArray(server.value?.lines)) throw server.reason || new Error('day_lines');
    return {server:server.value.lines, events:events.status === 'fulfilled' ? events.value : [], tasks:tasks.status === 'fulfilled' ? tasks.value : [],
      eventsFailed:events.status === 'rejected', life:life.status === 'fulfilled' ? life.value.lines : [], lifeFailed:life.status === 'rejected' || life.value.failed.length > 0};
  }
  // 그날 읽기(메모리에 한 벌). sign = 그날 하루 기록의 판(바뀌면 다시 받는다). 실패한 읽기는 기억하지 않는다.
  function reading(day, sign) {
    const key = keyOf(day), had = reads.get(key);
    const fresh = had && had.sign === sign && !(day === ctx.today() && Date.now() - had.at > TODAY_MS);
    if (fresh) { reads.delete(key); reads.set(key, had); return had; }
    const read = {p:null, at:Date.now(), sign, v:0, data:had?.data || null, mind:null, lines:[]};
    read.p = readDay(day).then(data => { read.data = data; read.v++; return data; });
    read.p.catch(() => { if (reads.get(key) === read) reads.delete(key); });
    reads.set(key, read);
    while (reads.size > KEEP_DAYS) reads.delete(reads.keys().next().value);
    return read;
  }

  const barHtml = (day, counts) => {
    const chip = (id, label) => `<button type="button" class="ds-chip" data-ddl-kind="${esc(id)}" aria-pressed="${String(pick === id)}">${esc(label)}</button>`;
    return `<div class="ddl-bar"><button type="button" class="icon-btn ddl-step" data-ddl-step="-1" aria-label="전날">‹</button><div class="ddl-kinds" role="group" aria-label="종류">${counts ? chip('all', '전체') + counts.map(c => chip(c.group, `${c.name} ${c.n}`)).join('') : ''}</div><button type="button" class="icon-btn ddl-step" data-ddl-step="1" aria-label="다음 날"${day >= ctx.today() ? ' disabled' : ''}>›</button></div>`;
  };
  const lineHtml = (day, line) => {
    const id = `${day}|${line.key}`, more = !!line.more, opens = OPENS.has(line.open.kind) || isPromise(line), on = open.has(id);
    const inner = recordInner(line, {kind:'ddl-kind', time:'ddl-time', text:'ddl-title'});
    const name = `${line.time ? line.time + ' ' : ''}${line.label} ${line.title}`;
    // 여는 화면이 있는 줄 = 누르면 그 화면. 없는 줄 = 펼칠 글이 있으면 누르면 펼침, 없으면 글자 줄.
    const main = opens ? `<button type="button" class="row-act ddl-line" data-ddl-open="${esc(line.key)}" aria-label="${esc(name)} 열기">${inner}</button>`
      : more ? `<button type="button" class="row-act ddl-line" data-ddl-more="${esc(line.key)}" aria-expanded="${String(on)}" aria-label="${esc(name)} 펼치기">${inner}</button>`
      : `<span class="ddl-line">${inner}</span>`;
    const fold = opens && more ? `<button type="button" class="icon-btn ddl-fold" data-ddl-more="${esc(line.key)}" aria-expanded="${String(on)}" aria-label="${esc(name)} 펼치기">${chevHtml(false)}</button>` : '';
    return `<li class="ddl-row" data-ddl-row="${esc(line.key)}" data-ddl-group="${esc(line.group)}"><div class="ddl-head">${main}${fold}</div>${more ? `<p class="ddl-more"${on ? '' : ' hidden'}>${esc(line.more)}</p>` : ''}</li>`;
  };
  function draw(day, read, state) {
    const sign = `${keyOf(day)}|${state}|${read.at}|${read.v}|${pick}|${JSON.stringify(read.mind)}`;
    if (shown.key === sign && host.childElementCount) return; // 같은 내용이면 칸을 갈지 않는다(다시 그리기로 흔들리지 않게)
    shown = {key:sign, state};
    if (state === 'wait') { host.innerHTML = barHtml(day, null) + waitHtml({rows:4}); return; }
    if (state === 'fail') { host.innerHTML = barHtml(day, null) + failHtml({retry:'data-ddl-retry'}); return; }
    const all = read.lines = timelineLines({...read.data, mind:read.mind?.lines || []}), counts = groupCounts(all);
    if (pick !== 'all' && !counts.some(c => c.group === pick)) pick = 'all'; // 그 종류가 없는 날은 전체
    const lines = pick === 'all' ? all : visibleLines(all, counts.filter(c => c.group !== pick).map(c => c.group));
    host.innerHTML = barHtml(day, all.length ? counts : null)
      + (all.length ? `<ul class="ddl-list drl-list" data-ddl-list>${lines.map(line => lineHtml(day, line)).join('')}</ul>` : emptyHtml('이 날 기록 없음', {attrs:'data-ddl-empty'}))
      + (read.data.eventsFailed ? '<p class="ddl-note" data-ddl-note>일정을 불러오지 못했어요</p>' : '')
      + (read.data.lifeFailed ? '<p class="ddl-note" data-ddl-note="life">생활 기록 일부를 불러오지 못했어요</p>' : '')
      + (read.mind?.failed ? '<p class="ddl-note" data-ddl-note="mind">마음을 불러오지 못했어요</p>' : '');
  }
  let at = {day:'', read:null}, mindTurn = 0; // mindTurn: 마음 줄을 마지막으로 물은 차례(늦게 온 앞 답이 새 답을 덮지 않게)
  /** slot: 그날 상세 안 자리. sign: 그날 하루 기록의 판. 같은 칸(host)을 옮겨 붙이므로 상세를 다시 그려도 줄은 그대로다. */
  function mount(slot, day, sign = '') {
    if (!slot || !day) return;
    if (host.parentElement !== slot) slot.replaceChildren(host);
    const read = reading(day, sign), run = ++seq;
    at = {day, read};
    const held = ctx.mindHeld?.(day) ?? (ctx.mind ? null : []);
    if (held) read.mind = {lines:held, failed:false};
    if (read.data && held) draw(day, read, 'ready'); else draw(day, read, 'wait');
    const turn = ++mindTurn, mind = Promise.resolve(ctx.mind?.(day) ?? read.mind).then(got => { if (turn === mindTurn) read.mind = got; });
    const settle = () => { if (run === seq && at.read === read && host.isConnected) { draw(day, read, 'ready'); arrive(day); } };
    Promise.all([read.p, mind]).then(settle, () => { if (run === seq && at.read === read) { if (read.data) draw(day, read, 'ready'); else draw(day, read, 'fail'); } });
  }
  // 다른 화면에서 뒤로 왔을 때: 누른 줄 자리로(그 줄에 초점). 한 번 쓰고 지운다.
  function arrive(day) {
    if (!back || back.day !== day || back.owner !== ctx.owner()) return;
    const row = [...host.querySelectorAll('[data-ddl-row]')].find(el => el.dataset.ddlRow === back.key);
    back = null;
    if (!row) return;
    row.scrollIntoView({block:'center', behavior:'instant'});
    row.querySelector('button')?.focus({preventScroll:true});
  }
  const lineOf = key => at.read?.lines.find(line => line.key === key) || null;
  function toggle(key) {
    const id = `${at.day}|${key}`, row = [...host.querySelectorAll('[data-ddl-row]')].find(el => el.dataset.ddlRow === key);
    if (!row) return;
    const on = !open.has(id);
    if (on) open.add(id); else open.delete(id);
    const more = row.querySelector('.ddl-more'); if (more) more.hidden = !on;
    row.querySelectorAll('[data-ddl-more]').forEach(b => b.setAttribute('aria-expanded', String(on)));
    shown.key = ''; // 다음 그리기는 펼침 상태를 다시 읽는다
  }
  async function openLine(line, trigger) {
    const o = line.open, day = at.day;
    if (LEAVES.has(o.kind)) back = {day, key:line.key, owner:ctx.owner()};
    let ok;
    if (o.kind === 'diary' || o.kind === 'photo') return ctx.showText();
    if (o.kind === 'event') ok = await (await import('./event-open.js')).openGoogleEvent(o.ref, o.sub);
    else if (isPromise(line)) ok = !!(await import('./promise-history.js')).openPromiseHistory({id:o.ref, title:line.title, trigger, rt, refocus:() => [...host.querySelectorAll('[data-ddl-open]')].find(b => b.dataset.ddlOpen === line.key)});
    else if (o.kind === 'report') ok = await (await import('./report-open.js')).openReport(o.ref).then(() => true);
    else if (o.kind === 'org') ok = await (await import('./link-open.js')).openOrgRecord(o.ref, {trigger});
    else if (o.kind === 'call') ok = await (await import('./source-open.js')).openCallSource(o.ref);
    else if (o.kind === 'mind') ok = await ctx.openMind(o.sub, o.ref);
    else if (o.kind === 'telegram') { const m = await import('./source-open.js'); ok = o.sub === 'mark' ? await m.openTelegramItem(o.ref) : await m.openTelegramSource(o.ref, day); }
    else if (o.kind === 'note') ok = await (await import('./source-open.js')).openNote(o.ref, {rt});
    else if (o.kind === 'habit') ok = await (await import('./source-open.js')).openHabitDay(o.ref, o.sub);
    else if (o.kind === 'task') { const [t, m] = await Promise.all([import('./basket-note-tasks.js'), import('./source-open.js')]); t.requestTaskOpen(o.ref, rt); ok = await m.openOnScreen('tasks'); }
    if (ok === false) { back = null; ctx.note('그 화면을 열지 못했어요. 다시 시도해 주세요.'); }
  }
  host.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !host.contains(button) || button.disabled) return;
    event.stopPropagation(); // 하루 기록 화면의 누름 처리기(diary.js)로 올라가지 않는다 — 이 칸의 단추는 여기서만 받는다
    if (button.dataset.ddlStep) return ctx.moveDay(Number(button.dataset.ddlStep));
    if (button.dataset.ddlKind) { pick = button.dataset.ddlKind; if (at.read?.data) draw(at.day, at.read, 'ready'); host.querySelector('[data-ddl-kind][aria-pressed="true"]')?.focus({preventScroll:true}); return; }
    if (button.hasAttribute('data-ddl-retry')) { reads.delete(keyOf(at.day)); shown.key = ''; return mount(host.parentElement, at.day, at.read?.sign || ''); }
    if (button.dataset.ddlMore) return toggle(button.dataset.ddlMore);
    const line = button.dataset.ddlOpen && lineOf(button.dataset.ddlOpen);
    if (line) void openLine(line, button).catch(() => { back = null; ctx.note('그 화면을 열지 못했어요. 다시 시도해 주세요.'); });
  });
  // ← → = 전날·다음 날(이 칸 안에 초점이 있을 때만, 글 쓰는 칸 아님).
  host.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    if (step > 0 && at.day >= ctx.today()) return;
    event.preventDefault(); ctx.moveDay(step);
    host.querySelector(`[data-ddl-step="${step}"]:not([disabled])`)?.focus({preventScroll:true});
  });
  // 좌우 밀기 = 전날·다음 날(공용 판정 side-swipe.js — 옆으로 굴러가는 종류 줄 위에서는 받지 않는다).
  // 이 칸에서 시작한 밀기는 이 칸 것이다: 손짓 주인 표에 적어 폰 하위 탭 줄 밀기(tab-swipe.js)가 같은 손짓으로 옆 화면에 가지 않게 한다.
  bindSideSwipe(host, {key:'ddlSwipe', onSwipe:dir => { claimGesture(); if (dir > 0 && at.day >= ctx.today()) return; ctx.moveDay(dir); }});

  return {
    host, mount,
    /** 다른 화면에서 돌아올 그 날(있으면 그 줄 자리로 간다). */
    returning:day => !!back && back.day === day && back.owner === ctx.owner(),
    /** 하루 기록이 잠겼다 → 그려 둔 마음 줄을 걷는다(가려진 화면에도 글을 남기지 않게). */
    shutMind() { mindTurn++; if (at.read?.data && host.isConnected) { at.read.mind = {lines:[], failed:false}; draw(at.day, at.read, 'ready'); } },
    /** 마음챙김 저장이 이 화면에 돌아온 뒤에 끝남 → 보이는 날의 마음 줄만 다시 읽어 맞춘다(그린 줄은 그대로 두고, 초점도 그 줄에). */
    refreshMind() {
      const {day, read} = at, turn = ++mindTurn;
      if (!read || !host.isConnected || !ctx.mind) return;
      void Promise.resolve(ctx.mind(day)).then(got => {
        if (turn !== mindTurn || at.read !== read || got.failed) return;
        read.mind = got;
        if (!read.data || !host.isConnected) return;
        const key = host.contains(document.activeElement) ? document.activeElement.closest('[data-ddl-row]')?.dataset.ddlRow : '';
        draw(day, read, 'ready');
        if (key && !host.contains(document.activeElement)) [...host.querySelectorAll('[data-ddl-row]')].find(el => el.dataset.ddlRow === key)?.querySelector('button')?.focus({preventScroll:true});
      });
    },
    /** 달력에서 일정이 바뀜 → 가진 것을 버리고 열려 있으면 다시 받는다. */
    forget() { reads.clear(); tasksRead = null; shown.key = ''; if (host.isConnected && at.day) mount(host.parentElement, at.day, at.read?.sign || ''); },
    reset() { reads.clear(); tasksRead = null; open.clear(); back = null; pick = 'all'; at = {day:'', read:null}; shown = {key:'', state:''}; host.replaceChildren(); },
  };
}
