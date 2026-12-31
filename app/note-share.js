// S71-69 SHARE-글공유 ②: 노트 [공유] 화면 쪽(계산은 note-share-model.mjs). basket-notes.js가 노트 ⋯(목록 줄·노트 화면 같은 메뉴)에서 부른다.
// - 글: 폰(좁은 화면, 기기 공유 창 있음) = 기기 공유 창 {title, text}, 폰 앱 화면(앱 0.5.38+) = 앱 다리 안드로이드 공유 창(S73-138),
//   PC·펼친 폴드·옛 폰 앱 = 복사 + '복사했어요'.
// - 공유 창 하나(V91-NM1 ②): 공용 아래 시트·PC 작은 창(choice-sheet.js — 큰 쓰기 창 [내보내기]와 같은 부품).
// - 파일(HTML·PDF): 폰 = 기기 공유 창에 파일로(못 하면 내려받기), PC = 내려받기. 폰 앱 화면의 PDF는 앱 다리(app-share.js)로 안드로이드 공유 창.
// 공유는 사용자가 누를 때만 시작한다. 파일은 이 기기 메모리에서만 만들고(서버 사본 없음), 기기 저장소에 두지 않는다.
import {createChoiceSheet} from './choice-sheet.js';
import {WIDE_QUERY} from './anchored-popup.js';
import {menusSettling} from './menu-dismiss.js';
import {copyText} from './copy-text.js';
import {notify} from './small-notice.js';
import {wideShare} from './link-share-model.mjs';
import {appShare, docMimeOf} from './app-share.js';
import {download} from './note-board-export.js';
import {NOTE_SHARE_NOTE} from './note-share-model.mjs';
import {SHARE_TITLE, SHARE_WORDS as W} from './note-share-panel-model.mjs';

const say = (text, opts = {}) => notify(text, {record: false, ...opts});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// SHR2(요청 3960): 노트 링크 [다른 앱으로 공유]를 그릴 수 있는 화면인가 — 기사 [공유](link-share.js)와 같은 길: 좁은 화면에서
// 기기 공유 창(navigator.share) 또는 폰 앱 다리 글자 공유(앱 0.5.38+). 넓은 화면(PC·펼친 폴드)은 그 길이 복사뿐이라 [링크 복사]와 겹쳐 그리지 않는다.
export function canShareLink({nav = globalThis.navigator, wide = wideShare(), app = appShare()} = {}) {
  return !wide && (typeof nav?.share === 'function' || !!app?.textKnown?.());
}

