// 노트 사진 주소 붙여넣기(사용자 결정 2026-12-03 B안): 사진 파일 주소를 붙여 넣으면 서버가 사진을 받아 오고(Edge note-import, {url, as:'image'}),
// 화면이 그 사진을 기존 노트 사진 저장 길(비공개)로 올려 사진 블록으로 넣는다. 주소 그대로 불러오지 않는다(A안 안 함).
// 순수 부분만 여기 둔다(편집기 ed-editor.js가 부름): 어떤 글이 사진 주소인지 · 서버 답 → 파일 · 실패 까닭 → 일상어.
export const IMAGE_LINK_MAX = 8 * 1024 * 1024; // 서버 상한(note-import/image.ts IMAGE_MAX_BYTES)과 같다
const TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const EXT_OF = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp'};
const PHOTO_PATH = /\.(?:jpe?g|png|gif|webp)$/i;

// 붙여 넣은 글 하나가 '사진 파일 주소'면 그 주소(앞뒤 공백 뺀 것), 아니면 null.
// https만(서버가 http는 받지 않는다) · 한 줄 · 공백 없음 · 아이디·비밀번호·숫자 IP 없음 · 2000자 안쪽 · 경로 끝이 사진 확장자(jpg·jpeg·png·gif·webp, SVG 아님).
// 확장자가 없는 주소는 서버에 물어보지 않는다(붙여 넣을 때마다 서버를 부르지 않기 위해) — 글자 링크로 둔다.
export function imageLinkUrl(text) {
  if (typeof text !== 'string') return null;
  const raw = text.trim();
  if (!raw || raw.length > 2000 || /\s/.test(raw)) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (/^\d+(\.\d+){3}$/.test(u.hostname) || u.hostname.includes(':') || !u.hostname.includes('.')) return null;
  return PHOTO_PATH.test(u.pathname) ? raw : null;
}

function nameFrom(url, mime) {
  let base = '';
  try { base = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { base = ''; }
  base = base.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\.+/g, '.').replace(/^[. ]+|[. ]+$/g, '').slice(0, 40);
  return `${base || '사진'}.${EXT_OF[mime]}`;
}

// 서버가 준 사진({ok, state:'image', mime, size, data(base64)}) → File. 사진이 아니거나 모양이 틀리면 null.
export function imageFileFrom(result, url) {
  if (!result || result.ok !== true || result.state !== 'image' || !TYPES.has(result.mime) || typeof result.data !== 'string' || !result.data) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(result.data)) return null;
  let bytes;
  try { const bin = atob(result.data); bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0)); } catch { return null; }
  if (!bytes.length || bytes.length > IMAGE_LINK_MAX) return null;
  return new File([bytes], nameFrom(url, result.mime), {type: result.mime});
}

// 서버 답 → {file} 또는 {fail: 까닭}.
export function imageLinkResult(result, url) {
  const file = imageFileFrom(result, url);
  if (file) return {file};
  const reason = result?.ok === true && result.state === 'failed' && typeof result.reason === 'string' && FAIL[result.reason] ? result.reason : 'busy';
  return {fail: reason};
}

const FAIL = {
  blocked: '사진 주소를 열 수 없어서 링크로 남겼어요.',
  unreachable: '사진을 받지 못해서 링크로 남겼어요. 잠시 뒤 다시 붙여 넣어 보세요.',
  not_image: '사진 파일이 아니어서 링크로 남겼어요.',
  too_big: '사진이 너무 커서(8MB까지) 링크로 남겼어요.',
  timeout: '사진을 받는 데 너무 오래 걸려서 링크로 남겼어요.',
  not_found: '사진을 찾지 못해서 링크로 남겼어요.',
  http_error: '사진을 받지 못해서 링크로 남겼어요. 잠시 뒤 다시 붙여 넣어 보세요.',
  redirect: '사진 주소가 계속 다른 곳으로 넘어가서 링크로 남겼어요.',
  bot_check: '그 사이트가 사진 받기를 막아 두어서 링크로 남겼어요.',
  daily_limit: '오늘은 더 가져올 수 없어서 링크로 남겼어요.',
  login: '로그인이 풀려서 링크로 남겼어요. 다시 로그인해 주세요.',
  forbidden: '이 계정으로는 가져올 수 없어서 링크로 남겼어요.',
  busy: '지금은 사진을 받지 못해서 링크로 남겼어요.',
};
export const imageLinkFailText = reason => FAIL[reason] || FAIL.busy;
// 우리 서버 요청 자체가 실패했을 때(오류 → 까닭).
export function imageLinkRequestFail(error) {
  const status = Number(error?.status) || 0, code = String(error?.code || ''), message = String(error?.message || '');
  if (code === 'session_required' || code === 'session_changed' || status === 401) return 'login';
  if (status === 429 || /DAILY_LIMIT/.test(message)) return 'daily_limit';
  if (status === 403) return 'forbidden';
  if (status === 400 || status === 413) return 'blocked';
  return 'busy';
}
