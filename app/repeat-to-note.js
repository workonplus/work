// 습관의 그날 기록 하나 → 새 노트 한 장([노트로], HAB-보기 C①). home-repeat.js에서 그대로 떼어 냄(동작 같음) — 누를 때만 불러온다.
// 못 만들면 던진다(알림은 부르는 곳). leave(): 노트를 열기 전에 습관 창을 닫는다.
import {noteDraft} from './repeat-day-model.mjs';
import {createNoteDoc} from './basket-data.js';
import {notify} from './small-notice.js';

export async function dayToNote({t, day, check, entries, rt, leave}) {
  const draft = noteDraft(t, day, check, entries); if (!draft) return;
  const row = await createNoteDoc({title: draft.title, raw_text: draft.text, day}, rt);
  const open = async () => { const {openNote} = await import('./source-open.js'); leave(); await openNote(row.id, {rt}); };
  notify(`노트 '${draft.title}'를 만들었어요.`, {actions: row?.id ? [{label: '열기', run: ({close}) => { close(); void open(); }}] : []});
}
