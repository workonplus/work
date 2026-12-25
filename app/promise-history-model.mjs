// 약속 이력 한 장(요청 #4696, 설계 docs/design/ledger-commitment-auto.md 2.2절, 고른 안 docs/design/approved/promise-history.md): 서버 답 → 화면 글·복사 글(순수 함수, DOM·네트워크 없음).
// 서버 함수 app_ledger_promise_history(20261229070000)가 세고 가른다. 여기서는 받은 값을 글로만 바꾸고, 모르는 칸은 비운다(짐작해 채우지 않는다).
// '안 지킴' = 말한 기한이 지났고 지킨 기록이 없음. 저절로 붙은 확인일은 '확인할 때'로 따로 보인다.
import {web2Source, sourceHref, WEB2_SOURCE_NAME} from './ledger-browse-model.mjs';
import {daysLate} from './home-urgent-model.mjs';

export const HISTORY_RPC = '/rest/v1/rpc/app_ledger_promise_history';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const text = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const day = v => (DAY_RE.test(String(v || '')) ? String(v) : '');
const count = v => (Number.isInteger(v) && v > 0 ? v : 0);
// 날짜는 고른 안대로 12/3, 올해가 아니면 25/12/3.
const short = (d, today) => { const [y, m, n] = d.split('-').map(Number); return `${y === Number(today.slice(0, 4)) ? '' : `${String(y).slice(2)}/`}${m}/${n}`; };
const STATE = Object.freeze({late: '안 지킴', waiting: '기다림', kept: '지킴'});
const CLOSED = Object.freeze({fulfilled: '지킴', cancelled: '됐어'});

// 원문 이름: 자동 기록의 제목 꼴 '종류(이름)'이면 이름만, 우리 기록이 아니면 그 원문 제목.
function sourceName(line, src) {
  if (!src) return text(line.source);
  const m = /\(([^()]{1,80})\)\s*$/.exec(text(line.source));
  return [WEB2_SOURCE_NAME[src.kind], m ? m[1].trim() : ''].filter(Boolean).join(' · ');
}
// 서버 답이 그 모양이 아니면 null(부르는 쪽은 '못 읽음'으로 보인다 — '없음'이 아니다).
export function historyView(raw, today) {
  if (!raw || typeof raw !== 'object' || !raw.id || !text(raw.title) || !Array.isArray(raw.lines) || !raw.others) return null;
  const status = String(raw.status || ''), open = status === 'waiting' || status === 'broken';
  const due = day(raw.due), check = day(raw.check), late = open && due ? daysLate(due, today) : 0, who = text(raw.counterparty);
  const lines = raw.lines.filter(l => l && typeof l === 'object').map(l => {
    const src = web2Source(l.location), on = day(l.day), place = text(l.place);
    return {day: on, src, href: src ? '' : sourceHref(l), quotes: (Array.isArray(l.quotes) ? l.quotes : []).map(text).filter(Boolean),
      meta: [on ? short(on, today) : '', place || sourceName(l, src), text(l.by)].filter(Boolean).join(' · '), tag: l.closed ? CLOSED[status] || '' : ''};
  });
  const o = raw.others, sums = [['kept', o.kept], ['late', o.late], ['waiting', o.waiting]].filter(([, n]) => count(n)).map(([k, n]) => `${STATE[k]} ${n}`);
  const when = r => (day(r.due) ? `기한 ${short(r.due, today)}` : day(r.check) ? `확인할 때 ${short(r.check, today)}` : '');
  return {
    id: raw.id, title: text(raw.title), who, open,
    meta: [who, due ? `기한 ${short(due, today)}` : '', check ? `확인할 때 ${short(check, today)}` : ''].filter(Boolean).join(' · '),
    times: count(raw.count) ? `약속 ${raw.count}번` : '', moved: count(raw.delays) ? `기한 ${raw.delays}번 미룸` : '',
    state: status === 'fulfilled' ? '지킴' : status === 'cancelled' ? '됐어' : late > 0 ? `안 지킴 · ${late}일 지남` : '', late: late > 0,
    lines,
    others: {text: sums.join(' · '), rows: (Array.isArray(o.rows) ? o.rows : []).filter(r => r?.id && STATE[r.state])
      .map(r => ({id: r.id, title: text(r.title) || '(제목 없음)', state: r.state, stateText: STATE[r.state], when: r.state === 'kept' ? '' : when(r)}))},
    copy: copyOf(raw, today),
  };
}

// ── [글로 복사]: 정해진 틀(AI 없음). 통화에서 나온 줄과 내부 전략(S2) 줄은 빼고, 몇 건 뺐는지 화면과 알림에 적는다(복사한 글에는 넣지 않는다 — 공문에 그대로 붙이는 글).
// 제목·기한은 서버가 준 copy 값만 쓴다(통화·전략에서 만들어진 제목·기한이면 비어 있다).
const batchim = word => { const c = [...String(word).replace(/[\s'"’”)\]]+$/, '')].at(-1)?.charCodeAt(0) ?? 0; return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : /[013678lmnrLMNR]/.test(String.fromCharCode(c)); };
const korDay = (d, today) => { const [y, m, n] = d.split('-').map(Number); return `${y === Number(today.slice(0, 4)) ? '' : `${y}년 `}${m}월 ${n}일`; };
function copyOf(raw, today) {
  const all = raw.lines.filter(l => l && !l.closed), calls = all.filter(l => l.skip === 'call').length, inner = all.filter(l => l.skip && l.skip !== 'call').length, n = calls + inner;
  const skipped = n ? `${n}건 뺌(${[calls ? '통화' : '', inner ? '내부' : ''].filter(Boolean).join('·')})` : '';
  const title = text(raw.copy?.title), who = text(raw.counterparty), said = all.filter(l => !l.skip).sort((a, b) => (day(a.day) || '9') < (day(b.day) || '9') ? -1 : 1);
  if (!title || !who || !said.length) return {text: '', skipped};
  const first = said[0], at = [day(first.day) ? korDay(first.day, today) : '', text(first.place)].filter(Boolean).join(' ');
  const where = said.length > 1 ? `${at ? `${at} 등 ` : ''}${said.length}차례에 걸쳐 ` : at ? `${at}에${text(first.place) ? '서' : ''} ` : '';
  const out = [`${who}${batchim(who) ? '은' : '는'} ${where}'${title}'${batchim(title) ? '을' : '를'} 약속함.`];
  const dates = [...new Set(said.map(l => day(l.day)).filter(Boolean))];
  if (dates.length > 1) out.push(`약속한 날은 ${dates.map(d => korDay(d, today)).join(', ')}임.`);
  const due = day(raw.copy?.due), open = raw.status === 'waiting' || raw.status === 'broken';
  if (due && open) out.push(due < today ? `기한은 ${korDay(due, today)}이며, ${korDay(today, today)} 현재 지킨 기록이 없음.` : `기한은 ${korDay(due, today)}임.`);
  return {text: out.join(' '), skipped};
}
