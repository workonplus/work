// MCP-Claude읽기 M-5(설계 docs/design/mcp-claude-read.md 4.5·4.6절): Supabase Auth OAuth 2.1 서버가 보내는 동의 화면의 그리는 곳 하나.
// 흐름: claude.ai → Supabase /auth/v1/oauth/authorize → 이 화면(?authorization_id=…) → [허락]/[거절] → Supabase가 준 claude.ai 주소로.
// - 로그인 안 했으면 로그인 화면으로 갔다가 이 화면으로 돌아온다(auth-service.js loginUrl).
// - 화면이 먼저 거절: 다른 화면 안(iframe), 요청 번호 모양, 위임 열쇠로 연 화면, 작업공간 owner 아님, 설정 행 없음, 클라이언트가 등록된 Claude 아님,
//   되돌아갈 곳이 claude.ai 되돌아올 주소가 아님. 이 판정은 편의일 뿐이고 실제 차단은 DB 문지기(private.app_mcp_gate)다.
// - Supabase가 준 되돌아갈 주소도 claude.ai일 때만 따라간다. 기기에 아무것도 남기지 않는다.
// TGBOT PR4(설계 docs/design/tg-bot-commands.md 4절): 텔레그램 봇 연결도 이 화면으로 온다. 내 작업공간 연결 표(app_mcp_clients)의 봇 줄(kind 'bot', SQL로만 생김)과
//   client_id·되돌아갈 주소가 정확히 같을 때만 봇 연결로 받고, 허락 뒤에도 그 등록된 주소로만 따라간다. 그 밖의 요청은 위 Claude 검사 그대로다.
// MCP-다른AI(설계 docs/design/mcp-other-ai.md 3절, 요청 5427번): Claude 말고 등록한 AI 연결(ChatGPT·Gemini 등)도 이 화면으로 온다. 봇과 같은 규칙이다 —
//   내 작업공간 연결 표의 일반 줄(kind 'general', SQL로만 생김)과 client_id·되돌아갈 주소가 글자 하나까지 같을 때만 [허락]이 있고, 허락 뒤에도 그 등록된 주소로만 따라간다.
//   AI 이름은 Auth가 준 이름이 아니라 우리 표의 이름을 보인다(Auth 쪽 이름은 믿지 않는다). 표에 없는 클라이언트는 전처럼 Claude 검사에서 거절된다.
//   이 PC에서 도는 Codex(같은 설계 10절)는 되돌아갈 곳이 이 PC 안(127.0.0.1)의 정한 주소 하나이고, 연결을 켠 동안만 [허락]이 있다. 다른 연결은 https로만 돌아간다.
import {waitInlineHtml} from '../wait-state.js';
import {authorizationPath, consentPath, validAuthorizationId, safeConsentRedirect, isDelegatedToken, settingsState, readDetails, consentRefusal, refuseText, BOT_KIND, CODEX_KEY, botClients, botClientFor} from '../mcp-read-model.mjs';
import {otherClients, otherClientFor, otherConsentRefusal, codexRedirectRefusal, OTHER_REFUSE, hostOf} from '../ai-clients-model.mjs';
import {word, APP_NAME} from '../brand/brand.mjs';
import {myFeaturesOrNull} from '../my-features.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

let title = 'Claude 연결';
let app = '', backText = ''; // 거절 글에 쓰는 지금 연결하는 앱 이름과 '되돌아갈 곳이 다름' 글(글만 — 판정에는 쓰지 않는다)
function refuse(code) {
  $('#mcCard').innerHTML = `<h1>${esc(title)}</h1><p class="mc-status is-error" role="alert">${esc((code === 'redirect' && backText) || OTHER_REFUSE[code] || refuseText(code, app) || refuseText('failed', app))}</p>`;
}
function go(raw, bots) {
  const url = safeConsentRedirect(raw, bots);
  if (!url) { refuse('redirect'); return; }
  location.replace(url);
}

async function readSettings(rt) {
  // 비교용으로 allowed_client_id를 읽어 본다. 열 단위 권한으로 막혀 있으면 그 칸 없이 다시 읽는다.
  try { return settingsState(await rt.api('/rest/v1/app_mcp_settings?select=workspace_id,enabled,revoked_before,allowed_client_id&limit=1', {singleFlight: false})); }
  catch { try { return settingsState(await rt.api('/rest/v1/app_mcp_settings?select=workspace_id,enabled,revoked_before&limit=1', {singleFlight: false})); } catch { return null; } }
}

// 연결 표의 봇 줄(주인 읽기 정책). 표가 아직 없거나 못 읽으면 빈 목록 — 그러면 봇 요청은 Claude 검사에서 거절된다.
async function readBots(rt) {
  try { return botClients(await rt.api(`/rest/v1/app_mcp_clients?kind=eq.${BOT_KIND}&select=client_id,name,redirect_uri,kind&limit=5`, {singleFlight: false})); }
  catch { return []; }
}

