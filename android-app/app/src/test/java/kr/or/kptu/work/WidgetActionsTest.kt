package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

/** WIDGET-여러개 ①: 빠른 쓰기(4×1)·한 칸(1×1) 위젯 규칙과 매니페스트 목록. */
class WidgetActionsTest {
    private val android = "http://schemas.android.com/apk/res/android"

    private fun xml(path: String): Element {
        val f = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        return f.newDocumentBuilder().parse(File(path)).documentElement
    }

    private fun children(parent: Element, tag: String): List<Element> {
        val list = parent.getElementsByTagName(tag)
        return (0 until list.length).map { list.item(it) as Element }
    }

    private fun attr(e: Element, name: String): String = e.getAttributeNS(android, name)

    @Test
    fun quickCellsAreTaskNotePhotoVoice() {
        // REC-말로남기기(요청 #4213): 4×1 맨 끝에 [말].
        assertEquals(listOf(WidgetAction.TASK, WidgetAction.NOTE, WidgetAction.PHOTO, WidgetAction.VOICE), WidgetActions.QUICK)
        assertEquals(listOf("할 일", "노트", "사진", "말"), WidgetActions.QUICK.map { it.label })
    }

    @Test
    fun noUpdateCellAnywhere() {
        // 사용자 결정(0.5.32): [업데이트] 칸은 숨김이 아니라 코드·레이아웃·그림에서 없앴다.
        assertEquals(listOf("task", "note", "photo", "voice"), WidgetAction.values().map { it.id })
        assertNull(WidgetActions.fromId("update"))
        assertNull(WidgetActions.writeKind("update"))
        assertFalse(WidgetActions.QUICK.any { it.label == "업데이트" })
        assertFalse(WidgetActions.ONE_CHOICES.any { it.label == "업데이트" })
        assertFalse(File("src/main/res/drawable/widget_tile_update.xml").exists())
        for (name in listOf("quick_widget", "quick_widget_small", "one_widget")) {
            val text = File("src/main/res/layout/$name.xml").readText()
            assertFalse(name, text.contains("업데이트\"") || text.contains("widget_tile_update"))
        }
        for (f in listOf("ActionWidgets.kt", "WidgetActions.kt", "QuickWriteRules.kt", "QuickWrite.kt", "MainActivity.kt")) {
            val text = File("src/main/java/kr/or/kptu/work/$f").readText()
            assertFalse(f, text.contains("WidgetAction.UPDATE") || text.contains("widget_tile_update") || text.contains("write=update") || text.contains("write:open:update"))
        }
        assertFalse(File("src/main/res/values/strings.xml").readText().contains("업데이트·"))
        // 앱이 웹에 보내는 쓰기 종류는 할 일·노트뿐이다.
        for (a in WidgetAction.values().filter(WidgetActions::isWrite)) {
            assertTrue(a.id, a.id == "task" || a.id == "note")
        }
    }

    @Test
    fun oldSavedUpdateChoiceShowsAsNote() {
        // 이미 놓인 한 칸 위젯이 저장해 둔 옛 값은 아무 일도 안 하는 칸이 되지 않고 [노트]로 읽는다.
        assertEquals(WidgetAction.NOTE, WidgetActions.chosen("update"))
        assertEquals(WidgetAction.NOTE, WidgetActions.chosen(WidgetActions.LEGACY_UPDATE))
        assertEquals(WidgetActions.Target("QuickWriteActivity", "kr.or.kptu.work.action.WIDGET_QUICK_WRITE", "note"), WidgetActions.target(WidgetActions.chosen("update")!!))
        // 남은 값은 그대로, 모르는 값은 여전히 놓지 않는다.
        assertEquals(WidgetAction.TASK, WidgetActions.chosen("task"))
        assertNull(WidgetActions.chosen("Update"))
        assertNull(WidgetActions.chosen("delete"))
    }

