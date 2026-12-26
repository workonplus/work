package kr.or.kptu.work

import java.util.Base64
import kr.or.kptu.work.PhotoTextRules.Message
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** PHOTO-더하기 ⑤ 사진 속 글자 꺼내기(요청 #4180 ①-5): 다리 말·그림 크기·글 다듬기·답 모양. 글은 모두 가짜. */
class PhotoTextTest {
    @Test
    fun messages() {
        assertEquals(Message.Id(3, 123), PhotoTextRules.message("photos:text:3:id:123"))
        val d = PhotoTextRules.message("photos:text:4:data:AAEC") as Message.Data
        assertEquals(4, d.n)
        assertEquals(listOf<Byte>(0, 1, 2), PhotoTextRules.bytes(d.base64)!!.toList())
        assertEquals(Message.Bad(5, "none"), PhotoTextRules.message("photos:text:5:id:12a"))
        assertEquals(Message.Bad(5, "none"), PhotoTextRules.message("photos:text:5:id:1234567890123456789"))
        assertEquals(Message.Bad(5, "failed"), PhotoTextRules.message("photos:text:5:data:"))
        assertEquals(Message.Bad(5, "failed"), PhotoTextRules.message("photos:text:5:file:///sdcard/a.jpg"))
        assertEquals(Message.Bad(0, "failed"), PhotoTextRules.message("photos:text:x:id:1"))
        assertEquals(Message.Bad(0, "failed"), PhotoTextRules.message("photos:text:"))
        assertNull(PhotoTextRules.message("photos:hello"))
        assertNull(PhotoTextRules.message(null))
        // 다른 사진 다리 말과 겹치지 않는다.
        assertNull(PhoneMediaRules.message("photos:text:3:id:123"))
        assertNull(PhotoEditRules.message("photos:text:3:id:123"))
        assertNull(PhotoPickRules.message("photos:text:3:id:123"))
        assertNull(PhotoMetaRules.message("photos:text:3:id:123"))
    }

    @Test
    fun dataHasALimit() {
        val max = (PhotoTextRules.BYTES_MAX + 2) / 3 * 4
        assertTrue(PhotoTextRules.message("photos:text:1:data:" + "A".repeat(max)) is Message.Data)
        assertEquals(Message.Bad(1, "big"), PhotoTextRules.message("photos:text:1:data:" + "A".repeat(max + 1)))
        assertNull(PhotoTextRules.bytes("***"))
        assertNull(PhotoTextRules.bytes(Base64.getEncoder().encodeToString(ByteArray(PhotoTextRules.BYTES_MAX + 1))))
    }

    @Test
    fun picturesShrinkButNeverGrow() {
        assertEquals(1200 to 800, PhotoTextRules.fit(1200, 800))
        assertEquals(3200 to 2400, PhotoTextRules.fit(8000, 6000))
        assertEquals(2400 to 3200, PhotoTextRules.fit(9000, 12000))
        assertEquals(3200 to 1, PhotoTextRules.fit(100_000, 10))
    }

    @Test
    fun textKeepsLinesAndDropsNoise() {
        assertEquals("가짜 안내문\n둘째 줄\n\n셋째", PhotoTextRules.clean("\n가짜 안내문  \r\n둘째 줄\n\n\n\n셋째\u0007\n\n"))
        assertEquals("", PhotoTextRules.clean(" \n \n"))
        assertEquals(PhotoTextRules.TEXT_MAX, PhotoTextRules.clean("가".repeat(PhotoTextRules.TEXT_MAX + 5)).length)
        val emoji = PhotoTextRules.clean("가".repeat(PhotoTextRules.TEXT_MAX - 1) + "\uD83D\uDE00")
        assertFalse(Character.isHighSurrogate(emoji.last()))
    }

    @Test
    fun answers() {
        assertEquals("photos:textdone:{\"n\":7,\"ok\":true,\"text\":\"\\\"가짜\\\"\\u000a글\",\"error\":\"\"}", PhotoTextRules.doneMessage(7, true, "\"가짜\"\n글"))
        assertEquals("photos:textdone:{\"n\":7,\"ok\":false,\"text\":\"\",\"error\":\"none\"}", PhotoTextRules.doneMessage(7, false, "새면 안 되는 글", "none"))
        // 웹이 읽는 해석기로도 같은 글이 나온다.
        val o = MiniJson.obj(MiniJson.parse(PhotoTextRules.doneMessage(1, true, "가\t나\n다").removePrefix("photos:textdone:")))!!
        assertEquals("가\t나\n다", o["text"])
    }

    /** 이 기능을 아는 판만 text를 알린다(웹은 이 표시가 없으면 메뉴 줄을 그리지 않는다). */
    @Test
    fun stateTellsTheWeb() {
        val key = "k".repeat(32)
        assertTrue(PhoneMediaRules.stateMessage(PhoneMediaRules.Access.FULL, key, 34, text = true).endsWith("\"pick\":true,\"text\":true}"))
        assertFalse(PhoneMediaRules.stateMessage(PhoneMediaRules.Access.FULL, key, 34).contains("\"text\""))
        assertFalse(PhoneMediaRules.OFF_MESSAGE.contains("text"))
    }

    /** 사진도 글도 폰 밖·로그·저장으로 나가는 길이 없다. 플레이 판은 빈 판. */
    @Test
    fun nothingLeavesThePhone() {
        val root = java.io.File("src").takeIf { it.isDirectory } ?: java.io.File("app/src")
        fun src(p: String) = java.io.File(root, p).readText()
        val github = src("github/java/kr/or/kptu/work/PhotoText.kt")
        for (bad in listOf("http", "Log.", "WidgetAuth", "SharedPreferences", "openFileOutput", "File(")) assertFalse(bad, github.contains(bad))
        assertFalse(src("play/java/kr/or/kptu/work/PhotoText.kt").contains("mlkit"))
        assertTrue(src("play/java/kr/or/kptu/work/PhotoText.kt").contains("AVAILABLE = false"))
    }
}
