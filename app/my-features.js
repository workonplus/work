// 운영자 기능 목록(서버 app_my_features, 서버 허용 표 app_operator_features가 정함 — AGENTS 5절). 화면은 칸을 그릴지 정하는 데만 쓴다(화면 숨김은 보안이 아님:
// 표 읽기·쓰기는 서버가 같은 표로 막는다). 로그인한 사람·작업공간마다 한 번만 묻고(stable 함수라 GET 읽기), 바뀌면 지운다. 기기 저장 없음.
import {hasKey} from './full-app.mjs';
const cache = new Map();
// 받은 답(목록)을 사람·작업공간마다 같이 둔다 — 누를 때 바로 만드는 메뉴(⋯·고르기 줄)가 약속을 기다리지 않고 읽는다(featuresNow). 기기 저장 없음.
const settled = new Map();
// 이 사람의 마지막 답 하나(이용자 기능 줄이기, 이슈 5071). 로그인 이어 가기(토큰 새로 받기)로 위 답을 지우고 다시 묻는 사이에도 그리던 화면의 판정이 뒤집히지 않게
// 사람이 바뀔 때만 버린다. 시작 때 loader-v2.js가 받은 답은 menu-layout.js가 첫 그리기 전에 넣는다(seedFeatures).
let latest = null;
const userOf = rt => rt?.context?.read?.()?.user?.id || rt?.session?.read?.()?.user?.id || '';
const remember = (rt, list) => { latest = {userId: userOf(rt), list}; };
const keyOf = rt => { const c = rt?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
// 못 읽거나 목록이 아닌 답이면 null(다음에 다시 묻는다). myFeatures는 지금처럼 빈 목록으로 읽는다. 메뉴(menu-layout.js)는 null이면 아무 메뉴도 빼지 않는다 —
// 잠깐 못 읽었다고 운영자 메뉴가 사라지지 않게(MULTI-처음쓰는사람 ④).
// S67-62: 시작할 때 loader-v2.js가 같은 사람으로 이미 물었으면(window.__KPTU_BOOT_FEATURES__, 바탕 낱말 묶음용) 첫 물음은 그 답을 쓴다(한 번만).
// 그 답이 없었으면(실패·시간 초과) 지금처럼 다시 묻는다.
const ask = rt => rt.api('/rest/v1/rpc/app_my_features', {singleFlight: false, turn: false}); // 화면을 열지 판정하는 답이라 읽기 차례를 기다리지 않는다(read-turns.mjs)
function firstAsk(rt) {
  const boot = typeof window !== 'undefined' ? window.__KPTU_BOOT_FEATURES__ : null;
  const userId = rt?.context?.read?.()?.user?.id || '';
  if (!boot || !userId || boot.userId !== userId || typeof boot.promise?.then !== 'function') return ask(rt);
  window.__KPTU_BOOT_FEATURES__ = null;
  return boot.promise.then(list => Array.isArray(list) ? list : ask(rt));
}
export function myFeaturesOrNull(rt = window.KPTURuntime) {
  const key = keyOf(rt);
  if (!cache.has(key)) {
    cache.set(key, Promise.resolve().then(() => firstAsk(rt))
      .then(v => { if (Array.isArray(v)) { const list = v.filter(x => typeof x === 'string'); settled.set(key, list); remember(rt, list); return list; } cache.delete(key); return null; })
      .catch(() => { cache.delete(key); return null; }));
  }
  return cache.get(key);
}
/** 다른 부품이 보낸 물음이 가는 중인가. */
export const featuresAsking = (rt = window.KPTURuntime) => { const key = keyOf(rt); return cache.has(key) && !settled.has(key); };
/** 이미 받은 기능 목록(아직 없거나 못 읽었으면 null — 부르는 쪽은 메뉴와 같이 null이면 빼지 않는다). 없으면 묻기를 시작해 둔다. */
export function featuresNow(rt = window.KPTURuntime) {
  const key = keyOf(rt);
  if (!settled.has(key)) { void myFeaturesOrNull(rt); return null; }
  return settled.get(key);
}
const hereRt = () => globalThis.window?.KPTURuntime;
/** 시작 때 받은 답을 넣는다(menu-layout.js, 첫 그리기 전 한 번). */
export function seedFeatures(list, rt = hereRt()) { if (Array.isArray(list)) remember(rt, list.filter(x => typeof x === 'string')); }
/** 지금 아는 답(묻지 않음). 다른 사람의 답이거나 아직 없으면 null. */
export function knownFeatures(rt = hereRt()) { return latest && latest.userId === userOf(rt) ? latest.list : null; }
/** 아는 답, 또는 받는 중인 답을 기다린 것(새로 묻지 않음). 못 읽었으면 null. */
export async function settledFeatures(rt = hereRt()) {
  const known = knownFeatures(rt);
  if (known) return known;
  const flight = cache.get(keyOf(rt));
  if (flight) return flight;
  const boot = globalThis.window?.__KPTU_BOOT_FEATURES__;
  if (!boot || boot.userId !== userOf(rt)) return null;
  const list = await Promise.resolve(boot.promise).catch(() => null);
  return Array.isArray(list) ? list : null;
}
/** 줄이지 않은 전체 기능인가(업무 자료 쓰기·드라이브·사진·돌아보기·한글 편집). 아직 모르면 그렇다 — 묻지 않는다(메뉴가 시작 때 이미 물음). */
export const fullApp = rt => hasKey(knownFeatures(rt), 'full_app');
/** 기능 줄을 그릴지(목록에 그 키가 있거나 아직 모름). OPS-생활주간운영자만: 누를 때 만드는 메뉴의 운영자 기능 줄이 쓴다. */
export const featureShown = (name, rt = window.KPTURuntime) => { const got = featuresNow(rt); return hasKey(got, name); };
export const myFeatures = async (rt = window.KPTURuntime) => (await myFeaturesOrNull(rt)) || [];
export const hasFeature = async (rt, name) => (await myFeatures(rt)).includes(name);
if (typeof window !== 'undefined') window.addEventListener?.('kptu:session-changed', () => { cache.clear(); settled.clear(); window.__KPTU_BOOT_FEATURES__ = null; });
// MULTI-처음쓰는사람 ⑤: 통화·텔레그램 수집을 쓰는 계정인가(내 프로필 '수집·사용량' 칸·수집 알림 칩). 답이 없으면(null) 그렇다고 본다 —
// 잠깐 못 읽었다고 운영자 칸이 빠지지 않게.
export const collectsFeeds = features => !Array.isArray(features) || features.includes('calls') || features.includes('telegram');
