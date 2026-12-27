package kr.or.kptu.work

import kr.or.kptu.work.WidgetLoginFlow.Event
import kr.or.kptu.work.WidgetLoginFlow.Step
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 위젯 로그인 자동 길(웹 화면 widget:mint)과 대체 길(구글 탭)의 단계(설계 docs/design/phone-widget-auth.md 12절). */
class WidgetLoginFlowTest {
    @Test
    fun signedInWebMintsWithoutGoogle() {
        var s = WidgetLoginFlow.next(Step.WAITING, Event.WEB_READY)
        assertEquals(Step.MINTING, s)
        s = WidgetLoginFlow.next(s, Event.HANDOFF)
        assertEquals(Step.IDLE, s)
    }

    @Test
    fun signedOutFailureOrTimeoutFallsBackToGoogle() {
        for (e in listOf(Event.WEB_SIGNED_OUT, Event.MINT_FAILED, Event.TIMEOUT)) {
            assertEquals(Step.FALLBACK, WidgetLoginFlow.next(Step.WAITING, e))
            assertEquals(Step.FALLBACK, WidgetLoginFlow.next(Step.MINTING, e))
        }
    }

    @Test
    fun handoffBeforeMintIsIgnoredAndIdleIgnoresEverything() {
        // 앱이 mint를 보내기 전에 온 봉인은 받지 않는다(MainActivity도 MINTING일 때만 consume).
        assertEquals(Step.WAITING, WidgetLoginFlow.next(Step.WAITING, Event.HANDOFF))
        for (e in Event.values()) assertEquals(Step.IDLE, WidgetLoginFlow.next(Step.IDLE, e))
        assertEquals(Step.MINTING, WidgetLoginFlow.next(Step.MINTING, Event.WEB_READY))
    }

    @Test
    fun signedOutWidgetLoginStillOpensTheGoogleWindow() {
        // 사용자 결정(2026-12-25): 앱이 로그아웃이면 안내가 아니라 지금처럼 구글 창을 띄운다.
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        val start = main.substringAfter("private fun startWidgetLogin() {").substringBefore("private fun askMint(")
        assertTrue(start.contains("if (ShellRules.isLoginPage(webView.url)) {\n            onWidgetAuto(WidgetLoginFlow.Event.WEB_SIGNED_OUT)"))
        val fallback = main.substringAfter("WidgetLoginFlow.Step.FALLBACK -> {").substringBefore("WidgetLoginFlow.Step.IDLE ->")
        assertTrue(fallback.contains("openWidgetTab()"))
        val tab = main.substringAfter("private fun openWidgetTab() {").substringBefore("private fun finishWidgetLogin(")
        assertTrue(tab.contains("\"위젯 로그인: 구글 로그인 창을 엽니다\""))
        assertTrue(tab.contains("openTab(Uri.parse(WidgetRules.loginUrl(proof)))"))
        assertTrue(main.contains("if (ok) \"위젯 로그인 완료\" else \"위젯 로그인을 마치지 못했어요. 위젯에서 다시 눌러 주세요.\""))
    }

    @Test
    fun everyWidgetLoginNeedsTheValueTheAppMade() {
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        // 봉인은 늘 지문과 함께 부탁하고, 확인 값 없이 여는 길이 없다.
        assertTrue(main.contains("reply.postMessage(\"widget:mint:\" + proof.challenge)"))
        assertFalse(main.contains("postMessage(\"widget:mint\")"))
        assertEquals(2, Regex("\\.consume\\(").findAll(main).count())
        assertEquals(2, Regex("\\.consume\\(handoff, verifier").findAll(main).count())
        assertEquals(1, Regex("\\.exchange\\(").findAll(main).count())
        assertTrue(main.contains("if (verifier == null) WidgetSession.Outcome.Failed(\"no_verifier\") else it.exchange(code, verifier)"))
        // 확인 값은 화면 상태 저장에도 넣지 않는다(시각만).
        val save = main.substringAfter("override fun onSaveInstanceState(").substringBefore("\n    }\n")
        assertFalse(save.contains("newProof") || save.contains("takeLogin") || save.contains("erifier"))
    }

