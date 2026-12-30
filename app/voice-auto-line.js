// REC-말로남기기(요청 4213, 설계 9절 질문 8 '선택, 기본 꺼짐'): 내 프로필 › 계정 장의 '말하고 바로 넣기' 스위치 줄.
// 켜면 '말로 남기기' 창에서 말하기를 [그만]한 뒤 받아 쓴 글을 3초 뒤 저절로 넣는다(운전 중 누름을 줄이는 선택). 값은 서버 화면 기억 view_prefs.voice_auto(켬 = true, 끔 = 칸 지움) —
// 기기 저장 없음. 받아쓰기를 쓸 수 없는 곳(옛 폰 앱·받아쓰기 없는 브라우저)에서는 줄을 그리지 않는다.
import {groupHtml, switchRow} from './settings-list.mjs';
import {viewPrefs} from './view-prefs.js';
import {voiceWay, AUTO_SECONDS} from './voice-model.mjs';

export async function mountVoiceAutoLine(host, win = window) {
  if (!host || host.querySelector('[data-ps-voice-auto]') || !voiceWay(win)) return null;
  await viewPrefs.load?.().catch?.(() => {});
  const on = viewPrefs.get('voice_auto') === true;
  host.innerHTML = groupHtml(switchRow({label: '말하고 바로 넣기', desc: `말하기를 그만두면 받아 쓴 글을 ${AUTO_SECONDS}초 뒤 저절로 넣어요`, checked: on, attrs: {'data-ps-voice-auto': true}}), {title: '말로 남기기'});
  const box = host.querySelector('[data-ps-voice-auto]');
  box.addEventListener('change', () => { viewPrefs.set('voice_auto', box.checked ? true : null, {rejectable: true}); });
  return box;
}
