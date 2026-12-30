// MTG-사업보고 4단계: 사업 보고 '칸'(app_meetings.activity_kind)의 값·화면 글자를 정하는 유일한 곳(docs/design/business-report.md 3절).
// DB 값은 영어(20261022182319_bizreport_activity_kind의 CHECK 8개), 화면 글자는 여기서만 바꾼다. [기타]는 결정 1(가)로 보인다.
// APP-올인원다이어리(S67-43): 화면 글자는 얼굴별(기록+는 app/brand/girok-words.mjs '…#kind'). DB 값은 두 얼굴 같다.
import {word} from './brand/brand.mjs';
export const REPORT_KINDS=Object.freeze([
  {value:'meeting',label:word('회의','kind')},
  {value:'policy',label:word('정책','kind')},
  {value:'negotiation',label:word('교섭','kind')},
  {value:'press',label:word('언론','kind')},
  {value:'assembly',label:word('국회','kind')},
  {value:'struggle',label:word('투쟁','kind')},
  {value:'education',label:word('교육','kind')},
  {value:'other',label:word('기타','kind')}
].map(Object.freeze));
export const ALL_KINDS='all';
// MTG-한줄업데이트(요청 10/29 08:59): '한 줄 업데이트' = 사업영역 꼬리표를 단 가벼운 사업 보고 한 건(DB 값 'oneline', 20261029160000).
// 여덟 칸과 따로 둔다: 쓰기 창의 칸 고르기·[종류 바꾸기]에는 나오지 않고, 새로 쓰는 창과 길은 없앴다(2026-12-29 사용자 결정, 요청 5412번 — 서버도 새 'oneline' 보고를 거절한다). 이미 쓴 것은 그대로 보이고 고치고 지운다.
export const ONELINE_KIND='oneline';
export const isOnelineReport=row=>row?.activity_kind===ONELINE_KIND;
// DEFAULT_KIND = [회의] 칸 값: 칸이 비어 있는 옛 행·쓰기 창의 기본 칸·회의 전용 규칙(회의 이름 거르기·PC 3단)의 판정에 쓴다.
export const DEFAULT_KIND='meeting';
// MTG-기본종류전체(11/15 사용자): 사업 보고 화면 거르기의 처음 값은 [종류 전체]. 회의 칸 판정(DEFAULT_KIND)과 나눠 둔다 —
// 이 값만 바꾸고 회의 전용 규칙은 '회의'를 고를 때 그대로 돈다.
export const DEFAULT_CHIP=ALL_KINDS;
const KNOWN=new Set(REPORT_KINDS.map(k=>k.value));
export const isReportKind=value=>KNOWN.has(value);
// 행의 칸. 열이 없거나 비어 있으면(옛 응답) '회의', 모르는 값이면 '기타'로 보이게 한다(화면이 깨지지 않게). 저장에는 쓰지 않는다.
export function reportKindOf(row){const v=row?.activity_kind;if(v==null||v==='')return DEFAULT_KIND;if(v===ONELINE_KIND)return ONELINE_KIND;return KNOWN.has(v)?v:'other'}
export function reportKindLabel(value){if(value===ONELINE_KIND)return '한 줄';return REPORT_KINDS.find(k=>k.value===value)?.label||'기타'}
// 위쪽 칩 줄: [전체] 다음 여덟 칸. 한 줄 업데이트가 하나라도 있으면(rows) 맨 끝에 [한 줄].
export const reportKindChips=(rows=[])=>[{value:ALL_KINDS,label:'전체'},...REPORT_KINDS.map(k=>({value:k.value,label:k.label})),...((rows||[]).some(isOnelineReport)?[{value:ONELINE_KIND,label:'한 줄'}]:[])];
// 칩으로 고를 수 있는 값: [전체]·여덟 칸·[한 줄].
export const isReportChip=value=>value===ALL_KINDS||value===ONELINE_KIND||KNOWN.has(value);
// 칩 값으로 거르기: [전체]는 전부, 다른 칩은 그 칸만.
export function filterByReportKind(rows,chip){return (rows||[]).filter(r=>chip===ALL_KINDS||reportKindOf(r)===chip)}
