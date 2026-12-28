// 앱 점검 03(docs/design/app-audit/03): 다른 기기·AI 연결에서 고친 글을 말없이 덮지 않는다 — 글 저장 공용 한 곳.
// 저장 직전 그 줄을 다시 읽어 '고치려는 칸'이 고치기를 시작할 때와 같은지 보고(same), 같으면 방금 읽은 판(updated_at)일 때만 쓴다(write).
// 다른 칸만 바뀐 것(첨부·보류·AI 한 줄)은 막지 않는다. 읽고 쓰는 사이 판이 움직이면 다시 읽어 견준다. 권한은 지금처럼 서버(RLS)가 본다.
//   read()  → 지금 줄(없으면 null)       same(fresh) → 고치려는 칸이 그대로인가
//   write(fresh) → 고친 줄. 판이 그사이 움직였으면 null 또는 code note_changed 오류
// 바뀌었으면 code note_changed(error.fresh = 지금 줄), 이미 없는 줄이면 code note_missing. 아무것도 쓰지 않는다.
import {askConfirm, askText, notify} from './small-notice.js';

const fail = (message, code, more) => Object.assign(new Error(message), {code, ...more});
export const versionGuard = version => version == null ? '&updated_at=is.null' : `&updated_at=eq.${encodeURIComponent(version)}`;
const KEPT = ' 입력은 남겨 뒀어요.';
export const CHANGED_TEXT = '그 사이 다른 곳에서 바뀌어 저장하지 않았어요.' + KEPT;
// 쓴 글을 담아 둘 칸이 이미 없을 때(창이 닫힘·작은 입력창)는 '남겨 뒀어요'를 빼고 말한다.
export const lostText = error => String(error?.message || error || '').replace(KEPT, '');

export async function saveIfSame({read, same, write, tries = 4}) {
  for (let turn = 0; turn < tries; turn++) {
    const fresh = await read();
    if (!fresh) throw fail('이미 없는 글이거나 권한이 없어요. 입력은 남겨 뒀어요.', 'note_missing');
    if (!same(fresh)) throw fail(CHANGED_TEXT, 'note_changed', {fresh});
    try { const row = await write(fresh); if (row) return row; }
    catch (error) { if (error?.code !== 'note_changed') throw error; }
  }
  throw fail('저장하지 못했어요. 다시 시도해 주세요.', 'save_busy');
}

