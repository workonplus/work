package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** REC-말로남기기(요청 #4213): 받아쓰기 창 결과 → 웹2 다리 글. 앱은 녹음하지 않는다(마이크 권한 없음). */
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
    fun noMicrophonePermissionAndNoRecording() {
        // 2026-12-09 '녹음은 앱 밖에서만' 그대로: 마이크 권한·녹음 코드 없이 시스템 받아쓰기 창만 부른다.
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertFalse(manifest.contains("RECORD_AUDIO"))
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertTrue(main.contains("RecognizerIntent.ACTION_RECOGNIZE_SPEECH"))
        for (bad in listOf("MediaRecorder", "AudioRecord", "SpeechRecognizer.createSpeechRecognizer", "RECORD_AUDIO")) {
            assertFalse(bad, main.contains(bad))
            assertFalse(bad, File("src/main/java/kr/or/kptu/work/VoiceRules.kt").readText().contains(bad))
        }
        // 다리 이름은 앱이 받는 두 가지(listen·done)뿐, 웹2 허용 화면의 다리(KPTUAppShell)로만 받는다.
        assertTrue(main.contains("else if (data.startsWith(\"voice:\")) onVoiceMessage(data, reply)"))
    }

    @Test
    fun shortcutAndWidgetOpenMainWithVoiceAction() {
        assertEquals("kr.or.kptu.work.action.WIDGET_VOICE", WidgetActions.ACTION_VOICE)
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertTrue(main.contains("setAction(WidgetActions.ACTION_VOICE)"))
        assertTrue(main.contains("ShortcutManagerCompat.setDynamicShortcuts"))
        assertEquals(" KPTUVoice/1", VoiceRules.UA)
        // HLTH-걷기(요청 4321번): 걷기 다리 표시가 받아쓰기 표시 다음에(github 판만), 아이콘 바꾸기 표시(BRAND-복둥닷컴)가 판 표시 앞에 들어간다.
        assertTrue(main.contains("\${VoiceRules.UA}\${if (BuildConfig.HEALTH) HealthRules.UA else \"\"}\${AppIconRules.UA}\${BuildConfig.UA_MARK}"))
    }
}
