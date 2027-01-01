// APP-공유노트할일(요청함 11/02 00:22): 폰 공유 창 '웹2 노트'·'웹2 할 일'로 받은 것을 넣는 작은 창 하나(basket-share.js가 연다).
// 받기 길은 정리함과 같다(앱이 메모리에만 든 항목을 ./__share/<번호>/<순번>으로 흘려줌, basket-share.js receive). 들어갈 곳만 다르다.
// - 노트: 제목(첫 줄·링크 제목) · 폴더 고르기 · 한 줄 더하기 → [저장] = createNoteDoc(app_notes, 소유자 RLS) → 폴더 setNoteFolderRef →
//   창을 닫고 사진·파일은 그 노트의 뒤 줄(basket-upload.js sendNoteBehind → basket-files, 노트 첨부). 노트 화면과 같은 서버 길만 쓴다.
// - 할 일: 제목 · 기한 [오늘][내일][모레][다음주][기한 없음] · 한 줄 더하기 → [저장] = google-tasks action=create(quick-save.js) →
//   창을 닫고 파일은 그 할 일의 뒤 줄(task-files.js sendTaskFilesBehind → google-tasks action=attach). 할 일 화면과 같은 서버 길만 쓴다.
// - 식물(PLANTSHARE, 요청 4187): 사진이 있으면 아래 줄 [식물에 넣기] → 사진 화면과 같은 식물 고르는 판(photo-plant.js)이 이 창 위에 뜬다. 고르면 그때 파일을 받아
//   찍은 날 기록에 넣고 이 창은 닫힌다(노트·할 일은 만들지 않음). 안 고르고 판을 닫으면 이 창이 그대로 남는다.
// 받은 글·파일 이름은 외부 입력이라 textContent·value로만 넣는다(HTML로 넣지 않음). 기기에는 아무것도 저장하지 않는다.
// 창은 <dialog>(뒤로가기·Esc·× = 닫기, 저장 중에는 닫지 않음). 닫으면 앱에 끝났다고 알려 앱이 든 항목을 버린다.
import {noteDraft, noteBodyWithExtra, linkedNoteDoc, taskDraft, taskNotesWithExtra, folderOptions, NOTE_TITLE_MAX, TASK_TITLE_MAX, EXTRA_MAX} from './share-target-model.mjs';
import {shareSummary, skippedText} from './share-intake-model.mjs';
import {QUICK_DUES, quickDueDay, nextWeekDays, weekdayLabel, newTaskDue} from './task-due.mjs';
import {dueInText} from './when-in-text.mjs'; // 요청 4814: 공유한 글 속 날짜 = 처음 기한
import {notify} from './small-notice.js';
import {dialogLeave} from './sheet-written.js';
import {isPhotoItem, sharedPhotos, sharedPreview} from './photo-plant-share.mjs';
import {word, APP_NAME} from './brand/brand.mjs';
import {featureShown} from './my-features.js'; // OPS-생활주간운영자만(요청 4882번): [식물에 넣기]는 생활(운영자 기능 키 life)이 있는 작업공간만
import {LIFE_FEATURE} from './menu-model.mjs';

