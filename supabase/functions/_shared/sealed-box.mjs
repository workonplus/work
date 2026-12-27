// 이름표 붙은 봉인: 서버만 열 수 있는 짧은 값(주소·앱 사이로 잠깐 넘길 때)을 만들고 연다.
// 열쇠 = SHA-256(이름표 + 서버 비밀값) → AES-GCM. 모양 = base64url(iv 12바이트 + 암호문). 이름표가 다르면 열리지 않는다.
// 순수 함수(Deno·Node 공용). 만료·한 번 쓰기는 부르는 쪽이 본다. 내용·비밀값은 오류에 싣지 않는다.
const IV = 12;

async function boxKey(label, secret, uses) {
  if (!label || !secret) throw new Error('sealed_box_setup');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(label + secret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, uses);
}

export async function sealBox(label, secret, value) {
  const key = await boxKey(label, secret, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value))));
  let raw = '';
  for (const b of iv) raw += String.fromCharCode(b);
  for (const b of cipher) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function openBox(label, secret, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error('sealed_box_invalid');
  const key = await boxKey(label, secret, ['decrypt']);
  try {
    const raw = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - token.length % 4) % 4));
    const all = Uint8Array.from(raw, c => c.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, IV) }, key, all.slice(IV));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('sealed_box_invalid');
  }
}