// ── 칸 하나둘을 고치는 저장(이름·한 줄·메모·묶음 칸) ──
// 값 견주기: 빈 값(null·빈 글)은 같은 것으로, 묶음 값은 열쇠 순서와 상관없이, 줄바꿈 모양은 맞춰서.
const plain = v => v == null || v === '' ? '' : Array.isArray(v) ? v.map(plain) : typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, plain(v[k])])) : typeof v === 'string' ? v.replace(/\r\n?/g, '\n') : v;
export const sameValue = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
// 처음 연 값(base)에서 실제로 바뀐 칸만. 손대지 않은 칸을 옛 값으로 되쓰지 않는다.
export const changedOnly = (body, base) => Object.fromEntries(Object.entries(body).filter(([k, v]) => !sameValue(v, base?.[k])));
const SHORT = 300; // 주소에 넣어 견줄 수 있는 글 길이
const short = v => v == null || ['number', 'boolean'].includes(typeof v) || (typeof v === 'string' && v.length <= SHORT && !v.includes('\r'));
const valueGuard = (row, keys) => keys.filter(k => short(row[k])).map(k => `&${k}=${row[k] == null ? 'is.null' : 'eq.' + encodeURIComponent(row[k])}`).join('');
// saveColumns: 줄 하나(at = 그 줄의 주소, id 조건 포함)의 body 칸만 고친다. base = 고치기를 시작할 때의 줄.
//   먼저 '그 칸이 base 그대로일 때만'이라는 조건을 붙여 바로 쓴다(혼자 쓸 때는 요청이 늘지 않는다). 0줄이면 그 줄을 다시 읽어 고치려는 칸이 바뀌었는지 가린다:
//   바뀜 = note_changed(error.fresh), 없는 줄 = note_missing, 다른 칸만 바뀜 = 읽은 판에 저장.
//   check: 견줄 칸만 따로(없으면 body의 칸 모두 — 자리·크기처럼 덮어도 되는 칸을 함께 보낼 때).
//   versioned: 그 표에 updated_at이 있고 쓰는 길마다 옮긴다. 아니면 칸 값만 견준다. match(지금, 견줄 것): 견주는 법이 따로 있을 때. seen: {칸: [서버에 들어갔을 수 있는 내 앞 값]}.
export async function saveColumns({api, at, base, body, select = '*', versioned = true, check = null, guard = '', match = null, seen = null, options = {}}) {
  const keys = check || Object.keys(body).filter(k => k !== 'updated_at'), cols = select ? `&select=${select}` : '';
  const eq = match || ((f, x) => keys.every(k => sameValue(f[k], x[k])));
  const mine = f => keys.every(k => sameValue(f[k], base?.[k]) || sameValue(f[k], body[k]) || !!seen?.[k]?.some(v => sameValue(f[k], v)));
  let at0 = !!base && (versioned ? typeof base.updated_at === 'string' : keys.every(k => Object.hasOwn(base, k) && short(base[k])));
  return saveIfSame({
    read: async () => {
      if (at0) { at0 = false; return base; }
      const rows = await api(`${at}${cols}`, {singleFlight: false, ...options});
      return (Array.isArray(rows) ? rows : []).find(r => base?.id == null || r?.id === base.id) || null;
    },
    same: f => f === base || (match ? eq(f, base) || eq(f, body) : mine(f)),
    write: async f => {
      const rows = await api(`${at}${versioned ? versionGuard(f.updated_at) : ''}${valueGuard(f, keys)}${guard}${cols}`, {method: 'PATCH', prefer: 'return=representation', body, singleFlight: false, ...options});
      return (Array.isArray(rows) ? rows[0] : null) || null;
    },
  });
}
// 작은 물음으로 고르는 칸: 그사이 바뀌었으면 묻고, [내 글로 저장]이면 방금 본 그 글 위에만 저장한다(또 바뀌었으면 다시 묻는다). 아니오면 그 오류를 그대로 던진다.
export async function saveAsking(save, base, anchor, alive = () => true) {
  for (;;) {
    try { return await save(base); }
    catch (error) {
      if (!error?.fresh || !alive() || !(await askMine(typeof anchor === 'function' ? anchor() : anchor)) || !alive()) throw error;
      base = error.fresh;
    }
  }
}
// 작은 글 입력창(askText)으로 고치는 메모: save(쓴 글)가 false를 돌려주면(저장 못 함·아니오) 쓴 글을 담아 입력창을 다시 연다.
export async function askAndSave(anchor, options, save) {
  for (let value = options.value;;) {
    value = await askText(anchor, {...options, value});
    if (value === null || await save(value)) return;
  }
}
// 화면부터 바꾸고 뒤에서 저장하는 칸(교섭 건·보드 상자): 같은 줄은 차례로 보내고, 연달아 고친 내 앞 값은 '그사이 바뀜'으로 보지 않는다.
export function createRowQueue() {
  const rows = new Map();
  return function put(key, before, body, save) {
    const row = rows.get(key) || {chain: Promise.resolve(), seen: {}, waiting: 0};
    rows.set(key, row); row.waiting++;
    const note = values => { for (const k of Object.keys(body)) (row.seen[k] ||= []).push(values[k] ?? null); };
    note(before);
    const job = row.chain.then(() => { const seen = Object.fromEntries(Object.entries(row.seen).map(([k, v]) => [k, [...v]])); note(body); return save(seen); });
    row.chain = job.then(() => true, error => !!error?.fresh).then(known => { if (!--row.waiting && known && rows.get(key) === row) rows.delete(key); });
    return job;
  };
}

