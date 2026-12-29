package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** PHONE-폴더휴지통(0.5.35): 이 폰 폴더 [삭제] = 폴더째 앱 휴지통 · 복구 · 영구 삭제(휴지통 안만) · 30일 뒤 비움. */
class PhoneAppTrashTest {
    private val day = PhoneAppTrash.DAY_MS
    private val t0 = 1_764_000_000_000L

    private fun <T> withRoot(block: (File) -> T): T {
        val root = Files.createTempDirectory("apptrash").toFile().canonicalFile
        try {
            return block(root)
        } finally {
            root.deleteRecursively()
        }
    }

    private fun countingMover(): Pair<(File, File) -> Boolean, IntArray> {
        val n = IntArray(1)
        return Pair({ a: File, b: File -> n[0]++; a.renameTo(b) }, n)
    }

    /** 요청 #5424: 휴지통 폴더 이름 — 새로 만들 때는 새 이름, 옛 이름 폴더가 있으면 같은 휴지통으로 이어 쓴다(하나 더 만들지 않음). */
    @Test
    fun trashFolderNameNewAndOld() = withRoot { root ->
        assertEquals(".복둥닷컴 휴지통", PhoneAppTrash.DIR_NAME)
        assertEquals(listOf(".WORK ON+ 휴지통"), PhoneAppTrash.OLD_DIR_NAMES)
        for (n in PhoneAppTrash.OLD_DIR_NAMES + PhoneAppTrash.DIR_NAME) { assertTrue(n.startsWith(".")); assertNull(PhoneFilesRules.segments(n)) }
        // ① 아무것도 없음 → 새 이름으로 만든다.
        assertEquals(PhoneAppTrash.DIR_NAME, PhoneAppTrash.home(root).name)
        assertEquals(PhoneAppTrash.DIR_NAME, PhoneAppTrash.ensure(root).name)
        assertFalse(File(root, ".WORK ON+ 휴지통").exists())
    }

    @Test
    fun oldTrashFolderKeepsItsItemsAndIsRenamedOnce() = withRoot { root ->
        // ② 옛 이름 폴더만 있음(옛 판이 넣은 칸 하나): 목록·복구가 그대로 되고, 다음에 넣을 때 폴더 이름만 바뀐다.
        val old = File(root, ".WORK ON+ 휴지통")
        val id = PhoneAppTrash.newId(t0, "0a1b2c3d")
        File(old, "$id/옛 폴더").mkdirs(); File(old, "$id/옛 폴더/a.txt").writeText("x")
        assertEquals(old.canonicalFile, PhoneAppTrash.home(root))
        assertEquals(listOf("옛 폴더"), PhoneAppTrash.list(root).map { it.name })
        val dir = File(root, "Download/새 폴더").apply { mkdirs() }
        val item = PhoneAppTrash.put(root, dir, t0 + 1, "1b2c3d4e")
        assertFalse("옛 이름 폴더는 이름만 바뀐다", old.exists())
        assertEquals(PhoneAppTrash.DIR_NAME, PhoneAppTrash.home(root).name)
        assertEquals(setOf("옛 폴더", "새 폴더"), PhoneAppTrash.list(root).map { it.name }.toSet())
        assertTrue(File(PhoneAppTrash.home(root), "$id/옛 폴더/a.txt").exists())
        assertTrue(File(PhoneAppTrash.home(root), "${item.id}/새 폴더").isDirectory)
    }

    @Test
    fun bothTrashFoldersKeepUsingTheOldOneWithoutMerging() = withRoot { root ->
        // ③ 둘 다 있음: 합치거나 지우지 않고 옛 폴더를 계속 쓴다(이름 바꾸기도 하지 않음).
        val old = File(root, ".WORK ON+ 휴지통").apply { mkdirs() }
        val now = File(root, PhoneAppTrash.DIR_NAME).apply { mkdirs() }
        File(now, "남의 것.txt").writeText("x")
        val dir = File(root, "Download/폴더").apply { mkdirs() }
        val item = PhoneAppTrash.put(root, dir, t0, "2c3d4e5f")
        assertTrue(File(old, "${item.id}/폴더").isDirectory)
        assertTrue(File(now, "남의 것.txt").exists())
        assertEquals(listOf("폴더"), PhoneAppTrash.list(root).map { it.name })
    }

