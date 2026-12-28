// GOALS-TAB(설계 docs/design/goals-tab.md, 확정 docs/design/approved/goals-tab.md): '생활 › 준비' 칸 — #goalsView 안의 유일한 renderer.
// 목록(하는 중 · 쉬는 · 끝낸 · 휴지통) + 목표 한 장(다음 날짜 → 지금 할 것 → 단계(세로 줄) → 점검 → 진도 → 기록·자료). 폰은 목록 → 한 장, 넓은 화면은 두 칸(생활 공통 틀 .lw).
// 저장은 모두 서버(goal-data.js). 한 줄을 고치면 화면에 바로, 서버는 뒤에서. 저장이 실패하면 고친 글을 버리지 않고 '저장 안 됨'과 [다시 저장]을 보인다.
// 다른 기기가 먼저 고쳤으면 서버 값을 다시 읽고, 내가 고친 것은 알림의 [내 것으로 저장]으로 살린다(말없이 덮지도 버리지도 않는다). 기기 저장 없음.
// 할 일·일정의 원본은 Google: [할 일로]·[일정으로]는 이미 있는 할 일 창·일정 창을 열고, 거기서 저장된 것의 id만 이 목표에 이어 둔다.
// 늦어도 탓하지 않는다: 빨강·경고 그림·연속 며칠·밀림 숫자가 없다. 지난 날짜는 흐린 글자일 뿐이다.
import {ownerScope, todayKey} from './diary-data.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {notify, askText} from './small-notice.js';
import {askDate, askChoice} from './ask-pick.js';
import {openBottomSheet} from './bottom-sheet.js';
import {openRowMenu} from './row-menu.js';
import {createBackLayer} from './select-mode.js';
import {syncLifePanes} from './life-split.js';
import {TEMPLATES, EXAM_PRESETS, CHECK_STATES, JOB_STAGES, shapeOf, startsOf, presetOf, firstBody} from './goal-templates.mjs';
import {B, NOW_MAX, groups, stepsOf, atOf, stepState, dateText, nextDate, summaryLine, checkCount, pace, paceText, mockAvg, stageName, scoreOk, nowDone, ddLabel, mdLabel, daysLeft, officialDates, isDay, cleanName, cleanBody} from './goal-model.mjs';
import {listGoals, createGoal, patchGoal, purgeGoal, readExamDates, readTaskStates, readNoteTitles, GoalStale} from './goal-data.js';