// 글 칸 아래 한 줄: 까닭 + [바뀐 글 보기] [내 글로 저장] (사업 보고 수정 창과 같은 말·모양).
export function paintConflict(box, {onView, onMine}) {
  const make = (text, run) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary'; b.textContent = text; b.onclick = () => run(b); return b; };
  box.replaceChildren(CHANGED_TEXT, ' ', make('바뀐 글 보기', onView), ' ', make('내 글로 저장', onMine));
}
// 큰 창에서는 같은 것을 작은 물음으로 묻는다. 아니오면 창과 쓴 글이 그대로 남는다.
export const askMine = anchor => askConfirm(anchor, {text: '그 사이 다른 곳에서 바뀌었어요. 내 글로 저장할까요?', note: '다른 곳에서 수정한 글은 내 글로 바뀌어요.', ok: '내 글로 저장', danger: true});
// [바뀐 글 보기]: 쓰던 글을 비워도 되는지 먼저 묻는다.
export const askShowNew = anchor => askConfirm(anchor, {text: '저장된 글을 다시 불러올까요?', note: '수정 중인 글은 비워집니다.', ok: '바뀐 글 보기', danger: true});

// ── [저장] 단추 상태(SAVE1, 2026-12-28 사용자 요청: 저장됐는지 단추만 보고 알게) ──
// 저장한 뒤에도 칸이 그대로 남는 [저장]은 모두 이 한 곳으로 그린다. 상태는 부르는 화면이 '지금 칸의 값'과 '서버에 있는 값'을 견주어 정한다.
//   on = 저장할 것이 있음(누를 수 있음) · busy = 저장 중 · saved = 저장됨(✓) · off = 아직 저장할 것이 없음(✓ 없음 — 빈 칸을 저장된 것으로 보지 않게)
// 글자·폭은 네 상태가 같다(모양은 ui-standard.css 'SAVE1'). 못 누를 때도 disabled가 아니라 aria-disabled라 키보드 초점을 잃지 않고 화면 읽기가 상태(title)를 읽는다.
const SAVE_WORDS = {busy: '저장 중', saved: '저장됨', off: '바뀐 것 없음'};
export const saveLook = ({changed = false, busy = false, saved = false}) => changed ? 'on' : busy ? 'busy' : saved ? 'saved' : 'off'; // 저장 중에 또 고친 것은 저장이 끝나도 켜진 채
export const saveAttrs = state => ` data-save-state="${state}"${state === 'on' ? '' : ` aria-disabled="true" title="${SAVE_WORDS[state]}"`}${state === 'busy' ? ' aria-busy="true"' : ''}`;
export function paintSave(button, state) {
  if (!button || button.dataset.saveState === state) return;
  button.dataset.saveState = state;
  const set = (name, value) => value ? button.setAttribute(name, value) : button.removeAttribute(name);
  set('aria-disabled', state !== 'on' && 'true'); set('aria-busy', state === 'busy' && 'true'); set('title', SAVE_WORDS[state]);
}
// 켜져 있지 않은 단추의 누름은 여기서 멈춘다. 다만 켜져 있을 때 누르기 시작한 것은 받는다 — 칸을 떠나며 먼저 저장이 시작돼 손을 떼기 전에 '저장 중'으로 바뀐 누름.
if (typeof document !== 'undefined') {
  let held = null;
  const saveOf = event => event.target?.closest?.('[data-save-state]');
  document.addEventListener('pointerdown', event => { const b = saveOf(event); held = b?.dataset.saveState === 'on' ? b : null; }, true);
  document.addEventListener('click', event => {
    const b = saveOf(event), mine = held; held = null;
    if (b && b.dataset.saveState !== 'on' && b !== mine) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
}
