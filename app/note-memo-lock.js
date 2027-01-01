// SEC-기능PIN잠금: 노트 [댓글] 모아 보기에서 '노트로 비춘 원문'(사업 보고·조직 기록·저장한 글의 직접 쓴 글)에 단 댓글의 잠금. 판정은 mirror-lock.js 한 곳.
// 그 노트의 폴더를 먼저 알아 둔 뒤 그린다(모르는 채 그리지 않는다). 못 읽은 것은 가려진 채 남는다. 잠근 폴더가 없거나 잠금을 풀었으면 아무것도 묻지 않는다.
import {askMirrors, mirrorHidden, mirrorKnown, MIRRORED, MIRROR_EVENT, notesHiddenNow} from './mirror-lock.js';

export function createMemoLock({rt, repaint}) {
  let asking = '', asked = '';
  window.addEventListener(MIRROR_EVENT, repaint);
  return {
    hidden: m => mirrorHidden(m.target_type, m.target_id),
    // 아직 폴더를 묻는 중인가(그동안 목록은 기다리는 모양). 답이 오면 repaint.
    waiting(memos) {
      if (!notesHiddenNow()) return false;
      const refs = memos.filter(m => MIRRORED.includes(m.target_type) && !mirrorKnown(m.target_type, m.target_id)).map(m => ({type: m.target_type, ref: m.target_id}));
      const key = refs.map(r => `${r.type}:${r.ref}`).sort().join();
      if (!key || asked === key) return false;
      if (asking !== key) { asking = key; void askMirrors(refs, rt).then(() => { asked = key; asking = ''; repaint(); }); }
      return true;
    },
  };
}
