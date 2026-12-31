import { APP_NAME } from "../_shared/brand-folders.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { safeErrorLog, safeErrorMessage } from "../_shared/safe-error.ts";
import { callerOwnerWorkspace } from "../_shared/workspace-drive-token.ts";
import { driveStartPlan, fullDriveAuthUrl, fullDriveClient, grantsFullDrive, reviewAuthUrl, reviewClient, stateClientKind } from "../_shared/google-oauth-clients.mjs";
import { openBox, sealBox } from "../_shared/sealed-box.mjs";
const SB = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// 사용자 확인(/auth/v1/user)에는 공개 키를 쓴다(auth-handoff와 같은 원칙).
const ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';
// 구글 연결 뒤 돌아갈 화면은 아래 두 주소로 고정한다. 화면·state가 보낸 값을 주소로 쓰지 않는다.
// BRAND-복둥닷컴 ③: 앱의 새 주소. 옛 폰 앱(workonplus.com)에서 시작한 연결도 이 주소의 화면이 kptuwork://auth로 앱에 돌려준다(app/native-auth-bridge.js).
const APP_URL = 'https://bokdoong.com/work/app/';
// 이슈 5561: workonplus.com 화면에서 시작한 연결은 그 화면으로 돌아간다. 고를 수 있는 것은 이 두 주소뿐이고(글자 그대로), 어느 쪽인지는
// 시작할 때 서버가 Origin(정확히 이 값)을 보고 state에 적은 'won' 칸으로만 정한다.
const WORKON_ORIGIN = 'https://workonplus.com';
const WORKON_APP_URL = `${WORKON_ORIGIN}/work/app/`;
const CALLBACK_URL = `${SB}/functions/v1/public-policy-drive/callback`;
// 연결의 마무리 표: 돌아오기(callback)가 봉인해 화면에 넘기고, 로그인한 화면이 finish로 되돌려 준다. 5분·한 번(state 줄이 지워지면 끝).
const TICKET_LABEL = 'kptu-google-connect-v1:';
const TICKET_MS = 5 * 60 * 1000;
const ALLOWED_ORIGINS = new Set([
  // Pages 주소(저장소 단체 이전 뒤, 정확한 출처 하나).
  'https://workonplus.github.io',
  'https://work.bokdoong.com',
  'https://desk.bokdoong.com',
  'https://bokdoong.com',
  // DOMAIN-nojoplus 1단계: 새 Web2 주소(정확한 출처 하나).
  'https://nojoplus.com',
  // DOMAIN-workonplus 1단계: WORK ON+ 주소(정확한 출처 하나).
  'https://workonplus.com',
]);

function corsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://workonplus.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// SEC-정리묶음·EDGE-서버함수정리: DB 오류 원문은 응답·로그 어디에도 싣지 않고, 상태 번호만 남긴다.
async function serviceFail(r: Response) {
  console.error('public-policy-drive db request failed', { status: r.status });
  return new Error(`DB 요청 실패 (${r.status})`);
}

