// REC-말로남기기(요청 #4213): '말로 남기기' 창 규칙(넣을 곳·첫머리 낱말·일기 줄·폰 앱 다리 글·받아쓰기 길).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DESTS, DEST_LABEL, destOf, savedDest, cleanVoice, joinVoice, pickDest, diaryLine, doneText, bridgeVoice, voiceWay, voiceButtonHtml, VOICE_MAX}
  from '../app/voice-model.mjs';
import {isVoiceMessage} from '../app/phone-widget-write.js';

test('넣을 곳 셋, 처음은 일기, 서버에는 일기를 두지 않는다', () => {
  assert.deepEqual(DESTS, ['diary', 'note', 'work']);
  assert.deepEqual(Object.values(DEST_LABEL), ['일기', '노트', '업무 · 기억할 것']);
  assert.equal(destOf(undefined), 'diary');
  assert.equal(destOf('x'), 'diary');
  assert.equal(destOf('work'), 'work');
  assert.equal(savedDest('diary'), null);
  assert.equal(savedDest('note'), 'note');
  assert.equal(doneText('work'), '업무 · 기억할 것에 넣었어요');
});

test('첫머리 낱말: 기억 → 업무 · 기억할 것(낱말 뺌), 잊지 마 → 업무(글 그대로), 노트 → 노트(낱말 뺌), 그 밖은 고른 곳', () => {
  assert.deepEqual(pickDest('기억 자료 두 부 더 챙길 것', 'diary'), {dest: 'work', text: '자료 두 부 더 챙길 것'});
  assert.deepEqual(pickDest('기억할 것, 금요일 회의', 'note'), {dest: 'work', text: '금요일 회의'});
  assert.deepEqual(pickDest('잊지 마 우산', 'diary'), {dest: 'work', text: '잊지 마 우산'});
  assert.deepEqual(pickDest('노트 새 아이디어 하나', 'work'), {dest: 'note', text: '새 아이디어 하나'});
  // 낱말이 더 긴 말의 앞부분이면 걸리지 않는다.
  assert.deepEqual(pickDest('노트북 충전기 챙김', 'diary'), {dest: 'diary', text: '노트북 충전기 챙김'});
  assert.deepEqual(pickDest('기억력이 좋아졌다', 'note'), {dest: 'note', text: '기억력이 좋아졌다'});
  // 낱말만 있으면 고르지 않는다(글이 비지 않게).
  assert.deepEqual(pickDest('노트', 'diary'), {dest: 'diary', text: '노트'});
  assert.deepEqual(pickDest('  오늘 산책 30분 ', 'note'), {dest: 'note', text: '오늘 산책 30분'});
});

test('일기 줄: · 시각 글, 여러 줄은 한 줄', () => {
  assert.equal(diaryLine('저녁 운동 걷기 함', '19:05'), '· 19:05 저녁 운동 걷기 함');
  assert.equal(diaryLine('첫 줄\n둘째 줄', '08:00'), '· 08:00 첫 줄 둘째 줄');
  assert.equal(diaryLine('  ', '08:00'), '');
});

test('글 다듬기·이어 말하기·길이 상한', () => {
  assert.equal(cleanVoice('a\u0007b\r\nc'), 'a b\nc');
  assert.equal([...cleanVoice('가'.repeat(VOICE_MAX + 5))].length, VOICE_MAX);
  assert.equal(joinVoice('앞 말', '뒷말'), '앞 말 뒷말');
  assert.equal(joinVoice('', '뒷말'), '뒷말');
  assert.equal(joinVoice('앞 말', '  '), '앞 말');
});

test('폰 앱 다리 글: voice:text JSON·miss·none만, 다른 모양은 무시', () => {
  assert.deepEqual(bridgeVoice('voice:text:"오늘 \\u003c회의\\u003e 끝"'), {kind: 'text', text: '오늘 <회의> 끝'});
  assert.deepEqual(bridgeVoice('voice:text:"   "'), {kind: 'miss'});
  assert.deepEqual(bridgeVoice('voice:miss'), {kind: 'miss'});
  assert.deepEqual(bridgeVoice('voice:none'), {kind: 'none'});
  for (const bad of ['voice:text:{"a":1}', 'voice:text:oops', 'voice:listen', 'write:open:note', null, 3]) assert.equal(bridgeVoice(bad), null, String(bad));
  assert.equal(isVoiceMessage('voice:text:"a"'), true);
  assert.equal(isVoiceMessage('voice:miss'), true);
  assert.equal(isVoiceMessage('voice:listen'), false);
  assert.equal(isVoiceMessage('voice:missing'), false);
});

test('받아쓰기 길: 받아쓰기 다리가 있는 폰 앱 · 받아쓰기 있는 브라우저 · 그 밖은 없음(단추를 처음부터 그리지 않음)', () => {
  const nav = userAgent => ({navigator: {userAgent}});
  assert.equal(voiceWay(nav('Mozilla/5.0 KPTUAndroid/0.5.51 KPTUVoice/1')), 'app');
  assert.equal(voiceWay(nav('Mozilla/5.0 KPTUAndroid/0.5.51 KPTUVoice/1 WorkOnPlay')), 'app');
  assert.equal(voiceWay({...nav('Mozilla/5.0 KPTUAndroid/0.5.47'), webkitSpeechRecognition: function () {}}), '', '옛 폰 앱은 없음');
  assert.equal(voiceWay({...nav('Mozilla/5.0 Chrome'), webkitSpeechRecognition: function () {}}), 'web');
  assert.equal(voiceWay({...nav('Mozilla/5.0 Chrome'), SpeechRecognition: function () {}}), 'web');
  assert.equal(voiceWay(nav('Mozilla/5.0 Firefox')), '');
  assert.equal(voiceButtonHtml(nav('Mozilla/5.0 Firefox')), '');
  assert.match(voiceButtonHtml({...nav('Mozilla/5.0 Chrome'), webkitSpeechRecognition: function () {}}), /^<button type="button" class="icon-btn journal-voice" data-journal-voice aria-label="말로 남기기"/);
});

test('앱은 녹음하지 않는다: 말로 남기기 파일에 마이크를 쥐는 코드가 없고, 낱말 녹음도 쓰지 않는다', () => {
  for (const f of ['app/voice-model.mjs', 'app/voice-write.js', 'app/voice-put.js', 'app/voice-auto-line.js', 'app/voice-write.css']) {
    const text = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\bMediaRecorder\b|getUserMedia|AudioContext/, f);
  }
  const words = readFileSync(new URL('../app/voice-model.mjs', import.meta.url), 'utf8').match(/export const [A-Z_]+ = '([^']*)'/g).join(' ');
  assert.doesNotMatch(words, /녹음/);
});
