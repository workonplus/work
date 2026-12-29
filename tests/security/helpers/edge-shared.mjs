// Edge 함수 index.ts를 import 줄을 지우고 직접 실행하는 시험용 도우미(EDGE-서버함수정리).
// 지운 import 대신 실제 _shared/web-cors.ts·_shared/safe-error.ts를 그대로 넘긴다(가짜 구현 없음).
import { withWebCors, applyWebCors, WEB2_ORIGINS } from '../../../supabase/functions/_shared/web-cors.ts';
import { safeErrorMessage, safeErrorLog, SAFE_ERROR_FALLBACK } from '../../../supabase/functions/_shared/safe-error.ts';
// MULTI ②-2: 작업공간별 Drive 연결 도우미도 실제 코드를 그대로 넘긴다.
import { callerOwnerWorkspace, isWorkspaceId, WorkspaceDriveError, workspaceDriveConnected, workspaceDriveToken } from '../../../supabase/functions/_shared/workspace-drive-token.ts';
// CAL-일정첨부 6번(S59-23): 부른 사람 자기 캘린더 토큰·일정 첨부 확인 도우미도 실제 코드를 그대로 넘긴다.
import { calendarAccessToken, CalendarTokenError } from '../../../supabase/functions/_shared/google-calendar-token.ts';
import { EventAttachError, eventFolderOrigin, findEventAttachment, isEventRef } from '../../../supabase/functions/_shared/event-attach-file.ts';
// TRASH-자료실자료 ②: 자료 영구 삭제(원본 판정 → Drive 휴지통 → 자료 행)도 실제 코드를 그대로 넘긴다.
import { purgeDocument } from '../../../supabase/functions/_shared/document-purge.ts';
// MCP-Claude읽기 M-2: 위임 열쇠(client_id) 거절 검사도 실제 코드를 그대로 넘긴다.
import { isDelegatedToken } from '../../../supabase/functions/_shared/delegated-token-guard.mjs';
// S70-55 I-3: AI 기능 키 표(기능별 사용 기록)도 실제 코드를 그대로 넘긴다.
import { FUNCTION_FEATURES } from '../../../supabase/functions/_shared/ai-features.mjs';
// PC-끌어놓기세칸 ①: 자료실 받는 폴더 검사(library-files receive=required)도 실제 코드를 그대로 넘긴다.
import { liveReceiveFolder, receiveWish } from '../../../supabase/functions/_shared/receive-folder.mjs';
// 요청 #3838 LB4: 정해진 폴더에 처음부터 만들기(library-files folder_id·교체)도 실제 코드를 그대로 넘긴다.
import { fileIntoFolder, folderWish, readDocumentFolderDrive, readUploadFolder, uploadParents } from '../../../supabase/functions/_shared/upload-folder.mjs';
// 이용자 기능 줄이기(이슈 #5071): 전체 기능 문(동작 표·판정)도 실제 코드를 그대로 넘긴다.
import { createSlimGate, slimAttachedDocument, slimFullReader, slimLibraryUploadAction, slimVerdict, SLIM_CODE, SLIM_MESSAGE, SLIM_STATUS } from '../../../supabase/functions/_shared/slim-gate.mjs';
// OPS-연결끊김알림 2: 구글 답 가르기(갱신 거절·권한 모자람·사용량 제한)도 실제 코드를 그대로 넘긴다.
import { forbiddenKind, refreshRefused } from '../../../supabase/functions/_shared/google-reply.mjs';

export const EDGE_SHARED = { forbiddenKind, refreshRefused, withWebCors, applyWebCors, WEB2_ORIGINS, safeErrorMessage, safeErrorLog, SAFE_ERROR_FALLBACK,
  callerOwnerWorkspace, isWorkspaceId, WorkspaceDriveError, workspaceDriveConnected, workspaceDriveToken,
  calendarAccessToken, CalendarTokenError, EventAttachError, eventFolderOrigin, findEventAttachment, isEventRef, purgeDocument, isDelegatedToken, FUNCTION_FEATURES, liveReceiveFolder, receiveWish,
  fileIntoFolder, folderWish, readDocumentFolderDrive, readUploadFolder, uploadParents,
  createSlimGate, slimAttachedDocument, slimFullReader, slimLibraryUploadAction, slimVerdict, SLIM_CODE, SLIM_MESSAGE, SLIM_STATUS };
globalThis.__edgeShared = EDGE_SHARED;
export const EDGE_PRELUDE = 'const { forbiddenKind, refreshRefused, withWebCors, safeErrorMessage, safeErrorLog, callerOwnerWorkspace, WorkspaceDriveError, workspaceDriveToken, calendarAccessToken, CalendarTokenError, EventAttachError, eventFolderOrigin, findEventAttachment, isEventRef, purgeDocument, isDelegatedToken, FUNCTION_FEATURES, liveReceiveFolder, receiveWish, fileIntoFolder, folderWish, readDocumentFolderDrive, readUploadFolder, uploadParents, createSlimGate, slimAttachedDocument, slimFullReader, slimLibraryUploadAction, slimVerdict, SLIM_CODE, SLIM_MESSAGE, SLIM_STATUS } = globalThis.__edgeShared;\n';
// import 줄 중 위 공용 도구만 지운다(다른 import는 각 시험이 원래대로 처리).
export const stripEdgeShared = source => source.replace(/^import .*_shared\/(?:(?:web-cors|safe-error|workspace-drive-token|google-calendar-token|event-attach-file|document-purge)\.ts|(?:delegated-token-guard|ai-features|receive-folder|upload-folder|slim-gate|google-reply)\.mjs).*$/gm, '');
export const withEdgeShared = source => EDGE_PRELUDE + stripEdgeShared(source);
