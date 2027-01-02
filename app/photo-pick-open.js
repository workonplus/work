// 사진을 더하는 단추가 누른 순간 묻는 한 곳: 앱 안 사진 고르기 창을 열까, 기본 고르기 창을 열까(규칙은 photo-pick-model.mjs picksInside).
// 서버에 새로 묻지 않는다(기본 창은 누른 그 순간에만 열 수 있어 기다릴 수 없다). 창 본체(photo-pick.js)는 처음 누를 때 불러온다.
// 화면에서 가르는 것은 보안이 아니다: 사진 읽기는 서버가 같은 기능 목록과 주인 확인으로 막는다.
import {knownFeatures} from './my-features.js';
import {phonePhotos} from './phone-photos.js';
import {readDeviceSources} from './photo-sources-device.js';
import {picksInside} from './photo-pick-model.mjs';

// 사진 화면을 PIN으로 잠갔으면(또는 잠금 설정을 아직 모르면) 여기서도 사진을 펼치지 않는다.
export function photosLocked() {
  const lock = window.KPTUFeatureLock;
  return !!lock && (!lock.settings() || lock.anyHidden('photos'));
}
// drive: 부르는 화면이 아는 원드라이브 연결(true·false, 아직 모르면 null — 그러면 앱 안 창을 열고 거기서 [이 기기의 파일…]을 쓸 수 있다).
export function picksInApp(rt = window.KPTURuntime, {drive = null} = {}) {
  const phone = phonePhotos();
  return picksInside({features: knownFeatures(rt), locked: photosLocked(), phone: phone.usable && !phone.state().off, drive, gdrive: readDeviceSources().gdrive});
}
