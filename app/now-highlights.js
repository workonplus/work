import {shortDay, rowColorClass, partName, isUnderline} from './text-highlights-model.mjs';
import {rowMemoText} from './text-highlights.js';
import {countOf} from './link-counts.js';
// S53-5 NEWS-밑줄모으기: 밑줄 줄 하나의 모양(이 파일은 줄 부품 하나만). 저장한 글 [밑줄] 모아 보기(reading.js — RTB2로 [읽기] 아래 막대 [밑줄])와
// 노트 [밑줄] 보기(note-news-marks.js)가 같은 줄을 쓴다. RTB2(2026-12-10)로 옛 읽을 거리 [밑줄] 탭 칸(createNowHighlights)은 없앴다.
// 바깥 글자는 모두 esc로 그린다.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';
const TYPE_LABEL = Object.freeze({telegram: '텔레그램', note: '노트'});

// 밑줄 줄 하나(News [밑줄] 탭과 — ⋯의 basket-row-more는 노트 칸에서만 모양이 붙는다(노트 줄 ⋯와 같은 자리) — 노트 'News에서 › 밑줄'이 같은 줄 — note-news-marks.js). tag: 줄 앞 작은 꼬리표(노트 검색 결과의 '밑줄').
// gone: 원문 글이 바뀌어 고른 글이 없음(노트 밑줄 — NOTE-노트에서도밑줄) → 메타 줄 끝 작은 '원문이 바뀌었어요'(밑줄은 지우지 않음).
// src: 메타 줄 맨 앞 출처 꼬리표(노트 › 밑줄 목록의 노트·News·텔레그램, S62-17) — 매체 이름이 같으면 한 번만.
export function highlightRowHtml(h, {picking = false, picked = false, tag = '', gone = false, src = ''} = {}) {
  const media = h.source_media || TYPE_LABEL[h.source_type] || '';
  // HLS1: 요약·시사점 칸에 칠한 줄은 메타 줄 끝에 그 칸 이름(본문 줄은 없음).
  const pn = partName(h);
  const meta = [src ? `<b class="nh-src">${esc(src)}</b>` : '', ...[media === src ? '' : media, shortDay(h.source_date || h.created_at), h.source_title || ''].filter(Boolean).map(esc), pn ? `<b class="nh-part" data-nh-part="${esc(h.source_part)}">${esc(pn)}</b>` : ''].filter(Boolean);
  const pick = picking ? `<input type="checkbox" class="nh-pick" data-nh-pick="${esc(h.id)}" aria-label="이 밑줄 선택"${picked ? ' checked' : ''}>` : '';
  // 요청 5559번: 밑줄 줄은 고른 글 아래에 그 색 선(.hl-ul-text) — 띠만 있는 형광 줄과 구분된다.
  // V91-HL4: 형광 줄은 줄 앞 띠 = 그 형광 색(hl-c-<색>, 옛 밑줄은 갈색 띠 그대로), 메모 = 그 자리에 단 메모(rowMemoText).
  const color = rowColorClass(h), memo = rowMemoText(h);
  const ties = countOf('highlight', h.id);
  if (ties) meta.push(`<b class="nh-ties">연결 ${ties}</b>`);
  return `<div class="nh-row${color ? ` nh-pen ${color}` : ''}" data-nh-row="${esc(h.id)}"${color ? ' data-nh-pen' : ''}>${pick}<button type="button" class="ghost nh-open" data-nh-open="${esc(h.id)}">${tag ? `<span class="nnm-tag">${esc(tag)}</span>` : ''}<span class="nh-q${isUnderline(h) ? ' hl-ul-text' : ''}">${esc(h.quote)}</span>${memo ? `<span class="nh-memo"><span class="nh-k">댓글</span>${esc(memo)}</span>` : ''}<span class="nh-meta">${meta.map(m => `<span>${m}</span>`).join('')}${gone ? '<span class="nh-gone" data-nh-gone>원문이 바뀌었어요</span>' : ''}</span></button><button type="button" class="icon-btn basket-row-more nh-more" data-nh-more data-hl-id="${esc(h.id)}" aria-haspopup="true" aria-expanded="false" aria-label="밑줄 메뉴">${MORE}</button></div>`;
}
