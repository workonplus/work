// 고른 사진 한 장(폰·원드라이브·구글 드라이브 칸) → 파일. 사진 화면의 보내기·공유와 사진 고르기 창으로 넣는 곳이 같이 쓴다.
// 큰 그림(긴 변 1600)이라 화면이 못 여는 원본(HEIC 등)도 그림으로 온다. 원본은 그대로 두고 사본만 만든다. 받지 못하면 null.
import {phonePhotos} from './phone-photos.js';
import {odPhotoBlob} from './diary-onedrive.js';
import {gdThumbBlob} from './gdrive-photos.js';
import {photoFile} from './photo-share.js';
import {shareFileName} from './photo-viewer-model.mjs';

export async function photoItemFile(rt, item) {
  const blob = item.kind === 'phone' ? await phonePhotos().blob(item, 'large') : item.kind === 'gdrive' ? await gdThumbBlob(rt, item.gdId, 'large') : await odPhotoBlob(rt, item.id, 'large');
  return blob ? photoFile(blob, shareFileName(item, blob.type)) : null;
}
