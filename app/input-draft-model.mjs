// INPUT-쓰던글임시저장(요청 5020번, 설계 docs/design/input-resume.md 3절): 쓰던 글을 서버에 맡기는 규칙(DOM 없음, Node 시험이 그대로 돌린다).
// 화면에 붙이는 일·서버 부르기는 input-draft.js. 기기에는 아무것도 두지 않는다.
//
// createDraftKeeper: 입력 창 하나가 쓰는 임시 저장 하나.
//   look()  — 지금 맡길 것 {kind, target, base, body} · null(맡길 글 없음) · undefined(아직 모름: 편집기를 받는 중 등, 건너뜀)
//   call(name, params, {keepalive}) — 서버 함수 부르기(app_input_draft_<name>). 실패는 던진다.
//   on      — {other(kind, target), full(), tooBig(), saved()} 화면이 말할 일
//   resume  — 이어 쓰는 창: {id, kind, target, base, body} (take로 옮겨 받은 열쇠와 글)
// 지키는 것(설계 3-2·3-3절):
//   번호는 보낼 때마다 올린다 / 안 바뀐 글은 다시 보내지 않는다 / closed는 바로 새 열쇠로 다시 / other는 고를 때까지 멈춤 /
//   한 번도 보내지 않은 창은 지우기를 부르지 않는다 / 종류·대상이 바뀌면 새 열쇠(새것이 저장된 뒤 옛것을 지움).
export const DRAFT_IDLE_MS = 2500, DRAFT_MAX_MS = 10000, DRAFT_RETRY_MS = 5000;
// 화면이 숨겨질 때 보내는 keepalive 요청은 브라우저가 본문을 모두 합쳐 64KB까지만 받는다. 넘는 글은 보통 요청으로 보낸다.
export const KEEPALIVE_BYTES = 60000;
export const DRAFT_KINDS = Object.freeze({report: '사업 보고', update: '잊지 말기', note: '노트', task: '할 일', event: '일정', diary: '하루 기록'});
const ANSWERS = new Set(['saved', 'stale', 'closed', 'other', 'full', 'too_big']);

export const bytesOf = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).length;
export const oneLine = (text, max = 80) => [...String(text ?? '').replace(/\s+/g, ' ').trim()].slice(0, max).join('');

/** 글의 지문(판 칸 p_base, 200자까지): 글이 같으면 같다. 고치기 시작할 때의 글과 지금 글이 같은지 볼 때만 쓴다(보안용 아님). */
export function textMark(...parts) {
  const text = JSON.stringify(parts);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `t1-${text.length}-${(b >>> 0).toString(16).padStart(8, '0')}${(a >>> 0).toString(16).padStart(8, '0')}`;
}

/** 이어받기: 답을 못 받으면 같은 짝으로 다시 부른다(다른 열쇠로 부르면 gone). taken인데 글이 없으면 gone으로 본다. 끝내 못 받으면 던진다. */
export async function takeDraft(call, id, newId, {tries = 3, wait = ms => new Promise(r => setTimeout(r, ms)), gap = 700} = {}) {
  for (let turn = 1; ; turn++) {
    try {
      const got = await call('take', {p_id: id, p_new_id: newId});
      return got?.result === 'taken' && got.body && typeof got.body === 'object' ? {...got, id: newId} : null;
    } catch (error) {
      if (turn >= tries || error?.refused) throw error;
      await wait(gap * turn);
    }
  }
}

