package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * S62-34 APP-플레이스토어비공개테스트: 두 판(github·play)의 판별 값을 고정한다.
 * 같은 시험을 두 판에서 각각 돈다(testGithub…UnitTest·testPlay…UnitTest). 권한이 실제로 빠졌는지는
 * android-app/scripts/check-flavor-manifests.py가 빌드된 APK·AAB의 매니페스트로 본다.
 */
class FlavorTest {
    private val play = BuildConfig.APPLICATION_ID == "com.workonplus.app"

    @Test
    fun applicationIdIsOneOfTheTwo() {
        assertTrue(BuildConfig.APPLICATION_ID == "kr.or.kptu.work" || play)
    }

    @Test
    fun flavorValuesMatchTheApplicationId() {
        if (play) {
            assertFalse(BuildConfig.SELF_UPDATE)
            assertFalse(BuildConfig.ALL_FILES)
            assertEquals("android-play", BuildConfig.LOGIN_RETURN)
            assertEquals(" WorkOnPlay", BuildConfig.UA_MARK)
        } else {
            // github 판은 지금까지와 같다.
            assertTrue(BuildConfig.SELF_UPDATE)
            assertTrue(BuildConfig.ALL_FILES)
            assertEquals("android", BuildConfig.LOGIN_RETURN)
            assertEquals("", BuildConfig.UA_MARK)
        }
    }

    @Test
    fun shareOutAuthorityFollowsTheApplicationId() {
        // 두 판을 한 폰에 같이 깔아도 FileProvider 이름이 부딪히지 않는다. github 판은 옛 이름 그대로.
        assertEquals(BuildConfig.APPLICATION_ID + ".shareout", ShareOut.AUTHORITY)
        if (!play) assertEquals("kr.or.kptu.work.shareout", ShareOut.AUTHORITY)
    }

    @Test
    fun foregroundAndGalleryFollowTheFlavor() {
        // S70-45: 플레이 판은 앞쪽 서비스·폰 사진 전체 보기를 쓰지 않는다. github 판은 그대로.
        assertEquals(!play, BuildConfig.FG_SERVICES)
        assertEquals(!play, BuildConfig.PHONE_GALLERY)
        // HLTH-걷기: Health Connect 읽기도 github 판만.
        assertEquals(!play, BuildConfig.HEALTH)
        // 말로 남기기 이어 듣기(마이크 권한)도 github 판만. 플레이 판은 시스템 받아쓰기 창.
        assertEquals(!play, BuildConfig.VOICE_LIVE)
        // 공부 › 영어 말하기에 마이크 빌려 주기도 github 판만. 플레이 판은 늘 거절한다.
        assertEquals(!play, BuildConfig.WEB_MIC)
        if (play) assertEquals("photos:state:{\"access\":\"none\",\"off\":true}", PhoneMediaRules.OFF_MESSAGE)
    }

