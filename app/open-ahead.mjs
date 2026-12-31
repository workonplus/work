// SPEED-SWITCH(12/28 속도 요청): 미리 열기. 첫 화면이 다 뜬 뒤 쉬는 틈에, 메뉴 화면을 하나씩 '한 번 연 화면'으로 만들어 둔다 —
// 화면 프로그램을 실행하고 첫 자료를 읽어 숨은 칸에 그려 둔다(view-loader.js load와 같은 길). 그러면 처음 눌러도 '두 번째 누름'처럼 받아 둔 내용이 바로 보이고,
// 화면 들어오기가 전처럼 뒤에서 새로 읽는다(돌아올 때 새로 읽기 규칙 그대로).
// - 켤 때 한 번, 화면마다 한 번뿐이다(다시 읽기·되풀이 없음). 메모리(화면 칸)에만 둔다. 로그인한 사람이 바뀌면 멈춘다(앱이 화면을 새로 연다 — loader-v2.js).
// - 한 번에 한 화면, 조용할 때만: 첫 화면 뒤 FIRST_MS가 지났고, 화면들의 읽기(보이는 화면·앞서 미리 연 화면)가 모두 끝났고(read-turns.mjs calm — 몇 초씩 걸리는 사진 주소 받기는 기다리지 않는다), 누른 화면을 부르는 중이 아니고, 방금 누르거나 친 것이 없고, 탭이 보일 때.
//   그 읽기는 읽기 차례표(read-turns.mjs)의 뒷줄로 나간다 — 누른 화면의 읽기가 늘 먼저다. 미리 여는 중인 화면을 누르면 그 읽기가 앞줄이 된다.
// - 잠긴 화면은 열지 않는다: 잠금 설정을 아직 모르면 아무것도 미리 열지 않고, 잠긴 기능·앱 전체 잠금이면 열지 않는다(view-loader.js load도 받지 않는다).
//   운영자 화면은 기능 답을 받아 키가 있을 때만(답을 못 읽었으면 열지 않는다 — 누를 때의 판정보다 좁다).
// - 데이터 아끼기 설정이면 하지 않는다(화면 프로그램 미리 받기 warm과 같음).
import {installTurns} from './read-turns.mjs';
import {startWake} from './wake.mjs';
import {myFeaturesOrNull, settledFeatures} from './my-features.js';
import {hasKey} from './full-app.mjs';
// 메뉴에 있는 화면(차례 = 메뉴 차례). 열 때 다른 화면으로 보낼 수 있는 화면(휴식)·무거운 편집기(HWP)·설정류는 넣지 않는다.
export const AHEAD_VIEWS = ['basket', 'calendar', 'tasks', 'team', 'meetings', 'library', 'files', 'reading', 'photos', 'diary', 'habits', 'wardrobe', 'plants', 'recs', 'outside', 'weekly', 'telegram', 'calls'];
// 처음 열 때 큰 목록을 통째로 받는 화면(요청 4954, 12/29: 자료 약 5천 줄·통화 120일). 앱을 켤 때마다 받으면 켜기 한 번의 양이 몇 배가 되므로(잠깐 켰다 끄는 폰·새 판으로 다시 열기),
// 앱을 이어서 BIG_STAY_MS 동안 보고 있을 때만 맨 뒤에 연다. 업무 자료는 그때도 첫 화면에 보이는 몫만 받고 전체는 들어갈 때 받는다(library-first.mjs). 그 전에 누르면 누른 길로 처음부터 읽는다. 목록을 통째로 받는 화면을 새로 만들면 여기에 넣는다(tests/app-e2e/egress-budget.spec.mjs가 켤 때 받는 양을 지킨다).
export const BIG_VIEWS = ['library', 'calls'];
export const BIG_STAY_MS = 15000;
export const CALM_MS = 1200;
// 첫 화면이 뜬 직후에는 시작하지 않는다 — 홈이 뒤따라 읽는 것(오늘 사진·읽을 거리)이 먼저 자리 잡게 FIRST_MS 뒤부터.
export const FIRST_MS = 4000;
export const EARLY_MS = 500;
const started = new WeakSet();
// 들어와야 정해지는 첫 자료(CC151-I, 12/29 '1초 안'): 미리 연 화면도 어떤 것은 '보일 때' 비로소 물었다(조직 오른쪽 상세·사진 첫 쪽·사업 요약표 양식 자리) — 처음 누르면 그 읽기를 처음부터 기다렸다.
// 그래서 미리 연 바로 뒤 그 화면에 알린다. 그 화면이 스스로 처음에 보일 작은 목록·주소만 읽어 자기 메모리에 두고 hold(약속)로 맡긴다(쓰기·원본 파일·그림 바이트 금지).
// 같은 뒷줄·화면마다 한 번이다. 들어오면 그것으로 바로 그리고, 그 화면이 뒤에서 새로 읽어 달라졌을 때만 고친다. 실패하면 들어올 때 전처럼 읽는다.
export async function firstReads(win, view) {
  const held = [];
  win.dispatchEvent?.(new CustomEvent('kptu:view-ahead', {detail: {view, hold: job => { held.push(job); }}}));
  await Promise.allSettled(held);
}
export function startAhead(win = window, {first = FIRST_MS, stay = BIG_STAY_MS} = {}) {
  const doc = win.document, loader = win.KPTUViewLoader, rt = win.KPTURuntime;
  if (started.has(win) || !loader?.ahead || !rt?.setTurns) return false;
  started.add(win);
  const turns = installTurns(win);
  startWake(win, turns); // 쉬던 서버를 누르기 전에 깨운다
  if (win.navigator.connection?.saveData) return false;
  let off = false, lastInput = -CALM_MS;
  const begin = new Promise(resolve => win.setTimeout(resolve, first));
  const touched = () => { lastInput = win.performance.now(); };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) win.addEventListener(type, touched, {capture: true, passive: true});
  win.addEventListener('kptu:view-changed', touched);
  win.addEventListener('kptu:session-changed', () => { off = true; });
  const idle = () => new Promise(resolve => win.requestIdleCallback ? win.requestIdleCallback(resolve, {timeout: 2000}) : win.setTimeout(resolve, 50));
  const shown = () => doc.visibilityState === 'visible';
  // 조용해질 때까지 기다린다. 그만두어야 하면 false.
  async function calm() {
    for (;;) {
      if (off) return false;
      if (!shown()) { await new Promise(resolve => doc.addEventListener('visibilitychange', resolve, {once: true})); continue; }
      if (loader.ahead.busy().length) { await Promise.allSettled(loader.ahead.busy()); continue; }
      await (turns.calm ? turns.calm() : rt.quiet()); // 화면들의 읽기(앞서 미리 연 화면 것 포함)가 모두 끝남(read-turns.mjs calm)
      const left = lastInput + CALM_MS - win.performance.now();
      if (left > 0) { await new Promise(resolve => win.setTimeout(resolve, left)); continue; }
      await idle();
      if (!loader.ahead.busy().length && shown() && lastInput + CALM_MS <= win.performance.now()) return !off;
    }
  }
  // 화면을 이어서 보고 있은 지 stay가 지날 때까지. 가렸다 다시 보면 처음부터 센다(켜 두기만 하고 보지 않으면 받지 않는다). 그만두어야 하면 false.
  let seenAt = win.performance.now();
  doc.addEventListener('visibilitychange', () => { if (shown()) seenAt = win.performance.now(); });
  async function stayed() {
    for (;;) {
      if (off) return false;
      if (!shown()) { await new Promise(resolve => doc.addEventListener('visibilitychange', resolve, {once: true})); continue; }
      const left = seenAt + stay - win.performance.now();
      if (left <= 0) return true;
      await new Promise(resolve => win.setTimeout(resolve, left));
    }
  }
  async function allowed(view, features = myFeaturesOrNull) {
    const lock = win.KPTUFeatureLock;
    if (!lock?.settings?.() || lock.locked(view)) return false;
    const need = loader.ahead.need(view);
    if (!need) return true;
    const have = await features(rt).catch(() => null);
    return Array.isArray(have) && hasKey(have, need);
  }
  // 드라이브의 연결 상태 물음 하나는 미리 열 차례를 기다리지 않고 먼저 보낸다(files-first.mjs, 요청 5422) — 드라이브를 열 때 어차피 묻는 것이라 양은 그대로다.
  // 잠금 설정·기능 답이 아직이면 조금 뒤 다시 본다(모르는 채로는 묻지 않는다). 기능은 앱이 시작 때 받은 답만 본다 — 이 물음 때문에 기능 목록을 더 읽지 않는다. 그 사이 드라이브를 열었으면 그만둔다.
  void (async () => {
    for (let i = 0; i < 6 && !off && !loader.isLoaded('files') && !loader.ahead.busy().length; i++) {
      await new Promise(resolve => win.setTimeout(resolve, EARLY_MS));
      if (off || !shown() || loader.isLoaded('files') || !await allowed('files', settledFeatures)) continue;
      const {askStatusAhead} = await import('./files-first.mjs');
      if (!off && !loader.isLoaded('files')) askStatusAhead(rt);
      return;
    }
  })().catch(() => {});
  void (async () => {
    await begin;
    for (const view of [...AHEAD_VIEWS.filter(view => !BIG_VIEWS.includes(view)), ...BIG_VIEWS]) {
      if (BIG_VIEWS.includes(view) && !await stayed()) return;
      if (!await calm()) return;
      if (loader.isLoaded(view) || !await allowed(view)) continue;
      if (off) return;
      if (loader.ahead.busy().length || loader.isLoaded(view)) continue; // 판정을 기다리는 사이 사람이 눌렀다 — 그 화면은 누른 길로 열린다
      turns.ahead(view);
      try { const got = await loader.ahead.load(view); if (got?.ok !== false) await firstReads(win, view); } catch (err) { console.warn('open ahead', view, err?.name || 'Error'); }
      finally { turns.ahead(null); }
    }
  })();
  return true;
}
