package kr.or.kptu.work

import kr.or.kptu.work.AppIconRules.Icon
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** BRAND-복둥닷컴: 폰 첫 화면 아이콘 바꾸기 — 별칭 고르기·표 밖 값 거절·늘 하나는 켜짐. */
class AppIconRulesTest {
    /** 켜고 끄는 자리의 대역. 바뀔 때마다 적어도 하나가 켜져 있는지 본다. */
    private class Board(vararg on: String, val stuck: Set<String> = emptySet(), val failAt: Int = Int.MAX_VALUE) : AppIconRules.Switchboard {
        val on = on.toMutableSet()
        val log = ArrayList<String>()
        override fun isOn(alias: String) = alias in on
        override fun set(alias: String, on: Boolean) {
            if (log.size >= failAt) throw IllegalStateException("폰이 멈춤")
            log.add((if (on) "+" else "-") + alias)
            if (alias !in stuck) if (on) this.on.add(alias) else this.on.remove(alias)
            assertTrue("모두 꺼짐: $log", this.on.isNotEmpty())
        }
    }

    @Test
    fun picksTheAliasForEachChoice() {
        assertEquals("Icon00Ink", AppIconRules.DEFAULT.alias)
        assertEquals("Icon00Ink", AppIconRules.pick("00", "ink")?.alias)
        assertEquals("Icon03Own", AppIconRules.pick("03", "own")?.alias)
        assertEquals("Icon06Chestnut", AppIconRules.pick("06", "chestnut")?.alias)
        // 00의 제 바탕은 초록과 같은 색, 02는 크림 하나.
        assertEquals("Icon00Green", AppIconRules.pick("00", "own")?.alias)
        for (bg in listOf("own", "ink", "green")) assertEquals("Icon02Own", AppIconRules.pick("02", bg)?.alias)
        assertEquals(5 + 1 + 5 * 6, AppIconRules.ALL.size)
        assertEquals(AppIconRules.ALL.size, AppIconRules.ALL.map { it.alias }.toSet().size)
        // 표의 모든 그림·바탕에 이름이 있다.
        for (f in AppIconRules.FACES) for (b in AppIconRules.COLORS + "own") assertTrue("$f $b", AppIconRules.pick(f, b) in AppIconRules.ALL)
    }

    @Test
    fun readsTheBridgeMessageInBothShapes() {
        val want = Icon("04", "khaki")
        assertEquals(want, AppIconRules.ask("app-icon:set:{\"face\":\"04\",\"bg\":\"khaki\"}"))
        assertEquals(want, AppIconRules.ask("{\"type\":\"app-icon\",\"face\":\"04\",\"bg\":\"khaki\"}"))
        // 웹(app/app-icon-model.mjs)이 묻는 글은 바꾸기가 아니고, 답에는 지금 아이콘이 든다.
        assertTrue(AppIconRules.isMessage(AppIconRules.STATE))
        assertNull(AppIconRules.ask(AppIconRules.STATE))
        assertEquals("app-icon:state:{\"face\":\"04\",\"bg\":\"khaki\"}", AppIconRules.stateMessage(want))
        assertTrue(AppIconRules.isMessage("{\"type\":\"app-icon\",\"face\":\"99\",\"bg\":\"khaki\"}"))
        for (other in listOf("bar:#ffffff", "share:back", "{\"type\":\"other\"}", "{", "", "app-iconx:{}")) assertFalse(other, AppIconRules.isMessage(other))
    }

    @Test
    fun refusesValuesOutsideTheTable() {
        for ((f, b) in listOf("07" to "ink", "0" to "ink", "00" to "red", "00" to "INK", "00" to "", "" to "ink", null to "ink", "00" to null, "02" to "red", "../00" to "ink")) assertNull("$f $b", AppIconRules.pick(f, b))
        for (bad in listOf(
            "app-icon:", "app-icon:set:", "app-icon:set:00:ink", "app-icon:{\"face\":\"00\",\"bg\":\"ink\"}", "app-icon:set:{\"face\":0,\"bg\":\"ink\"}", "app-icon:set:{\"face\":\"00\"}", "app-icon:set:[]",
            "{\"face\":\"00\",\"bg\":\"ink\"}", "{\"type\":\"icon\",\"face\":\"00\",\"bg\":\"ink\"}",
            "app-icon:set:{\"face\":\"00\",\"bg\":\"ink\",\"x\":\"" + "a".repeat(300) + "\"}",
        )) assertNull(bad, AppIconRules.ask(bad))
    }

