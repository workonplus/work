// INPUT-쓰던글임시저장(요청 5020번, 설계 docs/design/input-resume.md 3절): 쓰던 글을 서버에 맡기는 규칙(DOM 없음, Node 시험이 그대로 돌린다).
// 화면에 붙이는 일·서버 부르기는 input-draft.js. 기기에는 아무것도 두지 않는다.
//
// createDraftKeeper: 입력 창 하나가 쓰는 임시 저장 하나.
//   look()  — 지금 맡길 것 {kind, target, base, body} · null(맡길 글 없음) · undefined(아직 모름: 편집기를 받는 중 등, 건너뜀)
//   call(name, params, {keepalive}) — 서버 함수 부르기(app_input_draft_<name>). 실패는 던진다.
//   on      — {other(kind, target), full(), tooBig(), saved()} 화면이 말할 일
//   resume  — 이어 쓰는 창: {id, kind, target, base, body} (take로 옮겨 받은 열쇠와 글). 이 탭이 남긴 글을 다시 열 때는 hand()가 준 것({seq, sent, unsaved} 더함)
//   drop    — 지우기(createDropper의 drop: 닿지 못하면 정해진 횟수만 다시)
// 지키는 것(설계 3-2·3-3절):
//   번호는 보낼 때마다 올린다 / 안 바뀐 글은 다시 보내지 않는다 / closed는 바로 새 열쇠로 다시 / other는 고를 때까지 멈춤 /
//   한 번도 보내지 않은 창은 지우기를 부르지 않는다 / 종류·대상이 바뀌면 새 열쇠(새것이 저장된 뒤 옛것을 지움) /
//   이어받은 글은 창이 그 글을 실제로 받아 보인 뒤(look이 글을 줌, 또는 창이 shown을 부름)에만 덮거나 지운다 — 편집기를 못 받아 빈 창을 닫아도 서버에 그대로.
export const DRAFT_IDLE_MS = 2500, DRAFT_MAX_MS = 10000, DRAFT_RETRY_MS = 5000;
// 화면이 숨겨질 때 보내는 keepalive 요청은 브라우저가 본문을 모두 합쳐 64KB까지만 받는다. 넘는 글은 보통 요청으로 보낸다.
export const KEEPALIVE_BYTES = 60000;
// 지우기 다시 보내기: 3·6·12·24초 뒤. 방금(15초 안) 고친 글, 앱이 꺼지며 보낸 저장이 늦게 닿는 틈.
export const DROP_TRIES = 5, DROP_GAP_MS = 3000, JUST_WRITTEN_MS = 15000, LATE_SAVE_MS = 2000;
const ANSWERS = new Set(['saved', 'stale', 'closed', 'other', 'full', 'too_big']);

// 새 글 [저장]이 던진 오류로 본 결과: 서버가 받지 않은 것이 분명하면 'refused', 됐는지 모르면(끊김·시간 초과·서버 오류) 'unknown'.
// 보내기 전에 멈춘 것(글 검사·로그인 없음)은 status도 이 code도 없다.
export function saveOutcome(error) {
  const status = Number(error?.status) || 0;
  if (error?.unknown) return 'unknown'; // 공용 '한 번만 만들기'(create-once.mjs)가 이미 '들어갔는지 모름'으로 가린 것
  return status >= 500 || [408, 425, 429].includes(status) || (!status && ['timeout', 'network_error', 'aborted'].includes(error?.code)) ? 'unknown' : 'refused';
}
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

/** 지우기: 닿지 못하면 간격을 늘려 tries번까지만 다시 보낸다. 그 뒤로는 again()(앱으로 돌아옴·화면이 숨겨짐)마다 한 번씩, 모두 합쳐 tries의 두 배까지.
 *  has(id): 이 화면이 지우기로 한 글(목록에 아직 있어도 알리지 않는다). 거절(refused)은 되풀이하지 않는다. */
export function createDropper({call, tries = DROP_TRIES, gap = DROP_GAP_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)}) {
  const waiting = new Map(), asked = new Set();
  async function send(id) {
    const at = waiting.get(id);
    if (!at || at.busy) return;
    clearTimer(at.timer); at.busy = true; at.n++;
    try { await call('drop', {p_id: id}, {keepalive: true}); waiting.delete(id); }
    catch (error) {
      at.busy = false;
      if (waiting.get(id) !== at) return;
      if (error?.refused) { waiting.delete(id); asked.delete(id); }
      else if (at.n < tries) at.timer = setTimer(() => void send(id), gap * 2 ** (at.n - 1));
    }
  }
  return {
    drop(id) { asked.add(id); if (!waiting.has(id)) waiting.set(id, {n: 0, timer: null, busy: false}); return send(id); },
    has: id => asked.has(id),
    again() { for (const [id, at] of waiting) if (at.n < tries * 2) void send(id); },
    clear() { for (const at of waiting.values()) clearTimer(at.timer); waiting.clear(); asked.clear(); },
  };
}

/** 다시 읽은 목록에서 다른 곳이 지금 쓰고 있는 글들의 id: 앞서 읽은 뒤 또 바뀌었고 방금 고친 것.
 *  before: 앞서 읽은 {now, rows}, after: 다시 읽은 것(둘 다 서버 시각). 앞서 읽은 순간의 늦은 저장(앱이 꺼지며 보낸 것)은 세지 않는다. */
