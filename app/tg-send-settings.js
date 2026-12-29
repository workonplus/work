// TGSEND PR4(요청 4380, 설계 docs/design/tg-send.md 4.2·10·12절): 내 프로필 '텔레그램 보내기' 장의 화면 주인 하나.
// - 이 장은 서버 화면 확인(app_tg_send_login_check, 일반 로그인만 · 운영자 기능 tg_send 허용 작업공간만)이 참일 때만 있다.
//   거짓·실패면 첫 화면 줄도 없다(숨김이 아니라 그리지 않음). 실제로 막는 것은 서버(tg-send 함수·DB 함수)다.
// - 상태·연결·끊기는 tg-send 함수 하나(?action=status|login-start|login-code|login-password|disconnect). 세션·코드·비밀번호는
//   서버를 지나기만 하고, 이 화면은 입력칸 값을 어디에도 남기지 않는다(보낸 뒤 칸을 비움, 기기 저장 없음).
// - 보낸 글: app_tg_sends·app_tg_send_items를 주인 읽기 정책으로 읽기만(최근 20건, 확인하지 않은 초안은 뺌). 보낼 글은 Claude 대화에서만 만든다.
// - TGSEND2 PR4(요청 4636): 맨 위는 '보낼 글 확인' 칸(tg-confirm.js). 그 칸을 먼저 그린 뒤 아래를 그린다(늦게 끼어들어 밀지 않게).
//   '늘 WORK ON+에서 확인'은 서버 설정(app_tg_send_always_set) — 누르면 바로 바뀌고, 저장하지 못하면 되돌린다.
// - 상태를 받은 뒤 한 번에 그린다(RC5-01). 다시 그리기가 입력 중인 칸 값·초점을 빼앗지 않게 입력칸은 단계가 바뀔 때만 새로 그린다.
import {APP_NAME} from './brand/brand.mjs';
import {tgState, summaryText, phoneValue, codeValue, errorText, sendLine} from './tg-send-model.mjs';
import {myFeatures} from './my-features.js';
import {formatSeoulTime} from './meeting-time.js';
import {mountTgConfirm} from './tg-confirm.js';
import {mountTgContacts} from './tg-contacts.js';
import {onWaiting, waitingNow, setAlways} from './tg-confirm-data.js';
import {waitHtml, failHtml} from './wait-state.js';
import {askConfirm} from './small-notice.js';
import {esc, groupHtml, infoRow, actionRow, foldRow, switchRow, noteHtml} from './settings-list.mjs';

