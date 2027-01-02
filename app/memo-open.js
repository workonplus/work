// S69-94 NOTE-메모통일 ★원문 연결: 메모 줄을 누르면 그 원문 기록을 열고 그 메모 자리로 내려가 잠깐 칠한다.
// 여는 방법은 memo-model.mjs MEMO_OPEN 표(한 곳)를 따른다. 여기는 그 표의 request 이름마다 그 화면에 "이 기록을 열어 줘"를 남기는 일만 한다.
// 메모 자리 찾기는 그 원문의 메모 칸(memo-thread.js)이 붙을 때 takeMemoReveal로 꺼내 한다(화면 메모리만, 기기 저장 없음).
import {memoLink, memoKey, GONE_LINE} from './memo-model.mjs';
import {sourceLocked} from './source-lock.js';
import {requestNewsOpen, takeNewsOpen} from './news-request.mjs';
import {requestLibraryDocument} from './basket-library-send.js';
import {noteExists} from './memo-store.js';
import {notify} from './small-notice.js';
import {orgOpener, projectOpener} from './place-open.js';
import {openNote, openOnScreen} from './source-open.js';

export {requestMemoReveal, takeMemoReveal, pendingMemoTarget} from './memo-reveal.js';
import {requestMemoReveal} from './memo-reveal.js';
// S69-95: 운영자 기능에 달린 메모(텔레그램)는 그 기능이 잠겨 있으면 모아 보기에서 글·제목을 가린다(밑줄 모아 보기와 같은 판정, feature-lock.js).
export const memoLocked = memo => sourceLocked(memo?.target_type);

// S71-76 NAV-뒤로가기직전화면: 화면 이동은 openOnScreen(라우터 openFrom) 한 길 — 뒤로가기 한 번 = 메모 모아 보기 그 자리.
// back: 창 안의 줄에서 열 때 뒤로가기 한 번으로 그 창을 다시 여는 함수(openFrom의 back). mark: 원문 속 밑줄 id(밑줄 줄에서 열 때 그 자리로).
const go = (view, back = null) => openOnScreen(view, null, {back});
const rt = () => window.KPTURuntime;
const wsId = () => rt()?.context?.read?.()?.workspace?.id || '';
// 열어 보니 원문이 없으면: 링크를 끄고(모아 보기 줄이 '원래 기록이 없어요'로) 한 줄 알린다. 메모는 그대로.
function gone(o) { noteExists(o.type, o.id, false); notify(o.bare ? GONE_LINE : `${GONE_LINE} · 댓글은 그대로 있어요`, {record: false}); return false; }
// 열기 일(request 이름 → 그 화면에 요청 남기기). 새 종류는 MEMO_OPEN 한 줄 + 여기 한 줄.
const OPENERS = {
  // 메모 아닌 줄(돌아보기)은 노트를 그 자리 위에 연다.
  note: o => openNote(o.id, {back: o.back, ...(o.bare ? {gone: () => gone(o)} : {})}),
  news: o => requestNewsOpen({type: o.type, id: o.id, highlight: o.mark}) ? go('outside', o.back) : gone(o),
  reading: o => {
    const ask = {id: o.id, highlight: o.mark};
    if (window.KPTURouter?.current === 'reading') { window.KPTUReading?.open?.(o.id, {highlight: o.mark}); return true; }
    window.KPTUReadingOpen = ask; return go('reading', o.back);
  },
  // S69-95 자료실 파일: 자료실에서 그 줄을 보이고(기존 '자료실에서 보기' 길) 그 자료 창(이름·종류·날짜·설명 + 메모 칸)을 연다.
  document: async o => {
    requestLibraryDocument(o.id);
    const ok = await window.KPTURouter?.openFrom?.('library', async () => (await import('./library-memo.js')).openDocumentMemo(o.id), {back: o.back});
    return ok === false ? gone(o) : ok;
  },
  // 사업 보고: 보고 창(지금 화면 위, 사업 관리 PC 칸이 떠 있으면 그 칸)을 열면 맨 아래 메모 칸이 그 메모로 내려간다.
  meeting: async o => {
    const rows = await rt().api(`/rest/v1/app_meetings?id=eq.${encodeURIComponent(o.id)}&workspace_id=eq.${encodeURIComponent(wsId())}&deleted_at=is.null&select=id&limit=1`, {singleFlight: false});
    if (!Array.isArray(rows) || rows[0]?.id !== o.id) return gone(o);
    const {openReport} = await import('./report-open.js');
    await openReport(o.id);
    return true;
  },
  // 담당조직 기록: 그 기록의 조직을 조직 관리에서 열고, 그 기록 창(기록 글 + 메모 칸)을 띄운다. 조직은 기록 줄에서 읽는다(소유자 RLS 그대로).
  org_record: async o => {
    const rows = await rt().api(`/rest/v1/app_suborganization_updates?id=eq.${encodeURIComponent(o.id)}&select=id,organization_id&limit=1`, {singleFlight: false});
    const org = Array.isArray(rows) && rows[0]?.id === o.id ? rows[0].organization_id : '';
    if (!org) return gone(o);
    const ok = await window.KPTURouter?.openFrom?.('team', async () => {
      if (!window.KPTUWorkplace?.openMemo) await window.KPTUWorkplace?.load?.(); // 조직 상세는 처음 열 때 받는다(suborganizations.js)
      return window.KPTUWorkplace?.openMemo?.(org, o.id);
    }, {back: o.back});
    return ok === false ? gone(o) : ok;
  },
  // S71-71 연결 기록: 그 기록이 있는 조직(조직 관리)이나 사업(사업 관리)을 연다. 연결 줄은 내 작업공간 것만 읽는다(소유자 RLS 그대로).
  record_link: async o => {
    const rows = await rt().api(`/rest/v1/app_record_links?id=eq.${encodeURIComponent(o.id)}&workspace_id=eq.${encodeURIComponent(wsId())}&status=eq.confirmed&select=id,organization_id,project_id&limit=1`, {singleFlight: false});
    const r = Array.isArray(rows) && rows[0]?.id === o.id ? rows[0] : null;
    if (!r || (!r.organization_id && !r.project_id)) return gone(o);
    const ok = r.organization_id
      ? await window.KPTURouter?.openFrom?.('team', orgOpener(r.organization_id), {back: o.back})
      : await window.KPTURouter?.openFrom?.('projects', projectOpener(r.project_id), {back: o.back});
    return ok === false ? gone(o) : ok;
  },
  // 공부 글(STUDY-TAB): 공부 칸이 그 과목을 열고 그 글(이야기·해설·외울 문장)을 보인다. 글 번호에서 과목을 알고, 글이 없어졌으면 공부 화면이 알린다.
  study: o => { window.KPTUStudyOpen = {id: o.id, highlight: o.mark}; if (window.KPTURouter?.current === 'study') { void window.KPTUStudy?.open?.(o.id, {highlight: o.mark}); return true; } return go('study', o.back); },
  // 텔레그램 소식: 그 방·날을 열고 그 소식 원문을 펼친다(원문 아래 메모 칸). 운영자 기능 검사·소유자 RLS는 그 화면 길 그대로.
  telegram: async o => {
    const {openTelegramItem} = await import('./source-open.js');
    if (!await openTelegramItem(o.id, {highlight: o.mark || '', back: o.back})) return gone(o);
    return window.KPTURouter?.current === 'telegram' ? true : null; // 쓰던 글 확인에서 [머물기]
  },
};

