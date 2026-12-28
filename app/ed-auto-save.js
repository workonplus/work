// 쓰는 대로 저장(습관 근력 운동 내용): 큰 쓰기 창(ed-window.js auto)과 홈 습관 줄 아래 칸(habit-day-box.js)이 함께 쓰는 저장 차례 한 곳. 화면은 그리지 않는다.
// 멈추면(AUTO_MS) run을 부르고, 한 번에 하나씩 앞 저장이 끝난 뒤 그때의 글로 저장한다. 바뀐 것이 없으면 아무것도 쓰지 않는다. 앱을 뒤로 보내면 바로 저장한다.
//   run({value, text, last}) → {ok, message}  limit: 글자 한도(함수면 저장할 때마다)  base(): 견줄 앞 글
//   say(word, bad): 저장 상태 말(bad가 null이면 앞에 적힌 '저장 못 함' 말은 그대로)  saved(value): 저장된 글이 새 앞 글이 된다
import {isChanged, prepareSave} from './ed-window-model.mjs';
import {toPlain} from './ed-text.mjs';

const AUTO_MS = 900;
export function createAutoSave({run, limit = 0, base, say, saved}) {
  let timer = 0, line = Promise.resolve(true), editor = null, stopped = false, owed = false; // owed: 글은 그대로인데 다시 적어야 하는 것(force)을 아직 저장하지 못했다
  // 돌려줌: 저장된 글이 화면의 글과 같은가.
  function save({last = false, force = false} = {}) {
    clearTimeout(timer);
    return line = line.then(async () => {
      if (!editor) return true;
      const value = editor.getValue();
      if (force) owed = true;
      if (!owed && !isChanged(base(), value)) return true;
      const prep = prepareSave({value, limit: typeof limit === 'function' ? limit() : limit});
      if (!prep.ok) { say('', prep.message); return false; }
      say('저장 중…', null);
      let result;
      try { result = await run({value: prep.value, text: prep.text, last}); } catch (error) { result = {ok: false, message: error?.message}; }
      if (!result?.ok) { say('', result?.message || '저장하지 못했어요. 다시 눌러 주세요.'); return false; }
      owed = false; saved(value); say(result.message ?? '저장했어요', '');
      return true;
    });
  }
  const onHidden = () => { if (document.visibilityState === 'hidden') void save(); };
  document.addEventListener('visibilitychange', onHidden);
  return {
    save,
    attach(made) { editor = made; },
    get editor() { return editor; },
    changed: () => !!editor && (owed || isChanged(base(), editor.getValue())),
    touched() { if (stopped) return; clearTimeout(timer); timer = setTimeout(() => void save(), AUTO_MS); },
    // 닫은 뒤: 남은 글 저장 → 여는 곳이 하던 저장(work)과 올라가던 사진을 기다려 한 번 더 → 편집기를 치운다. 지우는 창은 사진을 기다리지 않는다.
    async finish({removed = false, work = null} = {}) {
      stopped = true; document.removeEventListener('visibilitychange', onHidden);
      const ed = editor;
      if (!ed) return {ok: true};
      let ok = true, value;
      try {
        ok = await save({last: true});
        if (work || (!removed && ed.pendingCount?.())) { await work; if (!removed && ed.pendingCount?.()) await ed.photosSettled(); ok = await save({last: true}); }
      } finally { value = ed.getValue(); editor = null; ed.destroy(); }
      return {ok, value, text: toPlain(value)};
    },
  };
}
