// TGSEND2 PR4(요청 #4636): '보낼 글 확인' 칸의 글자·판단(app/tg-confirm-model.mjs)과 보낸 글 까닭(app/tg-send-model.mjs). 지어낸 자료만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanName, fileSize, peopleOf, draftView, confirmError, outcome, plainText, textProblem, editCode, editError, TEXT_MAX} from '../app/tg-confirm-model.mjs';
import {resultLabel, sendLine} from '../app/tg-send-model.mjs';

const preview = people => ['텔레그램에서는 이렇게 보입니다', `받는 곳(${people.length}):`, ...people, '────────', '가상 글', '────────', '확인: …'].join('\n');
const draft = (over = {}) => ({
  draft_id: 'd1', content_hash: 'h1', confirm_level: 'strict', expires_at: '2026-12-18T03:10:00Z', text: '가상 글',
  preview_text: preview(['- 홍길동 · A노조 위원장 (텔레그램: 길동 · …0101)', '- 김가상 (텔레그램: 김가상 · …0102) — 주소록에 없음']),
  recipients: [{name: '홍길동', contact_id: 'c1', id_tail: '0101', status: 'draft'}, {name: '둘째', contact_id: 'c2', id_tail: '0109', status: 'skipped', reason: 'DUPLICATE'},
    {name: '김가상', contact_id: null, id_tail: '0102', status: 'draft'}], ...over});