    @Test
    fun playManifestRemovesExactlyTheListedPermissions() {
        // 플레이 판에서만 빼는 권한: 스스로 업데이트 둘 + '모든 파일 접근'(S62-34), 앞쪽 서비스 둘 + 사진·동영상 여섯(S70-45). 다른 권한은 main 매니페스트 그대로다.
        // 앞쪽 서비스(마이크)는 앱 안 녹음과 함께 main에서 없앴다(2026-12-09 사용자 결정).
        val text = File("src/play/AndroidManifest.xml").readText()
        val removed = Regex("""<uses-permission android:name="([^"]+)" tools:node="remove" />""").findAll(text).map { it.groupValues[1] }.toSet()
        assertEquals(
            setOf(
                "android.permission.REQUEST_INSTALL_PACKAGES",
                "android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION",
                "android.permission.MANAGE_EXTERNAL_STORAGE",
                "android.permission.FOREGROUND_SERVICE",
                "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
                "android.permission.READ_MEDIA_IMAGES",
                "android.permission.READ_MEDIA_VIDEO",
                "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
                "android.permission.READ_EXTERNAL_STORAGE",
                "android.permission.ACCESS_MEDIA_LOCATION",
                "android.permission.MANAGE_MEDIA",
                // 말로 남기기 이어 듣기(요청 #5457): 받아쓰기용 마이크는 github 판만.
                "android.permission.RECORD_AUDIO",
                // 공부 › 영어 말하기: 웹뷰가 마이크를 쓰는 데 함께 필요한 일반 권한. github 판만.
                "android.permission.MODIFY_AUDIO_SETTINGS",
                // HLTH-걷기(요청 4321번): Health Connect 읽기 셋은 github 판만.
                "android.permission.health.READ_STEPS",
                "android.permission.health.READ_DISTANCE",
                "android.permission.health.READ_EXERCISE",
            ),
            removed,
        )
        // 앱 구성 요소(화면·서비스·받는 곳)는 판마다 지우지 않는다. 뒤에서 올리기 서비스의 앞쪽 서비스 종류 속성만 지운다.
        // HLTH-걷기만 예외: 권한 설명 화면 두 입구(화면·별칭)와 앱 보기 목록 세 패키지를 판에서 지운다(그 밖 구성 요소는 그대로).
        val removedParts = Regex("""<(activity|activity-alias|package) android:name="([^"]+)" tools:node="remove" />""").findAll(text).map { it.groupValues[1] + ":" + it.groupValues[2] }.toSet()
        assertEquals(
            setOf(
                "activity:.HealthRationaleActivity", "activity-alias:ViewPermissionUsageActivity",
                "package:com.google.android.apps.healthdata", "package:com.sec.android.app.shealth",
                "package:com.garmin.android.apps.connectmobile",
            ),
            removedParts,
        )
        val rest = Regex("""<(activity|activity-alias) android:name="[^"]+" tools:node="remove" />""").replace(text, "")
        assertFalse(rest.contains("<activity") || text.contains("<receiver") || text.contains("<provider"))
        assertFalse(Regex("""<service[^>]*tools:node=""").containsMatchIn(text))
        val stripped = Regex("""<service\s+android:name="([^"]+)"\s+tools:remove="android:foregroundServiceType" />""").findAll(text).map { it.groupValues[1] }.toSet()
        assertEquals(setOf("androidx.work.impl.foreground.SystemForegroundService"), stripped)
        // 앱 안 녹음은 두 판 모두에서 없앴다: 녹음 서비스·앞쪽 서비스(마이크)는 main에도 없다. 마이크 권한은 받아쓰기(VoiceLive)와 영어 말하기(WebMic)에만, github 판만.
        assertFalse(text.contains("RecorderService"))
        assertFalse(text.contains("MICROPHONE"))
        val main = File("src/main/AndroidManifest.xml").readText()
        assertEquals(1, Regex("android\\.permission\\.RECORD_AUDIO").findAll(main).count())
        assertFalse(main.contains("FOREGROUND_SERVICE_MICROPHONE"))
        assertFalse(main.contains("RecorderService"))
    }

    @Test
    fun onlyTheGithubFlavorTakesOurWebAddresses() {
        // 요청 5180: https 주소를 받는 문은 src/github 매니페스트 한 곳, 호스트·경로는 정확히 이것만.
        val text = File("src/github/AndroidManifest.xml").readText().replace(Regex("<!--.*?-->", RegexOption.DOT_MATCHES_ALL), "")
        fun all(name: String) = Regex("""<data android:$name="([^"]+)" />""").findAll(text).map { it.groupValues[1] }.toList()
        assertEquals(listOf("https"), all("scheme"))
        assertEquals(ShellRules.LINK_HOSTS, all("host").toSet())
        assertEquals(listOf("/work/app/"), all("path"))
        assertEquals(5, Regex("<data ").findAll(text).count())
        assertEquals(1, Regex("<intent-filter").findAll(text).count())
        assertTrue(text.contains("""<intent-filter android:autoVerify="true">"""))
        assertFalse(text.contains("uses-permission"))
        for (other in listOf("src/main/AndroidManifest.xml", "src/play/AndroidManifest.xml")) {
            assertFalse(other, File(other).readText().contains("android:scheme=\"https\""))
        }
    }
}
