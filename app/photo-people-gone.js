// PHOTO-사람 없는 사진(이슈 5625번, 설계 docs/design/photo-people-moved.md): 지운 사진의 얼굴을 빼고 번호가 바뀐 사진을 잇는 일을 서버에 시키는 한 곳.
// '없어짐' 표시를 하고 세고 잇는 것은 서버 함수 app_photo_people_sync다(원드라이브는 서버 색인만으로 판단). 여기는 폰 사진이 지금 있는지만 폰에 물어 알려 준다.
// - 폰이 사진첩을 온전히 읽었을 때만 알린다: 전체 허용이고, 묻는 묶음마다 함께 물은 '있는 줄 아는 사진' 한 장이 꼭 돌아와야 한다(사진 쪽만 못 읽은 답에 속지 않게).
// - 사진 이름은 보내지 않는다. 같은 파일인지 견줄 지문(작업공간·이름·크기의 SHA-256 앞 32자)만 보낸다 — 서버 private.app_photo_people_drive와 같은 셈.
// 기기 저장 없음(마지막에 본 때는 화면 메모리만).
const RPC = '/rest/v1/rpc/', PART = 400, SIGS = 2000;
export const CHECK_MS = 30 * 60 * 1000;
const key = id => `ms:${id}`;

/** 같은 파일의 지문. 크기나 이름을 모르면 ''. */
export async function photoSig(workspace, item) {
  const name = String(item?.name || '').normalize('NFC').replace(/^ +| +$/g, '').replace(/[A-Z]/g, c => c.toLowerCase());
  if (!workspace || !name || !(item.size_bytes > 0)) return '';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${workspace}|${name}|${item.size_bytes}`));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
/** 이 번호들 가운데 폰에 있는 사진: Map(번호 → 사진 칸). 온전히 읽었다고 확인되지 않으면 null. */
export async function onPhone(phone, ids) {
  if (!ids.length) return new Map();
  if (phone.state?.()?.access !== 'full') return null;
  const sure = (await phone.page({limit: 60})).items.find(x => !x.video)?.phoneId; if (!sure) return null;
  const out = new Map();
  for (let i = 0; i < ids.length; i += PART) {
    const got = await phone.byIds([...ids.slice(i, i + PART), sure]); if (!got.some(x => x.phoneId === sure)) return null;
    for (const x of got) out.set(x.phoneId, x);
  }
  return out;
}

export function createGoneCheck({rt, phone, now = () => Date.now()}) {
  let at = 0, sigs = Promise.resolve();
  const send = body => rt.api(`${RPC}app_photo_people_sync`, {method: 'POST', body: {p_away: null, p_back: null, p_sigs: null, ...body}, singleFlight: false});
  const list = v => (Array.isArray(v) ? v : []).filter(Number.isSafeInteger).map(String);
  // 지문은 화면을 기다리게 하지 않고 뒤에서. 못 보내면 다음에 다시.
  async function sendSigs(bare, here) {
    const ws = rt.context?.read?.()?.workspace?.id;
    for (let i = 0; i < bare.length; i += SIGS) {
      const all = await Promise.all(bare.slice(i, i + SIGS).map(async id => [key(id), await photoSig(ws, here.get(id))])), some = all.filter(x => x[1]);
      if (some.length) await send({p_sigs: Object.fromEntries(some)});
    }
  }
  return {
    /** 지운·옮긴 사진을 서버에 맞춘다. 답 = 바뀐 것이 있는가(있으면 목록을 다시 받는다). 30분에 한 번. */
    async check() {
      if (at && now() - at < CHECK_MS) return false;
      const mine = at = now();
      try {
        const v = await rt.api(`${RPC}app_photo_people_phone`, {singleFlight: false}), live = list(v?.live), gone = list(v?.gone);
        const here = await onPhone(phone, [...live, ...gone]).catch(() => null); // 폰에 못 물었으면 원드라이브만
        const got = await send(here ? {p_away: live.filter(id => !here.has(id)).map(key), p_back: gone.filter(id => here.has(id)).map(key)} : {});
        if (here) sigs = sendSigs(list(v?.bare).filter(id => here.has(id)), here).catch(() => {});
        return !!(got?.gone || got?.back || got?.moved);
      } catch (error) { if (at === mine) at = 0; throw error; }
    },
    again() { at = 0; },
    idle: () => sigs,
  };
}