let dialog = null, leaving = null, state = null, seq = 0, layer = null;
const $ = sel => dialog.querySelector(sel);
const WORDS = {note:{title:word`${APP_NAME} 노트`, saved:'노트에 넣었어요'}, task:{title:word`${APP_NAME} 할 일`, saved:'할 일에 넣었어요'}};

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.id = 'shareTargetDialog';
  dialog.className = 'share-target-dialog';
  dialog.setAttribute('aria-labelledby', 'shareTargetTitle');
  dialog.innerHTML = `<header class="share-target-head"><h2 id="shareTargetTitle"></h2><button type="button" class="icon-btn" data-st-close aria-label="닫기">×</button></header>
<div class="share-target-body"><input type="text" data-st-title aria-label="제목" autocomplete="off">
<select data-st-folder aria-label="폴더" hidden><option value="">폴더 밖</option></select>
<div class="share-target-dues" data-st-dues role="group" aria-label="기한" hidden></div>
<div class="share-target-dues share-target-week" data-st-week role="group" aria-label="다음 주 날짜" hidden></div>
<input type="text" data-st-extra maxlength="${EXTRA_MAX}" aria-label="한 줄 더하기" placeholder="한 줄 더하기 (선택)" autocomplete="off">
<p class="share-target-what" data-st-what></p></div>
<footer class="share-target-foot"><p class="status" data-st-status role="status" aria-live="polite"></p><button type="button" class="secondary" data-st-plant hidden>식물에 넣기</button><button type="button" class="primary" data-st-save>저장</button></footer>`;
  document.body.append(dialog);
  // 고친 것이 있으면 뒤로가기·✕·바깥·Esc 모두 먼저 묻는다(요청 5553번). 받은 그대로면 묻지 않는다.
  leaving = dialogLeave(dialog, {dirty: () => !!state && typed() !== state.start, busy: () => !!state?.saving, close});
  dialog.addEventListener('cancel', e => { e.preventDefault(); leaving.leave(); });
  dialog.addEventListener('click', e => {
    if (e.target === dialog) return leaving.onBackdrop();
    if (e.target.closest('[data-st-close]')) return leaving.leave();
    const due = e.target.closest('[data-st-due]');
    if (due) return pickDue(due.dataset.stDue);
    const day = e.target.closest('[data-st-day]');
    if (day) { if (state && !state.saving) { state.due = day.dataset.stDay; state.week = false; paintDues(); } return; }
    if (e.target.closest('[data-st-plant]')) { void pickPlant(); return; }
    if (e.target.closest('[data-st-save]')) void save();
  });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('input[type="text"]')) { e.preventDefault(); void save(); }
  });
  return dialog;
}

const say = (text, error = false) => { const el = $('[data-st-status]'); el.textContent = text || ''; el.className = 'status' + (error ? ' error' : ''); };
const typed = () => JSON.stringify([$('[data-st-title]').value, $('[data-st-extra]').value, $('[data-st-folder]').value, state.due]);
function dropLayer() { const l = layer; layer = null; l?.close(); }
function close() {
  dropLayer();
  if (dialog?.open) dialog.close();
  const s = state;
  state = null;
  try { s?.release?.(); } catch { /* 앱 다리가 사라진 화면: 앱이 끝날 때 버린다. */ }
}

function button(label, attrs) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mini secondary';
  b.textContent = label;
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  return b;
}

function paintDues() {
  const box = $('[data-st-dues]'), week = $('[data-st-week]');
  const due = state?.due || '';
  const today = quickDueDay(0);
  const quick = ['0', '1', '2'].map(k => quickDueDay(k, today));
  const weekDay = !!due && !quick.includes(due);
  box.replaceChildren(...QUICK_DUES.map(([key, label]) => {
    const pressed = key === 'week' ? (!!state?.week || weekDay) : key === '' ? !due && !state?.week : !state?.week && due === quickDueDay(key, today);
    return button(key === 'week' && weekDay ? weekdayLabel(due) : label, {'data-st-due':key, 'aria-pressed':String(!!pressed)});
  }));
  week.hidden = !state?.week;
  if (state?.week) week.replaceChildren(...nextWeekDays(today).map(d => button(d.label, {'data-st-day':d.day, 'aria-pressed':String(d.day === due)})));
}

function pickDue(key) {
  if (!state || state.saving) return;
  if (key === 'week') { state.week = !state.week; paintDues(); return; }
  state.week = false;
  state.due = key === '' ? '' : quickDueDay(key);
  paintDues();
}

