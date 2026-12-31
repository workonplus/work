import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KEYS, SPLIT_SCREENS, FORGET_GROUPS, validValue, parsePrefs, applyChanges, createViewPrefs} from '../app/view-prefs.js';
import {PICK_TONE_IDS} from '../app/pick-tone-model.mjs';
import {NOTE_OPEN_MAX} from '../app/note-open-model.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
// MENU-HOME-편집: 메뉴 순서(menu_layout)·홈 칸(home_cards)을 서버 칸으로 두는 규칙. 화면 쪽 모양 검사는 DB 검사와 같아야 한다.
// S51-8 NEWS P4b: DB 먼저(S51-6) 넣은 news_tab·news_font를 화면 허용 목록에도 더했다. 이제 DB에만 있는 칸은 없다.
// S51-20 FILES-폰보기끌기 ①: DB 먼저(20261106200000) 넣은 files_look을 화면 허용 목록에도 더했다.
// S51-22 '최근' 상자 접기: DB 먼저(20261106233000) recent_folded를 받고, 화면 허용 목록에도 더했다. 
// S52-07 FILES-칸출처고르기: DB 먼저(20261107110000) files_panes를 받고, ②에서 화면 허용 목록에도 더했다.
// S52-14 FILES-상자접힘기억: DB 먼저(20261107130000) box_shut을 받고, ②에서 화면 허용 목록에도 더했다.
// S52-41 FILES-두칸나무접기·FILES-폴더고정: DB(20261108030000) files_tree·files_pins와 화면 허용 목록을 같은 PR에서 더했다(적용 전에는 화면이 이번 접속만 기억). DB에만 있는 칸은 없다.
// S52-44 ② FILES-관리자마무리: DB(20261108060000) files_last와 화면 허용 목록을 같은 PR에서 더했다(적용 전에는 화면이 이번 접속만 기억). DB에만 있는 칸은 없다.
// S53-16 WEEKLY-분류이름바뀜: DB(20261109150000) org_row_order와 화면 허용 목록을 같은 PR에서 더했다(적용 전에는 표식 저장만 거절, 바탕은 알려진 이름으로 찾음).
// S55-11 LIB-두칸보기: DB(20261109193000, S55-10 #2238) library_two를 화면 허용 목록에도 더했다. DB에만 있는 칸은 없다.
// S56-13 BIZ-주간보고접힘기억: DB(20261110170000) biz_week_open과 화면 허용 목록을 같은 PR에서 더했다(적용 전에는 화면이 이번 접속만 기억). DB에만 있는 칸은 없다.
// S61-16 NOTE-내용확대축소: DB(20261113110000, DB 앞 PR) note_zoom을 화면 허용 목록에도 더했다(적용 전에는 화면이 이번 접속만 기억). DB에만 있는 칸은 없다.
// S66-01 PRIVACY-백업안내: DB(20261118100000, DB 앞 PR) record_backup을 화면 허용 목록에도 더했다(적용 전에는 이번 접속만 기억). DB에만 있는 칸은 없다.
// S67-52 HOME-칸끄기: DB(20261120230000, 같은 PR) home_off를 화면 허용 목록에도 더했다(적용 전에는 이번 접속만 기억). DB에만 있는 칸은 없다.
// S69-25b LIB-드라이브에서가져오기: DB(20261124110000, 같은 PR) drive_import_folder를 화면 허용 목록에도 더했다(적용 전에는 기억만 건너뜀). DB에만 있는 칸은 없다.
// UI-머리눌러정렬: DB(20261124170000, 같은 PR) files_sort를 화면 허용 목록에도 더했다(적용 전에는 정렬 기억만 건너뜀). DB에만 있는 칸은 없다.
// NOTE-노션편집 ①(나): DB(20261125080000, 같은 PR) note_blocks를 화면 허용 목록에도 더했다(적용 전에는 기본값 기억만 이번 접속). DB에만 있는 칸은 없다.
// UI-폴더줄크기(S69-99): DB(20261125090000, 같은 PR) row_size를 화면 허용 목록에도 더했다(적용 전에는 줄 크기 기억만 건너뜀). DB에만 있는 칸은 없다.
// S70-35 NOTE-목록표머리 ①-2: DB(20261125100000, 같은 PR) note_list_sort를 화면 허용 목록에도 더했다(적용 전에는 정렬 기억만 이번 접속). DB에만 있는 칸은 없다.
// S70-35 NOTE-목록표머리 ②: DB(20261125110000, 같은 PR) note_cols를 화면 허용 목록에도 더했다(적용 전에는 보일 칸 기억만 이번 접속). DB에만 있는 칸은 없다.
// S70-72 FILES-상세칸정리: DB(20261126090000, 같은 PR, #3124 reading_split 뒤) files_prev_shut을 화면 허용 목록에도 더했다(적용 전에는 접음 기억만 이번 접속). DB에만 있는 칸은 없다.
// S70-84 BRIEF-두칸폴더: DB(20261126120000, 같은 PR, #3138 files_prev_shut 뒤) brief_sort·split_ratio.brief를 화면 허용 목록에도 더했다(적용 전에는 정렬·폭 기억만 이번 접속). DB에만 있는 칸은 없다.
// S71-50 NOTE-보드배경색: DB(20261126220000, 같은 PR, brief_room 뒤) note_board_bg를 화면 허용 목록에도 더했다(적용 전에는 바탕색 저장만 거절, 기본 바탕). DB에만 있는 칸은 없다.
// SHARE-노트로: DB(20261128190000, #3316, brief_lens 뒤) share_folder를 화면 허용 목록에도 더했다(적용 전에는 공유 폴더 기억만 거절, 공유 노트는 폴더 밖).
// VIEW-탭거르기통일: DB(20261128230000, share_folder 뒤) pick_tone을 화면 허용 목록에도 더했다(적용 전에는 바탕색 저장만 거절, 원래 색).
// NOTE-펼침기억: DB(20261130110000, pick_tone 뒤) note_open을 화면 허용 목록에도 더했다(적용 전에는 폴더 펼침 기억만 이번 접속, 알림 없음).
// UI-칸접기(S73-123): DB(20261202020000, rec_size 뒤, 같은 PR) split_shut을 화면 허용 목록에도 더했다(적용 전에는 칸 접기 기억만 이번 접속, 알림 없음).
// brief_lens(20261128130100)는 DB에만 있다 — 화면 쪽은 BRIEF-품질올리기 PR(#3307)이 더한다. 그 PR이 들어오면 이 목록을 비운다.
// PHOTO-빈폰폴더(요청 4195): DB(20261212145000, org_empty_group 뒤, 같은 PR) phone_folders_new를 화면 허용 목록에도 더했다(적용 전에는 만든 빈 폰 폴더 기억만 이번 접속).
// FW112(요청 4411 ④-a 뒤처리): DB(20261214180000, 같은 PR, ed_grips_off 판 뒤) upcoming_done을 화면 허용 목록에도 더했다(적용 전에는 [준비됨]·[알림 끄기]만 이번 접속).
// REC-말로남기기 VOX-기억: DB(20261212190000, 같은 PR, phone_folders_new 판 뒤) voice_dest·voice_auto를 화면 허용 목록에도 더했다(적용 전에는 넣을 곳·바로 넣기 기억만 이번 접속).
// READ-추천 ③: rec_size(20261201170100)는 화면 허용 목록에도 더했다(읽기 › 추천 하루 개수, 적용 전에는 개수 기억만 이번 접속).
const DB_ONLY = ['brief_lens'];
test('허용 칸이 DB 검사(마지막 migration, THEME-흙빛·탭색 판 = NOTE-펼침기억 note_open 판, VIEW-탭거르기통일 pick_tone, UI-폴더줄크기 row_size·NOTE-목록표머리 note_list_sort 판 위에 NOTE-목록표머리 note_cols·READ-두칸보기 reading·FILES-상세칸정리 files_prev_shut·BRIEF-두칸폴더 brief_sort·NOTE-보드배경색 note_board_bg·SHARE-노트로 share_folder)와 같다', () => {
  const sql = read('supabase/migrations/20270207000000_profile_view_prefs_backup_ask.sql'); // 기록 받기 안내: 마지막 판(사진 달력 보기 photo_place 판 위, record_backup 열쇠 later·got 더함). 앞 판의 칸 규칙은 그대로 담고 있다
  // 이슈 5561: record_backup의 두 날짜는 'YYYY-MM-DD' 글자만 — DB 검사와 같은 규칙.
  for (const v of [{}, {auto: true, intro: false}, {later: '2027-01-02'}, {auto: false, intro: true, later: '2027-01-02', got: '2027-01-03'}]) assert.equal(validValue('record_backup', v), true, JSON.stringify(v));
  for (const v of [null, [], {later: true}, {got: '2027-1-3'}, {got: null}, {auto: '2027-01-02'}, {seen: '2027-01-02'}]) assert.equal(validValue('record_backup', v), false, JSON.stringify(v));
  const listed = [...sql.match(/strict \$\.keyvalue\(\) \? \(!\(([^)]*)\)\)/)[1].matchAll(/@\.key == "([a-z_]+)"/g)].map(m => m[1]);
  assert.deepEqual([...KEYS, ...DB_ONLY].sort(), listed.sort());
  assert.equal(KEYS.length, 81);
  // DAY-열고닫기: day_plan 모양은 tests/day-plan-model.test.mjs가 DB 시험과 같은 표로 본다.
  assert.equal(validValue('day_plan', {open: {day: '2026-12-24', picks: ['ab12cd34']}}), true);
  assert.equal(validValue('day_plan', {open: {day: '2026-12-24', picks: ['가상 제목']}}), false);
  // 잊지 말기 숫자 '새 것만': forget_seen = {at: ISO 시각, keys?: '<해시 8자>:<날짜>' 1~20개} — DB 검사와 같은 규칙.
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'forget_seen' -> 'keys'\) > 20/);
  const SK = i => `ab12cd${String(i).padStart(2, '0')}:2026-12-21`;
  for (const v of [{at: '2026-12-21T01:02:03.456Z'}, {at: '2026-12-21T01:02:03Z', keys: ['ab12cd34:2026-12-22']}, {at: '2026-12-21T01:02:03.000Z', keys: Array.from({length: 20}, (_, i) => SK(i))}]) assert.equal(validValue('forget_seen', v), true, JSON.stringify(v));
  for (const v of [null, {}, [], 'x', {at: '2026-12-21'}, {at: '2026-12-21T01:02:03+09:00'}, {at: '2026-12-21T01:02:03Z', keys: []}, {at: '2026-12-21T01:02:03Z', keys: ['AB12CD34:2026-12-22']}, {at: '2026-12-21T01:02:03Z', keys: ['ab12cd34']}, {at: '2026-12-21T01:02:03Z', keys: Array.from({length: 21}, (_, i) => SK(i))}, {at: '2026-12-21T01:02:03Z', title: '가상'}]) assert.equal(validValue('forget_seen', v), false, JSON.stringify(v));
  // FW112: upcoming_done = 잊지 말기 '다가오는 것' 표시 열쇠 '<d|o>:<해시 8자>:<날짜>' 1~20개 — DB 검사와 같은 규칙.
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'upcoming_done'\) > 20/);
  const K = i => `d:ab12cd${String(i).padStart(2, '0')}:2026-12-15`;
  for (const v of [['d:ab12cd34:2026-12-15'], ['o:00000000:2026-12-16', 'd:ab12cd34:2026-12-15'], Array.from({length: 20}, (_, i) => K(i))]) assert.equal(validValue('upcoming_done', v), true, JSON.stringify(v));
  for (const v of [null, [], 'd:ab12cd34:2026-12-15', ['x:ab12cd34:2026-12-15'], ['d:AB12CD34:2026-12-15'], ['d:ab12cd3:2026-12-15'], ['d:ab12cd34'], ['d:가상제목:2026-12-15'], [1], Array.from({length: 21}, (_, i) => K(i))]) assert.equal(validValue('upcoming_done', v), false, JSON.stringify(v));
  // PHOTO-빈폰폴더: phone_folders_new = DCIM/·Pictures/ 아래 경로 1~20개(끝 '/', 제어문자 없음, 겹침은 화면 쪽만 막는다).
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'phone_folders_new'\) > 20/);
  for (const v of [['Pictures/여행/'], ['DCIM/Camera/새 폴더/', 'Pictures/a/b/'], Array.from({length: 20}, (_, i) => `Pictures/p${i}/`)]) assert.equal(validValue('phone_folders_new', v), true, JSON.stringify(v));
  for (const v of [null, [], 'Pictures/a/', ['Pictures/a'], ['Download/a/'], ['DCIM/'], ['Pictures/a\u0001/'], [1], ['Pictures/a/', 'Pictures/a/'], Array.from({length: 21}, (_, i) => `Pictures/p${i}/`)]) assert.equal(validValue('phone_folders_new', v), false, JSON.stringify(v));
  // READ-밑줄다시보기: resurface = {seen?: {날짜: [열쇠 8자 1~30개]}(날짜 1~15개), skip?: [열쇠 8자 1~30개]} — DB 검사와 같은 규칙.
  assert.match(sql, /not between 1 and 15/); assert.match(sql, /@\.value\.size\(\) > 30/); assert.match(sql, /jsonb_array_length\(view_prefs -> 'resurface' -> 'skip'\) > 30/);
  const days15 = Object.fromEntries(Array.from({length: 15}, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, ['ab12cd34']])), keys30 = Array.from({length: 30}, (_, i) => `k${String(i).padStart(7, '0')}`);
  for (const v of [{seen: {'2026-12-12': ['ab12cd34']}}, {skip: ['ab12cd34']}, {seen: days15, skip: keys30}]) assert.equal(validValue('resurface', v), true, JSON.stringify(v));
  for (const v of [null, {}, [], 'x', {seen: {}}, {skip: []}, {seen: {'2026-12-12': []}}, {seen: {'2026-12-12': ['ABCDEFGH']}}, {seen: {'12/12': ['ab12cd34']}}, {seen: {...days15, '2026-12-31': ['ab12cd34']}}, {skip: [...keys30, 'zz99zz99']}, {picks: ['ab12cd34']}]) assert.equal(validValue('resurface', v), false, JSON.stringify(v));
  // REC-말로남기기: voice_dest = 'note'|'family'|'work'(기본 일기는 저장 안 함), voice_auto = 참/거짓.
  assert.match(sql, /view_prefs ->> 'voice_dest' in \('note', 'family', 'work'\)/);
  assert.match(sql, /jsonb_typeof\(view_prefs -> 'voice_auto'\) = 'boolean'/);
  for (const v of ['note', 'family', 'work']) assert.equal(validValue('voice_dest', v), true, v);
  for (const v of ['diary', 'Note', '', null, 1, true, ['note']]) assert.equal(validValue('voice_dest', v), false, JSON.stringify(v));
  for (const v of [true, false]) assert.equal(validValue('voice_auto', v), true);
  for (const v of ['true', 1, null, {}]) assert.equal(validValue('voice_auto', v), false, JSON.stringify(v));
  // FORGET-두묶음: forget_shut = work·family 중 1~2개, 겹침 없음(DB는 길이·이름·두 개일 때 서로 다름).
  const forgetNames = [...sql.match(/strict \$\.forget_shut\[\*\] \? \(@\.type\(\) != "string" \|\| !\(([^)]*)\)\)/)[1].matchAll(/@ == "([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(forgetNames, [...FORGET_GROUPS]);
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'forget_shut'\) > 2/);
  for (const v of [['work'], ['family'], ['work', 'family'], ['family', 'work']]) assert.equal(validValue('forget_shut', v), true, JSON.stringify(v));
  for (const v of [null, [], 'work', {work: true}, ['Work'], ['other'], [''], [1], ['work', 'work'], ['work', 'family', 'work'], true]) assert.equal(validValue('forget_shut', v), false, JSON.stringify(v));
  // UI-칸접기: split_shut = split_ratio 화면 이름(SPLIT_SCREENS) 1~19개, 겹침 없음(겹침은 화면 쪽만 막는다 — DB는 길이·이름).
  const shutNames = [...sql.match(/strict \$\.split_shut\[\*\] \? \(@\.type\(\) != "string" \|\| !\(([^)]*)\)\)/)[1].matchAll(/@ == "([a-z0-9]+)"/g)].map(m => m[1]);
  assert.deepEqual(shutNames, [...SPLIT_SCREENS]);
  assert.match(sql, /jsonb_array_length\(view_prefs -> 'split_shut'\) > 19/); assert.equal(SPLIT_SCREENS.length, 19);
  // 생활 두 칸(식물·옷장): split_ratio 화면 이름도 DB 목록과 같다 — plants·wardrobe 받음, 모르는 이름 거절.
  const ratioNames = [...sql.match(/strict \$\.split_ratio\.keyvalue\(\) \? \(!\(([^)]*)\)\)/)[1].matchAll(/@\.key == "([a-z0-9]+)"/g)].map(m => m[1]);
  assert.deepEqual(ratioNames, [...SPLIT_SCREENS]);
  for (const name of ['plants', 'wardrobe']) { assert.equal(validValue('split_ratio', {[name]: 0.35}), true, name); assert.equal(validValue('split_shut', [name]), true, name); }
  for (const name of ['plant', 'closet', 'Plants']) { assert.equal(validValue('split_ratio', {[name]: 0.35}), false, name); assert.equal(validValue('split_shut', [name]), false, name); }
  for (const v of [['brief'], ['brief', 'files'], [...SPLIT_SCREENS]]) assert.equal(validValue('split_shut', v), true, JSON.stringify(v));
  for (const v of [null, [], 'brief', {brief: true}, ['Brief'], ['briefs'], [''], [1], ['brief', 'brief'], true]) assert.equal(validValue('split_shut', v), false, JSON.stringify(v));
  // NOTE-펼침기억: note_open = {tree?, pane?} — 칸마다 소문자 uuid 1~NOTE_OPEN_MAX개(DB 검사 크기 한도와 같은 수).
  assert.match(sql, /@\.size\(\) > 12\)/); assert.equal(NOTE_OPEN_MAX, 12);
  const F = '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d', many = Array.from({length: 12}, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
  for (const v of [{tree: [F]}, {pane: [F]}, {tree: [F], pane: [F]}, {tree: many, pane: many}]) assert.equal(validValue('note_open', v), true, JSON.stringify(v));
  for (const v of [null, {}, [], [F], F, {tree: []}, {tree: F}, {tree: [F.toUpperCase()]}, {tree: ['abc']}, {tree: [1]}, {wide: [F]}, {tree: [...many, F]}, {tree: [F], phone: [F]}]) assert.equal(validValue('note_open', v), false, JSON.stringify(v));
  for (const v of ['0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d']) assert.equal(validValue('share_folder', v), true, v);
  for (const v of ['0B1C2D3E-4F50-4A6B-8C7D-9E0F1A2B3C4D', '', 'abc', ' 0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d', null, 1, {}]) assert.equal(validValue('share_folder', v), false, JSON.stringify(v));
  // VIEW-탭거르기통일: pick_tone 이름이 DB 검사 목록·화면 목록(pick-tone-model.mjs PICK_TONE_IDS)과 같다.
  const tones = [...sql.match(/view_prefs ->> 'pick_tone' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  // THEME-흙빛·탭색: 화면에서 뺀 이름(lilac·lavender·sky·mint)은 옛 저장값 때문에 DB만 계속 받고, 화면은 받지 않는다(기본 회색으로 보임).
  const RETIRED_TONES = ['lilac', 'lavender', 'sky', 'mint'];
  assert.deepEqual(tones.filter(t => !RETIRED_TONES.includes(t)).sort(), [...PICK_TONE_IDS].sort());
  for (const t of PICK_TONE_IDS) assert.equal(validValue('pick_tone', t), true, t);
  for (const t of RETIRED_TONES) assert.equal(validValue('pick_tone', t), false, t);
  for (const v of [null, '', 'Navy', 'red', '#e6e4df', 1, ['navy'], {tone: 'navy'}]) assert.equal(validValue('pick_tone', v), false, JSON.stringify(v));
  // note_board_bg 색 이름이 DB 검사 목록·화면 목록(view-prefs.js NOTE_BOARD_BGS)과 같다.
  const bgNames = [...sql.match(/@\.value\.type\(\) != "string" \|\| !\((@\.value == [^)]*)\)\)/)[1].matchAll(/@\.value == "([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(bgNames, ['sand', 'sage', 'sky', 'lilac', 'peach', 'mint', 'rose', 'gray']);
  for (const c of bgNames) assert.equal(validValue('note_board_bg', {b1a2b3c4: c}), true, c);
  for (const v of [null, {}, 'sand', ['sand'], {b1a2b3c4: 'red'}, {b1a2b3c4: '#ffffff'}, {b1a2b3c4: 1}, {B1a2b3c4: 'sand'}, {all: 'sand'}]) assert.equal(validValue('note_board_bg', v), false, JSON.stringify(v));
  // brief_sort 허용 칸(key)이 DB 검사 목록과 같다(files_sort와 같은 네 칸). split_ratio 화면 이름 brief도 DB가 안다.
  const briefKeys = [...sql.match(/view_prefs -> 'brief_sort' ->> 'key'\) in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(briefKeys, ['name', 'modified', 'size', 'kind']);
  for (const key of briefKeys) for (const dir of ['asc', 'desc']) assert.equal(validValue('brief_sort', {key, dir}), true, key + dir);
  for (const v of [null, {}, 'name', {key: 'name'}, {key: 'path', dir: 'asc'}, {key: 'name', dir: 'up'}, {key: 'name', dir: 'asc', x: 1}]) assert.equal(validValue('brief_sort', v), false, JSON.stringify(v));
  assert.match(sql, /@\.key == "reading" \|\| @\.key == "brief" \|\| @\.key == "plants" \|\| @\.key == "wardrobe"\)\)/);
  assert.match(sql, /jsonb_typeof\(view_prefs -> 'files_prev_shut'\) = 'boolean'/);
  for (const v of [true, false]) assert.equal(validValue('files_prev_shut', v), true);
  for (const v of [null, 'true', 1, 0, {}, [true]]) assert.equal(validValue('files_prev_shut', v), false, JSON.stringify(v));
  // note_cols 칸 이름이 DB 검사 목록과 같다.
  const colNames = [...sql.match(/strict \$\.note_cols\[\*\] \? \(@\.type\(\) != "string" \|\| !\(([^)]*)\)\)/)[1].matchAll(/@ == "([a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(colNames, ['folder', 'tags', 'day', 'made', 'clip', 'memo', 'chars', 'pub']);
  for (const v of [[], ['folder'], colNames, ['pub', 'made']]) assert.equal(validValue('note_cols', v), true, JSON.stringify(v));
  for (const v of [null, 'folder', {}, ['title'], ['folder', 'folder'], ['x'], [1], [...colNames, 'folder']]) assert.equal(validValue('note_cols', v), false, JSON.stringify(v));
  // note_list_sort 허용 칸(key)이 DB 검사 목록과 같다.
  const noteSortKeys = [...sql.match(/view_prefs -> 'note_list_sort' ->> 'key'\) in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(noteSortKeys, ['title', 'folder', 'changed', 'created', 'clip', 'memo', 'chars']);
  for (const key of noteSortKeys) for (const dir of ['asc', 'desc']) assert.equal(validValue('note_list_sort', {key, dir}), true, key + dir);
  for (const v of [null, {}, 'title', {key: 'title'}, {dir: 'asc'}, {key: 'tags', dir: 'asc'}, {key: 'title', dir: 'up'}, {key: 'title', dir: 'asc', x: 1}, ['title', 'asc']]) assert.equal(validValue('note_list_sort', v), false, JSON.stringify(v));
  // row_size 허용 값(S69-99)이 DB 검사 목록과 같다(보통 m은 저장하지 않는다).
  const sizes = [...sql.match(/view_prefs ->> 'row_size' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(sizes, ['s', 'l', 'xl']);
  for (const v of sizes) assert.equal(validValue('row_size', v), true, v);
  for (const v of [null, '', 'm', 'xs', 'xxl', 'L', 1, ['l']]) assert.equal(validValue('row_size', v), false, JSON.stringify(v));
  for (const v of [true, false]) assert.equal(validValue('note_blocks', v), true);
  for (const v of [null, 'true', 1, {on: true}]) assert.equal(validValue('note_blocks', v), false, JSON.stringify(v));
  // files_sort 허용 칸(key)이 DB 검사 목록과 같다.
  const sortKeys = [...sql.match(/view_prefs -> 'files_sort' ->> 'key'\) in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(sortKeys, ['name', 'modified', 'size', 'kind']);
  for (const key of sortKeys) for (const dir of ['asc', 'desc']) assert.equal(validValue('files_sort', {key, dir}), true, key + dir);
  for (const v of [null, {}, 'name', {key: 'name'}, {dir: 'asc'}, {key: 'path', dir: 'asc'}, {key: 'name', dir: 'up'}, {key: 'name', dir: 'asc', x: 1}, ['name', 'asc']]) assert.equal(validValue('files_sort', v), false, JSON.stringify(v));
  for (const v of ['1FakeDriveFolder_Id-01', 'a'.repeat(10), 'Z'.repeat(200)]) assert.equal(validValue('drive_import_folder', v), true, v);
  for (const v of [null, '', 'short', 'a'.repeat(201), "1Fake'Folder01", '1Fake Folder 01', '../../folderId', 1234567890, ['1FakeDriveFolder_Id-01']]) assert.equal(validValue('drive_import_folder', v), false, JSON.stringify(v));
  // news_font 허용 값(S68-33): DB 검사 목록과 화면 목록이 같다.
  const fonts = [...sql.match(/view_prefs ->> 'news_font' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(fonts, ['s', 'm', 'l', 'xl', 'xxl']);
  for (const v of fonts) assert.equal(validValue('news_font', v), true, v);
  for (const v of [null, '', 'xs', 'XL', 2]) assert.equal(validValue('news_font', v), false, JSON.stringify(v));
  for (const v of [[], ['suggests'], ['suggests', 'reads'], Array.from({length: 12}, (_, i) => 'card' + i)]) assert.equal(validValue('home_off', v), true, JSON.stringify(v));
  for (const v of [null, 'suggests', {}, [1], ['Suggests'], ['9a'], [''], ['a'.repeat(31)], Array.from({length: 13}, (_, i) => 'card' + i)]) assert.equal(validValue('home_off', v), false, JSON.stringify(v));
  for (const v of [{}, {auto: true}, {intro: true}, {auto: false, intro: true}]) assert.equal(validValue('record_backup', v), true, JSON.stringify(v));
  for (const v of [null, true, [], {auto: 'true'}, {auto: 1}, {intro: null}, {folder: 'x'}, {auto: {on: true}}]) assert.equal(validValue('record_backup', v), false, JSON.stringify(v));
  for (const v of [80, 90, 100, 110, 125, 150]) assert.equal(validValue('note_zoom', v), true, String(v));
  for (const v of [null, '100', 0, 75, 105, 200, 100.5, true, [], {}]) assert.equal(validValue('note_zoom', v), false, JSON.stringify(v));
  for (const v of [{}, {pc: true}, {app: false, phone: true, pc: false}]) assert.equal(validValue('biz_week_open', v), true, JSON.stringify(v));
  for (const v of [null, true, [], {pc: 'true'}, {pc: 1}, {pc: null}, {tablet: true}, {pc: {open: true}}]) assert.equal(validValue('biz_week_open', v), false, JSON.stringify(v));
  for (const v of [true, false]) assert.equal(validValue('library_two', v), true);
  for (const v of [null, 'on', 1, [], {}]) assert.equal(validValue('library_two', v), false);
  for (const v of ['asc', 'desc']) assert.equal(validValue('org_row_order', v), true);
  for (const v of ['', 'ASC', 'new', null, 1, true, ['asc']]) assert.equal(validValue('org_row_order', v), false);
  // category_roles 모양(DB 검사와 같음, 시험용 가짜 이름).
  for (const v of [{}, {weekly_team: '가›나'}, {weekly_team: '가'.repeat(20), weekly_personal: '보고›내 것'}, Object.fromEntries(Array.from({length: 8}, (_, i) => ['r' + i, 'x']))])
    assert.equal(validValue('category_roles', v), true, JSON.stringify(v).slice(0, 40));
  for (const v of [null, [], 'x', {Weekly: 'x'}, {'1a': 'x'}, {weekly_team: ''}, {weekly_team: '가'.repeat(21)}, {weekly_team: 'a\nb'}, {weekly_team: 1}, {weekly_team: ['x']}, Object.fromEntries(Array.from({length: 9}, (_, i) => ['r' + i, 'x']))])
    assert.equal(validValue('category_roles', v), false, JSON.stringify(v).slice(0, 40));
  // files_last 모양(DB 검사와 같음).
  for (const v of [[], [{}], [{}, {gd: 'x'}], [{od: 'F1', gd: '1AbC-_x'}, {od: 'A'.repeat(200)}]]) assert.equal(validValue('files_last', v), true, JSON.stringify(v).slice(0, 40));
  for (const v of [true, null, {od: 'F1'}, 'F1', [{}, {}, {}], [null], ['F1'], [[]], [{pc: 'C:\\a'}], [{ph: 'DCIM'}], [{od: ''}], [{od: 1}], [{od: 'A'.repeat(201)}], [{od: 'a\nb'}], [{od: 'F1', name: '문서'}]])
    assert.equal(validValue('files_last', v), false, JSON.stringify(v).slice(0, 40));
  // files_tree·files_pins 모양(DB 검사와 같음).
  for (const v of [{}, {pc: {}}, {pc: {wide: true}}, {app: {fold: false, wide: true}}]) assert.equal(validValue('files_tree', v), true, JSON.stringify(v));
  for (const v of [true, [], {pc: true}, {tablet: {wide: true}}, {pc: {narrow: true}}, {pc: {wide: 1}}]) assert.equal(validValue('files_tree', v), false, JSON.stringify(v));
  for (const v of [[], ['od:F1'], ['gd:x', 'od:' + 'A'.repeat(200)], Array.from({length: 12}, (_, i) => 'od:F' + i)]) assert.equal(validValue('files_pins', v), true, JSON.stringify(v).slice(0, 40));
  for (const v of ['od:F1', [1], ['pc:C:\\a'], ['ph:x'], ['od:'], ['od:' + 'A'.repeat(201)], ['od:a\nb'], ['od:F1', 'od:F1'], Array.from({length: 13}, (_, i) => 'od:F' + i)]) assert.equal(validValue('files_pins', v), false, JSON.stringify(v).slice(0, 40));
  for (const v of ['all', 'movement', 'media', 'archive']) assert.equal(validValue('news_tab', v), true, v);
  for (const v of ['outside', 'news', 'saved', 'search', '', null, 1]) assert.equal(validValue('news_tab', v), false, String(v));
  for (const v of ['s', 'm', 'l', 'xl', 'xxl']) assert.equal(validValue('news_font', v), true, v);
  for (const v of ['xs', 'xxxl', '', 0, null]) assert.equal(validValue('news_font', v), false, String(v));
});
test('org_order·report_calendar 모양(S50-13 MULTI ②-3, DB 검사와 같음)', () => {
  const g = (name, orgs) => ({name, orgs});
  for (const v of [{groups:[], hidden:[]}, {groups:[g('가', ['나'])], hidden:['다']}, {groups:Array(12).fill(g('a'.repeat(20), ['가'.repeat(60)])), hidden:Array(40).fill('x')}, {groups:[g('a', Array(40).fill('b'))], hidden:[]}])
    assert.equal(validValue('org_order', v), true, JSON.stringify(v).slice(0, 60));
  for (const v of [[], null, 'x', {groups:[]}, {hidden:[]}, {groups:[], hidden:[], x:1}, {groups:{}, hidden:[]}, {groups:[], hidden:'a'}, {groups:Array(13).fill(g('a', ['b'])), hidden:[]},
    {groups:[], hidden:Array(41).fill('x')}, {groups:['a'], hidden:[]}, {groups:[{name:'a'}], hidden:[]}, {groups:[{orgs:['a']}], hidden:[]}, {groups:[{name:'a', orgs:['b'], x:1}], hidden:[]},
    {groups:[g('', ['b'])], hidden:[]}, {groups:[g('a'.repeat(21), ['b'])], hidden:[]}, {groups:[g(1, ['b'])], hidden:[]}, {groups:[g('a', [])], hidden:[]}, {groups:[g('a', Array(41).fill('b'))], hidden:[]},
    {groups:[g('a', 'b')], hidden:[]}, {groups:[g('a', [1])], hidden:[]}, {groups:[g('a', [''])], hidden:[]}, {groups:[g('a', ['가'.repeat(61)])], hidden:[]}, {groups:[g('a', [['b']])], hidden:[]},
    {groups:[g('a\nb', ['b'])], hidden:[]}, {groups:[], hidden:['a\tb']}, {groups:[], hidden:[1]}, {groups:[], hidden:['']}])
    assert.equal(validValue('org_order', v), false, JSON.stringify(v).slice(0, 60));
  for (const v of ['공공운수노조', '가'.repeat(60), 'a b']) assert.equal(validValue('report_calendar', v), true, v);
  for (const v of ['', 1, null, ['a'], '가'.repeat(61), 'a\nb']) assert.equal(validValue('report_calendar', v), false, JSON.stringify(v));
  // 옛 판 화면이 모르는 칸을 버리지 않게: 새 두 칸은 다른 칸을 저장할 때 그대로 남는다.
  const kept = applyChanges({org_order:{groups:[g('가', ['나'])], hidden:[]}, report_calendar:'달력', theme:'navy'}, {theme:'red'});
  assert.deepEqual(kept, {org_order:{groups:[g('가', ['나'])], hidden:[]}, report_calendar:'달력', theme:'red'});
});
test('phone_folders_known은 16진수 8자 글자 배열 120개까지(S48-31, DB 검사와 같음)', () => {
  for (const v of [[], ['0a1b2c3d'], ['00000000', 'ffffffff'], Array.from({length:120}, (_, i) => i.toString(16).padStart(8, '0'))]) assert.equal(validValue('phone_folders_known', v), true, JSON.stringify(v).slice(0, 40));
  for (const v of ['0a1b2c3d', ['0A1B2C3D'], ['0a1b2c3'], ['0a1b2c3d4'], ['DCIM/Camera/'], [12345678], null, {a:'0a1b2c3d'}, Array.from({length:121}, (_, i) => i.toString(16).padStart(8, '0'))]) assert.equal(validValue('phone_folders_known', v), false, JSON.stringify(v).slice(0, 40));
});
test('now_tab은 outside·news·saved·search 글자만, split_ratio.now 받음(S48-27 Now, DB 20261102141000과 같음)', () => {
  for (const v of ['outside', 'news', 'saved', 'search']) assert.equal(validValue('now_tab', v), true, v);
  for (const v of ['', 'now', 'new', 1, true, null, ['news'], {v: 'news'}]) assert.equal(validValue('now_tab', v), false, JSON.stringify(v));
  assert.equal(validValue('split_ratio', {now: 0.42}), true);
  assert.equal(validValue('split_ratio', {now: 1}), false);
});
test('link_hidden_on은 YYYY-MM-DD 글자만(UI-앱안알림, DB 검사와 같음)', () => {
  for (const v of ['2026-11-02', '1999-12-31']) assert.equal(validValue('link_hidden_on', v), true, v);
  for (const v of ['', '2026-11-2', '2026-11-02T00:00', 20261102, true, null, ['2026-11-02']]) assert.equal(validValue('link_hidden_on', v), false, JSON.stringify(v));
});
test('album_view는 card·thumb·line 글자만(PHOTO-위쪽두줄앨범보기, DB 검사와 같음)', () => {
  for (const v of ['card', 'thumb', 'line']) assert.equal(validValue('album_view', v), true, v);
  for (const v of ['', 'list', 1, true, null, ['card'], {v: 'card'}]) assert.equal(validValue('album_view', v), false, JSON.stringify(v));
});
test('phone_folders_off는 글자 배열 80개까지(PHOTO-폴더스위치, DB 검사와 같음)', () => {
  for (const v of [[], [''], ['DCIM/Camera/', 'Pictures/가족/'], ['a'.repeat(255)], Array.from({length:80}, (_, i) => `P/${i}/`)]) assert.equal(validValue('phone_folders_off', v), true, JSON.stringify(v).slice(0, 40));
  for (const v of ['DCIM/', [1], [null], ['a\nb'], ['a'.repeat(256)], Array.from({length:81}, (_, i) => `P/${i}/`), {a:1}, null]) assert.equal(validValue('phone_folders_off', v), false, JSON.stringify(v)?.slice(0, 40));
});
test('tg_view는 day·room 글자만(TG-방별보기, DB 검사와 같음)', () => {
  for (const v of ['day', 'room']) assert.equal(validValue('tg_view', v), true, v);
  for (const v of ['', 'rooms', 1, true, null, ['room'], {v: 'room'}]) assert.equal(validValue('tg_view', v), false, JSON.stringify(v));
});
test('org_tab은 log·table 글자만(DESK-현황표, DB 검사와 같음)', () => {
  for (const v of ['log', 'table']) assert.equal(validValue('org_tab', v), true, v);
  for (const v of ['', 'tbl', 1, true, null, ['table'], {v: 'table'}]) assert.equal(validValue('org_tab', v), false, JSON.stringify(v));
});
test('photo_sources는 onedrive·gdrive·phone 참·거짓만(PHOTO-출처, DB 검사와 같음)', () => {
  for (const v of [{}, {onedrive:true}, {onedrive:false, gdrive:false, phone:true}]) assert.ok(validValue('photo_sources', v), JSON.stringify(v));
  for (const v of [null, [], 'phone', {phone:1}, {icloud:true}, {onedrive:'true'}]) assert.equal(validValue('photo_sources', v), false, JSON.stringify(v));
});
test('photo_hint는 정수 0~9만(PHOTO-스와이프안내, DB 검사와 같음)', () => {
  for (let v = 0; v <= 9; v++) assert.ok(validValue('photo_hint', v), String(v));
  for (const v of [10, -1, 1.5, '1', true, null, [1]]) assert.equal(validValue('photo_hint', v), false, String(v));
});
test('note_boards·note_board 모양은 DB 검사와 같다(NOTE-보드여러개)', () => {
  const twelve = Array.from({length:12}, (_, i) => ({id:'b' + String(i).padStart(6, '0'), name:'보드' + i}));
  for (const v of [[], [{id:'b1a2b3c4', name:'국회 대응'}], twelve, [{id:'bzz9900aa11', name:'가'.repeat(20)}]]) assert.ok(validValue('note_boards', v), JSON.stringify(v));
  for (const v of [[...twelve, {id:'b999999', name:'x'}], {}, 'b1a2b3c4', [null], ['b1a2b3c4'], [{id:'b1a2b3c4'}], [{name:'x'}], [{id:'b1a2b3c4', name:''}], [{id:'b1a2b3c4', name:'가'.repeat(21)}],
    [{id:'b1a2b3c4', name:'줄\n바꿈'}], [{id:'B1A2B3C4', name:'x'}], [{id:'b12', name:'x'}], [{id:'b1a2b3c4', name:'x', z:1}], [{id:'b1a2b3c4', name:1}]]) assert.equal(validValue('note_boards', v), false, JSON.stringify(v));
  for (const v of ['all', 'b1a2b3c4']) assert.ok(validValue('note_board', v), v);
  for (const v of ['All', 'b12', '', 1, null, ['all']]) assert.equal(validValue('note_board', v), false, String(v));
});
test('note_view는 폴더·목록·포스트잇 셋만(NOTE-보기3가지)', () => {
  for (const v of ['folder', 'list', 'board']) assert.ok(validValue('note_view', v), v);
  for (const v of ['grid', '', null, 1, true, ['list']]) assert.equal(validValue('note_view', v), false, String(v));
});
test('menu_layout·home_cards 모양 검사', () => {
  const ok = {bar: ['home', 'basket'], rest: ['note']};
  assert.ok(validValue('menu_layout', ok)); assert.ok(validValue('home_cards', ['calendar', 'a_b-1'])); assert.ok(validValue('home_cards', []));
  for (const bad of [null, [], 'x', {}, {bar: ['home']}, {bar: ['home'], rest: [], extra: []}, {bar: [1], rest: []}, {bar: ['Home'], rest: []}, {bar: Array(7).fill('a'), rest: []}, {bar: [], rest: Array(25).fill('a')}]) assert.equal(validValue('menu_layout', bad), false, JSON.stringify(bad));
  for (const bad of [null, {}, 'x', [1], ['A'], ['a b'], Array(25).fill('a'), ['a'.repeat(31)]]) assert.equal(validValue('home_cards', bad), false, JSON.stringify(bad));
  assert.deepEqual(parsePrefs({menu_layout: ok, home_cards: ['x'], theme: 'navy'}), {menu_layout: ok, home_cards: ['x'], theme: 'navy'});
  assert.deepEqual(parsePrefs({menu_layout: {bar: 1, rest: []}, home_cards: 3}), {}, '틀린 칸만 버린다');
  assert.deepEqual(applyChanges({theme: 'navy'}, {menu_layout: ok}), {theme: 'navy', menu_layout: ok});
  assert.deepEqual(applyChanges({menu_layout: ok, theme: 'navy'}, {menu_layout: null}), {theme: 'navy'}, '비우기 = 처음대로');
});
test('바꾼 순서는 서버로 한 번에 보내고, 서버가 거절하면 알림과 함께 서버 값으로 돌아온다', async () => {
  const calls = [];
  let reject = false, stored = null;
  const rt = {context: {read: () => ({user: {id: 'u1'}})}, api: async (path, options = {}) => {
    calls.push([options.method || 'GET', path]);
    if (options.method === 'PATCH') { if (reject) throw Object.assign(new Error('check'), {status: 400}); stored = options.body.view_prefs; return [{}]; }
    return [{view_prefs: stored}];
  }};
  const heard = [];
  globalThis.window = {dispatchEvent: e => { heard.push(e.type + ':' + JSON.stringify(e.detail || {})); return true; }};
  globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  const prefs = createViewPrefs({runtime: () => rt, storage: () => null, setTimer: fn => { fn.t = true; return fn; }, clearTimer: () => {}});
  await prefs.load();
  const layout = {bar: ['home', 'team'], rest: ['basket']};
  assert.equal(prefs.set('menu_layout', layout, {rejectable: true}), true);
  assert.equal(prefs.get('menu_layout'), layout);
  await prefs.flush();
  assert.deepEqual(stored, {menu_layout: layout});
  reject = true;
  prefs.set('home_cards', ['tasks'], {rejectable: true});
  await prefs.flush();
  assert.equal(prefs.get('home_cards'), undefined, '거절된 칸은 서버가 아는 값으로');
  assert.ok(heard.some(h => h.startsWith('kptu:view-prefs-rejected') && h.includes('home_cards')));
  assert.deepEqual(prefs.get('menu_layout'), layout, '다른 칸은 그대로');
  assert.equal(prefs.set('menu_layout', {bar: 'x', rest: []}), false, '틀린 모양은 보내지 않는다');
  delete globalThis.window; delete globalThis.CustomEvent;
});
test('새 코드는 서버 저장만 쓴다(이 기기에만 남는 저장 없음)', () => {
  const banned = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'document\\.' + 'cookie'].join('|'));
  for (const file of ['menu-model.mjs', 'menu-layout.js', 'menu-edit.js', 'reorder-drag.js', 'home-summary.js', 'profile-status.js']) assert.doesNotMatch(read('app/' + file), banned, file);
});
test('메뉴 목록은 한 곳(menu-model.mjs)에서 정의하고 폰 하단바·[메뉴] 창·PC 왼쪽 메뉴가 읽는다', () => {
  assert.match(read('app/menu-layout.js'), /from '\.\/menu-model\.mjs'/);
  assert.match(read('app/topbar-actions.js'), /from '\.\/menu-model\.mjs'/);
  assert.match(read('app/mobile-tab-selection.mjs'), /from '\.\/menu-model\.mjs'/);
  assert.match(read('app/menu-edit.js'), /from '\.\/menu-model\.mjs'/);
  assert.match(read('app/index.html'), /id="menuEditModal"/);
});
test('MENU-세칸 · S71-32 · MENU-폰막대: 수정 창은 하단바·위 메뉴를 목록 하나로(폰 하단바 줄), PC 미리보기 없음, [메뉴] 창에 메뉴 줄 없음', () => {
  const edit = read('app/menu-edit.js');
  for (const name of ['bar', 'rest', 'tail', 'hidden']) assert.match(edit, new RegExp(`list\\('${name}'`), name);
  assert.match(edit, /폰 하단바 · 숨긴 메뉴 빼고 모두 이 순서/); // MENU-폰막대(요청 4123번)
  assert.doesNotMatch(edit, /pcSplit|data-menu-edit-preview|me-pv/, 'PC 왼쪽 메뉴 미리보기 상자 없음');
  const top = read('app/topbar-actions.js');
  assert.doesNotMatch(top, /\['calls','telegram','arsenal'\]\.forEach/, 'PC 맨 아래 묶음 표시를 세 메뉴 이름에 묶어 두지 않는다');
  assert.doesNotMatch(read('app/menu-model.mjs').split('export function pcSplit')[1].split('\n}')[0], /\.feed/, 'pcSplit은 저장값(아래 칸)만 본다');
  // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 폰 하단바라 [메뉴] 창에는 메뉴 줄·아래 칸 선이 없다(처음 모양도, 그리는 곳도).
  const html = read('app/index.html');
  assert.doesNotMatch(html, /<nav aria-label="더 보기">|data-menu-tail-line/);
  assert.doesNotMatch(read('app/menu-layout.js'), /SHEET_TAIL_LINE|data-sheet-item|moveFromSheet/);
});
test('note_sort는 changed·manual 글자만(S49-38 FOLDER-순서·색, DB 20261104201000과 같음)', () => {
  for (const v of ['changed', 'manual']) assert.equal(validValue('note_sort', v), true, v);
  for (const v of ['', 'Manual', 'name', 1, true, null, ['manual'], {v: 'manual'}]) assert.equal(validValue('note_sort', v), false, JSON.stringify(v));
});
test('photo_zoom은 기기 칸(app·phone·pc)마다 year·month·day 글자만(S49-48 PHOTO-연월보기, DB 20261104221000과 같음)', () => {
  assert.equal(validValue('photo_zoom', {phone: 'month', pc: 'year', app: 'day'}), true);
  assert.equal(validValue('photo_zoom', {}), true);
  for (const v of ['month', null, [], {tablet: 'month'}, {phone: 'week'}, {phone: 1}, {phone: {v: 'month'}}, {pc: ''}]) assert.equal(validValue('photo_zoom', v), false, JSON.stringify(v));
});
test('files_look은 기기 칸(app·phone·pc) 안 폭 칸(narrow·fold·wide)마다 list·grid·big 글자만(S51-20, DB 20261106200000과 같음)', () => {
  assert.equal(validValue('files_look', {app: {narrow: 'grid', fold: 'big'}, phone: {narrow: 'big'}, pc: {wide: 'list'}}), true);
  assert.equal(validValue('files_look', {}), true);
  assert.equal(validValue('files_look', {pc: {}}), true);
  for (const v of ['grid', null, [], {pc: 'grid'}, {tablet: {narrow: 'grid'}}, {pc: {tablet: 'grid'}}, {pc: {wide: 'g3'}}, {pc: {wide: 1}}, {pc: {wide: ''}}, {pc: {wide: 'GRID'}}])
    assert.equal(validValue('files_look', v), false, JSON.stringify(v));
});
test('files_look 한 기기 칸 쓰기는 다른 기기 칸을 덮지 않는다', () => {
  assert.deepEqual(applyChanges({files_look: {pc: {wide: 'grid'}}, theme: 'navy'}, {'files_look.app': {narrow: 'big'}}),
    {files_look: {pc: {wide: 'grid'}, app: {narrow: 'big'}}, theme: 'navy'});
});
