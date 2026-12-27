// 돌아보기 보고서 화면 시험의 가짜 서버(요청 #4182). 자료는 tests/fixtures/review-month.mjs(실제 길이의 가짜 한 달) 하나다.
// 서버 답은 흉내 내지 않고 진짜 서버 규칙(supabase/functions/ai-assist/review-report.ts)에 가짜 AI 답을 넣어 만든다(review-report-answer.mjs) — 화면과 서버의 모양이 어긋나면 이 시험이 깨진다.
import {openHome, OPERATOR_MENU_FEATURES} from './home-entry.mjs';
import {farSession} from './habit-view-fixture.mjs';
import * as F from '../../fixtures/review-month.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';


const ANSWER = fileURLToPath(new URL('./review-report-answer.mjs', import.meta.url));
export const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const N_NEW = 'c4000000-0000-4000-8000-000000000001', N_OLD = 'c4000000-0000-4000-8000-000000000002', N_PLAIN = 'c4000000-0000-4000-8000-000000000003';
const diaryId = day => `d4000000-0000-4000-8000-0000000000${day.slice(8)}`;
const color = {gray:['#5d6a70', '#c4ccd0'], green:['#4f6b4f', '#b9c3b0'], train:['#9a8f85', '#e7e1d8'], red:['#a32f2f', '#e2b15a'], flower:['#b3233a', '#3f6b4e'], soup:['#8a5a34', '#e3c9a0'], night:['#2b2b30', '#b45a7a'], rice:['#c9a563', '#f1ead8'], hill:['#3b5f7a', '#d9b98a'], lemon:['#d7b14a', '#e9e2d0'], beer:['#d9a441', '#fff3d6'], pasta:['#c4572e', '#f4dcae'], poster:['#1d2b53', '#ff77a8']};
// 사진 대신 그림(실제 사진 없음): 두 색이 번지는 풍경. receipt = 흰 종이에 검은 글줄, shot = 길쭉한 화면 갈무리.
const art = (name, w = 900, h = 1200) => {
  if (name === 'receipt') return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#fdfdfc"/>${Array.from({length:30}, (_, i) => `<rect x="80" y="${60 + i * 37}" width="${260 + i * 83 % 460}" height="14" fill="#222"/>`).join('')}</svg>`;
  if (name === 'shot') return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="1170"><rect width="540" height="1170" fill="#eef3ff"/><rect y="90" width="540" height="80" fill="#3c6ff0"/><rect x="30" y="220" width="300" height="60" fill="#fff"/></svg>`;
  if (name === 'cal') return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#fff"/>${[1, 2, 3, 4, 5, 6].map(i => `<rect x="${i * 128}" width="2" height="1200" fill="#dadce0"/>`).join('')}${[1, 2, 3, 4].map(i => `<rect y="${i * 240}" width="900" height="2" fill="#dadce0"/>`).join('')}${Array.from({length:12}, (_, i) => `<rect x="${i * 3 % 7 * 128 + 6}" y="${i % 5 * 240 + 60 + (i / 5 | 0) * 46}" width="${116 + i % 2 * 128}" height="36" rx="6" fill="${['#7986cb', '#33b679', '#f6bf26', '#e67c73'][i % 4]}"/>`).join('')}</svg>`;
  const [a, b] = color[name] || color.gray;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="300" height="400" fill="url(#g)"/><circle cx="196" cy="128" r="46" fill="${b}"/><path d="M0 300 L90 190 L160 260 L230 170 L300 250 V400 H0Z" fill="${a}" opacity=".8"/><path d="M0 340 L120 280 L300 330 V400 H0Z" fill="${a}"/></svg>`;
};
const pic = (id, o = {}) => ({drive_file_id:id, file_name:`${id}.jpg`, mime_type:'image/jpeg', ...o});
// 사용자는 사진을 대부분 글 안에 넣는다(body = 글 안, 그 앞 글 줄 번호 뒤에). 나머지는 사진 칸의 첨부.
export const PHOTOS = {
  '2026-12-02':[pic('receipt_1', {ocr:{text:'x'}})], // 영수증 한 장뿐인 날 → 달력은 짧은 말
  '2026-12-05':[pic('gray_1', {body:1}), pic('beer_1', {body:1})], '2026-12-07':[pic('receipt_2'), pic('flower_1', {body:1})], '2026-12-09':[pic('hill_1', {body:0})], '2026-12-10':[pic('words_1', {ocr:{text:'발표 자료 글자 '.repeat(20)}}), pic('shot_1')],
  '2026-12-12':[pic('poster_1', {body:0})], '2026-12-13':[pic('green_1'), pic('green_2', {body:0})], '2026-12-16':[pic('train_1')], '2026-12-17':[pic('red_1', {body:0})], '2026-12-18':[pic('pasta_1', {body:0})], '2026-12-19':[pic('night_1'), pic('beer_2', {body:0})],
};
// 달력 화면을 앱에서 잘라 글 안에 넣은 사진(요청 4844번): 이름에 갈무리 표시가 없고 글자도 아직 읽지 않았다. 앞 글 때문에 사람 사진으로 짐작된다.
export const CALENDAR = {'2026-12-15':[pic('cal_1', {file_name:'사진 자름 20261215-101010.jpg', body:0})]};
const COMMENTS = {train_1:'고향 가는 기차', green_1:'정상에서', flower_1:'꽃집 앞'};
// 이미 있는 사진 찾는 말(app_photo_words). 새로 알아보지 않고 읽기만 한다.
const PHOTO_WORDS = {beer_1:['맥주잔', 'object'], beer_2:['맥주', 'food'], poster_1:['포스터', 'text'], green_1:['산', 'nature'], green_2:['산길', 'nature'], hill_1:['공원', 'place'], pasta_1:['파스타', 'food'], flower_1:['꽃다발', 'plant']};
const MEALS = [['01', 'soup_1', '국수'], ['04', 'rice_1', '죽'], ['10', 'lemon_1', '김밥'], ['16', 'night_2', '역 우동'], ['18', 'soup_2', '국수']];
export const MATCHES = [['2026-12-02', '아스날', '가상 시티', 1, 1], ['2026-12-06', '가상 유나이티드', '아스날', 0, 2], ['2026-12-09', '아스날', '가상 로버스', 0, 1], ['2026-12-13', '아스날', '가상 타운', 3, 2], ['2026-11-29', '아스날', '지난달 팀', 5, 0]]
  .map(([date, home, away, homeScore, awayScore]) => ({id:date, date, home, away, homeScore, awayScore, season:'2026-27', competition:'Premier League', nextWatch:date === '2026-12-02' ? ['12월 7일 새벽(한국 시간) 가상 유나이티드 원정에서 이기는지.'] : []})); // 끝난 줄의 date는 그 나라 날짜(새벽 경기는 한국보다 하루 이르다)

// 옛 달 노트(나열로 만든 것) + 사용자가 덧붙인 글. 만든 줄의 지문은 앱의 계산으로 적는다.
const p = text => ({type:'paragraph', attrs:{style:'body2'}, ...(text ? {content:[{type:'text', text}]} : {})});
export const MEMO = '이 달에 내가 덧붙인 메모';
export async function oldMonthNote(page, {id = N_OLD, from = '2026-12-01', to = '2026-12-31'} = {}) {
  const made = [p('12/1 화'), p('◷ 10:00 가상 업무 약속 1'), p('내가 덧붙인 것')], content = [...made, p(MEMO)];
  const blocks = await page.evaluate(async nodes => { const M = await import(new URL('my-review-model.mjs', location.href).href); return nodes.map((n, i) => [i === 2 ? 'mine' : 'd:2026-12-01', M.nodeSig(n)]); }, made);
  return {id, kind:'note', title:'12월 한 달', raw_text:content.map(n => n.content[0].text).join('\n'), doc:{v:'ed1', doc:{type:'doc', content}}, occurred_at:`${to}T14:00:00Z`, created_at:`${F.TODAY}T01:00:00Z`, updated_at:`${F.TODAY}T01:00:00.000Z`,
    ai_export_allowed:true, attachments:[], metadata:{review:{v:1, kind:'month', from, to, made_at:`${F.TODAY}T01:00:00.000Z`, final:false, blocks, gone:[], counts:{}, top:[], photos:{}, suggest:[], dismissed:[]}}};
}

// 웹진 앞 모양(여는 글·주별 이야기, 테마 없음)으로 저장된 보고서 노트.
export async function oldReportNote(page, {id = N_PLAIN} = {}) {
  const report = {v:1, made_at:'2026-12-18T01:00:00.000Z', today:'2026-12-18', reason:'', message:'', title:'옛 AI 제목', lead:'옛 여는 글이다.',
    weeks:[{from:'2026-12-06', to:'2026-12-12', title:'옛 주 제목', text:['옛 첫 문단이다.', '옛 둘째 문단이다.'], photos:[]}], days:{'2026-12-09':{w:'산책', t:'옛 하루 글', m:''}}, cover:{}, hero:null,
    quotes:[], asks:[], edits:{'w:2026-12-06:title':'내가 고친 옛 제목'}, low:[], foods:[], games:[]};
  const note = await oldMonthNote(page, {id});
  note.metadata.review = {...note.metadata.review, report};
  return note;
}

// opts: ai 'ok'|'limit'|'down'|'bad', soon = 다음 주 투표를 앞둔 주, photos·records false면 그 재료 없음, hold(서버 답을 붙드는 약속)
export async function openReviewHome(page, {now = F.NOW, query = '', ai = 'ok', photos = true, rich = true, hold = null, features = OPERATOR_MENU_FEATURES, notes = [], soon = false, beforeLoad = null, calendar = false, od = {}, origins = {}, formatted = [], repeatLine = false} = {}) {
  const pics = calendar ? {...PHOTOS, ...CALENDAR} : PHOTOS;
  // od = {days:{'2026-12-13':[{id, name, taken_at}]}, connected, fail, hold} — 원드라이브 그날 사진. origins = {하루 기록 파일 id: 'onedrive:<id>'}.
  const seen = {diary:[], ai:[], posts:[], patches:[], photos:[], errors:[], od:[]}, state = {notes:[...notes], ai, hold, od:{days:{}, connected:true, fail:false, hold:null, ...od}};
  page.on('pageerror', e => seen.errors.push(e.message));
  // 하루 기록 행(글은 시험 중에 고쳐질 수 있다)
  const texts = {...(rich ? F.DIARY : {'2026-12-03':F.DIARY['2026-12-03']})};
  const docOf = (d, text) => {
    const body = photos ? (pics[d] || []).filter(f => f.body !== undefined) : [];
    // formatted = 글 안에 사진이 하나 더 있는(글자에는 없는) 날 — 서식 줄이 있는 날의 답 저장 시험(요청 #4965).
    if (formatted.includes(d)) body.push({drive_file_id:'fake_inline', body:0});
    if (!body.length) return null;
    return {v:'ed1', doc:{type:'doc', content:text.split('\n').flatMap((line, i) => [{type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:line}]}, ...body.filter(f => f.body === i).map(f => ({type:'image', attrs:{src:`drive:${f.drive_file_id}`}}))])}};
  };
  const rows = () => Object.entries(texts).map(([d, text]) => ({id:diaryId(d), journal_day:d, raw_text:text, doc:docOf(d, text), updated_at:F.NOW, attachments:photos ? (pics[d] || []).map(({body:_body, ...f}) => f) : [],
    metadata:{photo_origins:origins, body_photos:(pics[d] || []).filter(f => f.body !== undefined).map(f => f.drive_file_id), photo_comments:Object.fromEntries((pics[d] || []).filter(f => COMMENTS[f.drive_file_id]).map(f => [f.drive_file_id, COMMENTS[f.drive_file_id]]))}}));
  const routes = async () => {
    await farSession(page); // 시각이 12월이라 기본 가짜 로그인은 이미 끝난 것이 된다
    await page.route('https://od-thumb.example.test/**', r => r.fulfill({contentType:'image/svg+xml', headers:{'access-control-allow-origin':'*'}, body:art('hill')}));
    await page.route(`${SB}/functions/v1/onedrive-photos**`, async r => {
      const body = r.request().postDataJSON(); seen.od.push(body.action === 'photos' ? `photos:${body.month}` : body.action);
      if (body.action === 'status') return r.fulfill({json:{configured:true, connected:state.od.connected, folder:state.od.connected ? {name:'카메라'} : null, whole:true}});
      if (body.action === 'photos') {
        await state.od.hold;
        if (state.od.fail) return r.fulfill({status:502, json:{error:'onedrive_unavailable'}});
        return r.fulfill({json:{month:body.month, days:Object.fromEntries(Object.entries(state.od.days).filter(([d]) => d.startsWith(body.month))), truncated:false}});
      }
      if (body.action === 'photo-urls') return r.fulfill({json:{urls:Object.fromEntries(body.ids.map(id => [id, `https://od-thumb.example.test/${id}.svg`])), failed:{}}});
      return r.fulfill({json:{}});
    });
    await page.route('**/arsenal/matches.js*', r => r.fulfill({contentType:'text/javascript', body:`window.ARSENAL_MATCHES=${JSON.stringify(MATCHES)};`}));
    await page.route(`${SB}/rest/v1/rpc/app_day_lines`, r => r.fulfill({json:{lines:[]}})); // 그날 통화·메시지
    await page.route(`${SB}/rest/v1/app_note_folders**`, r => (r.request().method() === 'GET' ? r.fulfill({json:[]}) : r.fulfill({json:[{id:`f400000${Math.random().toString().slice(2, 3)}-0000-4000-8000-000000000000`, ...r.request().postDataJSON(), created_at:F.NOW}]})));
    await page.route(`${SB}/rest/v1/app_record_links?**`, r => (new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json:[]}) : r.fallback()));
    await page.route(`${SB}/rest/v1/app_diary_stars?**`, r => r.fulfill({json:photos ? [{source:'upload', item_key:'train_1', taken_day:'2026-12-16'}] : []}));
    await page.route(`${SB}/rest/v1/app_photo_words?**`, r => {
      const q = new URL(r.request().url()).searchParams, keys = q.get('item_key') || '', src = (q.get('source') || '').slice(3);
      return r.fulfill({json:Object.entries(PHOTO_WORDS).filter(([k]) => src === 'gdrive' && keys.includes(`"${k}"`)).map(([item_key, [word, cat]]) => ({source:src, item_key, word, origin:'auto', label:`clip:5:${cat}-0001`, score:.8}))});
    });
    await page.route(`${SB}/rest/v1/app_repeat_entries?**`, r => r.fulfill({json:photos && rich ? MEALS.map(([d, f, name], i) => ({id:`e${i}`, track_id:'t', day:`2026-12-${d}`, kind:'meal', data:{slot:'lunch', items:[{name}]}, photo:[{src:'att', id:`${diaryId(`2026-12-${d}`)}:${f}`}]})) : []}));
    await page.route(`${SB}/rest/v1/app_notes**`, r => {
      const req = r.request(), q = new URL(req.url()).searchParams, kind = q.get('kind');
      if (req.method() === 'GET') {
        if (kind === 'eq.diary') {
          const day = q.get('journal_day');
          const ids = q.get('id'); if (ids?.startsWith('in.(')) return r.fulfill({json:rows().filter(x => ids.slice(4, -1).split(',').includes(x.id))});
          if (day?.startsWith('eq.')) return r.fulfill({json:rows().filter(x => x.journal_day === day.slice(3))});
          if (!(q.getAll('journal_day')[0] || '').startsWith('gte.2026-12')) return r.fulfill({json:[]});
          return r.fulfill({json:rows()});
        }
        if (kind !== 'eq.note') return r.fulfill({json:[]});
        if (q.has('metadata->wardrobe->worn') || q.has('metadata->habit->>day') || q.has('metadata->>folder_id')) return r.fulfill({json:[]}); // 그날 생활 노트 없음
        const from = q.get('metadata->review->>from'), unit = q.get('metadata->review->>kind'), id = q.get('id');
        let list = state.notes;
        if (from) list = list.filter(n => `eq.${n.metadata?.review?.from}` === from && `eq.${n.metadata.review.kind}` === unit);
        if (id) list = list.filter(n => `eq.${n.id}` === id);
        return r.fulfill({json:list});
      }
      const body = req.postDataJSON();
      if (req.method() === 'POST' && body.kind === 'diary') return r.fulfill({status:409, json:{code:'23505', message:'app_notes_journal_day_unique'}}); // 그날 하루 기록이 이미 있다(하루에 하나)
      if (req.method() === 'POST') { seen.posts.push(body); const row = {id:N_NEW.slice(0, -1) + (4 + seen.posts.length), created_at:F.NOW, updated_at:'2026-12-19T03:00:00.000Z', ai_export_allowed:true, attachments:[], ...body}; state.notes.push(row); return r.fulfill({json:[row]}); }
      const diary = rows().find(x => `eq.${x.id}` === q.get('id'));
      if (diary) { seen.diary.push({day:diary.journal_day, text:body.raw_text, doc:body.doc}); texts[diary.journal_day] = body.raw_text; return r.fulfill({json:rows().filter(x => x.id === diary.id)}); }
      const id = (q.get('id') || '').slice(3), row = state.notes.find(n => n.id === id);
      if (!row || `eq.${row.updated_at}` !== q.get('updated_at')) return r.fulfill({json:[]}); // 다른 곳에서 먼저 고쳤으면 0줄
      seen.patches.push(body); Object.assign(row, body, {updated_at:new Date(Date.parse(row.updated_at) + 1000).toISOString()});
      return r.fulfill({json:[row]});
    });
    await page.route(`${SB}/functions/v1/basket-files?**`, r => {
      const q = new URL(r.request().url()).searchParams; if (q.get('action') !== 'photo') return r.fallback();
      const name = q.get('file_id'); seen.photos.push(`${name}:${q.get('size')}`);
      return r.fulfill({contentType:'image/svg+xml', headers:{'access-control-allow-origin':'*'}, body:art(name.split('_')[0])});
    });
    await page.route(`${SB}/functions/v1/google-calendar**`, r => {
      if (new URL(r.request().url()).searchParams.get('action') !== 'events') return r.fallback();
      const google = F.EVENTS.map((e, i) => ({id:`g${i}`, title:e.title, start:e.time ? `${e.day}T${e.time}:00+09:00` : e.day, end:e.time ? `${e.day}T11:00:00+09:00` : new Date(Date.parse(e.to) + 86400000).toISOString().slice(0, 10), allDay:!e.time, calendarId:'c', recurring:false, mine:true}));
      return r.fulfill({json:{connected:true, authorized:true, events:rich ? [...google, {id:'r', title:'매주 도는 회의', start:'2026-12-09', end:'2026-12-10', allDay:true, calendarId:'c', recurring:true, mine:true}, {id:'s', title:'남의 구독 일정', start:'2026-12-10', end:'2026-12-11', allDay:true, calendarId:'x', mine:false}] : []}});
    });
    await page.route(`${SB}/functions/v1/ai-assist`, async r => {
      const body = r.request().postDataJSON();
      if (body?.kind !== 'review_report') return r.fallback();
      seen.ai.push(body);
      const ran = spawnSync(process.execPath, [ANSWER], {input:JSON.stringify({body, rich, ai:state.ai, soon}), encoding:'utf8', env:{...process.env, NODE_OPTIONS:''}});
      if (ran.status !== 0) throw new Error(ran.stderr);
      const {status, json} = JSON.parse(ran.stdout);
      await state.hold;
      return r.fulfill({status, json});
    });
    await beforeLoad?.(state);
  };
  await openHome(page, {now, query, features, repeatLine, beforeLoad:routes});
  return {seen, state};
}