    @Test
    fun oneWidgetChoicesAreTheThreeLeftAndVoice() {
        // [녹음] 칸은 앱 안 녹음과 함께 없앴다(2026-12-09 사용자 결정). 남은 셋 + [말](REC-말로남기기, 앱은 녹음하지 않음).
        assertEquals(
            listOf(WidgetAction.NOTE, WidgetAction.TASK, WidgetAction.PHOTO, WidgetAction.VOICE),
            WidgetActions.ONE_CHOICES,
        )
        assertNull(WidgetActions.chosen("delete"))
        assertNull(WidgetActions.chosen(null))
        assertNull(WidgetActions.chosen(""))
    }

    @Test
    fun eachCellOpensTheRightPlace() {
        assertEquals(WidgetActions.Target("QuickWriteActivity", "kr.or.kptu.work.action.WIDGET_QUICK_WRITE", "task"), WidgetActions.target(WidgetAction.TASK))
        assertEquals(WidgetActions.Target("MainActivity", "kr.or.kptu.work.action.WIDGET_WRITE", "task"), WidgetActions.bigTarget(WidgetAction.TASK))
        assertEquals(WidgetActions.Target("QuickWriteActivity", "kr.or.kptu.work.action.WIDGET_QUICK_WRITE", "note"), WidgetActions.target(WidgetAction.NOTE))
        assertEquals(WidgetActions.Target("MainActivity", "kr.or.kptu.work.action.WIDGET_WRITE", "note"), WidgetActions.bigTarget(WidgetAction.NOTE))
        assertEquals(WidgetActions.Target("PhotoPickActivity", "kr.or.kptu.work.action.WIDGET_PHOTO", null), WidgetActions.target(WidgetAction.PHOTO))
        // [말]은 MainActivity가 받아쓰기 창을 부른다(쓰기 창 종류가 아님 — 웹에 ?write=로 보내지 않음).
        assertEquals(WidgetActions.Target("MainActivity", "kr.or.kptu.work.action.WIDGET_VOICE", null), WidgetActions.target(WidgetAction.VOICE))
        assertFalse(WidgetActions.isWrite(WidgetAction.VOICE))
        assertNull(WidgetActions.writeKind("voice"))
    }

    @Test
    fun noRecordCellAnywhere() {
        // 2026-12-09 사용자 결정 '녹음 기능 전체 삭제 — 녹음은 앱 밖에서만': [녹음] 칸은 숨김이 아니라 코드·그림·글에서 없앴다.
        assertNull(WidgetActions.fromId("record"))
        assertNull(WidgetActions.writeKind("record"))
        assertFalse(WidgetActions.QUICK.any { it.label == "녹음" })
        assertFalse(WidgetActions.ONE_CHOICES.any { it.label == "녹음" })
        assertFalse(File("src/main/res/drawable/widget_tile_record.xml").exists())
        assertFalse(File("src/main/res/drawable/ic_rec.xml").exists())
        for (f in listOf("ActionWidgets.kt", "WidgetActions.kt", "MainActivity.kt")) {
            val text = File("src/main/java/kr/or/kptu/work/$f").readText()
            assertFalse(f, text.contains("WidgetAction.RECORD") || text.contains("widget_tile_record") || text.contains("RecordActionActivity") || text.contains("REC_START"))
        }
        assertFalse(File("src/main/res/values/strings.xml").readText().contains("녹음"))
    }

    @Test
    fun oldSavedRecordChoiceAsksAgain() {
        // 이미 놓인 한 칸 위젯이 저장해 둔 옛 값 "record"는 모르는 값(null)으로 읽혀 '선택' 칸이 된다(누르면 고르기 창). 앱이 죽지 않는다.
        assertNull(WidgetActions.chosen("record"))
    }

