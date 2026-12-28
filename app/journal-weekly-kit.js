// PERF-첫로딩 P2(docs/design/first-load.md 6절): 홈의 [주간 정리]·한글 파일 상자가 쓰는 모듈 한 묶음.
// journal.js가 홈 첫 화면을 보인 뒤(또는 [주간 정리]를 열 때) import()로 한 번 부른다. 이 파일은 다시 내보내기만 한다.
// 하루 화면에 쓰는 모듈은 여기에 넣지 않는다(journal.js 맨 위 정적 import).
export {requestWorkScope} from './work-scope.js';
export {weeklySummary, renderWeekly, weeklyReportText} from './journal-weekly.js';
export {mountWeeklyHwpx} from './journal-hwpx.js';
export {paintFlowCells, FLOW_SECTIONS, shownSiteNames, siteLayoutSettled} from './weekly-flow-cells.js';
export {inSites} from './weekly-cell-names.mjs';
export {paintHqSchedule, hqSettled} from './weekly-hq-schedule.js';
export {paintDiscuss} from './weekly-discuss-table.js';
export {colGripHtml, mountWeeklyCols, fitOrgColumn} from './weekly-cols.js'; // WEEKLY-조직이름한줄: 주간 정리 표 칸 폭 끌기
export {paintHandLines, handEditing} from './weekly-hand-lines.js';
export {paintDetailLines} from './weekly-detail-lines.js';
export {paintDetailTables, detailFile} from './weekly-detail-tables.js'; // WEEKLY-세부내용표: 전환 주부터 2. 2) 세부 내용 = 회의 결과 표
export {readWeekDraft, changeWeekDocs, withDocEdit, withLinePick} from './weekly-draft-store.js';
export {paintWeeklyLearn} from './weekly-learn-panel.js';
export {droppedOf, keptOf} from './weekly-picks.mjs';
export {learnFor, markPick, releaseSig} from './weekly-picks.js';
export {readOverlapRows, askPairs, reviveOverlaps} from './overlap-weekly-data.js';
export {weekCandidates, reviveEdges, WEEK_BACK_WEEKS} from './overlap-weekly.mjs';
export {readMemory, changeMemory, withoutKey, withRestored} from './weekly-schedule-memory.js';
export {readExecRequests, changeExecRequests, cleanItem, mergeCarried, isExecRecord, requestLine, newId} from './weekly-exec-requests.js';
export {paintBlank} from './weekly-blank.js'; // 바탕 없는 주 첫 화면(파일 올리기·번호 고르기)
export {createExecCells} from './weekly-exec-cell.js';
export {carriedCellKey, cellIdOf, holdCell} from './weekly-cell-edit.js'; // WEEKLY-표칸직접고치기: 표 칸 저장 순서·되돌리기 기록
export {oneLine} from './auto-grow.js';
