package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException

class WidgetAuthTest {
    private val user = "11111111-2222-4333-8444-555555555555"

    /** 위젯이 읽는 모양 그대로(이번 주 일정·할 일). S68-13 전에는 '지금' 위젯의 readToday로 같은 두 주소를 읽었다. */
    private fun today(): List<String> {
        val (a, b) = WidgetWeek.range(clock)
        return listOf(WidgetRules.calendarUrl(a, b), WidgetRules.TASKS)
    }

    private class MemoryVault : WidgetVault {
        var value: String? = null
        var failWrite = false
        val writes = ArrayList<String>()
        override fun exists() = value != null
        override fun read() = value
        override fun write(value: String) {
            if (failWrite) throw IllegalStateException("disk")
            writes.add(value)
            this.value = value
        }
        override fun clear() { value = null }
    }

    /** 가짜 HTTP: 보낸 요청을 기록하고, 주소별로 정한 답을 돌려준다. */
    private class FakeHttp(val vault: MemoryVault) : WidgetHttp {
        val sent = ArrayList<WidgetRequest>()
        val answers = ArrayDeque<(WidgetRequest) -> WidgetResponse>()
        /** 응답을 만들 때 금고 상태를 기록(새 토큰을 먼저 저장했는지 확인용). */
        val vaultAtSend = ArrayList<String?>()
        override fun send(request: WidgetRequest): WidgetResponse {
            sent.add(request)
            vaultAtSend.add(vault.value)
            val a = answers.removeFirstOrNull() ?: throw AssertionError("unexpected " + request.method + " " + request.url)
            return a(request)
        }
    }

    private var clock = 1_000_000_000_000L
    private val vault = MemoryVault()
    private val http = FakeHttp(vault)
    private val session = WidgetSession(http, vault) { clock }

    private fun sessionJson(access: String, refresh: String, id: String = user) =
        """{"access_token":"$access","refresh_token":"$refresh","expires_in":3600,"user":{"id":"$id"}}"""

    private fun ok(body: String) = { _: WidgetRequest -> WidgetResponse(200, body) }
    private fun status(code: Int) = { _: WidgetRequest -> WidgetResponse(code, "{\"error\":\"x\"}") }
    private val handoff = "abcDEF0123456789_-abcDEF0123456789"
    /** RFC 7636 부록 B의 값과 지문(서버·Supabase Auth가 같은 셈을 한다). */
    private val verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    private val challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    private val code = "3f0c1a52-8d1e-4f6b-9a77-0c5d2e9b1a34"

    private fun signIn() {
        http.answers.add(ok("""{"session":${sessionJson("a1", "r1")}}"""))
        assertTrue(session.consume(handoff, verifier) is WidgetSession.Outcome.Ok)
    }

    @Test
    fun loginMarkerIsMemoryOnlyOnceAndTenMinutes() {
        assertFalse(session.loginPending())
        assertNull(session.newProof())
        assertNull(session.takeLogin())
        session.beginLogin()
        assertTrue(session.loginPending())
        val proof = session.newProof()!!
        val mine = session.takeLogin()
        assertTrue(WidgetRules.isVerifier(mine))
        assertEquals(proof.challenge, WidgetSession.fingerprint(mine!!))
        // 밖으로 나가는 번호·지문에 확인 값이 없다.
        assertFalse(proof.challenge == mine || proof.id.contains(mine) || WidgetRules.loginUrl(proof).contains(mine))
        // 한 번만.
        assertNull(session.takeLogin())
        assertNull(session.newProof())
        assertFalse(session.expectsLogin(proof.id))
        // 10분이 지나면 만들지도 주지도 않는다.
        session.beginLogin()
        val late = session.newProof()!!
        clock += WidgetSession.LOGIN_WINDOW_MS + 1
        assertFalse(session.expectsLogin(late.id))
        assertNull(session.newProof())
        assertNull(session.takeLogin())
        // 폰 저장소에 쓰지 않고, 만드는 데 요청을 보내지 않는다.
        assertTrue(vault.writes.isEmpty())
        assertTrue(http.sent.isEmpty())
    }

