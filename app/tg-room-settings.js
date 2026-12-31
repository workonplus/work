// 설정 › [텔레그램 방·이름] 장의 화면 주인 하나(요청 5420, 2026-12-31 사용자 결정 — 텔레그램 소식 메뉴를 없애며 옮긴 자리, docs/design/tg-ai-off.md 7절).
// - 방: 방마다 [뉴스방으로](기사 링크를 읽을 거리에 모음)·[AI 방으로](약속을 찾지 않음)와 빼기. 줄을 누르거나 ⋯·우클릭·꾹 누르기로 같은 메뉴.
//   판정·거절은 서버(app_feed_room_news_set·app_feed_room_ai — 텔레그램 허용 작업공간 주인, 뉴스방은 그룹·채널만·가족 방 거절). 화면은 서버가 받아 준 뒤에만 표시를 바꾼다.
// - 보낸 사람 이름: 접는 줄. 펼 때만 이름표를 읽는다. 이름 바꾸기 · 나로 표시(빼기) · 다른 사람과 합치기 · 삭제(이름표 규칙은 tg-sender-model.mjs, 저장은 tg-sender-data.js DB 함수).
// - 이 장은 운영자 기능 telegram이 있는 작업공간에만 있다. 텔레그램을 잠갔으면 방·사람 이름을 그리지 않고 잠김 한 줄만 둔다.
import {readFeedRooms, setRoomNews, setRoomAi, scopeOf} from './feed-data.js';
import {createSenderStore} from './tg-sender-store.js';
import {setSenderName, mergeSenders, forgetSender, setSenderSelf} from './tg-sender-data.js';
import {cleanName, dayShort, NAME_ERROR_TEXT, SENDER_FAIL_TEXT, MERGE_NOTE, MERGE_BOTH_KEYED} from './tg-sender-model.mjs';
import {bindRowMenuInput, openRowMenu, rowMenuFollower} from './row-menu.js';
import {keepMenus} from './anchored-menu.js';
import {hasFeature} from './my-features.js';
import {lockedLineHtml} from './locked-line.mjs';
import {askConfirm, notify} from './small-notice.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {esc, foldRow, groupHtml, noteHtml} from './settings-list.mjs';
import {compileFind} from './find-match-model.mjs';

const LOOK_FROM = 20, MANY_ROWS = 300; // 찾기 칸이 나오는 방 수, 화면 밖 줄을 미루는 줄 수(주소록과 같음)
const FAIL = {UNAVAILABLE:'아직 준비 중이에요. 아무것도 바뀌지 않았어요.', REFUSED:'저장하지 못했어요. 아무것도 바뀌지 않았어요.', UNKNOWN:'저장했는지 확인하지 못했어요. 목록을 다시 불러왔어요.',
  GONE:'이 방을 찾지 못했어요. 목록을 다시 불러왔어요.', NEWS_KIND:'1:1 대화방은 뉴스방으로 정할 수 없어요.', NEWS_FAMILY:'가족 방은 뉴스방으로 정할 수 없어요.'};
const byName = (a, b) => a.label.localeCompare(b.label, 'ko') || a.key.localeCompare(b.key);
export const roomSum = r => [r.news_at && '뉴스방', r.ai_at && 'AI 방'].filter(Boolean).join(' · ');
export const roomsText = list => [['뉴스방', 'news_at'], ['AI 방', 'ai_at']].map(([name, at]) => [name, list.filter(r => r[at]).length]).filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(' · ');
// 방 메뉴 항목. 1:1 방에는 [뉴스방으로]를 두지 않는다(서버도 거절).
export const roomItems = r => [...(r.news_at ? [{id:'news-off', label:'뉴스방에서 빼기'}] : ['group', 'channel'].includes(r.chat_kind) ? [{id:'news-on', label:'뉴스방으로'}] : []),
  r.ai_at ? {id:'ai-off', label:'AI 방에서 빼기'} : {id:'ai-on', label:'AI 방으로'}];

