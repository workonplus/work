// 주간 보고 '바탕 없는 주' 첫 화면(파일 올리기 · 번호 고르기 · 내 양식 한 줄). journal.js에서 그대로 떼어 냈다(이슈 4499, CC149-K — 동작 같음).
// 주간 보고를 열 때만 받는다(journal-weekly-kit.js) — 홈 첫 화면 무게에 들지 않는다.
import {waitInlineHtml} from './wait-state.js';
import {rowMore} from './row-more.js';
// 바탕 없는 주의 [주간 보고]. 고른 한글 파일에서 '내 양식'을 읽어 서버에 저장한다(아래 open).
// WEEKLY-처음시작고르기(시안 weekly-start-choice.html ★A안, 사용자 11/17): '내 양식'도 없으면 첫 화면은 [파일 올리기] 한 줄 + 번호 4개 고르기
// (weekly-start-choice.js). 번호를 고르면 [양식 수정] 화면을 그 모양으로 열고 [저장]해야 '내 양식'이 된다. 저장한 뒤에는 '내 양식' 줄 ⋯ [다른 모양 선택]으로 다시 연다.
// weekModel: 그 주 기록 모델(weeklySummary). 백지 상자가 이미 있으면 그 주 초안 자리만 맞춘다(blankDraft — 바뀐 항목만 다시 그림).
let blankDraft = null;
// rt·start()·hwpx()는 부르는 쪽(journal.js)이 넘긴다 — 상태 주인(보는 주·한글 상자)은 그대로 journal.js다.
export function paintBlank(host, weekModel, {rt, start, hwpx}) {
  if (host.querySelector('[data-weekly-blank]')) { blankDraft?.(weekModel); return; }
  const box = document.createElement('section'); box.className = 'journal-weekly-blank'; box.dataset.weeklyBlank = '';
  box.innerHTML = '<div data-weekly-own-form-slot></div><p class="journal-muted" data-weekly-blank-note role="status" aria-live="polite"></p><div data-weekly-own-draft-slot></div><input type="file" accept=".hwp,.hwpx" hidden data-weekly-blank-file>';
  const input = box.querySelector('[data-weekly-blank-file]'), note = box.querySelector('[data-weekly-blank-note]');
  const slot = box.querySelector('[data-weekly-own-form-slot]');
  // WEEKLY-내양식자유변형 ②·③: 올린 파일은 바탕으로 열지 않고(다른 팀 양식 규칙을 쓰지 않음) 항목·표 머리 칸만 규칙으로 읽어(hwpx-form-read.mjs)
  // 확인·짝짓기 화면(weekly-own-form-edit.js, 시안 ②)을 연다. [저장]하면 '내 양식'으로 서버에 둔다(weekly-own-form-store.js, app_weekly_forms).
  // 저장된 양식이 있으면 한 줄 + [양식 수정] + ⋯, 그 아래 내 양식 그대로 그 주 초안(④-2, weekly-own-draft.js — 양식을 고치는 동안은 비움).
  // slot 한 자리의 renderer는 paintSaved 하나: 고르기 화면(내 양식 없음·다시 고르는 중) | '내 양식' 줄 | (editing 이면 편집 화면이 차지).
  const ownForm = () => Promise.all([import('./hwpx-form-read.mjs'), import('./weekly-own-form-store.js'), import('./weekly-own-form-model.mjs'), import('./weekly-own-form-edit.js'), import('./weekly-start-choice.js')]);
  // known: undefined(아직 읽는 중·못 읽음) | null(내 양식 없음) | row. choosing: 저장한 뒤 ⋯ [다른 모양 선택]으로 고르기 화면을 다시 연 동안.
  let known, loaded = false, editing = false, choosing = false, busy = false, chosen, draftModel = weekModel, draft = null, pendingFile = null, uploadedId;
  const draftSlot = box.querySelector('[data-weekly-own-draft-slot]');
  const paintDraft = () => {
    const form = !editing && known?.form?.sections?.length ? known.form : null;
    if (!form && !draft) return;
    if (draft) { draft.update({start:start(), form, model:draftModel}); return; }
    void import('./weekly-own-draft.js').then(({mountOwnDraft}) => { draft ??= mountOwnDraft(draftSlot, {rt}); paintDraft(); }).catch(error => console.warn('own draft load', error?.message || error));
  };
  blankDraft = next => { draftModel = next; paintDraft(); };
  let mods = null;
  function paintSaved() {
    paintDraft();
    if (editing || !mods || !loaded) return;
    const [, , , , start_] = mods;
    if (!known || choosing) {
      slot.replaceChildren(start_.startChoiceEl(document, {selected:chosen, busy, onPick:() => { if (!busy) input.click(); }, onStart:startWith,
        onCancel:known ? () => { choosing = false; paintSaved(); } : null}));
      return;
    }
    const wrap = document.createElement('div'); wrap.className = 'journal-weekly-blank-saved';
    const line = document.createElement('p'); line.className = 'journal-weekly-blank-line'; line.dataset.weeklyOwnFormSaved = '';
    line.textContent = `내 양식 · ${known.name} · 항목 ${known.form.sections.length}개 `;
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'secondary'; edit.textContent = '양식 수정';
    edit.addEventListener('click', () => { pendingFile = null; uploadedId = undefined; void openEditor(known.form, known.name, false); });
    line.append(edit);
    const more = rowMore(document, {label:'내 양식 다른 모양 선택', data:{weeklyOwnFormMore:''}, solo:true, items:[{text:'다른 모양 선택', data:{weeklyStartAgain:''}, onClick:() => { choosing = true; note.textContent = ''; paintSaved(); }}]});
    wrap.append(line, more); slot.replaceChildren(wrap);
  }
  // 번호 고르기 → [양식 수정] 화면을 그 모양으로(아직 저장 안 함). 직접 만들기는 빈 양식(예전 [빈 양식에서 만들기]와 같은 길).
  // 여러 개 고르면 항목을 번호 순서대로 이어 붙인 모양(startFormMany, 같은 이름 항목은 한 번).
  function startWith(keys) {
    if (busy || !mods || !keys?.length) return;
    chosen = keys;
    const [, , model] = mods, {form, name} = model.startFormMany(keys);
    // 파일에서 만든 '내 양식'을 번호 모양으로 바꾸면 원본 파일 연결(source_file_id)을 비운다. 처음 만드는 양식이면 보내지 않음(DB 기본 null).
    pendingFile = null; uploadedId = known?.id ? null : undefined;
    void openEditor(form, name, true, null);
  }
  async function openEditor(form, name, isNew, sourceName = known?.source_name ?? null, read = false) {
    const [, store, , edit] = mods ?? await ownForm();
    editing = true; choosing = false; note.textContent = ''; paintDraft();
    edit.mountOwnFormEditor(slot, {form, name, fresh:isNew, read, onCancel:() => { editing = false; pendingFile = null; uploadedId = undefined; paintSaved(); },
      onSave:async next => {
        if (known === undefined) known = (await store.readOwnForm()).row;
        // HWP-노조서식분류: 파일에서 읽은 양식이면 그 원본 한글 파일을 자료실 '노조 서식'에 한 번 올리고(hwp-drive.js saveUnionForm, 기존 library-files),
        // 그 자료 번호를 '내 양식'의 source_file_id로 둔다. 올리기가 안 돼도 양식 저장은 막지 않는다(한 번만 보내고 다시 보내지 않음).
        let sourceFileId = uploadedId, upNote = '', upCategory = '';
        if (pendingFile) {
          const file = pendingFile; pendingFile = null;
          try {
            const up = await (await import('./hwp-drive.js')).saveUnionForm(file, {}, {rt});
            if (up.kind === 'created') { sourceFileId = uploadedId = up.document.id; upCategory = up.document.category; } else { sourceFileId = null; upNote = ` 원본 파일은 업무 자료에 올리지 못했어요. ${up.message}`; }
          } catch { sourceFileId = null; upNote = ' 원본 파일은 업무 자료에 올리지 못했어요.'; }
        }
        let saved;
        try { saved = await store.saveOwnForm({known, name, sourceName, sourceFileId, form:next}); }
        catch (error) { return {ok:false, text:error?.code === 'too_big' ? store.OWN_FORM_TEXT.tooBig : store.OWN_FORM_TEXT.failed}; }
        if (saved.missing) return {ok:false, text:store.OWN_FORM_TEXT.notReady};
        if (saved.conflict) { known = saved.row; return {ok:false, text:store.OWN_FORM_TEXT.conflict}; }
        known = saved.row; loaded = true; editing = false; uploadedId = undefined; paintSaved();
        // S68-21: 원본이 들어간 실제 분류 이름(hwp-drive.js saveUnionForm 답 — WORK ON+ 기본 '서식', 사용자 화면 '노조 서식', 전에 만든 분류면 그 이름).
        note.textContent = store.OWN_FORM_TEXT.saved + (sourceFileId ? (upCategory ? ` 원본 파일은 업무 자료 '${upCategory}'에 두었어요.` : ' 원본 파일은 업무 자료에 두었어요.') : upNote);
        return {ok:true, text:''};
      }});
  }
  // 내 양식을 읽은 뒤(못 읽어도) 첫 화면을 그린다 — 읽는 동안은 비워 둬서 '내 양식'이 있는 사람에게 고르기 화면이 잠깐 비치지 않게.
  void ownForm().then(async loadedMods => {
    mods = loadedMods;
    try { const r = await mods[1].readOwnForm(); if (known === undefined) known = r.row; } catch { /* 못 읽으면 고르기 화면(저장 때 다시 읽음) */ }
    loaded = true; paintSaved();
  }).catch(() => {});
  const setBusy = on => { busy = on; for (const b of slot.querySelectorAll('[data-weekly-blank-pick],[data-weekly-start-go]')) b.disabled = on; };
  const open = async file => {
    if (!file || busy) return;
    setBusy(true); note.innerHTML = waitInlineHtml();
    try {
      const [{readHwpxForm}, store, model] = mods ?? await ownForm();
      const r = await hwpx().hwpxPackage(file);
      if (r.error) { note.textContent = r.error; return; }
      let read;
      try { read = readHwpxForm(r.pkg); } catch { note.textContent = store.OWN_FORM_TEXT.unreadable; return; }
      if (!read.form.sections.length) { note.textContent = store.OWN_FORM_TEXT.none; return; }
      pendingFile = file; uploadedId = undefined;
      await openEditor(read.form, model.formName(read.title || file.name), true, file.name, true);
    } catch { note.textContent = '파일을 열지 못했어요. 다시 선택해 주세요.'; }
    finally { setBusy(false); }
  };
  input.addEventListener('change', () => { const f = input.files?.[0]; input.value = ''; void open(f); });
  box.addEventListener('dragover', e => { if (!e.dataTransfer?.types?.includes?.('Files')) return; e.preventDefault(); box.classList.add('is-over'); });
  box.addEventListener('dragleave', () => box.classList.remove('is-over'));
  box.addEventListener('drop', e => { box.classList.remove('is-over'); const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); void open(f); });
  host.replaceChildren(box);
}