// 폴더 칸은 창이 열릴 때부터 제자리에 있고(목록이 오기 전·폴더가 없을 때는 '폴더 밖'만, 못 누름) 목록이 오면 안쪽만 채운다 —
// 늦게 온 폴더 칸이 끼어들며 아래 [식물에 넣기]·[저장]이 밀려, 막 누른 손가락이 빗나가던 것을 막는다(이슈 3383번).
async function paintFolders() {
  const select = $('[data-st-folder]'), run = state?.run;
  try {
    const {loadNoteFolders} = await import('./note-folder-pick.js');
    const {folders} = await loadNoteFolders();
    if (!state || state.run !== run) return;
    state.folders = folders;
    const options = folderOptions(folders).map(f => {
      const o = document.createElement('option');
      o.value = f.id;
      o.textContent = `${'  '.repeat(Math.min(f.depth, 8))}${f.name}`;
      return o;
    });
    const out = document.createElement('option');
    out.value = '';
    out.textContent = '폴더 밖';
    select.replaceChildren(out, ...options);
    select.disabled = !options.length;
  } catch { /* 못 읽음: '폴더 밖' 그대로 */ }
}

/**
 * 공유 하나를 창으로 연다. share = {target:'note'|'task', subject, text, items(넣을 파일 목록), skipped}.
 * saved(row) = 저장한 뒤 한 번({id, folder} — 넣은 곳을 보이기).
 * receive() → {out:File[], failed, large, empty} (한 번만 부른다), release() = 앱에 끝났다고 알림, isCurrent() = 같은 로그인인가.
 */
export function openShareTarget(share) {
  // 식물 고르는 판이 떠 있는데 새 공유가 오면 판부터 닫는다(뒤로가기 칸이 꼬이지 않게).
  const sheet = state?.sheet;
  if (sheet) { state.sheet = null; void sheet.close({focus:false}).then(() => openShareTarget(share)); return; }
  const {target, subject = '', text = '', items = [], skipped = {}, receive, release, isCurrent = () => true, saved = null} = share;
  ensureDialog();
  if (state) close();
  const kind = target === 'task' ? 'task' : 'note';
  const draft = kind === 'note' ? noteDraft({subject, text, files:items}) : taskDraft({subject, text, files:items});
  state = {kind, draft, items, skipped, sheet:null, receive, release, isCurrent, saved, run:++seq, saving:false, files:null, got:null, due:kind === 'task' ? newTaskDue(dueInText([draft.title, subject, text])) : '', week:false, folders:[], made:null};
  $('#shareTargetTitle').textContent = WORDS[kind].title;
  const title = $('[data-st-title]');
  title.maxLength = kind === 'note' ? NOTE_TITLE_MAX : TASK_TITLE_MAX;
  title.placeholder = kind === 'note' ? '노트 제목' : '할 일';
  title.value = draft.title;
  $('[data-st-extra]').value = '';
  const what = [shareSummary({items, text, subject}), skippedText(skipped)].filter(Boolean).join(' · ');
  $('[data-st-what]').textContent = what;
  const folder = $('[data-st-folder]');
  folder.hidden = kind !== 'note';
  folder.disabled = true;
  folder.value = '';
  state.start = typed();
  $('[data-st-dues]').hidden = kind !== 'task';
  $('[data-st-week]').hidden = true;
  if (kind === 'task') paintDues();
  $('[data-st-plant]').hidden = !items.some(isPhotoItem) || !featureShown(LIFE_FEATURE);
  const btn = $('[data-st-save]');
  btn.disabled = false;
  btn.removeAttribute('aria-busy');
  say('');
  if (!dialog.open) dialog.showModal();
  if (!layer) layer = window.KPTURouter?.layer?.open('share-target', {close: o => leaving.byLayer(o, () => { layer = null; })}) || null;
  if (kind === 'note') void paintFolders();
  title.focus({preventScroll:true});
}

