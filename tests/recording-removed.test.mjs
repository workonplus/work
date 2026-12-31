// V93-RM1(요청 #3872, 2026-12-09 사용자 결정 '녹음 기능 전체 삭제 — 녹음은 앱 밖에서만 한다'):
// 앱 안에서 녹음하는 기능(노트북 녹음·폰 앱 녹음·녹음 띠·[녹음] 단추·마이크 권한)이 화면·경로·불러오기·폰 앱 어디에도 없다.
// 2026-12-09 11:35 사용자 결정 '지워': 올린 녹음 파일을 글로 바꾸는(전사) 화면 코드도 함께 없다.
// 이미 저장된 녹음 파일·회의 결과·회의록 전문(데이터)은 지우지 않으므로 그 자료를 보여 주는 길은 남는다(이 시험은 '녹음하는 길'만 본다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const has = p => existsSync(new URL(p, root));

test('녹음기 파일은 없다(화면·폰 앱)', () => {
  for (const f of [
    'app/meeting-recorder.js', 'app/meeting-recorder.css', 'app/meeting-recorder-model.mjs',
    'app/phone-recorder.js', 'app/phone-recorder.css', 'app/phone-recorder-core.mjs',
    'android-app/app/src/main/java/kr/or/kptu/work/RecorderService.kt',
    'android-app/app/src/main/java/kr/or/kptu/work/RecordHub.kt',
    'android-app/app/src/main/java/kr/or/kptu/work/RecordStore.kt',
    'android-app/app/src/main/java/kr/or/kptu/work/RecordRules.kt',
  ]) assert.equal(has(f), false, f);
});

test('앱 껍데기는 녹음기를 불러오지 않는다', () => {
  const loader = read('app/loader-v2.js');
  assert.doesNotMatch(loader, /meeting-recorder|phone-recorder/);
  assert.match(loader, /import\('\.\/meeting-join\.js'\)/, '보고 합치기(녹음과 무관)는 그대로');
  assert.doesNotMatch(read('app/index.html'), /recPendingLine|rec-pending/, "'끝나지 않은 녹음' 줄 자리 없음");
});

test('사업 관리 [+] 메뉴는 [새 사업 보고] / [사업영역 관리]뿐이고 [녹음] 줄이 없다', () => {
  const team = read('app/team.js');
  assert.doesNotMatch(team, /data-report-rec|recorderItem|KPTUMeetingRecorder|KPTUPhoneRecorder/);
  assert.match(team, /data-report-new>새 사업 보고<\/button>'\)\+word\('<hr class="biz-add-sep" role="separator"><button type="button" class="row-act biz-add-quiet" data-report-areas>사업영역 관리/);
  assert.doesNotMatch(read('app/meeting-ui.css'), /data-report-rec/);
});

test('사업 보고 창 머리 줄에 [녹음]이 없다(고치는 중 머리 줄은 [취소][저장])', () => {
  const mrd = read('app/meeting-round-detail.js');
  assert.doesNotMatch(mrd, /mrdRecordBtn|mrd-record-btn|mrdPaintRecord|KPTUMeetingRecorder/);
  assert.match(mrd, /<div class="mrd-head-ends head-btns"><button id="mrdMore"/);
});

