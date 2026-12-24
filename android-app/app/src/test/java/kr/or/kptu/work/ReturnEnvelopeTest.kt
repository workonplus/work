package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Test

/** 구글 연결을 폰 앱에서 시작하면 마무리 값이 google·reason 두 칸으로 온다. 앱은 두 칸을 그대로 웹에 넘기기만 한다(칸 약속 고정). */
class ReturnEnvelopeTest {
    private val ticket = "Ab3_-".repeat(80)

    @Test
    fun finishValuePassesUnchanged() {
        for (reason in listOf(ticket, "drive.$ticket")) {
            assertEquals(
                "https://workonplus.com/work/app/?google=finish&reason=$reason",
                ShellRules.homeForReturn("kptuwork://auth?google=finish&reason=$reason"),
            )
        }
    }

    @Test
    fun driveFailureNamePassesUnchanged() {
        assertEquals(
            "https://workonplus.com/work/app/?google=error&reason=drive.invalid_state",
            ShellRules.homeForReturn("kptuwork://auth?google=error&reason=drive.invalid_state"),
        )
    }

    @Test
    fun loginReturnPassesHandoffAndReasonUnchanged() {
        // 로그인 복귀도 앱은 값을 열지 않고 두 칸을 그대로 웹에 넘긴다.
        val handoff = "abcDEF0123456789_-abcDEF0123456789ab"
        assertEquals(36, handoff.length)
        assertEquals(
            "https://workonplus.com/work/app/?handoff=$handoff&reason=12",
            ShellRules.homeForReturn("kptuwork://auth?handoff=$handoff&reason=12"),
        )
    }
}
