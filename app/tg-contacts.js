// TGSEND2 PR4 ②(요청 4636, 설계 docs/design/tg-send-2.md 3.5절): '텔레그램 보내기' 장의 [주소록] 접는 줄 — 화면 주인 하나.
// - 사람 줄을 누르거나 ⋯·우클릭·꾹 누르기 [수정]으로 그 자리에서 이름·별칭·직책을 고치고, [삭제]는 휴지통으로(되돌리기·복구).
// - 표 app_tg_contacts를 주인 정책 + 열 권한(이름·별칭·직책·휴지통)으로만 쓴다. 텔레그램 아이디·24시간 규칙(trusted_at)은 화면이 바꿀 수 없다.
// - 저장은 읽은 판(updated_at)이 그대로일 때만 — 다른 곳에서 바뀌었으면 덮지 않고 알린다. 고치는 중에는 목록을 다시 그리지 않는다.
// - [+ 사람]: 이름이나 @아이디로 텔레그램에서 찾아(tg-send app-find) 고르면 주소록에 들어가고 바로 고치는 칸이 열린다(DB 함수 app_tg_contact_app_add). 찾기만으로는 아무에게도 알림이 가지 않는다.
// - [+ 단체방](TGSEND2 PR5, 설계 4절): 내 텔레그램 대화의 단체방을 이름으로 찾아(tg-send app-find-groups — 비우면 최근 방) 고르면 주소록에 들어간다(DB 함수 app_tg_contact_app_add_group).
//   이름이 같은 방은 줄마다 인원수로 가려 고른다. 단체방 줄은 이름·별칭만 고친다(직책 없음). 단체방으로 보내는 글은 늘 '보낼 글 확인' [보내기]를 눌러야 나간다(서버가 정함).
// - [텔레그램 연락처 모두 가져오기](12/28 사용자 결정, 설계 3.6절): 누르면 서버가 연락처를 세어 숫자만 준다(tg-send app-import-preview — 이름은 화면에 오지 않음).
//   [n명 넣기]를 누를 때만 한꺼번에 저장한다(DB 함수 app_tg_contact_app_import — 모두 아니면 0명, 같은 명단은 한 번만). 넣을 사람이 없으면 [넣기] 단추가 없다.
// - 저절로 넣기(12/28 사용자 결정, 설계 3.7절): 새 연락처는 서버가 하루 한 번 넣는다. 화면은 단추 아래 한 줄로 마지막 때와 수만 알린다(DB 함수 app_tg_contacts_auto_state).
//   목록과 함께 받아 한 번에 그리고, 서버가 앞 판이거나 아직 안 돌았으면 줄이 없다.
// - 줄이 많으면(LOOK_FROM 넘음) 맨 위에 주소록 안 찾기 칸. 목록은 쪽으로 나눠 끝까지 읽고(page-reads), 300줄이 넘으면 화면 밖 줄은 브라우저가 그리지 않는다(data-tgk-many).
// - 조직 별칭 줄은 여기 보이지 않는다.
import {cleanName} from './tg-confirm-model.mjs';
import {autoLine, bookSum, contactDesc, contactPatch, countError, foundGroupDesc, importedSay, importError, importView, isGroup, lookText, nameOf, waitUntil} from './tg-contacts-model.mjs';
import {bindRowMenuInput, openRowMenu} from './row-menu.js';
import {MENU_WORDS} from './menu-words.mjs';
import {pickMyOrganizations} from './my-organizations.js';
import {word} from './brand/brand.mjs';
import {notify} from './small-notice.js';
import {formatSeoulTime, seoulDateKey} from './meeting-time.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {esc, foldRow, groupHtml, infoRow} from './settings-list.mjs';
import {readPages} from './page-reads.mjs';
import {compileFind} from './find-match-model.mjs';

