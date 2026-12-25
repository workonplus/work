// TASK-넣자마자보임(2026-12-25 사용자 지적): 홈 할 일 칸이 다른 자리에서 바뀐 할 일을 바로 받는 길(journal.js에서 떼어 냄). 그리는 곳·값 주인은 journal.js 그대로다.
//  - 새로 넣은 할 일(task-new.mjs): 다시 읽기를 기다리지 않고 들고 있는 값에 넣는다. 홈이 안 보일 때도 넣어 두어 홈에 오면 처음부터 있다.
//  - 고친 할 일(수정 창 등, kptu:google-tasks-changed): 홈이 보이면 조용히 다시 읽는다. 바뀌기 전에 떠난 읽기에 붙지 않게 새로 묻는다(fresh).
//    홈이 처음 읽는 중에 바뀌었으면 그 답은 옛것일 수 있어, 다 읽은 뒤(loaded) 한 번 더 읽는다.
// 받는 것: value() 지금 보이는 할 일(없으면 null) · put(items) · redraw() · read({fresh}) · shown() 홈이 보이는지 · busy() 줄이 스스로 저장하는 중 · mark() 방문·사람이 같은지 견줄 값
import {onNewTask, applyNew} from './task-new.mjs';
import {dueDay} from './task-due.mjs';

export function liveTasks({rt, value, ready, put, redraw, read, shown, busy, mark}) {
  let seq = 0, again = false;
  async function refresh() {
    if (!ready()) { again = true; return; }
    const at = mark(), mine = ++seq;
    try {
      const items = await read({fresh: true});
      if (at !== mark() || mine !== seq) return;
      put(items); redraw();
    } catch { /* 보던 값을 그대로 둔다 */ }
  }
  onNewTask(e => {
    const items = value();
    if (!items || !e.owner || e.owner !== rt.session?.read?.()?.user?.id) return; // 처음 읽기가 아직이면 그 답에 새 할 일이 얹혀 온다(journal-data.js withNew)
    if (e.type === 'add' && !dueDay(e.task)) return; // 기한 없는 할 일은 홈에 없다
    const next = applyNew(items, e);
    if (next === items) return;
    put(next); if (shown()) redraw();
  });
  window.addEventListener('kptu:google-tasks-changed', e => { if (e.detail?.source !== 'created' && !busy() && shown()) void refresh(); });
  return {loaded() { if (again) { again = false; if (shown()) void refresh(); } }};
}