    @Test
    fun fingerprintIsSha256Base64Url() {
        assertEquals(challenge, WidgetSession.fingerprint(verifier))
        for (bad in listOf(null, "", verifier.dropLast(1), verifier + "A", verifier.dropLast(1) + "+", verifier.dropLast(1) + "=")) assertFalse(WidgetRules.isVerifier(bad))
    }

    @Test
    fun everyProofIsNewAndOnlyTheLastOneCounts() {
        session.beginLogin()
        val made = List(20) { session.newProof()!! }
        assertEquals(20, made.map { it.challenge }.toSet().size)
        assertEquals(20, made.map { it.id }.toSet().size)
        // 앞에 연 창의 번호·남의 번호·웹 로그인 번호는 받지 않고, 그래도 지금 것은 살아 있다.
        for (id in made.dropLast(1).map { it.id } + listOf(null, "", "abc_DEF-0123456789xyzQ", "widget-short")) assertFalse(session.expectsLogin(id))
        assertTrue(session.expectsLogin(made.last().id))
        assertEquals(made.last().challenge, WidgetSession.fingerprint(session.takeLogin()!!))
        // 확인 값을 만들기 전에는(표시만 있을 때) 어떤 번호도 받지 않는다. 다시 시작하면 앞의 값은 버린다.
        session.beginLogin()
        assertFalse(session.expectsLogin(made.last().id))
        val old = session.newProof()!!
        session.beginLogin()
        assertFalse(session.expectsLogin(old.id))
        assertNull(session.takeLogin())
        // 위젯 로그아웃도 버린다.
        session.beginLogin()
        val gone = session.newProof()!!
        session.logout()
        assertFalse(session.expectsLogin(gone.id))
        assertNull(session.takeLogin())
    }

    @Test
    fun restartedAppHasNoValueSoTheOldWindowDoesNotOpen() {
        session.beginLogin()
        val proof = session.newProof()!!
        val next = WidgetSession(http, vault) { clock }
        next.resumeLogin(session.loginStartedAt())
        // 돌아온 것은 알아보지만(끝내고 알리려고) 확인 값이 없어 받지 않는다. 표시도 지워진다.
        assertTrue(next.expectsLogin(proof.id))
        assertNull(next.takeLogin())
        assertFalse(next.expectsLogin(proof.id))
        // 이은 뒤 새로 시작하면 새 값만 받는다.
        next.resumeLogin(session.loginStartedAt())
        val again = next.newProof()!!
        assertFalse(next.expectsLogin(proof.id))
        assertTrue(next.expectsLogin(again.id))
        assertTrue(http.sent.isEmpty())
    }

    @Test
    fun googleWindowCodeIsSentWithTheValueOnceAndStoresOnlyRefreshToken() {
        http.answers.add(ok(sessionJson("a1", "r1")))
        assertTrue(session.exchange(code, verifier) is WidgetSession.Outcome.Ok)
        val req = http.sent.single()
        assertEquals("POST", req.method)
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/token?grant_type=pkce", req.url)
        assertEquals(WidgetRules.PUBLIC_KEY, req.headers["apikey"])
        assertNull(req.headers["Authorization"])
        assertEquals("{\"auth_code\":\"$code\",\"code_verifier\":\"$verifier\"}", req.body)
        assertEquals("v1\n$user\nr1", vault.value)
        assertEquals(WidgetSession.Outcome.Ok("a1"), session.accessToken())
        assertEquals(1, http.sent.size)
    }

