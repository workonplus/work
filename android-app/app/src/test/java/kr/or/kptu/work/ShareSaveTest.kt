package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

/** 요청 4992: 화면을 띄우지 않고 저장한 글에 넣기 — 주소 고르기(웹과 같은 시험 자료)·로그인·오프라인·중복·주소 없음. */
class ShareSaveTest {
    private val user = "11111111-2222-4333-8444-555555555555"
    private val other = "99999999-2222-4333-8444-555555555555"
    private val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
    private val row = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff"
    private val item = ShareSaveRules.Item("https://news.example.org/a/9", "합성 \"기사\" 제목")

    private class MemoryVault : WidgetVault {
        var value: String? = null
        override fun exists() = value != null
        override fun read() = value
        override fun write(value: String) { this.value = value }
        override fun clear() { value = null }
    }

    private class FakeHttp : WidgetHttp {
        val sent = ArrayList<WidgetRequest>()
        val answers = ArrayDeque<(WidgetRequest) -> WidgetResponse>()
        override fun send(request: WidgetRequest): WidgetResponse {
            sent.add(request)
            return (answers.removeFirstOrNull() ?: throw AssertionError("unexpected " + request.method + " " + request.url))(request)
        }
    }

    private val vault = MemoryVault()
    private val http = FakeHttp()
    private val session = WidgetSession(http, vault) { 1_000_000_000_000L }

    private fun reply(code: Int, body: String = "") = { _: WidgetRequest -> WidgetResponse(code, body) }
    private val offline = { _: WidgetRequest -> throw IOException("x") }
    private val tokens = """{"access_token":"a2","refresh_token":"r2","expires_in":3600,"user":{"id":"$user"}}"""