const VIEW = 'goals';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`).slice(0, 12);
// 칸 차례가 달라도(서버 jsonb) 같은 값인지 본다.
const flat = v => (Array.isArray(v) ? v.map(flat) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, flat(v[k])])) : v ?? null);
const same = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));
const sameKey = (k, a, b) => (k === 'body' ? same(cleanBody(a), cleanBody(b)) : k === 'deleted_at' ? !a === !b : same(a, b));
const CHECK_TONES = ['', 'mid', 'ok'], CHECK_GROUPS = ['서류', '돈', '신청', '그 밖'];
const FOLDS = [['paused', '쉬는 목표'], ['done', '끝낸 목표'], ['trash', '휴지통']];

export function mountGoals(el, rt = window.KPTURuntime) {
  const S = {phase: 'idle', rows: [], open: null, file: null, tasks: null, titles: new Map(), seq: 0, scope: '', folds: new Set()};
  const dirty = new Map(), running = new Set(), unsent = new Set(); // 목표 id → 서버에 아직 안 간 칸 이름 / 지금 보내는 중인 목표 / 보내다 실패해 '저장 안 됨'인 목표
  el.innerHTML = '<div class="lw gl"><div class="lw-list" data-lw-list></div><div class="lw-detail" data-lw-detail hidden></div></div>';
  const frame = el.querySelector('.gl'), list = el.querySelector('[data-lw-list]'), detail = el.querySelector('[data-lw-detail]');
  const router = () => window.KPTURouter, here = () => router()?.current === VIEW, today = () => todayKey();
  const layer = createBackLayer('goals-one', {onBack: () => { if (S.open) shut({fromBack: true}); }});
  const goal = id => S.rows.find(g => g.id === id) || null, cur = () => goal(S.open);
  const official = g => officialDates(S.file, shapeOf(g.template, g.preset).official, today()).dates;
  const say = (text, opts) => notify(text, opts), fail = text => notify(text, {error: true, record: false});

  // ---------- 읽기 ----------
  async function load() {
    const seq = ++S.seq, scope = ownerScope(rt);
    if (S.scope !== scope) { S.scope = scope; S.phase = 'idle'; S.rows = []; S.open = null; S.tasks = null; S.titles = new Map(); dirty.clear(); unsent.clear(); layer.sync(false); }
    if (S.phase !== 'ready') { S.phase = 'loading'; draw(); }
    try {
      // 목록·공식 날짜·이어 둔 할 일 상태를 다 받은 뒤 한 번에 그린다(늦게 온 값으로 줄이 바뀌지 않게).
      const [rows, file] = await Promise.all([listGoals(rt), readExamDates()]);
      const linked = rows.some(g => !g.deleted_at && (g.body?.now || []).some(x => x.task?.id));
      const noteIds = rows.flatMap(g => (g.body?.links || []).filter(l => l.k === 'note').map(l => l.id));
      const [tasks, titles] = await Promise.all([linked ? readTaskStates(rt) : null, readNoteTitles(noteIds, rt)]);
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      // 보내는 중이거나 아직 못 보낸 목표, 읽는 사이 저장이 끝나 이 답보다 새 판인 목표는 화면 값을 그대로 둔다. 판 번호만 새것으로 올리면
      // 다른 기기가 고친 것을 말없이 덮으므로 판도 건드리지 않는다(그때는 저장이 '먼저 바뀜'으로 거절된다).
      S.rows = rows.map(g => { const mine = goal(g.id); return mine && (running.has(g.id) || dirty.get(g.id)?.size || mine.rev > g.rev) ? mine : g; }); S.file = file; S.tasks = tasks; S.titles = titles; S.phase = 'ready';
    } catch {
      if (seq !== S.seq || scope !== ownerScope(rt)) return;
      if (S.phase !== 'ready') { S.phase = 'fail'; draw(); return; }
      fail('준비 칸을 다시 읽지 못했어요');
    }
    if (S.open && (!cur() || cur().deleted_at)) shut();
    for (const id of [...unsent]) void flush(id); // 다시 들어오면 못 보낸 것을 한 번 더 보낸다
    if (here() && resolveOpen()) return;
    draw();
  }
  // 주소가 말하는 목표(?goal=<id>)를 연다 — 이 화면이 보이는 동안에만(뒤로가기 겹은 보이는 화면의 것).
  function resolveOpen() {
    const at = router()?.place?.(VIEW) || {};
    if (S.open || !at.goal) return false;
    if (!goal(at.goal) || goal(at.goal).deleted_at) { if (S.phase === 'ready') { setPlace(); notify('목표를 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.', {record: false}); } return false; }
    show(at.goal, {focus: false}); return true;
  }

  // ---------- 쓰기(바로 반영, 서버는 뒤에서) ----------
  // 목표 하나의 서버 쓰기는 한 번에 하나: 보내는 동안 더 고친 칸은 끝난 뒤 한 번에 모아 보낸다(판 번호가 서로 부딪히지 않게).
  async function flush(id) {
    if (running.has(id)) return;
    const scope = ownerScope(rt); let sending = {};
    running.add(id);
    try {
      while (dirty.get(id)?.size) {
        const g = goal(id); if (!g) { dirty.delete(id); break; }
        // 휴지통에서 꺼내기는 따로 먼저(서버는 휴지통에 든 줄의 다른 칸을 고치지 못하게 한다).
        const all = [...dirty.get(id)], keys = all.includes('deleted_at') && !g.deleted_at ? ['deleted_at'] : all;
        sending = Object.fromEntries(keys.map(k => [k, g[k]]));
        dirty.set(id, new Set(all.filter(k => !keys.includes(k))));
        const row = await patchGoal(g, sending, rt);
        if (scope !== ownerScope(rt)) return;
        sending = {};
        const now = goal(id); if (now) now.rev = row.rev;
      }
      if (unsent.delete(id)) draw();
    } catch (error) {
      if (scope !== ownerScope(rt)) return;
      const keys = new Set([...Object.keys(sending), ...(dirty.get(id) || [])]), g = goal(id);
      if (error instanceof GoalStale) {
        const mine = g ? Object.fromEntries([...keys].map(k => [k, g[k]])) : {};
        dirty.delete(id); unsent.delete(id); running.delete(id);
        await load();
        const now = goal(id);
        // 다시 읽지 못했으면 버리지 않고 못 보낸 것으로 남긴다.
        if (now && now.rev === g?.rev) { dirty.set(id, keys); unsent.add(id); draw(); return; }
        // 답만 못 받았을 뿐 내가 보낸 것이 이미 들어가 있으면 알릴 것이 없다.
        if (now && [...keys].every(k => sameKey(k, now[k], mine[k]))) return;
        const keep = now && !now.deleted_at && keys.size ? [{label: '내 것으로 저장', run: ({close}) => { close?.(); set(id, mine); }}] : [];
        notify('다른 기기에서 바뀌어 다시 불러왔어요', {error: true, record: false, actions: keep, ...(keep.length ? {ms: 12000} : {})});
        return;
      }
      dirty.set(id, keys); unsent.add(id); draw(); // 쓴 글은 그대로 두고 '저장 안 됨'을 보인다
      notify('저장하지 못했어요', {error: true, record: false, actions: [{label: '다시 저장', run: ({close}) => { close?.(); void flush(id); }}]});
    } finally { running.delete(id); }
  }
  function set(id, patch) {
    const g = goal(id); if (!g) return;
    Object.assign(g, patch);
    const keys = dirty.get(id) || new Set(); for (const k of Object.keys(patch)) keys.add(k); dirty.set(id, keys);
    draw(); void flush(id);
  }
  // 내용(body) 바꾸기. text를 주면 알림 + [되돌리기](바꾸기 전 내용으로).
  function edit(id, fn, text = '') {
    const g = goal(id); if (!g) return;
    const before = g.body, next = fn(before || {});
    if (next === before) return;
    set(id, {body: next});
    if (text) say(text, {undo: () => undoBody(id, before, next)});
  }
  // 되돌리기: 그때 바꾼 칸만 옛것으로(그 뒤에 고친 다른 칸은 남긴다). 그 칸이 그사이 또 바뀌었으면 덮지 않는다.
  function undoBody(id, before, next, more = {}) {
    const g = goal(id); if (!g) return true;
    const was = cleanBody(before), did = cleanBody(next), now = cleanBody(g.body), back = {...g.body};
    for (const k of new Set([...Object.keys(was), ...Object.keys(did)])) {
      if (same(was[k], did[k])) continue;
      if (!same(now[k], did[k])) return {status: 'conflict'};
      if (before && k in before) back[k] = before[k]; else delete back[k];
    }
    set(id, {...more, body: back}); return true;
  }
  const settled = async id => { while (running.has(id)) await new Promise(r => setTimeout(r, 30)); };

  // ---------- 그리기: 목록 ----------
  function rowHtml(g) {
    const off = official(g), nx = g.status === 'active' && !g.deleted_at ? nextDate(g, today(), off) : null;
    return `<div class="gl-row${g.id === S.open ? ' is-on' : ''}" data-lw-card data-gl-row="${esc(g.id)}"><button type="button" class="row-act gl-open" data-gl-open="${esc(g.id)}"><span class="gl-main"><span class="gl-nm">${esc(g.name)}</span><span class="gl-mt">${esc(unsent.has(g.id) ? '저장 안 됨' : g.deleted_at ? '휴지통' : summaryLine(g, off))}</span></span>`
      + `${nx ? `<span class="gl-dd">${esc(ddLabel(nx.a, today()))}<small>${esc(mdLabel(nx.a))}</small></span>` : ''}</button>`
      + (g.deleted_at ? `<span class="gl-row-acts"><button type="button" class="row-act" data-gl-restore="${esc(g.id)}">되살리기</button><button type="button" class="row-act" data-gl-purge="${esc(g.id)}">영구 삭제</button></span>` : '') + '</div>';
  }
  function drawList() {
    if (S.phase === 'loading' || S.phase === 'idle') { list.innerHTML = waitHtml({rows: 3}); return; }
    if (S.phase === 'fail') { list.innerHTML = failHtml({retry: 'data-gl-retry'}); return; }
    const G = groups(S.rows);
    let html = '<div class="gl-head"><button type="button" class="row-act gl-add" data-gl-new><span aria-hidden="true">＋</span> 새 목표</button></div>';
    html += G.active.length ? `<div class="gl-list" role="list">${G.active.map(rowHtml).join('')}</div>` : emptyHtml('아직 목표가 없어요');
    for (const [key, label] of FOLDS) if (G[key].length) html += `<details class="gl-fold" data-gl-fold="${key}"${S.folds.has(key) ? ' open' : ''}><summary>${label} ${G[key].length}</summary><div class="gl-list" role="list">${G[key].map(rowHtml).join('')}</div></details>`;
    list.innerHTML = html;
  }

  // ---------- 그리기: 한 장 ----------
  const sec = (title, right, inner, attr = '') => `<section class="gl-sec"${attr}><div class="gl-sh"><h3 class="gl-h">${title}</h3><span class="gl-r">${right || ''}</span></div>${inner}</section>`;
  const small = (label, attr) => `<button type="button" class="row-act gl-sm" ${attr}>${label}</button>`;
  function nowHtml(g) {
    const items = g.body?.now || [];
    const rows = items.map((x, i) => {
      const done = nowDone(x, S.tasks), tied = !!x.task?.id;
      return `<div class="gl-ln${done ? ' is-done' : ''}"><button type="button" class="icon-btn gl-ck${done ? ' is-on' : ''}" data-gl-now-done="${i}" aria-pressed="${done}" aria-label="${done ? '했음 취소' : '했음'}: ${esc(x.t)}"${tied ? ' data-gl-tied' : ''}>${done ? '✓' : ''}</button>`
        + `<button type="button" class="row-act gl-tx gl-tx-btn" data-gl-now-edit="${i}">${esc(x.t)}${x.due ? `<small>${esc(mdLabel(x.due))} · ${esc(ddLabel(x.due, today()))}</small>` : ''}</button>`
        + (tied ? `<button type="button" class="row-act gl-sm gl-linked" data-gl-task-open="${i}">할 일에 있음 ↗</button>` : small('할 일로', `data-gl-to-task="${i}"`)) + '</div>';
    }).join('');
    return sec('지금 할 것', items.length < NOW_MAX ? small('＋ 추가', 'data-gl-now-add') : '', `<div class="gl-box">${rows || emptyHtml('비어 있어요')}</div>`, ' data-gl-sec="now"');
  }
  function stepsHtml(g) {
    const steps = stepsOf(g, official(g)), starts = startsOf(g.template, g.preset), at = atOf(g), own = !shapeOf(g.template, g.preset).steps;
    const st = starts.find(s => s.id === g.body?.start) || starts[0];
    const pick = starts.length ? `<button type="button" class="ds-pick gl-pick" data-gl-start aria-label="시작 단계: ${esc(st.label)}">${esc(st.label)}</button>`
      : (g.status === 'active' && at < steps.length - 1 ? small('다음 단계로', 'data-gl-advance') : '') + (own ? small('＋ 단계', 'data-gl-step-add') : '');
    const body = steps.map((s, i) => {
      const state = stepState(g, i);
      return `<div class="gl-st is-${state}"><span class="gl-dot" aria-hidden="true"></span><div class="gl-st-in"><div>${own || (!starts.length && g.status === 'active' && state !== 'now') ? `<button type="button" class="row-act gl-sn gl-tx-btn" data-gl-step-name="${i}">${esc(s.n)}</button>` : `<span class="gl-sn">${esc(s.n)}</span>`} <span class="gl-sm-t">${state === 'now' ? '지금' : state === 'done' ? '지남' : ''}${s.m ? (state === 'next' ? '' : ' · ') + esc(s.m) : ''}</span></div>`
        + `<div class="gl-dts">${s.d.map(x => `<button type="button" class="row-act gl-dt${x.a ? (daysLeft(x.b || x.a, today()) < 0 ? ' is-past' : '') : ' is-na'}" data-gl-date="${esc(x.key)}" aria-label="${esc(`${s.n} ${x.k} ${dateText(x, g)}`.replace(/\s+/g, ' '))}">${x.k ? `<span class="gl-k">${esc(x.k)}</span>` : ''}${esc(dateText(x, g))}${x.cal ? '<span class="gl-cal" title="일정에 있음" aria-label="일정에 있음">▣</span>' : ''}</button>`).join('')}</div></div></div>`;
    }).join('');
    return sec('단계', pick, `<div class="gl-box gl-tl">${body || emptyHtml('단계가 없어요')}</div>`, ' data-gl-sec="steps"');
  }
  function checkHtml(g) {
    const rows = g.body?.check || [], n = checkCount(g);
    // 묶음 차례는 늘 같고 같은 묶음은 한 번만(나중에 더하거나 묶음을 바꾼 줄도 제 묶음 아래). 칸 묶음은 공용 ⑤ 작은 판 그대로, 뜻 색만 data-seg-tone.
    let html = '';
    const has = new Set(rows.map(c => c.g));
    for (const name of new Set([...CHECK_GROUPS.filter(x => has.has(x)), ...has])) {
      html += `<div class="gl-grp">${esc(name)}</div>`;
      rows.forEach((c, i) => { if (c.g === name) html += `<div class="gl-ln"><button type="button" class="row-act gl-tx gl-tx-btn" data-gl-check-edit="${i}">${esc(c.t)}</button><span class="ds-seg ds-seg-sm ds-seg-meta" role="group" aria-label="${esc(c.t)}">${CHECK_STATES.map((t, s) => `<button type="button" class="ds-seg-btn"${CHECK_TONES[s] ? ` data-seg-tone="${CHECK_TONES[s]}"` : ''} data-gl-check="${i}.${s}" aria-pressed="${c.s === s}">${t}</button>`).join('')}</span></div>`; });
    }
    return sec(rows.length ? `점검 ${n.done}/${n.total}` : '점검', small('＋ 추가', 'data-gl-check-add'), rows.length ? `<div class="gl-box">${html}</div>` : '', ' data-gl-sec="check"');
  }
  function progHtml(g) {
    const rows = g.body?.prog || [], p = pace(g, today()), shape = shapeOf(g.template, g.preset), to = g.body?.plan?.to;
    const lines = rows.map((x, i) => `<div class="gl-ln gl-pg"><button type="button" class="row-act gl-pn gl-tx-btn" data-gl-prog-edit="${i}">${esc(x.n)}</button><span class="gl-pbar" role="img" aria-label="${esc(x.done)}/${esc(x.total)}${esc(x.u)}"><i style="width:${Math.min(100, x.total ? x.done / x.total * 100 : 0)}%"></i></span><span class="gl-pv">${esc(x.done)} / ${esc(x.total)}${esc(x.u)}</span>`
      + `<span class="gl-pm"><button type="button" class="icon-btn gl-step" data-gl-prog="${i}.-1" aria-label="${esc(x.n)} 줄이기">−</button><button type="button" class="icon-btn gl-step" data-gl-prog="${i}.1" aria-label="${esc(x.n)} 늘리기">＋</button></span></div>`).join('');
    const foot = rows.some(x => !x.fixed) ? `<div class="gl-late"><span data-gl-pace>${esc(p ? paceText(p) : to ? '다 했어요' : '끝 날을 정하면 한 주에 할 양을 알려 줘요')}</span>${small(to ? `끝 날 ${mdLabel(to)}` : '끝 날 정하기', 'data-gl-plan-to')}${p?.behind > 0 ? '<button type="button" class="row-act gl-sm gl-strong" data-gl-replan>남은 날에 다시 나누기</button>' : ''}</div>` : '';
    let mock = '';
    if (shape.mocks) {
      const ms = g.body?.mocks || [];
      mock = `<div class="gl-sh gl-sub"><h3 class="gl-h">모의고사</h3><span class="gl-r">${small('＋ 점수', 'data-gl-mock')}</span></div><div class="gl-box">${ms.length
        ? `<table class="gl-sc"><thead><tr><th>날짜</th>${shape.short.map(s => `<th>${esc(s)}</th>`).join('')}<th>평균</th></tr></thead><tbody>${ms.map((m, i) => `<tr><td><button type="button" class="row-act gl-dt" data-gl-mock-edit="${i}">${esc(mdLabel(m.d))}</button></td>${shape.short.map((_, j) => `<td>${esc(m.s[j] ?? '')}</td>`).join('')}<td>${mockAvg(m)}</td></tr>`).join('')}</tbody></table>`
        : emptyHtml('아직 점수가 없어요')}</div>`;
    }
    return sec('진도', small('＋ 추가', 'data-gl-prog-add'), (rows.length ? `<div class="gl-box">${lines}${foot}</div>` : '') + mock, ' data-gl-sec="prog"');
  }
  function jobHtml(g) {
    if (!shapeOf(g.template, g.preset).apps) return '';
    const apps = g.body?.apps || [], docs = g.body?.docs || [];
    const due = a => (a.due ? `${mdLabel(a.due)}${a.stage < 2 ? ` · ${ddLabel(a.due, today())}` : ''}` : '날짜 없음');
    const rows = apps.map((a, i) => `<button type="button" class="row-act gl-ap" data-gl-app="${i}"><span class="gl-ap-w gl-nm">${esc(a.co)}</span><span class="gl-ap-w">${esc(a.pos)}</span><span class="gl-ap-w">${esc(due(a))}</span><span class="gl-ap-w">${esc(stageName(a.stage))}</span><span class="gl-ap-w">${esc(a.next)}</span>`
      + `<span class="gl-ap-n"><span class="gl-a1"><span class="gl-nm">${esc(a.co)}</span><span class="gl-mt">${esc(a.pos)}</span></span><span class="gl-a2">${esc([stageName(a.stage), `마감 ${due(a)}`, a.next].filter(Boolean).join(' · '))}</span></span></button>`).join('');
    const docRows = docs.map((d, i) => `<div class="gl-ln"><button type="button" class="row-act gl-tx gl-tx-btn" data-gl-doc-edit="${i}">${esc(d.n)}<small>${esc(d.v)}판${d.d ? ` · ${esc(mdLabel(d.d))}` : ''} · 낸 곳 ${esc(d.used)}</small></button>${small('＋ 새 판', `data-gl-doc="${i}"`)}</div>`).join('');
    return sec(`지원한 곳 ${apps.length}`, small('＋ 추가', 'data-gl-app-add'), `<div class="gl-box gl-aps">${apps.length ? `<div class="gl-ap gl-ap-hd"><span>회사</span><span>자리</span><span>마감</span><span>지금 단계</span><span>다음 할 것</span></div>${rows}` : emptyHtml('아직 지원한 곳이 없어요')}</div>`, ' data-gl-sec="apps"')
      + sec('서류 판', small('＋ 추가', 'data-gl-doc-add'), docs.length ? `<div class="gl-box">${docRows}</div>` : '', ' data-gl-sec="docs"');
  }
  function linksHtml(g) {
    const links = g.body?.links || [];
    const rows = links.map((l, i) => { const name = l.k === 'note' ? S.titles.get(l.id) || '찾을 수 없는 노트' : '파일';
      return `<div class="gl-ln">${l.k === 'note' && S.titles.has(l.id) ? `<a class="gl-tx gl-link" href="./?view=basket&note=${encodeURIComponent(l.id)}" data-gl-note="${esc(l.id)}">${esc(name)}</a>` : `<span class="gl-tx gl-faint">${esc(name)}</span>`}<button type="button" class="icon-btn gl-x" data-gl-unlink="${i}" aria-label="연결 끊기: ${esc(name)}">✕</button></div>`; }).join('');
    return sec('기록·자료', small('＋ 노트', 'data-gl-link-note'), `<div class="gl-box">${rows || emptyHtml('이은 노트가 없어요')}</div>`, ' data-gl-sec="links"');
  }
  function drawOne() {
    const g = cur(), on = !!g && S.phase === 'ready';
    syncLifePanes(frame, VIEW, on);
    if (!on) { detail.innerHTML = ''; return; }
    const nx = g.status === 'active' ? nextDate(g, today(), official(g)) : null;
    const tag = g.status === 'paused' ? '쉬는 중' : g.status === 'done' ? '끝냄' : '';
    const keep = detail.scrollTop;
    detail.innerHTML = `<div class="gl-top"><button type="button" class="icon-btn" data-gl-back aria-label="목록으로">‹</button><h2 class="gl-name">${esc(g.name)}</h2>${tag ? `<span class="gl-tag">${tag}</span>` : ''}<button type="button" class="icon-btn" data-gl-more aria-label="${esc(g.name)} 메뉴" aria-haspopup="true"><span class="more-dots" aria-hidden="true">⋯</span></button></div>`
      + (unsent.has(g.id) ? '<div class="gl-late" data-gl-unsent role="status"><span>저장 안 됨</span><button type="button" class="row-act gl-sm gl-strong" data-gl-resend>다시 저장</button></div>' : '')
      + `<div class="gl-one">${nx ? `<p class="gl-hero"><b>${esc(ddLabel(nx.a, today()))}</b><span>${esc(nx.label)} · ${esc(mdLabel(nx.a))}</span></p>` : ''}`
      + nowHtml(g) + stepsHtml(g) + jobHtml(g) + checkHtml(g) + progHtml(g) + linksHtml(g) + '</div>';
    detail.scrollTop = keep;
  }
  function draw() { drawList(); drawOne(); }

  // ---------- 한 장 열고 닫기(뒤로가기 한 겹) ----------
  const setPlace = () => router()?.setPlace?.(VIEW, {goal: S.open || null});
  function show(id, {focus = true} = {}) {
    if (!goal(id)) return;
    S.open = id; layer.sync(true); setPlace(); draw(); detail.scrollTop = 0;
    if (focus) detail.querySelector('[data-gl-back]')?.focus({preventScroll: true});
  }
  function shut({fromBack = false} = {}) {
    const was = S.open; S.open = null; layer.close({fromBack});
    if (fromBack) setPlace(); else void layer.settled?.().then(() => { if (here() && !S.open) setPlace(); });
    draw();
    if (was) list.querySelector(`[data-gl-open="${CSS.escape(was)}"]`)?.focus({preventScroll: true});
  }

  // ---------- 판(새 목표 · 지원한 곳 · 모의고사 점수 · 진도 줄 · 노트 선택) ----------
  const chips = (name, items, on) => `<span class="gl-chips" role="group" data-gl-chips="${name}">${items.map(it => `<button type="button" class="ds-chip gl-chip" data-gl-chip="${esc(it.id)}" aria-pressed="${it.id === on}">${esc(it.label)}</button>`).join('')}</span>`;
  // 글 칸은 <label>로 감싸고, 고르는 칩 묶음은 이름 붙은 묶음(role=group)으로 둔다.
  const field = (label, inner) => (inner.startsWith('<span class="gl-chips"') ? `<div class="gl-f"><span class="gl-lb">${label}</span>${inner.replace('role="group"', `role="group" aria-label="${label}"`)}</div>` : `<label class="gl-f"><span class="gl-lb">${label}</span>${inner}</label>`);
  const acts = (ok = '저장', extra = '') => `<div class="gl-acts">${extra}<button type="button" class="secondary" data-gl-cancel>취소</button><button type="button" class="primary" data-gl-save>${ok}</button></div>`;
  function openForm({id, label, html, trigger, onSave, onExtra = null, extra = '', ready = () => true, check = () => ''}) { // check = 저장 전에 막을 까닭 한 줄(없으면 '')
    const sheet = openBottomSheet({id, className: 'gl-sheet', label, html: `<h2 class="gl-sheet-h">${esc(label)}</h2>${html}${acts('저장', extra ? `<button type="button" class="row-act gl-left" data-gl-extra>${extra}</button>` : '')}`, trigger, onClick: async (button) => {
      if (button.matches('[data-gl-cancel]')) return void sheet.close();
      if (button.matches('[data-gl-chip]')) { for (const b of button.parentElement.children) b.setAttribute('aria-pressed', String(b === button)); sync(); return; }
      if (button.matches('[data-gl-extra]')) { await sheet.close(); onExtra?.(); return; }
      if (button.matches('[data-gl-save]') && ready(sheet.panel)) { const why = check(sheet.panel); if (why) { notify(why, {error: true, record: false}); return; } const got = onSave(sheet.panel); await sheet.close(); await got; }
    }});
    const sync = () => { const b = sheet.panel.querySelector('[data-gl-save]'); if (b) b.disabled = !ready(sheet.panel); sheet.panel.dispatchEvent(new CustomEvent('gl-sync')); };
    sheet.panel.addEventListener('input', sync);
    sheet.panel.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input') && ready(sheet.panel)) { e.preventDefault(); sheet.panel.querySelector('[data-gl-save]')?.click(); } });
    sync();
    sheet.panel.querySelector('input:not([type=date])')?.focus({preventScroll: true});
    return sheet;
  }
  const val = (panel, name) => panel.querySelector(`[name="${name}"]`)?.value ?? '';
  const picked = (panel, name) => panel.querySelector(`[data-gl-chips="${name}"] [aria-pressed="true"]`)?.dataset.glChip || '';

  // keep: 만들지 못했을 때 쓰던 이름과 고른 것으로 같은 창을 다시 연다.
  function newGoal(trigger, keep = {}) {
    const html = field('틀', chips('tpl', TEMPLATES, keep.template || 'exam'))
      + `<div data-gl-if="exam">${field('시험', chips('preset', EXAM_PRESETS, keep.preset || 'tree_doctor'))}</div>`
      + `<div data-gl-if="tree">${field('시작 단계', chips('start', startsOf('exam', 'tree_doctor'), keep.start || 'elig'))}</div>`
      + field('이름', `<input type="text" name="name" maxlength="80" value="${esc(keep.name || '')}" autocomplete="off" enterkeyhint="done">`);
    const sheet = openForm({id: 'goalNewSheet', label: '새 목표', html, trigger, ready: p => !!cleanName(val(p, 'name')), onSave: async p => {
      const template = picked(p, 'tpl') || 'blank', preset = presetOf(template, picked(p, 'preset')), name = cleanName(val(p, 'name')), start = picked(p, 'start'), scope = ownerScope(rt);
      try {
        const row = await createGoal({name, template, preset, body: firstBody(template, preset, {start, today: today(), uid})}, rt);
        if (scope !== ownerScope(rt)) return;
        S.seq++; S.rows.push(row); show(row.id); // 먼저 시작한 읽기의 답에는 새 줄이 없으므로 버린다 say('목표를 만들었어요');
      } catch (error) { fail(/GOAL_FULL/.test(String(error?.message)) ? '목표는 200개까지예요' : '목표를 만들지 못했어요');
        if (scope === ownerScope(rt) && here()) newGoal(trigger, {template, preset: picked(p, 'preset'), start, name}); }
    }});
    const cond = () => { const t = picked(sheet.panel, 'tpl'), tree = t === 'exam' && picked(sheet.panel, 'preset') === 'tree_doctor';
      sheet.panel.querySelector('[data-gl-if="exam"]').hidden = t !== 'exam'; sheet.panel.querySelector('[data-gl-if="tree"]').hidden = !tree; };
    sheet.panel.addEventListener('gl-sync', cond); cond();
  }
  function appForm(g, i, trigger) {
    const a = i == null ? {co: '', pos: '', due: '', stage: 0, next: ''} : g.body.apps[i];
    const html = field('회사', `<input type="text" name="co" maxlength="60" value="${esc(a.co)}" autocomplete="off">`) + field('자리', `<input type="text" name="pos" maxlength="60" value="${esc(a.pos)}" autocomplete="off">`)
      + field('마감', `<input type="date" name="due" value="${esc(a.due)}">`) + field('지금 단계', chips('stage', JOB_STAGES.map((label, id) => ({id: String(id), label})), String(a.stage)))
      + field('다음 할 것', `<input type="text" name="next" maxlength="200" value="${esc(a.next)}" autocomplete="off">`);
    openForm({id: 'goalAppSheet', label: i == null ? '지원한 곳 추가' : '지원한 곳', html, trigger, extra: i == null ? '' : '삭제', ready: p => !!val(p, 'co').trim(),
      onSave: p => edit(g.id, b => B.appSave(b, i, {co: val(p, 'co'), pos: val(p, 'pos'), due: val(p, 'due'), stage: picked(p, 'stage'), next: val(p, 'next')})),
      onExtra: () => edit(g.id, b => B.appDrop(b, i), '삭제했어요')});
  }
  function docForm(g, i, trigger) {
    const d = i == null ? {n: '', v: 1, d: today(), used: 0} : g.body.docs[i];
    const html = field('이름', `<input type="text" name="n" maxlength="40" value="${esc(d.n)}" autocomplete="off">`) + field('판', `<input type="number" inputmode="numeric" min="1" max="999" name="v" value="${esc(d.v)}">`)
      + field('날짜', `<input type="date" name="d" value="${esc(d.d)}">`) + field('낸 곳', `<input type="number" inputmode="numeric" min="0" max="999" name="used" value="${esc(d.used)}">`);
    openForm({id: 'goalDocSheet', label: i == null ? '서류 추가' : '서류', html, trigger, extra: i == null ? '' : '삭제', ready: p => !!val(p, 'n').trim(),
      onSave: p => edit(g.id, b => B.docSave(b, i, {n: val(p, 'n'), v: val(p, 'v'), d: val(p, 'd'), used: val(p, 'used')})),
      onExtra: () => edit(g.id, b => B.docDrop(b, i), '삭제했어요')});
  }
  function mockForm(g, i, trigger) {
    const short = shapeOf(g.template, g.preset).short, m = i == null ? {d: today(), s: []} : g.body.mocks[i];
    const html = field('날짜', `<input type="date" name="d" value="${esc(m.d)}">`) + `<div class="gl-sc5">${short.map((s, j) => `<label><span>${esc(s)}</span><input type="number" inputmode="decimal" min="0" max="100" step="any" name="s${j}" value="${esc(m.s[j] ?? '')}"></label>`).join('')}</div>`;
    openForm({id: 'goalMockSheet', label: '모의고사 점수', html, trigger, extra: i == null ? '' : '삭제', ready: p => isDay(val(p, 'd')) && short.every((_, j) => val(p, `s${j}`) !== ''),
      check: p => short.every((_, j) => scoreOk(val(p, `s${j}`))) ? '' : '점수는 0~100으로, 소수는 둘째 자리까지 적어 주세요.',
      onSave: p => { const s = short.map((_, j) => val(p, `s${j}`)); edit(g.id, b => (i == null ? B.mockAdd(b, val(p, 'd'), s) : B.mockSet(b, i, val(p, 'd'), s)), i == null ? '점수를 넣었어요' : ''); },
      onExtra: () => edit(g.id, b => B.mockDrop(b, i), '삭제했어요')});
  }
  function progForm(g, i, trigger) {
    const x = i == null ? {n: '', u: '개', total: 10} : g.body.prog[i];
    const html = field('이름', `<input type="text" name="n" maxlength="40" value="${esc(x.n)}" autocomplete="off">`) + field('전체 양', `<input type="number" inputmode="numeric" min="1" max="99999" name="total" value="${esc(x.total)}">`) + field('단위', `<input type="text" name="u" maxlength="8" value="${esc(x.u)}" autocomplete="off">`);
    openForm({id: 'goalProgSheet', label: i == null ? '진도 줄 추가' : '진도 줄', html, trigger, extra: i == null ? '' : '삭제', onExtra: () => edit(g.id, b => B.progDrop(b, i), '삭제했어요'), ready: p => !!val(p, 'n').trim() && Number(val(p, 'total')) >= 1,
      onSave: p => edit(g.id, b => (i == null ? B.progAdd(b, {n: val(p, 'n'), u: val(p, 'u'), total: val(p, 'total')}) : B.progSet(b, i, {n: val(p, 'n'), u: val(p, 'u'), total: val(p, 'total')})))});
  }
  // 날짜 판: 날짜(달력) 수정 · 비우기 · [일정으로](이미 있는 일정 창). 일정으로 보낸 날짜에만 달력 표시가 붙는다.
  async function datePanel(g, key, trigger) {
    const x = stepsOf(g, official(g)).flatMap(s => s.d.map(d => ({...d, step: s.n}))).find(d => d.key === key); if (!x) return;
    const name = `${x.step} ${x.k}`.trim();
    const choice = await askChoice(trigger, {text: `${name} · ${dateText(x, g)}`, choices: [
      {value: 'set', label: x.a ? '날짜 바꾸기' : '날짜 정하기'},
      ...(x.a ? [{value: 'end', label: x.b ? '끝 날 바꾸기' : '끝 날 더하기'}] : []),
      ...(x.own && x.b ? [{value: 'noend', label: '끝 날 삭제'}] : []),
      ...(x.own ? [{value: 'clear', label: '내가 정한 날짜 삭제'}] : []),
      ...(x.a && !x.cal ? [{value: 'cal', label: '일정으로', note: '일정 창에서 저장해야 만들어져요'}] : []),
      ...(x.cal ? [{value: 'uncal', label: '일정 연결 끊기', note: '일정은 그대로 남아요'}] : [])]});
    if (choice === 'set') { const d = await askDate(trigger, {text: name, value: x.a || today()}); if (d) edit(g.id, b => B.date(b, key, d, x.b && x.b > d ? x.b : '')); }
    else if (choice === 'end') { const d = await askDate(trigger, {text: `${name} 끝 날`, value: x.b || x.a}); if (d && d > x.a) edit(g.id, b => B.date(b, key, x.a, d)); else if (d) fail('끝 날은 시작 날 뒤여야 해요'); }
    else if (choice === 'noend') edit(g.id, b => B.date(b, key, x.a, ''), '끝 날을 삭제했어요');
    else if (choice === 'clear') edit(g.id, b => B.date(b, key, '', ''), '날짜를 삭제했어요');
    else if (choice === 'uncal') edit(g.id, b => B.cal(b, key, ''), '일정 연결을 끊었어요');
    else if (choice === 'cal') {
      try { if (!window.KPTUEventCreate?.open) await window.KPTUViewLoader?.prepare?.('calendar'); } catch { /* 아래에서 알림 */ }
      if (!window.KPTUEventCreate?.open) return void fail('일정 창을 열지 못했어요');
      window.KPTUEventCreate.open({title: `${g.name} · ${name}`, when: {startDate: x.a, endDate: x.b || x.a, allDay: true}, onCreated: id => { if (id) edit(g.id, b => B.cal(b, key, String(id))); }});
    }
  }
  async function toTask(g, i) {
    const x = g.body.now[i]; if (!x) return;
    try { if (!window.KPTUGoogleTasks?.openEditor) await Promise.all([import('./organization-order.js'), import('./google-tasks.js')]); } catch { /* 아래에서 알림 */ }
    if (!window.KPTUGoogleTasks?.openEditor) return void fail('할 일 창을 열지 못했어요');
    // 저장해야 Google에 만들어진다. 만들어지면 그 할 일의 id만 이 줄에 이어 둔다(제목·기한은 복사하지 않음).
    window.KPTUGoogleTasks.openEditor(null, {title: x.t, due: x.due || '', onCreated: id => {
      if (!id) return;
      const at = (goal(g.id)?.body?.now || []).findIndex(n => n.id === x.id); if (at < 0) return;
      S.tasks ||= new Map(); S.tasks.set(String(id), 'needsAction');
      edit(g.id, b => B.nowTask(b, at, String(id)));
    }});
  }
  async function linkNote(g, trigger) {
    let notes;
    try { notes = await (await import('./note-pick.js')).readPickNotes(rt); } catch { return void fail('노트 목록을 읽지 못했어요'); }
    const have = new Set((g.body.links || []).filter(l => l.k === 'note').map(l => l.id)), {noteLineTitle} = await import('./note-tree.mjs');
    const rowsOf = q => notes.filter(n => !have.has(n.id) && (!q || noteLineTitle(n).toLowerCase().includes(q))).slice(0, 40)
      .map(n => `<button type="button" class="row-act gl-pick-row" data-gl-pick="${esc(n.id)}">${esc(noteLineTitle(n))}</button>`).join('') || emptyHtml('노트가 없어요');
    const sheet = openBottomSheet({id: 'goalLinkSheet', className: 'gl-sheet', label: '연결하기', trigger,
      html: `<h2 class="gl-sheet-h">연결하기</h2><input type="search" class="gl-find" placeholder="노트 이름 찾기" aria-label="노트 이름 찾기" autocomplete="off"><div class="gl-pick-list" data-gl-pick-list>${rowsOf('')}</div>`,
      onClick: async button => {
        const id = button.dataset.glPick; if (!id) return;
        const n = notes.find(x => x.id === id); if (n) S.titles.set(id, noteLineTitle(n));
        await sheet.close(); edit(g.id, b => B.linkAdd(b, 'note', id));
      }});
    sheet.panel.querySelector('.gl-find').addEventListener('input', e => { sheet.panel.querySelector('[data-gl-pick-list]').innerHTML = rowsOf(e.target.value.trim().toLowerCase()); });
  }

  // ---------- ⋯ 메뉴 ----------
  function moreMenu(g, trigger, at = null) {
    const items = g.deleted_at ? [{id: 'restore', label: '되살리기'}, {id: 'purge', label: '영구 삭제', last: true}] : [
      {id: 'rename', label: '이름 바꾸기'},
      g.status === 'active' ? {id: 'pause', label: '쉬기'} : null, g.status === 'active' ? {id: 'finish', label: '끝냄'} : null,
      g.status !== 'active' ? {id: 'resume', label: '다시 시작'} : null,
      {id: 'trash', label: '삭제', last: true}];
    openRowMenu(trigger, {key: `goal:${g.id}`, label: g.name, items, at, run: id => void menuAct(g.id, id, trigger)});
  }
  const status = (id, to, text, body = b => b) => { const g = goal(id); if (!g) return; const was = g.status, before = g.body, next = body(before); set(id, {status: to, body: next}); say(text, {undo: () => (goal(id) && goal(id).status !== to ? {status: 'conflict'} : undoBody(id, before, next, {status: was}))}); };
  async function trash(id) {
    const g = goal(id); if (!g) return;
    if (S.open === id) shut();
    await settled(id); // 보내던 것이 끝난 뒤(판 번호가 맞게) 휴지통으로
    set(id, {deleted_at: new Date().toISOString()});
    say('휴지통으로 옮겼어요', {deleted: true, undo: async () => { await settled(id); if (goal(id)) set(id, {deleted_at: null}); return true; }});
  }
  async function purge(id, trigger) {
    const g = goal(id); if (!g?.deleted_at) return;
    const {askConfirm} = await import('./small-notice.js');
    if (!(await askConfirm(trigger, {text: `'${g.name}'을(를) 영구 삭제할까요? 되돌릴 수 없어요`, ok: '영구 삭제', danger: true}))) return;
    await settled(id);
    try { await purgeGoal(goal(id), rt); S.seq++; dirty.delete(id); unsent.delete(id); S.rows = S.rows.filter(x => x.id !== id); draw(); say('영구 삭제했어요', {record: false}); }
    catch { fail('삭제하지 못했어요'); void load(); }
  }
  async function menuAct(id, act, trigger) {
    const g = goal(id); if (!g) return;
    if (act === 'rename') { const name = await askText(trigger, {text: '이름 바꾸기', value: g.name, max: 80}); if (name != null && cleanName(name) && cleanName(name) !== g.name) set(id, {name: cleanName(name)}); }
    else if (act === 'pause') status(id, 'paused', '쉬는 목표로 옮겼어요');
    else if (act === 'finish') status(id, 'done', '끝낸 목표로 옮겼어요', b => B.done(b || {}, today()));
    else if (act === 'resume') status(id, 'active', '다시 시작했어요');
    else if (act === 'trash') void trash(id);
    else if (act === 'restore') set(id, {deleted_at: null});
    else if (act === 'purge') void purge(id, trigger);
  }

  // ---------- 누르기 ----------
  list.addEventListener('click', event => {
    const t = event.target.closest('button'); if (!t) return;
    if (t.dataset.glOpen) { const g = goal(t.dataset.glOpen); if (g && !g.deleted_at) show(g.id); }
    else if (t.matches('[data-gl-new]')) newGoal(t);
    else if (t.matches('[data-gl-retry]')) void load();
    else if (t.dataset.glRestore) { set(t.dataset.glRestore, {deleted_at: null}); say('되살렸어요', {record: false}); }
    else if (t.dataset.glPurge) void purge(t.dataset.glPurge, t);
  });
  list.addEventListener('toggle', event => { const key = event.target.dataset?.glFold; if (key) S.folds[event.target.open ? 'add' : 'delete'](key); }, true);
  // 목록 줄 메뉴: PC 우클릭(폰은 한 장의 ⋯).
  list.addEventListener('contextmenu', event => {
    const row = event.target.closest('[data-gl-row]'), g = row && goal(row.dataset.glRow); if (!g) return;
    event.preventDefault(); moreMenu(g, row.querySelector('[data-gl-open]'), {x: event.clientX, y: event.clientY});
  });
  detail.addEventListener('click', async event => {
    const g = cur(); if (!g) return;
    const note = event.target.closest('a[data-gl-note]');
    if (note) { event.preventDefault(); void (await import('./source-open.js')).openNote(note.dataset.glNote, {rt}); return; }
    const t = event.target.closest('button'); if (!t) return;
    const d = t.dataset, n = v => Number(v);
    if (t.matches('[data-gl-back]')) shut();
    else if (t.matches('[data-gl-resend]')) void flush(g.id);
    else if (t.matches('[data-gl-more]')) moreMenu(g, t);
    else if (d.glNowDone != null) {
      if (t.hasAttribute('data-gl-tied') && S.tasks?.has(g.body.now[n(d.glNowDone)]?.task?.id)) say('할 일에서 끝내면 여기에도 보여요', {record: false});
      else edit(g.id, b => B.nowDone(b, n(d.glNowDone), t.getAttribute('aria-pressed') !== 'true'), t.getAttribute('aria-pressed') === 'true' ? '' : '했음으로 표시했어요');
    }
    else if (d.glNowEdit != null) {
      const i = n(d.glNowEdit), x = g.body.now[i];
      const pick = await askChoice(t, {text: x.t, choices: [{value: 'edit', label: '수정'}, {value: 'due', label: x.due ? '기한 바꾸기' : '기한 정하기'}, ...(x.due ? [{value: 'nodue', label: '기한 삭제'}] : []), ...(x.task ? [{value: 'untie', label: '할 일 연결 끊기', note: '할 일은 그대로 남아요'}] : []), {value: 'drop', label: '삭제'}]});
      if (pick === 'edit') { const v = await askText(t, {text: '지금 할 것', value: x.t, max: 200}); if (v != null) edit(g.id, b => B.nowEdit(b, i, v)); }
      else if (pick === 'due') { const v = await askDate(t, {text: '기한', value: x.due || today()}); if (v) edit(g.id, b => ({...b, now: b.now.map((y, j) => (j === i ? {...y, due: v} : y))})); }
      else if (pick === 'nodue') edit(g.id, b => ({...b, now: b.now.map((y, j) => { if (j !== i) return y; const {due, ...rest} = y; return rest; })}), '기한을 삭제했어요');
      else if (pick === 'untie') edit(g.id, b => B.nowUntask(b, i), '할 일 연결을 끊었어요');
      else if (pick === 'drop') edit(g.id, b => B.nowDrop(b, i), '삭제했어요');
    }
    else if (t.matches('[data-gl-now-add]')) { const v = await askText(t, {text: '지금 할 것', max: 200, placeholder: '예: 원서 접수 날짜 확인'}); if (v != null) edit(g.id, b => B.nowAdd(b, uid(), v)); }
    else if (d.glToTask != null) void toTask(g, n(d.glToTask));
    else if (d.glTaskOpen != null) { const id = g.body.now[n(d.glTaskOpen)]?.task?.id; if (id) void import('./source-open.js').then(m => m.openTask(id, {rt})); }
    else if (t.matches('[data-gl-start]')) {
      const starts = startsOf(g.template, g.preset), pick = await askChoice(t, {text: '시작 단계', choices: starts.map(s => ({value: s.id, label: s.label}))});
      if (pick && pick !== g.body.start) edit(g.id, b => B.start(b, pick), '시작 단계를 바꿨어요');
    }
    else if (t.matches('[data-gl-advance]')) edit(g.id, b => B.advance(b, stepsOf(g).length - 1), '다음 단계로 넘어갔어요');
    else if (t.matches('[data-gl-step-add]')) { const v = await askText(t, {text: '새 단계', max: 40}); if (v != null) edit(g.id, b => B.stepAdd(b, uid(), v)); }
    else if (d.glStepName != null) {
      // 틀이 준 단계는 이름·차례가 정해져 있어 '지금 단계로'만, 사람이 만든 단계는 이름 바꾸기·삭제까지.
      const i = n(d.glStepName), own = !shapeOf(g.template, g.preset).steps, step = stepsOf(g)[i]; if (!step) return;
      const pick = await askChoice(t, {text: step.n, choices: [...(i !== atOf(g) && g.status === 'active' ? [{value: 'now', label: '지금 단계로'}] : []), ...(own ? [{value: 'name', label: '이름 바꾸기'}, {value: 'drop', label: '삭제'}] : [])]});
      if (pick === 'now') edit(g.id, b => B.stepAt(b, i), '지금 단계를 바꿨어요');
      else if (pick === 'name') { const v = await askText(t, {text: '단계 이름', value: step.n, max: 40}); if (v != null) edit(g.id, b => B.stepName(b, i, v)); }
      else if (pick === 'drop') edit(g.id, b => B.stepDrop(b, i), '삭제했어요');
    }
    else if (d.glDate) void datePanel(g, d.glDate, t);
    else if (d.glCheck) { const [i, s] = d.glCheck.split('.').map(Number); edit(g.id, b => B.check(b, i, s)); }
    else if (t.matches('[data-gl-check-add]')) {
      const v = await askText(t, {text: '점검할 것', max: 200}); if (v == null || !v.trim()) return;
      const grp = await askChoice(t, {text: '묶음', choices: CHECK_GROUPS.map(x => ({value: x, label: x}))});
      if (grp) edit(g.id, b => B.checkAdd(b, grp, v));
    }
    else if (d.glCheckEdit != null) {
      const i = n(d.glCheckEdit), c = g.body.check[i];
      const pick = await askChoice(t, {text: c.t, choices: [{value: 'edit', label: '수정'}, {value: 'group', label: '묶음 바꾸기'}, {value: 'drop', label: '삭제'}]});
      if (pick === 'edit') { const v = await askText(t, {text: '점검할 것', value: c.t, max: 200}); if (v != null) edit(g.id, b => B.checkSet(b, i, {t: v})); }
      else if (pick === 'group') { const v = await askChoice(t, {text: '묶음', choices: CHECK_GROUPS.filter(x => x !== c.g).map(x => ({value: x, label: x}))}); if (v) edit(g.id, b => B.checkSet(b, i, {g: v})); }
      else if (pick === 'drop') edit(g.id, b => B.checkDrop(b, i), '삭제했어요');
    }
    else if (d.glProg) { const [i, by] = d.glProg.split('.').map(Number); edit(g.id, b => B.prog(b, i, by)); }
    else if (d.glProgEdit != null) progForm(g, n(d.glProgEdit), t);
    else if (t.matches('[data-gl-prog-add]')) progForm(g, null, t);
    else if (t.matches('[data-gl-plan-to]')) {
      if (g.body.plan?.to) { const pick = await askChoice(t, {text: `끝 날 ${mdLabel(g.body.plan.to)}`, choices: [{value: 'set', label: '끝 날 바꾸기'}, {value: 'drop', label: '끝 날 삭제'}]}); if (pick === 'drop') edit(g.id, b => B.planTo(b, '', today()), '끝 날을 삭제했어요'); if (pick !== 'set') return; }
      const v = await askDate(t, {text: '끝 날', value: g.body.plan?.to || today()}); if (v && v > today()) edit(g.id, b => B.planTo(b, v, today())); else if (v) fail('끝 날은 오늘 뒤여야 해요'); }
    else if (t.matches('[data-gl-replan]')) { const before = g.body; edit(g.id, b => B.replan(b, today())); const next = goal(g.id)?.body; const p = pace(cur(), today()); if (p) say(`남은 ${p.weeks}주에 다시 나눴어요 · 한 주 ${p.perWeek}${p.unit}`, {undo: () => undoBody(g.id, before, next)}); }
    else if (t.matches('[data-gl-mock]')) mockForm(g, null, t);
    else if (d.glMockEdit != null) mockForm(g, n(d.glMockEdit), t);
    else if (d.glDocEdit != null) docForm(g, n(d.glDocEdit), t);
    else if (t.matches('[data-gl-doc-add]')) docForm(g, null, t);
    else if (d.glApp != null) appForm(g, n(d.glApp), t);
    else if (t.matches('[data-gl-app-add]')) appForm(g, null, t);
    else if (d.glDoc != null) edit(g.id, b => B.docBump(b, n(d.glDoc), today()), '새 판으로 올렸어요');
    else if (t.matches('[data-gl-link-note]')) void linkNote(g, t);
    else if (d.glUnlink != null) edit(g.id, b => B.linkDrop(b, n(d.glUnlink)), '연결을 끊었어요');
  });

  // 이 알림은 같은 사람의 로그인 이어 가기(약 1시간마다)에도 온다 — 사람·작업공간이 바뀐 때만 비우고 다시 읽는다(쓰던 것·못 보낸 것을 버리지 않게).
  window.addEventListener('kptu:session-changed', () => { if (ownerScope(rt) === S.scope) return; S.scope = ''; if (here()) void load(); });
  // 첫 그림 약속: 화면 불러오기(view-loader screen())가 이 약속을 기다린 뒤에야 화면을 보인다 — 처음 보일 때 목록은 받은 자료로 한 번에 그려져 있다.
  const ready = load().then(() => { S.boot = true; });
  return {ready, enter() { if (S.boot) { S.boot = false; if (!resolveOpen() && S.open) setPlace(); return; } void load(); }};
}

const box = document.querySelector('#goalsView [data-life-goals]');
const mounted = box ? mountGoals(box) : null;
window.__KPTU_GOALS_READY__ = mounted?.ready;
export const enterGoals = () => mounted?.enter();
