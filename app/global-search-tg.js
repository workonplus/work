// 전체 찾기의 '텔레그램' 묶음(요청 5557, 설계 docs/design/tg-search-d1.md 7절): 모든 방의 글·첨부 이름·문서 속 글자. 찾기 화면(global-search.js)이 텔레그램 기능이 있는 계정에서 처음 찾을 때만 불러온다.
// 찾기 사본은 Cloudflare Worker에 있고, 볼 수 있는 사람은 Worker가 로그인 열쇠로 정한다(여기서 가리는 것은 보안이 아니다). 받은 글은 이 탭 메모리에만 두고 글자로만 그린다.
import {messageUrl} from './forget-waiting-model.mjs';
import {formatSeoulTime, seoulDateKey} from './meeting-time.js';
import {openFormModal, closeFormModal} from './small-form-modal.js';
import * as lock from './feature-lock.js';

export const FIND_URL = 'https://find.bokdoong.com';
const LIMIT = 60, WAIT_MS = 6000, REST_MS = 5 * 60 * 1000, WINDOW = 'gsTgTalk';
const KIND_WORDS = {photo: '사진', video: '영상', audio: '음성', doc: '문서', other: '첨부'};
let restUntil = 0;
const rt = () => window.KPTURuntime;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/** 답 또는 {off: true}(아직 연결 전 — 주소가 없거나 준비 안 됨: 화면은 아무 말도 하지 않는다) 또는 {failed: true}. */
async function ask(path, body) {
  if (Date.now() < restUntil) return {off: true};
  let token = '';
  try { if (await rt().session.ensure()) token = rt().session.read()?.access_token || ''; } catch { /* 아래에서 실패로 */ }
  if (!token) return {failed: true};
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const res = await fetch(FIND_URL + path, {method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: stop.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'});
    const data = await res.json().catch(() => null);
    if (data?.error === 'NOT_READY') { restUntil = Date.now() + REST_MS; return {off: true}; }
    return res.ok && Array.isArray(data?.items) ? data : {failed: true, code: data?.error || ''};
  } catch { if (stop.signal.aborted) return {failed: true}; restUntil = Date.now() + REST_MS; return {off: true}; }
  finally { clearTimeout(timer); }
}
window.addEventListener('online', () => { restUntil = 0; });

const str = (v, max) => [...String(v ?? '')].slice(0, max).join('');
function rowOf(x) {
  const id = String(x?.id || ''); if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const file = str(x.file, 200), how = x.how === 'also' ? '비슷한 말' : x.how === 'typo' ? '비슷한 글자' : '';
  const row = {kind: 'tg_message', source: 'tg_message', id, title: str(x.room, 100) || '대화방', matched_in: 'body', snippet: str(x.text, 200), occurred_at: str(x.at, 40), day: null, state: null,
    marks: (Array.isArray(x.marks) ? x.marks : []).filter(m => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1]) && m[0] < m[1]),
    place_label: [str(x.who, 40), how].filter(Boolean).join(' · '), where: x.hit === 'file' ? '첨부 · ' : x.hit === 'doc' ? `${file} 안 글자 · ` : ''};
  const href = messageUrl(x.room_key, x.message);
  return href ? {...row, href} : {...row, run: () => openTalk(row)};
}
/** 찾기 → {group(묶음 또는 null), failed}. also: 앱이 이미 받아 둔 비슷한 말. */
export async function find(query, also = []) {
  const got = await ask('/find', {query, limit: LIMIT, ...(also.length ? {also: also.slice(0, 4).map(w => str(w, 40))} : {})});
  if (got.off || got.code === 'BAD_QUERY') return {group: null, failed: false};
  if (got.failed) return {group: null, failed: true};
  const items = got.items.map(rowOf).filter(Boolean);
  return {group: {kind: 'tg_message', total: items.length, capped: false, offset: 0, items, more: got.more === true}, failed: false};
}

