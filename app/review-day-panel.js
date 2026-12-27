// 돌아보기 '그날 돌아보기' 펼침 칸(요청 4878, 웹진 ③)의 글자와 자리. 그리기 주인은 review-report.js, 읽기는 review-day-data.js.
// 화면이 튀지 않게(사용자 지적 "날짜를 누르면 화면이 튄다"): 누른 날짜 줄 아래에만 펼치고, 자리를 size로 먼저 잡고, 내용은 받은 뒤 한 번에 그린다.
// 칸을 넣고 빼고 바꿀 때마다 holdRow로 누른 날짜의 화면 위치를 지킨다(자동 스크롤로 펼침 칸을 끌어오지 않는다).
import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {dayName, dayNo} from './review-report-model.mjs';
import {lineOpens, SECTIONS, sectionOf} from './review-day-model.mjs';
import {recordInner} from './day-record-line.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const bone = w => `<i class="rr-bone" style="width:${w}%"></i>`;
export const dayTitle = day => `${dayNo(day)}일 ${dayName(day).split(' ')[1]}`;

// 자리: size = {diaryLines, records, photos, events?}. 사진은 작은 정사각 칸(받은 뒤와 같은 크기·접기), 글은 줄 수만큼.
// 사진 줄의 접기 단추(넓은 화면에서 두 줄이 넘을 때만 foldStrip이 보인다).
const moreBtn = '<button type="button" class="row-act" data-rr-more hidden></button>';
// 넓은 화면(줄이 접히는 화면)은 두 줄까지만 보이고 나머지는 [n장 더 보기]. 좁은 화면은 한 줄을 옆으로 민다. all = 더 보기를 눌렀음.
export function foldStrip(box, all) {
  const strip = box.querySelector('.rr-strip'), more = box.querySelector('[data-rr-more]'); if (!strip || !more) return;
  const figures = [...strip.children], style = getComputedStyle(strip), width = figures[0]?.getBoundingClientRect().width || 0;
  for (const f of figures) f.hidden = false;
  const first = figures[0]?.getBoundingClientRect().width || width, gap = parseFloat(style.columnGap) || 0;
  const limit = style.flexWrap === 'wrap' && !all && first ? 2 * Math.max(1, Math.floor((strip.clientWidth + gap) / (first + gap))) : figures.length;
  figures.forEach((f, i) => { f.hidden = i >= limit; });
  const rest = figures.slice(limit).filter(f => !f.hasAttribute('aria-hidden')).length;
  more.hidden = !rest; more.textContent = rest ? `${rest}장 더 보기` : '';
}
export function dayBoneHtml(size) {
  if (!size) return waitHtml({rows:2});
  const pics = size.photos ? `<h3>사진 ${size.photos}장</h3><div class="rr-strip" aria-hidden="true">${'<figure><span class="rr-ph"></span></figure>'.repeat(Math.min(60, size.photos))}</div><div class="rr-add">${moreBtn}<span class="row-act rr-ghost">대표 사진 바꾸기</span></div>` : '';
  const diary = size.diaryLines ? `<h3>하루 기록</h3><div>${Array.from({length:Math.min(30, size.diaryLines)}, () => `<p>${bone(80)}</p>`).join('')}</div>` : '';
  const rows = (name, n) => (n ? `<h3>${name} ${n}</h3><ul class="rr-work drl-list">${Array.from({length:Math.min(60, n)}, () => `<li>${bone(70)}</li>`).join('')}</ul>` : '');
  return `<div aria-busy="true">${pics}${diary}${SECTIONS.map(([key, name]) => rows(name, key === 'work' ? size.records : size[key])).join('')}</div>`;
}
// 사진 칸. 원드라이브·폰 사진이 아직 오는 중(pending)이면 줄 자리와 빈 칸 하나를 잡아 둔다. 늦게 오면 이 칸만 다시 그린다.
// 원드라이브가 안 되면 한 줄만. 그날에 아무것도 없을 때의 '기록 없음'도 여기(늦게 사진이 오면 같이 사라진다).
// read = 보는 모드(바꾸는 단추 없음)
export function dayPhotosHtml(full, rep, photo, read = false) {
  const n = full.photos.length, wait = !!full.pending;
  const figures = full.photos.map(p => `<figure>${photo(p.ref, p.note || dayName(full.day))}${p.ref === rep ? '<span class="rr-star">대표</span>' : ''}</figure>`).join('')
    + (wait ? '<figure aria-hidden="true"><span class="rr-ph"></span></figure>' : '');
  // 대표 사진은 다른 기기에서도 보이는 사진만(폰 사진첩 'ph:'은 아님).
  const pick = full.photos.some(p => !p.ref.startsWith('ph:'));
  const pics = n || wait ? `<h3>${n ? `사진 ${n}장` : '사진'}</h3><div class="rr-strip" aria-label="${esc(dayTitle(full.day))} 사진"${wait ? ' aria-busy="true"' : ''}>${figures}</div>`
    + `<div class="rr-add">${moreBtn}${!read && (pick || wait) ? `<button type="button" class="row-act" data-rr-rep="${full.day}"${wait ? ' disabled' : ''}>대표 사진 바꾸기</button>` : ''}</div>` : '';
  const od = full.odState === 'failed' ? failHtml({retry:'data-rr-day-retry', text:'원드라이브를 불러오지 못했어요'}) : full.odState === 'off' ? emptyHtml('원드라이브가 연결돼 있지 않아요') : '';
  const none = !n && !wait && !od && !full.diary && !full.records.length && !full.failed.length;
  return pics + od + (none ? emptyHtml('기록 없음') : '');
}
function lineHtml(r) {
  const inner = recordInner(r, {kind:'rr-kind'});
  const li = r.off ? '<li class="is-off">' : '<li>';
  return lineOpens(r) ? `${li}<div class="rr-line" role="link" tabindex="0" data-rr-open="${esc(r.key)}">${inner}</div></li>` : `${li}${inner}</li>`;
}
// 받은 내용. rep = 달력 대표 사진 ref, photo(ref, label) = 사진 칸 글자.
export function dayFullHtml(full, rep, photo, read = false) {
  const diary = full.diary ? `<h3>하루 기록</h3><div>${full.diary.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : '';
  const rows = (name, list) => (list.length ? `<h3>${name} ${list.length}</h3><ul class="rr-work drl-list">${list.map(lineHtml).join('')}</ul>` : '');
  const work = SECTIONS.map(([key, name]) => rows(name, full.records.filter(r => sectionOf(r) === key))).join('');
  return `<div data-rr-day-photos>${dayPhotosHtml(full, rep, photo, read)}</div>` + diary + work + (full.failed.length ? failHtml({retry:'data-rr-day-retry', text:'일부를 불러오지 못했어요'}) : '');
}
// 펼침 칸 통째. v = 그날 달력 값({w, t}), body = 안쪽 글자.
export function dayPanelHtml(day, v, body, read = false) {
  if (read) return `<div class="rr-dayp" data-rr-day-panel="${day}" role="region" aria-label="${esc(dayName(day))} 돌아보기"><div class="rr-dayp-head"><b>${dayTitle(day)}${v?.w ? ` · ${esc(v.w)}` : ''}</b><button type="button" class="row-act" data-rr-day-close>접기</button></div>${v?.t ? `<p class="rr-dayp-say">${esc(v.t)}</p>` : ''}<div data-rr-day-body>${body}</div></div>`;
  return `<div class="rr-dayp" data-rr-day-panel="${day}" role="region" aria-label="${esc(dayName(day))} 돌아보기">`
    + `<div class="rr-dayp-head"><b>${dayTitle(day)} · <span data-rr-edit="d:${day}:w" tabindex="0" role="button" aria-label="짧은 글 수정"${v?.w ? '' : ' class="is-empty"'}>${esc(v?.w || '짧은 글 쓰기')}</span></b>`
    + `<button type="button" class="row-act" data-rr-day-close>접기</button></div>`
    + (v?.t ? `<p class="rr-dayp-say" data-rr-edit="d:${day}:t" tabindex="0" role="button" aria-label="그날 이야기 수정">${esc(v.t)}</p>` : '')
    + `<div data-rr-day-body>${body}</div></div>`;
}
// 줄의 마지막 칸(일요일 시작 7칸) — 펼침 칸은 누른 날짜 줄 바로 뒤에 온다.
export function insertAfterRow(grid, day, html) {
  const cells = [...grid.children].filter(e => !e.matches('i, [data-rr-day-panel]')), at = cells.findIndex(e => e.dataset.rrDay === day);
  if (at < 0) return;
  cells[Math.min(cells.length - 1, at - (at % 7) + 6)].insertAdjacentHTML('afterend', html);
}
// change()로 화면을 바꿔도 anchor()가 가리키는 것이 화면에서 제자리에 있게 한다. 문서가 짧아져 더 올릴 수 없으면 맨 아래 빈 자리(spacer)를 둔다.
export function holdRow(anchor, spacer, change) {
  const before = anchor()?.getBoundingClientRect().top;
  if (spacer) spacer.style.height = '';
  change();
  const move = () => { const el = anchor(); return el && before !== undefined ? el.getBoundingClientRect().top - before : 0; };
  let d = move();
  if (d) window.scrollBy({top:d, behavior:'instant'});
  d = move();
  if (spacer && Math.abs(d) > 1) {
    spacer.style.height = `${Math.ceil(Math.abs(d))}px`; // 더 내려갈 수 없어 생긴 차이만큼
    window.scrollBy({top:d, behavior:'instant'});
  }
}