    @Test
    fun googleWindowFailuresDoNotStoreOrRetry() {
        for (bad in listOf("", "short", "$code;end", handoff + "_".repeat(200))) assertTrue(session.exchange(bad, verifier) is WidgetSession.Outcome.Failed)
        for (bad in listOf("", "short", "$verifier=")) {
            assertTrue(session.exchange(code, bad) is WidgetSession.Outcome.Failed)
            assertTrue(session.consume(handoff, bad) is WidgetSession.Outcome.Failed)
        }
        assertTrue(http.sent.isEmpty())
        // 확인 값이 맞지 않으면 서버가 거절한다.
        http.answers.add(status(400))
        assertEquals(WidgetSession.Outcome.Failed("code_400"), session.exchange(code, challenge))
        http.answers.add { throw IOException("down") }
        assertEquals(WidgetSession.Outcome.Failed("network"), session.exchange(code, verifier))
        http.answers.add(ok(sessionJson("a1", "r1", "not-a-uuid")))
        assertTrue(session.exchange(code, verifier) is WidgetSession.Outcome.Failed)
        assertEquals(3, http.sent.size)
        assertNull(vault.value)
    }

    @Test
    fun consumeSendsOriginAndStoresOnlyRefreshToken() {
        signIn()
        val req = http.sent.single()
        assertEquals("POST", req.method)
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/auth-handoff", req.url)
        assertEquals("https://workonplus.com", req.headers["Origin"])
        assertEquals("{\"action\":\"consume\",\"token\":\"$handoff\",\"verifier\":\"$verifier\"}", req.body)
        assertEquals("v1\n$user\nr1", vault.value)
        assertFalse(vault.value!!.contains("a1"))
        // 접근 토큰은 메모리: 다시 요청하지 않는다.
        assertEquals(WidgetSession.Outcome.Ok("a1"), session.accessToken())
        assertEquals(1, http.sent.size)
    }

    @Test
    fun consumeFailuresDoNotStore() {
        assertTrue(session.consume("short", verifier) is WidgetSession.Outcome.Failed)
        assertTrue(session.consume("bad value with spaces and more text", verifier) is WidgetSession.Outcome.Failed)
        assertTrue(http.sent.isEmpty())
        http.answers.add(status(401))
        assertTrue(session.consume(handoff, verifier) is WidgetSession.Outcome.Failed)
        http.answers.add(ok("""{"session":${sessionJson("a1", "r1", "not-a-uuid")}}"""))
        assertTrue(session.consume(handoff, verifier) is WidgetSession.Outcome.Failed)
        http.answers.add { throw IOException("down") }
        assertTrue(session.consume(handoff, verifier) is WidgetSession.Outcome.Failed)
        assertNull(vault.value)
        vault.failWrite = true
        http.answers.add(ok("""{"session":${sessionJson("a1", "r1")}}"""))
        assertTrue(session.consume(handoff, verifier) is WidgetSession.Outcome.Failed)
        assertNull(vault.value)
        assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
    }

    @Test
    fun refreshSavesNewTokenBeforeUsingIt() {
        signIn()
        clock += 3600_000L
        http.answers.add(ok(sessionJson("a2", "r2")))
        assertEquals(WidgetSession.Outcome.Ok("a2"), session.accessToken())
        val req = http.sent.last()
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/token?grant_type=refresh_token", req.url)
        assertEquals(WidgetRules.PUBLIC_KEY, req.headers["apikey"])
        assertNull(req.headers["Origin"])
        assertEquals("{\"refresh_token\":\"r1\"}", req.body)
        assertEquals("v1\n$user\nr2", vault.value)
        // 다음 요청(읽기) 때 금고에는 이미 새 토큰이 있다.
        http.answers.add(ok("{\"events\":[]}"))
        http.answers.add(ok("{\"tasks\":[]}"))
        assertTrue(session.readList(today()) is WidgetSession.Outcome.Ok)
        assertEquals("v1\n$user\nr2", http.vaultAtSend.last())
    }

    @Test
    fun refreshFailureKinds() {
        signIn()
        clock += 3600_000L
        // 네트워크·서버 일시 오류: 토큰을 지우지 않는다.
        http.answers.add { throw IOException("down") }
        assertTrue(session.accessToken() is WidgetSession.Outcome.Failed)
        http.answers.add(status(503))
        assertTrue(session.accessToken() is WidgetSession.Outcome.Failed)
        http.answers.add(status(429))
        assertTrue(session.accessToken() is WidgetSession.Outcome.Failed)
        assertEquals("v1\n$user\nr1", vault.value)
        // 다른 사용자 세션이 오면 끊는다.
        http.answers.add(ok(sessionJson("a2", "r2", "99999999-2222-4333-8444-555555555555")))
        assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
        assertNull(vault.value)
    }

