import { test, expect } from "@playwright/test";
import { openHome } from "./helpers/home-entry.mjs";
// CAL-일정사본맞추기(S86-06): 홈 '다가오는 일' 칩은 사업영역 주요 일정 행(구글 일정의 사본)을 읽지만, 날짜·제목은 살아 있는 일정을 따른다.
// 고정 시각 2026-10-06 10:00(서울). 일정 제목·날짜는 모두 가짜 값.
const SB = "https://xmlkxfjeagycwttklxjw.supabase.co";
const schedule = (page) => page.locator("#homeView [data-journal-schedule]");
const chips = (page) => schedule(page).locator("[data-journal-dday] .journal-dday-chip");
const row = (id, start_at, extra = {}) => ({ id: "ms-" + id, project_id: "child", title: "일정 A", status: "planned", start_at, google_calendar_id: "c", google_event_id: id, ...extra });
const ev = (id, start, title = "일정 A") => ({ id, calendarId: "c", title, start, end: start.replace("T14:", "T15:") }); // 시작은 모두 14시, 끝은 한 시간 뒤(일정 창은 끝이 시작보다 뒤여야 저장)

// events: 살아 있는 일정(저장하면 바뀜), milestones: 사본 행(PATCH하면 바뀜). 돌려주는 patches는 사본에 간 PATCH 기록.
async function routes(page, { events, milestones }) {
  const patches = [];
  await page.route("**/functions/v1/google-calendar**", async (route) => {
    const req = route.request(), u = new URL(req.url()), action = u.searchParams.get("action");
    if (req.method() === "POST") {
      const b = req.postDataJSON(), e = events.find((x) => x.id === b.event_id);
      if (e) Object.assign(e, { title: b.title, start: b.start_iso || e.start, end: b.end_iso || e.end });
      return route.fulfill({ json: { ok: true, event: { ...e, recurring: false, organizationIds: [], location: "" } } });
    }
    if (action === "events") return route.fulfill({ json: { events } });
    if (action === "event") {
      const e = events.find((x) => x.id === u.searchParams.get("eventId"));
      return e ? route.fulfill({ json: { event: { ...e, recurring: false, organizationIds: [], location: "" } } }) : route.fulfill({ status: 400, json: { error: "Google Calendar 요청 실패 (404)" } });
    }
    return route.fallback();
  });
  await page.route(SB + "/rest/v1/app_project_milestones**", async (route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fulfill({ json: milestones });
    const q = new URL(req.url()).searchParams, gid = (q.get("google_event_id") || "").replace(/^eq\./, ""), id = (q.get("id") || "").replace(/^eq\./, ""), body = req.postDataJSON();
    patches.push({ gid, id, body });
    for (const m of milestones) if ((gid && m.google_event_id === gid) || (id && m.id === id)) Object.assign(m, body);
    return route.fulfill({ status: 204, body: "" });
  });
  return patches;
}
async function open(page, data) {
  await page.setViewportSize({ width: 412, height: 900 });
  const out = {};
  await openHome(page, { beforeLoad: async () => { out.patches = await routes(page, data); } });
  return out;
}