// 앱이 흘려주는 파일을 한 번만 받는다(앱은 다 열리면 번호를 버린다). 받은 File은 이 창 메모리에만 있다.
async function filesOf(s) {
  if (s.files) return s.files;
  const got = s.receive ? await s.receive() : {out:[], failed:0, large:0, empty:0};
  s.got = got;
  // UX-이미있는파일알림: 받은 파일 중 같은 이름·크기가 내 작업공간에 있으면 넣기 전에 한 번 묻는다(same-file.js 공용, 다시 저장해도 다시 묻지 않음).
  let files = got.out || [];
  try { const {screenSameFiles} = await import('./same-file.js'); files = (await screenSameFiles(files, {anchor: document.querySelector('[data-st-save]')})).files; } catch {}
  s.files = files;
  return s.files;
}

// [식물에 넣기]: 고르기 전에는 파일을 받지 않는다 — 로그인이 풀려 화면이 다시 떠도 앱이 든 공유가 그대로 남아 이어진다.
// 고른 뒤 받은 파일은 이 탭 메모리에만 있다(기존 공유 길과 같은 규칙).
async function pickPlant() {
  const s = state, btn = $('[data-st-plant]');
  if (!s || s.saving || s.sheet || btn.disabled) return;
  btn.disabled = true;
  try {
    const {openPlantPick} = await import('./photo-plant.js');
    if (state !== s || s.saving) return;
    const others = s.items.filter(item => !isPhotoItem(item)).length;
    const release = s.release, take = async () => {
      const bad = (text, lost) => Object.assign(new Error(text), {lost});
      if (!s.isCurrent()) { release?.(); throw bad('로그인 계정이 바뀌어 넣지 않았어요. 다시 공유해 주세요.', true); }
      if (!(await window.KPTURuntime.session.ensure())) throw bad('로그인이 필요해요. 다시 로그인하면 이어서 넣을 수 있어요.', false);
      s.got ||= await s.receive(isPhotoItem);
      const photos = await sharedPhotos(s.got.out);
      if (!photos.length) throw bad('공유한 사진을 읽지 못했어요. 그 앱에서 다시 공유해 주세요.', true);
      const g = s.got, k = s.skipped || {};
      return {items:photos, note:[others ? `사진이 아닌 ${others}개는 넣지 않았어요` : '', skippedText({failed:g.failed, large:(k.large || 0) + g.large, empty:(k.empty || 0) + g.empty, over:k.over})].filter(Boolean).join(' · ')};
    };
    s.sheet = openPlantPick(btn, {items:sharedPreview(s.items), fileOf:item => item.file, share:{take, ms:6000, failMs:600000},
      onPick:() => { s.release = null; if (state === s) close(); }, onClose:() => { s.sheet = null; }});
  } catch { if (state === s) say('식물 목록을 열지 못했어요. 다시 눌러 주세요.', true); }
  finally { btn.disabled = false; }
}

function lostText(s) {
  const g = s.got || {};
  return skippedText({failed:g.failed, large:g.large, empty:g.empty});
}

async function saveNote(s, title, extra) {
  const [{createNoteDoc, setNoteFolderRef}, {createUploadBatch, sendNoteBehind}] = await Promise.all([import('./basket-data.js'), import('./basket-upload.js')]);
  const files = await filesOf(s);
  if (!s.isCurrent()) throw new Error('로그인 계정이 바뀌어 넣지 않았어요. 다시 공유해 주세요.');
  const notes = [];
  if (!s.made) { const body = noteBodyWithExtra(s.draft.body, extra); s.made = await createNoteDoc({title, raw_text:body, doc:linkedNoteDoc(body)}); }
  const row = s.made;
  if (!row?.id) throw new Error('저장한 노트를 확인하지 못했어요.');
  const folderId = $('[data-st-folder]').hidden ? '' : $('[data-st-folder]').value;
  const folder = folderId ? s.folders.find(f => f.id === folderId) : null;
  if (folder) { try { await setNoteFolderRef(row, folder); s.folderId = folder.id; } catch { notes.push('폴더에는 넣지 못했어요(폴더 밖에 있어요).'); } }
  // BIZ-저장먼저닫기 2차(S59-8): 노트(글)가 저장되면 창을 닫는다. 받은 사진·파일은 그 노트의 뒤 줄에서 끝까지 올라간다(화면을 옮겨도 —
  // 끝·못 올림은 하단바 위 한 줄, 못 올린 것은 [다시 올리기]). 받은 파일은 이 탭 메모리에만 있다.
  if (files.length) {
    const batch = createUploadBatch();
    batch.entries = files.map(file => ({file, kind:'pending', label:'대기'}));
    void sendNoteBehind(row.id, batch);
    s.sending = true;
  }
  window.dispatchEvent(new CustomEvent('kptu:basket-note-created'));
  return notes;
}

