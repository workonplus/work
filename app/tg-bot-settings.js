// TGBOT PR4(설계 docs/design/tg-bot-commands.md 4·5절 B3, tg-bot-build.md 1절): 내 프로필 '텔레그램 봇 연결' 장의 화면 주인 하나.
// - 이 장은 서버 허용 표에 tg_bot이 있고(app_my_features) tg-bot 함수가 상태를 답할 때만 있다. 아니면 첫 화면 줄도 없다(숨김이 아니라 그리지 않음).
//   실제로 막는 것은 서버다: tg-bot 함수가 허용 표에 없는 작업공간·위임 열쇠를 거절하고, 읽기·쓰기는 DB 문지기가 연결 줄로 판정한다.
// - 상태·연결·끊기는 tg-bot 함수(?action=status|oauth-start|pair-code|disconnect). 열쇠·텔레그램 사람 번호·방 번호는 서버에만 있고 화면에 오지 않는다.
// - 처음 묶기·다시 묶기(검토 3번): 이 화면(일반 로그인)이 만든 한 번 쓰는 짧은 코드가 든 텔레그램 주소로만. 번호를 손으로 적는 칸은 없다.
// - 끊기(검토 ① 조건): 서버가 보관 줄까지 비웠다고 답하고, 다시 물은 상태도 '연결 없음'일 때만 '연결을 끊었어요'라고 알린다.
// - 봇 함수가 아직 없으면(첫 배포 전, 404) 연결 줄이 있는 작업공간에서는 '준비 중'으로만 그린다(단추는 못 누름). 줄도 없으면 장이 없다.
// - 읽을 영역·이 연결 끊기는 연결 표(app_mcp_clients)의 봇 줄(kind 'bot', SQL로만 생김)을 고친다 — 주인만·일반 로그인만·칸 단위 권한(Claude 연결과 같은 겹).
//   끊기는 두 곳 모두: 연결 줄의 끊은 시각(DB 문지기가 바로 거절) → 서버의 열쇠·짝·단추 지우기.
// - 상태와 연결 줄을 함께 받은 뒤 한 번에 그린다. 기기에는 아무것도 남기지 않는다.
import {BOT_FEATURE, BOT_KIND, botState, botRow, isArea, ABSENT_STATE, isAbsent, disconnectDone, summaryText, stateText, safeAuthorizeUrl, safeTelegramUrl, botChatUrl, backResult, errorText} from './tg-bot-model.mjs';
import {AREA_COLUMNS, shownAreas} from './mcp-read-model.mjs';
import {myFeatures} from './my-features.js';
import {formatSeoulTime} from './meeting-time.js';
import {askConfirm, notify} from './small-notice.js';
import {esc, groupHtml, infoRow, actionRow, linkRow, switchRow} from './settings-list.mjs';

const FN = '/functions/v1/tg-bot';
const CLIENTS = '/rest/v1/app_mcp_clients';
const day = at => formatSeoulTime(at, {year: 'numeric', month: 'numeric', day: 'numeric'});

