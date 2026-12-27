// HOME-급한것(요청 #4510·#4696, 고른 안 docs/design/approved/home-urgent.md): 홈 맨 위 '급한 것' 한 줄의 계산 한 곳.
// 홈 하루 카드가 이미 받은 할 일(tasksPart: todo·overdue) → 한 줄 칸·펼칠 항목. 일정은 아래 '오늘 일정' 카드에만(여기 두 번 보이지 않음).
// 요청 4890번(2026-12-21 사용자 결정): 원장 '약속 지남'은 이 줄에서 빼고 잊지 말기 안 '지난 약속' 묶음으로 옮겼다(forget-promise-model.mjs).
// 순수 함수(DOM·네트워크 없음).
// 처음 그리기(RC5-01): 할 일을 받는 중이면 ready:false — 화면은 같은 높이 자리만 잡고, 다 받은 뒤 한 번에 그린다(숫자가 0→2로 바뀌는 깜박임 없음).
import {dueDay} from './task-due.mjs';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = day => Date.parse(`${day}T00:00:00Z`);

// B①: 기한이 오늘(서울 날짜 'YYYY-MM-DD')보다 며칠 앞인가. 지나지 않았거나 날짜가 아니면 0.
export function daysLate(due, today) {
  if (!DAY_RE.test(String(due || '')) || !DAY_RE.test(String(today || ''))) return 0;
  const n = Math.round((dayMs(today) - dayMs(due)) / 86400000);
  return n > 0 ? n : 0;
}
export const lateText = days => (days > 0 ? `${days}일 지남` : '');

// 한 줄 전체. 입력:
//  tasks    홈 하루 카드의 할 일 칸(dayCard().tasks): {loading, failed?, todo:[{id, text, task, open}], overdue:[…]}
//  today    서울 날짜 'YYYY-MM-DD'
// 출력: ready:false(받는 중) | {ready:true, empty, parts:[{key, label, count, text, late}], text, items}
//  parts  한 줄 앞쪽 숫자 칸(0인 칸은 없음). late:true는 경고 색(지남).
//  empty  급한 것(지남·오늘 마감)이 하나도 없음 → 화면은 줄 자체를 그리지 않는다(빈 안내문 없음).
//  items  펼칠 항목, 위에서 아래 순서: 지남(오래된 것 먼저) → 오늘 마감.
export function urgentLine({tasks, today} = {}) {
  if (!tasks || tasks.loading) return {ready: false};
  const overdue = (tasks.overdue || []).map(item => {
    const days = daysLate(dueDay(item.task), today);
    return {key: 'over', id: item.id, text: item.text, days, dayText: lateText(days), open: item.open, task: item.task};
  });
  const due = (tasks.todo || []).map(item => ({key: 'due', id: item.id, text: item.text, days: 0, dayText: '오늘', open: item.open, task: item.task}));
  const parts = [];
  if (overdue.length) parts.push({key: 'over', label: '지남', count: overdue.length, text: String(overdue.length), late: true});
  if (due.length) parts.push({key: 'due', label: '오늘 마감', count: due.length, text: String(due.length), late: false});
  return {ready: true, empty: parts.length === 0, parts, text: parts.map(p => `${p.label} ${p.text}`).join(' · '), items: [...overdue, ...due]};
}