const TABLE = '/rest/v1/app_tg_contacts', FIND = '/functions/v1/tg-send?action=app-find', ADD = '/rest/v1/rpc/app_tg_contact_app_add';
const FIND_GROUPS = '/functions/v1/tg-send?action=app-find-groups', ADD_GROUP = '/rest/v1/rpc/app_tg_contact_app_add_group';
const COUNT_ALL = '/functions/v1/tg-send?action=app-import-preview', ADD_ALL = '/rest/v1/rpc/app_tg_contact_app_import', AUTO = '/rest/v1/rpc/app_tg_contacts_auto_state';
const PAGE = 1000, MANY_ROWS = 300, LOOK_FROM = 20; // 한 쪽, 화면 밖 줄을 미루는 줄 수(files.js와 같음), 주소록 안 찾기 칸이 나오는 줄 수
const COLS = 'id,kind,name,aliases,roles,tg_name,member_count,trusted_at,updated_at,deleted_at';
const when = at => formatSeoulTime(at, {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});
// 고치는 칸은 한 번에 하나만 열린다(줄마다 되풀이되는 단추가 아님).
const formFoot = group => `<div class="btn-row tgk-foot">${group ? '' : '<button type="button" class="row-act tgk-add" data-tgk-add>직책 추가</button>'}<button type="button" class="secondary" data-tgk-close>취소</button><button type="submit" class="primary">저장</button></div>`;
const findFoot = busy => `<div class="btn-row tgk-foot"><button type="button" class="secondary" data-tgk-find-close>취소</button><button type="submit" class="primary"${busy ? ' disabled' : ''}>찾기</button></div>`;
// 모두 가져오기 칸의 아래 단추(칸에 하나뿐): 넣을 수 있으면 [n명 넣기], 세지 못했거나 다시 세야 하면 [다시 세기].
const allFoot = ({going, wait, error, add}) => `<div class="btn-row tgk-foot"><button type="button" class="secondary" data-tgk-find-close${going ? ' disabled' : ''}>취소</button>${add ? `<button type="button" class="primary" data-tgk-all-add${wait ? ' disabled' : ''}>${add.toLocaleString('ko-KR')}명 넣기</button>` : error ? '<button type="button" class="primary" data-tgk-all-again>다시 세기</button>' : ''}</div>`;