// app/ 아래(밖에서 가져온 라이브러리 폴더 제외)에서 마이크를 쥐는 코드가 없다.
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (/^(markdown-lib|editor-lib|pdf-lib|hwp-lab)$/.test(name) || /-\d+\.\d+\.\d+$/.test(name)) continue;
      walk(p, out);
    } else if (/\.(m?js|html)$/.test(name)) out.push(p);
  }
  return out;
}
// 예외 하나(STUDY-TAB, 사용자 결정 2026-12-30): 영어 말하기 연습의 답 녹음. 마이크를 쥐는 곳은 app/study/mic.js 한 파일이고, 소리는 받아쓰기 요청에만 싣고 저장하지 않는다.
const STUDY_MIC = 'app/study/mic.js';
test('app/에 마이크를 쥐거나 녹음하는 코드가 없다(MediaRecorder·getUserMedia) — 공부 말하기 연습 한 파일만 예외', () => {
  const files = walk(new URL('app', root).pathname);
  assert.ok(files.length > 100);
  for (const f of files) if (!f.endsWith(`/${STUDY_MIC}`)) assert.doesNotMatch(readFileSync(f, 'utf8'), /\bMediaRecorder\b|getUserMedia/, f);
  // 그 파일을 부르는 곳은 말하기 화면 하나, 소리를 파일로 올리는 길이 없다(기기 저장은 브라우저 저장 검사가 앱 전체에서 막는다).
  const users = files.filter(f => /study\/mic\.js|\.\/mic\.js/.test(readFileSync(f, 'utf8'))).map(f => f.slice(f.indexOf('/app/') + 1));
  assert.deepEqual(users, ['app/study/speak.js']);
  assert.doesNotMatch(read(STUDY_MIC) + read('app/study/speak.js'), /\bcaches\b|library-upload|\/storage\/v1|\.download\b|fetch\(/);
});

test('폰 앱은 녹음 부품·녹음 서비스·녹음 위젯 칸이 없고, 마이크 권한은 받아쓰기(요청 #5457)와 영어 말하기에만(둘 다 2026-12-30 사용자 결정) github 판만 쓴다', () => {
  for (const m of ['android-app/app/src/main/AndroidManifest.xml', 'android-app/app/src/play/AndroidManifest.xml']) {
    const x = read(m);
    assert.doesNotMatch(x, /FOREGROUND_SERVICE_MICROPHONE|RecorderService|RecordActionActivity|foregroundServiceType="microphone"/, m);
  }
  assert.equal([...read('android-app/app/src/main/AndroidManifest.xml').matchAll(/android\.permission\.RECORD_AUDIO/g)].length, 1);
  assert.match(read('android-app/app/src/play/AndroidManifest.xml'), /android\.permission\.RECORD_AUDIO" tools:node="remove"/);
  // 소리를 받거나 파일로 만드는 부품은 어디에도 없고, 마이크 권한을 다루는 코드는 VoiceLive.kt(받아쓰기)와 WebMic.kt(웹 화면의 말하기 연습에 빌려 주기) 두 파일이다.
  const kt = dir => (has(dir) ? readdirSync(new URL(dir, root), {recursive: true}).filter(f => /\.(kt|java)$/.test(f)).map(f => `${dir}/${f}`) : []);
  const code = ['main', 'github', 'play'].flatMap(f => kt(`android-app/app/src/${f}/java`));
  assert.ok(code.length > 20);
  for (const f of code) {
    assert.doesNotMatch(read(f), /android\.media\.MediaRecorder|\bMediaRecorder\(|AudioRecord|AudioPlaybackCapture/, f);
    if (!f.endsWith('/VoiceLive.kt')) assert.doesNotMatch(read(f), /create(?:OnDevice)?SpeechRecognizer/, f);
    if (!/\/(VoiceLive|WebMic)\.kt$/.test(f)) assert.doesNotMatch(read(f), /permission\.RECORD_AUDIO/, f);
  }
  const main = read('android-app/app/src/main/java/kr/or/kptu/work/MainActivity.kt');
  assert.doesNotMatch(main, /RecordHub|"rec:|RECORD_AUDIO/);
  assert.equal(has('android-app/app/src/main/res/drawable/widget_tile_record.xml'), false);
  assert.doesNotMatch(read('android-app/app/src/main/java/kr/or/kptu/work/WidgetActions.kt'), /\bRECORD\b/);
});

// 2026-12-09 11:35 사용자 결정 '지워'(올린 녹음 파일을 글로 바꿔 주는 기능도 같이 지움). 화면·메뉴는 S61-5에 빠졌고, 남은 화면 쪽 전사 코드까지 없앤다.
// 서버 함수(Edge meeting-transcribe)는 보고 잇기·합치기가 계속 쓰므로 남는다 — 화면이 부르는 것은 join_* 뿐이어야 한다.
const TRANSCRIBE_NAMES = /\b(isAudioFile|audioCheck|durationText|transcribeFailText|TRANSCRIBE_DISCONNECTED|TRANSCRIBE_EXT|MAX_AUDIO_FILE|MAX_AUDIO_SECONDS|watchServerJob|progressNote|STAGE_STEP|requestFail|OFFLINE_START_TEXT|OPEN_FAIL_TEXT|DISCARD_ASK|discardDoneText|stoppedLineText|STOP_CLOSED_TEXT|meetingDoneNotice)\b/;
test('녹음 파일을 글로 바꾸는 화면 코드(소리 파일 판별·전사 실패 글·전사 작업 지켜보기)가 app/에 없다', async () => {
  for (const f of walk(new URL('app', root).pathname)) assert.doesNotMatch(readFileSync(f, 'utf8'), TRANSCRIBE_NAMES, f);
  const model = await import('../app/meeting-transcript-model.mjs');
  for (const gone of ['isAudioFile', 'audioCheck', 'durationText', 'transcribeFailText', 'TRANSCRIBE_EXT', 'MAX_AUDIO_FILE']) assert.equal(gone in model, false, gone);
  const job = await import('../app/meeting-server-job.mjs');
  for (const gone of ['watchServerJob', 'progressNote', 'STAGE_STEP', 'requestFail', 'failText', 'canRetry', 'DISCARD_ASK', 'meetingDoneNotice']) assert.equal(gone in job, false, gone);
  // 보고 잇기·합치기 글은 그대로.
  for (const keep of ['joinFailText', 'joinErrorCode', 'joinUnknown', 'undoFailText', 'joinCanRetry', 'SERVER_TEXT']) assert.equal(keep in job, true, keep);
});

test('회의 녹음 서버(meeting-transcribe)를 부르는 화면은 보고 잇기·합치기(join_*)만 부른다', () => {
  const callers = walk(new URL('app', root).pathname).filter(f => /\/functions\/v1\/meeting-transcribe/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(callers.map(f => f.replace(/^.*\/app\//, 'app/')), ['app/meeting-join.js']);
  const join = read('app/meeting-join.js');
  const actions = [...new Set([...join.matchAll(/\bcall\('([a-z_]+)'/g)].map(m => m[1]))].sort();
  assert.ok(actions.length > 0);
  for (const a of actions) assert.match(a, /^join_/, a);
  assert.doesNotMatch(join, /'(upload|transcribe|job_start|job_retry|job_read|job_list|rec_[a-z_]+)'/);
});

test('회의자료 소리 파일 ⋯·회의 결과 창에 전사 항목이 없다(소리 파일은 열기·내려받기만)', () => {
  for (const f of ['app/meeting-round-detail.js', 'app/meeting-columns.js', 'app/team.js', 'app/index.html', 'app/files.js']) {
    const s = read(f);
    for (const gone of ['data-mrd-transcribe', '녹음 글로 옮기고 요약하기', 'transcribeAttached', 'fillTranscript', '전사해서 결과에 넣기</']) assert.ok(!s.includes(gone), `${f}: ${gone}`);
  }
});