test('받는 사람: 보낼 사람만, 알아볼 표시는 서버 미리 보기 줄 그대로, 주소록에 없는 사람 알아봄', () => {
  assert.deepEqual(peopleOf(draft()), [
    {name: '홍길동', desc: 'A노조 위원장 (텔레그램: 길동 · …0101)', isNew: false},
    {name: '김가상', desc: '(텔레그램: 김가상 · …0102) — 주소록에 없음', isNew: true},
  ]);
  const fresh = draft({recipients: [{name: '홍길동', contact_id: 'c1', id_tail: '0101', status: 'draft'}], preview_text: preview(['- 홍길동 (텔레그램: 길동 · …0101) — 주소록 새 줄(24시간 안)'])});
  assert.equal(peopleOf(fresh)[0].isNew, true);
  // 줄을 못 알아보면 이름과 끝 네 자리만. 글 안에 비슷한 줄이 있어도 받는 사람으로 읽지 않는다.
  assert.deepEqual(peopleOf(draft({preview_text: ''}))[0], {name: '홍길동', desc: '…0101', isNew: false});
});
test('보이지 않는 글자(글자 차례 뒤집기)는 이름에서 지운다', () => {
  assert.equal(cleanName('홍\u202e길\u200b동'), '홍길동');
  assert.equal(draftView(draft(), [{name: 'a\u202egnp.exe', size: 10, mime: 'application/octet-stream', as: 'file'}]).files[0].name, 'agnp.exe');
});
test('한 칸: 첨부 이름·크기·그림 여부, 확인 전 첨부면 보낼 수 없음, 빠진 사람 수', () => {
  const v = draftView(draft({text: ''}), [{name: '가상.pdf', size: 1468006, mime: 'application/pdf', as: 'file'}, {name: '가상.jpg', size: 2000, mime: 'image/jpeg', as: 'photo'}]);
  assert.deepEqual([v.ready, v.left, v.text, v.isNew], [true, 1, '', true]);
  assert.deepEqual(v.files, [{index: 0, name: '가상.pdf', size: '1.4 MB', photo: false, image: false}, {index: 1, name: '가상.jpg', size: '2 KB', photo: true, image: true}]);
  assert.equal(draftView(draft(), [{pending: true}]).ready, false);
  assert.equal(draftView(draft({confirm_level: 'normal'}), []).isNew, false);
  assert.equal(fileSize(0), '');
});
test('누른 뒤 말은 서버 기록대로: 보냄·일부·못 보냄·보내는 중·만료·안 보냄, 아직 초안이면 없음', () => {
  const now = Date.parse('2026-12-18T03:05:00Z');
  const job = (status, more = {}) => ({id: 'j', status, recipient_count: 2, confirmed_at: '2026-12-18T03:04:00Z', draft_expires_at: '2026-12-18T03:10:00Z', ...more});
  const item = (position, status, reason = null, reason_detail = null) => ({job_id: 'j', position, name: `사람${position}`, status, reason, reason_detail});
  assert.equal(outcome(null, []), null);
  assert.equal(outcome(job('draft', {confirmed_at: null}), [], now), null);
  assert.match(outcome(job('draft', {confirmed_at: null}), [], now + 600000).text, /10분이 지나 보내지 않았어요/);
  assert.match(outcome(job('expired', {confirmed_at: null}), []).text, /10분이 지나/);
  assert.equal(outcome(job('cancelled', {confirmed_at: null}), []).text, '보내지 않았어요.');
  assert.deepEqual(outcome(job('sending'), [item(1, 'sent'), item(2, 'queued')]), {text: '보내는 중 · 1/2명 보냄', going: true, rest: []});
  assert.equal(outcome(job('done'), [item(1, 'sent')]).text, '보냈어요 · 사람1');
  assert.equal(outcome(job('done'), [item(1, 'sent'), item(2, 'sent')]).text, '보냈어요 · 2명');
  assert.deepEqual(outcome(job('done'), [item(2, 'failed', 'PRIVACY'), item(1, 'sent')]), {text: '2명 중 1명에게 보냈어요.', going: false, rest: [{name: '사람2', result: '실패 · 상대가 막음'}]});
  assert.deepEqual(outcome(job('stopped'), [item(1, 'skipped', 'STOPPED', 'CHANGED_FILE')]), {text: '보내지 못했어요.', going: false, rest: [{name: '사람1', result: '보내지 않음 · 파일이 그사이 바뀜'}]});
});
test('거절 코드 → 일상어, 첨부 일부만 감·갔는지 모름은 뭉뚱그리지 않음', () => {
  assert.match(confirmError({serverCode: 'CHANGED'}), /그사이 바뀌었어요/);
  assert.match(confirmError(new Error('x')), /다시 눌러/);
  assert.match(resultLabel('failed', 'ERROR', 'UNCERTAIN'), /갔는지 모름/);
  assert.match(resultLabel('failed', 'ERROR', 'PARTIAL_FLOOD_WAIT'), /일부만 감/);
  assert.equal(resultLabel('failed', 'PRIVACY', 'USER_PRIVACY_RESTRICTED'), '실패 · 상대가 막음');
  assert.equal(sendLine({id: 'j', text: '', files: [{name: 'a.pdf'}, {name: 'b.jpg'}], recipient_count: 1}, []).files, 'a.pdf 외 1');
});

