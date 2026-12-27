// BRIEF-브리핑룸 ③ 화면 모델(설계 docs/design/brief-room.md 6절, 시안 docs/design/mockups/brief-room.html). DOM·네트워크 없음.
// SUMMARY-자료요약노트 ③: 화면(brief-room.js)은 없어졌다. ④: 쓰이지 않던 부분(목록·고르기·삭제·원문 주소·다시 만들기 단추 글자)은 정리했고,
// 남은 것은 AI 요약 작업의 진행·실패 줄 글자(rowState·errorLine·makingLine)와 [노트로 보관]·밑줄 출처 모양(archiveNote·briefSource)이다. 결과는 이제 노트로 가서 작업 표 brief는 비어 있다.
export const BRIEF_POLL_MS = 4000;
export const BRIEF_STALE_MS = 30 * 1000;   // 서버 brief-run.mjs BRIEF_STALE_MS와 같은 값
export const BRIEF_SELECT = 'id,document_id,status,stage,step_no,step_total,page_count,error_code,created_at,updated_at,finished_at,lease_until';
const ERRORS = Object.freeze({
  no_text: '글자를 읽을 수 없는 파일이에요',
  unsupported: '요약할 수 없는 형식이에요',
  too_large: '너무 큰 파일이에요',
  ai_monthly_cap: '이번 달 AI 사용 한도를 다 썼어요',
  usage_unavailable: 'AI 사용 기록을 확인하지 못했어요',
  ai_not_configured: 'AI 설정을 확인하지 못했어요',
  locked: '암호가 걸린 파일이라 읽을 수 없어요',
  read_failed: '파일을 끝까지 읽지 못했어요',
  note_failed: '요약 노트를 만들지 못했어요',
});
export const errorLine = code => ERRORS[code] || '요약을 만들지 못했어요';

const EXT = /\.([a-z0-9]{1,6})$/i;
/** 형식 꼬리표(PDF·HWP·DOC·…). */
export function fileBadge(name = '', mime = '') {
  const e = (String(name).match(EXT)?.[1] || '').toLowerCase();
  if (e === 'pdf' || mime === 'application/pdf') return 'PDF';
  if (e === 'hwp' || e === 'hwpx') return 'HWP';
  if (['doc', 'docx', 'odt', 'rtf'].includes(e)) return 'DOC';
  if (['ppt', 'pptx', 'odp'].includes(e)) return 'PPT';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(e)) return 'XLS';
  if (['txt', 'md'].includes(e)) return 'TXT';
  return e ? e.toUpperCase().slice(0, 4) : '파일';
}

/** 진행 중인데 서버가 멈춘 것(화면이 이어 달라고 부탁할 때). 서버 isStalled와 같은 기준. */
export function isStalled(row, nowMs) {
  if (!row || (row.status !== 'queued' && row.status !== 'running')) return false;
  const lease = row.lease_until ? Date.parse(row.lease_until) : 0;
  const upd = row.updated_at ? Date.parse(row.updated_at) : 0;
  return lease <= nowMs && nowMs - upd >= BRIEF_STALE_MS;
}

/**
 * 목록 한 줄의 상태. row = 그 자료의 가장 최근 브리핑 행(없으면 null).
 * @returns {{kind:'start'|'making'|'done'|'failed', text:string, date:string}}
 */
export function rowState(row, now = new Date()) {
  if (!row) return { kind: 'start', text: '', date: '' };
  if (row.status === 'queued' || row.status === 'running') {
    const n = Number(row.step_no) || 0, t = Number(row.step_total) || 0;
    // read 단계(큰 파일 나눠 읽기)는 '파일 읽기 n/t', 그 뒤는 '만드는 중 n/t'.
    const word = row.stage === 'read' ? '파일 읽기' : '만드는 중';
    return { kind: 'making', text: t ? `${word} ${Math.min(n, t)}/${t}` : '만드는 중', date: '' };
  }
  if (row.status === 'done') return { kind: 'done', text: '', date: '' };   // 결과는 노트로 갔다
  return { kind: 'failed', text: errorLine(row.error_code), date: '' };
}