const CHECK = '/rest/v1/rpc/app_tg_send_login_check';
const FN = '/functions/v1/tg-send';
const SENDS = '/rest/v1/app_tg_sends';
const ITEMS = '/rest/v1/app_tg_send_items';
const RECENT = 20;
const when = at => formatSeoulTime(at, {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'});
const day = at => formatSeoulTime(at, {year: 'numeric', month: 'numeric', day: 'numeric'});

/** host 안을 이 함수만 그린다. 허용 안 된 계정은 장이 비고 첫 화면 줄도 없다(onSummary show:false). */
export function mountTgSendSettings(host, {rt = window.KPTURuntime, onSummary} = {}) {
  let state = null, loaded = false, busy = false, error = '', loading = null, stepDrawn = '';
  let sends = null, sendsFailed = false;
  host.innerHTML = '<div data-tgs-confirm></div><div data-tgs-main></div><div class="tgk" data-tgs-contacts></div>';
  const contacts = mountTgContacts(host.querySelector('[data-tgs-contacts]'), {rt});
  const main = host.querySelector('[data-tgs-main]');
  const confirm = mountTgConfirm(host.querySelector('[data-tgs-confirm]'), {rt, onSettled: () => { if (state) void loadSends(); }});
  const call = (action, body) => rt.api(`${FN}?action=${action}`, {method: 'POST', body: body || {}, refreshSession: false, singleFlight: false});

  const fieldRow = ({id, label, type = 'text', mode = '', auto = 'off', hint = ''}) =>
    `<div class="sl-row ps-field"><label class="ps-field-label" for="${id}">${esc(label)}</label><input id="${id}" type="${type}"${mode ? ` inputmode="${mode}"` : ''} autocomplete="${auto}" placeholder="${esc(hint)}" aria-label="${esc(label)}" spellcheck="false"></div>`;

  function stepHtml(s) {
    if (s.status === 'pending_code') {
      return groupHtml([
        fieldRow({id: 'tgsCode', label: '코드', mode: 'numeric', auto: 'one-time-code', hint: '텔레그램 앱에 온 숫자'}),
        actionRow({label: '연결', attrs: {'data-tgs-code': true}, disabled: busy, busy}),
        actionRow({label: '처음부터', attrs: {'data-tgs-restart': true}, disabled: busy}),
      ], {title: '코드 넣기'}) + noteHtml('텔레그램 앱에 온 코드를 그대로 넣어요');
    }
    if (s.status === 'pending_password') {
      return groupHtml([
        fieldRow({id: 'tgsPassword', label: '비밀번호', type: 'password', hint: '2단계 비밀번호'}),
        actionRow({label: '연결', attrs: {'data-tgs-password': true}, disabled: busy, busy}),
        actionRow({label: '처음부터', attrs: {'data-tgs-restart': true}, disabled: busy}),
      ], {title: '2단계 비밀번호'}) + noteHtml('비밀번호는 저장하지 않아요');
    }
    if (s.status === 'off') {
      return groupHtml([
        fieldRow({id: 'tgsPhone', label: '전화번호', type: 'tel', mode: 'tel', auto: 'tel', hint: '+82 10…'}),
        actionRow({label: '코드 받기', attrs: {'data-tgs-start': true}, disabled: busy || !s.ready, busy}),
      ], {title: '연결하기'}) + noteHtml(s.ready ? `내 텔레그램 계정으로 Claude가 1:1로 보내요 · 텔레그램 기기 목록에 ${APP_NAME} 서버로 보여요` : '서버 준비가 아직 안 됐어요(관리자 설정 필요)');
    }
    return '';
  }

  function sendsHtml() {
    if (sendsFailed) return failHtml({retry: 'data-tgs-retry'});
    if (!sends) return waitHtml({rows: 2});
    if (!sends.jobs.length) return '';
    return `<ol class="mr-log">${sends.jobs.map(job => {
      const line = sendLine(job, sends.items);
      // 글자 바꾸기(esc)는 infoRow가 desc에 한 번만 한다(여기서 또 하면 '&'가 '&amp;'로 보임).
      const people = line.people.map(p => `${p.name} ${p.result}`).join(' · ');
      const file = line.files && `파일 ${line.files}`;
      return `<li>${infoRow({label: line.text || file || '(빈 글)', desc: [when(job.created_at), line.text && file, people].filter(Boolean).join(' · '), sum: line.sum})}</li>`;
    }).join('')}</ol>`;
  }

  function render() {
    if (!state) { main.innerHTML = ''; if (loaded) onSummary?.({show: false}); return; }
    const s = state;
    onSummary?.({text: summaryText(s)});
    const step = `${s.status}:${s.ready}`;
    // 입력 단계가 그대로면 입력칸이 든 묶음은 다시 그리지 않는다(입력 중인 값·초점 보존). 버튼 사용 가능 여부만 맞춘다.
    const stepHost = host.querySelector('[data-tgs-step]');
    if (stepHost && stepDrawn === step && s.status !== 'connected') {
      stepHost.querySelectorAll('button').forEach(b => { b.disabled = busy || (b.hasAttribute('data-tgs-start') && !s.ready); b.toggleAttribute('aria-busy', busy && !b.hasAttribute('data-tgs-restart')); });
      const err = host.querySelector('[data-tgs-error]');
      if (err) { err.textContent = error; err.hidden = !error; }
      const fold = host.querySelector('[data-tgs-sends-host]');
      if (fold) fold.innerHTML = sendsFold();
      return;
    }
    stepDrawn = step;
    main.innerHTML = groupHtml([
      infoRow({label: '연결', sum: s.status === 'connected' ? (s.name ? `연결됨 · ${s.name}` : '연결됨') : s.status === 'off' ? '연결 안 됨' : '연결하는 중', sumAttrs: {'data-tgs-state': s.status}}),
      s.status === 'connected' && s.connectedAt ? infoRow({label: '연결한 날', sum: day(s.connectedAt)}) : '',
      s.status === 'connected' && waitingNow()?.allowed ? switchRow({label: `늘 ${APP_NAME}에서 확인`, desc: '꺼 두어도 새 사람이나 6명 넘게 보낼 때는 여기서 확인해요', checked: waitingNow().always, attrs: {'data-tgs-always': true}}) : '',
      s.status === 'connected' ? actionRow({label: '연결 끊기', danger: true, disabled: busy, attrs: {'data-tgs-disconnect': true}}) : '',
    ]) + `<div data-tgs-step>${stepHtml(s)}</div>`
      + `<p class="sl-status sl-error mr-error" role="alert" data-tgs-error${error ? '' : ' hidden'}>${esc(error)}</p>`
      + noteHtml(s.status === 'connected' ? 'claude.ai 커넥터 도구 권한에서 텔레그램 보내기를 매번 묻기로 두세요 · 보낸 글은 되돌릴 수 없어요' : '')
      + `<div data-tgs-sends-host>${sendsFold()}</div>`;
  }
  const sendsFold = () => groupHtml([foldRow({label: '보낸 글', sum: sends ? (sends.jobs.length ? `${sends.jobs.length}건` : '없음') : '', body: sendsHtml(), attrs: {'data-tgs-sends': true}, open: !!host.querySelector('[data-tgs-sends][open]')})]);

  async function act(action, body, field) {
    if (busy) return;
    busy = true; error = ''; render();
    try {
      const answer = await call(action, body);
      const next = tgState({...answer, ok: true, ready: state.ready});
      if (next) {
        const on = next.status === 'connected';
        state = {...next, name: next.name || (on ? state.name : ''), connectedAt: next.connectedAt || (on ? state.connectedAt : '')};
      }
      if (state.status === 'connected' && action !== 'disconnect') void loadSends();
    } catch (err) {
      error = errorText(err);
      if (err?.serverCode === 'LOGIN_EXPIRED' || err?.serverCode === 'CODE_EXPIRED') { await refresh(); }
    } finally {
      if (field) field.value = ''; // 코드·비밀번호는 보낸 뒤 칸에 남기지 않는다
      busy = false; render();
    }
  }

  host.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest?.('[data-tgs-retry]')) { void loadSends(); return; }
    if (t.closest?.('[data-tgs-start]')) {
      const field = host.querySelector('#tgsPhone');
      const phone = phoneValue(field?.value);
      if (!phone) { error = errorText({serverCode: 'BAD_PHONE'}); render(); return; }
      await act('login-start', {phone}); // 번호 칸은 틀렸을 때 고쳐 쓰게 둔다(다음 단계로 가면 칸째 사라짐)
      return;
    }
    if (t.closest?.('[data-tgs-code]')) {
      const field = host.querySelector('#tgsCode');
      const code = codeValue(field?.value);
      if (!code) { error = errorText({serverCode: 'BAD_CODE'}); render(); return; }
      await act('login-code', {code}, field);
      return;
    }
    if (t.closest?.('[data-tgs-password]')) {
      const field = host.querySelector('#tgsPassword');
      const password = String(field?.value || '');
      if (!password) { error = errorText({serverCode: 'BAD_PASSWORD'}); render(); return; }
      await act('login-password', {password}, field);
      return;
    }
    const restart = t.closest?.('[data-tgs-restart]');
    if (restart) {
      if (busy) return;
      state = {...state, status: 'off'}; error = ''; render();
      return;
    }
    const off = t.closest?.('[data-tgs-disconnect]');
    if (off && !busy) {
      if (!(await askConfirm(off, {text: '텔레그램 보내기 연결을 끊을까요?', note: `텔레그램 기기 목록에서도 ${APP_NAME} 서버가 빠져요. 보낸 글 기록은 남아요.`, ok: '연결 끊기', danger: true}))) return;
      await act('disconnect', {});
    }
  });
  let alwaysTurn = 0;
  host.addEventListener('change', async e => {
    if (!e.target.matches?.('[data-tgs-always]')) return;
    const on = e.target.checked, mine = ++alwaysTurn;
    error = ''; showError();
    try { await setAlways(rt, on); } catch {
      if (mine !== alwaysTurn) return;
      syncAlways(); error = '저장하지 못했어요. 다시 해 주세요.'; showError();
    }
  });
  function showError() { const el = main.querySelector('[data-tgs-error]'); if (el) { el.textContent = error; el.hidden = !error; } }
  function syncAlways() { const el = main.querySelector('[data-tgs-always]'), now = waitingNow(); if (el && now) el.checked = now.always; }
  onWaiting(syncAlways);
  host.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches?.('#tgsPhone,#tgsCode,#tgsPassword')) return;
    e.preventDefault();
    host.querySelector({tgsPhone: '[data-tgs-start]', tgsCode: '[data-tgs-code]', tgsPassword: '[data-tgs-password]'}[e.target.id])?.click();
  });

  async function loadSends() {
    sendsFailed = false; sends = null; render();
    try {
      const jobs = await rt.api(`${SENDS}?select=id,created_at,text,status,recipient_count,files&or=(confirmed_at.not.is.null,drafted_at.is.null)&order=created_at.desc&limit=${RECENT}`, {singleFlight: false});
      const list = Array.isArray(jobs) ? jobs : [];
      const ids = list.map(j => j.id).filter(id => /^[0-9a-f-]{36}$/i.test(String(id)));
      const items = ids.length ? await rt.api(`${ITEMS}?select=job_id,position,name,status,reason,reason_detail,peer_kind&job_id=in.(${ids.join(',')})`, {singleFlight: false}) : [];
      sends = {jobs: list, items: Array.isArray(items) ? items : []};
    } catch { sendsFailed = true; }
    render();
  }

  async function refresh() {
    try { state = tgState(await call('status')) || state; } catch { /* 앞 상태 그대로 */ }
  }

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        // 서버 허용 표에 tg_send가 없는 계정은 아무것도 묻지 않는다. 있으면 화면 확인(읽기 전용 함수라 GET)을 받은 뒤에만 상태를 묻는다.
        if (!loaded) confirm.wait();
        const list = await myFeatures(rt).catch(() => []);
        const open = list.includes('tg_send');
        const asked = open ? confirm.load() : null; // 기다리는 확인이 급하니 함께 읽는다
        const check = open ? await rt.api(CHECK, {singleFlight: false}) : null;
        const next = check && check.allowed === true ? tgState(await call('status')) : null;
        await asked;
        state = next;
      } catch { state = null; } // 허용 안 됨·함수 배포 전·읽기 실패 → 첫 화면 줄 없음
      if (!state) { confirm.clear(); contacts.clear(); }
      loaded = true;
      render();
      if (state) { void contacts.load(); await loadSends(); }
    })().finally(() => { loading = null; });
    return loading;
  }
  render();
  return {load};
}