// TGSEND2 PR5: 단체방 초안 — 단체방인지는 서버가 준 종류(peer_kind)로만, 인원수를 모르면 보낼 수 없음.
test('단체방 초안: 단체방 표시·인원수, 인원수를 모르면 ready=false, 끝난 일의 말도 방 말로', () => {
  const room = (members, kind = 'channel') => draft({
    preview_text: preview([`- [단체방] 가상지부 간부방${members === null ? '' : ` · ${members}명`} (텔레그램: 가상지부 간부방 · …0880)`]),
    preview: {recipients: [{item_id: 'i1', tg_name: '가상지부 간부방', ...(members === null ? {} : {member_count: members})}]},
    recipients: [{item_id: 'i1', peer_kind: kind, name: '가상지부 간부방', contact_id: 'c9', id_tail: '0880', status: 'draft'}]});
  const v = draftView(room(12), []);
  assert.deepEqual([v.group, v.members, v.ready, v.isNew], [true, 12, true, false]);
  assert.deepEqual(v.people, [{name: '[단체방] 가상지부 간부방', desc: '12명 (텔레그램: 가상지부 간부방 · …0880)', isNew: false, group: true}]);
  assert.deepEqual([draftView(room(null), []).ready, draftView(room(null), []).members], [false, null]);
  assert.equal(draftView(room(0, 'chat'), []).ready, true);
  // 이름이 '[단체방]'으로 시작하는 사람은 단체방이 아니다(종류로만 정함). 사람 초안은 그대로.
  const fake = draftView(draft({preview_text: preview(['- [단체방] 가짜 (텔레그램: 가짜 · …0101)']), recipients: [{peer_kind: 'user', name: '[단체방] 가짜', contact_id: 'c1', id_tail: '0101', status: 'draft'}]}), []);
  assert.deepEqual([fake.group, fake.members, fake.ready, !!fake.people[0].group], [false, null, true, false]);
  assert.deepEqual([draftView(draft(), []).group, draftView(draft(), []).ready], [false, true]);
  const job = {id: 'j1', status: 'done', recipient_count: 1, confirmed_at: 'x'};
  assert.equal(outcome(job, [{job_id: 'j1', position: 1, name: '가상지부 간부방', status: 'sent', peer_kind: 'channel'}]).text, '보냈어요 · [단체방] 가상지부 간부방');
  assert.deepEqual(outcome(job, [{job_id: 'j1', position: 1, name: '가상지부 간부방', status: 'failed', reason: 'GONE', peer_kind: 'chat'}]).rest, [{name: '가상지부 간부방', result: '실패 · 나간 방이거나 없는 방'}]);
  assert.equal(resultLabel('failed', 'CHANGED', 'CHANGED_GROUP', true), '실패 · 방 인원이 그사이 많이 늘어 보내지 않음 — Claude에게 다시 보내 달라고 하세요');
  assert.equal(resultLabel('failed', 'PRIVACY', 'CHAT_WRITE_FORBIDDEN', true), '실패 · 이 방에 글을 쓸 수 없음');
  assert.equal(resultLabel('failed', 'TG_BLOCKED', 'SLOWMODE_WAIT_30', true), '실패 · 방이 느린 모드 — 조금 뒤 다시');
  assert.equal(resultLabel('failed', 'GONE', ''), '실패 · 없는 계정');
  const line = sendLine({id: 'j1', text: '가상', recipient_count: 1}, [{job_id: 'j1', position: 1, name: '가상지부 간부방', status: 'sent', peer_kind: 'channel'}]);
  assert.deepEqual([line.sum, line.people], ['단체방에 보냄', [{name: '[단체방] 가상지부 간부방', result: '보냄'}]]);
});

test('글 고치기: 서버가 된다고 한 초안만, 글자 수는 서버처럼 글자로 세고 빈 글은 파일이 있을 때만', () => {
  assert.equal(draftView(draft(), []).canEdit, false); // 서버가 아직 옛 판
  assert.equal(draftView(draft({editable: true}), []).canEdit, true);
  assert.equal(plainText(' \n 가\r\n나\t\n'), '가\n나');
  assert.equal(textProblem('\n ', false), '보낼 글이 비었어요.'); assert.equal(textProblem('', true), '');
  assert.equal(textProblem('😀'.repeat(TEXT_MAX)), ''); assert.match(textProblem('가'.repeat(TEXT_MAX + 1)), /4,097자 \(4,096자까지\)/);
});
test('글 고치기 거절: 서버 글자 → 이름, 함수가 없으면 준비 중, 됐는지 모르면 빈 이름. 늘 쓴 글이 남았다고 말한다', () => {
  assert.equal(editCode({status: 409, message: 'CHANGED'}), 'CHANGED'); assert.equal(editCode({serverCode: 'DRAFT_EXPIRED', message: 'edit'}), 'DRAFT_EXPIRED');
  assert.equal(editCode({status: 404, message: 'Could not find the function'}), 'NOT_READY'); assert.equal(editCode({code: 'network_error', message: '네트워크'}), '');
  assert.match(editError('NOT_READY'), /아직 준비 중/); assert.match(editError(''), /저장하지 못했어요\. 쓴 글은 그대로/); assert.match(editError('CHANGED'), /저장하지 못했어요/);
});