test("옛 날짜로 남은 사본이 가리키는 일정이 이미 지났으면 다가오는 일에 없다", async ({ page }) => {
  await open(page, {
    milestones: [row("passed", "2026-10-09T05:00:00.000Z"), row("ahead", "2026-10-08T05:00:00.000Z", { title: "일정 B" })],
    events: [ev("passed", "2026-10-03T14:00:00+09:00"), ev("ahead", "2026-10-08T14:00:00+09:00", "일정 B")],
  });
  await expect(chips(page)).toHaveText(["D-2 일정 B"]);
});
test("사본 제목이 옛것이어도 칩은 일정의 지금 제목, 사본도 저절로 고쳐진다", async ({ page }) => {
  const milestones = [row("a", "2026-10-08T05:00:00.000Z", { title: "일정 A (옛)" })];
  const { patches } = await open(page, { milestones, events: [ev("a", "2026-10-08T14:00:00+09:00", "일정 A")] });
  await expect(chips(page)).toHaveText(["D-2 일정 A"]);
  await expect.poll(() => milestones[0].title).toBe("일정 A");
  expect(patches.some((p) => p.id === "ms-a" && p.body.title === "일정 A")).toBe(true);
});
test("지운 일정의 사본은 칩에 없다", async ({ page }) => {
  await open(page, {
    milestones: [row("deleted", "2026-10-08T05:00:00.000Z"), row("kept", "2026-10-09T05:00:00.000Z", { title: "일정 C" })],
    events: [ev("kept", "2026-10-09T14:00:00+09:00", "일정 C")],
  });
  await expect(chips(page)).toHaveText(["D-3 일정 C"]);
});
test("D-숫자 경계: 어제는 안 뜨고 오늘 D-day, 내일 D-1, 모레 D-2", async ({ page }) => {
  const m = (id, title, start_at) => ({ id, project_id: "child", title, status: "planned", start_at });
  await open(page, { events: [], milestones: [m("y", "어제 일", "2026-10-05"), m("t", "오늘 일", "2026-10-06"), m("n", "내일 일", "2026-10-07"), m("m", "모레 일", "2026-10-08")] });
  await expect(chips(page)).toHaveText(["D-day 오늘 일", "D-1 내일 일", "D-2 모레 일"]);
});
test("반복 칸을 늦게 받아도 제목은 바로 채워지고, 그사이 고친 제목이 그대로 저장된다", async ({ page }) => {
  let go; const held = new Promise((done) => { go = done; });
  await page.route((u) => u.pathname.endsWith("/app/calendar-repeat.js"), async (r) => { await held; await r.continue(); });
  await open(page, { milestones: [row("a", "2026-10-08T05:00:00.000Z")], events: [ev("a", "2026-10-08T14:00:00+09:00", "일정 A")] });
  await chips(page).first().click();
  await expect(page.locator("#ciGoogleTitle")).toHaveValue("일정 A"); // 반복 칸을 기다리지 않는다
  await page.locator("#ciGoogleTitle").fill("일정 A 바꾼 제목");
  await expect(page.locator("#ciGoogleSave")).toBeDisabled(); // 반복 칸을 다 받기 전에는 저장하지 않는다
  go();
  await page.locator("#ciGoogleSave").click();
  await expect(page.locator("#ciGoogleModal")).toBeHidden();
  await expect(chips(page)).toHaveText(["D-2 일정 A 바꾼 제목"]);
});
test("일정 창에서 제목을 고쳐 저장하면 새로고침 없이 홈 칩이 바뀐다", async ({ page }) => {
  const { patches } = await open(page, { milestones: [row("a", "2026-10-08T05:00:00.000Z")], events: [ev("a", "2026-10-08T14:00:00+09:00", "일정 A")] });
  await expect(chips(page)).toHaveText(["D-2 일정 A"]);
  await chips(page).first().click();
  await expect(page.locator("#ciGoogleTitle")).toHaveValue("일정 A"); // 읽어 온 값이 찬 뒤에 고친다
  await page.locator("#ciGoogleTitle").fill("일정 A 바꾼 제목");
  await page.locator("#ciGoogleSave").click();
  await expect(page.locator("#ciGoogleModal")).toBeHidden();
  await expect(chips(page)).toHaveText(["D-2 일정 A 바꾼 제목"]);
  expect(patches.some((p) => p.gid === "a" && p.body.title === "일정 A 바꾼 제목")).toBe(true);
});
// 이슈 5490번: 담당조직 고르는 칸이 저장하는 사이에 채워지면, 고친 것이 없는데도 '이후 수정한 내용…'으로 보고 창이 닫히지 않았다.
test("담당조직 칸이 저장하는 사이에 늦게 와도 저장하면 창이 닫히고, 걸린 조직·사업영역은 그대로다", async ({ page }) => {
  let go, answer; const held = new Promise((done) => { go = done; }), saved = new Promise((done) => { answer = done; });
  const events = [{ ...ev("a", "2026-10-08T14:00:00+09:00", "일정 A") }], sent = [], areaCalls = [];
  await page.route((u) => u.pathname.endsWith("/app/suborganizations.js"), async (r) => { await held; await r.continue(); });
  await page.setViewportSize({ width: 412, height: 900 });
  await openHome(page, { beforeLoad: async () => {
    await routes(page, { events, milestones: [row("a", "2026-10-08T05:00:00.000Z")] });
    await page.route("**/rest/v1/app_project_milestones**", (r) => { if (r.request().method() !== "GET") areaCalls.push(r.request().method()); return r.fallback(); });
    await page.route("**/functions/v1/google-calendar**", async (r) => {
      const req = r.request(), action = new URL(req.url()).searchParams.get("action"), full = () => ({ ...events[0], recurring: false, organizationIds: ["org-far", "org-near"], location: "" });
      if (req.method() === "POST") { const b = req.postDataJSON(); sent.push(b); await saved; events[0].title = b.title; return r.fulfill({ json: { ok: true, event: full() } }); }
      return action === "event" ? r.fulfill({ json: { event: full() } }) : r.fallback();
    });
  } });
  await chips(page).first().click();
  await expect(page.locator("#ciGoogleTitle")).toHaveValue("일정 A");
  await page.locator("#ciGoogleTitle").fill("일정 A 바꾼 제목");
  await page.locator("#ciGoogleSave").click();
  await expect.poll(() => sent.length).toBe(1);
  go(); // 저장 답을 기다리는 사이에 고르는 칸이 채워진다
  await page.waitForFunction(() => window.__KPTU_GOOGLE_EDIT_ORGS_FILLED__ && window.__KPTU_GOOGLE_EDIT_ORGS_FILLED__ === window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__);
  answer();
  await expect(page.locator("#ciGoogleModal")).toBeHidden();
  await expect(chips(page)).toHaveText(["D-2 일정 A 바꾼 제목"]);
  expect(sent[0].organization_ids).toEqual(["org-far", "org-near"]);
  expect(areaCalls.filter((m) => m === "DELETE" || m === "POST")).toEqual([]);
});
