// 지워진 Google 일정 판정(한 곳). 일정 창(calendar-interactions-v2.js)과 주요 일정 사본 맞추기(event-milestone-sync.js)가 같이 쓴다.
// 서버(supabase/functions/google-calendar googleReq)는 Google의 거절을 HTTP 400 + {error:'Google Calendar 요청 실패 (<Google 상태 숫자>)'}로 답한다.
// 그래서 화면은 HTTP 상태가 아니라 그 글의 숫자가 404·410인지만 본다(관문의 '함수 없음' 404나 다른 'not found' 글로 일정을 빼지 않는다).
export const goneEventError = e => /Google Calendar 요청 실패 \((?:404|410)\)/.test(String(e?.message || e || ''));
// Google은 지운 일정을 ID로 읽으면 200 + status 'cancelled'로 답하기도 한다. 서버는 status를 넘기지 않으므로 시작·끝이 모두 빈 껍데기도 같은 것으로 본다
// (살아 있는 일정은 시작·끝이 늘 있다).
export const goneEvent = ev => ev?.status === 'cancelled' || !!(ev?.id && !ev.start && !ev.end);

// 반복 범위를 아는 서버의 답인가(옛 서버는 etag 칸이 없다).
export const seriesReady = ev => !!ev && Object.prototype.hasOwnProperty.call(ev, 'etag');

// 묶음째 고치거나 지울 수 있나(초대받은 일정·본 일정을 못 읽은 일정은 그 한 회차만).
export const seriesWhole = ev => !!ev?.recurring && seriesReady(ev) && !!ev.series && !ev.series.locked;