    @Test
    fun writeAddressAndBridgeMessageOnlyForWriteKinds() {
        assertEquals("https://bokdoong.com/work/app/?write=task", WidgetActions.writeUrl(WidgetAction.TASK))
        assertEquals("https://bokdoong.com/work/app/?write=note", WidgetActions.writeUrl(WidgetAction.NOTE))
        assertEquals("write:open:note", WidgetActions.writeMessage(WidgetAction.NOTE))
        assertTrue(ShellRules.isInternalApp(WidgetActions.writeUrl(WidgetAction.TASK)))
        // 밖에서 MainActivity로 보낸 값은 쓰기 종류만 받는다.
        assertEquals(WidgetAction.TASK, WidgetActions.writeKind("task"))
        assertNull(WidgetActions.writeKind("photo"))
        assertNull(WidgetActions.writeKind("../x"))
        assertNull(WidgetActions.writeKind(null))
        for (a in listOf(WidgetAction.PHOTO, WidgetAction.VOICE)) {
            assertFalse(WidgetActions.isWrite(a))
            try {
                WidgetActions.writeUrl(a)
                throw AssertionError("writeUrl($a)")
            } catch (_: IllegalArgumentException) {
            }
        }
    }

    @Test
    fun requestCodesDoNotCollide() {
        val codes = listOf(QuickWidget.WIDGET, OneWidget.WIDGET).flatMap { w -> WidgetAction.values().map { WidgetActions.requestCode(w, it) } }
        assertEquals(codes.size, codes.toSet().size)
        // 오늘 위젯(10~21)과 겹치지 않는다.
        assertTrue(codes.all { it >= 100 })
    }

    @Test
    fun choiceIsKeptPerWidgetInAppOnlyPrefs() {
        assertEquals("one.7", WidgetActions.prefKey(7))
        assertEquals("one.8", WidgetActions.prefKey(8))
        assertEquals("widget_one", WidgetActions.PREFS)
        // 설정 파일(sharedpref)은 백업·새 폰 옮기기에서 빠진다.
        val rules = File("src/main/res/xml/data_extraction_rules.xml").readText()
        assertEquals(2, Regex("<exclude domain=\"sharedpref\" path=\".\" />").findAll(rules).count())
    }