    @Test
    fun folderGoesWholeWithOneRename() = withRoot { root ->
        val dir = File(root, "Download/가짜 폴더").apply { mkdirs() }
        for (i in 0 until 600) File(dir, "f$i.txt").writeText("x")
        File(dir, "안/깊은").mkdirs(); File(dir, "안/깊은/a.jpg").writeText("1")
        val (mover, calls) = countingMover()
        val item = PhoneAppTrash.put(root, dir, t0, "0a1b2c3d", mover)
        assertEquals("파일 601개여도 이름 바꾸기 한 번", 1, calls[0])
        assertFalse(dir.exists())
        assertEquals("가짜 폴더", item.name); assertEquals("Download", item.from); assertEquals(601, item.count)
        val moved = File(PhoneAppTrash.home(root), "${item.id}/가짜 폴더")
        assertTrue(moved.isDirectory); assertTrue(File(moved, "안/깊은/a.jpg").exists())
        // 휴지통은 숨은 폴더 + .nomedia(갤러리·미디어 색인에서 빠짐), 다리 경로로는 닿지 않는다.
        assertTrue(File(PhoneAppTrash.home(root), ".nomedia").exists())
        assertTrue(PhoneAppTrash.DIR_NAME.startsWith("."))
        assertNull(PhoneFilesRules.segments(PhoneAppTrash.DIR_NAME))
        assertNull(PhoneFilesRules.resolve(root, "${PhoneAppTrash.DIR_NAME}/${item.id}"))
        // 목록: 원래 자리·개수·남은 날.
        val list = PhoneAppTrash.list(root)
        assertEquals(listOf(item), list)
        assertEquals(30, PhoneAppTrash.daysLeft(item.at, t0 + 1))
        assertEquals(29, PhoneAppTrash.daysLeft(item.at, t0 + day + 1))
        assertEquals(0, PhoneAppTrash.daysLeft(item.at, t0 + 30 * day))
        val msg = PhoneAppTrash.listMessage(list, t0 + 1)
        assertEquals("pfiles:trash:{\"days\":30,\"items\":[{\"id\":\"${item.id}\",\"n\":\"가짜 폴더\",\"from\":\"Download\",\"at\":$t0,\"c\":601,\"left\":30}]}", msg)
    }

    /**
     * PF2(요청 #4196): 폰 색인(MediaStore)에 없는 문서 파일(.hwp 등)도 목록에 보이면 휴지통으로 간다 — 경로로 앱 휴지통에(이름 바꾸기 한 번),
     * 30일 안에 원래 자리로 복구. 0.5.46까지는 색인 줄로만 휴지통에 넣어 '폰이 아직 모르는 파일' 알림으로 막혔고, 앱 휴지통은 폴더만 받았다(not_dir).
     */
    @Test
    fun documentFileNotInMediaIndexGoesToAppTrashAndRestores() = withRoot { root ->
        val top = File(root, "가짜 문서.hwp").apply { writeText("hwp") }
        val inner = File(root, "Download/가짜 보고.pdf").apply { parentFile.mkdirs(); writeText("pdf") }
        val (mover, calls) = countingMover()
        val a = PhoneAppTrash.put(root, top, t0, "0000000a", mover)
        val b = PhoneAppTrash.put(root, inner, t0 + 1, "0000000b")
        assertEquals(1, calls[0])
        assertFalse(top.exists()); assertFalse(inner.exists())
        assertEquals("가짜 문서.hwp", a.name); assertEquals("", a.from); assertEquals(1, a.count)
        assertEquals("가짜 보고.pdf", b.name); assertEquals("Download", b.from); assertEquals(1, b.count)
        assertTrue(File(PhoneAppTrash.home(root), "${a.id}/가짜 문서.hwp").isFile)
        assertEquals(listOf(b, a), PhoneAppTrash.list(root))
        // 복구: 원래 자리·내용 그대로. 그 자리에 같은 이름이 생겼으면 '이름 (2)'.
        assertEquals("가짜 문서.hwp", PhoneAppTrash.restore(root, a.id))
        assertEquals("hwp", top.readText())
        File(root, "Download/가짜 보고.pdf").writeText("new")
        assertEquals("Download/가짜 보고 (2).pdf", PhoneAppTrash.restore(root, b.id))
        assertEquals("pdf", File(root, "Download/가짜 보고 (2).pdf").readText())
        assertEquals(emptyList<PhoneAppTrash.Item>(), PhoneAppTrash.list(root))
    }

