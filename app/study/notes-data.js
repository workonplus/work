// STUDY-TAB 노트 폴더로 읽는 과목(설계 docs/design/study-tab.md 2-5절)의 서버 읽기: 폴더 나무 하나의 노트 **제목만**.
// 글·서식·첨부는 받지 않는다(글은 연 노트만 basket-data.js readNoteDoc으로). 줄마다 폴더 번호(잠근 폴더 가리기)와 상위 노트 번호(하위 노트)를 함께 받는다. 노트 목록과 같은 owner-RLS 읽기이고 쓰는 길은 없다.
// 첫 화면이 부르는 basket-data.js를 키우지 않으려고 공부 칸이 열 때만 받는 이 파일에 둔다.
import {readPages} from '../page-reads.mjs';

const PAGE = 100;
/** find: 그 폴더들 안에서 제목이나 글에 이 말이 든 노트만(서버가 찾고 제목만 돌려준다). */
export async function readFolderNoteTitles(folderIds, {find = ''} = {}, rt = window.KPTURuntime) {
  const ws = rt?.context?.read?.()?.workspace?.id; if (!ws) throw new Error('STUDY_NO_WORKSPACE');
  const ids = (folderIds || []).filter(id => /^[0-9a-f-]{36}$/i.test(String(id)));
  if (!ids.length) return [];
  const word = String(find || '').replace(/[%_*(),"\\]/g, ' ').trim(), like = word ? `&or=${encodeURIComponent(`(title.ilike.*${word}*,raw_text.ilike.*${word}*)`)}` : '';
  const path = `/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.note&metadata->>folder_id=in.(${ids.join(',')})${like}&select=id,title,updated_at,parent_note_id,folder_id:metadata->>folder_id&order=created_at.asc,id.asc`;
  return readPages(offset => rt.api(`${path}&limit=${PAGE}&offset=${offset}`, {singleFlight: false}), {size: PAGE});
}