async function serviceGet(path: string) {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` }
  });
  if (!r.ok) throw await serviceFail(r);
  return await r.json();
}

async function servicePost(path: string, payload: unknown, prefer = 'return=minimal') {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      'Content-Type': 'application/json',
      Prefer: prefer
    },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw await serviceFail(r);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

async function servicePatch(path: string, payload: unknown, prefer = 'return=minimal') {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method: 'PATCH',
    headers: {
      apikey: SERVICE,
      Authorization: `Bearer ${SERVICE}`,
      'Content-Type': 'application/json',
      Prefer: prefer
    },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw await serviceFail(r);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// 지우면서 가져온다(한 요청이라 같은 줄을 두 번 가져갈 수 없다). 돌아온 줄이 지워진 줄이다.
async function serviceTake(path: string) {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method: 'DELETE',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Prefer: 'return=representation' }
  });
  if (!r.ok) throw await serviceFail(r);
  return await r.json();
}

async function getOAuthConfig() {
  const rows = await serviceGet('public_policy_drive_config?id=eq.1&select=google_client_id,google_client_secret');
  const c = Array.isArray(rows) ? rows[0] : null;
  if (!c?.google_client_id || !c?.google_client_secret) throw new Error('Google OAuth 설정이 없습니다.');
  return c;
}

async function getUser(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new Error('로그인이 필요합니다.');
  const r = await fetch(`${SB}/auth/v1/user`, {
    headers: { apikey: ANON, Authorization: `Bearer ${token}` }
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.id) throw new Error('로그인 세션을 확인할 수 없습니다.');
  if (isDelegatedToken(token)) throw new Error('로그인 세션을 확인할 수 없습니다.');
  return data;
}

// MULTI ②-2 (S49-53): Drive 연결은 고정 작업공간 대신 '부른 사람이 owner인 작업공간(정확히 1개)'에 저장한다.
// 작업공간은 로그인(Auth)과 서버 표로만 정한다(화면 값 없음). 다른 작업공간의 연결을 덮어쓸 길이 없다.
async function ownWorkspace(userId: string) {
  const workspaceId = await callerOwnerWorkspace({ rest: serviceGet }, userId);
  if (!workspaceId) throw new Error('내 작업공간을 확인하지 못했습니다.');
  return workspaceId;
}

// 운영자 기능(서버 허용 표)이 이 작업공간에 있는지. service_role 전용 RPC app_operator_feature_workspace(허용된 작업공간이 정확히 하나면 그 id).
async function operatorFeatureWorkspace(feature: string): Promise<string | null> {
  const r = await fetch(`${SB}/rest/v1/rpc/app_operator_feature_workspace`, {
    method: 'POST',
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_feature: feature }),
  });
  if (!r.ok) throw await serviceFail(r);
  const v = await r.json().catch(() => null);
  return typeof v === 'string' ? v : null;
}
async function hasOperatorFeature(workspaceId: string, feature: string) {
  return (await operatorFeatureWorkspace(feature)) === workspaceId;
}

// S71-01 AUTH-구글권한나누기(사용자 2026-11-26 10:02 'ㄱ'): 구글 창구 둘. 권한 목록·창구 고르기는 _shared/google-oauth-clients.mjs 한 곳.
// - 모든 사람(심사용 창구, 지금 OAuth 클라이언트): drive.file만. include_granted_scopes 없음(옛 허락이 합쳐지지 않게).
// - 운영자 작업공간(서버 허용 표 'calls') + 운영자 전용 창구 비밀값 있음: 운영자 전용 창구로 드라이브 전체(drive)만.
//   비밀값이 없으면 운영자도 심사용 창구·drive.file 그대로(사진·파일의 구글 칸은 지금처럼 '[Drive 다시 연결]').
// - 화면이 보낸 값(full·scope·workspace_id 등)은 보지 않는다. 운영자 판정은 시작과 콜백 두 번 모두 서버 허용 표로.
// S62-11(모든 작업공간 drive 요청)은 이 결정으로 바뀌었다: 운영자가 아니면 drive 전체를 요청하지 않는다.
const OPERATOR_FEATURE = 'calls';

// 작업공간 Drive 연결의 창구 기록(app_drive_connection_clients, service_role만). 있으면 고치고 없으면 넣는다(workspace_id는 고칠 권한이 없어 두 단계).
async function saveConnectionClient(workspaceId: string, kind: 'review' | 'full', now: string) {
  const changed = await servicePatch(`app_drive_connection_clients?workspace_id=eq.${encodeURIComponent(workspaceId)}`, { oauth_client: kind, updated_at: now }, 'return=representation');
  if (!Array.isArray(changed) || changed.length !== 1) {
    await servicePost('app_drive_connection_clients', { workspace_id: workspaceId, oauth_client: kind, updated_at: now });
  }
}

async function startDriveAuth(req: Request, platform: unknown) {
  const user = await getUser(req);
  const workspaceId = await ownWorkspace(user.id);
  const cfg = await getOAuthConfig();
  const plan = driveStartPlan({ isOperator: await hasOperatorFeature(workspaceId, OPERATOR_FEATURE), env: (k: string) => Deno.env.get(k) });
  // 폰 앱에서 시작했으면 'android' 칸(캘린더·할 일과 같은 뜻: 끝난 뒤 앱으로 돌아간다). 그 밖의 값은 보지 않는다.
  const raw = 'drive.' + (plan.kind === 'full' ? 'full.' : '') + (platform === 'android' ? 'android.' : '') + (req.headers.get('Origin') === WORKON_ORIGIN ? 'won.' : '') + crypto.randomUUID() + crypto.randomUUID();
  const stateHash = await sha256(raw);
  await servicePost('app_google_oauth_states', {
    state_hash: stateHash,
    user_id: user.id,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString()
  });
  const url = plan.kind === 'full'
    ? fullDriveAuthUrl({ client: plan.client, redirectUri: CALLBACK_URL, state: raw })
    : reviewAuthUrl({ cfg, redirectUri: CALLBACK_URL, scopes: plan.scopes, state: raw });
  return json(req, { url, callback: CALLBACK_URL });
}

type Kind = 'drive' | 'tasks' | 'calendar';
function oauthKind(state: string | null): Kind {
  if (state?.startsWith('drive.')) return 'drive';
  if (state?.startsWith('tasks.')) return 'tasks';
  return 'calendar';
}

type Ticket = { v: 1; sh: string; c: string; k: Kind; f: 'review' | 'full'; e: number };

// 구글에서 돌아온 사람을 앱 화면으로 보낸다. 물음표 뒤에는 늘 '아직 끝나지 않음'(또는 실패 이유)을 싣고, 마무리 표는 # 뒤에만 싣는다
// (서버 기록에 남지 않는다). 화면이 마무리를 마치면 이 값을 결과로 바꾸고, 마치지 못하면 그대로 안내가 된다.
// 폰 앱이 넘겨받는 칸은 google·reason 둘뿐이라, android면 드라이브도 google 칸으로 보내고 이유 앞에 'drive.'을 붙인다.
function appRedirect(state: string | null, reason: string, ticket = '') {
  const drive = oauthKind(state) === 'drive', android = !!state?.split('.').includes('android');
  const u = new URL(state?.split('.').includes('won') ? WORKON_APP_URL : APP_URL);
  u.searchParams.set('view', drive ? 'library' : 'calendar');
  u.searchParams.set(drive && !android ? 'drive' : 'google', 'error');
  u.searchParams.set('reason', (drive && android ? 'drive.' : '') + reason);
  if (android) u.searchParams.set('native', 'android');
  if (ticket) u.hash = 'gfin=' + ticket;
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

// 돌아오기: state가 살아 있는지만 보고 마무리 표를 만들어 화면에 넘긴다. 저장도, 구글에 묻는 일도 하지 않는다.
async function handleCallback(url: URL) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return appRedirect(state, 'missing_oauth_params');
  try {
    const stateHash = await sha256(state);
    const rows = await serviceGet(
      `app_google_oauth_states?state_hash=eq.${encodeURIComponent(stateHash)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=expires_at`
    );
    const until = Array.isArray(rows) && rows.length === 1 ? Date.parse(rows[0]?.expires_at) : NaN;
    if (!Number.isFinite(until)) return appRedirect(state, 'invalid_state');
    // 종류·창구는 state 글자에서 읽는다. 서버가 만든 글자이고 해시가 저장된 줄과 맞아야 여기까지 온다.
    const kind = oauthKind(state);
    const ticket: Ticket = { v: 1, sh: stateHash, c: code, k: kind, f: kind === 'drive' ? stateClientKind(state) : 'review', e: Math.min(until, Date.now() + TICKET_MS) };
    return appRedirect(state, 'not_finished', await sealBox(TICKET_LABEL, SERVICE, ticket));
  } catch (e) {
    console.error('public-policy-drive callback failed', safeErrorLog(e));
    return appRedirect(state, 'callback_failed');
  }
}

// 마무리 실패: 화면이 이유를 가르는 짧은 이름(error)과 한 줄 글(message)을 함께 싣는다.
class FinishError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}
const FINISH_TEXT: Record<string, string> = {
  login_required: '로그인이 필요합니다.',
  auth_unavailable: '로그인을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  ticket_invalid: '연결 시간이 지났습니다. 처음부터 다시 눌러 주세요.',
  state_used: '연결 시간이 지났습니다. 처음부터 다시 눌러 주세요.',
  owner_mismatch: '연결을 시작한 계정과 지금 로그인한 계정이 달라서 연결하지 않았습니다.',
};

// 화면은 401을 두 번 받으면 로그아웃한다. 그래서 401은 로그인 실패에만 쓰고, 로그인 서버가 답하지 않은 때(끊김·429·5xx)는 503으로 가른다.
async function finishUser(req: Request) {
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new FinishError('login_required', 401);
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!r || r.status === 429 || r.status >= 500) throw new FinishError('auth_unavailable', 503);
  const data = await r.json().catch(() => null);
  if (r.ok && !data) throw new FinishError('auth_unavailable', 503);
  if (!r.ok || !data?.id || isDelegatedToken(token)) throw new FinishError('login_required', 401);
  return data.id as string;
}

async function openTicket(raw: unknown): Promise<Ticket> {
  const t = typeof raw === 'string' && raw.length <= 4096 ? await openBox(TICKET_LABEL, SERVICE, raw).catch(() => null) : null;
  if (t?.v !== 1 || !/^[0-9a-f]{64}$/.test(t.sh) || typeof t.c !== 'string' || !t.c || !['drive', 'tasks', 'calendar'].includes(t.k)
    || !['review', 'full'].includes(t.f) || typeof t.e !== 'number' || t.e <= Date.now()) throw new FinishError('ticket_invalid');
  return t as Ticket;
}

// 연결 마무리(로그인한 화면이 부름). 순서가 뜻이다: 로그인 → 표 → state 줄 가져오기(한 번) → 시작한 사람 = 부른 사람 → 구글 → 저장.
// 로그인 실패·틀린 표는 state 줄을 건드리지 않는다. 사람이 다르면 구글에 묻지 않고 끝낸다.
async function finishConnect(req: Request, rawTicket: unknown) {
  const userId = await finishUser(req);
  const ticket = await openTicket(rawTicket);
  const rows = await serviceTake(
    `app_google_oauth_states?state_hash=eq.${encodeURIComponent(ticket.sh)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=user_id`
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new FinishError('state_used', 409);
  if (!rows[0].user_id || rows[0].user_id !== userId) throw new FinishError('owner_mismatch', 403);
  const tokens = await exchangeCode(ticket);
  if (ticket.k === 'drive') return { ok: true, kind: ticket.k, ...(await saveDriveConnection(userId, tokens, ticket.f)) };
  await saveCalendarConnection(userId, tokens);
  return { ok: true, kind: ticket.k };
}

async function exchangeCode(ticket: Ticket) {
  const cfg = await getOAuthConfig();
  // S71-01: 코드는 그것을 내준 창구로만 바꿀 수 있다. 운영자 전용 창구인데 비밀값이 없으면(그 사이 지움) 저장하지 않는다.
  const client = ticket.f === 'full' ? fullDriveClient((k: string) => Deno.env.get(k)) : reviewClient(cfg);
  if (!client) throw new Error('Google OAuth 설정이 없습니다.');
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: ticket.c,
      client_id: client.client_id,
      client_secret: client.client_secret,
      redirect_uri: CALLBACK_URL,
      grant_type: 'authorization_code'
    })
  });
  if (!tokenRes.ok) {
    console.error('public-policy-drive token exchange failed', { status: tokenRes.status });
    throw new FinishError('token_exchange_failed');
  }
  return await tokenRes.json();
}

async function saveDriveConnection(userId: string, tokens: any, clientKind: 'review' | 'full'): Promise<{ photos?: 'scope_missing' }> {
  if (!tokens.refresh_token || !tokens.access_token) {
    throw new FinishError('refresh_token_missing');
  }
  const driveCheck = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
    headers: { Authorization: `Bearer ${tokens.access_token}` }
  });
  if (!driveCheck.ok) {
    console.error('public-policy-drive drive check failed', { status: driveCheck.status });
    throw new FinishError('drive_scope_failed');
  }

  // 부른 사람(연결을 시작한 사람과 같음을 확인함)이 지금 owner인 작업공간. 화면 값은 쓰지 않는다.
  const workspaceId = await callerOwnerWorkspace({ rest: serviceGet }, userId).catch(() => null);
  if (!workspaceId) {
    throw new FinishError('workspace_missing');
  }
  const settings = await serviceGet(
    `app_drive_settings?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=library_folder_id,root_folder_id&limit=1`
  );
  const folderId = settings?.[0]?.library_folder_id || settings?.[0]?.root_folder_id || null;
  if (folderId) {
    const folderCheck = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${tokens.access_token}` } }
    );
    if (!folderCheck.ok) {
      console.error('public-policy-drive folder check failed', { status: folderCheck.status });
      throw new FinishError('drive_folder_access_failed');
    }
  }

  // 운영자 전용 창구 연결은 지금도 운영자 작업공간일 때만 저장한다(시작 뒤 허용 표가 바뀌었으면 거절).
  const isOperator = await hasOperatorFeature(workspaceId, OPERATOR_FEATURE);
  if (clientKind === 'full' && !isOperator) {
    throw new FinishError('callback_failed');
  }
  const now = new Date().toISOString();
  // full_drive는 '구글이 실제로 그 권한을 준' 때만 true. 심사용 창구는 drive를 요청하지 않으므로 늘 false.
  const fullDrive = clientKind === 'full' && grantsFullDrive(tokens.scope);
  // 있으면 고치고 없으면 넣는다(표 권한이 workspace_id 고치기를 주지 않으므로 upsert 대신 두 단계).
  const changed = await servicePatch(`app_drive_connections?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
    google_refresh_token: tokens.refresh_token,
    full_drive: fullDrive,
    connected_at: now,
    updated_at: now
  }, 'return=representation');
  if (!Array.isArray(changed) || changed.length !== 1) {
    await servicePost('app_drive_connections', {
      workspace_id: workspaceId,
      google_refresh_token: tokens.refresh_token,
      full_drive: fullDrive,
      connected_at: now,
      updated_at: now
    });
  }
  // S71-01: 이 연결을 내준 창구를 적는다(갱신 때 같은 창구로). 행이 없으면 심사용 창구로 본다.
  await saveConnectionClient(workspaceId, clientKind, now);
  // Expand(②-2): 운영자 작업공간이면 옛 자리(id=1)도 같이 갱신한다. 운영자 전용 함수(drive-summary)가 아직 id=1을 읽는다.
  // 다른 작업공간은 id=1을 절대 쓰지 않는다(운영자 Drive 연결을 덮어쓰지 못함).
  if (isOperator) {
    await servicePatch('public_policy_drive_config?id=eq.1', {
      google_refresh_token: tokens.refresh_token,
      updated_at: now
    });
  }
  // 사진 권한 안내는 드라이브 전체를 받을 수 있는 운영자가 받지 못했을 때만(S71-01: 다른 사람은 drive 전체를 요청하지 않는다).
  return isOperator && !fullDrive ? { photos: 'scope_missing' } : {};
}

async function saveCalendarConnection(userId: string, tokens: any) {
  let email: string | null = null;
  try {
    const ir = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });
    if (ir.ok) {
      const info = await ir.json();
      email = info.email || null;
    }
  } catch {}

  const prev = await serviceGet(
    `app_google_calendar_connections?user_id=eq.${userId}&select=refresh_token`
  );

  await servicePost(
    'app_google_calendar_connections?on_conflict=user_id',
    {
      user_id: userId,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || prev?.[0]?.refresh_token || null,
      token_expires_at: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
      google_email: email,
      enabled: true,
      updated_at: new Date().toISOString()
    },
    'resolution=merge-duplicates,return=minimal'
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  const url = new URL(req.url);
  const action = url.pathname.split('/').filter(Boolean).pop() || '';

  if (req.method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const requestedAction = action === 'drive-start' ? 'drive-start' : String(body?.action || '');
    if (requestedAction === 'drive-start') {
      try {
        return await startDriveAuth(req, body?.platform);
      } catch (e) {
        console.error('public-policy-drive drive-start failed', safeErrorLog(e));
        return json(req, { error: safeErrorMessage(e) }, 403);
      }
    }
    if (requestedAction === 'finish') {
      try {
        return json(req, await finishConnect(req, body?.ticket));
      } catch (e) {
        const known = e instanceof FinishError ? e : new FinishError('callback_failed');
        console.error('public-policy-drive finish failed', known === e ? { step: known.code } : safeErrorLog(e));
        return json(req, { error: known.code, message: FINISH_TEXT[known.code] || '구글 연결을 끝내지 못했습니다. 다시 시도해 주세요.' }, known.status);
      }
    }
  }

  if (req.method !== 'GET' || action !== 'callback') {
    return json(req, {
      error: 'Deprecated endpoint',
      message: `이 자료실 올리기 기능은 ${APP_NAME} 자료실로 합쳐졌습니다.`
    }, 410);
  }

  return await handleCallback(url);
});
