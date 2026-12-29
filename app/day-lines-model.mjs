// DAY-합치기 ②(요청 4273, 사용자 지시 2026-12-12 22:12, 설계 docs/design/day-merge.md 가안): 홈 '오늘 한 일'의 원본은 그날 일기 하나다
// (app_notes kind='diary', 하루 1행). '오늘 한 일' 줄 = 일기 글(raw_text)의 빈 줄이 아닌 줄. 홈은 줄 하나를 더하고·수정하고·삭제하고,
// 일기 화면은 같은 글을 편집기로 통째 고친다. DOM 없음(Node 시험이 돌림).
//   dayLines(row)                 — 그날 줄(앞뒤 빈칸 뺀, 빈 줄 없음). 사진만 있는 날(글 자리 ' ')은 빈 목록.
//   applyDayLines(row, before, next) — 줄 목록 before → next(한 줄 더하기·수정·삭제·되살리기 중 하나)를 그 행의 글에 옮긴 {raw_text, doc}.
//     옛 글(doc 없음): 글의 원래 줄바꿈·빈 줄은 그대로 두고 그 줄만 바꾼다.
//     새 편집기 글(doc 있음): 그 줄이 든 문단만 바꾸고(서식 없는 문단만 — 서식 있는 줄은 line_formatted), 글자는 doc에서 다시 뽑는다(toPlain).
//     더한 줄은 doc 끝 새 문단 하나(옛 '오늘 한 일' 옮기기 migration 20261213020000과 같은 모양).
//     맨 끝에 줄 여러 개 더하기와 이어진 줄 여러 개 빼기도 한 번에 된다(말로 남기기의 문단 나눈 글·되돌리기, 요청 #5457). 그 밖의 여러 줄 바꿈은 받지 않는다.
//     맨 끝에 한 줄 더하기는 있는 블록·글자를 하나도 다시 만들지 않는다(요청 #4965 — 글 안 사진·서식이 있는 날에도 더해진다).
import {cleanDoc, DEFAULT_BODY} from './ed-schema.mjs';
import {toPlain} from './ed-text.mjs';

const letters = row => String(row?.raw_text ?? '').trim() ? String(row.raw_text) : '';
export const dayLines = row => letters(row).split('\n').map(line => line.trim()).filter(Boolean);
const formatted = () => Object.assign(new Error('서식이 있는 줄이라 여기서 수정할 수 없어요. 일기에서 수정해 주세요.'), {code:'line_formatted'});
const changed = () => Object.assign(new Error('이 줄이 그사이 바뀌거나 삭제됐어요. 다시 불러온 목록에서 확인해 주세요.'), {code:'line_missing'});

// before → next 차이 하나: {kind:'insert'|'remove'|'replace'|'none', at, text}, 끝에 여러 줄 더함 {kind:'append', at, texts}, 이어진 여러 줄 뺌 {kind:'cut', at, count}. 그 밖은 받지 않는다.
export function lineDiff(before, next) {
  let p = 0;
  while (p < before.length && p < next.length && before[p] === next[p]) p++;
  let s = 0;
  while (s < before.length - p && s < next.length - p && before[before.length - 1 - s] === next[next.length - 1 - s]) s++;
  const gone = before.length - p - s, came = next.length - p - s;
  if (!gone && !came) return {kind:'none', at:p};
  if (!gone && came === 1) return {kind:'insert', at:p, text:next[p]};
  if (gone === 1 && !came) return {kind:'remove', at:p};
  if (!gone && p === before.length) return {kind:'append', at:p, texts:next.slice(p)};
  if (!came) return {kind:'cut', at:p, count:gone};
  if (gone === 1 && came === 1) return {kind:'replace', at:p, text:next[p]};
  throw changed();
}

// 옛 글: 원래 줄(빈 줄 포함)에서 n번째 '보이는 줄'의 자리.
function plainApply(raw, before, diff) {
  const all = raw ? raw.split('\n') : [];
  const seen = [];
  all.forEach((line, i) => { if (line.trim()) seen.push(i); });
  if (seen.length !== before.length) throw changed();
  if (diff.kind === 'replace') all[seen[diff.at]] = diff.text;
  else if (diff.kind === 'remove') all.splice(seen[diff.at], 1);
  else if (diff.kind === 'cut') { for (let i = diff.at + diff.count - 1; i >= diff.at; i--) all.splice(seen[i], 1); }
  else if (diff.kind === 'append') { while (all.length && !all[all.length - 1].trim()) all.pop(); all.push(...diff.texts); }
  else if (diff.kind === 'insert') {
    if (diff.at >= seen.length) { while (all.length && !all[all.length - 1].trim()) all.pop(); all.push(diff.text); }
    else all.splice(seen[diff.at], 0, diff.text);
  }
  const text = all.join('\n');
  return text.trim() ? text : '';
}

