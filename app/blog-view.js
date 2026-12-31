// BLOG ③(docs/design/blog.md 2-1절): 앱 안 [블로그] 화면(?view=blog). #blogView의 유일한 그리기 주인.
// 흐름은 한 칸씩: 게시판 목록 → (게시판) 글 목록 → (글) 미리보기·단추. 밖 블로그와 같은 순서다. 안쪽 두 단은 라우터 layer라 뒤로 가기 = 한 단 위.
// 게시판 만들기·이름 수정·순서·삭제와 글 [공개 끄기]·[게시판 옮기기]가 여기 있고, 글 게시·다시 게시는 노트 ⋯(note-blog.js)에서 한다.
// 서버 길·권한은 blog-store.js(owner RLS + 운영자 기능 blog). 이 화면은 칸을 그릴지 정할 뿐이고, 글자는 모두 textContent로만 그린다. 기기 저장 없음.
import {mountReorder} from './reorder-drag.js';
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {notify, askConfirm, askText} from './small-notice.js';
import {copyText} from './copy-text.js';
import {warmShareRead} from './share-warm.js';
import {openNote} from './source-open.js';
import {blogStore} from './blog-store.js';
import {shortDate, postUrl, blogUrl, BLOG_TITLE_MAX, BOARD_NAME_MAX} from './blog-app-model.mjs';

const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text != null) n.textContent = text; return n; };
const button = (label, attr, className = 'row-act', title = '') => { const b = el('button', className, label); b.type = 'button'; b.dataset[attr] = ''; if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; };
const store = () => blogStore(window.KPTURuntime);
let boardId = null, postId = null, loading = null, failed = false, boardLayer = null, postLayer = null;

function install() {
  if (document.getElementById('blogView')) return;
  document.getElementById('appView')?.insertAdjacentHTML('beforeend', '<section id="blogView" class="view-panel hidden" aria-label="블로그"><div class="panel bg-view"><header class="bg-top" data-bg-top></header><div data-bg-root></div></div></section>');
}
const root = () => document.querySelector('#blogView [data-bg-root]');
const top = () => document.querySelector('#blogView [data-bg-top]');
const say = (text, error = false) => notify(text, {error, record: false});
const sessionOver = e => e?.status === 401 || e?.code === 'session_required';
const why = (e, text) => sessionOver(e) ? '로그인이 끝났어요. 다시 로그인해 주세요.' : (e?.code ? e.message : text);

function closeLayers() {
  const a = postLayer, b = boardLayer;
  postLayer = null; boardLayer = null;
  a?.close?.(); b?.close?.();
}
function openBoard(id) {
  boardId = id; postId = null;
  boardLayer ||= window.KPTURouter?.layer?.open('blog-board', {close: () => { boardLayer = null; postLayer = null; boardId = null; postId = null; paint(); }, reopen: () => openBoard(id)}) || null;
  paint();
}
function openPost(id) {
  postId = id;
  postLayer ||= window.KPTURouter?.layer?.open('blog-post', {close: () => { postLayer = null; postId = null; paint(); }, reopen: () => openPost(id)}) || null;
  paint();
}
// 한 단 위로(화면의 ‹ 단추). layer가 있으면 라우터에 닫게 해 기록(뒤로 가기 칸)을 같이 거둔다.
function up() {
  if (postId) { if (postLayer) postLayer.close(); else { postId = null; paint(); } return; }
  if (boardId) { if (boardLayer) boardLayer.close(); else { boardId = null; paint(); } }
}