    @Test
    fun manifestListsTheWidgets() {
        val app = children(xml("src/main/AndroidManifest.xml"), "application").single()
        // 위젯 받는 곳만(앱 업데이트 결과 받는 곳 .UpdateReceiver는 UpdateRulesTest가 본다).
        val receivers = children(app, "receiver").filter { attr(it, "name") != ".UpdateReceiver" }.associateBy { attr(it, "name") }
        // S68-13(11/22 사용자): '지금'(.NowWidget)·'아스날'(.ArsenalWidget) 위젯은 쓰지 않아 지웠다.
        assertEquals(setOf(".QuickWidget", ".OneWidget", ".WeekWidget"), receivers.keys)
        val infos = mapOf(".QuickWidget" to "@xml/quick_widget_info", ".OneWidget" to "@xml/one_widget_info", ".WeekWidget" to "@xml/week_widget_info")
        for ((name, r) in receivers) {
            assertEquals("$name exported", "false", attr(r, "exported"))
            assertEquals(infos[name], attr(children(r, "meta-data").single(), "resource"))
        }
        val activities = children(app, "activity").associateBy { attr(it, "name") }
        // 칸이 여는 화면: 사진은 내보내지 않은 화면, 고르기 창만 홈 화면 앱용으로 내보낸다(설정 동작 하나만).
        assertEquals("false", attr(activities.getValue(".PhotoPickActivity"), "exported"))
        assertEquals("false", attr(activities.getValue(".QuickWriteActivity"), "exported"))
        // 앱 안 녹음 삭제(2026-12-09 사용자 결정): 녹음 동작 화면·녹음 서비스가 없다.
        assertFalse(activities.containsKey(".RecordActionActivity"))
        assertFalse(children(app, "service").any { attr(it, "name") == ".RecorderService" || attr(it, "foregroundServiceType").contains("microphone") })
        val config = activities.getValue(".OneWidgetConfigActivity")
        assertEquals("true", attr(config, "exported"))
        val actions = children(config, "action").map { attr(it, "name") }
        assertEquals(listOf("android.appwidget.action.APPWIDGET_CONFIGURE"), actions)
        // S68-13: 아스날 위젯과 함께 그 고르기 창도 지웠다(내보낸 화면이 하나 줄었다).
        assertFalse(activities.containsKey(".ArsenalWidgetConfigActivity"))
        // 위젯은 권한을 늘리지 않았다(카메라 권한 없음). 설치 권한 둘은 앱 스스로 업데이트(0.3.8)용.
        // 사진·동영상 읽기 넷은 사진 메뉴 '폰 사진'(PHOTO-출처 ①, 0.3.9)용 — 저장소 쓰기·위치·카메라는 없다.
        // MANAGE_MEDIA는 사진 [폴더]의 폰 폴더 바꾸기(PHOTO-폴더스위치, 0.4.1)용 — 사용자가 설정에서 켜야만 쓰인다.
        // ACCESS_MEDIA_LOCATION은 사진 [정보 고치기](S48-60, 0.4.15)용 — 사진 안 위치(EXIF)를 가리지 않고 읽고 고친다(기기 위치 아님).
        // MANAGE_EXTERNAL_STORAGE는 [파일] '이 폰'(S49-51, 0.5.0, 사용자 결정 H-1)용 — 설정에서 사용자가 켜야만 쓰인다. 다리는 PhoneFilesRules가 막는다.
        // 앞쪽 서비스(마이크)는 앱 안 녹음과 함께 없앴다(2026-12-09 사용자 결정). 마이크(RECORD_AUDIO)는 말로 남기기 이어 듣기(요청 #5457)와 공부 › 영어 말하기(WebMic)에만 쓴다. 앞쪽 서비스·알림은 뒤에서 올리기·폰 알림이 쓴다.
        val perms = children(xml("src/main/AndroidManifest.xml"), "uses-permission").map { attr(it, "name") }.toSet()
        assertEquals(
            setOf(
                "android.permission.INTERNET", "android.permission.FOREGROUND_SERVICE", "android.permission.POST_NOTIFICATIONS",
                "android.permission.REQUEST_INSTALL_PACKAGES", "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION",
                "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO", "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
                "android.permission.READ_EXTERNAL_STORAGE", "android.permission.MANAGE_MEDIA", "android.permission.ACCESS_MEDIA_LOCATION",
                "android.permission.MANAGE_EXTERNAL_STORAGE",
                // S67-38: 뒤에서 올리기 앞쪽 작업 알림(종류 dataSync). 사용자에게 묻지 않는 권한.
                "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
                // 말로 남기기: 앱 안 받아쓰기로 직접 끌 때까지 듣기(녹음 아님). [말]을 처음 누를 때만 묻는다.
                "android.permission.RECORD_AUDIO",
                // 공부 › 영어 말하기: 웹뷰가 마이크를 쓰는 데 함께 필요한 일반 권한(묻지 않음).
                "android.permission.MODIFY_AUDIO_SETTINGS",
                // HLTH-걷기(요청 4321번): Health Connect 읽기 셋(쓰기·뒤에서 읽기 없음). 위젯과 무관, 걷기 카드에서 [허용]을 누를 때만 묻는다.
                "android.permission.health.READ_STEPS", "android.permission.health.READ_DISTANCE", "android.permission.health.READ_EXERCISE",
            ),
            perms,
        )
    }

    @Test
    fun widgetInfoSizesAndHomeOnly() {
        val quick = xml("src/main/res/xml/quick_widget_info.xml")
        assertEquals("4", attr(quick, "targetCellWidth"))
        assertEquals("1", attr(quick, "targetCellHeight"))
        assertEquals("home_screen", attr(quick, "widgetCategory"))
        assertEquals("0", attr(quick, "updatePeriodMillis"))
        val one = xml("src/main/res/xml/one_widget_info.xml")
        assertEquals("1", attr(one, "targetCellWidth"))
        assertEquals("1", attr(one, "targetCellHeight"))
        assertEquals("kr.or.kptu.work.OneWidgetConfigActivity", attr(one, "configure"))
        assertEquals("reconfigurable", attr(one, "widgetFeatures"))
        assertEquals("home_screen", attr(one, "widgetCategory"))
        assertEquals("0", attr(one, "updatePeriodMillis"))
    }