export function writtenElsewhere(before, after) {
  const old = new Map((before?.rows || []).map(r => [r.id, r.updated_at])), read = Date.parse(before?.now), now = Date.parse(after?.now);
  return new Set((after?.rows || []).filter(r => {
    const at = Date.parse(r.updated_at);
    return old.has(r.id) && old.get(r.id) !== r.updated_at && at > read + LATE_SAVE_MS && now - at < JUST_WRITTEN_MS;
  }).map(r => r.id));
}
export const justWritten = ({now, rows}) => rows.some(r => Date.parse(now) - Date.parse(r.updated_at) < JUST_WRITTEN_MS);

export function createDraftKeeper({look: ask, call, newId, on = {}, resume = null, idle = DRAFT_IDLE_MS, max = DRAFT_MAX_MS, retry = DRAFT_RETRY_MS,
  now = () => Date.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), drop = createDropper({call, setTimer, clearTimer}).drop}) {
  let shown = !resume, last = null; // last = {at}: 창이 닫히며 남긴 마지막 글(leave)
  // 이어받은 글을 창이 아직 보이지 못했으면 '모르는 것'이다: 덮지도 지우지도 않는다.
  function look() {
    if (last) return last.at;
    const at = ask();
    if (!shown && at) shown = true;
    return shown ? at : undefined;
  }
  let id = resume?.id || newId(), seq = resume?.seq || 0, sent = !!resume && resume.sent !== false, key = resume ? {kind: resume.kind, target: resume.target ?? null} : null;
  let savedText = resume && !resume.unsaved ? textOf(resume) : '', since = 0, timer = null, flight = 0, again = false, held = false, ended = false, closes = 0, fails = 0;
  const olds = new Set(); // 종류·대상이 바뀌어 새 열쇠로 옮긴 뒤 지울 옛 열쇠
  function textOf(x) { return JSON.stringify([x.base ?? null, x.body]); }
  function plan(ms) { clearTimer(timer); timer = setTimer(() => { timer = null; void push(); }, ms); }
  function fresh() { on.moved?.(id); id = newId(); seq = 0; sent = false; savedText = ''; }
  // 남긴 글이 서버에 닿았다(또는 남길 글이 없다): 여기서 끝.
  function left() { ended = true; clearTimer(timer); on.left?.({id, ...last.at, target: last.at.target ?? null}); }

  // 글이 바뀌었을 수 있다: 쉬면 idle 뒤, 계속 쓰면 늦어도 max마다 저장한다.
  function touch() {
    if (ended || held || last) return;
    if (!shown) look();
    since ||= now();
    plan(Math.max(0, Math.min(idle, since + max - now())));
  }
  async function push({hide = false} = {}) {
    if (ended || held) return;
    if (flight && !hide) { again = true; return; }
    clearTimer(timer); timer = null; since = 0;
    const at = look();
    if (at === undefined) return;
    if (at === null) { if (sent) { const old = id; fresh(); key = null; await drop(old); } return; }
    const target = at.target ?? null, text = textOf(at);
    if (sent && (key.kind !== at.kind || key.target !== target)) { olds.add(id); fresh(); }
    if (text === savedText && !flight) { if (last) left(); return; }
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
      for (const old of [...olds]) { olds.delete(old); void drop(old); }
      on.saved?.();
      if (last && savedText === textOf(last.at)) left();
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
    get id() { return id; }, get key() { return key; }, get held() { return held; }, get ended() { return ended; }, get leaving() { return !!last; },
    /** other 뒤: 버리기를 골랐다(다른 초안을 지운 뒤 부른다) 또는 다시 해 본다. */
    release() { if (ended || !held) return; held = false; void push(); },
    /** other 뒤 [이어 쓰기]: 그 초안을 이 창의 열쇠로 옮겨 받았다. 창에 글을 넣은 뒤 부른다. */
    adopt() { if (ended) return; held = false; sent = true; savedText = ''; void push(); },
    /** 다시 보내 본다(가득 참을 비운 뒤). */
    again() { if (!ended && !held) { savedText = ''; void push(); } },
    /** 창이 이어받은 글을 받아 보였다(그 글이 지금 기록과 같아 look이 null일 수 있는 창이 스스로 부른다). */
    shown() { shown = true; this.touch(); },
    /** 저장했거나 닫았다: 맡긴 것을 지운다. 한 번도 보내지 않았으면 부르지 않는다. 이어받은 글을 아직 보이지 못한 창이면 지우지 않고 둔다. */
    end() {
      if (ended) return Promise.resolve();
      if (!shown) look();
      ended = true; clearTimer(timer);
      if (!shown) return Promise.resolve();
      const list = [...olds, ...(sent ? [id] : [])]; olds.clear();
      for (const old of list) on.moved?.(old);
      return Promise.all(list.map(old => drop(old)));
    },
    /** 묻지 않고 닫힌다(폰 뒤로가기 등): 지금 글까지 서버에 보내고 멈춘다. 닿으면 on.left. 창을 치우기 전에 부른다. */
    leave() {
      if (ended || last) return Promise.resolve();
      const at = look();
      if (at === null) return this.end();
      if (at === undefined || held) { this.stop(); return Promise.resolve(); }
      last = {at};
      return push({hide: true});
    },
    /** 남긴 글을 같은 탭의 창이 다시 연다: 이 열쇠를 그대로 이어 쓸 것(resume)을 주고 멈춘다. */
    hand() {
      this.stop();
      const at = last.at, text = textOf(at);
      return {id, kind: at.kind, target: at.target ?? null, base: at.base ?? null, body: at.body, seq, sent, unsaved: text !== savedText};
    },
    /** 로그인이 끊김·계정이 바뀜: 맡긴 것은 두고 멈춘다. */
    stop() { ended = true; clearTimer(timer); },
  };
}
