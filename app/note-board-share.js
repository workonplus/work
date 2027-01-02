// 보드 링크 공유 — 공유 창(docs/design/board-share-security.md, 모양 docs/design/board-share-prototype.md 1절).
// 보드 ⋯ [공유]에서 연다. 화면은 사본을 만들지 않는다: 서버(share-page-media의 board_scan·board_share·board_stop)가 주인 로그인으로
// 원본을 읽어 사본을 짓고, 이 창은 기한·켤 전화번호와 메일·고른 사진·그려진 자리(숫자)만 보낸다. 기기에 아무것도 저장하지 않는다.
// 사진은 주인이 고른 것만: 지금 보드에 그려진 그림을 다시 그려(위치 정보 없음, share-photos.js) 공유 페이지 사본 사진으로 올린다.
import {openBottomSheet} from './bottom-sheet.js';
import {shareUrl} from './share-pages-model.mjs';
import {copyText} from './copy-text.js';
import {warmShareRead} from './share-warm.js';
import {createSharePhotos, shareIdOf} from './share-photos.js';
import {slotBox, slotImg} from './img-slot.js';
import {bindToggleGrid} from './photo-grid-drag.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const day = iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
export const DAY_CHOICES = Object.freeze([[7, '7일'], [30, '30일'], [0, '없음']]);

