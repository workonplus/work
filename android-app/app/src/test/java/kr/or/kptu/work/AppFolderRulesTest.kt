package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 앱 사진첩 폴더 이름: 이미 있는 앱 폴더('노조+'·'WORK ON+')는 그대로, 없을 때만 새 이름 '복둥닷컴'(요청 #5424). */
class AppFolderRulesTest {
    @Test
    fun existingFolderIsAlwaysKept() {
        for (name in listOf("노조+", "WORK ON+", "복둥닷컴")) for (nojo in listOf(true, false, null)) {
            assertEquals(name, AppFolderRules.pick(existing = name, nojoWords = nojo))
        }
        // 이미 있는 폴더를 고르는 차례: 가장 옛 이름부터.
        assertEquals(listOf("노조+", "WORK ON+", "복둥닷컴"), AppFolderRules.KNOWN)
    }

    @Test
    fun newNameOnlyWhenNoAppFolderYet() {
        for (nojo in listOf(true, false, null)) assertEquals("복둥닷컴", AppFolderRules.pick(existing = null, nojoWords = nojo))
        // 앱 폴더가 아닌 이름은 고르지 않는다.
        assertEquals("복둥닷컴", AppFolderRules.pick(existing = "Camera", nojoWords = null))
    }

    @Test
    fun resolveMapsOnlyAppFolders() {
        assertEquals("Pictures/WORK ON+/", AppFolderRules.resolve(null, "WORK ON+"))
        assertEquals("Pictures/노조+/", AppFolderRules.resolve(null, "노조+"))
        // 웹이 원래 폴더를 모를 때 보내는 기본값·폰이 바꿔 넣는 기본값은 이 사람의 앱 폴더로.
        assertEquals("Pictures/WORK ON+/", AppFolderRules.resolve(PhotoEditRules.SAVE_DIR, "WORK ON+"))
        assertEquals("Movies/WORK ON+/", AppFolderRules.resolve(PhotoEditRules.restoreDir("Download/", true), "WORK ON+"))
        assertEquals("Pictures/노조+/", AppFolderRules.resolve("Pictures/WORK ON+/", "노조+"))
        // 원래 폴더는 그대로.
        assertEquals("DCIM/Camera/", AppFolderRules.resolve("DCIM/Camera/", "WORK ON+"))
        assertEquals("Pictures/노조+ 사진/", AppFolderRules.resolve("Pictures/노조+ 사진/", "WORK ON+"))
        // 요청 #5424: 새 이름도 앱 폴더이고, 옛 판이 보내는 기본값은 이 사람의 앱 폴더(어느 이름이든)로 간다.
        assertEquals("Pictures/복둥닷컴/", AppFolderRules.resolve(null, "복둥닷컴"))
        assertEquals("Pictures/복둥닷컴/", AppFolderRules.resolve(PhotoEditRules.SAVE_DIR, "복둥닷컴"))
        assertEquals("Movies/WORK ON+/", AppFolderRules.resolve("Movies/복둥닷컴/", "WORK ON+"))
        assertEquals("Pictures/복둥닷컴 사진/", AppFolderRules.resolve("Pictures/복둥닷컴 사진/", "WORK ON+"))
        for (name in AppFolderRules.KNOWN) { assertTrue(AppFolderRules.isAppDir("Pictures/$name/")); assertTrue(AppFolderRules.isAppDir("Movies/$name/")) }
        assertTrue(AppFolderRules.isAppDir("Movies/노조+/"))
        assertFalse(AppFolderRules.isAppDir("Pictures/"))
    }

    @Test
    fun nojoWordsFromServerFeatureList() {
        assertEquals(true, AppFolderRules.nojoWordsOf(200, listOf("calls", "nojo_words")))
        assertEquals(false, AppFolderRules.nojoWordsOf(200, listOf("calls")))
        assertEquals(false, AppFolderRules.nojoWordsOf(200, emptyList<String>()))
        assertNull(AppFolderRules.nojoWordsOf(500, listOf("nojo_words")))
        assertNull(AppFolderRules.nojoWordsOf(200, mapOf("nojo_words" to true)))
        assertNull(AppFolderRules.nojoWordsOf(200, null))
    }

    @Test
    fun savesGoThroughTheRuleNotAFixedFolder() {
        val src = File("src/main/java/kr/or/kptu/work")
        val media = File(src, "PhoneMedia.kt").readText()
        assertTrue(media.contains("AppFolderRules.resolve(begin.dir, AppFolders.home(context))"))
        val camera = File(src, "ActionWidgets.kt").readText()
        assertTrue(camera.contains("Environment.DIRECTORY_PICTURES + \"/\" + AppFolders.home(this@PhotoPickActivity)"))
        assertFalse(camera.contains("\"/노조+\""))
        // 폴더를 옮기거나 이름을 바꾸는 코드는 없다(읽기·새로 넣기만).
        val folders = File(src, "AppFolders.kt").readText()
        assertFalse(folders.contains(".update(") || folders.contains(".delete(") || folders.contains("renameTo"))
    }
}
