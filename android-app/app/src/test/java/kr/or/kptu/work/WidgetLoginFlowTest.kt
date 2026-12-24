package kr.or.kptu.work

import kr.or.kptu.work.WidgetLoginFlow.Event
import kr.or.kptu.work.WidgetLoginFlow.Step
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 위젯 로그인 단계: 로그인된 웹 화면에 widget:mint를 보내는 길과, 앱 로그인을 기다리는 길(설계 docs/design/phone-widget-auth.md 12절). */
class WidgetLoginFlowTest {
    @Test
    fun signedInWebMintsWithoutGoogle() {
        var s = WidgetLoginFlow.next(Step.WAITING, Event.WEB_READY)
        assertEquals(Step.MINTING, s)
        s = WidgetLoginFlow.next(s, Event.HANDOFF)
        assertEquals(Step.IDLE, s)
    }

    @Test
    fun everyStepAndEventIsFixed() {
        val table = mapOf(
            Step.IDLE to listOf(Step.IDLE, Step.IDLE, Step.IDLE, Step.IDLE, Step.IDLE),
            Step.WAITING to listOf(Step.MINTING, Step.NEED_LOGIN, Step.IDLE, Step.IDLE, Step.WAITING),
            Step.MINTING to listOf(Step.MINTING, Step.IDLE, Step.IDLE, Step.IDLE, Step.IDLE),
            Step.NEED_LOGIN to listOf(Step.MINTING, Step.NEED_LOGIN, Step.NEED_LOGIN, Step.IDLE, Step.NEED_LOGIN),
        )
        val events = listOf(Event.WEB_READY, Event.WEB_SIGNED_OUT, Event.MINT_FAILED, Event.TIMEOUT, Event.HANDOFF)
        assertEquals(Event.values().toSet(), events.toSet())
        assertEquals(Step.values().toSet(), table.keys)
        for ((step, row) in table) for ((i, e) in events.withIndex()) assertEquals("$step $e", row[i], WidgetLoginFlow.next(step, e))
    }

    @Test
    fun signedOutWebWaitsForAppLoginThenMints() {
        var s = WidgetLoginFlow.next(Step.WAITING, Event.WEB_SIGNED_OUT)
        assertEquals(Step.NEED_LOGIN, s)
        assertFalse(WidgetLoginFlow.failed(Step.WAITING, Event.WEB_SIGNED_OUT))
        // 로그인 화면이 다시 떠도 그대로 기다린다.
        assertEquals(Step.NEED_LOGIN, WidgetLoginFlow.next(s, Event.WEB_SIGNED_OUT))
        s = WidgetLoginFlow.next(s, Event.WEB_READY)
        assertEquals(Step.MINTING, s)
        assertEquals(Step.IDLE, WidgetLoginFlow.next(s, Event.HANDOFF))
        assertEquals(Step.IDLE, WidgetLoginFlow.next(Step.NEED_LOGIN, Event.TIMEOUT))
    }

    @Test
    fun failureAndTimeoutEndWithFailureNotice() {
        for (e in listOf(Event.MINT_FAILED, Event.TIMEOUT)) {
            assertTrue(WidgetLoginFlow.failed(Step.WAITING, e))
            assertTrue(WidgetLoginFlow.failed(Step.MINTING, e))
        }
        assertTrue(WidgetLoginFlow.failed(Step.MINTING, Event.WEB_SIGNED_OUT))
        assertTrue(WidgetLoginFlow.failed(Step.NEED_LOGIN, Event.TIMEOUT))
        // 봉인을 받아 끝난 것, 단계가 그대로인 것, 이미 끝난 것은 실패가 아니다.
        assertFalse(WidgetLoginFlow.failed(Step.MINTING, Event.HANDOFF))
        assertFalse(WidgetLoginFlow.failed(Step.NEED_LOGIN, Event.MINT_FAILED))
        for (e in Event.values()) assertFalse(WidgetLoginFlow.failed(Step.IDLE, e))
    }

    @Test
    fun handoffBeforeMintIsIgnored() {
        // 앱이 mint를 보내기 전에 온 봉인은 받지 않는다(MainActivity도 MINTING일 때만 consume).
        assertEquals(Step.WAITING, WidgetLoginFlow.next(Step.WAITING, Event.HANDOFF))
        assertEquals(Step.NEED_LOGIN, WidgetLoginFlow.next(Step.NEED_LOGIN, Event.HANDOFF))
    }

    @Test
    fun mainActivityLeavesLoginReturnToTheWeb() {
        val main = java.io.File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        // 로그인·연결 복귀(kptuwork://auth?…)는 늘 웹에 넘긴다. 앱이 복귀 주소의 값을 꺼내 consume에 넘기지 않는다.
        val intake = main.substringAfter("val data = intent?.data?.toString()").substringBefore("/** APP-다시열림: 웹2를 통째로 연다.")
        assertTrue(intake.contains("ShellRules.isAppReturn(data) -> load(ShellRules.homeForReturn(data), \"signin\")"))
        for (bad in listOf("queryValue", "consume", "finishWidgetLogin", "takeLogin")) assertFalse(bad, intake.contains(bad))
        assertFalse(main.contains("queryValue(data, \"handoff\")"))
        // 봉인은 다리(widget:handoff:)로 온 것만, 앱이 만든 확인 값과 함께 consume한다.
        assertEquals(2, Regex("\\.consume\\(handoff, verifier").findAll(main).count())
        assertEquals(2, Regex("\\.consume\\(").findAll(main).count())
        // 위젯 로그인은 다른 창(탭)을 열지 않는다.
        val flow = main.substringAfter("private fun startWidgetLogin()").substringBefore("private fun startUploadLogin()")
        assertFalse(flow.contains("openTab("))
        for (gone in listOf("openWidgetTab", "widgetTabWanted", "fallbackOnFail", "LOGIN_URL")) assertFalse(gone, main.contains(gone))
        assertTrue(flow.contains("reply.postMessage(\"widget:mint:\$challenge\")"))
        assertFalse(main.contains("postMessage(\"widget:mint\")"))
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
        // 확인 값은 화면 상태에 싣지 않으므로 잇지 않고 새로 만든다.
        val again = second.takeLogin()
        assertTrue(WidgetRules.isVerifier(again))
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
