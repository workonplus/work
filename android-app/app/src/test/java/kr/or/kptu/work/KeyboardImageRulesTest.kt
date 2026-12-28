package kr.or.kptu.work

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream

// 요청 3639 ①: 키보드 클립보드 사진 받기 규칙(안드로이드 없이). 합성 바이트만.
class KeyboardImageRulesTest {
    @Test
    fun picksOnlyPictureKindsTheEditorTakes() {
        assertEquals("image/png", KeyboardImageRules.pick(listOf("image/png")))
        assertEquals("image/jpeg", KeyboardImageRules.pick(listOf("text/plain", "IMAGE/JPEG")))
        assertEquals("image/jpeg", KeyboardImageRules.pick(listOf("image/jpg")))
        assertEquals("image/gif", KeyboardImageRules.pick(listOf("image/gif", "image/png")))
        assertNull(KeyboardImageRules.pick(listOf("video/mp4", "text/plain")))
        assertNull(KeyboardImageRules.pick(emptyList()))
        assertNull(KeyboardImageRules.pick(null))
        assertTrue("image/webp" in KeyboardImageRules.MIME_TYPES)
    }

    @Test
    fun fileNameFollowsTheKind() {
        assertEquals("keyboard-5.jpg", KeyboardImageRules.fileName("image/jpeg", 5))
        assertEquals("keyboard-5.png", KeyboardImageRules.fileName("image/png", 5))
        assertEquals("keyboard-5.webp", KeyboardImageRules.fileName("image/webp", 5))
    }

    @Test
    fun readsUpToTheCapAndRefusesBigger() {
        val bytes = ByteArray(200_000) { (it % 251).toByte() }
        assertArrayEquals(bytes, KeyboardImageRules.readCapped(ByteArrayInputStream(bytes), 200_000))
        assertNull(KeyboardImageRules.readCapped(ByteArrayInputStream(bytes), 199_999))
        assertEquals(20 * 1024 * 1024, KeyboardImageRules.MAX_BYTES)
    }

    @Test
    fun scriptPastesOneFileIntoTheFocusedTextOnly() {
        val js = KeyboardImageRules.script(byteArrayOf(1, 2, 3), "image/png", "keyboard-1.png")
        assertTrue(js.contains("closest('[contenteditable=\"true\"]')"))
        assertTrue(js.contains("return 'none'"))
        assertTrue(js.contains("atob('AQID')"))
        assertTrue(js.contains("new File([u],'keyboard-1.png',{type:'image/png'})"))
        assertTrue(js.contains("new ClipboardEvent('paste'"))
        // 이름·종류에 따옴표·괄호 같은 글자가 와도 글 밖으로 나가지 않는다.
        val odd = KeyboardImageRules.script(byteArrayOf(1), "image/png');alert(1);('", "a'b\"c.png")
        assertFalse(odd.contains("alert(1);"))
        assertFalse(odd.contains("a'b"))
    }

    // 키보드 그림은 입력 스레드에서 온다: 화면 스레드로 넘기기 전에 webView를 만지면 앱이 꺼진다(사진 붙이기 때 앱 종료).
    @Test
    fun neverTouchesTheWebViewBeforeTheMainThread() {
        val src = java.io.File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        val body = src.substringAfter("private fun takeKeyboardImage(").substringBefore("private fun setUpWebView()")
        val before = body.substringBefore("runOnUiThread {")
        assertTrue(before.length < body.length)
        assertFalse(before.contains("webView"))
        val take = body.substringBefore("private fun pasteKeyboardImage(")
        val reading = take.substringAfter(" Thread {\n").substringBefore("runOnUiThread { pasteKeyboardImage(")
        assertTrue(reading.contains("readCapped"))
        assertFalse(reading.contains("webView"))
    }
}