export function mountTgRoomSettings(host, {rt = window.KPTURuntime, onSummary} = {}) {
  let rooms = null, failed = false, owner = '', busy = false, turn = 0, look = '', edit = null, layer = null; // edit: 열린 칸 하나 {kind:'name'|'merge', id, value, to, status}
  const names = createSenderStore({rt});
  const locked = () => !!window.KPTUFeatureLock?.hides?.('telegram') && !!window.KPTUFeatureLock?.settings?.();
  const labelOf = key => rooms?.find(r => r.key === key)?.label || '다른 방';
  const people = () => names.rows(labelOf), personOf = id => people().find(p => p.id === id) || null;
  const nameOf = p => (p.unnamed ? '이름 없음' : p.shown.text);
  const more = (key, label) => `<button type="button" class="icon-btn tgk-more" data-tgr-more="${esc(key)}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(label)} 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button>`;

  const roomRow = r => `<div class="sl-row tgk-row" data-tgr-room="${esc(r.key)}" tabindex="0"${shown(r) ? '' : ' hidden'}><span class="sl-text"><span class="sl-label">${esc(r.label)}</span></span><span class="sl-sum">${roomSum(r)}</span>${more(r.key, r.label)}</div>`;
  const shown = r => { const find = look.trim() ? compileFind(look) : null; return !find || find.empty || !!find.test(r.label); };
  const roomsHtml = () => {
    if (failed) return failHtml({retry:'data-tgr-retry'});
    if (!rooms) return waitHtml({rows:4});
    if (!rooms.length) return emptyHtml('없음');
    const find = rooms.length > LOOK_FROM ? `<div class="sl-row ps-field"><label class="ps-field-label" for="tgrLook">찾기</label><input id="tgrLook" type="search" data-tgr-look value="${esc(look)}" maxlength="64" placeholder="방 이름" autocomplete="off" enterkeyhint="search"></div>` : '';
    return find + rooms.map(roomRow).join('') + `<div role="status" data-tgr-none${rooms.some(shown) ? ' hidden' : ''}>${emptyHtml('없음')}</div>`;
  };
  const foot = save => `<p class="sl-status sl-error" role="alert">${esc(edit.status || '')}</p><div class="btn-row tgk-foot"><button type="button" class="secondary" data-tgr-close${busy ? ' disabled' : ''}>취소</button><button type="submit" class="primary"${busy || (edit.kind === 'merge' && !edit.to) ? ' disabled' : ''}>${save}</button></div>`;
  function formHtml(p) {
    if (edit.kind === 'name') return `<form class="tgk-form" data-tgr-form aria-label="${esc(nameOf(p))} 이름"><div class="sl-row ps-field"><label class="ps-field-label" for="tgrName">이름</label><input id="tgrName" type="text" data-tgr-name value="${esc(edit.value)}" placeholder="${p.hasName ? '비우면 직접 붙인 이름을 삭제해요' : '40자까지'}" autocomplete="off"${busy ? ' disabled' : ''}></div>${noteHtml(p.keyed ? '' : '이 방 이 날에만 적용돼요')}${foot('저장')}</form>`;
    const others = people().filter(x => x.id !== p.id), to = others.find(x => x.id === edit.to);
    return `<form class="tgk-form" data-tgr-form aria-label="${esc(nameOf(p))} 합치기"><div class="sl-row ps-field"><label class="ps-field-label" for="tgrTo">합칠 사람</label><select id="tgrTo" class="ds-pick" data-tgr-to${busy ? ' disabled' : ''}><option value="">선택하세요</option>${others.map(x => `<option value="${esc(x.id)}"${x.id === edit.to ? ' selected' : ''}>${esc(x.unnamed ? `이름 없음 · ${x.roomLabel} ${dayShort(x.last?.day)}` : x.shown.text)}</option>`).join('')}</select></div>${noteHtml(MERGE_NOTE)}${p.keyed && to?.keyed ? noteHtml(MERGE_BOTH_KEYED) : ''}${foot('합치기')}</form>`;
  }
  const personRow = p => {
    const at = [p.unnamed ? p.roomLabel : p.rooms > 1 && `방 ${p.rooms}`, dayShort(p.last?.day)].filter(Boolean).join(' · ');
    return `<div class="sl-row tgk-row" data-tgr-person="${esc(p.id)}" tabindex="0"><span class="sl-text"><span class="sl-label">${esc(nameOf(p))}</span>${at ? `<span class="sl-desc">${esc(at)}</span>` : ''}</span><span class="sl-sum">${p.source === '나' ? '나' : ''}</span>${more(p.id, nameOf(p))}</div>${edit?.id === p.id ? formHtml(p) : ''}`;
  };
  // 이름 없는 사람이 위(붙일 것), 그다음 이름 있는 사람. 각각 최근에 나온 차례.
  const peopleHtml = () => {
    if (names.wholeFailed()) return failHtml({retry:'data-tgr-names-retry'});
    if (!names.whole()) return waitHtml({rows:4});
    const list = people();
    return list.length ? [...list.filter(p => p.unnamed), ...list.filter(p => !p.unnamed)].map(personRow).join('') : emptyHtml('없음');
  };
  // 다시 그려도(늦게 온 답) 열린 줄 메뉴는 같은 줄의 새 칸에 붙는다.
  const render = () => keepMenus([rowMenuFollower], {attrs:['data-tgr-more', 'data-tgr-room', 'data-tgr-person']}, draw);
  function draw() {
    if (locked()) { host.innerHTML = lockedLineHtml({features:['telegram'], label:'텔레그램 방', count:rooms?.length || 0}); return; }
    const open = !!host.querySelector('[data-tgr-people][open]'), count = names.whole() ? people().length : 0;
    host.innerHTML = groupHtml([roomsHtml()], {title:'방', attrs:{'data-tgr-rooms':true, 'data-tgk-many':(rooms?.length || 0) > MANY_ROWS}}) + noteHtml('뉴스방은 기사 링크를 읽을 거리에 모으고, AI 방은 약속을 찾지 않아요')
      + '<div class="tgk">' + groupHtml([foldRow({label:'보낸 사람 이름', sum:count ? `${count}명` : '', body:peopleHtml(), attrs:{'data-tgr-people':true, 'data-tgk-many':count > MANY_ROWS}, open})]) + '</div>';
  }
  async function load() {
    if (!(await hasFeature(rt, 'telegram').catch(() => false))) { onSummary?.({show:false}); return; }
    const me = ++turn, now = scopeOf(rt);
    if (owner !== now) { owner = now; rooms = null; look = ''; edit = null; names.reset(); }
    if (!rooms) render();
    try {
      const got = await readFeedRooms(rt); if (me !== turn || now !== scopeOf(rt)) return;
      rooms = [...got.rooms].map(([key, r]) => ({...r, key, label:r.room_label || key})).sort(byName); failed = false;
    } catch { if (me !== turn) return; failed = !rooms; }
    onSummary?.({text:rooms ? roomsText(rooms) : ''});
    if (!host.contains(document.activeElement) || !document.activeElement.matches('input,select')) render(); // 쓰던 칸을 빼앗지 않는다
  }
  const openPeople = () => names.ensureWhole().then(() => { if (!edit) keepFocus(render); });
  // 다시 그려도 초점은 같은 줄에.
  function keepFocus(paint) {
    const el = document.activeElement, row = host.contains(el) ? el.closest('[data-tgr-room],[data-tgr-person]') : null, key = row?.dataset.tgrRoom || row?.dataset.tgrPerson, name = row?.dataset.tgrRoom ? 'room' : 'person', fold = host.contains(el) && el.matches('summary');
    paint();
    (key ? host.querySelector(`[data-tgr-${name}="${CSS.escape(key)}"]`) : fold ? host.querySelector('[data-tgr-people] > summary') : null)?.focus({preventScroll:true});
  }
  // 쓰기 하나씩. 로그인이 바뀌면 답을 버린다.
  async function write(run) {
    if (busy) return; busy = true; const me = owner;
    try { await run(() => me === scopeOf(rt)); } finally { busy = false; if (me === scopeOf(rt)) keepFocus(render); }
  }
  const setRoom = (key, act) => write(async same => {
    const [what, on] = [act.slice(0, act.indexOf('-')), act.endsWith('-on')], saved = await (what === 'news' ? setRoomNews : setRoomAi)(key, on, rt); if (!same()) return;
    if (!saved.ok) { notify(FAIL[saved.error] || FAIL.REFUSED, {error:true}); if (['UNKNOWN', 'GONE'].includes(saved.error)) void load(); return; }
    const at = `${what}_at`; rooms = rooms.map(r => (r.key === key ? {...r, [at]:on ? saved[at] || new Date().toISOString() : null} : r));
    onSummary?.({text:roomsText(rooms)});
    const n = Number(saved.moved) || 0;
    notify(what === 'news' ? (on ? '뉴스방으로 정했어요 · 기사 링크가 읽을 거리에 들어가요' : '뉴스방에서 뺐어요 · 이미 들어간 것은 남아요')
      : on ? `AI 방으로 정했어요 · ${n ? `기다리는 것 ${n}줄도 뺐어요` : '약속을 찾지 않아요'}` : `AI 방에서 뺐어요 · ${n ? `기다리는 것 ${n}줄이 돌아왔어요` : '다음 대화부터 약속을 찾아요'}`);
  });
  // 이름표를 바꾼 뒤 다시 읽는다. text = 알림. 실패면 까닭을 칸 안(열려 있으면)이나 알림으로.
  async function afterName(res, text) {
    if (!res.ok) {
      const why = SENDER_FAIL_TEXT[res.error] || SENDER_FAIL_TEXT.REFUSED;
      if (edit) edit.status = why; else notify(why, {error:true});
      if (['GONE', 'UNKNOWN'].includes(res.error)) await names.refresh(rt, {all:true, keep:true});
      return;
    }
    closeEdit();
    const ok = await names.refresh(rt, {all:true, keep:true});
    notify(text + (ok ? '' : ' 목록은 다시 불러오지 못했어요.'));
  }
  function openEdit(kind, p) {
    if (kind === 'name' && !p.last) { notify('이 사람이 나온 대화가 없어서 이름을 붙일 수 없어요.', {error:true}); return; }
    edit = {kind, id:p.id, value:kind === 'name' && p.hasName ? p.shown.text : '', to:'', status:''};
    layer ||= window.KPTURouter?.layer?.open('tg-sender-name', {close:() => { if (busy) return false; layer = null; cancel(); return true; }}) || null;
    render(); host.querySelector('#tgrName,#tgrTo')?.focus();
  }
  function closeEdit() { edit = null; const l = layer; layer = null; l?.close(); }
  function cancel() { const id = edit?.id; closeEdit(); render(); if (id) host.querySelector(`[data-tgr-person="${CSS.escape(id)}"]`)?.focus({preventScroll:true}); }
  function save() {
    const e = edit, p = e && personOf(e.id); if (!p || busy) return;
    if (e.kind === 'merge') { if (e.to) void write(async same => { const res = await mergeSenders(p.id, e.to, rt); if (same()) await afterName(res, '합쳤어요.'); }); return; }
    const c = cleanName(e.value), clear = p.hasName && !e.value.trim();
    if (!c.ok && !clear) { e.status = NAME_ERROR_TEXT[c.error]; render(); host.querySelector('#tgrName')?.focus(); return; }
    void write(async same => { const res = await setSenderName(p.last.room_key, p.last.day, p.last.label, clear ? '' : c.name, rt); if (same()) await afterName(res, clear ? '직접 붙인 이름을 삭제했어요.' : '이름을 붙였어요.'); });
  }
  const isSelf = id => names.people()?.find(s => s.id === id)?.is_self === true;
  function personAct(act, p, trigger) {
    if (act === 'name' || act === 'merge') { openEdit(act, p); return; }
    if (act === 'self') { const on = !isSelf(p.id); void write(async same => { const res = await setSenderSelf(p.id, on, rt); if (same()) await afterName(res, on ? `나로 표시했어요. ${res.keyed ? '' : '이 방 이 날에만 적용돼요.'}`.trim() : '나 표시를 뺐어요.'); }); return; }
    void askConfirm(trigger, {text:`'${nameOf(p)}' 이름표를 삭제할까요? 대화 글은 그대로예요.`, ok:'삭제', danger:true}).then(ok => { if (ok) void write(async same => { const res = await forgetSender(p.id, rt); if (same()) await afterName(res, '이름표를 삭제했어요.'); }); });
  }
  function menu(trigger, at = null) {
    const el = trigger.closest('[data-tgr-room],[data-tgr-person]'); if (!el || busy) return;
    if (el.dataset.tgrRoom) {
      const r = rooms.find(x => x.key === el.dataset.tgrRoom); if (!r) return;
      openRowMenu(trigger, {key:`tgr:${r.key}`, label:r.label, at, row:el, items:roomItems(r), run:id => void setRoom(r.key, id)}); return;
    }
    const p = personOf(el.dataset.tgrPerson); if (!p) return;
    openRowMenu(trigger, {key:`tgp:${p.id}`, label:nameOf(p), at, row:el, items:[{id:'name', label:p.unnamed ? '이름 붙이기' : '이름 바꾸기'}, {id:'self', label:isSelf(p.id) ? '나 표시 빼기' : '나로 표시'},
      ...(people().length > 1 ? [{id:'merge', label:'다른 사람과 합치기'}] : []), {id:'forget', label:'삭제', last:true}], run:id => personAct(id, p, trigger)});
  }
  bindRowMenuInput(host, {item:'[data-tgr-room],[data-tgr-person]', open:(el, at) => menu(el, at), skip:'[data-tgr-more]'});
  host.addEventListener('click', e => {
    const on = sel => e.target.closest?.(sel);
    if (on('[data-tgr-retry]')) { failed = false; void load(); return; }
    if (on('[data-tgr-names-retry]')) { void openPeople(); return; }
    if (on('[data-tgr-close]')) { cancel(); return; }
    const row = on('[data-tgr-more]') || on('[data-tgr-room],[data-tgr-person]'); if (row) menu(row);
  });
  host.addEventListener('toggle', e => { if (e.target.matches?.('[data-tgr-people]') && e.target.open && !names.whole()) void openPeople(); }, true);
  host.addEventListener('input', e => {
    if (e.target.matches?.('[data-tgr-name]') && edit) edit.value = e.target.value;
    if (!e.target.matches?.('[data-tgr-look]')) return;
    look = e.target.value; // 다시 그리지 않고 줄만 가렸다 보인다(쓰던 글·자판 그대로)
    for (const r of rooms) { const el = host.querySelector(`[data-tgr-room="${CSS.escape(r.key)}"]`); if (el) el.hidden = !shown(r); }
    host.querySelector('[data-tgr-none]').hidden = rooms.some(shown);
  });
  host.addEventListener('change', e => { if (e.target.matches?.('[data-tgr-to]') && edit) { edit.to = e.target.value; render(); host.querySelector('#tgrTo')?.focus(); } });
  host.addEventListener('submit', e => { if (e.target.matches('[data-tgr-form]')) { e.preventDefault(); save(); } });
  host.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches?.('[data-tgr-room],[data-tgr-person]')) { e.preventDefault(); menu(e.target); }
    if (e.key === 'Escape' && e.target.closest?.('[data-tgr-form]') && !busy) { e.preventDefault(); cancel(); }
  });
  window.addEventListener('kptu:feature-lock-changed', () => { if (host.isConnected && rooms) render(); });
  // 이름·합치기 칸을 연 채 다른 화면으로 가면 칸을 닫는다(겹은 라우터가 이미 잊었다 — 남기면 돌아왔을 때 뒤로가기로 닫히지 않는다). 잠금이 잠깐 가린 때(hold)는 그대로 둔다.
  window.addEventListener('kptu:view-changed', e => { if (!edit || e.detail?.view === 'settings' || e.detail?.hold) return; edit = null; layer = null; render(); });
  window.addEventListener('kptu:session-changed', () => { turn++; rooms = null; owner = ''; edit = null; layer = null; names.reset(); host.replaceChildren(); });
  return {load};
}