// 글 보내기. 돌려주는 값: 'shared' · 'cancel' · 'copied' · 'failed' · 'none'.
export async function shareNoteText(data, {nav = globalThis.navigator, wide = wideShare(), copy = copyText, tell = say, app = appShare()} = {}) {
  if (!data?.text) { tell(NOTE_SHARE_NOTE.noText, {error: true}); return 'none'; }
  if (!wide && typeof nav?.share === 'function') {
    try { await nav.share(data.title ? {title: data.title, text: data.text} : {text: data.text}); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancel'; }
  } else if (!wide && app?.textKnown?.()) {
    // S73-138: 폰 앱 화면(앱 0.5.38+)은 앱 다리로 안드로이드 공유 창. 옛 앱은 아래 복사.
    if (await app.text({title: data.title, text: data.text}) === 'shared') return 'shared';
  }
  const ok = await copy(data.text).catch(() => false);
  tell(ok ? NOTE_SHARE_NOTE.copied : NOTE_SHARE_NOTE.copyFail, {error: !ok});
  return ok ? 'copied' : 'failed';
}

// 파일 보내기. 돌려주는 값: 'shared' · 'cancel' · 'again'(누른 효력이 끝나 막힘 — 알림 [보내기]로 한 번 더) · 'saved'(내려받음) · 'failed'.
export async function shareNoteFile(file, {nav = globalThis.navigator, wide = wideShare(), app = appShare(), save = download, tell = say} = {}) {
  if (!file?.size) { tell(NOTE_SHARE_NOTE.failed, {error: true}); return 'failed'; }
  if (!wide) {
    if (typeof nav?.share === 'function' && nav.canShare?.({files: [file]})) {
      try { await nav.share({files: [file], title: file.name}); return 'shared'; }
      catch (e) {
        if (e?.name === 'AbortError') return 'cancel';
        if (e?.name === 'NotAllowedError') {
          tell(NOTE_SHARE_NOTE.again, {ms: 15000, actions: [{label: '보내기', run: ({close}) => { close(); void shareNoteFile(file, {nav, wide, app, save, tell}); }}]});
          return 'again';
        }
      }
    } else if (app?.known?.() && docMimeOf(file.name)) {
      const r = await app.share([{file}]);
      if (r === 'shared') return 'shared';
    }
  }
  save(file, file.name, file.type);
  tell(NOTE_SHARE_NOTE.saved);
  return 'saved';
}

// V91-NM1 ② NOTE-공유하나로(확정 시안 docs/design/approved/note-share-one.html): 노트 [공유…] 창 하나 — 보내기(글만·PDF·HTML) · 링크(스위치) · 블로그(스위치).
// 폰 = 아래에서 올라오는 창, PC = 누른 ⋯ 옆 작은 창(공용 고르기 창 choice-sheet.js, 큰 쓰기 창 [내보내기]와 같은 부품). 칸·글은 note-share-panel-model.mjs.
// - 보내기 칸(data-sheet-value)은 창을 닫은 뒤 그 일을 한다(공유 창·내려받기·고르기 창이 열린 창 밖에서 막히지 않게).
// - 링크·블로그 칸(data-ns-act)은 창을 연 채 그 일을 하고, 끝나면 같은 창을 다시 그린다(누른 칸에 초점). 하는 일은 부른 쪽(onAct)이 서버 길로 한다.
// 이 창은 아무것도 저장하지 않는다(서버 길은 note-publish.js·note-blog.js 그대로).
let sheet = null, pending = null, acting = false;
function panelHtml(v) {
  const btn = (attrs, label, cls = 'secondary') => `<button type="button" class="ns-btn ${cls}" ${attrs}>${esc(label)}</button>`;
  const sw = (act, on, label, onWord, offWord, enabled) => `<span class="ns-state">${esc(on ? onWord : offWord)}</span><button type="button" class="icon-btn ns-switch" role="switch" data-ns-act="${act}" aria-checked="${on}" aria-label="${esc(label)}"${enabled ? '' : ' disabled'}><span class="ns-knob" aria-hidden="true"></span></button>`;
  // 요청 5543번 '함께 넣기' 한 줄: 작은 이름 + 체크 칸 둘(형광펜·댓글) + 짧은 안내. 보내기 칸은 이 창 안에서만 고르고(data-ns-pick),
  // 링크 칸은 서버에 저장한다(data-ns-act="link-with-…" — 아래 링크·블로그 칸과 같은 길, 체크 모양은 서버가 답한 값으로만 바뀐다).
  const withRow = (boxes, attr, tail) => (boxes ? `<div class="ns-row ns-with" role="group" aria-label="${esc(W.withLabel)}"><span class="ns-with-label">${esc(W.withLabel)}</span>${boxes.map(c =>
    `<label class="ns-with-box${c.enabled ? '' : ' is-off'}"><input type="checkbox" ${attr(c.key)}${c.on ? ' checked' : ''}${c.enabled ? '' : ' disabled'}>${esc(c.label)}</label>`).join('')}<span class="ns-with-tail">${esc(tail)}</span></div>` : '');
  const parts = [];
  parts.push(`<section class="ns-sec" data-ns-sec="send" aria-labelledby="nsSendHead"><div class="ns-head"><h3 class="ns-name" id="nsSendHead">${esc(W.send)}</h3></div><p class="ns-note">${esc(W.sendNote)}</p><div class="ns-row ns-even">${v.send.map(([value, label]) => btn(`data-sheet-value="send:${value}" data-ns-send="${value}"`, label)).join('')}</div>${withRow(v.sendWith, k => `data-ns-pick="${k}"`, W.withSendTail)}</section>`);
  if (v.link) {
    const l = v.link;
    // SHR2: [링크 복사] | [다른 앱으로 공유] 같은 폭 두 단추. 링크가 닫혀 있으면 공유 단추는 흐림(눌러도 아무 일 없음) — 옆 [링크 열고 복사]·스위치로 먼저 연다.
    const share = l.share ? `<button type="button" class="ns-btn secondary" data-ns-act="link-share"${l.share === 'ready' ? '' : ' disabled aria-describedby="nsLinkNote"'}>${esc(W.linkShare)}</button>` : '';
    const act = (l.on ? (l.canCopy ? btn('data-ns-act="link-copy"', W.linkCopy) : '') : (l.canOn ? btn('data-ns-act="link-make"', W.linkMake) : '')) + share;
    parts.push(`<section class="ns-sec" data-ns-sec="link" aria-labelledby="nsLinkHead"><div class="ns-head"><h3 class="ns-name" id="nsLinkHead">${esc(W.link)}</h3>${sw('link-toggle', l.on, '링크 공유', W.linkOn, W.linkOff, l.on ? l.canOff : l.canOn)}</div><p class="ns-note" id="nsLinkNote">${esc(l.note)}</p>${act ? `<div class="ns-row ns-even">${act}</div>` : ''}${withRow(l.with, k => `data-ns-act="link-with-${k}"`, W.withLinkTail)}</section>`);
  }
  if (v.blog) {
    const b = v.blog;
    let body = '';
    if (b.on) {
      body = `<p class="ns-note" data-ns-blog-where>${esc([b.where, b.stale ? W.blogStale : ''].filter(Boolean).join(' · '))}</p><div class="ns-row ns-even">${b.canAgain ? btn('data-ns-act="blog-again"', W.blogAgain, 'primary') : ''}${btn('data-ns-act="blog-view"', W.blogView)}${btn('data-ns-act="blog-copy"', W.blogCopy)}</div>${b.canOff ? `<p class="ns-note">${esc(W.blogNoteOnTail)}</p>` : ''}`;
    } else if (b.canOn) {
      const pick = b.pickFirst ? '' : `<label class="ns-board"><span class="a11y-only">${esc(W.board)}</span><select data-ns-board>${b.boards.map(x => `<option value="${esc(x.id)}">${esc(W.board)}: ${esc(x.name)}</option>`).join('')}</select></label>`;
      body = `<p class="ns-note">${esc(b.note)}</p><div class="ns-row">${pick}${btn(`data-ns-act="${b.pickFirst ? 'blog-pick' : 'blog-up'}"`, W.blogUp, 'primary')}</div>`;
    } else body = `<p class="ns-note">${esc(b.note)}</p>`;
    parts.push(`<section class="ns-sec" data-ns-sec="blog" aria-labelledby="nsBlogHead"><div class="ns-head"><h3 class="ns-name" id="nsBlogHead">${esc(W.blog)}</h3>${sw(b.pickFirst && !b.on ? 'blog-pick' : 'blog-toggle', b.on, '블로그 게시', W.blogOn, W.blogOff, b.on ? b.canOff : b.canOn)}</div>${body}</section>`);
  }
  return `<div class="ns-panel" data-ns-panel>${parts.join('')}</div>`;
}
// open(trigger, {view(pick): sharePanelView 값, onSend(value, pick), onAct(act, {board}) → Promise}). 열린 창은 하나. pick = 보내기 '함께 넣기'에 고른 것.
export function openNoteSharePanel(trigger, {view, onSend, onAct} = {}) {
  if (!sheet) {
    sheet = createChoiceSheet({id: 'noteShareSheet', titleId: 'noteShareSheetTitle', historyKey: 'kptuNoteShare',
      canOpen: () => !!pending, choices: async () => {},
      // 폰·좁은 화면 = 아래에서 올라오는 창, 넓은 화면 = 누른 ⋯ 옆 작은 창(확정 시안 ②·④).
      anchored: () => window.matchMedia(WIDE_QUERY).matches, width: 320,
      render: () => ({title: SHARE_TITLE, html: pending ? panelHtml(pending.view(pending.pick)) : ''}),
      // 보내기·블로그 고르기 창: 공용 고르기 창의 closed()(뒤로가기까지 끝나야 풀림)를 기다린 뒤에 한다 — 그 사이 뜬 확인 창·고르기 창이
      // 늦게 온 창의 뒤로가기를 '취소'로 받아 닫히지 않게(S73-138). 글만 보내기는 누른 효력이 살아 있을 때 바로(폰 기기 공유 창).
      onSelect: (kind, value) => {
        const p = pending, pick = {...p?.pick};
        if (value === 'send:text') { p?.onSend?.('text', pick); return; }
        void (async () => { await null; await sheet.closed(); p?.onSend?.(String(value).slice(5), pick); })();
      }});
    // 링크·블로그 칸: 창을 연 채 그 일. 같은 창에서 한 번에 하나.
    document.getElementById('noteShareSheet').addEventListener('click', e => {
      // 보내기 '함께 넣기' 체크 칸: 이번 보내기에만 쓰는 값(이 창이 열려 있는 동안만, 저장 없음). 누른 칩에 초점을 되돌린다.
      const chip = e.target instanceof Element ? e.target.closest('[data-ns-pick]') : null;
      if (chip && !chip.disabled && pending && !acting) {
        e.preventDefault();
        const key = chip.dataset.nsPick;
        pending.pick = {...pending.pick, [key]: !pending.pick[key]};
        if (repaint()) document.querySelector(`#noteShareSheet [data-ns-pick="${key}"]`)?.focus({preventScroll: true});
        return;
      }
      const b = e.target instanceof Element ? e.target.closest('[data-ns-act]') : null;
      if (!b || b.disabled || !pending || acting) return;
      e.preventDefault();
      const act = b.dataset.nsAct, board = document.querySelector('#noteShareSheet [data-ns-board]')?.value || '';
      // 꺼진 블로그 스위치를 켜는 것 = [게시](고른 게시판), 켜진 것을 끄는 것 = 내리기. 링크 스위치도 같다.
      const real = act === 'link-toggle' ? (b.getAttribute('aria-checked') === 'true' ? 'link-off' : 'link-make')
        : act === 'blog-toggle' ? (b.getAttribute('aria-checked') === 'true' ? 'blog-off' : 'blog-up') : act;
      // 블로그 고르기 창(블로그 이름·새 게시판)은 이 창을 닫은 뒤에 연다(창 둘이 겹치지 않게, 위 보내기와 같은 까닭).
      if (real === 'blog-pick') { const p = pending; void sheet.close(); void (async () => { await sheet.closed(); p?.onAct?.('blog-pick', {anchor: p.trigger}); })(); return; }
      acting = true;
      document.querySelectorAll('#noteShareSheet [data-ns-act]').forEach(x => x.setAttribute('aria-disabled', 'true'));
      Promise.resolve(pending.onAct?.(real, {board, anchor: b})).catch(() => {}).finally(() => {
        acting = false;
        if (!repaint()) return;
        (document.querySelector(`#noteShareSheet [data-ns-act="${act}"]`) || document.querySelector(`#noteShareSheet [data-ns-act="${act === 'link-make' ? 'link-copy' : act}"]`))?.focus({preventScroll: true});
      });
    });
  }
  pending = {view, onSend, onAct, trigger, pick: {highlights: false, comments: false}};
  // ⋯ 메뉴 항목은 그 메뉴 겹의 뒤로가기(popstate)를 받은 바로 그 자리(같은 사건의 microtask)에서 불린다. 거기서 바로 열면 고르기 창이
  // 기록 칸을 넣은 뒤 같은 popstate를 늦게 받아 '내 칸이 아닌 뒤로가기'로 보고 곧장 닫힌다. 그래서 메뉴 닫기가 끝나고(menu-dismiss.js),
  // 그 사건 처리가 다 끝난 다음 차례(setTimeout 0)에 연다.
  return Promise.resolve(menusSettling()).then(() => new Promise(r => setTimeout(r, 0))).then(() => (pending ? sheet.open('share', trigger) : undefined));
}
// 열린 창의 칸만 다시 그린다(창 자리·크기·제목은 그대로 — 공용 창의 render()는 누른 단추 자리를 다시 재서, 메뉴가 닫혀 사라진 ⋯ 기준으로 창이 옮겨 갔다).
function repaint() {
  const box = document.querySelector('#noteShareSheet[open] [data-sheet-content]');
  if (!pending || !box) return false;
  box.innerHTML = panelHtml(pending.view(pending.pick));
  return true;
}
// 목록을 다시 읽어 상태가 바뀐 뒤 부른다(열린 창이 있을 때만).
export function repaintNoteSharePanel() { repaint(); }