// 보드에 그려진 칸에서 자리(숫자 넷)와 사진 그림을 모은다. 원본 번호가 uuid 모양인 칸만(저장 중인 임시 칸은 뺀다).
export function collectBoard(boardEl) {
  const rects = {}, shots = new Map();
  if (!boardEl) return {rects, shots};
  for (const el of boardEl.querySelectorAll('[data-nb-card], [data-nb-text]')) {
    const id = el.dataset.nbCard || el.dataset.nbText;
    if (!UUID.test(id || '')) continue;
    rects[id] = [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
    const img = el.querySelector('img');
    if (img && (img.currentSrc || img.src)) shots.set(id, img.currentSrc || img.src);
  }
  return {rects, shots};
}

export async function openBoardShare({rt = window.KPTURuntime, boardId, name = '', snapshot = async () => null, trigger = null, toast = () => {}, fetcher = globalThis.fetch.bind(globalThis)} = {}) {
  async function call(body) {
    if (!(await rt.session.ensure())) throw new Error('다시 로그인해 주세요.');
    const token = rt.session.read()?.access_token;
    let response, data = null;
    try {
      response = await fetcher(`${rt.config.url}/functions/v1/share-page-media`, {method:'POST', headers:{apikey:rt.config.key, Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
      data = await response.json();
    } catch { throw new Error('연결하지 못했어요. 잠시 뒤 다시 해 주세요.'); }
    if (!response.ok || !data?.ok) {
      if (data?.error === 'too_big') throw new Error({boxes:'상자가 너무 많아 공유할 수 없어요(3,000개까지).', lines:'선이 너무 많아 공유할 수 없어요.', bytes:'보드가 너무 커서 공유할 수 없어요.'}[data.what] || '보드가 너무 커서 공유할 수 없어요.');
      if (data?.error === 'feature_off') throw new Error('이 계정에서는 보드 공유를 쓰지 않아요.');
      throw new Error(response.status === 404 ? '보드를 찾지 못했어요.' : '공유를 처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
    }
    return data;
  }
  // 자료를 다 받은 뒤 한 번에 그린다(RC5-01).
  const shot = await snapshot();
  const {rects, shots} = collectBoard(shot?.board || null);
  let scan = await call({action:'board_scan', board:boardId});
  const state = {days:30, reveal:new Set(), photos:new Set(), busy:false};
  const pickable = () => scan.photos.filter(id => shots.has(id));

  const html = () => {
    const found = scan.found || [], pics = pickable(), rest = (scan.photos || []).length - pics.length;
    const status = scan.shared
      ? `<p class="nbs-status" data-nbs-status>공유 중 · 본 횟수 ${Number(scan.views) || 0} · ${esc(day(scan.taken_at))} 기준</p>${scan.changed ? '<p class="nbs-changed" data-nbs-changed>공유한 뒤 바뀐 것이 있어요</p>' : ''}`
      : '<p class="nbs-status" data-nbs-status>공유 안 함</p>';
    return `<div class="nbs" data-nbs>
      <div class="bottom-sheet-head nbs-head"><h2 class="nbs-title">${esc(name || '보드')} 공유</h2></div>
      ${status}
      <div class="nbs-group" role="radiogroup" aria-label="기한"><span class="nbs-label">기한</span>${DAY_CHOICES.map(([v, t]) => `<button type="button" class="ds-chip" role="radio" data-nbs-days="${v}" aria-checked="${state.days === v}">${t}</button>`).join('')}</div>
      <p class="nbs-note">붙인 노트와 파일은 제목만 보여요.</p>
      ${found.length ? `<div class="nbs-group" data-nbs-found><span class="nbs-label nbs-wide">전화번호·메일 ${found.length}개 — 누른 것만 그대로 보여요</span>${found.map((f, i) => `<button type="button" class="ds-chip" data-nbs-reveal="${i}" aria-pressed="${state.reveal.has(f.value)}">${esc(f.value)}</button>`).join('')}</div>` : ''}
      ${pics.length || rest > 0 ? `<div class="nbs-group" data-nbs-photos><span class="nbs-label nbs-wide">사진 — 누른 것만 보여요</span>${pics.map(id => `<button type="button" class="icon-btn nbs-pic" data-nbs-photo="${esc(id)}" aria-pressed="${state.photos.has(id)}" aria-label="사진"><span data-nbs-shot="${esc(id)}"></span></button>`).join('')}${rest > 0 ? `<span class="nbs-note nbs-wide">그 밖 ${rest}장은 빈 칸으로 보여요</span>` : ''}</div>` : ''}
      <div class="btn-row nbs-actions">
        ${scan.shared ? '<button type="button" class="ghost" data-nbs-stop>공유 멈춤</button><button type="button" class="ghost" data-nbs-copy>링크 복사</button>' : ''}
        <button type="button" class="primary" data-nbs-share>${scan.shared ? '다시 공유' : '공유'}</button>
      </div>
    </div>`;
  };
  let sheet = null;
  const body = () => sheet.panel.querySelector('.bottom-sheet-body');
  // 사진 작은 그림은 공용 그림 칸(img-slot.js)으로 채운다(받는 중 회색·못 받음 표시).
  const fillShots = root => root.querySelectorAll('[data-nbs-shot]').forEach(place => { const img = document.createElement('img'); img.alt = ''; img.draggable = false; slotImg(slotBox(place), img, shots.get(place.dataset.nbsShot)); });
  const redraw = () => { body().innerHTML = html(); fillShots(body()); };
  const busy = on => { state.busy = on; sheet.panel.querySelectorAll('button').forEach(b => { b.disabled = on; }); };
  const say = async token => { warmShareRead({rt, fetcher}); try { await copyText(shareUrl(token)); toast('링크를 복사했어요'); } catch { toast('링크를 복사하지 못했어요. 다시 눌러 주세요.'); } };

  async function share() {
    let photos = {};
    const chosen = [...state.photos].filter(id => shots.has(id));
    if (chosen.length) {
      const {page_id} = await call({action:'board_share', board:boardId, prepare:true});
      const up = createSharePhotos({rt, getPageId:() => page_id, fetcher});
      let failed = 0;
      for (const id of chosen) {
        try {
          const blob = await (await fetcher(shots.get(id))).blob();
          const media = shareIdOf((await up.add(new File([blob], 'photo', {type:blob.type || 'image/jpeg'}))).src);
          if (media) photos[id] = media; else failed++;
        } catch { failed++; }
      }
      if (failed) toast(`사진 ${failed}장은 올리지 못해 빈 칸으로 보여요`);
    }
    const reveal = (scan.found || []).map(f => f.value).filter(v => state.reveal.has(v));
    const made = await call({action:'board_share', board:boardId, days:state.days, reveal, photos, rects});
    scan = await call({action:'board_scan', board:boardId});
    redraw();
    await say(made.token);
  }
  async function linkToken() {
    const q = encodeURIComponent, ws = rt.context.read()?.workspace?.id;
    const rows = await rt.api(`/rest/v1/app_share_page_links?page_id=eq.${q(scan.page_id)}&workspace_id=eq.${q(ws)}&select=token&order=created_at.asc&limit=1`, {singleFlight:false});
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error('링크를 찾지 못했어요.');
    return rows[0].token;
  }
  sheet = openBottomSheet({id:'boardShareSheet', className:'nbs-sheet', label:'보드 공유', html:html(), trigger,
    onClick:(button) => {
      if (state.busy) return;
      if (button.dataset.nbsReveal != null) { const f = (scan.found || [])[Number(button.dataset.nbsReveal)]; if (f) { const on = !state.reveal.has(f.value); state.reveal[on ? 'add' : 'delete'](f.value); button.setAttribute('aria-pressed', String(on)); } return; }
      if (button.dataset.nbsPhoto) { const pid = button.dataset.nbsPhoto, on = !state.photos.has(pid); state.photos[on ? 'add' : 'delete'](pid); button.setAttribute('aria-pressed', String(on)); return; }
      if (button.dataset.nbsDays != null) { state.days = Number(button.dataset.nbsDays); sheet.panel.querySelectorAll('[data-nbs-days]').forEach(b => b.setAttribute('aria-checked', String(b === button))); return; }
      const run = async job => { busy(true); try { await job(); } catch (e) { toast(e?.message || '처리하지 못했어요. 다시 눌러 주세요.'); } finally { if (sheet.panel.isConnected) busy(false); } };
      if (button.hasAttribute('data-nbs-share')) void run(share);
      else if (button.hasAttribute('data-nbs-copy')) void run(async () => say(await linkToken()));
      else if (button.hasAttribute('data-nbs-stop')) void run(async () => { await call({action:'board_stop', board:boardId}); scan = await call({action:'board_scan', board:boardId}); redraw(); toast('공유를 멈췄어요'); });
    }});
  fillShots(sheet.panel);
  // 사진 칸은 꾹 눌러 끌기·Shift+누르기로 여러 장 한꺼번에(사진 격자와 같은 부품). 판을 다시 그려도 바깥 상자는 그대로다.
  bindToggleGrid(body(), {keyOf: t => t.closest('[data-nbs-photo]')?.dataset.nbsPhoto ?? null, order: pickable, items: () => state.photos, enabled: () => !state.busy, apply: next => {
    state.photos = new Set(next); for (const b of body().querySelectorAll('[data-nbs-photo]')) b.setAttribute('aria-pressed', String(state.photos.has(b.dataset.nbsPhoto)));
  }});
  return sheet;
}
