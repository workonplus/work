import {test} from 'node:test';
import assert from 'node:assert/strict';
// APP-낭비줄이기 ①: 사업 보고·자료실 목록은 본문 열(회의록 전문·결정·특이사항·자료 글자)을 받지 않는다.
import {readMeetings, readDocuments, readMeetingBody, headText, HEAD_FIELD, HEAD_MAX, MEETING_LIST_FIELDS, DOCUMENT_LIST_FIELDS} from '../app/report-list-read.js';
import {meetingWhen, meetingTimeFromText} from '../app/meeting-when.js';

const HEAVY = ['transcript_text', 'decisions', 'notes', 'extracted_text', 'extraction_error'];
const cols = list => list.split(',');

test('목록 열에는 본문 열이 없다', () => {
  for (const key of HEAVY) {
    assert.ok(!cols(MEETING_LIST_FIELDS).includes(key), key);
    assert.ok(!cols(DOCUMENT_LIST_FIELDS).includes(key), key);
  }
  for (const key of ['id', 'series_name', 'meeting_at', 'activity_kind', 'project_id', 'next_plan', 'business_area_id']) assert.ok(cols(MEETING_LIST_FIELDS).includes(key), key);
  for (const key of ['id', 'title', 'file_name', 'meeting_id', 'document_date', 'mime_type', 'file_id', 'category', 'tags']) assert.ok(cols(DOCUMENT_LIST_FIELDS).includes(key), key);
});

test('자료 목록은 열 목록으로 한 번 읽는다', async () => {
  const calls = [];
  const rows = await readDocuments(async path => { calls.push(path); return [{id: 'd'}]; }, 'w1');
  assert.deepEqual(rows, [{id: 'd'}]);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /app_documents\?workspace_id=eq\.w1&select=id,/);
  assert.doesNotMatch(calls[0], /select=\*/);
});

test('열이 서버에 없어 거절되면 select=*로 한 번 더 읽는다', async () => {
  const calls = [];
  const api = async path => { calls.push(path); if (!path.includes('select=*')) throw Object.assign(new Error('column app_meetings.next_plan does not exist'), {status: 400}); return [{id: 'm', meeting_at: '2026-10-01T14:30:00+09:00'}]; };
  const rows = await readMeetings(api, 'w1');
  assert.equal(rows.length, 1);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /select=\*/);
});

test('다른 오류는 다시 읽지 않고 그대로 던진다', async () => {
  let n = 0;
  await assert.rejects(readDocuments(async () => { n++; throw new Error('요청 시간이 초과되었습니다.'); }, 'w1'), /초과/);
  assert.equal(n, 1);
});

const UNTIMED = [{id: 'm0', meeting_at: '2026-10-01T00:00:00+09:00'}, {id: 'm1', meeting_at: '2026-10-02T14:30:00+09:00'}, {id: 'm2', meeting_at: null}];
test('직접 고른 시각이 없는 줄만 글 앞부분을 더 받는다(전문은 받지 않는다)', async () => {
  const calls = [];
  const api = async path => {
    calls.push(path);
    if (path.includes('select=id,' + HEAD_FIELD)) return [{id: 'm0', h: '일시: 2026. 10. 1. 15:00'}];
    return structuredClone(UNTIMED);
  };
  const rows = await readMeetings(api, 'w1');
  assert.equal(calls.length, 2);
  assert.match(calls[1], /id=in\.\(m0\)&select=id,h:app_meetings_transcript_head$/);
  assert.equal(rows[0].transcript_head, '일시: 2026. 10. 1. 15:00');
  assert.ok(rows.every(m => m.transcript_text === undefined), '잘린 글을 전문 칸에 넣지 않는다');
  assert.equal(rows[1].transcript_head, undefined);
  assert.equal(meetingWhen(rows[0]).time, '15:00');
});

