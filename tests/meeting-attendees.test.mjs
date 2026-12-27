// S56-31 MTG-참석인원칸: [회의] 결과 위 참석인원 한 줄 칸 — 모양(장소 칸과 같은 부품), 저장·고치기·상세·AI 초안 채움.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {attendeesLine,ATTENDEES_MAX} from '../app/meeting-transcript-model.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('app/index.html'),team=read('app/team.js'),mrd=read('app/meeting-round-detail.js'),links=read('app/report-links.js'),list=read('app/report-list-read.js');
const migration=read('supabase/migrations/20261110231000_bizreport_meeting_attendees.sql');

test('AI 초안 참석 목록 → 한 줄: 이름이면 사람 수, 숫자가 섞이면 그대로, 200자 이하',()=>{
 assert.equal(attendeesLine({attendees:['김가','이나','박다']}),'3명 (김가, 이나, 박다)');
 assert.equal(attendeesLine({attendees:['위원장 외 11명']}),'위원장 외 11명');
 assert.equal(attendeesLine({attendees:['위원장','조합원 20여 명']}),'위원장, 조합원 20여 명');
 assert.equal(attendeesLine({attendees:[]}),'');assert.equal(attendeesLine(null),'');
 const long=attendeesLine({attendees:Array.from({length:80},(_,i)=>'이름'+'가나다'[i%3])});
 assert.ok(long.length<=ATTENDEES_MAX);assert.equal(ATTENDEES_MAX,200);
 assert.match(migration,/char_length\(attendees\) <= 200/);
});

test('쓰기 창: 회의 결과 묶음 맨 위(원문 위), 장소 칸과 같은 부품·길이, 처음엔 숨김',()=>{
 const fs=html.slice(html.indexOf('<legend data-rw="meetingResultLegend">'));
 const row=fs.indexOf('id="meetingAttendeesRow"'),text=fs.indexOf('id="meetingTranscript"');
 assert.ok(row>0&&row<text,'참석인원 줄이 원문 위');
 assert.match(html,/<label id="meetingAttendeesRow" hidden>참석인원<input id="meetingAttendees" type="text" maxlength="200"/);
 assert.match(html,/<label id="meetingLocationRow" hidden>장소<input id="meetingLocation" type="text" maxlength="200">/);
});

test('쓰기 창: [회의] 칸이고 서버 칸이 있을 때만 보이고 보낸다',()=>{
 assert.match(team,/function paintAttendeesRow\(\)\{const row=\$\('#meetingAttendeesRow'\);if\(row\)row\.hidden=!\(entryAttendeesOk&&isMeetingKind\(entryKind\(\)\)\)\}/);
 assert.match(team,/attendeesText=isMeetingKind\(entryKind\(\)\)\?\(\$\('#meetingAttendees'\)\?\.value\|\|''\)\.trim\(\):''/);
 assert.match(team,/const withAttendees=attendeesText&&await attendeesAvailable\(\)\.catch\(\(\)=>false\);/);
 assert.match(team,/\.\.\.\(withAttendees\?\{attendees:attendeesText\}:\{\}\)/);
 assert.match(team,/\$\('#meetingAttendees'\)\.value='';/,'창을 열 때 비운다');
 assert.match(team,/entryRoundRows\.paint\(meeting\);\n  paintAttendeesRow\(\);/,'칸을 바꾸면 다시 칠한다');
});

test('서버에 묻지 않는다(앱 점검 10: 20261110231000 적용 확인): 목록 열에 넣고 읽은 줄로 정해 두며, 읽은 줄이 없으면 있음',()=>{
 assert.match(links,/export const attendeesAvailable=\(rt\)=>answer\('attendees',rt\);/);
 assert.doesNotMatch(links,/select=attendees&limit=1/);
 assert.match(links,/export const noteAttendeesFromMeetings=\(rows,rt\)=>noteColumnFromRows\('attendees','attendees',rows,rt\);/);
 assert.match(list,/business_area_none,location,attendees,next_plan/);
 assert.match(team,/noteLocationFromMeetings\(meetings\);noteAttendeesFromMeetings\(meetings\);/);
});

test('보고 고치기·상세: 같은 칸, [회의] 칸만, 바뀐 때만 보내고 비우면 null; 상세 머리 줄에 참석',()=>{
 assert.match(mrd,/<legend data-rw="mrdEditLegend">회의 결과<\/legend><label id="mrdEditAttendeesRow" hidden>참석인원<input id="mrdEditAttendees" type="text" maxlength="200"/);
 assert.match(mrd,/document\.querySelector\('#mrdEditAttendees'\)\.value=mrdCurrent\.attendees\|\|'';/);
 // 상세는 select=*로 읽은 행에 칸이 있는지로 정한다(서버에 따로 묻지 않음 — 열 때 사업 보고 읽기 요청이 늘지 않게).
 assert.match(mrd,/const mrdAttendeesOn=m=>!!m&&Object\.hasOwn\(m,'attendees'\)&&isMeetingKind\(reportKindOf\(m\)\);/);
 assert.doesNotMatch(mrd,/attendeesAvailable\(/);
 assert.match(mrd,/if\(row\)row\.hidden=!mrdAttendeesOn\(mrdCurrent\)/);
 assert.match(mrd,/if\(mrdAttendeesOn\(mrdCurrent\)&&whoNow!==whoStart\)body\.attendees=whoNow\|\|null;/);
 assert.match(mrd,/const mrdEditFieldKeys=\[[^\]]*'Attendees'\]/,'고친 내용 확인에 포함');
 assert.match(mrd,/m\.attendees&&String\(m\.attendees\)\.trim\(\)\?`참석 \$\{String\(m\.attendees\)\.trim\(\)\}`:null/);
});