    @Test
    fun turnsTheNewOneOnBeforeTheOldOneOff() {
        val b = Board("Icon00Ink")
        assertTrue(AppIconRules.switchTo(b, Icon("03", "own")))
        assertEquals(listOf("+Icon03Own", "-Icon00Ink"), b.log)
        assertEquals(setOf("Icon03Own"), b.on)
        // 이미 그 아이콘이면 아무것도 하지 않는다.
        b.log.clear()
        assertTrue(AppIconRules.switchTo(b, Icon("03", "own")))
        assertTrue(b.log.isEmpty())
        // 있는 조합을 모두 지나가도 늘 하나만 켜져 있다.
        for (icon in AppIconRules.ALL) {
            assertTrue(AppIconRules.switchTo(b, icon))
            assertEquals(setOf(icon.alias), b.on)
        }
    }

    @Test
    fun oneIconStaysOnWhereverItStops() {
        // 새 이름이 켜지지 않으면 옛것을 끄지 않는다.
        val stuck = Board("Icon00Ink", stuck = setOf("Icon04Own"))
        assertFalse(AppIconRules.switchTo(stuck, Icon("04", "own")))
        assertEquals(setOf("Icon00Ink"), stuck.on)
        // 켜다·끄다 멈춰도 하나는 남고, 다음에 켤 때 하나로 맞춘다.
        for (at in 0..2) {
            val b = Board("Icon00Ink", "Icon01Own", failAt = at)
            val want = Icon("05", "ochre")
            AppIconRules.switchTo(b, want)
            assertTrue(b.on.isNotEmpty())
            val kept = AppIconRules.keep(b.on, if (at == 0) null else want)
            val again = Board(*b.on.toTypedArray())
            assertTrue(AppIconRules.switchTo(again, kept))
            assertEquals(setOf(kept.alias), again.on)
        }
    }

    @Test
    fun startCheckKeepsExactlyOne() {
        val picked = Icon("06", "own")
        assertEquals(picked, AppIconRules.keep(setOf("Icon06Own"), null)) // 고른 아이콘은 새 판에서도 그대로
        assertEquals(AppIconRules.DEFAULT, AppIconRules.keep(emptySet(), null))
        assertEquals(picked, AppIconRules.keep(emptySet(), picked))
        assertEquals(picked, AppIconRules.keep(setOf("Icon00Ink", "Icon06Own"), null))
        assertEquals(AppIconRules.DEFAULT, AppIconRules.keep(setOf("Icon00Ink", "Icon06Own"), AppIconRules.DEFAULT))
        assertEquals(AppIconRules.DEFAULT, AppIconRules.keep(setOf("모르는이름"), null))
        assertNull(AppIconRules.byAlias("모르는이름"))
        assertNull(AppIconRules.byAlias(null))
    }