function paintTop(s) {
  const bar = top();
  if (!bar) return;
  bar.replaceChildren();
  const blog = s.blog;
  const name = el('b', 'bg-name', blog && s.blog.enabled ? blog.title : '블로그');
  bar.append(name);
  if (blog && blog.enabled) {
    const acts = el('span', 'bg-top-acts');
    acts.append(button('주소 복사', 'bgCopyBlog'), button('밖에서 열기', 'bgOpenBlog'), button('⋯', 'bgMore', 'row-act', '블로그 설정'));
    bar.append(acts);
  }
}
function paintOff(s) {
  const box = el('div', 'bg-off');
  box.append(el('p', 'bg-lead', '블로그가 꺼져 있어요.'));
  box.append(el('p', 'bg-sub', '켜면 노트에서 쓴 글을 게시판별로 올려 blog.bokdoong.com에서 누구나 볼 수 있어요.'));
  const label = el('label', 'bg-field', '블로그 이름');
  const input = el('input'); input.maxLength = BLOG_TITLE_MAX; input.value = s.blog?.title || '내 블로그'; input.dataset.bgTitle = ''; input.autocomplete = 'off';
  label.append(input);
  box.append(label, button('켜기', 'bgEnable', 'primary'));
  root().replaceChildren(box);
}
function paintBoards(s) {
  const wrap = el('div', 'bg-boards'); if (!s.ready) { root().innerHTML = waitHtml(); return; } // 다 읽은 뒤에만 그린다
  const list = el('ul', 'bg-list'); list.dataset.reorderList = 'boards';
  const rows = store().counts();
  rows.forEach((b, i) => {
    const li = el('li', 'bg-item'); li.dataset.reorderId = b.id;
    const grip = el('button', 'bg-grip', '⠿'); grip.type = 'button'; grip.dataset.reorderHandle = ''; grip.setAttribute('aria-label', `${b.name} 옮기기 (끌거나 Alt+위·아래 화살표)`);
    const open = el('button', 'bg-row'); open.type = 'button'; open.dataset.bgBoard = b.id;
    open.append(el('span', 'bg-name', b.name), el('span', 'bg-m', String(b.count)));
    const acts = el('span', 'bg-acts');
    const ren = button('이름 바꾸기', 'bgRename'), del = button('삭제', 'bgDelete', 'row-act row-act-danger');
    ren.dataset.id = b.id; del.dataset.id = b.id;
    acts.append(ren, del);
    li.append(grip, open, acts);
    list.append(li);
  });
  if (!rows.length) wrap.append(emptyHtmlEl('게시판이 없어요. 아래에서 만들어 주세요.'));
  else wrap.append(list);
  wrap.append(button('+ 게시판', 'bgAddBoard', 'row-act bg-add'));
  root().replaceChildren(wrap);
}
function emptyHtmlEl(text) { const d = el('div'); d.innerHTML = emptyHtml(text); return d.firstElementChild || el('p', 'bg-none', text); }
function paintPosts(s) {
  const board = s.boards.find(b => b.id === boardId);
  if (!board) { boardId = null; paintBoards(s); return; }
  const wrap = el('div', 'bg-posts');
  const back = button('‹ 게시판', 'bgUp1', 'row-act bg-back'); wrap.append(back, el('h2', 'bg-h', board.name));
  const posts = store().postsOf(board.id);
  if (!posts.length) wrap.append(emptyHtmlEl('올린 글이 없어요. 노트 ⋯에서 [블로그에 게시]를 눌러 보세요.'));
  else {
    const list = el('ul', 'bg-list');
    for (const p of posts) {
      const li = el('li', 'bg-item'), b = el('button', 'bg-row'); b.type = 'button'; b.dataset.bgPost = p.id;
      b.append(el('span', 'bg-name', p.title || '제목 없음'), el('span', 'bg-m', shortDate(p.republishedAt || p.publishedAt)));
      li.append(b); list.append(li);
    }
    wrap.append(list);
  }
  root().replaceChildren(wrap);
}
function paintPost(s) {
  const post = s.posts.find(p => p.id === postId && p.live);
  if (!post) { postId = null; paintPosts(s); return; }
  const board = s.boards.find(b => b.id === post.boardId);
  const wrap = el('div', 'bg-post');
  wrap.append(button('‹ ' + (board?.name || '게시판'), 'bgUp1', 'row-act bg-back'), el('h2', 'bg-h', post.title || '제목 없음'));
  wrap.append(el('p', 'bg-meta', [shortDate(post.publishedAt) + ' 올림', post.republishedAt ? shortDate(post.republishedAt) + ' 수정' : '', board?.name || ''].filter(Boolean).join(' · ')));
  const link = el('p', 'bg-link', postUrl(post.key) || ''); wrap.append(link);
  const acts = el('div', 'bg-post-acts');
  acts.append(button('공개 주소 복사', 'bgCopyPost', 'secondary'), button('밖에서 열기', 'bgOpenPost', 'secondary'), button('노트 열기', 'bgOpenNote', 'secondary'),
    button('게시판 옮기기', 'bgMovePost', 'secondary'), button('공개 끄기', 'bgOff', 'secondary row-act-danger'));
  wrap.append(acts, el('p', 'bg-sub', '글을 수정하려면 노트를 수정한 뒤 노트 ⋯의 [다시 게시]를 눌러 주세요. 공개 글은 올린 순간의 내용이에요.'));
  root().replaceChildren(wrap);
}
function paint() {
  const host = root();
  if (!host) return;
  const s = store().get();
  if (failed) { top()?.replaceChildren(); host.innerHTML = failHtml({retry: 'data-bg-retry'}); return; }
  if (!s.ready) { host.innerHTML = waitHtml(); return; }
  if (!s.allowed) { top()?.replaceChildren(); host.replaceChildren(emptyHtmlEl('이 계정에서는 쓸 수 없는 기능이에요.')); return; }
  paintTop(s);
  if (!s.blog || !s.blog.enabled) { paintOff(s); return; }
  if (postId) paintPost(s); else if (boardId) paintPosts(s); else paintBoards(s);
}
function load() {
  if (loading) return loading;
  failed = false;
  loading = store().load().catch(() => { failed = true; }).finally(() => { loading = null; paint(); });
  paint();
  return loading;
}
async function run(task, errorText) {
  try { await task(); } catch (e) { say(why(e, errorText), true); }
  paint();
}