    @Test
    fun invalidGrantSignsOut() {
        for (code in listOf(400, 401, 403)) {
            vault.value = null
            signIn()
            clock += 3600_000L
            http.answers.add(status(code))
            assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
            assertNull(vault.value)
            assertFalse(session.signedIn())
        }
    }

    @Test
    fun saveFailureAfterRefreshSignsOut() {
        signIn()
        clock += 3600_000L
        vault.failWrite = true
        http.answers.add(ok(sessionJson("a2", "r2")))
        assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
        assertNull(vault.value)
    }

    @Test
    fun readListUsesWidgetTokenAndRetriesOnceOn401() {
        signIn()
        http.answers.add(status(401))
        http.answers.add(ok("{\"tasks\":[]}"))
        http.answers.add(ok(sessionJson("a2", "r2")))
        http.answers.add(ok("{\"events\":[]}"))
        http.answers.add(ok("{\"tasks\":[]}"))
        val r = session.readList(today())
        assertTrue(r is WidgetSession.Outcome.Ok)
        val gets = http.sent.filter { it.method == "GET" }
        assertEquals("Bearer a1", gets[0].headers["Authorization"])
        assertEquals("Bearer a2", gets[2].headers["Authorization"])
        assertTrue(gets.all { it.headers["apikey"] == WidgetRules.PUBLIC_KEY && it.headers["Origin"] == null })
        // 두 번째도 401이면 실패로 두고 토큰은 지우지 않는다.
        http.answers.add(status(401))
        http.answers.add(status(401))
        http.answers.add(ok(sessionJson("a3", "r3")))
        http.answers.add(status(401))
        http.answers.add(status(401))
        assertTrue(session.readList(today()) is WidgetSession.Outcome.Failed)
        assertEquals("v1\n$user\nr3", vault.value)
    }

    @Test
    fun readListWithoutLoginSendsNothing() {
        assertEquals(WidgetSession.Outcome.SignedOut, session.readList(today()))
        assertTrue(http.sent.isEmpty())
        vault.value = "garbage"
        assertEquals(WidgetSession.Outcome.SignedOut, session.readList(today()))
        assertNull(vault.value)
        assertTrue(http.sent.isEmpty())
    }

    @Test
    fun logoutEndsOnlyThisSessionAndClearsVault() {
        signIn()
        session.beginLogin()
        http.answers.add(ok("{}"))
        session.logout()
        val req = http.sent.last()
        assertEquals("https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/logout?scope=local", req.url)
        assertEquals("Bearer a1", req.headers["Authorization"])
        assertNull(vault.value)
        assertFalse(session.loginPending())
        assertEquals(WidgetSession.Outcome.SignedOut, session.accessToken())
        // 서버가 실패해도 폰의 열쇠는 지운다.
        signIn()
        http.answers.add { throw IOException("down") }
        session.logout()
        assertNull(vault.value)
    }

    @Test
    fun requestAddressListIsFixed() {
        signIn()
        clock += 3600_000L
        http.answers.add(ok(sessionJson("a2", "r2")))
        http.answers.add(ok("{\"events\":[]}"))
        http.answers.add(ok("{\"tasks\":[]}"))
        session.readList(today())
        http.answers.add(ok("{}"))
        session.logout()
        val base = "https://xmlkxfjeagycwttklxjw.supabase.co"
        val seen = http.sent.map { it.method + " " + it.url.substringBefore("&timeMin=") }.toSet()
        assertEquals(
            setOf(
                "POST $base/functions/v1/auth-handoff",
                "POST $base/auth/v1/token?grant_type=refresh_token",
                "GET $base/functions/v1/google-calendar?action=events",
                "GET $base/functions/v1/google-tasks?action=overview",
                "POST $base/auth/v1/logout?scope=local",
            ),
            seen,
        )
        assertTrue(http.sent.all { WidgetRules.allowed(it.method, it.url) })
    }

