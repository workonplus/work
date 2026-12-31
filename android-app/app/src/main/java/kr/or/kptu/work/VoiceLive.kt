package kr.or.kptu.work

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts

/**
 * REC-말로남기기 '직접 끌 때까지 듣기'(요청 #5457, 설계 docs/design/voice-day-record.md 11절): 앱 안에서 안드로이드 받아쓰기로 이어 듣는다.
 * - 듣기는 늘 웹2 '말로 남기기' 창이 'voice:listen:2:<번호>'로 시작한다 — 그 창에 '듣는 중… [그만]'이 보이는 동안만 듣는다.
 *   위젯·바로가기로 왔으면 창을 열어 달라고(voice:open) 하고 기다린다. 웹이 옛 판이거나 너무 늦으면 지금처럼 시스템 받아쓰기 창을 쓴다.
 * - 녹음하지 않는다: 소리는 안드로이드 받아쓰기가 듣고 이 앱은 글만 받는다. 소리를 파일로 만들거나 저장하거나 보내지 않는다. 뒤에서 듣는 서비스가 없다.
 * - 앱이 뒤로 가거나 화면이 꺼지면(onAway) 멈춘다. 듣는 동안만 화면이 저절로 꺼지지 않게 한다.
 * - 마이크 권한은 [말]을 처음 누를 때만 묻는다. 거절하면 시스템 받아쓰기 창으로 받아 같은 창에 넣는다.
 * - 다시 시작할 때 나는 알림음은 다시 시작하는 횟수를 줄여(나눠 듣기·긴 조용함·기기 안 받아쓰기) 줄인다. 폰의 소리 크기는 건드리지 않는다.
 * 흐름 규칙은 VoiceFlow(JVM 시험), 글 모양은 VoiceRules. 화면에 걸친 일은 모두 메인 스레드에서 한다.
 */