    private fun signIn() {
        http.answers.add(reply(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$user"}}}"""))
        assertTrue(session.consume("abcDEF0123456789_-abcDEF0123456789", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") is WidgetSession.Outcome.Ok)
        http.sent.clear()
    }

    private fun cases(name: String): List<List<String>> {
        val file = listOf(File("../../tests/fixtures/$name"), File("tests/fixtures/$name")).first { it.exists() }
        return file.readText().split('\n').filter { it.isNotEmpty() && !it.startsWith("//") }.map { it.split('\t') }
    }

    @Test
    fun picksSameAddressAsWeb() {
        val rows = cases("share-url-cases.tsv")
        assertTrue(rows.size >= 12)
        var found = 0
        for (r in rows) {
            val got = ShareUrlRules.pick(null, r[0])
            // 폰 앱이 스스로 다듬지 않고 웹에 맡기는 것(Open)은 괜찮지만, 다듬었다면 웹과 글자까지 같아야 한다.
            if (got is ShareUrlRules.Pick.Found) { assertEquals(r[0], r[1], got.url); found++ }
            if (r[1].isEmpty()) assertEquals(r[0], ShareUrlRules.Pick.Open, got)
        }
        assertTrue("found $found", found >= 14)
    }

    @Test
    fun picksSameTitleAsWeb() {
        for (r in cases("share-title-cases.tsv")) {
            val got = ShareUrlRules.pick(r[0], r[1].replace("\\n", "\n")) as ShareUrlRules.Pick.Found
            assertEquals(r.joinToString("|"), r[2], got.title)
        }
    }

    @Test
    fun oddAddressesGoToTheApp() {
        for (t in listOf("", "사진만", "https://user:pw@news.example.org/a", "https://news.example.org:8443/a", "https://10.0.0.1/a", "https://한글.example/a",
            "https://news.example.org/a/../b", "https://news.example.org/a|b", "https://news.example.org/%zz", "bit.ly/Ab3", "file:///data/x", "content://x/y")) {
            assertEquals(t, ShareUrlRules.Pick.Open, ShareUrlRules.pick("", t))
        }
        assertEquals(ShareUrlRules.Pick.Open, ShareUrlRules.pick(null, null))
        assertEquals(ShareUrlRules.Pick.Open, ShareUrlRules.pick("", "https://news.example.org/" + "가".repeat(400))) // 바꾸면 너무 길어지는 주소
    }

    @Test
    fun savesOneRowInOwnWorkspace() {
        signIn()
        http.answers.add(reply(200, """[{"workspace_id":"$ws"}]"""))
        http.answers.add(reply(201, """[{"id":"$row"}]"""))
        assertEquals(ShareSaveRules.Saved(ShareSaveRules.Got.SAVED, row), session.saveReading(item))
        val r = http.sent.last()
        assertEquals("POST", r.method)
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/rest/v1/app_reading_items?select=id", r.url)
        assertEquals("{\"workspace_id\":\"$ws\",\"url\":\"https://news.example.org/a/9\",\"title\":\"합성 \\\"기사\\\" 제목\",\"site\":\"news.example.org\"}", r.body)
        assertEquals("Bearer a1", r.headers["Authorization"])
        assertEquals("return=representation", r.headers["Prefer"])
        assertFalse(http.sent.any { it.url.contains("example.org") })
    }

    @Test
    fun answers() {
        signIn()
        http.answers.add(reply(200, """[{"workspace_id":"$ws"}]"""))
        http.answers.add(reply(409, """{"code":"23505","message":"duplicate key"}"""))
        http.answers.add(reply(200, """[{"id":"$row"}]"""))
        assertEquals(ShareSaveRules.Saved(ShareSaveRules.Got.EXISTS, row), session.saveReading(item))
        assertTrue(WidgetRules.allowed("GET", http.sent.last().url))
        // 줄 id를 못 찾아도 '이미 있음'은 그대로.
        http.answers.add(reply(409, """{"code":"23505"}"""))
        http.answers.add(offline)
        assertEquals(ShareSaveRules.Saved(ShareSaveRules.Got.EXISTS), session.saveReading(item))
        http.answers.add(offline)
        assertEquals(ShareSaveRules.Got.OFFLINE, session.saveReading(item).got)
        http.answers.add(reply(503))
        assertEquals(ShareSaveRules.Got.BUSY, session.saveReading(item).got)
        http.answers.add(reply(403, """{"code":"42501"}"""))
        assertEquals(ShareSaveRules.Got.REFUSED, session.saveReading(item).got)
        // 접근 토큰만 끝났으면 새로 받아 한 번 더.
        http.answers.add(reply(401))
        http.answers.add(reply(200, tokens))
        http.answers.add(reply(201))
        assertEquals(ShareSaveRules.Got.SAVED, session.saveReading(item).got)
        assertTrue(http.answers.isEmpty())
    }

    @Test
    fun signedOutSendsNothing() {
        assertFalse(session.signedIn())
        assertEquals(ShareSaveRules.Got.SIGNED_OUT, session.saveReading(item).got)
        assertTrue(http.sent.isEmpty())
        // 로그인이 끝난 것(새로고침 거절)이면 주소를 보내지 않고 열쇠를 버린다 → 다음 공유부터 앱을 연다.
        signIn()
        http.answers.add(reply(200, """[{"workspace_id":"$ws"}]"""))
        http.answers.add(reply(401))
        http.answers.add(reply(400, """{"error":"invalid_grant"}"""))
        assertEquals(ShareSaveRules.Got.SIGNED_OUT, session.saveReading(item).got)
        assertFalse(session.signedIn())
    }

    @Test
    fun onlyThisInsertIsAllowed() {
        val url = ShareSaveRules.URL
        assertTrue(WidgetRules.allowed("POST", url))
        for (m in listOf("GET", "PATCH", "DELETE", "PUT")) assertFalse(m, WidgetRules.allowed(m, url))
        for (bad in listOf("$url&on_conflict=url", url.substringBefore('?'), "$url,body")) assertFalse(bad, WidgetRules.allowed("POST", bad))
        val ok = ShareSaveRules.body(ws, item)
        assertTrue(WidgetRules.allowedParts("POST", url, ok, null))
        assertTrue(WidgetRules.allowedParts("POST", url, ShareSaveRules.body(ws, item.copy(title = "")), null))
        for (bad in listOf(null, "{}", "[$ok]", ok.replace("https://", "http://"), ok.replace("}", ",\"read_at\":null}"), ok.replace(ws, "x"),
            ok.replace("/a/9", "/a/9?utm_source=x"))) assertFalse(bad, WidgetRules.allowedParts("POST", url, bad, null))
    }

    @Test
    fun nextSteps() {
        val n = ShareSaveRules::next
        assertEquals(ShareSaveRules.Next.SAVED, n(ShareSaveRules.Got.SAVED, 0, false, false))
        assertEquals(ShareSaveRules.Next.EXISTS, n(ShareSaveRules.Got.EXISTS, 0, false, false))
        // 보냈지만 답을 못 받았던 것이 이미 들어가 있으면 '넣었어요'.
        assertEquals(ShareSaveRules.Next.SAVED, n(ShareSaveRules.Got.EXISTS, 0, true, true))
        assertEquals(ShareSaveRules.Next.WAIT, n(ShareSaveRules.Got.OFFLINE, 0, false, false))
        assertEquals(ShareSaveRules.Next.AGAIN, n(ShareSaveRules.Got.OFFLINE, 0, true, true))
        assertEquals(ShareSaveRules.Next.FAILED, n(ShareSaveRules.Got.OFFLINE, ShareSaveRules.OFFLINE_MAX, true, true))
        assertEquals(ShareSaveRules.Next.AGAIN, n(ShareSaveRules.Got.BUSY, 0, false, false))
        assertEquals(ShareSaveRules.Next.FAILED, n(ShareSaveRules.Got.BUSY, ShareSaveRules.BUSY_MAX, false, false))
        for (g in listOf(ShareSaveRules.Got.SIGNED_OUT, ShareSaveRules.Got.REFUSED)) assertEquals(ShareSaveRules.Next.FAILED, n(g, 0, false, false))
    }

    @Test
    fun waitingItemsKeepTheirOwner() {
        val dir = java.nio.file.Files.createTempDirectory("share-save").toFile()
        try {
            var at = System.currentTimeMillis()
            val store = ShareSaveStore(dir) { at }
            val mine = item.copy(owner = user)
            val key = store.put(mine)
            assertEquals(key, store.put(mine.copy(title = "다른\n제목", tried = true)))
            assertEquals(1, dir.listFiles()!!.size)
            assertTrue(ShareSaveRules.isKey(key))
            assertFalse(key.contains("example"))
            assertEquals(mine.copy(title = "다른 제목", tried = true), store.get(key))
            store.put(mine.copy(row = row))
            assertEquals(row, store.get(key)!!.row)
            // 같은 주소라도 다른 사람이면 다른 글이다. 끝내 못 넣은 글은 남고, 그 사람에게만 보인다.
            val theirs = store.put(item.copy(owner = other, failed = true))
            assertFalse(key == theirs)
            assertEquals(emptyList<ShareSaveRules.Item>(), store.failed(user))
            store.put(mine.copy(failed = true))
            assertEquals(listOf(mine.copy(failed = true)), store.failed(user.uppercase()))
            assertEquals("share:failed:[{\"key\":\"$key\",\"url\":\"https://news.example.org/a/9\",\"title\":\"합성 \\\"기사\\\" 제목\"}]", ShareSaveRules.failedMessage(store.failed(user)))
            assertEquals("share:failed:[]", ShareSaveRules.failedMessage(emptyList()))
            store.drop(key)
            assertNull(store.get(key))
            assertEquals(1, store.failed(other).size)
            at += ShareSaveRules.KEEP_MS + 60_000
            assertEquals(0, store.failed(user).size + dir.listFiles()!!.size)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun waitingItemOfAnotherPersonIsNotSent() {
        signIn()
        assertEquals(ShareSaveRules.Got.SIGNED_OUT, session.only(other) { session.saveReading(item) }.got)
        assertEquals(ShareSaveRules.Got.SIGNED_OUT, session.only(other) { session.linkReading(item.copy(row = row)) })
        assertTrue(http.sent.isEmpty())
        assertTrue(session.signedIn()) // 지금 사람의 로그인은 그대로
        http.answers.add(reply(200, """[{"workspace_id":"$ws"}]"""))
        http.answers.add(reply(201, """[{"id":"$row"}]"""))
        assertEquals(ShareSaveRules.Got.SAVED, session.only(user) { session.saveReading(item) }.got)
    }

    @Test
    fun failedMessages() {
        val key = ShareSaveRules.key(item.copy(owner = user))
        assertEquals(ShellRules.ShareMessage.Failed, ShellRules.shareMessage("share:failed"))
        assertEquals(ShellRules.ShareMessage.FailedDone(key), ShellRules.shareMessage("share:failed:done:$key"))
        assertNull(ShellRules.shareMessage("share:failed:done:../x"))
    }

    @Test
    fun linksTheSavedRowToTheArticle() {
        signIn()
        val saved = item.copy(row = row)
        http.answers.add(reply(200, """{"ok":true,"linked":true}"""))
        assertEquals(ShareSaveRules.Got.SAVED, session.linkReading(saved))
        val r = http.sent.last()
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/news-feed?action=save_url", r.url)
        assertEquals("{\"url\":\"https://news.example.org/a/9\",\"reading\":\"$row\",\"title\":\"합성 \\\"기사\\\" 제목\"}", r.body)
        assertTrue(r.slow)
        // 기능 없음·하루 한도는 조용히 그만, 서버·인터넷 문제만 몇 번 다시.
        for ((code, got) in listOf(403 to ShareSaveRules.Got.REFUSED, 429 to ShareSaveRules.Got.REFUSED, 400 to ShareSaveRules.Got.REFUSED, 503 to ShareSaveRules.Got.BUSY)) {
            http.answers.add(reply(code))
            assertEquals(got, session.linkReading(saved))
            assertEquals(got == ShareSaveRules.Got.BUSY, ShareSaveRules.linkAgain(got, 0))
        }
        http.answers.add(offline)
        assertTrue(ShareSaveRules.linkAgain(session.linkReading(saved), 0))
        assertFalse(ShareSaveRules.linkAgain(ShareSaveRules.Got.OFFLINE, ShareSaveRules.BUSY_MAX))
        http.answers.add(reply(401))
        http.answers.add(reply(200, tokens))
        http.answers.add(reply(200))
        assertEquals(ShareSaveRules.Got.SAVED, session.linkReading(saved))
    }

    @Test
    fun onlyTheLinkAndFindShapesAreAllowed() {
        val link = ShareSaveRules.LINK
        val ok = ShareSaveRules.linkBody(item.copy(row = row))
        assertTrue(WidgetRules.allowed("POST", link))
        assertTrue(WidgetRules.allowedParts("POST", link, ok, null))
        assertFalse(WidgetRules.allowed("GET", link))
        for (a in listOf("open", "translate", "hand_fill", "catalog", "run")) assertFalse(a, WidgetRules.allowed("POST", link.replace("save_url", a)))
        for (bad in listOf(null, "{}", ShareSaveRules.linkBody(item), ok.replace("https://", "http://"), ok.replace("}", ",\"x\":1}"))) assertFalse(bad, WidgetRules.allowedParts("POST", link, bad, null))
        val find = ShareSaveRules.findUrl(ws, item.url)
        assertTrue(WidgetRules.allowed("GET", find))
        for (bad in listOf(find.replace("select=id", "select=*"), find.replace("&limit=1", ""), find.replace(ws, "x"), find.replace("url=eq.", "url=like."), "$find&or=(id.gt.0)")) assertFalse(bad, WidgetRules.allowed("GET", bad))
        for (m in listOf("POST", "PATCH", "DELETE")) assertFalse(m, WidgetRules.allowed(m, find))
    }
}
