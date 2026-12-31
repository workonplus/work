// 요청 3838 LB5(사용자 결정 2026-12-09 16:11 "주간보고 폴더 설정 ㅇㅇ 둬"): 설정 '주간 보고 폴더' 장.
// 주간 보고 한글 파일을 넣을 '내 주간 보고' 저장 폴더를 처음부터 고르고·바꾸고·비우는 자리. 칸은 LB4·S69-67과 같은 서버 칸
// (내 프로필 행 weekly_folder — weekly-save-folder.js readWeeklyFolders·saveWeeklyFolder 그대로, owner RLS). 새 칸·기기 저장 없음.
// 폴더 고르기는 공용 업무 자료 폴더 고르기 창(library-folder-pick.js openLibraryFolderPicker, choose — 맨 위 '업무 자료'는 고를 수 없음).
// 창에는 내 작업공간 폴더만 나온다(owner RLS 읽기). 다른 사람 폴더 id는 서버가 거절하고(저장 실패 한 줄), 저장된 칸이 내 폴더가 아니면 '찾을 수 없는 폴더'로 보인다.
// 비우면 다음 저장 때 지금처럼 한 번 묻는다(weekly-save-folder.js fileWeeklyReport). 이 장(host) 안은 이 모듈만 그린다.
import {groupHtml, infoRow, actionRow, noteHtml, esc} from './settings-list.mjs';
import {readWeeklyFolders, saveWeeklyFolder} from './weekly-save-folder.js';
import {loadLibraryFolders} from './library-folder-pick.js';
import {liveWeeklyFolder, folderPath, WEEKLY_FOLDER_SETTING_TEXT as T} from './weekly-save-folder-model.mjs';

/** 장 HTML. view = {status:'ok'|'error', id, folders, busy, say:{text, error}} */
export function weeklyFolderHtml(view) {
  if (!view) return '';
  const say = `<p class="sl-status${view.say?.error ? ' sl-error' : ''}" data-wfs-state role="status" aria-live="polite">${esc(view.say?.text || '')}</p>`;
  if (view.status !== 'ok') return groupHtml([infoRow({label: T.label, desc: T.readFailed}), actionRow({label: T.retry, attrs: {'data-wfs-retry': true}})]) + say;
  const folder = liveWeeklyFolder(view.id, view.folders);
  const desc = folder ? folderPath(folder, view.folders) || String(folder.name || '') : view.id ? T.gone : T.none;
  const rows = [
    infoRow({label: T.label, desc, descAttrs: {'data-wfs-path': true}}),
    actionRow({label: folder ? T.other : T.pick, attrs: {'data-wfs-pick': true}, disabled: view.busy, busy: view.busy}),
    view.id ? actionRow({label: T.clear, attrs: {'data-wfs-clear': true}, disabled: view.busy}) : '',
  ];
  return groupHtml(rows) + noteHtml(T.note) + say;
}

/** 첫 화면 요약(오른쪽 회색 글). 서버 칸이 아직 없으면 줄을 그리지 않는다. */
export function weeklyFolderSummary(view) {
  if (!view || view.status === 'pending') return {show: false};
  if (view.status !== 'ok') return {text: ''};
  const folder = liveWeeklyFolder(view.id, view.folders);
  return {text: folder ? String(folder.name || '') : view.id ? T.goneShort : T.none};
}

/** 설정 '주간 보고 폴더' 장. load()는 던지지 않는다. */
export function mountWeeklyFolderSettings(host, {rt = globalThis.window?.KPTURuntime, onSummary} = {}) {
  let view = null, loaded = null, owner = 0, sayTimer = null;
  const render = () => {
    const html = weeklyFolderHtml(view);
    if (host.innerHTML !== html) host.innerHTML = html;
    onSummary?.(weeklyFolderSummary(view));
  };
  const tell = (text, error = false) => {
    if (!view) return;
    view = {...view, say: {text, error}}; render();
    clearTimeout(sayTimer);
    if (text && !error) sayTimer = setTimeout(() => { if (view?.say?.text === text) { view = {...view, say: null}; render(); } }, 2500);
  };
  async function load() {
    const mine = ++owner;
    const [pref, got] = await Promise.all([readWeeklyFolders(rt).catch(() => ({status: 'error'})), loadLibraryFolders([], rt).catch(() => ({ready: false, folders: []}))]);
    if (mine !== owner) return;
    loaded = got?.ready ? got : null;
    if (pref.status === 'pending') view = {status: 'pending'};
    else if (pref.status !== 'ok' || !loaded) view = {status: 'error'};
    else view = {status: 'ok', id: pref.personal ?? null, folders: loaded.folders};
    render();
  }
  async function save(id) {
    if (view?.status !== 'ok' || view.busy) return;
    const mine = owner;
    view = {...view, busy: true, say: null}; render();
    const ok = await saveWeeklyFolder(id, rt, 'personal');
    if (mine !== owner || !view) return;
    view = {...view, busy: false, ...(ok ? {id} : {})}; render();
    tell(ok ? (id ? T.saved : T.cleared) : T.saveFailed, !ok);
  }
  async function pick(anchor) {
    if (view?.status !== 'ok' || !loaded) return;
    const {openLibraryFolderPicker} = await import('./library-folder-pick.js');
    openLibraryFolderPicker({anchor, folders: loaded.folders, loaded, choose: true, title: T.pickTitle, goLabel: T.pickGo,
      start: liveWeeklyFolder(view.id, loaded.folders)?.id,
      onPick: folder => { if (folder?.id) void save(folder.id); }});
  }
  host.addEventListener('click', e => {
    const t = e.target.closest?.('[data-wfs-pick],[data-wfs-clear],[data-wfs-retry]');
    if (!t || t.disabled) return;
    if (t.matches('[data-wfs-pick]')) void pick(t);
    else if (t.matches('[data-wfs-clear]')) void save(null);
    else void load();
  });
  return {load};
}