export function mountTgContacts(host, {rt = window.KPTURuntime} = {}) {
  let people = null, trash = [], orgs = new Map(), picks = [], failed = false, editing = null, roles = [], busy = false, turn = 0, layer = null, loading = 0, again = false; // loading: 아직 답이 안 온 목록의 차례, again: 받던 목록을 저장 때문에 버렸으니 다시 받기
  let finder = null; // 열린 찾기 칸: {group(단체방 찾기인가), query, rows(null = 아직 안 찾음), busy, text} 또는 모두 가져오기 칸: {all: true, busy, saving, counts, text, error}
  let auto = null; // 저절로 넣기 한 줄: 마지막 때·수(서버)
  let look = ''; // 주소록 안 찾기 칸에 쓴 말
  const find = id => people?.find(c => c.id === id);

  let looking = null; // 지금 쓴 말의 찾기 규칙(앱 공용 비슷 찾기)
  const shown = c => !looking || looking.empty || !!looking.test(lookText(c, orgs));
  const setLook = v => { look = v; looking = v.trim() ? compileFind(v) : null; };
  const lookHtml = () => (people.length > LOOK_FROM || look ? `<div class="sl-row ps-field"><label class="ps-field-label" for="tgkLook">찾기</label><input id="tgkLook" type="search" data-tgk-look value="${esc(look)}" maxlength="64" placeholder="주소록에서 이름·별칭·직책" autocomplete="off" enterkeyhint="search"${editing === null ? '' : ' disabled'}></div>` : '');
  const lookNone = () => `<div role="status" data-tgk-look-none${people.some(shown) ? ' hidden' : ''}>${emptyHtml('없음')}</div>`;
  const row = c => {
    const wait = waitUntil(c);
    return `<div class="sl-row tgk-row" data-tgk="${esc(c.id)}" tabindex="0"${shown(c) ? '' : ' hidden'}><span class="sl-text"><span class="sl-label">${esc(nameOf(c))}</span><span class="sl-desc">${esc(contactDesc(c, orgs))}</span></span>${isGroup(c) ? '<span class="sl-sum">늘 앱에서 확인</span>' : wait ? `<span class="sl-sum">${esc(when(wait))}까지 앱에서 확인</span>` : ''}<button type="button" class="icon-btn tgk-more" data-tgk-more aria-label="${esc(nameOf(c))} 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button></div>`;
  };
  const roleHtml = (r, i) => `<div class="sl-row ps-field tgk-role" data-tgk-role="${i}"><span class="ps-field-label">${i ? '' : '직책'}</span>${r.until ? `<span class="tgk-past">전 ${esc([orgs.get(r.org_id), r.title].filter(Boolean).join(' '))}</span>`
    : `<select class="ds-pick" data-tgk-org aria-label="${esc(word('조직'))}"><option value="">${esc(word('조직'))} 없음</option>${[...new Set([...picks, r.org_id].filter(id => orgs.has(id)))].map(id => `<option value="${esc(id)}"${id === r.org_id ? ' selected' : ''}>${esc(orgs.get(id))}</option>`).join('')}</select><input type="text" data-tgk-title value="${esc(r.title || '')}" maxlength="40" placeholder="직책" aria-label="직책" autocomplete="off">${r.saved ? '<button type="button" class="row-act" data-tgk-past>지난 직책</button>' : ''}`}<button type="button" class="icon-btn" data-tgk-role-x aria-label="직책 빼기">✕</button></div>`;
  const form = c => `<form class="tgk-form" data-tgk-form="${esc(c.id)}" aria-label="${esc(nameOf(c))} 수정">
    <div class="sl-row ps-field"><label class="ps-field-label" for="tgkName">이름</label><input id="tgkName" type="text" data-tgk-name value="${esc(c.name)}" maxlength="64" autocomplete="off"></div>
    <div class="sl-row ps-field"><label class="ps-field-label" for="tgkAliases">별칭</label><input id="tgkAliases" type="text" data-tgk-aliases value="${esc((c.aliases || []).join(', '))}" placeholder="쉼표로 나눠 쓰기" autocomplete="off"></div>
    ${isGroup(c) ? '' : `<div data-tgk-roles>${roles.map(roleHtml).join('')}</div>`}
    <p class="sl-status sl-error" role="alert" data-tgk-error></p>
    ${formFoot(isGroup(c))}</form>`;
  const trashHtml = () => (trash.length ? foldRow({label: '휴지통', sum: `${trash.length}`, attrs: {'data-tgk-trash': true}, open: !!host.querySelector('[data-tgk-trash][open]'),
    body: trash.map(c => `<div class="sl-row sl-info"><span class="sl-text"><span class="sl-label">${esc(nameOf(c))}</span></span><button type="button" class="row-act" data-tgk-back="${esc(c.id)}">복구</button></div>`).join('')}) : '');

  // 찾기 칸: 입력 + [찾기], 아래에 찾은 사람 줄(누르면 넣기). 이미 있는 사람인지는 넣을 때 서버가 본다.
  const foundHtml = (p, i) => `<button type="button" class="row-act sl-row tgk-found" data-tgk-pick="${i}"${finder.busy ? ' disabled' : ''}><span class="sl-text"><span class="sl-label">${esc(cleanName(p.name))}${p.self ? ' (나)' : ''}</span><span class="sl-desc">${esc([p.username ? `@${p.username}` : '', p.is_contact ? '연락처' : '', p.last_chat_on ? `마지막 대화 ${p.last_chat_on.slice(2).replaceAll('-', '. ')}.` : ''].filter(Boolean).join(' · '))}</span></span></button>`;
  const roomHtml = (g, i) => `<button type="button" class="row-act sl-row tgk-found" data-tgk-pick="${i}"${finder.busy ? ' disabled' : ''}><span class="sl-text"><span class="sl-label">${esc(cleanName(g.title))}</span><span class="sl-desc">${esc(foundGroupDesc(g))}</span></span></button>`;
  const allHtml = () => {
    const {busy: wait, saving: going, counts, text, error, again} = finder, v = counts && importView(counts), say = text || v?.text || '';
    return `<div class="tgk-form" role="group" data-tgk-all aria-label="텔레그램 연락처 모두 가져오기" aria-busy="${wait ? 'true' : 'false'}">
    ${v ? v.rows.map(infoRow).join('') : wait ? waitHtml({rows: 3}) : ''}
    <p class="sl-status${error ? ' sl-error' : ''}" role="status" data-tgk-say>${esc(say)}</p>
    ${allFoot({going, wait, error, add: again ? 0 : v?.add || 0})}</div>`;
  };
  const finderHtml = () => finder?.all ? allHtml() : finder ? `<form class="tgk-form" data-tgk-finder${finder.group ? ' data-tgk-finder-group' : ''} aria-label="텔레그램에서 ${finder.group ? '단체방' : '사람'} 찾기">
    <div class="sl-row ps-field"><label class="ps-field-label" for="tgkFind">찾기</label><input id="tgkFind" type="text" data-tgk-query value="${esc(finder.query)}" maxlength="64" placeholder="${finder.group ? '방 이름(비우면 최근 방)' : '이름이나 @아이디'}" autocomplete="off" enterkeyhint="search"></div>
    ${finder.rows ? finder.rows.map(finder.group ? roomHtml : foundHtml).join('') : finder.busy ? waitHtml({rows: 2}) : ''}
    <p class="sl-status${finder.error ? ' sl-error' : ''}" role="status" data-tgk-say>${esc(finder.text || '')}</p>
    ${findFoot(finder.busy)}</form>`
    : editing === null ? '<button type="button" class="row-act tgk-new" data-tgk-new>+ 사람</button><button type="button" class="row-act tgk-new" data-tgk-new-group>+ 단체방</button><button type="button" class="row-act tgk-new" data-tgk-new-all>텔레그램 연락처 모두 가져오기</button>' : '';
  const autoHtml = () => { const v = autoLine(auto, when); return v ? `<p class="sl-status tgk-auto${v.error ? ' sl-error' : ''}" data-tgk-auto>${esc(v.text)}</p>` : ''; };
  // 찾기 칸만 다시 그린다(쓰던 글·목록 자리 그대로).
  function drawFinder({focus = ''} = {}) {
    const el = host.querySelector('[data-tgk-finder-slot]'); if (!el) return;
    el.innerHTML = finderHtml(); if (focus) el.querySelector(focus)?.focus({preventScroll: true});
  }
  const FIND_SAY = {TG_NOT_CONNECTED: '텔레그램 연결이 끊겼어요. 위에서 다시 연결해 주세요.', TG_BLOCKED: '텔레그램이 잠시 막았어요. 조금 뒤에 다시 찾아 주세요.', RATE_LIMITED: '너무 많이 찾았어요. 조금 뒤에 다시 찾아 주세요.'};
  async function findPeople() {
    const query = host.querySelector('[data-tgk-query]').value.replace(/\s+/g, ' ').trim(); if (!finder || finder.busy) return;
    const group = !!finder.group;
    if (!query && !group) { host.querySelector('[data-tgk-query]').focus(); return; }
    const mine = finder = {group, query, rows: null, busy: true}; drawFinder();
    try {
      const out = await rt.api(group ? FIND_GROUPS : FIND, {method: 'POST', body: {query}, refreshSession: false, singleFlight: false});
      if (finder !== mine) return;
      const rows = group ? (Array.isArray(out?.groups) ? out.groups : []) : Array.isArray(out?.candidates) ? out.candidates : [];
      finder = {group, query, rows, busy: false, text: rows.length ? '' : group ? '찾은 단체방이 없어요. 방 이름을 줄여서 찾아보세요.' : '찾은 사람이 없어요. @아이디로도 찾아보세요.'};
    } catch (e) { if (finder !== mine) return; finder = {group, query, rows: null, busy: false, error: true, text: FIND_SAY[e?.serverCode] || '찾지 못했어요. 다시 눌러 주세요.'}; }
    drawFinder({focus: finder.rows?.length ? '[data-tgk-pick]' : '[data-tgk-query]'});
  }
  async function addPerson(p) {
    if (!p || finder.busy) return;
    const mine = finder = {...finder, busy: true, error: false, text: '넣는 중…'}; drawFinder();
    try {
      const out = mine.group ? await rt.api(ADD_GROUP, {method: 'POST', body: {p_kind: String(p.kind), p_peer: String(p.peer_id)}, singleFlight: false})
        : await rt.api(ADD, {method: 'POST', body: {p_candidate: String(p.user_id)}, singleFlight: false});
      if (finder !== mine) { if (editing === null) void load(); return; } // 넣는 사이 닫았으면 목록만 새로
      finder = null; await load(); if (find(out?.id)) edit(out.id); else { dropLayer(); render(); }
    } catch (e) {
      if (finder !== mine) return;
      const text = /EXISTS/.test(String(e?.message || '') + JSON.stringify(e?.payload || '')) ? '이미 주소록에 있어요.' : /TOO_MANY/.test(String(e?.message || '')) ? '주소록이 가득 찼어요.' : '넣지 못했어요. 다시 찾아서 눌러 주세요.';
      finder = {...mine, busy: false, error: true, text}; drawFinder({focus: '[data-tgk-pick]'});
    }
  }

  // 모두 가져오기 ①: 서버가 텔레그램 연락처를 세어 숫자만 준다. 아직 아무것도 저장하지 않는다.
  async function countAll() {
    const mine = finder = {all: true, busy: true, text: '텔레그램 연락처를 세는 중…'}; drawFinder({focus: '[data-tgk-find-close]'});
    let next;
    try {
      const counts = await rt.api(COUNT_ALL, {method: 'POST', body: {}, refreshSession: false, singleFlight: false, timeoutMs: 60000});
      if (!Number.isInteger(counts?.total)) throw new Error('bad_counts');
      next = {all: true, counts};
    } catch (e) { next = {all: true, error: true, text: countError(e?.serverCode, Number(e?.retryAfter) || 0)}; }
    if (finder !== mine) return; // 세는 사이 닫았다
    finder = next; drawFinder({focus: '[data-tgk-find-close]'});
  }
  // ②: 숫자를 보고 누른 뒤에만. 같은 명단 번호로 다시 보내도 서버가 한 번만 넣는다.
  async function addAll() {
    if (!finder?.counts?.import_id || finder.busy) return;
    const mine = finder = {...finder, busy: true, saving: true, error: false, text: '넣는 중…'}; drawFinder();
    let out;
    try { out = await rt.api(ADD_ALL, {method: 'POST', body: {p_import: mine.counts.import_id}, singleFlight: false}); if (!Number.isInteger(out?.added)) throw new Error('bad_answer'); }
    catch (e) {
      if (finder !== mine) return;
      finder = {...mine, busy: false, saving: false, error: true, ...importError(String(e?.message || '') + JSON.stringify(e?.payload || ''))}; drawFinder({focus: finder.again ? '[data-tgk-all-again]' : '[data-tgk-all-add]'}); return;
    }
    notify(importedSay(out));
    if (finder === mine) { dropLayer(); finder = null; }
    if (!people) return; // 화면을 떠났다
    await load(); drawFinder(); host.querySelector('[data-tgk-new-all]')?.focus({preventScroll: true});
  }

  function render() {
    const open = !!host.querySelector('[data-tgk-fold][open]');
    const body = failed ? failHtml({retry: 'data-tgk-retry'}) : !people ? waitHtml({rows: 2})
      : `<div><div data-tgk-finder-slot>${finderHtml()}</div>${autoHtml()}</div>` + lookHtml() + (people.length ? people.map(c => (c.id === editing ? form(c) : row(c))).join('') + lookNone() : emptyHtml('없음')) + trashHtml();
    host.innerHTML = groupHtml([foldRow({label: '주소록', sum: people ? bookSum(people) : '', body, attrs: {'data-tgk-fold': true, 'data-tgk-many': !!people && people.length > MANY_ROWS}, open})]);
  }
  async function load() {
    const mine = ++turn, during = saving.size > 0; loading = mine;
    try {
      const [rows, teams, assignees, ran] = await Promise.all([
        readPages(at => rt.api(`${TABLE}?kind=in.(person,group)&select=${COLS}&order=send_count.desc,name.asc,id.asc&limit=${PAGE}&offset=${at}`, {singleFlight: false}), {size: PAGE, key: 'tg-contacts'}),
        rt.api('/rest/v1/app_suborganizations?select=id,name,active&order=name.asc&limit=1000', {singleFlight: false}),
        rt.api(`/rest/v1/app_suborganization_assignees?user_id=eq.${encodeURIComponent(rt.context?.read?.()?.user?.id || '')}&select=organization_id&limit=1000`, {singleFlight: false}).catch(() => []),
        rt.api(AUTO, {method: 'POST', body: {}, singleFlight: false}).catch(() => auto),
      ]);
      if (mine !== turn || editing) return; // 고치는 중이면 칸을 빼앗지 않는다
      if (people && saving.size) { again = true; return; } // 저장보다 앞선 목록일 수 있다: 저장이 끝나면 다시 받는다
      if (people && during) { loading = 0; void load(); return; }
      const list = [...new Map(rows.map(c => [c.id, c])).values()].map((c, n) => ({...c, n})); // n: 받은 차례(되돌리면 그 자리로)
      people = list.filter(c => !c.deleted_at); trash = list.filter(c => c.deleted_at);
      auto = ran;
      const allOrgs = Array.isArray(teams) ? teams : [], choices = pickMyOrganizations(allOrgs, Array.isArray(assignees) ? assignees : []);
      orgs = new Map(allOrgs.map(o => [o.id, o.name])); failed = false; // 이름은 모두, 고르기는 내 담당조직만(앱 공용 규칙)
      picks = (window.KPTUOrganizationOrder?.forPicker?.(choices) ?? choices).map(o => o.id);
    } catch { if (mine !== turn || people) return; failed = true; } finally { if (loading === mine) loading = 0; }
    redraw();
  }
  // 읽은 판 그대로일 때만. 바뀐 줄이 없으면(다른 곳에서 바뀜) null.
  async function patch(c, body) {
    const out = await rt.api(`${TABLE}?id=eq.${c.id}&updated_at=eq.${encodeURIComponent(c.updated_at)}&select=${COLS}`,
      {method: 'PATCH', body, prefer: 'return=representation', singleFlight: false});
    return Array.isArray(out) && out[0]?.id === c.id ? {...out[0], n: c.n} : null;
  }
  // 같은 사람의 저장은 차례로: 앞 저장이 끝나야 그 뒤 판(updated_at)을 알 수 있다(되돌리기 바로 뒤 삭제가 옛 판으로 나가 거절되던 것). 앞 저장이 안 됐으면 읽어 둔 판 그대로.
  // known: 서버에 있다고 아는 마지막 줄(잇따라 실패하면 화면은 이리로 돌아간다). error: 보내지 못함, saved도 error도 없으면 다른 곳에서 바뀜.
  const saving = new Map(); // id → 마지막 저장
  function inTurn(c, body) {
    const before = saving.get(c.id);
    const run = (async () => {
      const known = (before && (await before).known) || c;
      try { const saved = await patch({...c, updated_at: known.updated_at}, body); return {saved, known: saved || known}; } catch (error) { return {saved: null, known, error}; }
    })();
    saving.set(c.id, run); void run.then(() => { if (saving.get(c.id) === run) saving.delete(c.id); });
    return run;
  }
  // 뒤로가기 = 열린 칸(찾기 또는 고치기, 한 번에 하나)만 닫기. 저장하는 중에는 그대로.
  function openLayer() { layer ||= window.KPTURouter?.layer?.open('tg-contact-edit', {close: () => { if (busy || finder?.saving) return false; layer = null; if (finder) closeFinder(); else close(); return true; }}) || null; }
  function dropLayer() { if (layer) { const l = layer; layer = null; l.close(); } }
  function openFinder(group = false) { finder = {group, query: '', rows: null, busy: false, text: ''}; openLayer(); drawFinder({focus: '[data-tgk-query]'}); }
  function openAll() { openLayer(); void countAll(); }
  function closeFinder() { if (finder?.saving) return; const from = finder?.all ? '[data-tgk-new-all]' : '[data-tgk-new]'; dropLayer(); finder = null; drawFinder({focus: from}); }
  function edit(id) {
    const c = find(id); if (!c || busy) return;
    editing = id; finder = null; roles = (c.roles || []).map(r => ({...r, saved: true})); render();
    openLayer();
    host.querySelector('[data-tgk-name]')?.focus({preventScroll: true});
  }
  function close() {
    dropLayer();
    const id = editing; editing = null; render();
    host.querySelector(`[data-tgk="${id}"]`)?.focus({preventScroll: true});
  }
  const readRoles = () => { if (isGroup(find(editing))) { roles = []; return; } host.querySelectorAll('[data-tgk-role]').forEach(el => { const r = roles[Number(el.dataset.tgkRole)]; if (!r.until) { r.org_id = el.querySelector('[data-tgk-org]').value || null; r.title = el.querySelector('[data-tgk-title]').value; } }); };
  const drawRoles = () => { host.querySelector('[data-tgk-roles]').innerHTML = roles.map(roleHtml).join(''); };
  const say = text => { const el = host.querySelector('[data-tgk-error]'); if (el) el.textContent = text; };
  async function save() {
    const c = find(editing); if (!c || busy) return;
    readRoles();
    const {body, error} = contactPatch({name: host.querySelector('[data-tgk-name]').value, aliases: host.querySelector('[data-tgk-aliases]').value, roles: roles.map(({saved, ...r}) => r)});
    if (error) { say(error); return; }
    busy = true; say('');
    const button = host.querySelector('.tgk-foot .primary'); button.disabled = true;
    try {
      const {saved: next, error: failedSave} = await inTurn(c, body); if (failedSave) throw failedSave;
      if (next) { people = people.map(x => (x.id === c.id ? next : x)); close(); }
      else say('다른 곳에서 먼저 바뀌었어요. 취소하고 다시 열어 주세요.');
    } catch { say('저장하지 못했어요. 다시 눌러 주세요.'); } finally { busy = false; button.disabled = false; }
  }
  // 목록만 바뀐 다시 그리기: 고치거나 찾느라 쓰던 글과 초점은 그대로 둔다. 고치던 줄이 목록에서 없어졌으면 칸을 닫는다.
  function redraw() {
    if (finder) finder.query = host.querySelector('[data-tgk-query]')?.value ?? finder.query;
    if (editing !== null && !find(editing)) { dropLayer(); editing = null; }
    const slot = () => [...host.querySelectorAll('.tgk-form input, .tgk-form select, [data-tgk-look]')], at = slot().indexOf(document.activeElement); // 직책 칸은 id가 없어 차례로 찾는다
    const boxes = ['#tgkName', '#tgkAliases'], kept = editing === null ? [] : boxes.map(b => host.querySelector(b)?.value);
    if (editing !== null) readRoles();
    render();
    kept.forEach((v, i) => { const el = host.querySelector(boxes[i]); if (el && v !== undefined) el.value = v; });
    if (at >= 0) { const el = slot()[at]; el?.focus({preventScroll: true}); if (el?.matches('[data-tgk-look]')) el.setSelectionRange(look.length, look.length); }
  }
  // 휴지통·복구: 화면 먼저, 못 하면 되돌린다.
  async function move(c, out) {
    const next = {...c, deleted_at: out ? new Date().toISOString() : null};
    // 화면을 비운 뒤(clear)에는 그리지 않는다. 받던 목록은 이 저장보다 앞선 것이라 버리고, 저장이 끝나면 다시 받는다.
    const place = v => { if (!people) return; people = people.filter(x => x.id !== v.id); trash = trash.filter(x => x.id !== v.id); if (v.deleted_at) trash = [v, ...trash]; else people = [...people, v].sort((a, b) => a.n - b.n); redraw(); };
    if (loading) { again = true; turn++; }
    place(next);
    const run = inTurn(c, {deleted_at: next.deleted_at}), {saved, known} = await run;
    const later = saving.has(c.id) && saving.get(c.id) !== run; // 그사이 같은 줄을 또 바꿨으면 화면은 그 뒤 것이 정한다
    const reload = () => { if (people && !later) { again = false; void load(); } };
    if (!saved) { if (!later) place(known); reload(); notify(out ? '삭제하지 못했어요' : '복구하지 못했어요', {error: true}); return false; }
    if (later) return true;
    if (people) { const swap = list => list.map(x => (x.id === c.id ? saved : x)); people = swap(people); trash = swap(trash); redraw(); }
    if (again && !saving.size) reload();
    // 되돌리기는 지금 휴지통에 있는 줄로(그사이 [복구]했으면 할 일 없음). 화면을 떠났으면 저장한 줄로.
    if (out) notify('휴지통으로 옮겼어요.', {deleted: true, undo: () => { const now = people ? trash.find(x => x.id === c.id) : saved; return now ? move(now, false) : true; }, label: `${nameOf(c)} 주소록 삭제`});
    return true;
  }
  const menu = (trigger, at = null) => {
    const el = trigger.closest('[data-tgk]'), c = el && find(el.dataset.tgk); if (!c) return;
    openRowMenu(trigger, {key: `tgk:${c.id}`, label: nameOf(c), at, row: el, items: [{id: 'edit', label: '수정'}, {id: 'delete', label: MENU_WORDS.delete, last: true}],
      run: id => { if (id === 'edit') edit(c.id); else void move(c, true); }});
  };
  bindRowMenuInput(host, {item: '[data-tgk]', open: (el, at) => menu(el, at), skip: '[data-tgk-more]'});
  host.addEventListener('click', e => {
    const t = e.target, on = sel => t.closest?.(sel);
    if (on('[data-tgk-retry]')) { failed = false; render(); void load(); return; }
    if (on('[data-tgk-more]')) { menu(on('[data-tgk-more]')); return; }
    if (on('[data-tgk-close]')) { if (!busy) { close(); void load(); } return; }
    if (on('[data-tgk-add]')) { readRoles(); roles.push({org_id: null, title: ''}); drawRoles(); [...host.querySelectorAll('[data-tgk-title]')].at(-1)?.focus(); return; }
    const x = on('[data-tgk-role-x]'), past = on('[data-tgk-past]');
    if (x || past) {
      readRoles(); const i = Number((x || past).closest('[data-tgk-role]').dataset.tgkRole);
      if (x) roles.splice(i, 1); else roles[i].until = seoulDateKey(Date.now());
      drawRoles(); return;
    }
    const back = on('[data-tgk-back]');
    if (back) { const c = trash.find(v => v.id === back.dataset.tgkBack); if (c) void move(c, false); return; }
    if (on('[data-tgk-new]')) { openFinder(); return; }
    if (on('[data-tgk-new-group]')) { openFinder(true); return; }
    if (on('[data-tgk-new-all], [data-tgk-all-again]')) { openAll(); return; }
    if (on('[data-tgk-all-add]')) { void addAll(); return; }
    if (on('[data-tgk-find-close]')) { closeFinder(); return; }
    const pick = on('[data-tgk-pick]'); if (pick) { void addPerson(finder?.rows?.[Number(pick.dataset.tgkPick)]); return; }
    const el = on('[data-tgk]'); if (el) edit(el.dataset.tgk);
  });
  // 주소록 안 찾기: 다시 그리지 않고 줄만 가렸다 보인다(쓰던 글·자판 그대로).
  host.addEventListener('input', e => {
    if (!e.target.matches?.('[data-tgk-look]') || !people) return;
    setLook(e.target.value);
    let any = false;
    for (const c of people) { const el = host.querySelector(`[data-tgk="${c.id}"]`), show = shown(c); any ||= show; if (el) el.hidden = !show; }
    host.querySelector('[data-tgk-look-none]').hidden = any;
  });
  host.addEventListener('submit', e => { if (e.target.matches('[data-tgk-finder]')) { e.preventDefault(); void findPeople(); return; } if (e.target.matches('[data-tgk-form]')) { e.preventDefault(); void save(); } });
  host.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches?.('[data-tgk]')) { e.preventDefault(); edit(e.target.dataset.tgk); }
    if (e.key === 'Escape' && e.target.closest?.('[data-tgk-finder], [data-tgk-all]')) { e.preventDefault(); e.stopPropagation(); closeFinder(); return; }
    if (e.key === 'Escape' && e.target.closest?.('[data-tgk-form]') && !busy) { e.preventDefault(); close(); }
  });
  return {load, clear: () => { turn++; loading = 0; again = false; people = null; trash = []; auto = null; editing = null; finder = null; setLook(''); failed = false; host.replaceChildren(); }};
}