async function onClick(event) {
  const t = event.target.closest('button'); if (!t) return;
  const d = t.dataset, s = store();
  if ('bgRetry' in d) { void load(); return; }
  if ('bgEnable' in d) { const v = document.querySelector('#blogView [data-bg-title]')?.value; await run(() => s.enable(v), '블로그를 켜지 못했어요.'); return; }
  if ('bgCopyBlog' in d) { const ok = await copyText(blogUrl()); say(ok ? '블로그 주소를 복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', !ok); return; }
  if ('bgOpenBlog' in d) { window.open(blogUrl(), '_blank', 'noopener,noreferrer'); return; }
  if ('bgMore' in d) { await settings(t); return; }
  if ('bgBoard' in d) { openBoard(d.bgBoard); return; }
  if ('bgUp1' in d) { up(); return; }
  if ('bgPost' in d) { openPost(d.bgPost); return; }
  if ('bgAddBoard' in d) {
    const name = await askText(t, {text: '새 게시판 이름', placeholder: '예: 메모', ok: '만들기', max: BOARD_NAME_MAX});
    if (name != null) await run(() => s.addBoard(name), '게시판을 만들지 못했어요.');
    return;
  }
  if ('bgRename' in d) {
    const cur = s.get().boards.find(b => b.id === d.id);
    const name = await askText(t, {text: '게시판 이름', value: cur?.name || '', ok: '수정', max: BOARD_NAME_MAX});
    if (name != null) await run(() => s.renameBoard(d.id, name), '이름을 수정하지 못했어요.');
    return;
  }
  if ('bgDelete' in d) {
    const board = s.get().boards.find(b => b.id === d.id);
    if (s.get().posts.some(p => p.boardId === d.id)) { say('글이 남아 있어요. 글을 내리거나 다른 게시판으로 옮긴 뒤 삭제할 수 있어요.', true); return; }
    if (!await askConfirm(t, {text: `게시판 '${board?.name || ''}'을 삭제할까요?`, ok: '삭제', danger: true})) return;
    await run(() => s.deleteBoard(d.id), '게시판을 삭제하지 못했어요.');
    return;
  }
  const post = s.get().posts.find(p => p.id === postId);
  if ('bgCopyPost' in d && post) { warmShareRead(); const ok = await copyText(postUrl(post.key) || ''); say(ok ? '공개 주소를 복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', !ok); return; }
  if ('bgOpenPost' in d && post) { window.open(postUrl(post.key), '_blank', 'noopener,noreferrer'); return; }
  if ('bgOpenNote' in d && post) { void openNote(post.noteId); return; }
  if ('bgMovePost' in d && post) { await movePost(post, t); return; }
  if ('bgOff' in d && post) {
    if (!await askConfirm(t, {text: '공개를 끌까요?', note: '블로그에서 이 글이 사라지고 주소도 열리지 않아요. 노트는 그대로예요.', ok: '공개 끄기', danger: true})) return;
    await run(async () => { await s.unpublish(post); say('공개를 껐어요'); closeLayers(); boardId = null; postId = null; }, '공개를 끄지 못했어요. 다시 시도해 주세요.');
  }
}
async function movePost(post, anchor) {
  const {openFormModal} = await import('./small-form-modal.js');
  const boards = store().get().boards.filter(b => b.id !== post.boardId);
  if (!boards.length) { say('옮길 다른 게시판이 없어요. 먼저 게시판을 만들어 주세요.', true); return; }
  const esc = x => String(x).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const modal = openFormModal({id: 'blogMoveModal', title: '게시판 옮기기', okLabel: '옮기기', trigger: anchor,
    fill(body) { body.innerHTML = `<fieldset class="bg-pick-boards"><legend>게시판</legend>${boards.map((b, i) => `<label class="bg-pick-row"><input type="radio" name="bgMove" value="${esc(b.id)}"${i === 0 ? ' checked' : ''}><span>${esc(b.name)}</span></label>`).join('')}</fieldset>`; return 'input[name="bgMove"]:checked'; },
    async onSubmit() {
      const to = modal.body.querySelector('input[name="bgMove"]:checked')?.value;
      if (!to) return '게시판을 선택해 주세요.';
      try { await store().moveFor(post, to); } catch (e) { return why(e, '옮기지 못했어요. 다시 시도해 주세요.'); }
      closeLayers(); boardId = null; postId = null; paint();
      say('옮겼어요');
      return true;
    }});
}
async function settings(anchor) {
  const {openFormModal} = await import('./small-form-modal.js');
  const s = store(), cur = s.get().blog;
  const modal = openFormModal({id: 'blogSettingsModal', title: '블로그 설정', okLabel: '이름 바꾸기', trigger: anchor,
    foot: '블로그를 끄면 blog.bokdoong.com 주소가 모두 열리지 않아요. 글과 게시판은 남고, 다시 켜면 그대로 보여요.',
    fill(body) {
      body.innerHTML = '<label class="bg-pick-field">블로그 이름<input data-bg-newtitle maxlength="60" autocomplete="off"></label><div class="bg-set-off"><button type="button" class="secondary row-act-danger" data-bg-disable>블로그 끄기</button></div>';
      const input = body.querySelector('[data-bg-newtitle]'); input.value = cur?.title || '';
      body.querySelector('[data-bg-disable]').addEventListener('click', async () => {
        if (!await askConfirm(body.querySelector('[data-bg-disable]'), {text: '블로그를 끌까요?', note: '주소가 모두 열리지 않아요. 글은 남아 있어요.', ok: '블로그 끄기', danger: true})) return;
        try { await s.disable(); closeLayers(); boardId = null; postId = null; modal.close(); say('블로그를 껐어요'); paint(); } catch (e) { say(why(e, '블로그를 끄지 못했어요.'), true); }
      });
      return '[data-bg-newtitle]';
    },
    async onSubmit() {
      try { await s.rename(modal.body.querySelector('[data-bg-newtitle]')?.value || ''); } catch (e) { return why(e, '이름을 수정하지 못했어요.'); }
      paint();
      return true;
    }});
}

install();
document.querySelector('#blogView')?.addEventListener('click', event => { void onClick(event); });
// 게시판 순서: 끌기(PC 손잡이 ⠿ · 폰 꾹 눌러 끌기)와 Alt+↑↓. 서버 저장은 store.moveBoardTo.
if (root()) mountReorder(root(), {altStep: true, scroller: () => document.querySelector('#blogView'),
  onDrop: ({id, index}) => { void run(() => store().moveBoardTo(id, index), '순서를 옮기지 못했어요.'); },
  onStep: (id, dir) => { void run(() => store().moveBoard(id, dir), '순서를 옮기지 못했어요.'); }});
window.KPTURouter?.on?.('blog', () => { boardId = null; postId = null; void load(); });
window.addEventListener('kptu:session-changed', () => { boardId = null; postId = null; failed = false; });
void load();