    @Test
    fun onlyTheWidgetsOwnReturnStaysInTheApp() {
        val web = "abc_DEF-0123456789xyzQ"
        val own = "widget-" + "a".repeat(22)
        assertTrue(WidgetRules.isLoginId(own))
        for (other in listOf(null, "", web, "widget-", "$own=", "x$own", "drive.invalid_state")) assertFalse(WidgetRules.isLoginId(other))
        // 돌아오는 화면(native-auth-bridge.js)과 웹이 받는 번호 모양 안에 든다.
        assertTrue(Regex("^[A-Za-z0-9_-]{8,64}$").matches(own))
        // 웹 로그인에서 돌아온 것은 그대로 웹으로 간다.
        assertEquals("https://workonplus.com/work/app/?handoff=3f0c1a52-8d1e&reason=$web", ShellRules.homeForReturn("kptuwork://auth?handoff=3f0c1a52-8d1e&reason=$web"))
        val back = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText().substringAfter("if (ShellRules.isAppReturn(data)) {").substringBefore("when {")
        assertTrue(back.indexOf("if (WidgetRules.isLoginId(id)) {") in 0 until back.indexOf("takeLogin()"))
    }

    @Test
    fun loginPageIsOnlyWeb2Login() {
        assertTrue(ShellRules.isLoginPage("https://bokdoong.com/work/app/login/"))
        assertTrue(ShellRules.isLoginPage("https://bokdoong.com/work/app/login/?return=https%3A%2F%2Fbokdoong.com%2Fwork%2Fapp%2F"))
        assertTrue(ShellRules.isLoginPage("https://desk.bokdoong.com/work/app/login/"))
        assertFalse(ShellRules.isLoginPage("https://bokdoong.com/work/app/"))
        assertFalse(ShellRules.isLoginPage("https://bokdoong.com/work/app/loginx/"))
        assertFalse(ShellRules.isLoginPage("https://evil.example/work/app/login/"))
        assertFalse(ShellRules.isLoginPage("http://bokdoong.com/work/app/login/"))
        assertFalse(ShellRules.isLoginPage(null))
    }

    @Test
    fun loginMarkerSurvivesScreenRecreateOnlyWithinTenMinutes() {
        var clock = 1_000_000_000_000L
        val vault = object : WidgetVault {
            override fun exists() = false
            override fun read(): String? = null
            override fun write(value: String) = Unit
            override fun clear() = Unit
        }
        val http = object : WidgetHttp {
            override fun send(request: WidgetRequest): WidgetResponse = throw AssertionError("no request")
        }
        val first = WidgetSession(http, vault) { clock }
        assertEquals(0L, first.loginStartedAt())
        first.beginLogin()
        val since = first.loginStartedAt()
        assertEquals(clock, since)

        // 프로세스가 새로 떠서(메모리 부족) 화면 상태의 시각만 남은 경우
        clock += 60_000L
        val second = WidgetSession(http, vault) { clock }
        second.resumeLogin(since)
        assertTrue(second.loginPending())
        // 확인 값은 잇지 않는다: 그 창에서 돌아온 로그인은 받지 않고 끝낸다.
        assertNull(second.takeLogin())
        assertFalse(second.loginPending())

        // 10분이 지난 시각·미래 시각은 잇지 않는다
        val third = WidgetSession(http, vault) { clock }
        third.resumeLogin(clock - WidgetSession.LOGIN_WINDOW_MS - 1)
        assertFalse(third.loginPending())
        third.resumeLogin(clock + 60_000L)
        assertFalse(third.loginPending())
        assertEquals(0L, third.loginStartedAt())
    }
}