// 연결 표의 다른 AI 줄(주인 읽기 정책). 못 읽으면 빈 목록 — 그러면 그 요청은 Claude 검사에서 거절된다(닫힌 쪽).
async function readOthers(rt) {
  try { return otherClients(await rt.api('/rest/v1/app_mcp_clients?kind=eq.general&client_key=neq.claude&select=workspace_id,client_id,client_key,name,redirect_uri,kind,enabled,write_on&limit=10', {singleFlight: false})); }
  catch { return []; }
}

function bindActions(id, rt, bots) {
  $('#mcCard').addEventListener('click', async e => {
    const btn = e.target.closest?.('[data-mc]');
    if (!btn) return;
    for (const b of document.querySelectorAll('[data-mc]')) b.disabled = true;
    $('#mcStatus').innerHTML = waitInlineHtml();
    try {
      const r = await rt.api(consentPath(id), {method: 'POST', body: {action: btn.dataset.mc}, singleFlight: false});
      const stop = codexRedirectRefusal(r, bots);
      if (stop) refuse(stop); else go(r?.redirect_url, bots);
    } catch { refuse('failed'); }
  });
}

function renderBot(bot, id, rt) {
  $('#mcCard').innerHTML = word`<h1>${esc(title)}</h1>
<p class="mc-lead"><b>${esc(bot.name || '텔레그램 봇')}</b>이 내 ${APP_NAME} 기록에 <b>읽기와 내가 명령한 쓰기</b>를 해요.</p>
<div class="mc-list">
<div class="mc-row"><span class="mc-k">할 수 있는 것</span><span class="mc-v">내가 봇 방에 쓴 명령으로 기록 읽기·만들기·수정, 삭제는 휴지통으로. 내 프로필에서 켠 영역(일기·통화·녹음·잊지 말기 원문·가족 방)</span></div>
<div class="mc-row"><span class="mc-k">할 수 없는 것</span><span class="mc-v">남에게 보내기, 공유, 영구 삭제, 꺼 둔 영역, 앱 잠금을 건 영역·잠근 폴더</span></div>
<div class="mc-row"><span class="mc-k">되돌아갈 곳</span><span class="mc-v">${esc(new URL(bot.redirectUri).host)}</span></div>
</div>
<p class="mc-note" data-mc-warn>텔레그램 계정이 곧 내 기록 열쇠가 돼요.<br>읽은 답과 받은 파일은 텔레그램 서버와 로그인한 모든 기기에 남아요.<br>텔레그램 2단계 인증과 앱 잠금을 켜 두세요.</p>
<p class="mc-note">언제든 내 프로필 › 텔레그램 봇 연결에서 끊을 수 있어요.</p>
<div class="mc-actions"><p class="mc-status" id="mcStatus" role="status"></p><button type="button" class="secondary" data-mc="deny">거절</button><button type="button" class="primary" data-mc="approve">허락</button></div>`;
  bindActions(id, rt, [bot]);
}

