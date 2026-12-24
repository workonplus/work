// JOURNAL-챙길것 → RADAR-AI없앰(2026-12-12 사용자 결정 "업무 쪽 잊지 말기 찾기 AI는 쓸모가 없어 없앤다"):
// 서버 찾기(ai-assist 챙길 것 찾기)를 부르던 길 — 홈 첫 열기 자동 찾기·잊지 말기 ↻(다시 찾기)·찾기 상태 — 은 없앴다.
// 남은 것은 이미 쌓인 후보 줄의 출처 열기(openSource) 하나와 그 줄 ⋯ 메뉴 모양(todo-radar.css). 브라우저 기기 저장 없음.
import {holdToast as kptuHoldToast} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {requestBasketNote} from './basket-note-tasks.js';
import {openNote, openOnScreen, openTelegramSource} from './source-open.js';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('todo-radar');

const rt = window.KPTURuntime;
const toast = message => { const box = document.querySelector('#toast'); if (!box) return; box.textContent = message; kptuHoldToast(box); };

export function openSource(c) {
  if (c.source_kind === 'basket') { requestBasketNote(c.source_id, rt); void openOnScreen('basket'); return; }
  if (c.source_kind === 'note') { void openNote(c.source_id, {rt}); return; }
  // FORGET-원문열기·뒤로가기: 다른 화면으로 가는 출처는 라우터 openFrom 한 길(뒤로가기 한 번 = 누른 줄 그 자리).
  if (c.source_kind === 'work') { void window.KPTURouter?.openFrom?.('home'); return; }
  const open = async () => {
    if (c.source_kind === 'meeting') {
      await window.KPTUViewLoader?.prepare?.('meetings'); await import('./meeting-round-detail.js');
      if (!(await window.__KPTU_MEETING_ROUND_DETAIL_READY__)) throw new Error('meeting');
      await window.KPTUMeetingRoundDetail.open(c.source_id);
    } else if (c.source_kind === 'org_update' && c.organization_id) {
      await window.KPTUViewLoader.load('team'); await window.KPTUWorkplace.open(c.organization_id);
    } else if (c.source_kind === 'project_update' && c.project_id) {
      await window.KPTUAreaWindow.open({id: c.project_id}); // MTG-프로젝트합치기 ①: 사업영역 관리 창
    } else if (c.source_kind === 'telegram') {
      // FEAT-1029 ⑤: the telegram screen on that room·day with the news row open (the same opener the 조직 주요 인물 list uses).
      const opened = c.tg?.room_key ? await openTelegramSource(c.tg.room_key, c.source_day, c.source_id) : await window.KPTURouter?.openFrom?.('telegram');
      if (opened === false) throw new Error('telegram');
    }
  };
  open().catch(() => toast('출처를 열지 못했어요. 다시 시도해 주세요.'));
}
