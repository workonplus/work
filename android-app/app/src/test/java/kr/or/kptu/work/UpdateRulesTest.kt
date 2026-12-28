package kr.or.kptu.work

import kr.or.kptu.work.UpdateRules.Archive
import kr.or.kptu.work.UpdateRules.Go
import kr.or.kptu.work.UpdateRules.Phase
import kr.or.kptu.work.UpdateRules.Release
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class UpdateRulesTest {
    private val base = "https://github.com/workonplus/work/releases/download/phone-app-v"
    private val sha = "8a6918ad868b95bbec9ed9e1fef8bd1305584e8cfa0125ebf586f89de89cec2a"
    private val rel = Release("0.3.9", base + "0.3.9/web2-phone-0.3.9.apk", 7_930_188, sha)

    private fun releaseJson(tag: String, url: String, size: Long = 7_930_188, draft: Boolean = false, pre: Boolean = false, digest: String = "sha256:$sha") =
        """{"tag_name":"$tag","draft":$draft,"prerelease":$pre,"assets":[{"name":"x.apk","size":$size,"digest":"$digest","browser_download_url":"$url"}]}"""

    // UPDKEEP(0.5.54): 앱 새 판 설치는 앱이 뒤에 30분 머문 뒤에만(웹 화면 새 판 바꾸기와 같은 30분). 잠깐 다녀오면 앱이 닫히지 않는다.
    @Test fun 뒤에_머문_뒤_설치는_30분() {
        assertEquals(30L, UpdateRules.BACKGROUND_DELAY_MIN)
        // 시험은 android-app/app에서 돈다(위 MainActivity 읽기와 같은 자리). 저장소 맨 위 app/ 은 두 칸 위.
        assertTrue(File("../../app/version-notice.js").readText().contains("AWAY_SWAP_MS=30*60*1000"))
    }

    // ── 허용 주소 ──

    @Test fun 릴리스_고르기_우리_저장소_phone_app_자산만() {
        val json = "[" + listOf(
            releaseJson("phone-app-v0.3.9", base + "0.3.9/web2-phone-0.3.9.apk"),
            releaseJson("phone-app-v0.4.0", "https://github.com/other/work/releases/download/phone-app-v0.4.0/web2-phone-0.4.0.apk"),
            releaseJson("phone-app-v0.5.0", base + "0.5.0/web2-phone-0.5.0.apk", draft = true),
            releaseJson("phone-app-v0.6.0", base + "0.6.0/web2-phone-0.6.0.apk", pre = true),
            releaseJson("basket-pc-v9.0.0", base + "9.0.0/web2-phone-9.0.0.apk"),
            releaseJson("phone-app-v0.3.7", base + "0.3.7/web2-phone-0.3.7.apk"),
        ).joinToString(",") + "]"
        val r = UpdateRules.pick(json, "0.3.8")
        assertEquals(rel, r)
        assertNull(UpdateRules.pick(json, "0.3.9"))
        assertNull(UpdateRules.pick("not json", "0.3.8"))
        // 크기가 없거나 0·너무 크면 고르지 않는다. digest가 이상하면 sha256 없이(크기·서명·버전으로) 본다.
        assertNull(UpdateRules.pick("[" + releaseJson("phone-app-v0.3.9", rel.url, size = 0) + "]", "0.3.8"))
        assertNull(UpdateRules.pick("[" + releaseJson("phone-app-v0.3.9", rel.url, size = UpdateRules.MAX_APK_BYTES + 1) + "]", "0.3.8"))
        assertNull(UpdateRules.pick("[" + releaseJson("phone-app-v0.3.9", rel.url, digest = "md5:abc") + "]", "0.3.8")!!.sha256)
    }

    @Test fun 넘김_대상_허용_목록() {
        assertTrue(UpdateRules.isAllowedRedirect("https://objects.githubusercontent.com/github-production-release-asset-1/abc?sig=x"))
        assertTrue(UpdateRules.isAllowedRedirect("https://release-assets.githubusercontent.com/a/b"))
        assertFalse(UpdateRules.isAllowedRedirect("http://objects.githubusercontent.com/a"))
        assertFalse(UpdateRules.isAllowedRedirect("https://objects.githubusercontent.com.evil.example/a"))
        assertFalse(UpdateRules.isAllowedRedirect("https://evil.example/objects.githubusercontent.com"))
        assertFalse(UpdateRules.isAllowedRedirect("https://x@objects.githubusercontent.com/a"))
        assertFalse(UpdateRules.isAllowedRedirect("https://objects.githubusercontent.com:8443/a"))
        assertFalse(UpdateRules.isAllowedRedirect("https://raw.githubusercontent.com/a"))
        assertFalse(UpdateRules.isAllowedRedirect(null))
    }

    @Test fun 넘김_다음_주소() {
        val cdn = "https://objects.githubusercontent.com/github-production-release-asset/1?x=1"
        assertEquals(cdn, UpdateRules.nextHop(rel.url, cdn, rel))
        assertEquals(rel.url, UpdateRules.nextHop(rel.url, rel.url, rel))
        assertNull(UpdateRules.nextHop(rel.url, "https://evil.example/a.apk", rel))
        assertNull(UpdateRules.nextHop(rel.url, "/workonplus/work/releases/download/phone-app-v0.3.9/other.apk", rel))
        assertNull(UpdateRules.nextHop(rel.url, "/other/x.apk", rel))
        assertNull(UpdateRules.nextHop(rel.url, null, rel))
        assertNull(UpdateRules.nextHop(cdn, "javascript:alert(1)", rel))
        assertTrue(UpdateRules.firstHopOk(rel))
        assertFalse(UpdateRules.firstHopOk(rel.copy(url = "https://evil.example/web2-phone-0.3.9.apk")))
        assertFalse(UpdateRules.firstHopOk(rel.copy(version = "0.4.0")))
    }

    // ── 크기·버전·서명 ──

    @Test fun 크기와_sha256() {
        assertTrue(UpdateRules.lengthOk(rel, -1))
        assertTrue(UpdateRules.lengthOk(rel, rel.size))
        assertFalse(UpdateRules.lengthOk(rel, rel.size + 1))
        assertFalse(UpdateRules.overflow(rel, rel.size))
        assertTrue(UpdateRules.overflow(rel, rel.size + 1))
        assertTrue(UpdateRules.fileOk(rel, rel.size, sha))
        assertTrue(UpdateRules.fileOk(rel, rel.size, sha.uppercase()))
        assertFalse(UpdateRules.fileOk(rel, rel.size - 1, sha))
        assertFalse(UpdateRules.fileOk(rel, rel.size, "0".repeat(64)))
        assertFalse(UpdateRules.fileOk(rel, rel.size, null))
        assertTrue(UpdateRules.fileOk(rel.copy(sha256 = null), rel.size, null))
        assertEquals(sha, UpdateRules.sha256Of("sha256:${sha.uppercase()}"))
        assertNull(UpdateRules.sha256Of("sha1:abc"))
    }

    @Test fun 받은_APK_앱ID_버전_확인() {
        val ok = Archive("kr.or.kptu.work", "0.3.9", 39)
        assertTrue(UpdateRules.archiveOk(ok, "0.3.9", "0.3.8", 38))
        assertTrue(UpdateRules.archiveOk(ok, null, "0.3.8", 38))
        assertFalse(UpdateRules.archiveOk(ok.copy(packageName = "kr.or.kptu.evil"), "0.3.9", "0.3.8", 38))
        assertFalse(UpdateRules.archiveOk(ok.copy(versionName = "0.4.0"), "0.3.9", "0.3.8", 38))
        assertFalse(UpdateRules.archiveOk(ok.copy(versionCode = 38), "0.3.9", "0.3.8", 38))
        assertFalse(UpdateRules.archiveOk(ok.copy(versionName = "0.3.8"), null, "0.3.8", 38))
        assertFalse(UpdateRules.archiveOk(null, "0.3.9", "0.3.8", 38))
        assertEquals("0.3.9", UpdateRules.versionFromFileName("web2-phone-0.3.9.apk"))
        assertNull(UpdateRules.versionFromFileName("web2-phone-0.3.9.apk.part"))
        assertNull(UpdateRules.versionFromFileName("other.apk"))
    }

    @Test fun 서명_비교() {
        val mine = listOf(sha)
        assertTrue(UpdateRules.sameSigner(mine, listOf(sha.uppercase())))
        assertFalse(UpdateRules.sameSigner(mine, listOf("1".repeat(64))))
        assertFalse(UpdateRules.sameSigner(mine, listOf(sha, "1".repeat(64))))
        assertFalse(UpdateRules.sameSigner(mine, emptyList()))
        assertFalse(UpdateRules.sameSigner(mine, null))
        assertFalse(UpdateRules.sameSigner(null, mine))
        assertFalse(UpdateRules.sameSigner(listOf("not-a-digest"), listOf("not-a-digest")))
    }

    // ── 언제 설치하나 ──

    @Test fun 녹음_기다림_단계는_없음() {
        // 앱 안 녹음은 2026-12-09 사용자 결정으로 없앴다: 녹음 끝을 기다리는 단계·안내 줄이 남지 않는다.
        assertFalse(Go.entries.any { it.name.contains("RECORD") })
        assertFalse(Phase.entries.any { it.name.contains("RECORD") })
        for (p in Phase.entries) assertFalse(p.name, UpdateRules.barText(p, "0.3.9")?.first.orEmpty().contains("녹음"))
    }

    @Test fun 설치_허용_화면_앞뒤() {
        assertEquals(Go.NEED_PERMISSION, UpdateRules.decide(canInstall = false, inForeground = false, userAsked = true))
        assertEquals(Go.WAIT_BACKGROUND, UpdateRules.decide(canInstall = true, inForeground = true, userAsked = false))
        assertEquals(Go.INSTALL, UpdateRules.decide(canInstall = true, inForeground = true, userAsked = true))
        assertEquals(Go.INSTALL, UpdateRules.decide(canInstall = true, inForeground = false, userAsked = false))
        assertFalse(UpdateRules.askNoUserAction(30))
        assertTrue(UpdateRules.askNoUserAction(31))
    }

    @Test fun 실패하면_브라우저_받기() {
        assertEquals("앱 새 버전 0.3.9" to "받기", UpdateRules.barText(Phase.FAILED, "0.3.9"))
        assertNull(UpdateRules.barText(Phase.IDLE, "0.3.9"))
        assertEquals("허용하기", UpdateRules.barText(Phase.NEED_PERMISSION, "0.3.9")!!.second)
        assertEquals("업데이트", UpdateRules.barText(Phase.CONFIRM, "0.3.9")!!.second)
        assertEquals("WORK ON+ 0.3.9 받는 중", UpdateRules.noteText(Phase.DOWNLOADING, "0.3.9"))
        assertEquals("WORK ON+ 0.3.9 설치 중", UpdateRules.noteText(Phase.INSTALLING, "0.3.9"))
        assertNull(UpdateRules.noteText(Phase.FAILED, "0.3.9"))
        // 화면: [받기]·그 밖의 상태는 브라우저로 APK 주소를 연다(예전 길).
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertTrue(main.contains("else -> updateUrl?.let { openView(Uri.parse(it)) }"))
    }

    // ── 토큰 없음·매니페스트 ──

    @Test fun 업데이트는_토큰_로그인을_쓰지_않음() {
        val src = File("src/main/java/kr/or/kptu/work/AppUpdater.kt").readText() + File("src/main/java/kr/or/kptu/work/UpdateCheck.kt").readText()
        for (word in listOf("Authorization", "access_token", "refresh_token", "WidgetHub", "Log.")) assertFalse(word, src.contains(word))
        // 자동 넘김을 끄고 한 번씩 허용 목록으로 본다.
        assertTrue(src.contains(".followRedirects(false)"))
        assertTrue(src.contains("UpdateRules.nextHop("))
    }

    @Test fun 매니페스트_업데이트_받는_곳은_내보내지_않음() {
        val f = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        val root = f.newDocumentBuilder().parse(File("src/main/AndroidManifest.xml")).documentElement
        val ns = "http://schemas.android.com/apk/res/android"
        val list = root.getElementsByTagName("receiver")
        val r = (0 until list.length).map { list.item(it) as Element }.firstOrNull { it.getAttributeNS(ns, "name") == ".UpdateReceiver" }
        assertNotNull(r)
        assertEquals("false", r!!.getAttributeNS(ns, "exported"))
        val actions = r.getElementsByTagName("action")
        assertEquals(listOf("android.intent.action.MY_PACKAGE_REPLACED"), (0 until actions.length).map { (actions.item(it) as Element).getAttributeNS(ns, "name") })
    }

    // ── S68-15: 다시 앞에 나올 때 새 판 확인 ──

    @Test fun 다시확인_처음은_바로() {
        assertTrue(UpdateRules.shouldCheck(now = 1_000L, lastAt = 0L, running = false, force = false))
        assertTrue(UpdateRules.shouldCheck(now = 1_000L, lastAt = 900L, running = false, force = true))
    }

    @Test fun 다시확인_10분_지나야() {
        val t0 = 1_700_000_000_000L
        val min = 60_000L
        assertFalse(UpdateRules.shouldCheck(t0 + 9 * min, t0, running = false, force = false))
        assertFalse(UpdateRules.shouldCheck(t0 + 10 * min - 1, t0, running = false, force = false))
        assertTrue(UpdateRules.shouldCheck(t0 + 10 * min, t0, running = false, force = false))
        assertTrue(UpdateRules.shouldCheck(t0 + 60 * min, t0, running = false, force = false))
    }

    @Test fun 다시확인_확인중이면_안함() {
        val t0 = 1_700_000_000_000L
        assertFalse(UpdateRules.shouldCheck(t0 + 3_600_000L, t0, running = true, force = false))
        assertFalse(UpdateRules.shouldCheck(t0, 0L, running = true, force = true))
    }

    @Test fun 다시확인_시계가_뒤로가면_다시() {
        assertTrue(UpdateRules.shouldCheck(now = 1_000L, lastAt = 5_000L, running = false, force = false))
    }

    @Test fun 같은판_다시찾으면_건너뜀() {
        assertTrue(UpdateRules.sameRelease("0.5.21", Phase.DOWNLOADING, "0.5.21"))
        assertTrue(UpdateRules.sameRelease("0.5.21", Phase.READY, "0.5.21"))
        assertTrue(UpdateRules.sameRelease("0.5.21", Phase.FAILED, "0.5.21"))
        assertFalse(UpdateRules.sameRelease("0.5.21", Phase.IDLE, "0.5.21"))
        assertFalse(UpdateRules.sameRelease("0.5.21", Phase.READY, "0.5.22"))
        assertFalse(UpdateRules.sameRelease(null, Phase.IDLE, "0.5.21"))
    }

    // ── S69-34 계정 메뉴 [업데이트 확인] 다리 ──

    @Test fun 업데이트확인_다리_묻기와_답() {
        assertEquals(UpdateRules.Ask.CHECK, UpdateRules.ask("update:check"))
        assertEquals(UpdateRules.Ask.GET, UpdateRules.ask("update:get"))
        assertNull(UpdateRules.ask("update:other"))
        assertNull(UpdateRules.ask(null))
        assertEquals("update:new:0.3.9", UpdateRules.answer(false, rel, "0.3.8"))
        assertEquals("update:latest:0.3.9", UpdateRules.answer(false, null, "0.3.9"))
        assertEquals("update:fail", UpdateRules.answer(true, null, "0.3.9"))
        assertEquals("market://details?id=com.workonplus.app", UpdateRules.storeUri("com.workonplus.app"))
        assertEquals("https://play.google.com/store/apps/details?id=com.workonplus.app", UpdateRules.storeWebUrl("com.workonplus.app"))
    }

    // ── 새 판은 이 저장소 한 곳에서만 ──

    @Test fun 릴리스_고르기_이_저장소_자산만_받고_다른_주인은_거절() {
        val newBase = "https://github.com/workonplus/work/releases/download/phone-app-v"
        val json = "[" + listOf(
            releaseJson("phone-app-v0.5.55", newBase + "0.5.55/web2-phone-0.5.55.apk"),
            releaseJson("phone-app-v0.6.0", "https://github.com/workonplus2/work/releases/download/phone-app-v0.6.0/web2-phone-0.6.0.apk"),
            releaseJson("phone-app-v0.7.0", "https://github.com/someone/work/releases/download/phone-app-v0.7.0/web2-phone-0.7.0.apk"),
        ).joinToString(",") + "]"
        val picked = UpdateRules.pick(json, "0.5.54")
        assertNotNull(picked)
        assertEquals("0.5.55", picked!!.version)
        assertEquals(newBase + "0.5.55/web2-phone-0.5.55.apk", picked.url)
        // 옛 계정 자산은 받지 않는다.
        assertNull(UpdateRules.pick("[" + releaseJson("phone-app-v0.5.55", "https://github.com/$OLD/work/releases/download/phone-app-v0.5.55/web2-phone-0.5.55.apk") + "]", "0.5.54"))
    }

    @Test fun 자산의_넘김은_파일_저장소와_같은_주소만() {
        val r = Release("0.5.55", "https://github.com/workonplus/work/releases/download/phone-app-v0.5.55/web2-phone-0.5.55.apk", 100, null)
        assertTrue(UpdateRules.firstHopOk(r))
        val cdn = "https://release-assets.githubusercontent.com/x?sig=1"
        assertEquals(cdn, UpdateRules.nextHop(r.url, cdn, r))
        assertNull(UpdateRules.nextHop(r.url, "https://github.com/$OLD/work/releases/download/phone-app-v0.5.55/web2-phone-0.5.55.apk", r))
        assertNull(UpdateRules.nextHop(r.url, "https://evil.example/a.apk", r))
    }

    @Test fun 릴리스_목록_확인은_넘김을_따라가지_않고_정해진_주소_하나만() {
        assertEquals("https://api.github.com/repos/workonplus/work/releases?per_page=50", UpdateRules.RELEASES_URL)
        val src = File("src/main/java/kr/or/kptu/work/UpdateCheck.kt").readText()
        assertTrue(src.contains("instanceFollowRedirects = false"))
        assertEquals(1, Regex("URL\\(").findAll(src.substringAfter("fun ask(")).count())
        assertTrue(src.contains("URL(UpdateRules.RELEASES_URL)"))
        assertTrue(src.contains("if (conn.responseCode != 200) return Result(true, null)"))
    }

    private companion object {
        const val OLD = "mj880616"
    }
}