    @Test
    fun oneCellIsSquareInkTileWithLabelBelow() {
        // APP-한칸위젯 A(11/22): 앱 아이콘처럼 정사각 둥근 먹색 칸(가운데) + 흰 그림 + 칸 아래 흰 이름(그림자).
        // S68-11: 칸은 그림 한 장(widget_tile_*)을 fitCenter로(크기 시험은 WidgetTileTest).
        val one = xml("src/main/res/layout/one_widget.xml")
        assertEquals("match_parent", attr(one, "layout_width"))
        assertEquals("match_parent", attr(one, "layout_height"))
        assertEquals("center", attr(one, "gravity"))
        assertEquals("vertical", attr(one, "orientation"))
        assertEquals("", attr(one, "background")) // 바깥은 비움: 먹색은 칸 그림에만.
        // S68-19: 칸은 바깥 LinearLayout 바로 아래 그림 하나(좌우 빈칸 줄 없음, 폭 전부).
        assertTrue(children(one, "LinearLayout").isEmpty())
        val tile = children(one, "ImageView").single()
        assertEquals("@+id/one_tile", attr(tile, "id"))
        assertEquals("fitCenter", attr(tile, "scaleType"))
        assertTrue(attr(tile, "src").startsWith("@drawable/widget_tile_"))
        // 이름은 칸 안이 아니라 칸 아래(바깥 LinearLayout의 직속 자식). 여기 children은 모든 후손을 돌려준다(줄 안 TextView는 좌우 빈칸).
        val label = children(one, "TextView").single { attr(it, "id") == "@+id/one_label" }
        assertEquals(one, label.parentNode)
        assertEquals("@color/widget_one_label", attr(label, "textColor"))
        assertEquals("12sp", attr(label, "textSize"))
        assertTrue(attr(label, "shadowRadius").isNotEmpty())
        // 먹색 하나: 칸 모양 파일은 먹색 토큰, 낮·밤 모두 같은 먹(앱 테마 기본 먹 #22262b).
        for (a in listOf("task", "note", "photo", "voice")) {
            assertTrue(a, File("src/main/res/drawable/widget_tile_$a.xml").readText().contains("@color/widget_one_bg"))
        }
        for (p in listOf("src/main/res/values/colors.xml", "src/main/res/values-night/colors.xml")) {
            assertTrue(File(p).readText().contains("<color name=\"widget_one_bg\">#22262B</color>"))
        }
        // 기능마다 칠하던 코드(옛 주황 칸 등)는 남지 않는다.
        val code = File("src/main/java/kr/or/kptu/work/ActionWidgets.kt").readText()
        assertTrue(!code.contains("widget_btn_warm"))
        assertTrue(!code.contains("\"setBackgroundResource\""))
        assertTrue(!File("src/main/res/drawable/widget_btn_warm.xml").exists())
    }

    @Test
    fun widgetNamesAreNeverRemoved() {
        // 규칙(11/02): 위젯 받는 곳을 지우거나 이름을 바꾸면 홈 화면에 놓인 자리가 '위젯을 추가할 수 없습니다'로 남는다.
        // 모양을 바꿀 때는 같은 이름으로. 이 목록은 늘릴 수만 있다(manifestListsTheWidgets와 함께 고정).
        // 예외: 사용자가 위젯을 쓰지 않기로 정해 지울 때만 뺀다(S68-13, 11/22 '지금'·'아스날'). 놓아 둔 자리는 홈 화면에서 길게 눌러 지운다.
        val manifest = File("src/main/AndroidManifest.xml").readText()
        for (name in listOf(".QuickWidget", ".OneWidget", ".WeekWidget")) {
            assertTrue(name, manifest.contains("android:name=\"$name\""))
        }
        assertTrue(manifest.contains("위젯 받는 곳(receiver)은 지우거나 이름을 바꾸지 않는다"))
    }

    @Test
    fun actionWidgetsSendNoServerRequestAndDoNotLog() {
        val dir = File("src/main/java/kr/or/kptu/work")
        for (name in listOf("WidgetActions.kt", "ActionWidgets.kt")) {
            val text = File(dir, name).readText()
            for (bad in listOf("Log.", "println(", "printStackTrace", "WidgetHub", "OkHttp", "https://")) {
                assertFalse("$name: $bad", text.contains(bad))
            }
        }
    }
}