    @Test
    fun allowedRejectsEverythingElse() {
        val base = "https://xmlkxfjeagycwttklxjw.supabase.co"
        // S68-13: '지금' 위젯의 처리 전 후보 읽기와 아스날 위젯의 경기 파일 읽기는 위젯과 함께 허용 목록에서 뺐다.
        assertFalse(WidgetRules.allowed("GET", "$base/rest/v1/app_todo_candidates?status=eq.open&select=source_kind,summary&order=created_at.desc&limit=100"))
        assertFalse(WidgetRules.allowed("GET", ShellRules.HOME + "arsenal/matches.js"))
        assertFalse(WidgetRules.allowed("GET", WidgetRules.HANDOFF))
        assertFalse(WidgetRules.allowed("GET", WidgetRules.TOKEN_CODE))
        assertFalse(WidgetRules.allowed("POST", "$base/auth/v1/token?grant_type=password"))
        assertFalse(WidgetRules.allowed("POST", WidgetRules.TASKS))
        assertFalse(WidgetRules.allowed("POST", "$base/functions/v1/google-tasks"))
        assertFalse(WidgetRules.allowed("GET", "$base/rest/v1/app_notes"))
        assertFalse(WidgetRules.allowed("POST", "$base/auth/v1/logout"))
        assertFalse(WidgetRules.allowed("POST", "$base/auth/v1/logout?scope=global"))
        assertFalse(WidgetRules.allowed("GET", WidgetRules.TASKS + "&pending_scope=all"))
        assertFalse(WidgetRules.allowed("DELETE", WidgetRules.TASKS))
        assertFalse(WidgetRules.allowed("GET", WidgetRules.CALENDAR_PREFIX + "x&timeMax=y"))
        assertFalse(WidgetRules.allowed("GET", WidgetRules.calendarUrl("2026-10-27T15:00:00Z", "2026-10-28T15:00:00Z") + "&action=create-event"))
        assertTrue(WidgetRules.allowed("GET", WidgetRules.calendarUrl("2026-10-27T15:00:00Z", "2026-10-28T15:00:00Z")))
    }

    @Test
    fun loginUrlIsTheSameShapeAsTheWebLogin() {
        // 돌아올 화면·칸은 웹 로그인(auth-service.js googleStart)과 같고, 주소에는 번호와 지문만 있다.
        val proof = LoginProof("widget-" + "A".repeat(22), challenge)
        assertEquals(
            "https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/authorize?provider=google&redirect_to=" +
                "https%3A%2F%2Fworkonplus.com%2Fwork%2Fapp%2Fnative-callback.html%3Fnative%3D" +
                // S62-34: github 판은 android(지금과 같음), 플레이 판은 android-play(FlavorTest가 판별 값을 고정한다).
                (if (BuildConfig.APPLICATION_ID == "com.workonplus.app") "android-play" else "android") +
                "%26lr%3Dwidget-AAAAAAAAAAAAAAAAAAAAAA&code_challenge=$challenge&code_challenge_method=s256",
            WidgetRules.loginUrl(proof),
        )
    }

    @Test
    fun widgetSourcesDoNotLog() {
        // 토큰·응답 본문을 로그에 쓰지 않는다(설계 8절). 위젯 파일에는 로그 호출 자체가 없다.
        val dir = File("src/main/java/kr/or/kptu/work")
        val files = listOf("WidgetAuth.kt", "WidgetHttp.kt", "WidgetNow.kt", "HomeWidgets.kt", "WidgetWeek.kt", "WeekWidget.kt", "QuickWriteRules.kt", "QuickPhotoRules.kt", "QuickPhoto.kt", "WidgetRefresh.kt", "KeystoreVault.kt", "MiniJson.kt", "MainActivity.kt")
        for (name in files) {
            val text = File(dir, name).readText()
            for (bad in listOf("Log.", "println(", "printStackTrace", "HttpLoggingInterceptor")) {
                assertFalse("$name: $bad", text.contains(bad))
            }
        }
    }
}