// ---------- 앞뒤 대화 창(메시지 주소가 없는 1:1 방·작은 그룹) ----------
const dayOf = at => { const [y, m, d] = seoulDateKey(at).split('-').map(Number); return `${y}. ${m}. ${d}.`; };
export async function openTalk(row) {
  const trigger = document.activeElement;
  let items = [], older = false, newer = false, seq = 0;
  const {body, status} = openFormModal({id: WINDOW, title: row.title, ok: false, className: 'gs-talk', trigger, fill: host => { host.append(el('p', 'gs-talk-wait', '불러오는 중…')); }});
  const alive = () => body.isConnected;
  const more = (label, dir) => { const b = el('button', 'row-act gs-talk-more', label); b.type = 'button'; b.addEventListener('click', () => { b.disabled = true; void load(dir); }); return b; };
  const line = m => {
    const box = el('div', 'gs-talk-line'), head = el('div', 'gs-talk-head'), at = new Date(m.at);
    if (String(m.id) === row.id) { box.classList.add('is-found'); box.setAttribute('aria-current', 'true'); }
    head.append(el('b', '', str(m.who, 40) || '보낸 이'), ` ${formatSeoulTime(at, {hour: '2-digit', minute: '2-digit'})}`); box.append(head);
    if (m.text) box.append(el('div', 'gs-talk-text', str(m.text, 4000)));
    if (m.file_kind) {
      const name = str(m.file, 200) || KIND_WORDS[m.file_kind] || '첨부';
      if (/^[A-Za-z0-9_-]{10,200}$/.test(m.file_id || '')) { const a = el('a', 'gs-talk-file', name); a.href = `https://drive.google.com/file/d/${m.file_id}/view`; a.target = '_blank'; a.rel = 'noopener noreferrer'; box.append(a); } else box.append(el('div', 'gs-talk-file', name));
    }
    return box;
  };
  function draw() {
    const list = el('div', 'gs-talk-list'); let day = '';
    if (older) list.append(more('앞 대화 더 보기', 'older'));
    for (const m of items) { const d = dayOf(new Date(m.at)); if (d !== day) list.append(el('div', 'gs-talk-day', day = d)); list.append(line(m)); }
    if (newer) list.append(more('뒤 대화 더 보기', 'newer'));
    body.replaceChildren(list);
  }
  async function load(dir) {
    const mine = ++seq, from = dir === 'both' ? row.id : String((dir === 'older' ? items[0] : items.at(-1)).id);
    status.textContent = '';
    const got = await ask('/around', {id: from, dir});
    if (!alive() || mine !== seq) return;
    if (!Array.isArray(got.items)) {
      if (dir === 'both') { const again = el('button', 'row-act', '다시'); again.type = 'button'; again.addEventListener('click', () => { void load('both'); }); body.replaceChildren(el('p', 'gs-talk-wait', got.code === 'NOT_FOUND' ? '이 대화가 찾기 사본에 없어요.' : '대화를 불러오지 못했어요.'), ...(got.code === 'NOT_FOUND' ? [] : [again])); }
      else { draw(); status.textContent = '더 불러오지 못했어요. 다시 눌러 주세요.'; }
      return;
    }
    const scroller = body, before = scroller.scrollHeight - scroller.scrollTop, stay = scroller.scrollTop;
    if (dir === 'both') { items = got.items; older = !!got.older; newer = !!got.newer; } else if (dir === 'older') { items = [...got.items, ...items]; older = !!got.older; } else { items = [...items, ...got.items]; newer = !!got.newer; }
    draw();
    // 보던 자리를 지킨다: 앞을 더 붙이면 그만큼 내리고, 처음에는 찾은 글을 가운데에.
    if (dir === 'both') { const at = scroller.querySelector('.is-found'); if (at) scroller.scrollTop = at.offsetTop - scroller.offsetTop - (scroller.clientHeight - at.offsetHeight) / 2; }
    else scroller.scrollTop = dir === 'older' ? scroller.scrollHeight - before : stay;
  }
  const hide = () => { if (!alive()) window.removeEventListener('kptu:feature-lock-changed', hide); else if (lock.hides('telegram')) closeFormModal(WINDOW, {restoreFocus: false}); };
  window.addEventListener('kptu:feature-lock-changed', hide);
  await load('both');
}
window.addEventListener('kptu:session-changed', () => { restUntil = 0; if (!rt()?.session?.read?.()?.user?.id) closeFormModal(WINDOW, {restoreFocus: false}); });