// 다른 AI 연결(ChatGPT·Gemini 등)의 동의 화면. 쓰기는 서버 허용 표(mcp_write)와 그 연결 줄의 쓰기 스위치 값 그대로 말한다 — 판정은 DB 문지기가 한다.
async function renderOther(c, id, rt) {
  const features = await myFeaturesOrNull(rt);
  const write = !features ? null : !features.includes('mcp_write') ? 'no' : c.writeOn ? 'on' : 'off';
  const send = !features || features.includes('tg_send');
  const lead = {
    no: '<b>읽기만</b> 해요. 쓰기·삭제·보내기는 할 수 없어요.',
    on: '<b>읽고, 내가 대화에서 시킨 것을 써요</b>. 삭제는 휴지통으로만 가요.',
    off: '읽어요. 지금은 쓰기가 꺼져 있고, 내 프로필에서 이 연결의 <b>쓰기</b>를 켜면 내가 대화에서 시킨 것도 써요.',
  }[write] || '읽어요. 내 프로필에서 이 연결의 <b>쓰기</b>를 켜 두었으면 내가 대화에서 시킨 것도 써요.';
  const can = write === 'no' ? '' : `<div class="mc-row"><span class="mc-k">쓸 수 있는 것</span><span class="mc-v">쓰기를 켠 동안 내가 대화에서 시킨 기록 만들기·수정, 삭제는 휴지통으로.${send ? ' 텔레그램 보내기는 미리 보기를 보고 내가 허락한 것만' : ''}</span></div>\n`;
  const cannot = write === 'no' ? '' : `<div class="mc-row"><span class="mc-k">할 수 없는 것</span><span class="mc-v">영구 삭제, 연결·쓰기 설정 바꾸기, 다른 AI 연결 건드리기</span></div>\n`;
  // 이 PC 안으로 돌아가는 연결(Codex): 남이 보낸 링크로 연 것이면 허락하지 않게 먼저 말한다.
  const local = c.key === CODEX_KEY ? '\n<p class="mc-note" data-mc-local>허락하면 이 PC에서 도는 Codex 프로그램으로 돌아가요. 이 PC에서 방금 직접 시작한 연결일 때만 허락하세요.</p>' : '';
  const off = c.enabled ? '' : word`<p class="mc-note">허락한 뒤 ${APP_NAME} 내 프로필 › AI 연결에서 ${esc(c.name)} 연결을 켜야 읽기가 시작돼요.</p>`;
  $('#mcCard').innerHTML = word`<h1>${esc(title)}</h1>
<p class="mc-lead"><b>${esc(c.name)}</b>가 내 ${APP_NAME} 기록을 ${lead}</p>
<div class="mc-list">
<div class="mc-row"><span class="mc-k">볼 수 있는 것</span><span class="mc-v">담당조직 현황·조직 기록 요지, 사업 보고, 프로젝트 현황, 원장, 노트, 구글 캘린더·할 일 목록 이름. 내 프로필에서 이 연결에 켠 영역(일기·통화·녹음·잊지 말기 원문·가족 방·텔레그램 수집함·저장한 글)</span></div>
<div class="mc-row"><span class="mc-k">볼 수 없는 것</span><span class="mc-v">첨부·사진 파일 내용, 꺼 둔 영역, 앱 잠금을 건 영역·잠근 폴더</span></div>
${can}${cannot}<div class="mc-row"><span class="mc-k">되돌아갈 곳</span><span class="mc-v">${esc(hostOf(c))}</span></div>
</div>${local}${off}
<p class="mc-note" data-mc-out>읽은 내용은 ${esc(c.name)}를 만든 회사로 나가요.</p>
<p class="mc-note">언제든 내 프로필 › AI 연결에서 이 연결만 끄거나 끊을 수 있어요.</p>
<div class="mc-actions"><p class="mc-status" id="mcStatus" role="status"></p><button type="button" class="secondary" data-mc="deny">거절</button><button type="button" class="primary" data-mc="approve">허락</button></div>`;
  bindActions(id, rt, [c]);
}

// Claude에게 열리는 쓰기(요청 4189번 곁가지): 서버 허용 표(mcp_write)와 내 프로필 [Claude 쓰기 켜기] 값 그대로 말한다. 판정은 DB 문지기(app_mcp_write_gate)가 한다.
// 'no' = 쓰기를 쓰지 않는 계정, 'on'·'off' = 스위치, null = 확인하지 못함(읽기만 한다고 단정하지 않는다).
async function readWrite(rt) {
  const features = await myFeaturesOrNull(rt);
  if (!features) return {write: null, send: true};
  const send = features.includes('tg_send');
  if (!features.includes('mcp_write')) return {write: 'no', send: false};
  try {
    const rows = await rt.api('/rest/v1/app_mcp_settings?select=write_enabled&limit=1', {singleFlight: false});
    return {write: rows?.length === 1 ? (rows[0].write_enabled === true ? 'on' : 'off') : null, send};
  } catch { return {write: null, send}; }
}

