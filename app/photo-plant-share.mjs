// PLANTSHARE(요청 4187, 사용자 2026-12-20 '갤럭시 갤러리에서도 공유하기로'): 폰 [공유]로 받은 사진 → 식물에 넣을 사진 칸. 화면·서버 없음.
// 앱은 이름·종류·크기만 먼저 주고 파일은 식물을 고른 뒤 한 번 흘려준다(basket-share.js receive). 찍은 날은 photo-taken-model.mjs photoTaken 한 곳.
import {nameTakenAt, photoTaken} from './photo-taken-model.mjs';

export const isPhotoItem = item => /^image\//i.test(item?.type || '');
// 받기 전 칸: 이름에 찍은 때가 있으면(갤럭시 카메라 '20261203_101530.jpg') 판에서 '이미 있어요'를 미리 보인다. 마지막 판단은 받은 뒤.
export const sharedPreview = items => items.filter(isPhotoItem).map(({name}) => { const at = nameTakenAt(name); return {source: 'share', key: '', name, taken_at: at || '', approx: !at}; });
const print = async file => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
// 받은 파일들 → 사진 칸(고른 차례). 한 번에 같은 사진이 둘이면 하나만. 찍은 날을 모르면 day null(오늘 기록 + '찍은 날 모름').
export async function sharedPhotos(files, {now = Date.now()} = {}) {
  const out = [];
  for (const file of files) {
    const key = await print(file); if (out.some(x => x.key === key)) continue;
    const {iso, day} = await photoTaken(file, {now});
    out.push({source: 'share', key, name: file.name, taken_at: iso || '', day, approx: !iso, file});
  }
  return out;
}
