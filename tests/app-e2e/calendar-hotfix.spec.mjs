import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('calendar hotfix removes stale local calendar UI and returns OAuth to Web2',async()=>{
  const index=readFileSync('app/index.html','utf8');
  const plus=readFileSync('app/calendar-plus.js','utf8');
  const interactions=readFileSync('app/calendar-interactions-v2.js','utf8');
  const team=readFileSync('app/team.js','utf8');
  const callback=readFileSync('supabase/functions/public-policy-drive/index.ts','utf8');
  const bridge=readFileSync('app/calendar-return-bridge.js','utf8');
  const loader=readFileSync('app/loader-v2.js','utf8');
  const views=readFileSync('app/view-loader.js','utf8');
  const persistence=readFileSync('app/calendar-persistence.js','utf8');
  const calendarEdge=readFileSync('supabase/functions/google-calendar/index.ts','utf8');
  expect(index).not.toContain('팀 캘린더');
  expect(index).not.toContain('개인 캘린더');
  expect(plus).not.toContain('eventCalendarScope');
  expect(interactions).toContain('ciCreateSlot');
  expect(interactions).toContain('window.__KPTU_GOOGLE_EVENTS__');
  expect(index).not.toContain('id="eventGoogleColor" type="color"');
  expect(interactions).not.toContain('id="ciAppColor" type="color"');
  expect(interactions).not.toContain('id="ciGoogleColor" type="color"');
  expect(plus).toContain('window.KPTUCalendarColors=');
  expect(plus).toContain('state?.eventColors');
  expect(team).not.toContain('eventWeb2Color');
  expect(interactions).toContain("if(color?.touched)body.color_hex=color.hex");
  expect(calendarEdge).toContain('nearestColorId');
  expect(calendarEdge).toContain('payload.colorId=id');
  expect(calendarEdge).toContain('patch.colorId=id');
  expect(callback).toContain("const APP_URL = 'https://workonplus.com/work/app/';");
  expect(callback).toContain("u.searchParams.set('view', drive ? 'library' : 'calendar')");
  expect(callback).toContain("if (android) u.searchParams.set('native', 'android')");
  expect(bridge).toContain("params.get('native')==='android'");
  expect(bridge).not.toContain("/Android/i.test(navigator.userAgent)");
  expect(index).toContain('./loader-v2.js');
  expect(index).toContain('./app.js');
  expect(views).toContain("module('./calendar-persistence.js'");
  expect(views).not.toContain("calendar-persistence.js?v=");
  expect(persistence).not.toContain('showGoogleCalendar');
  expect(persistence).toContain("addEventListener('kptu:session-changed'");
  // #1256 added an optional single-calendar read (onlyCalendarId); the default still reads the saved calendar list.
  expect(calendarEdge).toContain("Array.isArray(c.calendar_ids)?c.calendar_ids:['primary']");
  expect(calendarEdge).toContain("singleEvents:'true'");
  expect(calendarEdge).toContain("orderBy:'startTime'");

});
