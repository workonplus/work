// SEC-기능PIN잠금: '이 원문이 지금 잠겨 글을 보이면 안 되나'의 한 판정. 메모·밑줄 모아 보기, 홈 다시 볼 밑줄, 연결 줄·고르기 창이 함께 쓴다.
//  - 기능에 달린 원문(텔레그램 등)은 memo-model.mjs MEMO_OPEN의 feature. 새 종류를 더하면 그 표 한 줄이면 된다.
//  - 노트는 잠근 폴더(feature-lock.js noteHidden).
import {memoFeature} from './memo-model.mjs';

const lock = () => window.KPTUFeatureLock;
export const featureLocked = feature => !!feature && !!lock()?.hides?.(feature) && !!lock()?.settings?.();
// type = 원문 종류(note·telegram·reading…), note = 그 노트(폴더를 아는 만큼).
// 잠긴 줄을 눌렀을 때 PIN 창 제목.
export const lockedTitle = type => type === 'note' ? '노트 잠김' : `${lock()?.FEATURE_NAMES?.[memoFeature({target_type: type})] || ''} 잠김`.trim();
export const sourceLocked = (type, note = null) => featureLocked(memoFeature({target_type: type})) || (type === 'note' && !!note && !!lock()?.noteHidden?.(note));