const docOf = blocks => cleanDoc({type:'doc', content:blocks});
const plainParagraph = block => block?.type === 'paragraph' && (block.content || []).every(n => n?.type === 'hard_break' || (n?.type === 'text' && !(Array.isArray(n.marks) && n.marks.length)));
const paragraph = text => ({type:'paragraph', attrs:{style:DEFAULT_BODY}, content:[{type:'text', text}]});
// 서식 없는 문단의 줄(hard_break로 나뉜 조각, 빈 조각 포함).
function segments(block) {
  const out = [''];
  for (const n of block.content || []) { if (n.type === 'hard_break') out.push(''); else out[out.length - 1] += n.text || ''; }
  return out;
}
function fromSegments(block, parts) {
  const content = [];
  parts.forEach((text, i) => { if (i) content.push({type:'hard_break'}); if (text) content.push({type:'text', text}); });
  return {...block, content};
}
// 보이는 줄마다 {block, seg} (seg는 서식 없는 문단의 조각 번호, 서식 있는 블록은 -1).
function lineMap(blocks) {
  const map = [];
  blocks.forEach((block, b) => {
    if (plainParagraph(block)) {
      segments(block).forEach((text, seg) => { if (text.trim()) map.push({block:b, seg}); });
      return;
    }
    const lines = dayLines({raw_text:toPlain(docOf([block]))});
    for (let i = 0; i < lines.length; i++) map.push({block:b, seg:-1});
  });
  return map;
}
// 맨 끝에 더하기: 저장된 doc의 블록과 raw_text의 글자를 그대로 두고 뒤에 줄마다 새 문단 하나씩 붙인다. 줄 자리를 짝짓지 않으므로
// 사진·서식 블록이 있거나 글자와 doc의 줄 수가 다른 날에도 된다. 빈 줄 하나를 두는 것은 toPlain의 블록 사이 모양과 같다.
function docAppend(row, texts) {
  const text = texts.join('\n\n');
  const inner = row.doc.doc || row.doc;
  const next = {...inner, content:[...inner.content, ...texts.map(paragraph)]};
  const doc = row.doc.doc ? {...row.doc, doc:next} : next;
  if (!toPlain(doc).endsWith(text)) throw formatted(); // 문서 상한에 걸려 새 문단이 읽히지 않으면 쓰지 않는다
  const old = letters(row).replace(/\s+$/, '');
  return {raw_text:old ? `${old}\n\n${text}` : text, doc};
}
function docApply(row, before, diff) {
  if (diff.kind === 'insert' && diff.at >= before.length) return docAppend(row, [diff.text]);
  if (diff.kind === 'append') return docAppend(row, diff.texts);
  const clean = cleanDoc(row.doc);
  const blocks = clean.doc.content.map(block => JSON.parse(JSON.stringify(block)));
  const map = lineMap(blocks);
  if (map.length !== before.length) throw formatted();
  if (diff.kind === 'insert') {
    blocks.splice(map[diff.at].block, 0, paragraph(diff.text));
  } else {
    // 여러 줄을 뺄 때는 뒤에서부터(앞 줄의 자리가 밀리지 않게).
    for (let i = diff.at + (diff.count || 1) - 1; i >= diff.at; i--) {
      const spot = map[i];
      if (!spot || spot.seg < 0) throw formatted();
      const parts = segments(blocks[spot.block]);
      if (diff.kind === 'replace') parts[spot.seg] = diff.text;
      else parts.splice(spot.seg, 1);
      if (parts.some(text => text.trim())) blocks[spot.block] = fromSegments(blocks[spot.block], parts);
      else blocks.splice(spot.block, 1);
    }
  }
  const doc = docOf(blocks);
  const raw = toPlain(doc);
  return {raw_text:raw.trim() ? raw : '', doc:raw.trim() ? doc : null};
}

export function applyDayLines(row, before, next) {
  const diff = lineDiff(before, next);
  if (diff.kind === 'none') return {raw_text:letters(row), doc:row?.doc ?? null, changed:false};
  const out = cleanDoc(row?.doc) ? docApply(row, before, diff) : {raw_text:plainApply(letters(row), before, diff), doc:null};
  // 만든 글을 다시 줄로 읽어 바라던 줄과 같은지 확인한다(다르면 쓰지 않는다).
  const got = dayLines(out), want = next.map(line => line.trim()).filter(Boolean);
  if (got.length !== want.length || got.some((line, i) => line !== want[i])) throw formatted();
  return {...out, changed:true};
}
