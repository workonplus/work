// 홈 습관 줄의 근력 운동 칸(2026-12-28 사용자 결정, 설계 docs/design/habit-note.md '홈 칸'): 칩을 누르면 칩 줄 바로 아래에 그날 내용을 적는 칸이 열린다.
// 틀(글 자리·[했음]·[저장])은 home-repeat.js가 칸을 여는 순간 그리고, 이 파일은 그 안에 노트 편집기와 [운동 넣기]를 심고 저장 상태만 그린다.
// 읽기·쓰기·휴지통·저장 못 한 글은 큰 창과 같은 habit-note.js가 맡는다(open의 place): 여기서 돌려주는 handle은 ed-window.js auto 창의 handle과 같은 모양이다.
// 서식 단추 줄은 두지 않는다(이미 있는 서식·사진은 그대로 보이고 그대로 남는다). 칩을 처음 누를 때만 불러온다(첫 화면 용량). 기기 저장 없음.
import './enter-save.js';
import {createDocEditor, loadEditorLib} from './ed-editor.js';
import {ensureEdStyles} from './ed-window.js';
import {createAutoSave} from './ed-auto-save.js';
import {emptyDoc} from './ed-schema.mjs';
import {saveLook, paintSave} from './save-guard.mjs';

loadEditorLib().catch(() => {}); // 그날 글을 읽는 동안 편집기를 함께 받는다

// el: 칸(data-day-box). leave(): 칸 닫기(여는 곳의 일). 나머지는 habit-note.js가 쓰는 창에 주는 것 그대로.
export function openDayBox(el, leave, {label, doc, limit, placeholder, shortcuts, head, foot, photos, files, noteLinks, save, finish, kept, onClose}) {
  const at = name => el.querySelector(`[data-day-${name}]`), button = el.querySelector('[data-edw-save]');
  let closed = false, busy = false, editor = null, base = JSON.stringify(doc || emptyDoc()), layer = null;
  const auto = createAutoSave({run: args => save.run(args), limit, base: () => JSON.parse(base), saved: value => { base = JSON.stringify(value); },
    say: (word, bad) => { busy = bad === null; if (closed) return; if (bad !== null) at('status').textContent = bad; paint(); }});
  const cleared = () => { const k = kept(); return k.has && k.blank; }; // 있던 내용을 다 지웠다: [저장]·닫기 = 휴지통으로
  const paint = () => paintSave(button, saveLook({changed: auto.changed() || cleared(), busy, saved: kept().has}));
  async function press() {
    if (closed || !editor) return;
    if (editor.settling()) await editor.settle();
    if (await auto.save({last: true}) && !closed && cleared()) leave(); else if (!closed) paint();
  }
  // 편집기의 작은 상자('/' 목록·노트 연결)도 뒤로가기 한 번 = 그 상자만.
  function onBox(open) {
    if (open && !closed) layer ||= window.KPTURouter?.layer?.open('habit-day-box', {close: () => { layer = null; editor?.closeBoxes(); return true; }}) || null;
    else if (layer) { const l = layer; layer = null; l.close(); }
  }
  // 아직 저장 못 한 글이 있으면 최신화·브라우저 닫기 전에 묻는다(다른 쓰는 칸과 같은 알림 길).
  const onReload = e => { if (e.detail && auto.changed()) e.detail.otherDraft = true; }, onUnload = e => { if (auto.changed()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('kptu:before-reload', onReload); window.addEventListener('beforeunload', onUnload);
  function close() {
    if (closed) return;
    closed = true; button.removeEventListener('click', press); onBox(false);
    window.removeEventListener('kptu:before-reload', onReload); window.removeEventListener('beforeunload', onUnload);
    const work = finish?.({}) || null;
    onClose({leaving: true, done: auto.finish({work})});
  }
  const handle = {element: el, close, saveNow: () => auto.save({force: true}), get closed() { return closed; }, get editor() { return closed ? null : editor; }, get late() { return auto.editor; }, ready: null};
  button.setAttribute('aria-label', save.aria); button.addEventListener('click', press);
  handle.ready = (async () => {
    await ensureEdStyles();
    if (closed) return;
    const made = await createDocEditor({host: at('text'), value: doc, label, placeholder, shortcuts, tools: false, photos, files, noteLinks, onBox, onChange: () => { auto.touched(); paint(); }});
    if (closed) { made.destroy(); return; }
    editor = made; auto.attach(made); base = JSON.stringify(made.getValue());
    if (head) at('head').append(head);
    if (foot) at('text').after(foot);
    el.removeAttribute('aria-busy'); paint();
    // 폰·폴드(손가락)는 자판이 저절로 올라오지 않게 글 칸을 누를 때 연다. 그사이 다른 곳으로 옮긴 초점은 뺏지 않는다.
    if (matchMedia('(pointer:fine)').matches && (document.activeElement === document.body || document.activeElement?.matches('[data-repeat-chip]'))) made.focus();
  })().catch(error => { if (!closed) at('status').textContent = '글 칸을 불러오지 못했어요. 닫았다가 다시 눌러 주세요.'; throw error; });
  return handle;
}
