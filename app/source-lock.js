// SEC-기능PIN잠금: '이 원문이 지금 잠겨 글을 보이면 안 되나'의 한 판정. 메모·밑줄 모아 보기, 홈 다시 볼 밑줄, 연결 줄·고르기 창이 함께 쓴다.
//  - 기능에 달린 원문(텔레그램 등)은 memo-model.mjs MEMO_OPEN의 feature. 새 종류를 더하면 그 표 한 줄이면 된다.
//  - 노트는 잠근 폴더(feature-lock.js noteHidden).
import {memoFeature} from './memo-model.mjs';

const lock = () => window.KPTUFeatureLock;
export const featureLocked = feature => !!feature && !!lock()?.hides?.(feature) && !!lock()?.settings?.();
// 노트 한 장(폴더를 아는 만큼)을 지금 그리면 안 되나. 잠금 설정을 아직 모르면 가린다(그리는 화면은 KPTUFeatureLock.ready()를 기다린 뒤 그린다). 잠금 기능이 없는 화면(시험 등)은 그대로.
export const noteShut = note => { const l = lock(); return !!l && (!l.settings?.() || !!l.noteHidden?.(note)); };
// 어느 폴더였는지 모르는 노트: 노트 잠금이 걸려 있는 동안 가린다.
export const unknownNoteShut = () => { const l = lock(); return !!l && (!l.settings?.() || !!l.notesHidden?.()); };
// 휴지통 줄(노트 휴지통 · 사업 관리 휴지통)의 지운 노트. place = 서버 목록이 준 폴더(project-trash-model.mjs), 없으면 모름.
export const trashNoteShut = row => row?.kind === 'note' && row.note_kind === 'note' && (row.place ? noteShut(row.place) : unknownNoteShut());
export const lockReady = () => lock()?.ready?.() || Promise.resolve(null);
export const askNoteLock = (from = null) => lock()?.askHere?.({title: '노트 잠김', from});
// 잠긴 노트가 그 칸의 글 전부일 때의 한 줄(홈 '오늘 사진' 칸과 같은 모양). 누르면 그 자리 PIN 창(feature-lock.js data-lock-here).
export const NOTE_LOCKED_HTML = '<p class="wait-empty" data-wait-empty data-note-locked data-lock-here="notes">잠김 <button type="button" class="row-act lk-open">풀기</button></p>';
// type = 원문 종류(note·telegram·reading…), note = 그 노트(폴더를 아는 만큼).
// 잠긴 줄을 눌렀을 때 PIN 창 제목.
export const lockedTitle = type => type === 'note' ? '노트 잠김' : `${lock()?.FEATURE_NAMES?.[memoFeature({target_type: type})] || ''} 잠김`.trim();
export const sourceLocked = (type, note = null) => featureLocked(memoFeature({target_type: type})) || (type === 'note' && !!note && !!lock()?.noteHidden?.(note));
