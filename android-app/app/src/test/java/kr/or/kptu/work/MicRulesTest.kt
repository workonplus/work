package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 공부 › 영어 말하기에 마이크를 빌려 주는 조건: 우리 주소 하나 · 소리 하나 · 앞에 떠 있음 · 직접 받는 판. */
class MicRulesTest {
    private val page = ShellRules.HOME + "?view=study&st=speak"
    private val video = "android.webkit.resource.VIDEO_CAPTURE"

    private fun decide(
        on: Boolean = true, origin: String? = "https://bokdoong.com/", resources: List<String>? = listOf(MicRules.AUDIO), page: String? = this.page,
        front: Boolean = true, granted: Boolean = true, busy: Boolean = false, waiting: Boolean = false,
    ) = MicRules.decide(on, origin, resources, page, front, granted, busy, waiting)

    @Test
    fun ourPageAskingForSoundOnlyInFrontGetsIt() {
        assertEquals(MicRules.Answer.GRANT, decide())
        assertEquals(MicRules.Answer.ASK, decide(granted = false))
    }

    @Test
    fun originIsComparedExactly() {
        for (ok in listOf("https://bokdoong.com", "https://bokdoong.com/", "https://bokdoong.com:443/")) assertTrue(ok, MicRules.isOurOrigin(ok))
        for (bad in listOf(
            null, "", "null", "http://bokdoong.com/", "https://bokdoong.com.evil.example/", "https://evil.example/https://bokdoong.com/", "https://bokdoong.com@evil.example/",
            "https://user@bokdoong.com/", "https://evilbokdoong.com/", "https://www.bokdoong.com/", "https://work.bokdoong.com/", "https://workonplus.com/", "https://bokdoong.com:8443/",
            "https://bokdoong.com/work/", "https://bokdoong.com/?x", "https://www.youtube-nocookie.com/", "file:///", "about:blank",
        )) {
            assertFalse("$bad", MicRules.isOurOrigin(bad))
            for (granted in listOf(true, false)) assertEquals("$bad", MicRules.Answer.DENY, decide(origin = bad, granted = granted))
        }
    }

    @Test
    fun cameraAndMixedRequestsAreRefused() {
        for (bad in listOf(null, emptyList(), listOf(video), listOf(MicRules.AUDIO, video), listOf(video, MicRules.AUDIO), listOf(MicRules.AUDIO, MicRules.AUDIO),
            listOf("android.webkit.resource.MIDI_SYSEX"), listOf("android.webkit.resource.PROTECTED_MEDIA_ID"))) {
            for (granted in listOf(true, false)) assertEquals("$bad", MicRules.Answer.DENY, decide(resources = bad, granted = granted))
        }
    }

    @Test
    fun backgroundOtherPagesBusyAndPlayFlavorAreRefused() {
        for (granted in listOf(true, false)) {
            assertEquals(MicRules.Answer.DENY, decide(on = false, granted = granted))
            assertEquals(MicRules.Answer.DENY, decide(front = false, granted = granted))
            assertEquals(MicRules.Answer.DENY, decide(busy = true, granted = granted))
            assertEquals(MicRules.Answer.DENY, decide(waiting = true, granted = granted))
            // 맨 위 화면이 앱 화면이 아니면(공유 페이지·옛 주소·로그인 화면) 출처가 같아도 거절한다.
            for (bad in listOf(null, "about:blank", "https://bokdoong.com/work/share/x", "https://workonplus.com/work/app/", "https://bokdoong.com/work/app/login/"))
                assertEquals("$bad", MicRules.Answer.DENY, decide(page = bad, granted = granted))
        }
    }

    @Test
    fun stateTellsTheWebWhy() {
        assertEquals("mic:state:on", MicRules.stateMessage(granted = true, blocked = false, busy = false))
        assertEquals("mic:state:ask", MicRules.stateMessage(granted = false, blocked = false, busy = false))
        assertEquals("mic:state:blocked", MicRules.stateMessage(granted = false, blocked = true, busy = false))
        assertEquals("mic:state:busy", MicRules.stateMessage(granted = true, blocked = false, busy = true))
    }

    @Test
    fun oneFileGrantsAndItLetsGoWhenTheAppLeaves() {
        val dir = File("src/main/java/kr/or/kptu/work")
        val granting = dir.walkTopDown().filter { it.extension == "kt" && it.readText().contains(".grant(") }.map { it.name }.toList()
        assertEquals(listOf("WebMic.kt"), granting)
        val mic = File(dir, "WebMic.kt").readText()
        assertEquals(1, Regex("""\.grant\(""").findAll(mic).count())
        assertTrue(mic.contains("request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))"))
        assertTrue(mic.contains("on = BuildConfig.WEB_MIC"))
        // 뒤에서 쓰는 서비스·폰 소리 크기 바꾸기·기록 남기기가 없다.
        for (bad in listOf(": Service", "startForeground", "setStreamVolume", "adjustStreamVolume", "Log.", "SharedPreferences", "java.io")) assertFalse(bad, mic.contains(bad))
        val main = File(dir, "MainActivity.kt").readText()
        assertTrue(main.contains("override fun onPermissionRequest(request: PermissionRequest) = webMic.onRequest(request)"))
        assertTrue(main.contains("override fun onPermissionRequestCanceled(request: PermissionRequest) = webMic.onCanceled(request)"))
        assertTrue(Regex("""override fun onPause\(\) \{\s+resumed = false\s+voiceLive\.onAway\(\)\s+webMic\.onAway\(\)""").containsMatchIn(main))
        assertTrue(Regex("""override fun onStop\(\) \{\s+super\.onStop\(\)\s+webMic\.onStop\(\)""").containsMatchIn(main))
        assertTrue(Regex("""voiceLive\.onPageGone\(\)\s+webMic\.onPageGone\(\)""").containsMatchIn(main))
        assertTrue(Regex("""voiceLive\.close\(\)\s+webMic\.onPageGone\(\)""").containsMatchIn(main))
        assertTrue(main.contains("if (sourceOrigin.toString() == MicRules.ORIGIN) webMic.onMessage(data, reply)"))
        assertTrue(main.contains("if (VoiceRules.listenNumber(data) != null) webMic.onAway()"))
    }
}
