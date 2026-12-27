// S62-02 MTG-원문칸넘침(11/15 사용자 '원문에 링크를 넣으면 자동으로 하이퍼링크 북마크'): 기록 글 안의 주소(http·https만)를 찾는 유일한 곳.
// 순수 함수라 DOM·네트워크가 없다(단위 시험 대상). 바깥 주소의 페이지를 읽어 오지 않는다 — 북마크는 도메인·주소만 보인다.
// - recordLinkParts(line): 한 줄을 [{text}|{url}] 조각으로. 주소 끝의 문장부호(. , ; : ! ? 따옴표·닫는 괄호)는 주소에서 뺀다
//   (여는 괄호가 주소 안에 있으면 닫는 괄호는 주소에 남긴다).
// - bookmarkLine(line): 줄 전체가 주소 하나면 그 주소(북마크 줄로 그린다), 아니면 ''.
// - linkHost(url): 보이는 도메인('www.' 뺌). http·https가 아니거나 읽을 수 없으면 ''.
// 주소를 가려내는 함수는 video-embed.mjs에 있다(공유 페이지가 받는 파일 안, 요청 4944).
import {linkHost, recordLinkParts} from './video-embed.mjs';
export {linkHost, recordLinkParts};

export function bookmarkLine(line) {
  const parts = recordLinkParts(String(line ?? '').trim());
  return parts.length === 1 && parts[0].url ? parts[0].url : '';
}
