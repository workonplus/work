// BLOG ③(docs/design/blog.md 2-2·2-3·2-4절) → V91-NM1 ②: 노트 [공유…] 창의 블로그 칸(올리기·노트 반영·내리기). 운영자 기능 키 blog가 있는
// 계정에만 칸이 있다(빼기 — 서버 정책이 같은 키로 거절). 서버 길·사본 만들기는 blog-store.js 한 곳. 여기는 고르기 창과 한 줄 알림만 맡는다.
// 링크 게시(note-publish.js)와는 따로 켠다.
import {blogStore} from './blog-store.js';
import {cleanName, postUrl} from './blog-app-model.mjs';
import {photoProgress, photoMissText} from './note-publish-model.mjs';
import {copyText} from './copy-text.js';
import {warmShareRead} from './share-warm.js';

const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const sessionOver = e => e?.status === 401 || e?.code === 'session_required';

export function createNoteBlog({rt = window.KPTURuntime} = {}) {
  const store = blogStore(rt);
  const load = () => store.load().catch(() => null);
  // 공유 창이 그릴 값(note-share-panel-model.mjs sharePanelView의 blog).
  const panelState = (note, {locked = false} = {}) => ({available: store.available(), post: store.postFor(note.id), locked, enabled: store.enabled(), boards: store.get().boards, note});
  const isLive = noteId => !!store.postFor(noteId)?.live;
  const url = noteId => postUrl(store.postFor(noteId)?.key);

  // 고르기 창: 게시판 라디오 + 새 게시판 한 줄(+ 블로그가 꺼져 있으면 이름 한 줄). 올리는 일은 store.publish가 한다.
  async function pick(note, trigger, onProgress = null) {
    const {openFormModal} = await import('./small-form-modal.js');
    let result = null;
    await new Promise(resolve => {
      const boards = store.get().boards, off = !store.enabled();
      const modal = openFormModal({
        id: 'blogPublishModal', title: '블로그에 게시', okLabel: '게시', trigger,
        foot: '지금 글이 그대로 공개돼요. 사진은 위치 정보를 빼고 올려요. 첨부 파일은 공개되지 않아요.',
        fill(body) {
          body.innerHTML = `${off ? `<p class="bg-pick-off">블로그가 꺼져 있어요. 올리면서 같이 켜요.</p><label class="bg-pick-field">블로그 이름<input data-bg-title maxlength="60" value="내 블로그" autocomplete="off"></label>` : ''}`
            + (boards.length ? `<fieldset class="bg-pick-boards"><legend>게시판</legend>${boards.map((b, i) => `<label class="bg-pick-row"><input type="radio" name="bgBoard" value="${esc(b.id)}"${i === 0 ? ' checked' : ''}><span>${esc(b.name)}</span></label>`).join('')}</fieldset>` : '')
            + `<label class="bg-pick-field">${boards.length ? '+ 새 게시판' : '게시판 이름'}<input data-bg-newboard maxlength="40" autocomplete="off" placeholder="${boards.length ? '새로 만들어 게시' : '예: 메모'}"></label>`;
          return boards.length ? 'input[name="bgBoard"]:checked' : '[data-bg-newboard]';
        },
        async onSubmit() {
          const root = modal.body, newName = cleanName(root.querySelector('[data-bg-newboard]')?.value || '');
          const typed = root.querySelector('[data-bg-newboard]')?.value.trim();
          if (typed && !newName) return '게시판 이름은 1~40자로 적어 주세요.';
          try {
            if (!store.enabled()) await store.enable(root.querySelector('[data-bg-title]')?.value || '');
            const boardId = newName ? await store.addBoard(newName) : root.querySelector('input[name="bgBoard"]:checked')?.value;
            if (!boardId) return '게시판을 선택하거나 새 이름을 적어 주세요.';
            result = await store.publish(note, boardId, {onProgress});
            return true;
          } catch (e) { return sessionOver(e) ? '로그인이 끝났어요. 다시 로그인해 주세요.' : (e?.code ? e.message : '올리지 못했어요. 다시 시도해 주세요.'); }
        }
      });
      const done = new MutationObserver(() => { if (!document.getElementById('blogPublishModal')) { done.disconnect(); resolve(); } });
      done.observe(document.body, {childList: true});
    });
    return result;
  }

  // kind: make(고르기 창 — 블로그가 꺼졌거나 게시판이 없을 때) | up(고른 게시판에 바로) | again(노트 반영) | off(내리기).
  // 공유 창의 스위치·단추가 이미 그 일을 분명히 고른 것이라 따로 묻지 않는다(창 안 글이 무슨 일이 생기는지 말한다). ui = {notify, anchor, board}. 성공하면 true.
  async function act(kind, note, {notify, anchor, board = ''}) {
    const fail = (e, text) => notify(sessionOver(e) ? '로그인이 끝났어요. 다시 로그인해 주세요.' : (e?.code ? e.message : text), {error: true, record: false});
    // BLP2: 새로 올릴 사진이 많으면 알림 줄에 '사진 올리는 중 n/전체'(끝 알림이 그 자리를 이어받는다).
    const progress = photoProgress(notify), onProgress = (d, t) => progress.step(d, t);
    try {
      if (kind === 'make' || kind === 'up') {
        const done = kind === 'make' ? await pick(note, anchor, onProgress) : await store.publish(note, board, {onProgress});
        if (!done) { progress.close(); return false; }
        warmShareRead({rt});
        const copied = await copyText(postUrl(done.post?.key) || '').catch(() => false);
        notify(`블로그에 올렸어요${copied ? ' · 주소를 복사했어요' : ''}${done.failed ? ` · ${photoMissText(done)}` : ''}`, {record: false});
        return true;
      }
      if (kind === 'again') {
        const done = await store.republish(note, {onProgress});
        notify(`지금 노트로 바꿨어요${done.failed ? ` · ${photoMissText(done)}` : ''}`, {record: false});
        return true;
      }
      await store.unpublish(note.id);
      notify('블로그에서 내렸어요', {record: false});
      return true;
    } catch (e) {
      progress.close();
      fail(e, kind === 'again' ? '바꾸지 못했어요. 다시 시도해 주세요.' : kind === 'off' ? '내리지 못했어요. 다시 시도해 주세요.' : '올리지 못했어요. 다시 시도해 주세요.');
      return false;
    }
  }
  return {load, panelState, isLive, url, act, available: () => store.available()};
}
