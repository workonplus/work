// 기능 모음(고정 목록). 새 기능은 여기에 더하지 않고 features/ 안 자기 파일만 채운다(docs/design/tg-bot-build.md).
import { feature as records } from './features/records.mjs';
import { feature as google } from './features/google.mjs';
import { feature as alerts } from './features/alerts.mjs';
import { feature as browse } from './features/browse.mjs';
import { feature as capture } from './features/capture.mjs';
import { feature as life } from './features/life.mjs';
import { feature as reports } from './features/reports.mjs';

export const FEATURES = Object.freeze([records, google, alerts, browse, capture, life, reports]);