// 메모 아닌 줄(돌아보기 '그날 업무 기록')이 같은 원문 여는 길을 쓴다. request = MEMO_OPEN의 request 이름. 원문이 없을 때 '메모' 말은 붙이지 않는다(bare).
export const openSource = (request, id) => OPENERS[request]({id, bare: true});

// 메모 하나의 원문 열기. inPlace(o) = 지금 화면이 스스로 열 수 있으면 true를 돌려준다(노트 화면 안의 노트 메모 등).
// 돌려줌: 열었으면 true, 원문이 없거나 여는 곳이 없으면 false(줄은 '원래 기록이 없어요'로 링크가 꺼져 있다).
export function openMemoSource(memo, {exists = () => undefined, inPlace = null, back = null, mark = null} = {}) {
  const {open} = memoLink(memo, exists);
  if (!open) return false;
  requestMemoReveal(open.type, open.id, open.memo, memo?.quote); // HLJ1: 글 일부에 단 메모면 본문 속 그 자리, 글 전체 메모면 아래 메모 칸
  if (inPlace?.(open)) return true;
  const run = OPENERS[open.request];
  if (!run) return false;
  // 못 열었으면(false = 원문 없음·오류, null = [머물기]) 닫아 둔 창을 그 자리에 다시 연다. 판단은 여는 길의 답으로만 한다:
  // 같은 화면 안에서 연 것(저장한 글 → 저장한 글 등)도 성공이고, 뒤로 오면 그 창이 다시 선다(keepBack).
  const from = window.KPTURouter?.current, cancel = back ? window.KPTURouter?.keepBack?.(back) : null, at = window.navigation?.currentEntry?.key, stayed = ok => {
    if (ok !== false && ok !== null) { requestAnimationFrame(() => { if (window.navigation?.currentEntry?.key === at) cancel?.(); }); return; } // 칸이 늘지 않았으면(두 칸 화면의 오른쪽만 바뀜) 돌아올 자리도 없다
    cancel?.();
    if (window.KPTURouter?.current !== from) return;
    if (open.request === 'reading' && from !== 'reading') window.KPTUReadingOpen = null; // 못 갔으면 열기 부탁을 남기지 않는다
    if (open.request === 'news') takeNewsOpen();
    back?.();
  };
  Promise.resolve().then(() => run({...open, back, mark})).then(stayed, () => { notify('원래 기록을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); stayed(false); });
  return true;
}
