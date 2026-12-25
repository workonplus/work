package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

/** 요청 4992: 웹 화면의 로그인과 앱 쪽 로그인이 다른 사람이면 쓰지 않는다 — 계정 바꿈·로그아웃(인터넷 없이도)·저절로 만든 로그인·묶음 주인. */
class AccountGateTest {
    private val a = "11111111-2222-4333-8444-555555555555"
    private val b = "99999999-2222-4333-8444-555555555555"
    private val handoff = "abcDEF0123456789_-abcDEF0123456789"
    private val verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"

    private class MemoryVault : WidgetVault {
        var value: String? = null
        override fun exists() = value != null
        override fun read() = value
        override fun write(value: String) { this.value = value }
        override fun clear() { value = null }
    }

    private val vault = MemoryVault()
    private val sent = ArrayList<WidgetRequest>()
    private var answer: (WidgetRequest) -> WidgetResponse = { throw IOException("offline") }
    private val http = object : WidgetHttp {
        override fun send(request: WidgetRequest): WidgetResponse {
            sent.add(request)
            return answer(request)
        }
    }
    private val gate = AccountGate()
    private var now = 1_000_000_000_000L
    private val session = WidgetSession(http, vault, gate) { now }

    private fun signIn(user: String, quiet: Boolean = false): Boolean {
        val before = answer
        answer = { WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$user"}}}""") }
        val ok = session.consume(handoff, verifier, quiet) is WidgetSession.Outcome.Ok
        answer = before
        sent.clear()
        return ok
    }

    @Test
    fun otherPersonOnTheWebStopsEverything() {
        gate.web(a)
        assertTrue(signIn(a))
        assertTrue(session.sameAccount())
        gate.web(b)
        assertFalse(session.signedIn())
        assertFalse(session.sameAccount())
        assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
        assertEquals(WidgetSession.Outcome.SignedOut, session.readList(listOf(WidgetRules.TASKS)))
        assertEquals(ShareSaveRules.Got.SIGNED_OUT, session.saveReading(ShareSaveRules.Item("https://news.example.org/a", "")).got)
        assertTrue(sent.isEmpty())
        assertTrue(session.settle())
        assertNull(vault.value)
        assertTrue(signIn(b))
        assertTrue(session.sameAccount())
        assertFalse(session.settle())
    }

    @Test
    fun webLogoutRemovesKeysEvenOffline() {
        gate.web(a)
        signIn(a)
        now += 2 * 3600_000 // 접근 토큰이 끝난 뒤, 인터넷 없음
        var atSend: String? = "x"
        answer = { atSend = vault.value; throw IOException("offline") }
        gate.web(AccountGate.NONE)
        assertFalse(session.signedIn()) // 열쇠를 지우기 전에도 이미 막힘
        assertTrue(session.settle())
        assertNull(vault.value)
        assertNull(atSend) // 폰의 열쇠부터 지우고 나서 서버를 부른다
        assertEquals(AccountGate.Web.OUT, gate.state.web)
        // 인터넷이 있으면 서버 쪽도 끝낸다.
        gate.web(a)
        signIn(a)
        answer = { WidgetResponse(204, "") }
        gate.web(AccountGate.NONE)
        assertTrue(session.settle())
        assertEquals(listOf(WidgetRules.LOGOUT), sent.map { it.url })
    }

    @Test
    fun widgetOnlyLoginSurvivesALoggedOutWeb() {
        gate.web(AccountGate.NONE)
        assertFalse(session.settle())
        assertEquals(AccountGate.Web.OUT, gate.state.web)
        assertTrue(signIn(a))
        gate.web(AccountGate.NONE)
        assertTrue(session.signedIn())
        assertFalse(session.sameAccount()) // 웹이 누구인지 모르면 조용히 저장하지 않는다
    }

    @Test
    fun unknownWebKeepsWidgetsButNotSilentShare() {
        assertTrue(signIn(a)) // 옛 웹 화면(알리지 않음)
        assertTrue(session.signedIn())
        assertFalse(session.sameAccount())
    }

    @Test
    fun loginThatArrivesForAnotherPersonIsRefused() {
        gate.web(b)
        assertFalse(signIn(a))
        assertNull(vault.value)
        // 받는 사이 웹이 로그아웃함
        answer = { r ->
            if (r.url == WidgetRules.HANDOFF) gate.web(AccountGate.NONE)
            WidgetResponse(200, """{"session":{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$b"}}}""")
        }
        assertEquals(WidgetSession.Outcome.Failed("account"), session.consume(handoff, verifier))
        assertNull(vault.value)
        assertEquals(WidgetRules.LOGOUT, sent.last().url)
    }

    @Test
    fun googleWindowLoginForAnotherPersonIsRefused() {
        gate.web(b)
        answer = { WidgetResponse(200, """{"access_token":"a1","refresh_token":"r1","expires_in":3600,"user":{"id":"$a"}}""") }
        assertEquals(WidgetSession.Outcome.Failed("account"), session.exchange("3f0c1a52-8d1e-4f6b-9a77-0c5d2e9b1a34", verifier))
        assertNull(vault.value)
        assertEquals(WidgetRules.LOGOUT, sent.last().url)
    }

    @Test
    fun quietLoginOnlyForTheWebPersonWhoDidNotLogOut() {
        assertNull(gate.quietUser())
        assertFalse(signIn(a, quiet = true)) // 웹이 누구인지 모름
        gate.web(a)
        assertEquals(a, gate.quietUser())
        assertTrue(signIn(a, quiet = true))
        assertTrue(gate.state.quiet)
        answer = { WidgetResponse(204, "") }
        session.logout()
        assertNull(vault.value)
        assertNull(gate.quietUser()) // 직접 로그아웃함
        gate.web(AccountGate.NONE)
        session.settle()
        gate.web(a)
        assertNull(gate.quietUser())
        gate.web(b)
        assertEquals(b, gate.quietUser())
        gate.web(a)
        assertTrue(signIn(a)) // 직접 로그인하면 풀린다
        assertEquals(a, gate.quietUser())
        assertFalse(gate.state.quiet)
    }

    @Test
    fun stateSurvivesRestartWithoutSecrets() {
        val dir = java.nio.file.Files.createTempDirectory("gate").toFile()
        try {
            val f = File(dir, "web-account")
            AccountGate(f).web(a)
            assertTrue(AccountGate(f).blocks(b))
            assertTrue(AccountGate(f).same(a))
            AccountGate(f).web(AccountGate.NONE) // 끊기 전에 앱이 꺼짐
            val again = AccountGate(f)
            assertTrue(again.blocks(a))
            again.settled()
            assertFalse(AccountGate(f).blocks(a))
            AccountGate(f).web("widget'; --")
            assertEquals(AccountGate.Web.OUT, AccountGate(f).state.web)
            f.writeText("엉뚱한 값")
            assertEquals(AccountGate.State(), AccountGate(f).state)
            assertEquals(1, dir.listFiles()!!.size)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun batchesBelongToWhoeverStartedThem() {
        val dir = java.nio.file.Files.createTempDirectory("owners").toFile()
        try {
            val store = BackUploadStore(dir)
            val id = store.create()
            store.begin(id, 0)
            store.part(id, 0, byteArrayOf(1))
            assertTrue(store.end(id, 0, 1))
            store.seal(id, BackUploadRules.Target(BackUploadRules.KIND_MEETING, a, null), listOf(BackUploadRules.Intake.Entry(0, "x.png", "image/png", BackUploadRules.Fields())))
            val owners = BatchOwners(dir)
            assertTrue(owners.mine(id, b)) // 옛 판이 남긴 묶음
            owners.claim(id, a)
            owners.claim(id, b)
            assertEquals(a, owners.of(id))
            store.mine = { owners.mine(it, b) }
            assertEquals(emptyList<String>(), store.pending() + store.batches())
            store.mine = { owners.mine(it, a) }
            assertEquals(listOf(id, id), store.pending() + store.batches())
            assertEquals(1, store.items(id).size)
        } finally {
            dir.deleteRecursively()
        }
    }
}
