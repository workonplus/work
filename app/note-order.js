// 노트 순서 끌기의 저장(노트 화면 basket-notes.js에서 떼어 낸 덩어리 — docs/rules/big-files.md). 처음 순서를 바꿀 때 받는다.
// 요청 3885(UI-바로반영): 놓는 즉시 새 순서로 보이고(알림·[되돌리기]도 곧바로) 서버 쓰기는 뒤에서 차례로(quick-places.js). 거절되면 서버에 있는 순서로 돌리고 알린다.
// 줄 = 'n:노트 id'(순서 값 metadata.order)와 's:폴더 id'(그 폴더 정렬 note_sort). 순서 쓰기는 고친 날·다른 칸을 바꾸지 않으므로 서버 답을 목록에 합치지 않는다.
// 부르는 쪽(reorderNote·stepNote)의 자리 정하기:
// NOR1: 그 폴더가 '내가 정한 순서'면 그 순서 안에서 옮기고, '수정한 날 순'이면 보이는 순서 그대로 모두 새 번호를 매긴 뒤 옮긴 자리를 넣고
// 그 폴더만 '내가 정한 순서'로 바꾼다(다른 폴더는 그대로). 제자리 놓기는 아무것도 저장하지 않는다.
import {createPlaces} from './quick-places.js';
import {setNoteOrder} from './basket-data.js';
import {setNoteFolderSort} from './note-folders-data.js';
import {noteOrderOf} from './folder-look-model.mjs';
import {notify} from './small-notice.js';

// note(id)·putNote(id, 고치기): 화면의 노트. sortOf(폴더)·putSort(폴더, 값): 화면의 폴더 정렬. tableFolder(폴더): 폴더 표에 있는 폴더인가(정렬을 서버 폴더 줄에 씀).
export function createNoteOrder({rt, scope, note, putNote, sortOf, putSort, tableFolder, render, reread, moved}) {
  const spots = createPlaces({name: 'note-order', render});
  const read = key => (key[0] === 's' ? sortOf(key.slice(2)) : noteOrderOf(note(key.slice(2))));
  const line = spots.lane(read, (key, value) => {
    if (key[0] === 's') { putSort(key.slice(2), value); return; }
    putNote(key.slice(2), n => {
      const metadata = {...(n.metadata && typeof n.metadata === 'object' ? n.metadata : {})};
      if (value === null) delete metadata.order; else metadata.order = value;
      return {...n, metadata};
    });
  });
  function place(to) {
    const owner = scope();
    const job = spots.act(line, to, async () => {
      // 노트마다 다른 줄이라 나란히 쓴다(하나씩 기다리면 놓은 직후 새로고침할 때 뒤엣것이 빠지기 쉽다). 폴더 정렬은 순서가 모두 들어간 뒤.
      const put = async ([key, value]) => {
        if (owner !== scope()) return;
        const id = key.slice(2), n = key[0] === 'n' && note(id);
        if (n) await setNoteOrder(n, value, rt); else if (key[0] === 's' && tableFolder(id)) await setNoteFolderSort(id, value, rt);
        line.places.set(key, value);
      };
      const all = [...to], bad = (await Promise.allSettled(all.filter(([key]) => key[0] === 'n').map(put))).find(r => r.status === 'rejected');
      if (bad) throw bad.reason;
      for (const one of all.filter(([key]) => key[0] === 's')) await put(one);
      return {};
    }, {fail: '순서를 저장하지 못했어요'});
    void job.then(r => { if (!r.ok && owner === scope()) reread(); }); // 그사이 다른 곳에서 바뀐 노트일 수 있다
    return job;
  }
  // changes = [{id, order}]. switchTo(선택): 그 폴더를 함께 '내가 정한 순서'로. 되돌리기는 순서와 정렬을 함께 돌린다.
  return function apply(changes, switchTo) {
    const to = new Map(changes.map(c => ['n:' + c.id, c.order]));
    if (switchTo !== undefined) to.set('s:' + switchTo, 'manual');
    const before = new Map([...to.keys()].map(key => [key, read(key)]));
    void place(to); moved(changes[0].id);
    notify('노트 순서를 바꿨어요.', {label: '노트 순서 바꾸기', undo: async () => (await place(before)).ok});
  };
}