/** host 안을 이 함수만 그린다. 허용 안 된 계정은 장이 비고 첫 화면 줄도 없다(onSummary show:false). */
export function mountTgBotSettings(host, {rt = window.KPTURuntime, now = () => new Date(), onSummary, serverUrl = rt?.config?.url || '', go = url => location.assign(url), openTab = url => window.open(url, '_blank', 'noopener,noreferrer')} = {}) {
  let state = null, row = null, features = [], loaded = false, busy = false, error = '', loading = null;
  const call = action => rt.api(`${FN}?action=${action}`, {method: 'POST', body: {}, refreshSession: false, singleFlight: false});
  const rowUrl = () => `${CLIENTS}?workspace_id=eq.${encodeURIComponent(row.workspaceId)}&client_id=eq.${encodeURIComponent(row.clientId)}`;

  function render() {
    if (!state) { host.innerHTML = ''; if (loaded) onSummary?.({show: false}); return; }
    const s = state, chat = safeTelegramUrl(botChatUrl(s));
    onSummary?.({text: summaryText(s)});
    host.innerHTML = groupHtml([
      infoRow({label: '연결', sum: stateText(s), sumAttrs: {'data-tgb-state': s.state}}),
      s.state === 'ready' && s.tgName ? infoRow({label: '텔레그램 계정', sum: s.tgName, sumAttrs: {'data-tgb-account': true}}) : '',
      s.state === 'ready' && s.pairedAt ? infoRow({label: '연결한 날', sum: day(s.pairedAt)}) : '',
      s.state === 'off' || s.state === 'broken' ? actionRow({label: s.state === 'broken' ? '다시 연결' : '연결 시작', disabled: busy || !s.ready, busy, attrs: {'data-tgb-start': true}}) : '',
      s.state === 'linked' ? actionRow({label: '텔레그램에서 열기', disabled: busy || !s.ready, busy, attrs: {'data-tgb-pair': true}}) : '',
      s.state === 'ready' && chat ? linkRow({label: '텔레그램에서 열기', href: chat, attrs: {'data-tgb-chat': true}}) : '',
      s.state === 'ready' ? actionRow({label: '텔레그램 다시 묶기', disabled: busy || !s.ready, attrs: {'data-tgb-pair': true}}) : '',
    ])
      + (row ? groupHtml(shownAreas(features).map(a => switchRow({label: a.label, desc: a.desc, checked: row.areas[a.key], disabled: busy,
        attrs: {'data-tgb-area': a.key}, ariaLabel: `텔레그램 봇이 ${a.label} 읽기`})), {title: '읽을 영역'}) : '')
      + `<p class="sl-status sl-error mr-error" role="alert" data-tgb-error${error ? '' : ' hidden'}>${esc(error)}</p>`
      + (s.state === 'off' ? '' : groupHtml([actionRow({label: '이 연결 끊기', danger: true, disabled: busy, attrs: {'data-tgb-disconnect': true}})]));
  }

  async function run(work) {
    if (busy) return;
    busy = true; error = ''; render();
    try { await work(); } catch (err) { error = errorText(err); }
    busy = false; render();
  }
  async function refresh() {
    try { state = botState(await call('status')) || state; } catch { /* 앞 상태 그대로 */ }
  }

  host.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest?.('[data-tgb-start]')) {
      await run(async () => {
        // 동의는 우리 서버의 OAuth 입구에서만 시작한다. 다른 주소면 브라우저를 보내지 않는다.
        const url = safeAuthorizeUrl((await call('oauth-start'))?.authorize_url, serverUrl);
        if (!url) throw {code: 'BAD_URL'};
        go(url);
      });
      return;
    }
    if (t.closest?.('[data-tgb-pair]')) {
      await run(async () => {
        const url = safeTelegramUrl((await call('pair-code'))?.url);
        if (!url) throw {code: 'BAD_URL'};
        openTab(url); // 한 번 쓰는 코드가 든 주소 — 화면·주소·기기에 남기지 않는다
      });
      return;
    }
    const off = t.closest?.('[data-tgb-disconnect]');
    if (off && !busy) {
      if (!(await askConfirm(off, {text: '텔레그램 봇 연결을 끊을까요?', note: '봇이 바로 멈춰요. 다시 쓰려면 처음부터 연결해야 해요.', ok: '끊기', danger: true}))) return;
      await run(async () => {
        // ① 연결 줄에 끊은 시각(DB 문지기가 그 전 열쇠를 바로 거절) → ② 서버의 열쇠·짝·단추 지우기. 하나라도 못 하면 끊었다고 하지 않는다.
        try {
          if (row) {
            const rows = await rt.api(rowUrl(), {method: 'PATCH', body: {revoked_before: now().toISOString()}, prefer: 'return=representation', singleFlight: false});
            const next = botRow(rows);
            if (!next) throw new Error('not_saved');
            row = next;
          }
          // 서버 답(보관 줄 비움) + 다시 물은 상태가 둘 다 '연결 없음'일 때만 끊었다고 한다.
          if (!disconnectDone(await call('disconnect'))) throw new Error('not_cleared');
          const after = botState(await call('status'));
          if (!after || after.state !== 'off') { if (after) state = after; throw new Error('not_cleared'); }
          state = after;
        } catch (err) {
          await refresh();
          throw err?.serverCode ? err : {code: 'DISCONNECT'};
        }
        notify('연결을 끊었어요');
      });
    }
  });
  host.addEventListener('change', async e => {
    const area = e.target.closest?.('[data-tgb-area]')?.getAttribute('data-tgb-area');
    if (!area || !isArea(area) || busy || !row) return;
    const want = e.target.checked;
    busy = true; error = ''; render();
    try {
      const rows = await rt.api(rowUrl(), {method: 'PATCH', body: {[`area_${area}`]: want}, prefer: 'return=representation', singleFlight: false});
      const next = botRow(rows);
      if (!next) throw new Error('not_saved');
      row = next;
    } catch { error = '저장하지 못했어요. 잠시 뒤 다시 해 주세요.'; }
    busy = false; render();
  });
  // 텔레그램에서 [시작]을 누르고 돌아오면(짝짓기 전 상태일 때만) 상태를 다시 묻는다 — 줄 수·자리는 그대로, '연결' 줄 글과 단추만 바뀐다.
  const onBack = async () => {
    if (document.visibilityState !== 'visible' || !state || state.state !== 'linked' || busy || loading || !host.isConnected) return;
    const before = state.state;
    await refresh();
    if (state.state !== before) render();
  };
  document.addEventListener('visibilitychange', onBack);

  async function load({back = null} = {}) {
    if (loading) return loading;
    loading = (async () => {
      let next = null, nextRow = null, list = [];
      try {
        // 서버 허용 표에 tg_bot이 없는 계정은 아무것도 묻지 않는다.
        list = await myFeatures(rt).catch(() => []);
        if (list.includes(BOT_FEATURE)) {
          const [answer, rows] = await Promise.all([
            // 함수가 아직 없으면(404) '없음'으로 받고 아래에서 연결 줄이 있을 때만 준비 중으로 그린다. 그 밖의 거절·실패는 장 없음.
            call('status').catch(err => { if (isAbsent(err)) return null; throw err; }),
            // 연결 줄은 못 읽어도(DB 적용 전) 장은 그린다 — 읽을 영역 묶음만 없다.
            rt.api(`${CLIENTS}?kind=eq.${BOT_KIND}&select=workspace_id,client_id,kind,revoked_before,${AREA_COLUMNS.join(',')}&limit=1`, {singleFlight: false}).catch(() => null),
          ]);
          nextRow = botRow(rows);
          next = answer === null ? (nextRow ? ABSENT_STATE : null) : botState(answer);
          if (!next) nextRow = null;
        }
      } catch { next = null; } // 허용 안 됨·함수 배포 전·읽기 실패 → 첫 화면 줄 없음
      state = next; row = nextRow; features = Array.isArray(list) ? list : [];
      const result = state ? backResult(back) : null;
      if (result) error = result.error ? result.text : '';
      loaded = true;
      render();
    })().finally(() => { loading = null; });
    return loading;
  }
  render();
  return {load};
}
