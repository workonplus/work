// DIARY-대표사진(2026-12-27 사용자 요청): 하루 기록 그날 사진을 꾹 누르거나(PC 우클릭·Shift+F10) 그 날의 대표 사진으로 정한다 → 위 달력 칸·목록 줄 그림이 그 사진이 된다.
// 고르는 규칙은 diaryCover(diary-data.js) 한 곳, 저장은 하루 기록 행의 기존 metadata.cover_photo(setDiaryCover) — DB 변경·기기 저장 없음.
// 글이 없는 날은 그 날 하루 기록을 만들어 적고, 대표 사진을 빼면 그것만 든 기록은 함께 없앤다.
// 누르는 즉시 달력에 보이고 서버 쓰기는 quick-act.js 줄로 뒤에서(같은 날은 차례대로·마지막 뜻만, 실패하면 되돌리고 [다시 시도]).
import {coverPick} from './diary-data.js';
import {coverValue, setDiaryCover} from './diary-cover-data.js';
import {quickAct} from './quick-act.js';
import {notify} from './small-notice.js';
import {bindRowMenuInput, openRowMenu} from './row-menu.js';

// ctx: {rt, owner(), row(day), day(), item(button), paint(), saved(day, row|null)}
export function createDiaryCover(ctx) {
  const picks = new Map(); // 답을 기다리는 날의 고른 값(''=뺌). 화면은 이 값을 먼저 쓴다.
  const withPick = (day, row) => (picks.has(day) ? {...(row || {}), metadata:{...(row?.metadata || {}), cover_photo:picks.get(day)}} : row);
  function choose(day, value) {
    const scope = ctx.owner(), before = coverPick(withPick(day, ctx.row(day)));
    if (before === value) return;
    const show = v => () => { if (scope !== ctx.owner()) return; picks.set(day, v); ctx.paint(); };
    quickAct({key:'diary-cover:' + day, apply:show(value), revert:() => { if (scope !== ctx.owner()) return; picks.delete(day); ctx.paint(); }, fail:'대표 사진을 저장하지 못했어요',
      send:async opt => {
        const row = await setDiaryCover(ctx.row(day), day, value, ctx.rt);
        if (scope !== ctx.owner()) return;
        if (opt.latest()) picks.delete(day);
        ctx.saved(day, row);
      }});
    notify(value ? '대표 사진을 바꿨어요.' : '대표 사진을 뺐어요.', {label:'대표 사진 바꾸기', undo:async () => { choose(day, before); return true; }});
  }
  function open(button, at) {
    const day = ctx.day(), item = ctx.item(button); if (!day || !item) return;
    const value = coverValue(item), mine = !!value && coverPick(withPick(day, ctx.row(day))) === value;
    openRowMenu(button, {key:'diary-cover:' + (value || item.key), label:'사진', at, row:button,
      items:[mine ? {id:'uncover', label:'대표 사진 빼기'} : {id:'cover', label:'이 날 대표 사진으로', off:!value}],
      run:id => {
        if (id === 'uncover') choose(day, '');
        else if (!value) notify('폰에만 있는 사진은 대표로 정할 수 없어요.');
        else choose(day, value);
        if (button.isConnected) button.focus({preventScroll:true});
      }});
  }
  return {withPick, bind:root => bindRowMenuInput(root, {item:'.diary-grid-item', open}), reset:() => picks.clear()};
}
