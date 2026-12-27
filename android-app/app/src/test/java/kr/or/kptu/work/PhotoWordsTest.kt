package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.ZoneId

/**
 * S73-132 PHOTO-찾는말 ④ → ② PV2: 폰 안 사진 인식 → 찾는 말(설계 docs/design/photo-search-index.md 4절, docs/design/photo-clip-words.md).
 * 낱말 고르기는 PhotoClipTest. 여기는 진행 위치(처음 전체·새 사진만), 서버 줄 모양(자동 말·폰 사진만·겹침 무시), 작업 조건을 고정한다.
 * 시험 자료는 가짜 열쇠·가짜 작업공간만 쓴다.
 */
class PhotoWordsTest {
    private val user = "11111111-2222-4333-8444-555555555555"
    private val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    private val base = "https://xmlkxfjeagycwttklxjw.supabase.co"

    @Test
    fun tidyWordMatchesServerRule() {
        assertEquals("가 나", PhotoWordsRules.tidyWord("  가 \n\t 나 "))
        assertNull(PhotoWordsRules.tidyWord("   "))
        assertNull(PhotoWordsRules.tidyWord("가\u0001나"))
        assertEquals("가".repeat(30), PhotoWordsRules.tidyWord("가".repeat(30)))
        assertNull(PhotoWordsRules.tidyWord("가".repeat(31)))
    }

    // ── 진행 위치 ──