    @Test
    fun putRefusesTopFoldersRootAndHidden() = withRoot { root ->
        // 맨 위 기본 폴더 이름과 같은 '파일'은 폴더가 아니라 막지 않는다(keep은 폴더만).
        val f = File(root, "download").apply { writeText("1") }
        assertEquals("download", PhoneAppTrash.put(root, f, t0, "00000001").name)
        File(root, ".숨김").mkdirs()
        expect("blocked") { PhoneAppTrash.put(root, File(root, ".숨김/a.txt").apply { writeText("1") }, t0, "00000006") }
        expect("not_found") { PhoneAppTrash.put(root, File(root, "없는 파일.hwp"), t0, "00000007") }
        File(root, "Download").mkdirs()
        expect("keep") { PhoneAppTrash.put(root, File(root, "Download"), t0, "00000002") }
        expect("blocked") { PhoneAppTrash.put(root, root, t0, "00000003") }
        val outside = Files.createTempDirectory("out").toFile()
        try {
            expect("blocked") { PhoneAppTrash.put(root, outside, t0, "00000004") }
        } finally { outside.deleteRecursively() }
        // 옮기기가 실패하면 빈 칸을 남기지 않는다.
        val d = File(root, "Download/폴더").apply { mkdirs() }
        expect("write") { PhoneAppTrash.put(root, d, t0, "00000005") { _, _ -> false } }
        assertTrue(d.isDirectory)
        assertEquals("빈 칸 없음(맨 위 'download' 파일 한 칸만)", listOf("download"), PhoneAppTrash.list(root).map { it.name })
    }

    @Test
    fun restoreGoesBackAndNumbersSameName() = withRoot { root ->
        val dir = File(root, "Documents/모음/보고").apply { mkdirs() }
        File(dir, "a.txt").writeText("1")
        val item = PhoneAppTrash.put(root, dir, t0, "11111111")
        val (mover, calls) = countingMover()
        assertEquals("Documents/모음/보고", PhoneAppTrash.restore(root, item.id, mover))
        assertEquals(1, calls[0])
        assertTrue(File(dir, "a.txt").exists())
        assertFalse("칸은 치운다", File(PhoneAppTrash.home(root), item.id).exists())
        // 같은 이름이 생겼으면 '이름 (2)'.
        val again = PhoneAppTrash.put(root, dir, t0 + 1, "22222222")
        File(root, "Documents/모음/보고").mkdirs()
        assertEquals("Documents/모음/보고 (2)", PhoneAppTrash.restore(root, again.id))
        assertTrue(File(root, "Documents/모음/보고 (2)/a.txt").exists())
        // 원래 부모가 없어졌으면 그 자리를 다시 만든다.
        val third = PhoneAppTrash.put(root, File(root, "Documents/모음/보고 (2)"), t0 + 2, "33333333")
        File(root, "Documents/모음").deleteRecursively()
        assertEquals("Documents/모음/보고 (2)", PhoneAppTrash.restore(root, third.id))
        // 기록(.where)이 깨져도 실제 칸을 기준으로 보이고 맨 위로 복구한다.
        val fourth = PhoneAppTrash.put(root, File(root, "Documents/모음/보고 (2)"), t0 + 3, "44444444")
        File(PhoneAppTrash.home(root), "${fourth.id}/${PhoneAppTrash.INFO}").writeText("{깨짐")
        val seen = PhoneAppTrash.list(root).single()
        assertEquals("보고 (2)", seen.name); assertEquals("", seen.from); assertEquals(1, seen.count); assertEquals(t0 + 3, seen.at)
        assertEquals("보고 (2)", PhoneAppTrash.restore(root, fourth.id))
        expect("not_found") { PhoneAppTrash.restore(root, fourth.id) }
    }