test('앞부분이 잘렸고 온전한 앞 40줄이 안 들어 있는 줄만 전문을 받는다. 보이는 시각은 전문으로 읽은 것과 같다', async () => {
  const long = '가'.repeat(200), texts = {
    short: '제목\n일시: 2026. 10. 1. 15:00',
    many: Array.from({length: 1500}, (_, i) => (i === 3 ? '일시: 2026. 10. 1. 09:30' : `줄 ${i} 내용`)).join('\n'), // 6,000자를 넘지만 앞 40줄은 온전
    wide: [...Array.from({length: 35}, () => long), '일시: 2026. 10. 1. 16:20', '끝'].join('\n'), // 앞 40줄이 6,000자 밖
    cut: Array.from({length: 30}, (_, i) => (i === 29 ? '일시: 2026. 10. 1. 11:00 ' + long.repeat(3) : long)).join('\n'), // 6,000자에서 끊긴 줄: 전문에서는 160자를 넘어 읽지 않는 줄
    none: null,
  };
  assert.ok(texts.many.length > HEAD_MAX && texts.wide.length > HEAD_MAX);
  const calls = [];
  const api = async path => {
    calls.push(path); const ids = /id=in\.\(([^)]*)\)/.exec(path)?.[1].split(',');
    if (path.includes(HEAD_FIELD)) return ids.map(id => ({id, h: texts[id] === null ? null : texts[id].slice(0, HEAD_MAX)}));
    if (path.includes('select=id,transcript_text')) return ids.map(id => ({id, transcript_text: texts[id]}));
    return Object.keys(texts).map(id => ({id, meeting_at: '2026-10-01T00:00:00+09:00'}));
  };
  const rows = Object.fromEntries((await readMeetings(api, 'w1')).map(m => [m.id, m]));
  assert.deepEqual(calls.filter(p => p.includes('select=id,transcript_text')).map(p => /id=in\.\(([^)]*)\)/.exec(p)[1]), ['wide,cut']);
  for (const id of Object.keys(texts)) assert.equal(meetingWhen(rows[id]).time, meetingTimeFromText(texts[id]), id);
  assert.deepEqual([rows.short, rows.many, rows.wide, rows.cut, rows.none].map(m => meetingWhen(m).time), ['15:00', '09:30', '16:20', '', '']);
  assert.equal(rows.many.transcript_text, undefined); assert.ok(rows.many.transcript_head.length < HEAD_MAX); assert.equal(rows.wide.transcript_text, texts.wide);
});

test('headText: 지어낸 글 300개에서 앞부분으로 읽은 시각이 전문으로 읽은 시각과 늘 같다', () => {
  let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  const piece = () => ['일시: 2026. 10. 1. 14:00', '2026. 10. 2.(금) 오후 3시 30분', '가나다라 '.repeat(1 + rnd(60)), '', '시간: 9시', '긴 글 '.repeat(60 + rnd(120)), '참석 12명', '때: 저녁 7시 ' + '긴 줄 '.repeat(rnd(80)), '\r'][rnd(8)];
  let used = 0, whole = 0;
  for (let i = 0; i < 300; i++) {
    const text = Array.from({length: 1 + rnd(140)}, piece).join(rnd(5) ? '\n' : '\r\n'), head = headText(text.slice(0, HEAD_MAX));
    if (head === null) { whole++; continue; }
    used++; assert.equal(meetingTimeFromText(head), meetingTimeFromText(text), String(i));
  }
  assert.ok(used > 100 && whole > 20, `${used} ${whole}`);
  assert.equal(headText(null), ''); assert.equal(headText(undefined), null); assert.equal(headText('가'.repeat(HEAD_MAX)), null);
});

test('앞부분 칸을 모르는 서버(거절하거나 그 칸 없이 답함): 그 뒤로 전처럼 전문을 받는다', async () => {
  for (const refuse of [true, false]) {
    const calls = [];
    const api = async path => {
      calls.push(path);
      if (path.includes(HEAD_FIELD)) { if (refuse) throw Object.assign(new Error('column app_meetings.app_meetings_transcript_head does not exist'), {status: 400, code: '42703'}); return [{id: 'm0'}]; }
      if (path.includes('select=id,transcript_text')) return [{id: 'm0', transcript_text: '일시: 2026. 10. 1. 15:00'}];
      return structuredClone(UNTIMED);
    };
    const rows = await readMeetings(api, 'w1');
    assert.equal(rows[0].transcript_text, '일시: 2026. 10. 1. 15:00'); assert.equal(rows[0].transcript_head, undefined); assert.equal(calls.length, 3);
    calls.length = 0; await readMeetings(api, 'w1'); assert.equal(calls.filter(p => p.includes(HEAD_FIELD)).length, 0, '다시 묻지 않는다'); assert.equal(calls.length, 2);
  }
  await assert.rejects(readMeetings(async path => { if (path.includes(HEAD_FIELD)) throw new Error('요청 시간이 초과되었습니다.'); return structuredClone(UNTIMED); }, 'w1'), /초과/);
});

