// SUMMARY-자료요약노트 ①: 요약 노트가 이미 있는 자료(노트 표시 metadata.summary.doc)의 자료 id 모음 — 업무 자료 줄 메뉴의 [요약 보기]/[요약…] 글자를 정한다.
// SPEED(12/28 속도 요청): 줄 메뉴를 열 때만 쓰는 값이라 목록 첫 그림을 붙들지 않는다. 화면 읽기의 뒷줄(behind)로 함께 읽고, 이 파일도 그때 불러온다(첫 화면 사슬 밖).
// 못 읽으면 부른 쪽이 비워 두고, [요약…] › [직접 쓰기]가 누를 때 다시 확인한다(summary-note-create.js). 메모리만 쓴다.
export async function readSummaryMarks(workspaceId, rt = globalThis.window?.KPTURuntime) {
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(workspaceId)}&kind=eq.note&metadata->summary->>doc=not.is.null&select=doc:metadata->summary->>doc&limit=1000`, {behind: true});
  return new Set((Array.isArray(rows) ? rows : []).map(r => String(r?.doc || '').toLowerCase()).filter(Boolean));
}
