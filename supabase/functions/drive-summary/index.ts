// Deploy with verify_jwt=false: cron and the collector heartbeat have no JWT. Every path authenticates in core.
// No Google permissions creation or source-content logging. DB writes: AI-사용량줄 usage reports (POST ?action=ai_usage, collector
// secret only, one insert-only row in app_ai_external_usage). The nightly text path (text_backfill) was removed in S70-29.
// FEED-최신화즉시수집 (POST ?action=collector_pull, owner JWT only): one row of press counts via app_feed_pull_take (service role).
// LIB-이전파일정리 (POST ?action=library_prev_prune, cron secret only): moves expired previous library files to the Drive trash and marks
// them in app_documents.previous_files only (library-prev-prune.mjs).
// TRASH-자료실자료 ④ (POST ?action=document_trash_purge, cron secret only): permanently removes library documents trashed over 30 days ago,
// each with its own workspace's owner and Drive connection (_shared/document-purge.ts, the same path as the person's own [영구 삭제]).
import { createHandler } from './core.mjs';
import { createDocumentPurger } from './document-purger.ts';
import { inspectDriveFile, moveDriveFileToTrash } from '../_shared/drive-trash.ts';
import { withWebCors } from "../_shared/web-cors.ts";

Deno.serve(withWebCors(createHandler({
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    // S7-d: ledger tables are read with the owner's token + anon key (no service_role grant on them).
    SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
    // S71-01: 운영자 전용 구글 창구(드라이브 전체). 없으면 심사용 창구 그대로.
    GOOGLE_DRIVE_FULL_CLIENT_ID: Deno.env.get('GOOGLE_DRIVE_FULL_CLIENT_ID'),
    GOOGLE_DRIVE_FULL_CLIENT_SECRET: Deno.env.get('GOOGLE_DRIVE_FULL_CLIENT_SECRET'),
    DRIVE_SUMMARY_CRON_SECRET: Deno.env.get('DRIVE_SUMMARY_CRON_SECRET'),
    COLLECTOR_HEARTBEAT_SECRET: Deno.env.get('COLLECTOR_HEARTBEAT_SECRET'),
    // S52-46 FEED-최신화즉시수집: the Apps Script web app address and its body secret (POST ?action=collector_pull wakes it once).
    COLLECTOR_PULL_URL: Deno.env.get('COLLECTOR_PULL_URL'),
    COLLECTOR_PULL_SECRET: Deno.env.get('COLLECTOR_PULL_SECRET'),
    // AI-사용량줄: the same price overrides ai-assist·collector-feed use (optional; defaults in _shared/ai-prices.mjs, checked against _shared/ai-model.ts by tests).
    WEB2_AI_PRICE_IN_KRW_PER_MTOK: Deno.env.get('WEB2_AI_PRICE_IN_KRW_PER_MTOK'),
    WEB2_AI_PRICE_OUT_KRW_PER_MTOK: Deno.env.get('WEB2_AI_PRICE_OUT_KRW_PER_MTOK'),
    // 요청 #5421 ③: OpenAI 관리자 열쇠(실제 청구 읽기, openai-costs.mjs). 없으면 추정만.
    WEB2_OPENAI_ADMIN_KEY: Deno.env.get('WEB2_OPENAI_ADMIN_KEY'),
  },
  // LIB-이전파일정리: Drive trash (trashed=true, never DELETE) for the library's expired previous files; cron secret only.
  driveTrash: { inspect: inspectDriveFile, trash: moveDriveFileToTrash },
  purgeDocument: createDocumentPurger({ url: Deno.env.get('SUPABASE_URL') || '', key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', fetch }),
})));