async function saveTask(s, title, extra) {
  const [{createGoogleTask}, taskFiles] = await Promise.all([import('./quick-save.js'), import('./task-files.js')]);
  const files = await filesOf(s);
  if (!s.isCurrent()) throw new Error('로그인 계정이 바뀌어 넣지 않았어요. 다시 공유해 주세요.');
  const notes = [];
  if (!s.made) {
    const data = await createGoogleTask({title, notes:taskNotesWithExtra(s.draft.notes, extra), due:s.due || null});
    if (data?.ok === false || typeof data?.task?.id !== 'string' || !data.task.id) throw new Error('할 일 저장 결과를 확인하지 못했어요. 할 일 화면에서 확인해 주세요.');
    s.made = data.task;
  }
  // BIZ-저장먼저닫기 3차(S59-18): 할 일(글)이 저장되면 창을 닫는다. 받은 사진·파일은 그 할 일의 뒤 줄에서 끝까지 올라간다(화면을 옮겨도 —
  // 진행·끝·못 올림·[다시 올리기]는 하단바 위 한 줄 하나라, 그때는 위쪽 '할 일에 넣었어요' 알림을 띄우지 않는다).
  if (files.length) {
    if (await taskFiles.taskFilesAvailable()) {
      void taskFiles.sendTaskFilesBehind({task:s.made, files, count:0});
      s.sending = true;
    } else notes.push('파일은 붙이지 못했어요. 할 일 ⋯ → 파일 붙이기에서 다시 붙여 주세요.');
  }
  // TASK-넣자마자보임: 할 일 화면·홈·달력이 듣는 알림은 이것이다(전에는 듣는 할 일 목록이 없는 이름으로 알렸다). 새 줄은 createGoogleTask가 이미 넣었다.
  window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed', {detail:{source:'created', task:s.made}}));
  return notes;
}

async function save() {
  const s = state;
  if (!s || s.saving) return;
  const title = $('[data-st-title]').value.replace(/\s+/g, ' ').trim();
  const extra = $('[data-st-extra]').value;
  if (!title) { say(s.kind === 'note' ? '노트 제목을 입력해 주세요.' : '할 일을 입력해 주세요.', true); $('[data-st-title]').focus(); return; }
  const btn = $('[data-st-save]');
  s.saving = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); say('저장 중…');
  let notes;
  try {
    notes = s.kind === 'note' ? await saveNote(s, title, extra) : await saveTask(s, title, extra);
  } catch (e) {
    if (state === s) { s.saving = false; btn.disabled = false; btn.removeAttribute('aria-busy'); say(e?.message || '저장하지 못했어요.', true); }
    return;
  }
  const lost = lostText(s);
  if (state === s) { s.saving = false; close(); }
  if (s.made?.id) s.saved?.({id:s.made.id, folder:s.folderId || ''});
  // UX-알림하나로(S59-21): 사진·파일을 올리는 진행·끝은 하단바 위 한 줄 하나가 말한다(여기서 '올리는 중이에요'를 또 쓰지 않는다).
  if (s.sending && !notes.length && !lost) return;
  notify(WORDS[s.kind].saved, {note:[...notes, lost].filter(Boolean).join(' '), ms:notes.length || lost ? 12000 : 5000});
}
