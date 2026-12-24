// TGSEND PR4(요청 4380, 설계 docs/design/tg-send.md 4.2·6·12절): 내 프로필 '텔레그램 보내기' 장의 글자·판단(화면 없이 시험).
// 화면 주인은 tg-send-settings.js 하나. 여기에는 상태 → 글자, 서버 거절 코드 → 일상어, 보낸 기록 줄 요약만 둔다.

export const STATUS = Object.freeze(['off', 'pending_code', 'pending_password', 'connected']);

/** 서버 status 답 → 화면 상태. 모르는 값·빈 답은 null(장 없음). */
export function tgState(answer) {
  if (!answer || answer.ok !== true || !STATUS.includes(answer.status)) return null;
  return {
    status: answer.status,
    name: typeof answer.display_name === 'string' ? answer.display_name : '',
    connectedAt: typeof answer.connected_at === 'string' ? answer.connected_at : '',
    ready: answer.ready === true,
  };
}

/** 첫 화면 줄 오른쪽 요약. */
export const summaryText = s => (!s ? '' : s.status === 'connected' ? '연결됨' : s.status === 'off' ? '꺼짐' : '연결하는 중');

/** 전화번호 입력 → 서버에 보낼 값(국가번호 포함 숫자, 앞 + 하나). 모양이 틀리면 ''. */
export function phoneValue(raw) {
  const v = String(raw ?? '').replace(/[\s().-]/g, '');
  return /^\+?[1-9][0-9]{6,14}$/.test(v) ? (v.startsWith('+') ? v : `+${v}`) : '';
}
export const codeValue = raw => {
  const v = String(raw ?? '').replace(/\s/g, '');
  return /^[0-9]{4,8}$/.test(v) ? v : '';
};

// 서버 거절 코드(tg-send handler.ts) → 일상어. 모르는 코드는 한 가지 말로.
const ERRORS = Object.freeze({
  BAD_PHONE: '전화번호를 확인해 주세요. 국가번호부터 넣어요(예: +82 10…).',
  BAD_CODE: '코드가 맞지 않아요. 텔레그램 앱에 온 코드를 그대로 넣어 주세요.',
  CODE_EXPIRED: '코드가 지났어요. 처음부터 다시 해 주세요.',
  BAD_PASSWORD: '2단계 비밀번호가 맞지 않아요.',
  LOGIN_EXPIRED: '시간이 지났어요. 처음부터 다시 해 주세요.',
  LOGIN_LIMIT: '오늘 연결 시도를 다 썼어요(하루 5번). 내일 다시 해 주세요.',
  ALREADY_CONNECTED: '이미 연결되어 있어요.',
  TG_NOT_READY: '서버 준비가 아직 안 됐어요(관리자 설정 필요).',
  NOT_ALLOWED: '이 계정에서는 쓸 수 없어요.',
});
export function errorText(err) {
  const code = String(err?.serverCode || err?.code || '');
  if (code === 'TG_BLOCKED') {
    const wait = Number(err?.retryAfter);
    return Number.isFinite(wait) && wait > 0
      ? `텔레그램이 잠시 막았어요. ${wait >= 120 ? `${Math.ceil(wait / 60)}분` : `${Math.max(1, Math.round(wait))}초`} 뒤 다시 해 주세요.`
      : '텔레그램이 잠시 막았어요. 조금 뒤 다시 해 주세요.';
  }
  return ERRORS[code] || '하지 못했어요. 잠시 뒤 다시 해 주세요.';
}

// 보낸 기록 한 줄: 글 앞부분 + 결과 숫자. 사람마다 결과는 펼친 줄에서.
const RESULT = Object.freeze({sent: '보냄', failed: '실패', skipped: '보내지 않음', queued: '보내는 중'});
const REASON = Object.freeze({
  PRIVACY: '상대가 막음', GONE: '없는 계정', CHANGED: '다른 사람', TG_BLOCKED: '텔레그램이 막음', ERROR: '오류',
  CANCELLED: '안 보냄', STOPPED: '앞에서 멈춤', DUPLICATE: '방금 보냄', INTERRUPTED: '중단', EXPIRED: '시간 지남', TG_NOT_CONNECTED: '연결 끊김',
});
// 첨부가 든 일의 까닭(서버 기록 reason_detail). 일부만 갔거나 갔는지 모르는 것은 '실패'로 뭉뚱그리지 않는다.
const DETAIL = Object.freeze({
  CHANGED_GROUP: '방 인원이 그사이 많이 늘어 보내지 않음 — Claude에게 다시 보내 달라고 하세요', CHAT_WRITE_FORBIDDEN: '이 방에 글을 쓸 수 없음', CHAT_ADMIN_REQUIRED: '관리자만 쓸 수 있는 방',
  CHANNEL_PRIVATE: '나간 방이거나 없는 방',
  CHANGED_FILE: '파일이 그사이 바뀜', FILE_NOT_FOUND: '파일이 없음', DRIVE_NOT_CONNECTED: '드라이브 연결 끊김', UNCERTAIN: '갔는지 모름 — 텔레그램에서 확인해 주세요',
});
// 단체방 줄은 사람 말(계정·상대) 대신 방 말로.
const GROUP_REASON = Object.freeze({PRIVACY: '이 방에 글을 쓸 수 없음', GONE: '나간 방이거나 없는 방', CHANGED: '다른 방'});
export function resultLabel(status, reason, detail = '', group = false) {
  const why = DETAIL[detail] || (/^PARTIAL_/.test(detail || '') ? '일부만 감 — 텔레그램에서 확인해 주세요' : '') || (/^SLOWMODE_WAIT/.test(detail || '') ? '방이 느린 모드 — 조금 뒤 다시' : '')
    || (reason ? (group && GROUP_REASON[reason]) || REASON[reason] || '' : '');
  return [RESULT[status] || String(status || ''), why].filter(Boolean).join(' · ');
}
const isGroup = i => i?.peer_kind === 'chat' || i?.peer_kind === 'channel';
export function sendLine(job, items) {
  const mine = (Array.isArray(items) ? items : []).filter(i => i.job_id === job.id);
  const sent = mine.filter(i => i.status === 'sent').length;
  const head = String(job.text || '').replace(/\s+/g, ' ').trim();
  const files = (Array.isArray(job.files) ? job.files : []).map(f => String(f?.name || '')).filter(Boolean);
  return {
    text: [...head].length > 40 ? `${[...head].slice(0, 40).join('')}…` : head,
    files: files.length > 1 ? `${files[0]} 외 ${files.length - 1}` : files[0] || '',
    sum: mine.some(isGroup) ? (sent ? '단체방에 보냄' : '단체방 · 못 보냄') : `${sent}/${Number(job.recipient_count) || mine.length}명 보냄`,
    people: mine.sort((a, b) => a.position - b.position).map(i => ({name: (isGroup(i) ? '[단체방] ' : '') + String(i.name || ''), result: resultLabel(i.status, i.reason, i.reason_detail, isGroup(i))})),
  };
}