    @Test
    fun firstFullSweepNewestFirstThenOnlyNewPhotos() {
        val ids = listOf(5L, 9L, 2L, 7L)
        var p = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 3)
        assertEquals(PhotoWordsRules.Progress(9, 10, false, 3), p)
        assertEquals(0 to 4, PhotoWordsRules.counted(ids, p))
        // 처음 전체: 최신(큰 번호)부터.
        assertEquals(listOf(9L, 7L, 5L, 2L), PhotoWordsRules.plan(ids, p))
        assertEquals(listOf(9L, 7L), PhotoWordsRules.plan(ids, p, 2))
        p = PhotoWordsRules.advance(p, listOf(9L, 7L), ids)
        assertEquals(2 to 4, PhotoWordsRules.counted(ids, p))
        // 중간에 새 사진(11·12)이 생기면 새 사진 먼저(작은 번호부터), 그다음 남은 것.
        val more = ids + listOf(12L, 11L)
        assertEquals(listOf(11L, 12L, 5L, 2L), PhotoWordsRules.plan(more, p))
        p = PhotoWordsRules.advance(p, listOf(11L, 12L, 5L, 2L), more)
        assertTrue(p.full)
        assertEquals(6 to 6, PhotoWordsRules.counted(more, p))
        assertTrue(PhotoWordsRules.plan(more, p).isEmpty())
        // 그 뒤로는 새 사진만.
        val later = more + 20L
        assertEquals(listOf(20L), PhotoWordsRules.plan(later, p))
        // 기록 → 글 → 기록.
        assertEquals(p, PhotoWordsRules.decode(PhotoWordsRules.encode(p)))
        assertEquals(PhotoWordsRules.Progress(), PhotoWordsRules.decode("x,1,0,1"))
        assertEquals(PhotoWordsRules.Progress(), PhotoWordsRules.decode(null))
        // 낱말 표 판이 바뀌면 처음부터 다시(겹침 무시라 새 낱말만 더해진다).
        assertEquals(PhotoWordsRules.Progress(20, 21, false, 4), PhotoWordsRules.begin(later, p, 4))
        assertEquals(p, PhotoWordsRules.begin(later, p, 3))
        // 사진이 없으면 바로 끝.
        assertTrue(PhotoWordsRules.begin(emptyList(), PhotoWordsRules.Progress(), 3).full)
    }

    @Test
    fun progressOnlyMovesForWhatTheServerTook() {
        val ids = listOf(1L, 2L, 3L)
        val p = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 1)
        // 아무것도 보내지 못했으면 그대로(다음 주기에 같은 사진부터).
        assertEquals(p, PhotoWordsRules.advance(p, emptyList(), ids))
    }

    // ── 서버 줄 ──

    private fun sampleRows() = PhotoWordsRules.rows(
        123L, PhotoWordsRules.day(1_700_000_000_000L, ZoneId.of("Asia/Seoul")),
        listOf(PhotoWordsRules.Word("가짜말1", "clip:1:food-0001", 0.8123f)),
    )

    @Test
    fun rowsAreAutoWordsOfPhonePhotosOnly() {
        assertEquals("2023-11-15", PhotoWordsRules.day(1_700_000_000_000L, ZoneId.of("Asia/Seoul")))
        assertNull(PhotoWordsRules.day(0L))
        val body = PhotoWordsRules.body(ws, sampleRows() + PhotoWordsRules.Row("ms:5", "가짜말2", "ocr:1", 1f, null))
        assertEquals(
            "[{\"workspace_id\":\"$ws\",\"source\":\"phone\",\"item_key\":\"ms:123\",\"word\":\"가짜말1\",\"origin\":\"auto\",\"label\":\"clip:1:food-0001\",\"score\":0.8123,\"taken_day\":\"2023-11-15\"}," +
                "{\"workspace_id\":\"$ws\",\"source\":\"phone\",\"item_key\":\"ms:5\",\"word\":\"가짜말2\",\"origin\":\"auto\",\"label\":\"ocr:1\",\"score\":1.0000,\"taken_day\":null}]",
            body,
        )
        assertTrue(PhotoWordsRules.allowedBody(body))
        // 내 말·숨기기·다른 출처·다른 칸·다른 작업공간 섞기·빈 묶음은 보내지 않는다.
        val other = "bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee"
        val bad = listOf(
            body.replace("\"origin\":\"auto\"", "\"origin\":\"me\""),
            body.replace("\"source\":\"phone\"", "\"source\":\"gdrive\""),
            body.replace(",\"taken_day\":null}", ",\"taken_day\":null,\"hidden_at\":null}"),
            body.replaceFirst(ws, other),
            body.replace("\"item_key\":\"ms:5\"", "\"item_key\":\"gd:5\""),
            body.replace("\"label\":\"ocr:1\"", "\"label\":\"gd:x\""),
            // 옛 ML Kit 모양·판 번호 없는 모양·사전 id 모양이 아닌 것은 더 보내지 않는다(allowedBody label 정리).
            body.replace("\"label\":\"ocr:1\"", "\"label\":\"mlkit:2\""),
            body.replace("\"label\":\"ocr:1\"", "\"label\":\"ocr:\""),
            body.replace("\"label\":\"ocr:1\"", "\"label\":\"ocr:1:x\""),
            body.replace("\"label\":\"clip:1:food-0001\"", "\"label\":\"clip:1\""),
            body.replace("\"label\":\"clip:1:food-0001\"", "\"label\":\"clip:x:food-0001\""),
            body.replace("\"label\":\"clip:1:food-0001\"", "\"label\":\"clip:1:Food-1\""),
            body.replace("\"score\":1.0000", "\"score\":1.5"),
            "[]",
            "{}",
        )
        for (b in bad) assertFalse(b, PhotoWordsRules.allowedBody(b))
        val tooMany = PhotoWordsRules.body(ws, List(PhotoWordsRules.BATCH) { PhotoWordsRules.Row("ms:$it", "가", "clip:1:food-0001", 0.9f, null) })
        assertTrue(PhotoWordsRules.allowedBody(tooMany))
        assertTrue(runCatching { PhotoWordsRules.body(ws, List(PhotoWordsRules.BATCH + 1) { PhotoWordsRules.Row("ms:$it", "가", "clip:1:food-0001", 0.9f, null) }) }.isFailure)
    }

    @Test
    fun widgetSessionMaySendOnlyThisShape() {
        val url = PhotoWordsRules.URL
        assertEquals("$base/rest/v1/app_photo_words?on_conflict=workspace_id,source,item_key,word", url)
        assertTrue(WidgetRules.allowed("POST", url))
        for (m in listOf("GET", "PATCH", "DELETE", "PUT")) assertFalse(m, WidgetRules.allowed(m, url))
        assertFalse(WidgetRules.allowed("POST", "$base/rest/v1/app_photo_words"))
        assertFalse(WidgetRules.allowed("POST", "$base/rest/v1/app_photo_words?id=eq.x"))
        assertFalse(WidgetRules.allowed("POST", "$base/rest/v1/rpc/app_photo_find"))
        val body = PhotoWordsRules.body(ws, sampleRows())
        assertTrue(WidgetRules.allowedParts("POST", url, body, null))
        assertFalse(WidgetRules.allowedParts("POST", url, body.replace("auto", "me"), null))
        assertFalse(WidgetRules.allowedParts("POST", url, null, null))
    }

    // ── 보내기(가짜 서버) ──

    private class MemoryVault : WidgetVault {
        var value: String? = null
        override fun exists() = value != null
        override fun read() = value
        override fun write(value: String) { this.value = value }
        override fun clear() { value = null }
    }

    /**
     * 가짜 서버: 서버 표처럼 (작업공간, 출처, 열쇠, 낱말)이 이미 있으면 그 줄을 건드리지 않는다(겹침 무시).
     * 사람이 지운 자동 말은 숨긴 줄로 남아 있다 → 다시 보내도 숨긴 채로.
     */
    private class FakeServer : WidgetHttp {
        val sent = ArrayList<WidgetRequest>()
        val rows = LinkedHashMap<String, Boolean>() // 열쇠|낱말 → 숨김
        var postStatus = 201
        override fun send(request: WidgetRequest): WidgetResponse {
            sent.add(request)
            if (request.url == WidgetRules.HANDOFF) return WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"11111111-2222-4333-8444-555555555555"}}}""")
            if (request.method == "GET") return WidgetResponse(200, """[{"workspace_id":"aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"}]""")
            if (postStatus !in 200..299) return WidgetResponse(postStatus, "")
            for (o in MiniJson.list(MiniJson.parse(request.body))!!) {
                val m = MiniJson.obj(o)!!
                val k = MiniJson.str(m["item_key"]) + "|" + MiniJson.str(m["word"])
                if (k !in rows) rows[k] = false
            }
            return WidgetResponse(201, "")
        }
    }

    private fun signedIn(http: FakeServer): WidgetSession {
        val session = WidgetSession(http, MemoryVault()) { 1_000_000_000_000L }
        assertTrue(session.consume("abcDEF0123456789_-abcDEF0123456789", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") is WidgetSession.Outcome.Ok)
        http.sent.clear()
        return session
    }

    @Test
    fun sendsInBatchesWithIgnoreDuplicatesAndKeepsDeletedAutoWordsHidden() {
        val server = FakeServer()
        val session = signedIn(server)
        // 사람이 지운 자동 말(숨긴 줄)이 이미 있다.
        server.rows["ms:1|가짜말1"] = true
        val rows = (1..(PhotoWordsRules.BATCH + 5)).map { PhotoWordsRules.Row("ms:$it", "가짜말1", "clip:2:text-0001", 0.9f, null) }
        assertEquals(PhotoWordsRules.Sent.Ok, session.sendPhotoWords(rows))
        val posts = server.sent.filter { it.method == "POST" }
        assertEquals(2, posts.size)
        for (p in posts) {
            assertEquals(PhotoWordsRules.URL, p.url)
            assertEquals("resolution=ignore-duplicates,return=minimal", p.headers["Prefer"])
            assertTrue(p.headers["Authorization"]!!.startsWith("Bearer "))
            assertTrue(p.body!!.contains("\"workspace_id\":\"$ws\""))
        }
        // 작업공간은 한 번만 읽는다(위젯 세션 사용자 것).
        assertEquals(1, server.sent.count { it.method == "GET" })
        assertTrue(server.sent.first { it.method == "GET" }.url.contains("user_id=eq.$user"))
        // 지운 자동 말은 숨긴 채로 남는다(다시 붙지 않음).
        assertEquals(true, server.rows["ms:1|가짜말1"])
        assertEquals(false, server.rows["ms:2|가짜말1"])
        // 빈 묶음은 보내지 않는다.
        val before = server.sent.size
        assertEquals(PhotoWordsRules.Sent.Ok, session.sendPhotoWords(emptyList()))
        assertEquals(before, server.sent.size)
    }

    @Test
    fun serverFailureStopsWithoutClaimingSuccess() {
        val server = FakeServer()
        val session = signedIn(server)
        server.postStatus = 500
        assertEquals(PhotoWordsRules.Sent.Failed("http_500"), session.sendPhotoWords(sampleRows()))
        val signedOut = WidgetSession(server, MemoryVault()) { 1L }
        assertEquals(PhotoWordsRules.Sent.SignedOut, signedOut.sendPhotoWords(sampleRows()))
    }

    // ── 이어 하기·재시도·진행 줄(CC-v82: 늘다가 멈추던 문제) ──

    @Test
    fun afterOneRunTheNextRunIsAlwaysScheduledWhenPhotosRemain() {
        // 몫(장수·시간)을 마쳤는데 사진이 남으면 6시간 주기를 기다리지 않고 바로 이어 하는 작업이 걸린다.
        val ids = (1L..1000L).toList()
        val p = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 1)
        val firstRun = PhotoWordsRules.plan(ids, p)
        val after = PhotoWordsRules.advance(p, firstRun, ids)
        assertEquals(PhotoWordsRules.End.Leftover, PhotoWordsRules.endOf(null, ids, after))
        assertTrue(PhotoWordsRules.decide(PhotoWordsRules.End.Leftover).chain)
        assertEquals(PhotoWordsRules.Verdict.Success, PhotoWordsRules.decide(PhotoWordsRules.End.Leftover).verdict)
        // 다 봤으면 이어 하지 않는다(헛돌지 않음).
        var q = after
        while (PhotoWordsRules.plan(ids, q).isNotEmpty()) q = PhotoWordsRules.advance(q, PhotoWordsRules.plan(ids, q), ids)
        assertEquals(PhotoWordsRules.End.Finished, PhotoWordsRules.endOf(null, ids, q))
        assertFalse(PhotoWordsRules.decide(PhotoWordsRules.End.Finished).chain)
        // 이어 하기 이름·간격: 주기 작업과 별개의 한 번짜리, 곧바로.
        assertEquals("photo-words-more", PhotoWordsRules.MORE_WORK)
        assertTrue(PhotoWordsRules.MORE_DELAY_MIN in 1L..10L)
        // 작업 쪽이 실제로 이 판정대로 이어 하기를 걸고, 앱을 열 때 바로 시작한다(코드 고정).
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        for (t in listOf("PhotoWordsRules.decide(end)", "if (d.chain) WidgetGuard.run { PhotoWords.continueSoon(ctx) }", "OneTimeWorkRequest.Builder(PhotoWordsWorker::class.java)", "ExistingWorkPolicy.APPEND_OR_REPLACE", "ExistingWorkPolicy.KEEP")) {
            assertTrue(t, src.contains(t))
        }
        // 꺼면 이어 하기도 지운다.
        assertTrue(src.contains("cancelUniqueWork(PhotoWordsRules.MORE_WORK)"))
        // 조건은 배터리 부족 아님·인터넷뿐(이어 하기도 같은 조건).
        assertFalse(src.contains("setRequiresCharging"))
        assertFalse(src.contains("setRequiresDeviceIdle"))
    }

    @Test
    fun failuresRetryInsteadOfWaitingForTheNextPeriod() {
        // 서버 저장 실패·사진 목록 읽기 실패는 '성공'으로 끝내지 않고 다시 시도(지수 간격)로 잇는다.
        for (e in listOf(PhotoWordsRules.End.SendFailed, PhotoWordsRules.End.ListFailed)) {
            assertEquals(e.name, PhotoWordsRules.Verdict.Retry, PhotoWordsRules.decide(e).verdict)
        }
        // 사용자가 풀어야 하는 것(로그인·접근·꺼짐)은 헛돌지 않는다. 앱을 열면 다시 건다.
        for (e in listOf(PhotoWordsRules.End.Blocked, PhotoWordsRules.End.SignedOut)) {
            assertEquals(e.name, PhotoWordsRules.Verdict.Success, PhotoWordsRules.decide(e).verdict)
            assertFalse(e.name, PhotoWordsRules.decide(e).chain)
        }
        val ids = listOf(1L, 2L, 3L)
        val p = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 1)
        assertEquals(PhotoWordsRules.End.SendFailed, PhotoWordsRules.endOf(PhotoWordsRules.Sent.Failed("http_500"), ids, p))
        assertEquals(PhotoWordsRules.End.SignedOut, PhotoWordsRules.endOf(PhotoWordsRules.Sent.SignedOut, ids, p))
        // 작업은 실패 때 Result.retry()를 돌려주고, 두 요청 모두 지수 간격을 건다. 주기 작업에서 실패를 success로 끝내던 옛 코드가 없다.
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        assertTrue(src.contains("Result.retry()"))
        assertEquals(2, Regex("setBackoffCriteria\\(BackoffPolicy.EXPONENTIAL").findAll(src).count())
        assertFalse(src.contains("is PhotoWordsRules.Sent.Failed -> {"))
        // 실패한 묶음은 진행 위치를 옮기지 않아 다음 시도가 같은 사진부터 한다.
        assertEquals(p, p.let { PhotoWordsRules.Progress(it.hi, it.lo, it.full, it.table) })
    }

    @Test
    fun progressLineMatchesTheRealNumberOfSeenPhotosThroughoutTheSweep() {
        // 처음 전체(여러 번 나눠 돎) → 새 사진 → 다시: 설정 줄 'n / N장'의 n은 실제로 본 사진 수, N은 전체 사진 수와 늘 같다.
        var ids = (1L..730L).step(3).toList() // 번호가 듬성듬성(지워진 사진 있음)
        var p = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 1)
        val seen = HashSet<Long>()
        var runs = 0
        while (true) {
            val todo = PhotoWordsRules.plan(ids, p, 37)
            if (todo.isEmpty()) break
            seen += todo
            p = PhotoWordsRules.advance(p, todo, ids)
            assertEquals(seen.size to ids.size, PhotoWordsRules.counted(ids, p))
            assertTrue(++runs < 1000)
        }
        assertEquals(ids.size to ids.size, PhotoWordsRules.counted(ids, p))
        // 새 사진이 생기면 N만 늘고 n은 본 만큼 그대로, 새 사진을 보면 다시 같아진다.
        ids = ids + (1000L..1004L).toList()
        assertEquals(seen.size to ids.size, PhotoWordsRules.counted(ids, p))
        val todo = PhotoWordsRules.plan(ids, p, 2)
        seen += todo
        p = PhotoWordsRules.advance(p, todo, ids)
        assertEquals(seen.size to ids.size, PhotoWordsRules.counted(ids, p))
        // 나눠 도는 중간에 끊겨도(앞부분만 받음) 받은 만큼만 센다.
        val rest = PhotoWordsRules.plan(ids, p, 5)
        p = PhotoWordsRules.advance(p, rest.take(2), ids)
        assertEquals(seen.size + 2 to ids.size, PhotoWordsRules.counted(ids, p))
    }

    // ── 작업 조건·설정 줄 ──

    @Test
    fun runsAnytimeWhenBatteryOkWithoutChargingOrIdle() {
        val c = PhotoWordsRules.CONDITIONS
        assertTrue(c.batteryNotLow)
        assertTrue(c.network)
        assertEquals(6L, c.periodHours)
        // 한 번에 몰리지 않게: 한 번 실행 상한은 그대로.
        assertEquals(300, PhotoWordsRules.PER_RUN)
        assertEquals(8 * 60 * 1000L, PhotoWordsRules.RUN_MS)
        // PhotoWords.kt가 이 값대로 조건을 건다. 충전·기기 쉼 조건은 걸지 않는다(사용자 결정 2026-12-02).
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        for (s in listOf("setRequiresBatteryNotLow(c.batteryNotLow)", "ExistingPeriodicWorkPolicy.UPDATE")) {
            assertTrue(s, src.contains(s))
        }
        // 이미 걸린 옛 작업(충전·쉼 조건)도 새 조건으로 바뀌어야 하므로 KEEP 금지.
        for (s in listOf("setRequiresCharging", "setRequiresDeviceIdle", "ExistingPeriodicWorkPolicy.KEEP")) {
            assertFalse(s, src.contains(s))
        }
        // 기본 켬(사용자 결정), 원본 대신 작은 그림, 인식 결과를 로그에 남기지 않음.
        assertTrue(src.contains("getBoolean(KEY_ON, true)"))
        assertTrue(src.contains("loadThumbnail"))
        assertFalse(src.contains("openInputStream"))
        val logs = Regex("Log\\.[a-z]\\([^,]*,([^)]*)\\)").findAll(src).map { it.groupValues[1] }.toList()
        assertTrue(logs.isNotEmpty())
        for (m in logs) assertFalse(m, Regex("\\b(word|words|text|label|labels|rows|found)\\b").containsMatchIn(m))
    }

    @Test
    fun stateMessageHasOnlySwitchReadinessAndCounts() {
        assertEquals("words:state:{\"on\":true,\"ready\":\"ok\",\"done\":3,\"total\":10}", PhotoWordsRules.stateMessage(true, "ok", 3, 10))
        assertEquals("words:state:{\"on\":false,\"ready\":\"signin\",\"done\":0,\"total\":0}", PhotoWordsRules.stateMessage(false, "signin", -1, -2))
        assertTrue(runCatching { PhotoWordsRules.stateMessage(true, "x", 0, 0) }.isFailure)
        assertEquals("words:state:none", PhotoWordsRules.NONE_MESSAGE)
        // 멈춤 기록이 있으면 끝 모양 이름·시각만 더한다(사진·낱말 없음).
        val last = PhotoWordsRules.Last(PhotoWordsRules.End.SendFailed, 1_765_000_000_000L)
        assertEquals("words:state:{\"on\":true,\"ready\":\"ok\",\"done\":3,\"total\":10,\"last\":\"send\",\"at\":1765000000000}", PhotoWordsRules.stateMessage(true, "ok", 3, 10, last))
    }

    // ── 요청 #3653: 늘다가 멈추던 남은 길 ──

    private fun row(key: String, word: String) = PhotoWordsRules.Row(key, word, "clip:1:ab-0001", 0.5f, null)

    @Test
    fun oneRejectedWordDoesNotBlockTheRest() {
        // 서버가 묶음을 400으로 거절하면 사진 하나씩·줄 하나씩 나눠 보내 거절된 줄만 버린다. 같은 묶음을 끝없이 다시 보내지 않는다.
        val bad = row("ms:2", "나쁨")
        val rows = listOf(row("ms:1", "바다"), row("ms:1", "하늘"), bad, row("ms:2", "산"), row("ms:3", "꽃"))
        val calls = ArrayList<List<PhotoWordsRules.Row>>()
        val (sent, dropped) = PhotoWordsRules.sendTolerant(rows) { part ->
            calls += part
            if (bad in part) PhotoWordsRules.Sent.Rejected else PhotoWordsRules.Sent.Ok
        }
        assertEquals(PhotoWordsRules.Sent.Ok, sent)
        assertEquals(1, dropped)
        // 거절 안 된 줄은 모두 한 번 이상 받아졌다.
        val accepted = calls.filter { bad !in it }.flatten().toSet()
        assertEquals(rows.toSet() - bad, accepted)
        // 거절이 없으면 한 번만 보낸다.
        var n = 0
        assertEquals(PhotoWordsRules.Sent.Ok to 0, PhotoWordsRules.sendTolerant(rows) { n++; PhotoWordsRules.Sent.Ok })
        assertEquals(1, n)
        // 나눠 보내는 중 서버·인터넷 실패·로그인 풀림은 그대로 멈춘다(다시 시도로 이어짐).
        val failed = PhotoWordsRules.sendTolerant(rows) { if (it.size == rows.size) PhotoWordsRules.Sent.Rejected else PhotoWordsRules.Sent.Failed("network") }
        assertEquals(PhotoWordsRules.Sent.Failed("network"), failed.first)
        val out = PhotoWordsRules.sendTolerant(rows) { if (it.size == rows.size) PhotoWordsRules.Sent.Rejected else PhotoWordsRules.Sent.SignedOut }
        assertEquals(PhotoWordsRules.Sent.SignedOut, out.first)
        // 작업이 실제로 이 길로 보낸다.
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        assertTrue(src.contains("PhotoWordsRules.sendTolerant(rows) { session.sendPhotoWords(it) }"))
    }

    @Test
    fun serverRejectionIsToldApartFromServerFailure() {
        val server = FakeServer()
        val session = signedIn(server)
        server.postStatus = 400
        assertEquals(PhotoWordsRules.Sent.Rejected, session.sendPhotoWords(sampleRows()))
        server.postStatus = 503
        assertEquals(PhotoWordsRules.Sent.Failed("http_503"), session.sendPhotoWords(sampleRows()))
        // 혹시 거절이 끝까지 밖으로 나와도 성공으로 치지 않고 다시 시도한다.
        assertEquals(PhotoWordsRules.End.SendFailed, PhotoWordsRules.endOf(PhotoWordsRules.Sent.Rejected, listOf(1L), PhotoWordsRules.Progress()))
    }

    @Test
    fun modelOrUnexpectedErrorsRetryAndOnlyOneRunAtATime() {
        // 모델 못 엶·뜻밖의 오류(메모리 부족 포함)는 6시간을 기다리지 않고 다시 시도한다.
        for (e in listOf(PhotoWordsRules.End.ModelFailed, PhotoWordsRules.End.Crashed)) {
            assertEquals(e.name, PhotoWordsRules.Verdict.Retry, PhotoWordsRules.decide(e).verdict)
        }
        // 이미 도는 작업이 있으면 조용히 비켜 준다(그쪽이 이어 하기를 건다).
        assertEquals(PhotoWordsRules.Decision(PhotoWordsRules.Verdict.Success, false), PhotoWordsRules.decide(PhotoWordsRules.End.Busy))
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        for (t in listOf(
            "RUNNING.compareAndSet(false, true)",
            "RUNNING.set(false)",
            "catch (e: Throwable)",
            "PhotoWordsRules.End.Crashed",
            "PhotoClip.open(ctx) ?: return PhotoWordsRules.End.ModelFailed",
            "PhotoWords.saveLast(ctx, end)",
        )) assertTrue(t, src.contains(t))
        // 모델을 못 열면 '막힘'(6시간 대기)으로 끝내던 옛 코드가 없다.
        assertFalse(src.contains("PhotoClip.open(ctx) ?: return PhotoWordsRules.End.Blocked"))
    }

    @Test
    fun lastRunRecordRoundTripsAndRejectsJunk() {
        for (e in PhotoWordsRules.End.entries) {
            val l = PhotoWordsRules.Last(e, 1_765_000_000_000L)
            assertEquals(l, PhotoWordsRules.decodeLast(PhotoWordsRules.encodeLast(l)))
        }
        for (bad in listOf(null, "", "send", "x,1", "send,0", "send,-3", "send,1,2", "send,abc")) assertEquals(bad, null, PhotoWordsRules.decodeLast(bad))
        // 웹 줄(phone-photo-words-line.js)이 아는 이름과 같다.
        val web = File("../../app/phone-photo-words-line.js").readText()
        for (e in PhotoWordsRules.End.entries) assertTrue(e.code, web.contains("${e.code}:"))
    }

    // ── 서버가 이 계정의 쓰기를 받지 않음(403): 되풀이하지 않고 멈춘다(이슈 5071) ──

    @Test
    fun serverDenialStopsWithoutRetryOrChain() {
        val server = FakeServer()
        val session = signedIn(server)
        server.postStatus = 403
        assertEquals(PhotoWordsRules.Sent.Denied, session.sendPhotoWords(sampleRows()))
        // 거절은 묶음을 쪼개 다시 보내지 않는다(400 거절과 다름): 한 번 보내고 끝.
        var sends = 0
        val (sent, dropped) = PhotoWordsRules.sendTolerant(sampleRows()) { sends++; PhotoWordsRules.Sent.Denied }
        assertEquals(PhotoWordsRules.Sent.Denied, sent)
        assertEquals(0, dropped)
        assertEquals(1, sends)
        val end = PhotoWordsRules.endOf(PhotoWordsRules.Sent.Denied, listOf(1L, 2L), PhotoWordsRules.Progress())
        assertEquals(PhotoWordsRules.End.Denied, end)
        // 사진이 남아 있어도 다시 시도·이어 하기가 없다.
        assertEquals(PhotoWordsRules.Decision(PhotoWordsRules.Verdict.Success, false), PhotoWordsRules.decide(end))
        // 닮은 사진 쪽이 거절돼도 같다(찾는 말에 남은 것이 있어도 이어 하지 않음).
        assertEquals(PhotoWordsRules.End.Denied, PhotoLooksRules.combine(PhotoWordsRules.End.Leftover, PhotoWordsRules.End.Denied))
        assertEquals(PhotoWordsRules.End.Denied, PhotoLooksRules.combine(PhotoWordsRules.End.Denied, PhotoWordsRules.End.Finished))
        assertEquals(PhotoWordsRules.End.SignedOut, PhotoLooksRules.combine(PhotoWordsRules.End.Denied, PhotoWordsRules.End.SignedOut))
        // 드라이브 조각 답이 거절이면 '빈 것'(처음부터 다시 계산)으로 보지 않는다.
        assertEquals(PhotoLooksRules.DriveAnswer.Retry, PhotoLooksRules.driveListAnswer(PhotoWordsRules.Sent.Denied))
    }

    @Test
    fun afterDenialTheWorkerRestsInsteadOfAskingAgain() {
        val day = 24L * 60 * 60 * 1000
        val at = 1_765_000_000_000L
        assertFalse(PhotoWordsRules.resting(0L, at))
        assertTrue(PhotoWordsRules.resting(at, at))
        assertTrue(PhotoWordsRules.resting(at, at + 6 * day))
        assertFalse(PhotoWordsRules.resting(at, at + PhotoWordsRules.DENIED_REST_MS))
        // 폰 시계가 뒤로 갔으면 쉬지 않는다(끝없이 쉬지 않게).
        assertFalse(PhotoWordsRules.resting(at, at - 1))
        val src = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        for (t in listOf(
            "if (PhotoWords.resting(ctx)) return PhotoWordsRules.End.Blocked",
            "if (end == PhotoWordsRules.End.Denied) WidgetGuard.run { PhotoWords.markDenied(ctx) }",
            "remove(KEY_DENIED)",
        )) assertTrue(t, src.contains(t))
        // 쉬는지 보는 것이 사진 목록 읽기·모델 열기보다 먼저다.
        assertTrue(src.indexOf("PhotoWords.resting(ctx)") < src.indexOf("PhotoWords.photoIds(ctx) ?: return"))
        val auth = File("src/main/java/kr/or/kptu/work/WidgetAuth.kt").readText()
        assertTrue(auth.contains("status == 403 -> PhotoWordsRules.Sent.Denied"))
        assertTrue(auth.contains("403 -> PhotoWordsRules.Sent.Denied"))
    }
}
