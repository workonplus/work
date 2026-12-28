// TGSEND2 PR4 ②(요청 4636, 설계 docs/design/tg-send-2.md 3.3·3.5절): 텔레그램 주소록 줄의 글자·입력 다듬기(화면 없이 시험). 모양 검사는 DB가 다시 한다.
import {cleanName} from './tg-confirm-model.mjs';

const CONTROL = /[\u0000-\u001f\u007f]/g;
const one = v => String(v ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
export const nameOf = c => cleanName(c?.name);
export const isGroup = c => c?.kind === 'group';
/** 찾은 단체방 한 줄 아래 작은 글: 인원수(이름이 같은 방을 가려 고르게). */
export const foundGroupDesc = g => [Number.isInteger(g?.member_count) ? `${g.member_count}명` : '인원 모름', g?.kind === 'chat' ? '작은 방' : ''].filter(Boolean).join(' · ');
/** 주소록 접는 줄 오른쪽 요약. */
export const bookSum = list => { const rooms = list.filter(isGroup).length, n = list.length - rooms; return rooms ? `${n}명 · 방 ${rooms}` : `${n}명`; };

/** 줄 아래 작은 글: 지금 직책 · 지난 직책 · 별칭 · 텔레그램 이름(다를 때만). */
export function contactDesc(c, orgs = new Map()) {
  const role = r => cleanName([orgs.get(r.org_id), r.title].filter(Boolean).join(' '));
  const roles = Array.isArray(c.roles) ? c.roles : [];
  const tg = cleanName(c.tg_name);
  if (isGroup(c)) return ['단체방', Number.isInteger(c.member_count) ? `${c.member_count}명` : '', (c.aliases || []).length ? `별칭 ${c.aliases.map(cleanName).join(', ')}` : '', tg && tg !== nameOf(c) ? `텔레그램 ${tg}` : ''].filter(Boolean).join(' · ');
  return [
    roles.filter(r => !r.until).map(role).filter(Boolean).join(', '),
    roles.filter(r => r.until).map(role).filter(Boolean).map(x => `전 ${x}`).join(', '),
    (c.aliases || []).length ? `별칭 ${c.aliases.map(cleanName).join(', ')}` : '',
    tg && tg !== nameOf(c) ? `텔레그램 ${tg}` : '',
  ].filter(Boolean).join(' · ');
}
/** 아직 대화의 "예"로 못 보내는 새 줄인가(서버가 정한 시각). 아니면 ''. */
export const waitUntil = (c, now = Date.now()) => (!isGroup(c) && Date.parse(c.trusted_at) > now ? c.trusted_at : '');

/** 고친 칸 → 저장할 값. 틀리면 {error}. roles: [{org_id, title, since?, until?}] — 조직·직책이 둘 다 빈 줄은 뺀다. */
export function contactPatch({name, aliases, roles}) {
  const n = one(name);
  if (!n || [...n].length > 64) return {error: '이름은 1~64자로 써 주세요.'};
  const list = [...new Set(String(aliases ?? '').split(',').map(one).filter(Boolean))];
  if (list.some(a => [...a].length < 2 || [...a].length > 40)) return {error: '별칭은 하나에 2~40자로 써 주세요.'};
  if (list.length > 20) return {error: '별칭은 20개까지 넣을 수 있어요.'};
  const kept = roles.map(r => ({...r, org_id: r.org_id || null, title: one(r.title) || null})).filter(r => r.org_id || r.title);
  if (kept.some(r => [...(r.title || '')].length > 40)) return {error: '직책은 40자까지 쓸 수 있어요.'};
  if (kept.length > 10) return {error: '직책은 10개까지 넣을 수 있어요.'};
  return {body: {name: n, aliases: list, roles: kept}};
}

// [텔레그램 연락처 모두 가져오기](12/28 사용자 결정, 설계 3.6절): 서버가 센 숫자 → 화면 줄·안내. 이름은 오지 않는다.
const num = n => Number(n || 0).toLocaleString('ko-KR');
/** {rows: [{label, sum}], text, add: 넣을 수 있는 사람 수(0이면 [넣기] 단추 없음)} */
export function importView(c) {
  if (!c?.total) return {rows: [], text: '텔레그램 연락처에 사람이 없어요.', add: 0};
  const people = n => `${num(n)}명`;
  const rows = [['텔레그램 연락처', c.total, true], ['이미 있음', c.already, true], ['휴지통에 있어 건너뜀', c.trashed], ['이름이 없어 건너뜀', c.unnamed], ['새로 넣을 사람', c.fresh, true]]
    .filter(([, n, always]) => always || n > 0).map(([label, n]) => ({label, sum: people(n)}));
  if (!c.fresh) return {rows, text: '새로 넣을 사람이 없어요.', add: 0};
  if (c.fresh > c.room) return {rows, text: `주소록은 ${num(c.max)}줄까지예요. 남은 자리가 ${num(c.room)}줄이라 한 명도 넣지 않아요.`, add: 0};
  return {rows, text: '', add: c.import_id ? c.fresh : 0};
}
/** 세지 못한 까닭(tg-send 코드). wait: 텔레그램이 기다리라고 한 초. */
export function countError(code, wait = 0) {
  if (code === 'TG_NOT_CONNECTED') return '텔레그램 연결이 끊겼어요. 위에서 다시 연결해 주세요.';
  if (code === 'TG_BLOCKED') return `텔레그램이 잠시 막았어요. ${wait > 60 ? `${num(Math.ceil(wait / 60))}분` : '조금'} 뒤에 다시 세어 주세요.`;
  if (code === 'RATE_LIMITED') return '너무 자주 세었어요. 한 시간쯤 뒤에 다시 세어 주세요.';
  if (code === 'TG_NO_LIST') return '텔레그램이 연락처를 주지 않았어요. 조금 뒤에 다시 세어 주세요.';
  if (code === 'LIST_TOO_BIG') return '연락처가 10,000명을 넘어 한 번에 가져올 수 없어요.';
  return '연락처를 세지 못했어요. 다시 세어 주세요.';
}
/** 저장 답이 거절일 때(DB 문구). again: 다시 세어야 하나. 모르는 오류(끊김 등)는 같은 명단으로 다시 눌러도 두 번 들어가지 않는다. */
export function importError(why) {
  if (/TOO_MANY/.test(why)) return {text: '그사이 자리가 모자라졌어요. 한 명도 넣지 않았어요.', again: true};
  if (/NOT_FOUND/.test(why)) return {text: '센 지 오래됐어요. 한 명도 넣지 않았어요. 다시 세어 주세요.', again: true};
  return {text: '넣었는지 확인하지 못했어요. 다시 눌러도 두 번 들어가지 않아요.', again: false};
}
export const importedSay = r => `${num(r?.added)}명을 넣었어요.${r?.skipped ? ` 그사이 들어온 ${num(r.skipped)}명은 건너뛰었어요.` : ''}`;
/** 저절로 넣기(설계 3.7절) 한 줄. at: 마지막으로 확인한 때(다듬은 글). 서버가 아직 앞 판이거나 한 번도 안 돌았으면 null — 줄을 그리지 않는다. */
export function autoLine(s, at) {
  if (!s || !Number.isFinite(Date.parse(s.last_at)) || !Number.isInteger(s.added)) return null;
  const last = `마지막 ${at(s.last_at)}`;
  if (s.no_room > 0) return {error: true, text: `텔레그램 연락처의 새 사람 ${num(s.no_room)}명을 넣지 못했어요. 주소록은 ${num(s.max)}줄까지예요 · ${last}`};
  return {error: false, text: `새 연락처는 하루 한 번 저절로 · ${last} · 새로 ${num(s.added)}명`};
}
/** 주소록 안 찾기가 보는 글: 이름·별칭·직책·조직·텔레그램 이름. */
export const lookText = (c, orgs) => `${nameOf(c)} ${contactDesc(c, orgs)}`;
