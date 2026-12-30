// MCP-다른AI(설계 docs/design/mcp-other-ai.md, 요청 5427번): Claude 말고 등록한 AI 연결(ChatGPT·Gemini 등)의 화면 판정만 모은 곳(화면 없음, 시험이 직접 부른다).
// 쓰는 곳: 내 프로필 'AI 연결' 장의 다른 AI 묶음(ai-clients-settings.js), 동의 화면(oauth-consent/consent.js).
// 연결은 연결 표(app_mcp_clients)의 일반 줄(kind 'general')이고 줄은 SQL로만 생긴다(화면·API로 못 넣음, 자동 등록 없음).
// 여기 판정은 편의일 뿐이다. 실제로 막는 것은 Auth(등록된 클라이언트·되돌아올 주소 정확히 같음)와 DB 문지기(private.app_mcp_gate·app_mcp_write_gate)다.
// Claude 줄(client_key 'claude')은 전부터 있던 길(mcp-read-model.mjs·mcp-read-settings.js)이 그대로 맡는다 — 여기서는 다루지 않는다.
import {CODEX_CALLBACK, CODEX_KEY, READ_AREAS, plainHttps, safeConsentRedirect, toCodexCallback} from './mcp-read-model.mjs';

export const GENERAL_KIND = 'general';
export const CLAUDE_KEY = 'claude';
const KEY_RE = /^[a-z][a-z0-9_]{0,30}$/;

// 등록된 되돌아올 주소: Codex 줄은 이 PC 안의 정한 주소 하나만, 그 밖의 연결은 모두 https(이 PC 안 주소 아님).
const registeredBack = (key, uri) => (key === CODEX_KEY ? uri === CODEX_CALLBACK : !!plainHttps(uri));

/** 연결 표 줄 → 다른 AI 연결 목록. 모양이 틀린 줄(다른 종류·Claude 줄·짧은 이름 모양 틀림·되돌아올 주소 모양 틀림)은 뺀다. */
export function otherClients(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && typeof r === 'object' && r.kind === GENERAL_KIND
    && typeof r.client_key === 'string' && KEY_RE.test(r.client_key) && r.client_key !== CLAUDE_KEY
    && typeof r.client_id === 'string' && r.client_id && registeredBack(r.client_key, r.redirect_uri))
    .map(r => ({
      workspaceId: typeof r.workspace_id === 'string' ? r.workspace_id : '',
      clientId: r.client_id,
      key: r.client_key,
      name: String(r.name || '').slice(0, 40) || r.client_key,
      redirectUri: r.redirect_uri,
      enabled: r.enabled === true,
      writeOn: r.write_on === true,
      revokedBefore: r.revoked_before || null,
      // 영역 칸은 꺼 둔 것(false)만 꺼짐(Claude 연결과 같은 처음 값 — 모두 켬). 늦게 생긴 칸(저장한 글)은 줄에 그 칸이 있을 때만 그린다.
      areas: Object.fromEntries(READ_AREAS.map(a => [a.key, r[`area_${a.key}`] !== false])),
      has: Object.fromEntries(READ_AREAS.map(a => [a.key, typeof r[`area_${a.key}`] === 'boolean'])),
    }));
}

/** 동의 요청이 등록된 다른 AI 연결이면 그 줄, 아니면 null. client_id가 정확히 같을 때만(이름·주소로 짐작하지 않는다). */
export const otherClientFor = (details, others) => (details?.kind === 'ask' && details.clientId
  ? (Array.isArray(others) ? others : []).find(c => c.clientId === details.clientId) || null : null);

/** 등록된 다른 AI 연결의 동의 요청 판정: 주인이어야 하고, 되돌아갈 곳이 그 줄에 등록된 주소와 글자 하나까지 같아야 한다. 통과면 ''.
 *  Codex는 꺼져 있으면 허락부터 받지 않는다(이 PC 안 주소로 돌아가는 연결이라 켠 동안만 연다). 다른 AI는 전처럼 꺼진 채 허락하고 나중에 켜도 된다. */
export function otherConsentRefusal({details, owner, client}) {
  if (!details || details.kind !== 'ask' || !client) return 'bad_request';
  if (!owner) return 'not_owner';
  if (details.clientId !== client.clientId || details.redirectUri !== client.redirectUri) return 'other_redirect';
  return client.key === CODEX_KEY && !client.enabled ? 'codex_off' : '';
}
/** Auth의 답(answer.redirect_url)이 Codex의 이 PC 안 주소로 가라는데 따라가면 안 될 때의 까닭(꺼짐·등록 안 됨). 다른 주소거나 따라가도 되면 ''. */
export function codexRedirectRefusal(answer, registered) {
  const raw = answer?.redirect_url;
  if (!toCodexCallback(raw) || safeConsentRedirect(raw, registered)) return '';
  const codex = (Array.isArray(registered) ? registered : []).find(c => c?.key === CODEX_KEY);
  return codex && !codex.enabled ? 'codex_off' : 'other_redirect';
}
export const OTHER_REFUSE = Object.freeze({
  other_redirect: '되돌아갈 곳이 등록된 주소가 아니에요. 허락하지 마세요.',
  codex_off: '내 프로필 › AI 연결에서 Codex 연결을 먼저 켜 주세요.',
});

/** 그 줄 하나만 가리키는 고치기 주소(작업공간 + 클라이언트 id 둘 다 걸어 다른 줄에 닿지 않게). */
export const clientRowUrl = c => `/rest/v1/app_mcp_clients?workspace_id=eq.${encodeURIComponent(c.workspaceId)}&client_id=eq.${encodeURIComponent(c.clientId)}`;

/** 기록 표에서 한 연결만 고르는 조건. */
export const logFilter = key => (KEY_RE.test(String(key || '')) ? `client_key=eq.${key}` : 'client_key=eq.none');
/** Claude 연결 칸의 기록에서 다른 AI 연결 줄을 빼는 조건(없으면 ''). */
export const exceptFilter = keys => {
  const list = (Array.isArray(keys) ? keys : []).filter(k => KEY_RE.test(String(k || '')) && k !== CLAUDE_KEY);
  return list.length ? `&client_key=not.in.(${list.join(',')})` : '';
};

/** 첫 화면 'AI 연결' 줄: 연결이 하나도 없으면 줄 없음. 하나라도 켜져 있으면 켜짐이고, 연결이 둘 이상이면 켜진 이름도 짧게(셋부터는 '○○ 외 n개').
 *  claude: 설정 행이 없으면 null, 있으면 켜짐 여부. others: otherClients() 목록. */
export function connectionSummary({claude = null, others = []} = {}) {
  const all = [...(typeof claude === 'boolean' ? [{name: 'Claude', enabled: claude}] : []), ...(Array.isArray(others) ? others : [])];
  if (!all.length) return {show: false};
  const on = all.filter(c => c.enabled).map(c => c.name);
  if (!on.length) return {text: '꺼짐'};
  if (all.length === 1) return {text: '켜짐'};
  return {text: `${on.length > 2 ? `${on[0]} 외 ${on.length - 1}개` : on.join('·')} 켜짐`};
}

export const stateText = c => (c.enabled ? (c.writeOn ? '읽기·쓰기 켜짐' : '켜짐') : '꺼짐');
/** 동의 화면의 '되돌아갈 곳'. 이 PC 안 주소는 사이트 이름이 아니므로 알아볼 수 있게 말한다. */
export const hostOf = c => { if (c?.redirectUri === CODEX_CALLBACK) return '이 PC (127.0.0.1)'; try { return new URL(c.redirectUri).host; } catch { return ''; } };
