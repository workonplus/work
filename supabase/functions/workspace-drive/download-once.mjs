// 한 번짜리 내려받기 링크(표 app_drive_download_tokens): 파일을 받기 전에 '씀'으로 바꾸고, 그 줄을 바꾼 요청만 받는다.
// admin은 서버 키 클라이언트, id는 해시로 찾은 링크 줄의 번호.
const TABLE = 'app_drive_download_tokens';

/** '씀'으로 바꾼 시각. 이미 쓴 줄이면 null, 읽고 쓰지 못하면 던진다(받지 않는다). */
export async function claimDownload(admin, id, now = Date.now) {
  const at = new Date(now()).toISOString();
  const { data, error } = await admin.from(TABLE).update({ used_at: at }).eq('id', id).is('used_at', null).select('id');
  if (error) throw error;
  return Array.isArray(data) && data.length === 1 ? at : null;
}

/** 파일을 받지 못했을 때만: 내가 바꾼 줄을 되돌려 남은 시간 안에 다시 누를 수 있게 한다. */
export async function releaseDownload(admin, id, at) {
  await admin.from(TABLE).update({ used_at: null }).eq('id', id).eq('used_at', at);
}