class VoiceLive(
    private val activity: ComponentActivity,
    private val screen: () -> View?,
    /** 웹2 화면(허용 주소)에 글을 보낸다. 다리가 없으면 false. */
    private val say: (String) -> Boolean,
    /** 시스템 받아쓰기 창을 연다(결과는 fromSystem으로 돌아온다). fromWidget: 위젯·바로가기로 왔음. */
    private val system: (fromWidget: Boolean) -> Unit,
) {
    private val ui = Handler(Looper.getMainLooper())
    private var flow: VoiceFlow? = null
    private var ear: SpeechRecognizer? = null
    private var earOnDevice = false
    private var listening = false
    /** 기기 안 받아쓰기가 이 폰에서 안 됐다(한국어 없음 등). 앱이 떠 있는 동안 다시 시도하지 않는다. */
    private var skipOnDevice = false
    /** 권한을 묻는 중인 듣기 번호. */
    private var asking: Int? = null
    /** 시스템 창이 대신 받고 있는 듣기 번호. */
    private var systemFor: Int? = null
    /** 지금 웹2 화면이 2판을 안다. */
    private var webKnows = false
    /** 위젯으로 왔고 웹2 화면이 준비되기를 기다린다. */
    private var opening = false
    /** 마이크를 쓰거나 쓰려고 묻는 중(WebMic이 이때는 웹에 마이크를 빌려 주지 않는다). */
    val busy: Boolean get() = flow != null || asking != null || systemFor != null
    private val openLate = Runnable { if (opening) { opening = false; system(true) } }
    private val stopLate = Runnable { flow?.let { it.finish(VoiceRules.Off.STOP); quiet() } }
    private val readyLate = Runnable { flow?.let { act(if (earOnDevice) VoiceFlow.Next.Swap else it.finish(VoiceRules.Off.ERROR)) } }
    private val startNext = Runnable { begin() }

    private val micAsk = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val n = asking ?: return@registerForActivityResult
        asking = null
        if (granted) start(n) else bySystem(n)
    }

    /** 위젯·바로가기 [말]. 웹2 창이 듣기를 시작하게 한다. */
    fun openFromWidget() {
        if (webKnows && say(VoiceRules.OPEN)) return
        opening = true
        ui.removeCallbacks(openLate)
        ui.postDelayed(openLate, OPEN_WAIT_MS)
    }

    /** 웹2 화면이 다리를 붙였다(write:hello). 위젯으로 와서 기다리던 중이었으면 여기서 이어 간다. */
    fun onWebReady() {
        if (!opening) return
        opening = false
        ui.removeCallbacks(openLate)
        if (!(webKnows && say(VoiceRules.OPEN))) system(true)
    }

    /** 웹이 보낸 2판 글이면 처리하고 true. */
    fun onMessage(data: String): Boolean {
        if (data == VoiceRules.HELLO_LIVE) { webKnows = true; return true }
        VoiceRules.listenNumber(data)?.let { n -> listen(n); return true }
        VoiceRules.stopNumber(data)?.let { n -> stop(n); return true }
        return false
    }

    /** 시스템 받아쓰기 창 결과(VoiceRules.resultMessage 또는 NONE)가 이어 듣기를 대신한 것이면 웹에 보내고 true. */
    fun fromSystem(message: String?): Boolean {
        val n = systemFor ?: return false
        systemFor = null
        VoiceRules.fromSystem(n, message).forEach { say(it) }
        return true
    }

    /** 앱이 뒤로 가거나 화면이 꺼짐(onPause). */
    fun onAway() { flow?.let { it.finish(VoiceRules.Off.AWAY); quiet() } }

    /** 웹2 화면을 새로 열기 시작함: 받을 창이 없다. */
    fun onPageGone() {
        webKnows = false
        asking = null
        systemFor = null
        flow?.drop()
        quiet()
    }

    fun close() {
        opening = false
        ui.removeCallbacks(openLate)
        onPageGone()
    }

    private fun listen(n: Int) {
        flow?.drop()
        quiet()
        val granted = activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        when {
            !hasEar() -> bySystem(n)
            granted -> start(n)
            // 한 번 거절한 사람에게 다시 묻지 않는다.
            activity.shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO) -> bySystem(n)
            else -> try {
                asking = n
                micAsk.launch(Manifest.permission.RECORD_AUDIO)
            } catch (_: Exception) {
                asking = null
                bySystem(n)
            }
        }
    }

    private fun bySystem(n: Int) {
        systemFor = n
        system(false)
    }

    private fun stop(n: Int) {
        if (asking == n) asking = null
        val f = flow ?: return
        if (!f.isFor(n)) return
        ui.removeCallbacks(startNext)
        ui.removeCallbacks(readyLate)
        if (f.stop(listening) == VoiceFlow.Next.Over) { quiet(); return }
        ui.removeCallbacks(stopLate)
        ui.postDelayed(stopLate, STOP_WAIT_MS)
        try { ear?.stopListening() } catch (_: Exception) { stopLate.run() }
    }

    private fun start(n: Int) {
        // 보낼 화면이 없으면 듣지 않는다(보이지 않는 채로 듣지 않게).
        flow = VoiceFlow(n, { if (!say(it)) ui.post { flow?.drop(); quiet() } }, SystemClock::elapsedRealtime)
        screen()?.keepScreenOn = true
        begin()
    }

    private fun onDeviceReady(): Boolean = !skipOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
        try { SpeechRecognizer.isOnDeviceRecognitionAvailable(activity) } catch (_: Exception) { false }

    private fun hasEar(): Boolean = onDeviceReady() || try { SpeechRecognizer.isRecognitionAvailable(activity) } catch (_: Exception) { false }

    /** 받아쓰기 한 번을 시작한다. 조용해서 끝나면 act(Again)이 다시 부른다. */
    private fun begin() {
        val f = flow ?: return
        if (f.over) return
        try {
            val e = ear ?: run {
                earOnDevice = onDeviceReady()
                val made = if (earOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
                    else SpeechRecognizer.createSpeechRecognizer(activity)
                made.setRecognitionListener(Ear(made))
                ear = made
                made
            }
            f.begin()
            listening = true
            ui.removeCallbacks(readyLate)
            ui.postDelayed(readyLate, READY_WAIT_MS)
            e.startListening(ask())
        } catch (_: SecurityException) {
            act(f.finish(VoiceRules.Off.DENY))
        } catch (_: Exception) {
            act(if (earOnDevice) VoiceFlow.Next.Swap else f.finish(VoiceRules.Off.ERROR))
        }
    }

    private fun ask(): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, VoiceRules.LANGUAGE)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        // 조용함 시간은 기기가 무시할 수 있다. 되면 다시 시작하는 횟수(알림음)가 줄 뿐, 이어 듣기는 이 값에 기대지 않는다.
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, SILENCE_MS)
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, SILENCE_MS)
        .apply {
            // 나눠 듣기(안드로이드 13+): 받치는 기기는 끝나지 않고 토막마다 결과를 준다. 안 받치면 한 번 결과로 끝나 이어 듣기가 맡는다.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
                putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS)
        }

    private fun act(next: VoiceFlow.Next) {
        when (next) {
            is VoiceFlow.Next.Again -> {
                if (next.fresh) dropEar()
                ui.removeCallbacks(startNext)
                ui.postDelayed(startNext, next.afterMs)
            }
            VoiceFlow.Next.Swap -> { skipOnDevice = true; dropEar(); ui.removeCallbacks(startNext); ui.post(startNext) }
            VoiceFlow.Next.Over -> quiet()
            VoiceFlow.Next.Wait -> Unit
        }
    }

    private fun dropEar() {
        val old = ear ?: return
        ear = null
        listening = false
        ui.removeCallbacks(readyLate)
        try { old.cancel() } catch (_: Exception) { }
        try { old.destroy() } catch (_: Exception) { }
    }

    /** 듣기를 모두 끈다(마이크를 놓는다). */
    private fun quiet() {
        flow = null
        ui.removeCallbacks(startNext)
        ui.removeCallbacks(stopLate)
        dropEar()
        screen()?.keepScreenOn = false
    }

    /** 지금 쓰는 받아쓰기의 소식만 받는다(버린 받아쓰기의 늦은 소식은 넘긴다). */
    private inner class Ear(private val mine: SpeechRecognizer) : RecognitionListener {
        private fun live(): VoiceFlow? = if (ear === mine) flow else null
        private fun text(results: Bundle?): String = VoiceRules.pick(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION))
        override fun onReadyForSpeech(params: Bundle?) { val f = live() ?: return; ui.removeCallbacks(readyLate); f.ready() }
        override fun onPartialResults(results: Bundle?) { live()?.partial(text(results)) }
        override fun onSegmentResults(results: Bundle) { live()?.segment(text(results)) }
        override fun onEndOfSegmentedSession() { val f = live() ?: return; over(); act(f.ended()) }
        override fun onResults(results: Bundle?) { val f = live() ?: return; over(); act(f.ended(text(results))) }
        override fun onError(error: Int) { val f = live() ?: return; over(); act(f.failed(error, earOnDevice)) }
        private fun over() { listening = false; ui.removeCallbacks(readyLate) }
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit
    }

    private companion object {
        /** 위젯으로 왔을 때 웹2 화면이 준비되기를 기다리는 상한. 넘으면 시스템 받아쓰기 창. */
        const val OPEN_WAIT_MS = 8_000L
        /** 마이크가 열리기를 기다리는 상한. */
        const val READY_WAIT_MS = 5_000L
        /** [그만] 뒤 마지막 말을 기다리는 상한(웹은 5초까지 기다린다). */
        const val STOP_WAIT_MS = 1_800L
        const val SILENCE_MS = 600_000
    }
}