    @Test
    fun purgeOnlyInsideTrash() = withRoot { root ->
        val dir = File(root, "Download/지울").apply { mkdirs() }
        File(dir, "a.txt").writeText("1")
        val item = PhoneAppTrash.put(root, dir, t0, "55555555")
        // id 모양이 아니면(경로·../ 등) 받지 않는다.
        for (bad in listOf("../Download", "Download/지울", "${PhoneAppTrash.DIR_NAME}/${item.id}", "", "123-abc", item.id + "/..")) {
            assertFalse(bad, PhoneAppTrash.isId(bad))
            assertNull(bad, PhoneAppTrash.entryOf(root, bad))
        }
        // 다리 글도 경로·모양 틀린 id·확인 없음은 거절.
        assertNull(PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"ids\":[\"../Download\"],\"confirm\":true}"))
        assertNull(PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"paths\":[\"Download/지울\"],\"confirm\":true}"))
        assertNull(PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"ids\":[\"${item.id}\"]}"))
        assertNull(PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"all\":true,\"ids\":[\"${item.id}\"],\"confirm\":true}"))
        assertEquals(PhoneFilesRules.Write.Purge(listOf(item.id), false), PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"ids\":[\"${item.id}\"],\"confirm\":true}"))
        assertEquals(PhoneFilesRules.Write.Purge(emptyList(), true), PhoneFilesRules.write("pfiles:op:{\"op\":\"purge\",\"all\":true,\"confirm\":true}"))
        // 휴지통 칸이 바로 가기(휴지통 밖을 가리킴)면 거절하고 밖 파일은 그대로.
        val keep = File(root, "Download/남길").apply { mkdirs() }
        File(keep, "b.txt").writeText("1")
        val fakeId = "1764000000001-66666666"
        Files.createSymbolicLink(File(PhoneAppTrash.home(root), fakeId).toPath(), keep.toPath())
        expect("not_found") { PhoneAppTrash.purge(root, fakeId) }
        assertTrue(File(keep, "b.txt").exists())
        // 칸 안의 바로 가기는 따라가지 않고 링크만 지운다.
        Files.createSymbolicLink(File(PhoneAppTrash.home(root), "${item.id}/지울/링크").toPath(), keep.toPath())
        val gone = PhoneAppTrash.purge(root, item.id)
        assertEquals(listOf(File(PhoneAppTrash.home(root), "${item.id}/지울/a.txt").path), gone)
        assertFalse(File(PhoneAppTrash.home(root), item.id).exists())
        assertTrue("휴지통 밖은 그대로", File(keep, "b.txt").exists())
    }

    @Test
    fun sweepEmptiesOnlyOlderThan30Days() = withRoot { root ->
        val old = PhoneAppTrash.put(root, File(root, "Download/옛").apply { mkdirs() }, t0, "77777777")
        val fresh = PhoneAppTrash.put(root, File(root, "Download/새").apply { mkdirs() }, t0 + 2 * day, "88888888")
        val now = t0 + 30 * day
        assertEquals(listOf(old.id), PhoneAppTrash.expired(PhoneAppTrash.list(root), now).map { it.id })
        PhoneAppTrash.sweep(root, now)
        assertEquals(listOf(fresh.id), PhoneAppTrash.list(root).map { it.id })
        assertEquals(2, PhoneAppTrash.daysLeft(fresh.at, now))
        assertFalse(File(PhoneAppTrash.home(root), old.id).exists())
    }

    @Test
    fun bridgeWords() {
        assertEquals(PhoneFilesRules.Write.AppTrash(listOf("Download/a")), PhoneFilesRules.write("pfiles:op:{\"op\":\"apptrash\",\"paths\":[\"Download/a\",\"Download/a\"],\"confirm\":true}"))
        assertNull("확인 없음", PhoneFilesRules.write("pfiles:op:{\"op\":\"apptrash\",\"paths\":[\"Download/a\"]}"))
        assertNull("맨 위 표준 폴더", PhoneFilesRules.write("pfiles:op:{\"op\":\"apptrash\",\"paths\":[\"DCIM\"],\"confirm\":true}"))
        assertNull("숨은 곳", PhoneFilesRules.write("pfiles:op:{\"op\":\"apptrash\",\"paths\":[\".WORK ON+ 휴지통\"],\"confirm\":true}"))
        assertNull("../", PhoneFilesRules.write("pfiles:op:{\"op\":\"apptrash\",\"paths\":[\"../x\"],\"confirm\":true}"))
        val id = "1764000000000-0a1b2c3d"
        assertEquals(PhoneFilesRules.Write.Restore(listOf(id)), PhoneFilesRules.write("pfiles:op:{\"op\":\"restore\",\"ids\":[\"$id\"],\"confirm\":true}"))
        assertNull(PhoneFilesRules.write("pfiles:op:{\"op\":\"restore\",\"ids\":[],\"confirm\":true}"))
        assertEquals(PhoneFilesRules.Message.TrashList, PhoneFilesRules.message("pfiles:trash"))
        assertEquals("pfiles:done:{\"ok\":true,\"op\":\"apptrash\",\"count\":1,\"ids\":[\"$id\"]}", PhoneFilesRules.doneMessage(true, "apptrash", count = 1, ids = listOf(id)))
    }

    private fun expect(code: String, block: () -> Unit) {
        try {
            block()
            fail("expected $code")
        } catch (e: PhoneAppTrash.Failed) {
            assertEquals(code, e.code)
        }
    }
}