export function createDraftKeeper({look, call, newId, on = {}, resume = null, idle = DRAFT_IDLE_MS, max = DRAFT_MAX_MS, retry = DRAFT_RETRY_MS,
  now = () => Date.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)}) {
  let id = resume?.id || newId(), seq = 0, sent = !!resume, key = resume ? {kind: resume.kind, target: resume.target ?? null} : null;
  let savedText = resume ? textOf(resume) : '', since = 0, timer = null, flight = 0, again = false, held = false, ended = false, closes = 0, fails = 0;
  const left = new Set(); // 종류·대상이 바뀌어 새 열쇠로 옮긴 뒤 지울 옛 열쇠
  function textOf(x) { return JSON.stringify([x.base ?? null, x.body]); }
  const drop = old => Promise.resolve().then(() => call('drop', {p_id: old}, {keepalive: true}));
  function plan(ms) { clearTimer(timer); timer = setTimer(() => { timer = null; void push(); }, ms); }
  function fresh() { id = newId(); seq = 0; sent = false; savedText = ''; }

  // 글이 바뀌었을 수 있다: 쉬면 idle 뒤, 계속 쓰면 늦어도 max마다 저장한다.
  function touch() {
    if (ended || held) return;
    since ||= now();
    plan(Math.max(0, Math.min(idle, since + max - now())));
  }
  async function push({hide = false} = {}) {
    if (ended || held) return;
    if (flight && !hide) { again = true; return; }
    clearTimer(timer); timer = null; since = 0;
    const at = look();
    if (at === undefined) return;
    if (at === null) { if (sent) { const old = id; fresh(); key = null; await drop(old).catch(() => {}); } return; }
    const target = at.target ?? null, text = textOf(at);
    if (sent && (key.kind !== at.kind || key.target !== target)) { left.add(id); fresh(); }
    if (text === savedText) return;
    key = {kind: at.kind, target}; sent = true;
    const mine = {id, seq: ++seq};
    flight++;
    try {
      const params = {p_id: mine.id, p_seq: mine.seq, p_kind: at.kind, p_target: target, p_base: target === null ? null : at.base, p_body: at.body};
      const answer = await call('save', params, {keepalive: hide && bytesOf(params) <= KEEPALIVE_BYTES});
      if (!ANSWERS.has(answer)) throw Object.assign(new Error('unknown answer'), {refused: true});
      fails = 0;
      // 그사이 새 열쇠로 옮겼거나 끝난 창이면 이 답은 옛것이다.
      if (!ended && id === mine.id) settle(answer, text, mine.seq);
    } catch (error) {
      // 닿지 못함: 글은 창에 그대로 있다. 조금 뒤 다시 보낸다(거절은 되풀이하지 않는다 — 다음에 글이 바뀔 때 다시).
      if (!ended && !error?.refused && fails < 6) plan(retry * 2 ** fails++);
    } finally {
      flight--;
      if (again && !flight) { again = false; if (!ended) void push(); }
    }
  }
  let savedSeq = 0;
  function settle(answer, text, at) {
    if (answer === 'saved') {
      if (at > savedSeq || seq === at) { savedSeq = at; savedText = text; }
      closes = 0;
      for (const old of [...left]) { left.delete(old); drop(old).catch(() => {}); }
      on.saved?.();
    } else if (answer === 'closed') {
      // 다른 곳이 이어받았거나 버린 열쇠: 이 글은 서버 어디에도 없다 → 바로 새 열쇠로 다시 맡긴다.
      fresh(); savedSeq = 0;
      if (++closes <= 3) again = true;
    } else if (answer === 'other') { held = true; clearTimer(timer); on.other?.(key.kind, key.target); }
    else if (answer === 'full') on.full?.();
    else if (answer === 'too_big') on.tooBig?.();
  }
  return {
    touch, push,
    get id() { return id; }, get key() { return key; }, get held() { return held; }, get ended() { return ended; },
    /** other 뒤: 버리기를 골랐다(다른 초안을 지운 뒤 부른다) 또는 다시 해 본다. */
    release() { if (ended || !held) return; held = false; void push(); },
    /** other 뒤 [이어 쓰기]: 그 초안을 이 창의 열쇠로 옮겨 받았다. 창에 글을 넣은 뒤 부른다. */
    adopt() { if (ended) return; held = false; sent = true; savedText = ''; void push(); },
    /** 다시 보내 본다(가득 참을 비운 뒤). */
    again() { if (!ended && !held) { savedText = ''; void push(); } },
    /** 저장했거나 닫았다: 맡긴 것을 지운다. 한 번도 보내지 않았으면 부르지 않는다. */
    end() {
      if (ended) return Promise.resolve(); ended = true; clearTimer(timer);
      const list = [...left, ...(sent ? [id] : [])]; left.clear();
      return Promise.all(list.map(old => drop(old).catch(() => {})));
    },
    /** 로그인이 끊김·계정이 바뀜: 맡긴 것은 두고 멈춘다. */
    stop() { ended = true; clearTimer(timer); },
  };
}
