// 첫 화면이 드러난 뒤에 시작하는 일(loader-v2.js가 첫 화면을 보인 다음 부른다 — 첫 화면 전 프로그램 사슬 밖).
// 하는 일·차례는 loader-v2.js에 있을 때와 같다. viewLoader = window.KPTUViewLoader, defer = 쉬는 틈에 부르기(loader-v2.js와 같은 것).
export function startAfterFirstScreen(window, viewLoader, defer) {
  const {navigator, location} = window;
  // PERF-첫로딩 ③(S61-32): 원장 사본 갱신·자동 기록·겹침 알림은 화면 없는 뒤 기능이라 첫 화면을 드러낸 뒤에 부른다(전에는 첫 화면 프로그램보다
  // 먼저 받기 시작해 느린 폰에서 첫 화면 파일과 같은 연결을 다퉜다). 하는 일·서로의 순서는 그대로다.
  // 원장 Drive 사본 자동 갱신(원장이 바뀌면 10분 묶어 한 번, 열 때 하루 넘었으면 한 번, LEDGER-자동기록). 기다리지 않는다.
  // LEDGER-자동기록 3단계: 저장 뒤 원장 자동 기록 호출(몇 분 묶어 한 번, 화면 표시 없음). 기다리지 않는다.
  import('./ledger-auto.js').catch(err=>console.warn('ledger auto load failed',err?.name||'Error'));
  // APP-다시열림: 폰 앱이면 알림·링크로 들어올 때 자리만 옮기는 길(KPTUAppNav)을 붙인다. 웹은 기록 주소로 열 때만.
  if(/KPTUAndroid/i.test(navigator.userAgent||'')||/[?&](rec|event|meeting)=/.test(location.search))import('./phone-reopen.js').catch(err=>console.warn('phone reopen load failed',err?.name||'Error'));
  // S70-76 LIB-드라이브늘같게: 앱 어디서든 자료실 폴더·자료 연결을 바꾸면 그 자리에서 서버에 '드라이브도 같게'(workspace-drive drive-mirror auto). 기다리지 않는다.
  import('./drive-follow.mjs').then(m=>m.mountDriveFollow()).catch(err=>console.warn('drive follow load failed',err?.name||'Error'));
  // PRIVACY-백업안내(S66-01): 가입 뒤 한 번만 '내 기록 백업' 안내 줄, 매주 자동 백업이 켜져 있으면 2분 뒤 7일 지났는지 보고 한 번. 기다리지 않는다.
  import('./record-backup.js').then(m=>m.startRecordBackup()).catch(err=>console.warn('record backup load failed',err?.name||'Error'));
  // APP-폰앱새로 ②: 폰 앱(KPTUAndroid)의 [공유]로 받은 것을 정리함 확인 줄로 넣는다. 앱이 아니면 아무것도 하지 않는다. 첫 화면이 뜬 뒤 붙인다(시작 화면 이동과 겹치지 않게). 기다리지 않는다.
  import('./basket-share.js').catch(err=>console.warn('share intake load failed',err?.name||'Error'));
  // APP-폰앱새로 ③: 폰 앱이면 위젯 자동 로그인 다리(phone-widget-auth.js)를 붙인다. 로그인된 화면에서만 여기까지 온다. 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-widget-auth.js').catch(err=>console.warn('widget auth load failed',err?.name||'Error'));
  // WIDGET-여러개 ①: 폰 앱 홈 위젯 [업데이트]·[할 일]·[노트] 칸이 여는 쓰기 창(?write= 또는 앱 다리 write:open). 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-widget-write.js').catch(err=>console.warn('widget write load failed',err?.name||'Error'));
  // APP-당겨서새로고침: 폰 앱이면 맨 위에서 당겨 새로고침을 켜고 끄는 다리(pull:on/off)와 저장 안 한 글 확인을 붙인다. 앱이 아니면 아무것도 하지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-pull-refresh.js').catch(err=>console.warn('pull refresh load failed',err?.name||'Error'));
  // APP-폰알림 N4: 폰 앱이면 이 폰이 알림을 '받는 중'일 때 다시 등록해 바뀐 폰 주소·마지막 시각을 맞춘다(phone-push-settings.js). 앱이 아니면 아무것도 하지 않는다. 기다리지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./phone-push-settings.js').then(m=>m.startDeviceSync(window)).catch(err=>console.warn('phone push sync load failed',err?.name||'Error'));
  // MTG-기록겹침거르기 3단계: 프로젝트 기록·사업 보고 저장 직후 겹침 알림(저장 뒤 확인, 실패하면 아무것도 안 보임). 기다리지 않는다.
  import('./overlap-check.js').catch(err=>console.warn('overlap check load failed',err?.name||'Error'));
  import('./mobile-modal-history.js').catch(()=>{});
  // APP-뒤에서올리기 PR-2(S58-12): 폰 앱이면 앱에 한 번 묻는다(up:hello, app-upload.js) — 앱이 뒤에서 올리다 멈춘 묶음은 이 물음에 다시 걸린다(화면을 닫았다 열어도 이어 올림). 화면이 닫힌 사이 끝났거나 멈춘 묶음이 있으면 자료실 올리기 부품을 불러 그 끝을 알린다. 옛 앱은 답하지 않는다(아무 일 없음). 기다리지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))import('./app-upload.js').then(async m=>{const up=m.appUpload(window);await up.ready();if(up.known()&&up.jobs().length)await viewLoader.load('library')}).catch(err=>console.warn('app upload hello failed',err?.name||'Error'));
  // SPEED(12/28): 첫 화면 뒤 읽기 차례표(read-turns.mjs)를 붙인다.
  import('./read-turns.mjs').then(m=>m.installTurns(window)).catch(err=>console.warn('read turns',err?.name||'Error'));
  // UI-기다림표시통일 ⑤: 첫 화면이 다 뜬 뒤 쉬는 틈에 메뉴 화면 프로그램을 미리 받아 둔다(받기만, 실행 안 함 — 처음 눌러도 '불러오는 중'이 거의 안 보이게).
  // 기기 저장 없음: 브라우저 기본 캐시만 쓴다.
  defer(()=>viewLoader.warm?.(),{timeout:8000});
  // SPEED-SWITCH(12/28 속도 요청): 그 뒤 쉬는 틈마다 자주 쓰는 메뉴 화면을 하나씩 미리 열어 둔다(읽기 차례표 read-turns.mjs를 붙인 뒤 open-ahead.mjs — 조용할 때만, 잠긴 화면·기능 없는 화면은 빼고, 켤 때 한 번).
  defer(()=>import('./open-ahead.mjs').then(m=>m.startAhead(window)).catch(err=>console.warn('open ahead load failed',err?.name||'Error')),{timeout:8000});
  // OD-미리받기: 첫 화면이 다 뜬 뒤 한가할 때 원드라이브 연결 확인·이번 달 목록·작은 그림 몇 장을 뒤에서 받아 둔다(기다리지 않음, 화면 없음).
  defer(()=>import('./od-warm.js').catch(err=>console.warn('onedrive warm load failed',err?.name||'Error')),{timeout:5000});
  // PLANTFIND ①(요청 4187): 폰 앱이면 뒤에서 폰 사진의 '식물' 낱말을 같은 원드라이브 사진에도 잇는다(photo-twin-words.js, 20초 뒤 시작, 화면 없음). 앱이 아니면 불러오지 않는다.
  if(/KPTUAndroid/i.test(navigator.userAgent||''))defer(()=>import('./photo-twin-words.js').catch(err=>console.warn('photo twin words load failed',err?.name||'Error')),{timeout:8000});
}
