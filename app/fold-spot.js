// 요청 5553번: 폴드를 접거나 펴서 한 칸 ↔ 두 칸이 바뀔 때 읽던 문장을 그대로 보이게 하는 부품(저장한 글·읽을 거리·노트 읽기가 같이 쓴다).
// 원인: 한 칸에서는 화면(문서)이, 두 칸에서는 오른쪽 글 칸이 굴러간다. 굴러가는 틀이 바뀌면 앞 틀의 스크롤 값은 따라오지 않아 글 첫머리나 예전 자리로 갔다.
// 폭이 바뀐 뒤에는 이미 새 모양이라 보던 자리를 잴 수 없으므로, 스크롤이 멈출 때마다 그 높이의 글자를 적어 두었다가(read-spot.js) 새 모양에서 그 글자를 같은 높이에 둔다.
// 화면 메모리만 쓴다(서버·기기 저장 없음). 화면을 움직이는 일은 부르는 쪽이 새 모양을 다 그린 바로 그때 restore()로 한 번만 한다.
import {spotAtLine, findSpot, showSpot, viewHeight} from './read-spot.js';

const LINE = .25; // 보이는 칸 위에서 1/4 높이의 글줄을 읽던 자리로 본다

/** query: 한 칸/두 칸을 가르는 matchMedia. box(): 글 칸, text(): 그 안 본문 칸(없으면 null), key(): 지금 연 글(없으면 ''). */
export function foldSpot({query, box, text, key}) {
  let split = !!query?.matches, kept = null;
  const scroller = () => { const el = box(); return el && split && /(auto|scroll)/.test(getComputedStyle(el).overflowY) ? el : null; };
  const frame = el => { const r = el?.getBoundingClientRect(); return r ? {top: r.top, height: el.clientHeight} : {top: 0, height: viewHeight()}; };
  function keep() {
    if (split !== !!query?.matches) return; // 폭은 바뀌었는데 아직 새 모양을 그리기 전 — 앞 모양에서 적은 자리를 지킨다
    const id = key(), body = id && text();
    if (!body || !body.getClientRects().length) return;
    const at = scroller(), {top, height} = frame(at), line = top + height * LINE;
    kept = {id, spot: (body === at ? !at.scrollTop : body.getBoundingClientRect().top >= top) ? null : spotAtLine(body, line)}; // 글 첫머리가 보이면 spot 없음 = 맨 위
  }
  document.addEventListener('scrollend', e => { if (e.target === document || e.target === box()) keep(); }, {capture: true, passive: true});
  return {
    /** 새 모양(칸 붙이기·글 그리기)을 끝낸 뒤 한 번 부른다. 같은 글이 열려 있을 때만 움직인다. */
    restore() {
      split = !!query?.matches;
      const body = text(), at = scroller();
      if (!body || !kept || kept.id !== key()) return;
      if (at) window.scrollTo({top: 0, behavior: 'instant'}); // 두 칸에서는 칸이 굴러간다 — 한 칸에서 내려온 화면 스크롤이 남으면 칸이 머리 줄 위로 올라가 있다
      const {top, height} = frame(at), found = kept.spot && findSpot(body, kept.spot);
      if (found) showSpot(found, top + height * LINE, {scroller: at});
      else if (at) at.scrollTop = 0; else window.scrollTo({top: 0, behavior: 'instant'});
    },
  };
}

/** 목록(화면 하나로 굴러가는 것)용: 보던 줄을 같은 높이에. 줄 높이가 폭마다 달라 화면 스크롤 값만으로는 다른 줄이 보인다(요청 5553번 A-13).
 *  rows(): 지금 보이는 목록의 줄 요소들(목록이 아니면 빈 배열), key(줄) → 다시 그려도 같은 값. */
export function foldRows({query, rows, key}) {
  let matched = !!query?.matches, kept = null;
  function keep() {
    if (matched !== !!query?.matches) return; // 폭은 바뀌었는데 새 모양을 그리기 전
    const line = viewHeight() * LINE, row = window.scrollY > 0 && rows().find(el => el.getBoundingClientRect().bottom > line);
    kept = row ? {id: key(row), y: row.getBoundingClientRect().top} : null;
  }
  document.addEventListener('scrollend', e => { if (e.target === document) keep(); }, {capture: true, passive: true});
  return {
    /** 새 모양의 목록을 다 그린 뒤 한 번. 그 줄이 없으면(걸러짐·다른 보기) 그대로 둔다. */
    restore() {
      matched = !!query?.matches;
      const row = kept && rows().find(el => key(el) === kept.id);
      if (row) window.scrollBy({top: row.getBoundingClientRect().top - kept.y, behavior: 'instant'});
    },
  };
}
