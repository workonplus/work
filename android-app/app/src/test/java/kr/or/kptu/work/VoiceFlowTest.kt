package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** REC-말로남기기 '직접 끌 때까지 듣기'(요청 #5457): 이어 듣기 흐름(조용함·오류·멈춤·늦은 소식). */
class VoiceFlowTest {
    private var at = 0L
    private val said = mutableListOf<String>()
    private fun flow() = VoiceFlow(1, { said += it }, { at }).also { it.begin() }
    private fun again(ms: Long, fresh: Boolean) = VoiceFlow.Next.Again(ms, fresh)

    @Test
    fun silenceKeepsListeningAndNothingIsLostOrDoubled() {
        val f = flow()
        f.ready(); f.ready()
        f.partial("오늘"); f.partial("오늘"); f.partial(""); f.partial("오늘 회의")
        assertEquals(again(0, false), f.ended("오늘 회의는"))
        f.begin(); f.ready()
        at += 5_000
        assertEquals(again(0, false), f.failed(VoiceFlow.SPEECH_TIMEOUT, true)) // 말 없이 조용했음
        f.begin()
        f.partial("두 시")
        assertEquals(again(0, false), f.failed(VoiceFlow.NO_MATCH, true)) // 확정 없이 끝나도 보이던 말은 남는다
        assertEquals(
            listOf("voice:on:1", "voice:part:1:\"오늘\"", "voice:part:1:\"오늘 회의\"", "voice:final:1:\"오늘 회의는\"", "voice:part:1:\"두 시\"", "voice:final:1:\"두 시\""),
            said,
        )
    }

    @Test
    fun segmentsArriveWithoutRestarting() {
        val f = flow()
        f.partial("첫 토막"); f.segment("첫 토막은")
        f.partial("둘째"); f.segment("") // 빈 확정이면 보이던 말
        assertEquals(listOf("voice:final:1:\"첫 토막은\"", "voice:final:1:\"둘째\""), said.filter { it.startsWith("voice:final") })
        assertEquals(again(0, false), f.ended()) // 나눠 듣기가 스스로 끝나도 이어 듣는다
    }

    @Test
    fun onlyTheUserEndsIt() {
        val f = flow()
        f.partial("마지막")
        assertEquals(VoiceFlow.Next.Wait, f.stop(listening = true))
        assertEquals(VoiceFlow.Next.Over, f.ended("마지막 말"))
        assertEquals(listOf("voice:final:1:\"마지막 말\"", "voice:off:1:stop"), said.takeLast(2))
        // 끝난 뒤의 늦은 소식은 아무것도 보내지 않는다.
        val size = said.size
        f.partial("늦은 말"); f.segment("늦은 말"); f.finish(VoiceRules.Off.AWAY)
        assertEquals(VoiceFlow.Next.Over, f.ended("늦은 말"))
        assertEquals(size, said.size)
        // 두 받아쓰기 사이(듣고 있지 않을 때) [그만]은 바로 끝.
        val g = flow()
        assertEquals(VoiceFlow.Next.Over, g.stop(listening = false))
        assertEquals("voice:off:1:stop", said.last())
        // [그만] 뒤 '못 알아들음'이 와도 이어 듣지 않는다.
        val h = flow(); h.stop(true)
        assertEquals(VoiceFlow.Next.Over, h.failed(VoiceFlow.NO_MATCH, false))
    }

    @Test
    fun awayKeepsTheWordsHeardSoFar() {
        val f = flow()
        f.partial("뒤로 가기 전 말")
        f.finish(VoiceRules.Off.AWAY)
        assertEquals(listOf("voice:final:1:\"뒤로 가기 전 말\"", "voice:off:1:away"), said.takeLast(2))
        assertTrue(f.over)
    }

    @Test
    fun permissionAndNetworkErrorsDoNotLoop() {
        assertEquals(VoiceFlow.Next.Over, flow().failed(VoiceFlow.PERMISSION, false))
        assertEquals("voice:off:1:deny", said.last())
        assertEquals(VoiceFlow.Next.Over, flow().failed(VoiceFlow.NETWORK, false))
        assertEquals("voice:off:1:net", said.last())
        // 기기 안 받아쓰기에 한국어가 없거나 안 되면 시스템 받아쓰기 서비스로 바꾼다.
        assertEquals(VoiceFlow.Next.Swap, flow().failed(VoiceFlow.LANGUAGE_NOT_READY, true))
        assertEquals(VoiceFlow.Next.Over, flow().failed(VoiceFlow.LANGUAGE_NO, false))
    }

    @Test
    fun quickEndingsAndBusyStopAfterAFewTries() {
        val f = flow()
        repeat(3) { assertEquals(again(VoiceFlow.QUICK_WAIT_MS, false), f.failed(VoiceFlow.NO_MATCH, false)); f.begin() }
        assertEquals(VoiceFlow.Next.Over, f.failed(VoiceFlow.NO_MATCH, false))
        assertEquals("voice:off:1:error", said.last())
        val g = flow()
        repeat(3) { at += 3_000; assertEquals(again(VoiceFlow.QUICK_WAIT_MS, true), g.failed(VoiceFlow.BUSY, false)); g.begin() }
        at += 3_000
        assertEquals(VoiceFlow.Next.Over, g.failed(VoiceFlow.SERVER, false))
        // 말을 들었으면 다시 센다.
        val h = flow()
        repeat(6) { h.partial("말 $it"); assertEquals(again(0, false), h.ended("말 $it")); h.begin() }
    }
}