// S67-37: 본문을 못 읽어 미리보기 글자(파일 앞부분)만으로 만든 브리핑이면 결과 위에 한 줄.
export const PARTIAL_LINE = '파일 앞부분만 읽고 만든 요약이에요';
export const partialLine = brief => (brief && brief.partial === 'preview' ? PARTIAL_LINE : '');
// S68-56(사용자 11/23 15:06·15:12 "챙길 일에 집착하지 마 / 미리 정해 놓은 칸에 우겨넣지 말고 걍 요약"):
// 보기 = 요지 1~3줄(옅은 띠) → AI가 자료 짜임대로 정한 소제목별 항목(앞 SHOW_N개 소제목만 펼침, 나머지 접힘) → 원문 인용(접힘).
// 칸 이름(챙길 일·우리 조직 관련·대응할 것)은 화면이 정하지 않는다. '우리 관련'은 항목 옆 작은 표시만(서버가 확실할 때만 남김).
export const GIST_TITLE = '요지';
export const QUOTES_TITLE = '원문 인용';
export const OURS_TAG = '우리 관련';
const strs = v => (Array.isArray(v) ? v.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim()) : []);
const str = v => (typeof v === 'string' ? v.trim() : '');
const pageOf = p => (Number.isInteger(p) && p > 0 ? p : null);

// 옛 형식 칸 → 소제목. 옛 칸 이름을 그대로 쓰되(v1 화면 이름의 짧은 꼴), '챙길 일'처럼 해석을 붙이지 않는다.
const LEGACY_TITLES = Object.freeze({ touches: '닿는 것', orgs: '닿는 것', todos: '할 일·기한·숫자', conflicts: '부딪히는 대목', counters: '부딪히는 대목' });
const item = text => ({ text, page: null, ours: false });

/**
 * 브리핑 보기 모델. v3(S68-56)는 그대로, 옛 형식(v1: 글 줄 칸, v2: S68-45 칸)은 읽을 때만 같은 모양으로 옮긴다(저장된 행은 바꾸지 않음).
 * @returns {{gist: string[], sections: {title:string, items:{text:string,page:number|null,ours:boolean}[]}[], quotes: {text:string,speaker:string,heading:string,page:number|null}[], legacy: boolean}}
 */
export function briefView(brief) {
  const b = brief && typeof brief === 'object' ? brief : {};
  const legacy = b.v !== 3;
  let gist = strs(legacy ? (b.v === 2 ? b.glance : []) : b.gist).slice(0, 3);
  if (!gist.length && str(b.lead)) gist = [str(b.lead)];
  let sections;
  if (!legacy) {
    sections = (Array.isArray(b.sections) ? b.sections : []).map(sec => ({
      title: str(sec?.title),
      items: (Array.isArray(sec?.items) ? sec.items : []).filter(it => it && str(it.text)).map(it => ({ text: str(it.text), page: pageOf(it.page), ours: it.ours === true })),
    })).filter(sec => sec.items.length);
  } else if (b.v === 2) {
    const objs = v => (Array.isArray(v) ? v.filter(o => o && typeof o === 'object') : []);
    sections = [
      { key: 'todos', items: objs(b.todos).filter(t => str(t.text)).map(t => item(str(t.due) ? `${str(t.due)} · ${str(t.text)}` : str(t.text))) },
      { key: 'orgs', items: objs(b.orgs).filter(o => str(o.text)).map(o => item(str(o.name) ? `${str(o.name)} · ${str(o.text)}` : str(o.text))) },
      { key: 'counters', items: objs(b.counters).filter(c => str(c.claim)).map(c => item(str(c.reply) ? `${str(c.claim)} → ${str(c.reply)}` : str(c.claim))) },
    ].filter(x => x.items.length).map(x => ({ title: LEGACY_TITLES[x.key], items: x.items }));
  } else {
    sections = ['touches', 'todos', 'conflicts'].map(k => ({ title: LEGACY_TITLES[k], items: strs(b[k]).map(item) })).filter(x => x.items.length);
  }
  const quotes = (Array.isArray(b.quotes) ? b.quotes : [])
    .filter(q => q && typeof q.text === 'string' && q.text)
    .map(q => ({ text: q.text, speaker: str(q.speaker), heading: str(q.heading), page: pageOf(q.page) }));
  return { gist, sections, quotes, legacy };
}

/** 시작 응답 오류 코드 → 한 줄. */
export function startError(code) {
  if (code === 'ai_monthly_cap') return '이번 달 AI 사용 한도를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.';
  if (code === 'not_found') return '자료를 찾을 수 없어요';
  return '요약을 시작하지 못했어요. 잠시 뒤 다시 눌러 주세요.';
}

