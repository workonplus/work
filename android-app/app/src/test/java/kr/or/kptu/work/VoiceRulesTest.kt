package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** REC-말로남기기(요청 #4213): 받아쓰기 창 결과 → 웹2 다리 글, 이어 듣기(요청 #5457) 다리 글. 앱은 녹음하지 않는다(마이크 권한은 받아쓰기와 영어 말하기에만). */
class VoiceRulesTest {
    @Test
    fun cancelSendsNothingAndTextIsJson() {
        assertNull(VoiceRules.resultMessage(VoiceRules.RESULT_CANCELED, listOf("안녕")))
        assertEquals("voice:text:\"오늘 회의 끝\"", VoiceRules.resultMessage(VoiceRules.RESULT_OK, listOf("  오늘 회의 끝 ")))
        // 따옴표·꺾쇠·줄바꿈은 JSON 문자열 안에서만(다리 글 모양이 깨지지 않음).
        assertEquals("voice:text:\"a\\\"b\\u003cc\\u000ad\"", VoiceRules.resultMessage(VoiceRules.RESULT_OK, listOf("a\"b<c\nd")))
    }

    @Test
    fun emptyOrErrorIsMiss() {
        assertEquals(VoiceRules.MISS, VoiceRules.resultMessage(VoiceRules.RESULT_OK, null))
        assertEquals(VoiceRules.MISS, VoiceRules.resultMessage(VoiceRules.RESULT_OK, listOf("   ", null)))
        for (code in 1..5) assertEquals(VoiceRules.MISS, VoiceRules.resultMessage(code, listOf("무시")))
        // 첫 결과가 비면 다음 결과.
        assertEquals("voice:text:\"둘째\"", VoiceRules.resultMessage(VoiceRules.RESULT_OK, listOf("", "둘째")))
    }

    @Test
    fun cleanCutsControlsAndLength() {
        assertEquals("a b\nc", VoiceRules.clean("a\u0007b\r\nc"))
        val long = "가".repeat(VoiceRules.MAX + 10)
        assertEquals(VoiceRules.MAX, VoiceRules.clean(long).length)
        assertEquals("", VoiceRules.clean(null))
    }

    @Test
    fun onlyOwnMessagesGoOut() {
        assertTrue(VoiceRules.isOutgoing(VoiceRules.MISS))
        assertTrue(VoiceRules.isOutgoing(VoiceRules.NONE))
        assertTrue(VoiceRules.isOutgoing("voice:text:\"x\""))
        assertFalse(VoiceRules.isOutgoing("voice:listen"))
        assertFalse(VoiceRules.isOutgoing(null))
    }

    @Test
    fun microphoneIsOnlyForDictationAndSpeakingPracticeAndTheAppRecordsNothing() {
        // 2026-12-09 '녹음은 앱 밖에서만'(녹음 파일) 그대로. 2026-12-30(요청 #5457)부터 마이크 권한은 안드로이드 받아쓰기에 쓴다.
        // 하나 더(2026-12-30 사용자 결정 영어 말하기, 2026-12-31 폰 앱에서도): 웹 화면이 문제 하나의 답(1분 안쪽)을 말할 때 빌려 준다(WebMic, 조건은 MicRulesTest).
        // 권한을 다루는 코드는 이 두 파일뿐이고, 앱 코드 어디에도 소리를 받거나 파일로 만드는 부품·마이크 서비스가 없다.
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertEquals(1, Regex("RECORD_AUDIO").findAll(manifest).count())
        for (bad in listOf("FOREGROUND_SERVICE_MICROPHONE", "foregroundServiceType=\"microphone", "CAPTURE_AUDIO")) assertFalse(bad, manifest.contains(bad))
        val code = listOf("src/main/java", "src/github/java", "src/play/java").map(::File).filter(File::exists)
            .flatMap { it.walkTopDown().filter { f -> f.extension == "kt" || f.extension == "java" }.toList() }
        assertTrue(code.size > 20)
        for (file in code) {
            val text = file.readText()
            for (bad in listOf("android.media.MediaRecorder", "AudioRecord", "AudioPlaybackCapture", "onAudioFramesCaptured", "EXTRA_AUDIO_SOURCE")) assertFalse("${file.name}: $bad", text.contains(bad))
            if (file.name != "VoiceLive.kt") for (only in listOf("createSpeechRecognizer", "createOnDeviceSpeechRecognizer")) assertFalse("${file.name}: $only", text.contains(only))
            if (file.name !in setOf("VoiceLive.kt", "WebMic.kt")) assertFalse(file.name, text.contains("permission.RECORD_AUDIO"))
        }
        val live = File("src/main/java/kr/or/kptu/work/VoiceLive.kt").readText()
        // 받은 소리(버퍼)를 쓰지 않고, 폰의 소리 크기를 건드리지 않고, 뒤에서 듣는 서비스로 만들지 않는다.
        assertTrue(live.contains("override fun onBufferReceived(buffer: ByteArray?) = Unit"))
        for (bad in listOf("AudioManager", "setStreamVolume", "adjustStreamVolume", ": Service", "startForeground", "Log.", "SharedPreferences", "java.io")) assertFalse(bad, live.contains(bad))
    }

    @Test
    fun listeningStopsWhenAway() {
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertTrue(Regex("""override fun onPause\(\) \{\s+resumed = false\s+voiceLive\.onAway\(\)""").containsMatchIn(main))
        assertTrue(Regex("""override fun onDestroy\(\) \{\s+alive = false\s+voiceLive\.close\(\)""").containsMatchIn(main))
        assertTrue(Regex("""voiceReply = null\s+voiceLive\.onPageGone\(\)""").containsMatchIn(main))
        // 거절한 사람·옛 웹·플레이 판은 시스템 받아쓰기 창 그대로. 다리는 웹2 허용 화면(KPTUAppShell)으로만 받는다.
        assertTrue(main.contains("RecognizerIntent.ACTION_RECOGNIZE_SPEECH"))
        assertTrue(main.contains("else if (data.startsWith(\"voice:\")) onVoiceMessage(data, reply)"))
    }

    @Test
    fun liveMessagesMatchTheDesignTable() {
        assertEquals(3, VoiceRules.listenNumber("voice:listen:2:3"))
        for (bad in listOf("voice:listen", "voice:listen:2:", "voice:listen:2:x", "voice:listen:3:1", "voice:listen:2:1234567890", " voice:listen:2:1")) assertNull(bad, VoiceRules.listenNumber(bad))
        assertEquals(7, VoiceRules.stopNumber("voice:stop:7"))
        assertNull(VoiceRules.stopNumber("voice:stop"))
        assertEquals("voice:on:3", VoiceRules.onMessage(3))
        assertEquals("voice:part:3:\"a\\\"b\\u003cc\"", VoiceRules.partMessage(3, " a\"b<c "))
        assertEquals("voice:final:3:\"끝\"", VoiceRules.finalMessage(3, "끝"))
        assertEquals("voice:off:3:away", VoiceRules.offMessage(3, VoiceRules.Off.AWAY))
        // 시스템 받아쓰기 창으로 받은 결과도 같은 번호로 보낸다.
        assertEquals(listOf("voice:final:4:\"한 말\"", "voice:off:4:stop"), VoiceRules.fromSystem(4, VoiceRules.resultMessage(VoiceRules.RESULT_OK, listOf("한 말"))))
        assertEquals(listOf("voice:off:4:cancel"), VoiceRules.fromSystem(4, null))
        assertEquals(listOf("voice:off:4:miss"), VoiceRules.fromSystem(4, VoiceRules.MISS))
        assertEquals(listOf("voice:off:4:none"), VoiceRules.fromSystem(4, VoiceRules.NONE))
    }

    @Test
    fun shortcutAndWidgetOpenMainWithVoiceAction() {
        assertEquals("kr.or.kptu.work.action.WIDGET_VOICE", WidgetActions.ACTION_VOICE)
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertTrue(main.contains("setAction(WidgetActions.ACTION_VOICE)"))
        assertTrue(main.contains("ShortcutManagerCompat.setDynamicShortcuts"))
        assertEquals(" KPTUVoice/1", VoiceRules.UA)
        assertEquals(" KPTUVoice/2", VoiceRules.UA_LIVE)
        // HLTH-걷기(요청 4321번): 걷기 다리 표시가 받아쓰기 표시 다음에(github 판만), 아이콘 바꾸기 표시(BRAND-복둥닷컴)가 판 표시 앞에 들어간다.
        assertTrue(main.contains("\${if (BuildConfig.VOICE_LIVE) VoiceRules.UA_LIVE else VoiceRules.UA}\${if (BuildConfig.HEALTH) HealthRules.UA else \"\"}\${if (BuildConfig.WEB_MIC) MicRules.UA else \"\"}\${AppIconRules.UA}\${BuildConfig.UA_MARK}"))
    }
}
