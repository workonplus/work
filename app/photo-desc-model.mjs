// S71-62 PHOTO-설명: 설명 칸 계산(DOM 없이 읽히는 순수 모듈 — 시험이 그대로 읽는다). 그리기는 photo-desc.js(창)·photos-desc-link.js(정보 칸).
export const DESC_MAX = 500;
// 서버(gdrive-photos cleanDesc)와 같은 다듬기: 줄바꿈은 그대로(빈 줄은 하나까지), 탭·겹친 빈칸은 빈칸 하나, 줄과 글의 앞뒤 빈칸 없음. 길이는 서버가 다시 본다.
export const tidyDesc = s => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[\t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
export const descLength = s => [...String(s || '')].length;
// 자주 쓴 낱말 칩을 칸 끝에 넣기(이미 그 낱말이 있으면 그대로).
export function addWord(text, word) {
  const t = tidyDesc(text), w = tidyDesc(word);
  if (!w) return t;
  if (t.split(/\s/).includes(w)) return t;
  return t ? `${t} ${w}` : w;
}
// 여러 장에 붙이기: 있던 글 뒤에 빈칸 하나(서버 gdrive-photos joinDesc와 같음). 이미 같은 글로 끝나면 그대로.
export function appendDesc(old, add) {
  const a = tidyDesc(old), t = tidyDesc(add);
  if (!a || !t) return a || t;
  return a === t || a.endsWith(` ${t}`) ? a : `${a} ${t}`;
}
// 같은 사진의 폰·원드라이브에 따로 쓴 글: 먼저 쓴 것부터 줄을 바꿔 잇는다(다른 글 안에 든 글은 한 번).
export function mergeDescs(texts) {
  const list = texts.map(tidyDesc).filter(Boolean);
  return list.filter((t, i) => !list.some((o, j) => j !== i && (o === t ? j < i : o.split('\n').includes(t)))).join('\n');
}
// 저장 단추를 켤지: 바꾸기(set)는 처음 글과 다를 때, 붙이기(add)는 글이 있을 때. 길이를 넘으면 늘 꺼짐.
export function canSave({mode, text, before = ''}) {
  const v = tidyDesc(text);
  if (descLength(v) > DESC_MAX) return false;
  return mode === 'add' ? !!v : v !== tidyDesc(before);
}
// 설명들에서 자주 쓴 낱말(많이 쓴 순). 서버 gdrive-photos descWords와 같은 규칙.
export function commonWords(texts, max = 12) {
  const n = new Map();
  for (const t of texts) for (const w of new Set(tidyDesc(t).split(/[\s,.;:!?()[\]{}"'·…/|#]+/))) if (w && descLength(w) <= 20 && !/^\d+$/.test(w)) n.set(w, (n.get(w) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}
// ---- 이슈 5643번: 서버 표(app_photo_descs) 줄 찾기 ----
// me = {keys:['출처|열쇠'…], sigs:[지문…], day}. 같은 사진의 줄 = 열쇠가 같거나, 같은 파일(지문)이고 찍은 날이 어긋나지 않는 줄. 서버 app_photo_desc_save와 같은 규칙. 먼저 쓴 것부터.
export const rowKey = r => `${r.source}|${r.item_key}`;
export function matchRows(rows, me) {
  return rows.filter(r => me.keys.includes(rowKey(r)) || ((!r.taken_day || !me.day || r.taken_day === me.day) && (r.photo_sigs || []).some(s => me.sigs.includes(s))))
    .sort((a, b) => (a.updated_at < b.updated_at ? -1 : a.updated_at > b.updated_at ? 1 : 0));
}