// S69-86 BRIEF-밑줄노트(사용자 11/25 00:50 "브리핑 밑줄 저장, 답글 달기(노트에 메모로 저장), 보관(노트로 보관) … 브리핑룸에서 없애도 파생 저장은 남기게").
// 밑줄·답글·보관 노트는 모두 글을 복사해 넣는다(브리핑·자료를 가리키는 연결 없음 — 지워도 남는다). 출처는 '브리핑 · 날짜 · 자료 이름' 글자로만.
// 원래 주소(Drive)는 넣지 않는다: 자료까지 삭제하면 Drive 파일이 휴지통으로 가 주소가 죽기 때문. 다시 찾아가는 길은 노트 › 밑줄 [원문에서 보기]뿐이고,
// 브리핑이 사라졌으면 그 길만 꺼진다(알림 한 줄).
export const BRIEF_MEDIA = '자료 요약';
export const ARCHIVE_LABEL = '노트로 보관';
export const BRIEF_GONE = '원래 요약이 없어요 · 밑줄은 그대로 남아 있어요';
/** 밑줄 출처(text-highlights cleanSource 모양). source_id = 자료(app_documents.id) — 브리핑을 다시 만들어도 같은 자료면 같은 밑줄을 찾는다. */
export function briefSource(doc, row) {
  if (!doc?.id) return null;
  return { type: 'brief', id: doc.id, title: String(doc.title || doc.file_name || '이름 없는 자료'), media: BRIEF_MEDIA, date: row?.finished_at || row?.updated_at || null, url: null };
}
const kstDay = iso => { const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return ''; const d = new Date(t + 9 * 3600e3); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const quoteLines = text => String(text).trim().split('\n').map(l => `> ${l}`).join('\n');
/**
 * [노트로 보관]: 브리핑 한 장(요지·소제목별 줄·원문 인용) + 이 자료에서 저장한 밑줄(메모 포함)을 노트 한 장(마크다운)으로.
 * @param {{doc:object, row:object, marks?:object[]}} a  row = app_document_briefs 줄(brief·finished_at·page_count), marks = 이 자료 밑줄(새 것이 위)
 * @returns {{title:string, raw_text:string}|null}
 */
export function archiveNote({ doc, row, marks = [] } = {}) {
  if (!doc?.id || !row?.brief) return null;
  const name = String(doc.title || doc.file_name || '이름 없는 자료').trim();
  // S70-27: 손으로 고친 한 장이 있으면 그것을 보관한다(화면에 보이는 글 그대로).
  const v = briefView(row.edited && typeof row.edited === 'object' && !Array.isArray(row.edited) ? row.edited : row.brief);
  const out = [`출처: ${[BRIEF_MEDIA, kstDay(row.finished_at || row.updated_at), name].filter(Boolean).join(' · ')}`];
  const meta = [fileBadge(doc.file_name, doc.mime_type), row.page_count ? `${row.page_count}쪽` : ''].filter(Boolean).join(' · ');
  if (meta) out[0] += ` (${meta})`;
  if (v.gist.length) out.push(`## ${GIST_TITLE}\n\n${v.gist.join('\n\n')}`);
  for (const sec of v.sections) {
    const lines = sec.items.map(it => `- ${it.text}${it.ours ? ` (${OURS_TAG})` : ''}${it.page ? ` · ${it.page}쪽` : ''}`).join('\n');
    out.push(sec.title ? `## ${sec.title}\n\n${lines}` : lines);
  }
  if (v.quotes.length) {
    out.push(`## ${QUOTES_TITLE}\n\n${v.quotes.map(q => {
      const tail = [q.speaker, q.page ? `${q.page}쪽` : '', q.heading].filter(Boolean).join(' · ');
      return `${quoteLines(`“${q.text}”`)}${tail ? `\n\n— ${tail}` : ''}`;
    }).join('\n\n')}`);
  }
  const hl = (Array.isArray(marks) ? marks : []).filter(h => h && typeof h.quote === 'string' && h.quote.trim()).slice().reverse();
  if (hl.length) out.push(`## 밑줄 ${hl.length}\n\n${hl.map(h => `${quoteLines(h.quote)}${h.memo ? `\n\n메모: ${String(h.memo).trim()}` : ''}`).join('\n\n')}`);
  return { title: `${BRIEF_MEDIA} · ${name}`.slice(0, 80), raw_text: out.join('\n\n') };
}

// ④: 자료 줄·'자료 요약' 폴더 맨 위의 '만드는 중 n건' 한 줄(끝나면 노트가 목록에 생기고 줄은 사라짐). 0건이면 줄 없음.
export const makingLine = n => (Number.isInteger(n) && n > 0 ? `요약 만드는 중 ${n}건` : '');
export const countMaking = rows => (Array.isArray(rows) ? rows : []).filter(r => r && (r.status === 'queued' || r.status === 'running')).length;
