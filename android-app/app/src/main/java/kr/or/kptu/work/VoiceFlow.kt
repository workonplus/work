package kr.or.kptu.work

/**
 * REC-말로남기기 '직접 끌 때까지 듣기'(요청 #5457, 설계 docs/design/voice-day-record.md 11절): 듣기 하나의 흐름.
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(VoiceFlowTest). 받아쓰기를 시작·다시 시작·끝내는 일은 VoiceLive가 한다.
 * - 조용해서 받아쓰기가 끝나면(결과를 준 뒤·말 없음) 바로 이어 듣는다. 끝내는 것은 사용자([그만]·[넣기]·창 닫기 → stop)뿐이다.
 * - 앱이 뒤로 가거나 화면이 꺼지면(away)·권한·네트워크 오류면 멈추고, 그때까지 받은 부분 말을 확정해 보낸 뒤 까닭을 알린다.
 * - 시작하자마자 끝나기만 되풀이하면 멈춘다(끝없이 다시 시작하지 않음).
 */
class VoiceFlow(private val n: Int, private val say: (String) -> Unit, private val now: () -> Long) {
    /** 다음에 할 일. again: 이어 듣기(afterMs 뒤, fresh면 받아쓰기를 새로 만든다). swap: 기기 안 받아쓰기 대신 시스템 받아쓰기 서비스로. */
    sealed interface Next {
        data class Again(val afterMs: Long, val fresh: Boolean) : Next
        data object Swap : Next
        data object Over : Next
        data object Wait : Next
    }

    var over = false
        private set
    private var on = false
    private var part = ""
    private var stopping = false
    private var began = 0L
    private var heard = false
    private var quick = 0

    fun isFor(number: Int) = number == n

    /** 받아쓰기를 시작시켰다. */
    fun begin() { began = now(); heard = false }

    /** 마이크가 열렸다(처음 한 번만 웹에 알린다). */
    fun ready() {
        if (over || on) return
        on = true
        say(VoiceRules.onMessage(n))
    }

    /** 지금 토막의 부분 말. 빈 글은 넘긴다(말이 지워졌다 다시 나타나는 깜박임을 막는다). */
    fun partial(text: String?) {
        val t = VoiceRules.clean(text)
        if (over || t.isEmpty() || t == part) return
        ready(); heard = true; part = t
        say(VoiceRules.partMessage(n, t))
    }

    /** 토막 하나가 확정됐다(나눠 듣기의 토막). 확정 글이 비면 보이던 부분 말을 그대로 확정한다. */
    fun segment(text: String?) {
        if (over) return
        val t = VoiceRules.clean(text).ifEmpty { part }
        part = ""
        if (t.isEmpty()) return
        ready(); heard = true
        say(VoiceRules.finalMessage(n, t))
    }

    /** 받아쓰기 한 번이 끝났다(결과를 줌·나눠 듣기가 끝남). */
    fun ended(text: String? = null): Next {
        if (over) return Next.Over
        segment(text)
        return if (stopping) finish(VoiceRules.Off.STOP) else again(fresh = false)
    }

    /** 받아쓰기 오류(SpeechRecognizer 번호). onDevice: 기기 안 받아쓰기로 듣던 중인가. */
    fun failed(code: Int, onDevice: Boolean): Next {
        if (over) return Next.Over
        segment(null)
        if (stopping) return finish(VoiceRules.Off.STOP)
        return when (code) {
            NO_MATCH, SPEECH_TIMEOUT -> again(fresh = false)
            PERMISSION -> finish(VoiceRules.Off.DENY)
            NETWORK, NETWORK_TIMEOUT -> if (onDevice) Next.Swap else finish(VoiceRules.Off.NET)
            LANGUAGE_NO, LANGUAGE_NOT_READY -> if (onDevice) Next.Swap else finish(VoiceRules.Off.ERROR)
            BUSY, CLIENT, SERVER_GONE, SERVER -> again(fresh = true, slow = true)
            else -> if (onDevice) Next.Swap else finish(VoiceRules.Off.ERROR)
        }
    }

    /** [그만]: 마지막 말을 기다린다(답이 없으면 VoiceLive가 giveUp을 부른다). 듣고 있지 않으면 바로 끝. */
    fun stop(listening: Boolean): Next {
        if (over) return Next.Over
        stopping = true
        return if (listening) Next.Wait else finish(VoiceRules.Off.STOP)
    }

    /** 앱이 뒤로 감·화면이 꺼짐·받아쓰기가 답하지 않음: 받은 말까지 보내고 끝. */
    fun finish(why: VoiceRules.Off): Next {
        if (over) return Next.Over
        segment(null)
        over = true
        say(VoiceRules.offMessage(n, why))
        return Next.Over
    }

    /** 알리지 않고 끝(웹 화면이 사라짐·새 듣기가 시작됨). */
    fun drop() { over = true }

    private fun again(fresh: Boolean, slow: Boolean = false): Next {
        val fast = !heard && (slow || now() - began < QUICK_MS)
        quick = if (fast) quick + 1 else 0
        if (quick >= QUICK_TRIES) return finish(VoiceRules.Off.ERROR)
        return Next.Again(if (fast || slow) QUICK_WAIT_MS else 0L, fresh)
    }

    companion object {
        const val QUICK_MS = 1000L
        const val QUICK_TRIES = 4
        const val QUICK_WAIT_MS = 300L

        // android.speech.SpeechRecognizer의 오류 번호(값만 옮김).
        const val NETWORK_TIMEOUT = 1
        const val NETWORK = 2
        const val SERVER = 4
        const val CLIENT = 5
        const val SPEECH_TIMEOUT = 6
        const val NO_MATCH = 7
        const val BUSY = 8
        const val PERMISSION = 9
        const val SERVER_GONE = 11
        const val LANGUAGE_NO = 12
        const val LANGUAGE_NOT_READY = 13
    }
}