    @Test
    fun manifestHasTheSameTableAndOneLauncherIcon() {
        val manifest = File("src/main/AndroidManifest.xml").readText().replace(Regex("<!--[\\s\\S]*?-->"), "")
        val blocks = Regex("<activity-alias[\\s\\S]*?</activity-alias>").findAll(manifest).map { it.value }.filter { "category.LAUNCHER" in it }.toList()
        fun attr(b: String, n: String) = Regex("android:$n=\"([^\"]*)\"").find(b)?.groupValues?.get(1)
        assertEquals(AppIconRules.ALL.map { "." + it.alias }, blocks.map { attr(it, "name") })
        // 처음에 켜진 것은 기본 하나뿐. 첫 화면 아이콘은 별칭에만 있다(MainActivity는 아이콘을 갖지 않아 끌 일이 없다).
        assertEquals(listOf("." + AppIconRules.DEFAULT.alias), blocks.filter { attr(it, "enabled") == "true" }.map { attr(it, "name") })
        assertEquals(blocks.size, Regex("category.LAUNCHER\"").findAll(manifest).count())
        for ((icon, b) in AppIconRules.ALL.zip(blocks)) {
            assertEquals(".LaunchActivity", attr(b, "targetActivity"))
            assertEquals("true", attr(b, "exported"))
            val art = if (icon == AppIconRules.DEFAULT) "app_icon" else "icon_${icon.face}_${icon.bg}"
            assertEquals("@drawable/$art", attr(b, "icon"))
            val xml = File("src/main/res/drawable-anydpi/$art.xml").readText()
            // 앞 그림은 색마다 복사하지 않고 그림마다 하나를 함께 쓴다.
            assertTrue(art, "@drawable/icon_face_${icon.face}\"" in xml && "<monochrome android:drawable=\"@drawable/icon_mono_${icon.face}\"" in xml)
        }
        assertEquals(AppIconRules.ALL.size, File("src/main/res/drawable-anydpi").listFiles()!!.size)
        assertEquals(AppIconRules.FACES.size * 2, File("src/main/res/drawable-xxxhdpi").listFiles()!!.size)
    }

    @Test
    fun backgroundsAreTheChosenColours() {
        val colours = Regex("name=\"(\\w+)\">(#\\w+)<").findAll(File("src/main/res/values/icon_colors.xml").readText()).associate { it.groupValues[1] to it.groupValues[2] }
        val want = mapOf(
            "ink" to "#2B2F36", "green" to "#6D8D66", "khaki" to "#5E6240", "ochre" to "#A07C45", "chestnut" to "#5B4030",
            "01" to "#1E3B2A", "02" to "#FEF2E0", "03" to "#101D37", "04" to "#4F6F96", "05" to "#2A2B31", "06" to "#AF5F50",
        )
        assertEquals(want.mapKeys { "icon_bg_" + it.key }, colours)
        for (icon in AppIconRules.ALL) {
            val art = if (icon == AppIconRules.DEFAULT) "app_icon" else "icon_${icon.face}_${icon.bg}"
            val bg = if (icon.bg == "own") icon.face else icon.bg
            assertTrue(art, "<background android:drawable=\"@color/icon_bg_$bg\"" in File("src/main/res/drawable-anydpi/$art.xml").readText())
        }
    }

    @Test
    fun nothingOpensTheAppThroughAnIconName() {
        // 알림·위젯·바로가기·공유가 켜진 아이콘 이름을 거치면 아이콘을 바꾼 뒤 눌리지 않는다 → MainActivity를 바로 연다.
        val dir = File("src/main/java/kr/or/kptu/work")
        for (f in dir.listFiles()!!) assertFalse(f.name, "getLaunchIntentForPackage" in f.readText())
        assertTrue(File(dir, "AppIcon.kt").readText().contains("DONT_KILL_APP"))
        assertTrue(File(dir, "MainActivity.kt").readText().contains("\${AppIconRules.UA}"))
    }

    @Test
    fun visibleNamesAreTheNewName() {
        val manifest = File("src/main/AndroidManifest.xml").readText().replace(Regex("<!--[\\s\\S]*?-->"), "")
        val labels = Regex("android:label=\"([^\"]*)\"").findAll(manifest).map { it.groupValues[1] }.toList()
        assertTrue(labels.size >= 9)
        for (l in labels) assertTrue(l, l.startsWith("복둥닷컴"))
        // 코드 글자에도 옛 이름이 남지 않는다. 폰에 이미 만들어 둔 폴더 이름(찾기용 값, 서버와 같음)만 그대로다.
        val old = File("src/main/java/kr/or/kptu/work").listFiles()!!.flatMap { f ->
            Regex("\"[^\"\\n]*WORK ?ON[^\"\\n]*\"").findAll(f.readText().replace(Regex("/\\*[\\s\\S]*?\\*/|(?m)^\\s*//.*$"), "")).map { it.value }.toList()
        }
        assertEquals(setOf("\"WORK ON+\"", "\".WORK ON+ 휴지통\""), old.toSet())
    }
}