function render(details, settings, id, rt, {write, send}) {
  const off = settings.enabled ? '' : word`<p class="mc-note">허락한 뒤 ${APP_NAME} 내 프로필 › Claude 연결을 켜야 읽기가 시작돼요.</p>`;
  const who = word`<b>${esc(details.clientName || 'Claude')}</b>(claude.ai)가 내 ${APP_NAME} 기록을 `;
  const lead = {
    no: '<b>읽기만</b> 해요. 쓰기·삭제·보내기는 할 수 없어요.',
    on: '<b>읽고, 내가 대화에서 시킨 것을 써요</b>. 삭제는 휴지통으로만 가요.',
    off: '읽어요. 지금은 쓰기가 꺼져 있고, 내 프로필에서 <b>Claude 쓰기</b>를 켜면 내가 대화에서 시킨 것도 써요.',
  }[write] || '읽어요. 내 프로필에서 <b>Claude 쓰기</b>를 켜 두었으면 내가 대화에서 시킨 것도 써요.';
  const can = write === 'no' ? '' : `<div class="mc-row"><span class="mc-k">쓸 수 있는 것</span><span class="mc-v">Claude 쓰기를 켠 동안 내가 대화에서 시킨 기록 만들기·수정, 삭제는 휴지통으로.${send ? ' 텔레그램 보내기는 미리 보기를 보고 내가 허락한 것만' : ''}</span></div>\n`;
  const cannot = write === 'no' ? '' : `<div class="mc-row"><span class="mc-k">할 수 없는 것</span><span class="mc-v">영구 삭제, 연결·쓰기 설정 바꾸기</span></div>\n`;
  $('#mcCard').innerHTML = word`<h1>Claude 연결</h1>
<p class="mc-lead">${who}${lead}</p>
<div class="mc-list">
<div class="mc-row"><span class="mc-k">볼 수 있는 것</span><span class="mc-v">담당조직 현황·조직 기록 요지, 사업 보고, 프로젝트 현황, 원장, 노트, 구글 캘린더·할 일 목록 이름. 내 프로필에서 켠 영역(일기·통화·녹음·잊지 말기 원문·가족 방·텔레그램 수집함·저장한 글)</span></div>
<div class="mc-row"><span class="mc-k">볼 수 없는 것</span><span class="mc-v">첨부·사진 파일 내용, 꺼 둔 영역, 앱 잠금을 건 영역·잠근 폴더</span></div>
${can}${cannot}<div class="mc-row"><span class="mc-k">되돌아갈 곳</span><span class="mc-v">claude.ai</span></div>
</div>${off}
<p class="mc-note">언제든 내 프로필 › Claude 연결에서 끄거나 모든 연결을 끊을 수 있어요.</p>
<div class="mc-actions"><p class="mc-status" id="mcStatus" role="status"></p><button type="button" class="secondary" data-mc="deny">거절</button><button type="button" class="primary" data-mc="approve">허락</button></div>`;
  bindActions(id, rt, []);
}

async function start() {
  $('#mcStatus').innerHTML = waitInlineHtml();
  if (window.top !== window.self) { refuse('framed'); return; }
  const id = new URLSearchParams(location.search).get('authorization_id');
  if (!validAuthorizationId(id)) { refuse('bad_request'); return; }
  const rt = window.KPTURuntime;
  if (!(await rt.session.ensure())) { location.replace(window.KPTUAuth.loginUrl(location.href)); return; }
  const session = rt.session.read();
  if (isDelegatedToken(session?.access_token)) { refuse('delegated'); return; }
  const uid = session?.user?.id;
  let raw, owners, settings, bots, others;
  try {
    [raw, owners, settings, bots, others] = await Promise.all([
      rt.api(authorizationPath(id), {singleFlight: false}),
      rt.api(`/rest/v1/app_workspace_members?user_id=eq.${encodeURIComponent(uid)}&role=eq.owner&select=workspace_id&limit=2`, {singleFlight: false}),
      readSettings(rt),
      readBots(rt),
      readOthers(rt),
    ]);
  } catch { refuse('failed'); return; }
  const owner = Array.isArray(owners) && owners.length === 1;
  // 주인이 아니면 봇 줄·다른 AI 줄을 믿지 않는다(되돌아갈 곳은 claude.ai만).
  if (!owner) { bots = []; others = []; }
  // 이미 허락한 Codex 연결이 꺼져 있거나 등록되지 않았으면 따라가지 않고 그 까닭을 말한다.
  const stopped = codexRedirectRefusal(raw, others);
  if (stopped) { app = 'Codex'; title = 'Codex 연결'; refuse(stopped); return; }
  // 이미 허락한 연결이면 Auth가 되돌아갈 주소만 준다: claude.ai이거나 내 작업공간에 등록된 주소(봇·다른 AI)일 때만 따라간다.
  const registered = [...bots, ...others];
  const details = readDetails(raw, registered);
  if (details.kind === 'redirect') { go(details.url, registered); return; }
  // 등록된 다른 AI 연결(client_id 정확히 같음): 되돌아갈 곳도 그 줄의 주소와 정확히 같아야 한다. 허락 뒤에는 그 줄의 주소로만 따라간다.
  const other = otherClientFor(details, others);
  if (other) {
    app = other.name; backText = OTHER_REFUSE.other_redirect;
    title = `${other.name} 연결`; document.title = word`${other.name} 연결 · ${APP_NAME}`;
    const stop = otherConsentRefusal({details, owner, client: other});
    if (stop) { refuse(stop); return; }
    await renderOther(other, id, rt);
    return;
  }
  const bot = botClientFor(details, bots);
  app = bot ? '텔레그램 봇' : 'claude.ai';
  if (bot) { backText = refuseText('bot_redirect'); title = '텔레그램 봇 연결'; document.title = word`텔레그램 봇 연결 · ${APP_NAME}`; }
  const problem = consentRefusal({details, owner, settings, bots});
  if (problem) { refuse(problem); return; }
  if (bot) renderBot(bot, id, rt); else render(details, settings, id, rt, await readWrite(rt));
}

start().catch(() => refuse('failed'));