test('모두 시각이 있으면 전문 요청은 없다', async () => {
  const calls = [];
  await readMeetings(async path => { calls.push(path); return [{id: 'a', meeting_at: '2026-10-02T14:30:00+09:00'}]; }, 'w1');
  assert.equal(calls.length, 1);
});

test('추천용 본문은 한 줄만 읽고 못 읽으면 빈 글', async () => {
  const calls = [];
  const body = await readMeetingBody(async path => { calls.push(path); return [{transcript_text: 't', decisions: 'd', notes: 'n'}]; }, 'w1', 'm 1');
  assert.deepEqual(body, {transcript_text: 't', decisions: 'd', notes: 'n'});
  assert.match(calls[0], /id=eq\.m%201&workspace_id=eq\.w1&select=transcript_text,decisions,notes&limit=1/);
  assert.deepEqual(await readMeetingBody(async () => { throw new Error('x'); }, 'w1', 'm'), {});
});

// 나가는 데이터 09(요청 #4954): 사업영역 상세·자료 고치기는 자료를 목록 칸으로만 읽는다(전부 고르면 파일 속 글자까지 온다).
test('사업영역 상세·자료 고치기: 자료 읽기·저장 답에 전부 고르기가 없고 파일 속 글자를 받지 않는다. 가짜 자료 100건(글자 20KB씩)으로 잰 전후', async () => {
  const {readFileSync} = await import('node:fs');
  const {selectRows} = await import('./app-e2e/helpers/speed-real-data.mjs');
  const code = f => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const v3 = code('project-system-v3.js'), lu = code('library-upload.js');
  assert.doesNotMatch(lu, /select=\*/); assert.doesNotMatch(v3, /app_documents\?[^`]*select=\*/);
  assert.equal((lu.match(/app_documents\?id=eq\.[^;]*?DOCUMENT_LIST_FIELDS/g) || []).length, 5, '한 건 읽기 셋 + 저장 답 둘');
  assert.match(v3, /app_documents\?project_id=eq\.\$\{enc\}&select=\$\{DOCUMENT_LIST_FIELDS\}&order=document_date\.desc\.nullslast,created_at\.desc/);
  // 화면이 쓰는 칸은 목록 칸에 모두 있다(사업영역 상세의 자료 줄·사진 칸, 자료 고치기 창).
  for (const key of ['id', 'title', 'category', 'document_date', 'drive_url', 'file_id', 'file_name', 'mime_type', 'file_size', 'project_id', 'organization_id', 'meeting_id', 'description', 'tags', 'source', 'field_origin', 'previous_files', 'updated_at']) assert.ok(cols(DOCUMENT_LIST_FIELDS).includes(key), key);
  const words = '가상 글자 '.repeat(1400); // 약 20KB
  const docs = Array.from({length: 100}, (_, i) => ({...Object.fromEntries(cols(DOCUMENT_LIST_FIELDS).map(k => [k, null])), id: `d${i}`, workspace_id: 'w', project_id: 'p', title: `가상 자료 ${i}`, category: '회의자료', document_date: '2026-12-01', description: '가상 설명 '.repeat(20), tags: ['가상', '시험'],
    drive_url: `https://drive.example.test/file/d/fake${i}/view`, file_id: `fake${i}`, file_name: `가상 자료 ${i}.pdf`, mime_type: 'application/pdf', file_size: 120000, field_origin: {category: 'ai'}, previous_files: [], extraction_status: 'ready',
    extracted_text: words, extraction_error: null, extracted_at: '2026-12-01T00:00:00Z', uploaded_by: 'u', visibility: 'private', deleted_at: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z'}));
  const bytes = select => Buffer.byteLength(JSON.stringify(selectRows({app_documents: docs}, 'app_documents', new URLSearchParams(`project_id=eq.p&select=${select}`))));
  const one = select => Buffer.byteLength(JSON.stringify(selectRows({app_documents: docs}, 'app_documents', new URLSearchParams(`id=eq.d3&select=${select}`))));
  const got = {detail: [bytes('*'), bytes(DOCUMENT_LIST_FIELDS)], edit_one: [one('*'), one(DOCUMENT_LIST_FIELDS)]};
  console.log('EGRESS09_BYTES ' + JSON.stringify(got));
  assert.ok(got.detail[0] > 2_000_000 && got.detail[1] < 100_000); assert.ok(got.edit_one[1] < 1500);
});
