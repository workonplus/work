package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ShellRulesTest {
    @Test
    fun homeIsTheNewWeb2Address() {
        // DOMAIN-workonplus 1단계(0.5.17부터): 처음 여는 주소·위젯 Origin은 WORK ON+ 주소 workonplus.com.
        assertEquals("https://workonplus.com/work/app/", ShellRules.HOME)
        assertEquals("https://workonplus.com", WidgetRules.ORIGIN)
        assertTrue(ShellRules.isInternalApp(ShellRules.HOME))
        assertTrue("https://workonplus.com" in ShellRules.ALLOWED_ORIGINS)
        assertTrue("https://bokdoong.com" in ShellRules.ALLOWED_ORIGINS)
        assertEquals(
            setOf("https://workonplus.com", "https://bokdoong.com", "https://nojoplus.com", "https://desk.bokdoong.com", "https://work.bokdoong.com", "https://workonplus.github.io"),
            ShellRules.ALLOWED_ORIGINS,
        )
    }

    @Test
    fun newAddressStaysInsideTheApp() {
        // DOMAIN-nojoplus 1단계: nojoplus.com도 앱 안(옛 링크).
        assertTrue(ShellRules.isInternalApp("https://nojoplus.com/work/app/"))
        assertTrue(ShellRules.isInternalApp("https://nojoplus.com/work/app/?view=basket"))
        assertTrue(ShellRules.isInternalApp("https://nojoplus.com/"))
        assertTrue(ShellRules.isInternalApp("https://NOJOPLUS.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://nojoplus.com/s/abc123"))
        assertFalse(ShellRules.isInternalApp("https://nojoplus.com/work/about/"))
        assertFalse(ShellRules.isInternalApp("http://nojoplus.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://www.nojoplus.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://nojoplus.com.evil.example/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://app.nojoplus.com/work/app/"))
    }

    @Test
    fun nojoplusAppAddressMovesToWorkon() {
        // DOMAIN-workonplus: nojoplus.com 앱 자리는 안내 한 장이 되므로 앱은 같은 경로·질의의 새 주소를 연다.
        assertEquals("https://workonplus.com/work/app/", ShellRules.movedToHome("https://nojoplus.com/"))
        assertEquals("https://workonplus.com/work/app/", ShellRules.movedToHome("https://nojoplus.com"))
        assertEquals("https://workonplus.com/work/app/?view=tasks", ShellRules.movedToHome("https://nojoplus.com/work/app?view=tasks"))
        assertEquals("https://workonplus.com/work/app/?view=calendar&day=2026-11-01", ShellRules.movedToHome("https://nojoplus.com/work/app/?view=calendar&day=2026-11-01"))
        assertEquals("https://workonplus.com/work/app/login/?return=x#a", ShellRules.movedToHome("https://NOJOPLUS.com/work/app/login/?return=x#a"))
        // 그 밖은 그대로(null): 다른 호스트, 짧은 주소·about, http, 닮은 호스트.
        assertNull(ShellRules.movedToHome("https://workonplus.com/work/app/"))
        // S68-01: bokdoong.com·desk·work의 앱 주소도 workonplus.com으로 바꿔 연다(알림·위젯·공유로 들어온 옛 링크).
        assertEquals("https://workonplus.com/work/app/", ShellRules.movedToHome("https://bokdoong.com/work/app/"))
        assertEquals("https://workonplus.com/work/app/", ShellRules.movedToHome("https://bokdoong.com/"))
        assertEquals("https://workonplus.com/work/app/?view=basket&share=abc", ShellRules.movedToHome("https://bokdoong.com/work/app/?view=basket&share=abc"))
        assertEquals("https://workonplus.com/work/app/?view=reports#x", ShellRules.movedToHome("https://desk.bokdoong.com/work/app/?view=reports#x"))
        assertEquals("https://workonplus.com/work/app/", ShellRules.movedToHome("https://desk.bokdoong.com/"))
        assertEquals("https://workonplus.com/work/app/?view=calendar", ShellRules.movedToHome("https://work.bokdoong.com/work/app/?view=calendar"))
        assertNull(ShellRules.movedToHome("https://work.bokdoong.com/"))
        assertNull(ShellRules.movedToHome("https://work.bokdoong.com/work/share/?s=abc"))
        assertNull(ShellRules.movedToHome("https://bokdoong.com/s/abc123"))
        assertNull(ShellRules.movedToHome("https://bokdoong.com.evil.example/work/app/"))
        assertNull(ShellRules.movedToHome("https://nojoplus.com/s/abc123"))
        assertNull(ShellRules.movedToHome("https://nojoplus.com/work/about/"))
        assertNull(ShellRules.movedToHome("http://nojoplus.com/work/app/"))
        assertNull(ShellRules.movedToHome("https://www.nojoplus.com/work/app/"))
        assertNull(ShellRules.movedToHome("https://nojoplus.com.evil.example/work/app/"))
        assertNull(ShellRules.movedToHome(null))
    }

    @Test
    fun workonAddressIsHomeAndStaysInside() {
        // DOMAIN-workonplus 1단계: WORK ON+ 주소. 짧은 주소·about은 바깥, www·http·닮은 호스트는 바깥.
        assertTrue(ShellRules.isInternalApp("https://workonplus.com/work/app/"))
        assertTrue(ShellRules.isInternalApp("https://workonplus.com/work/app/?view=calendar"))
        assertTrue(ShellRules.isInternalApp("https://workonplus.com/"))
        assertTrue(ShellRules.isInternalApp("https://WORKONPLUS.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://workonplus.com/s/abc123"))
        assertFalse(ShellRules.isInternalApp("https://workonplus.com/work/about/"))
        assertFalse(ShellRules.isInternalApp("http://workonplus.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://www.workonplus.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://workonplus.com.evil.example/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://app.workonplus.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://workonplus.com:8443/work/app/"))
    }

    @Test
    fun internalAppAddresses() {
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com/work/app/"))
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com/work/app/?view=basket"))
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com/work/app/native-callback.html?native=android"))
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com/work/app"))
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com/"))
        assertTrue(ShellRules.isInternalApp("https://bokdoong.com"))
        assertTrue(ShellRules.isInternalApp("https://BOKDOONG.com/work/app/"))
        // 넘김(302) 기간: 옛 주소도 앱 안에 둔다(넘어간 bokdoong.com도 안쪽이라 브라우저 탭이 뜨지 않는다).
        assertTrue(ShellRules.isInternalApp("https://desk.bokdoong.com/work/app/"))
        assertTrue(ShellRules.isInternalApp("https://desk.bokdoong.com/work/app/?view=basket"))
        assertTrue(ShellRules.isInternalApp("https://desk.bokdoong.com/"))
        assertTrue(ShellRules.isInternalApp("https://work.bokdoong.com/work/app/"))
        // github.io는 이 저장소 단체의 주소 하나만(비슷한 이름은 바깥).
        assertTrue(ShellRules.isInternalApp("https://workonplus.github.io/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://workonplus.github.io/"))
        assertFalse(ShellRules.isInternalApp("https://workonplus2.github.io/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://evil.workonplus.github.io/work/app/"))
        assertTrue(ShellRules.isInternalApp("https://DESK.bokdoong.com/work/app"))
    }

    @Test
    fun outsideAddresses() {
        // bokdoong.com의 Web2 밖 경로: Web1 공개 페이지(/p/ 등), 공유 짧은 주소(/s/), /work/ 아래 Web1·공유 페이지.
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/p/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/s/abc123"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/work/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/work/press/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/work/share/?t=x"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com/work/apps/"))
        assertFalse(ShellRules.isInternalApp("http://bokdoong.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com:8443/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com@evil.example/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://evil.bokdoong.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://read.bokdoong.com/"))
        assertFalse(ShellRules.isInternalApp("https://arsenal.bokdoong.com/"))
        assertFalse(ShellRules.isInternalApp("https://notbokdoong.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://bokdoong.com.evil.example/work/app/"))
        // 공유 페이지는 Web2와 다른 주소에 둔다(설계 4.3절) → 바깥.
        assertFalse(ShellRules.isInternalApp("https://work.bokdoong.com/work/share/"))
        assertFalse(ShellRules.isInternalApp("https://work.bokdoong.com/work/share/?s=abc"))
        assertTrue(ShellRules.opensOutside("https://work.bokdoong.com/work/share/?t=x"))
        assertTrue(ShellRules.opensOutside("https://bokdoong.com/s/abc123"))
        assertFalse(ShellRules.isInternalApp("http://desk.bokdoong.com/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://desk.bokdoong.com/work/apps/"))
        assertFalse(ShellRules.isInternalApp("https://desk.bokdoong.com/p/"))
        assertFalse(ShellRules.isInternalApp("https://work.bokdoong.com/"))
        assertFalse(ShellRules.isInternalApp("https://desk.bokdoong.com.evil.example/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://desk.bokdoong.com@evil.example/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://desk.bokdoong.com:8443/work/app/"))
        assertFalse(ShellRules.isInternalApp("https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/authorize?provider=google"))
        assertFalse(ShellRules.isInternalApp("javascript:alert(1)"))
        assertFalse(ShellRules.isInternalApp(null))
        assertFalse(ShellRules.isInternalApp("not a url"))
        assertTrue(ShellRules.opensOutside("https://accounts.google.com/"))
        assertTrue(ShellRules.opensOutside("https://bokdoong.com/work/app/file?external=1"))
        assertFalse(ShellRules.opensOutside("https://bokdoong.com/work/app/?external=0"))
        assertFalse(ShellRules.opensOutside("https://bokdoong.com/work/app/?view=calendar"))
        assertTrue(ShellRules.opensOutside("https://desk.bokdoong.com/work/app/file?external=1"))
        assertFalse(ShellRules.opensOutside("https://desk.bokdoong.com/work/app/?external=0"))
    }

    @Test
    fun loginReturnPassesOnlyKnownValues() {
        assertEquals(
            "https://workonplus.com/work/app/?handoff=abc.DEF_12-3",
            ShellRules.homeForReturn("kptuwork://auth?handoff=abc.DEF_12-3"),
        )
        assertEquals(
            "https://workonplus.com/work/app/?google=connected",
            ShellRules.homeForReturn("kptuwork://auth?google=connected&access_token=x&refresh_token=y"),
        )
        assertEquals(
            "https://workonplus.com/work/app/?google=error&reason=a+b",
            ShellRules.homeForReturn("kptuwork://auth?google=error&reason=a%20b"),
        )
        assertEquals(ShellRules.HOME, ShellRules.homeForReturn("kptuwork://auth?payload=secret"))
        assertEquals(ShellRules.HOME, ShellRules.homeForReturn("kptuwork://other?handoff=abc"))
        assertEquals(ShellRules.HOME, ShellRules.homeForReturn("https://evil.example/?handoff=abc"))
        assertEquals(ShellRules.HOME, ShellRules.homeForReturn("kptuwork://auth?handoff=" + "a".repeat(5000)))
        assertTrue(ShellRules.isAppReturn("kptuwork://auth?handoff=1"))
        assertFalse(ShellRules.isAppReturn("kptuwork://evil?handoff=1"))
    }

    @Test
    fun barColors() {
        assertEquals(0xFFF3F1EA.toInt(), ShellRules.parseColor("#f3f1ea"))
        assertEquals(0xFF161613.toInt(), ShellRules.parseColor(" #161613 "))
        assertEquals(0xFFFFFFFF.toInt(), ShellRules.parseColor("#fff"))
        assertNull(ShellRules.parseColor("red"))
        assertNull(ShellRules.parseColor("#12345"))
        assertNull(ShellRules.parseColor("url(x)"))
        assertNull(ShellRules.parseColor(null))
        assertTrue(ShellRules.isLight(ShellRules.parseColor("#f3f1ea")!!))
        assertTrue(ShellRules.isLight(ShellRules.parseColor("#eef6fd")!!))
        assertFalse(ShellRules.isLight(ShellRules.parseColor("#161613")!!))
    }

    @Test
    fun versions() {
        assertTrue(ShellRules.isNewer("0.2.1", "0.2.0"))
        assertTrue(ShellRules.isNewer("0.10.0", "0.9.9"))
        assertTrue(ShellRules.isNewer("1.0.0", "0.99.99"))
        assertFalse(ShellRules.isNewer("0.2.0", "0.2.0"))
        assertFalse(ShellRules.isNewer("0.1.13", "0.2.0"))
        assertFalse(ShellRules.isNewer("0.2", "0.1.0"))
        assertFalse(ShellRules.isNewer("0.3.0-beta", "0.2.0"))
        assertEquals("0.3.0", ShellRules.versionFromTag("phone-app-v0.3.0"))
        assertNull(ShellRules.versionFromTag("basket-pc-v0.3.0"))
        assertNull(ShellRules.versionFromTag("phone-app-vlatest"))
    }

    @Test
    fun onlyThisRepositoryApk() {
        val base = "https://github.com/workonplus/work/releases/download/phone-app-v0.3.0/"
        assertTrue(ShellRules.isTrustedApk(base + "web2-phone-0.3.0.apk", "0.3.0"))
        assertFalse(ShellRules.isTrustedApk(base + "web2-phone-0.3.0.zip", "0.3.0"))
        assertFalse(ShellRules.isTrustedApk(base + "../x.apk", "0.3.0"))
        assertFalse(ShellRules.isTrustedApk(base + "a/b.apk", "0.3.0"))
        assertFalse(ShellRules.isTrustedApk(base + "web2-phone-0.3.0.apk", "0.3.1"))
        assertFalse(ShellRules.isTrustedApk("https://github.com/other/work/releases/download/phone-app-v0.3.0/a.apk", "0.3.0"))
        assertFalse(ShellRules.isTrustedApk(null, "0.3.0"))
    }

    /** 옛 개인 계정의 주소는 안쪽이 아니고, 다리 출처도 새 판 받기 주소도 아니다. */
    @Test
    fun oldOwnerIsOutside() {
        val old = "mj880616"
        for (path in listOf("/", "/work/app/", "/work/app/?view=files", "/work/app/login/"))
            assertFalse(path, ShellRules.isInternalApp("https://$old.github.io$path"))
        assertNull(ShellRules.movedToHome("https://$old.github.io/work/app/"))
        assertFalse("https://$old.github.io" in ShellRules.ALLOWED_ORIGINS)
        assertFalse("$old.github.io" in ShellRules.INTERNAL_HOSTS)
        assertNull(ShellRules.shareRequest("https://$old.github.io/work/app/__share/$shareId/0"))
        val file = "phone-app-v0.5.55/web2-phone-0.5.55.apk"
        assertFalse(ShellRules.isTrustedApk("https://github.com/$old/work/releases/download/$file", "0.5.55"))
        // 앱 원문 어디에도 옛 계정 이름이 없다.
        val main = File("src/main/java/kr/or/kptu/work")
        val hits = main.walkTopDown().filter { it.extension == "kt" && it.readText().contains(old) }.map { it.name }.toList()
        assertEquals(emptyList<String>(), hits)
    }

    @Test
    fun trustedApkFromThisRepositoryOnly() {
        val file = "phone-app-v0.5.55/web2-phone-0.5.55.apk"
        assertTrue(ShellRules.isTrustedApk("https://github.com/workonplus/work/releases/download/$file", "0.5.55"))
        for (bad in listOf(
            "https://github.com/workonplus/other/releases/download/$file",
            "https://github.com/workonplus2/work/releases/download/$file",
            "https://github.com/xworkonplus/work/releases/download/$file",
            "https://github.com/WorkOnPlus/work/releases/download/$file",
            "https://github.com/someone/work/releases/download/$file",
            "https://github.com/workonplus/work/releases/download/phone-app-v0.5.56/web2-phone-0.5.55.apk",
            "https://github.com/workonplus/work/releases/download/$file/../x.apk",
            "https://evil.example/workonplus/work/releases/download/$file",
            "http://github.com/workonplus/work/releases/download/$file",
            "https://github.com.evil.example/workonplus/work/releases/download/$file",
        )) assertFalse(bad, ShellRules.isTrustedApk(bad, "0.5.55"))
        assertEquals("https://github.com/workonplus/work/releases/download/phone-app-v", ShellRules.RELEASE_DOWNLOAD_PREFIX)
    }

    /** intent:// 주소를 열 때 부품·선택자·실행 깃발을 모두 지운 뒤에만 연다. */
    @Test
    fun intentAddressIsStripped() {
        val body = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText().substringAfter("private fun openIntentUri(").substringBefore("startActivity(parsed)")
        for (line in listOf("parsed.component = null", "parsed.selector = null", "parsed.flags = 0", "parsed.addCategory(Intent.CATEGORY_BROWSABLE)")) assertTrue(line, body.contains(line))
    }

    private val shareId = "AbCdEfGhIjKlMnOpQrStUv"

    @Test
    fun shareRequestAddresses() {
        assertEquals(shareId to 0, ShellRules.shareRequest("https://bokdoong.com/work/app/__share/$shareId/0"))
        assertEquals(shareId to 2, ShellRules.shareRequest("https://bokdoong.com/__share/$shareId/2"))
        assertEquals(shareId to 0, ShellRules.shareRequest("https://desk.bokdoong.com/work/app/__share/$shareId/0"))
        assertEquals(shareId to 19, ShellRules.shareRequest("https://desk.bokdoong.com/__share/$shareId/19"))
        assertEquals(shareId to 3, ShellRules.shareRequest("https://work.bokdoong.com/work/app/__share/$shareId/3"))
        assertNull(ShellRules.shareRequest("http://desk.bokdoong.com/work/app/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest("https://evil.example/work/app/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest("https://evil.bokdoong.com/work/app/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest("http://bokdoong.com/work/app/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com:8443/work/app/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com/work/app/__share/short/0"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com/work/app/__share/$shareId/0?x=1"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com/work/app/__share/$shareId/100"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com/work/app/__share/$shareId/../0"))
        assertNull(ShellRules.shareRequest("https://desk.bokdoong.com/work/app/x/__share/$shareId/0"))
        assertNull(ShellRules.shareRequest(null))
        val home = "https://workonplus.com/work/app/"
        assertEquals("$home?view=reading&share=$shareId", ShellRules.shareHome(shareId, "reading"))
        assertEquals("$home?view=tasks&share=$shareId", ShellRules.shareHome(shareId, "task"))
        for (target in listOf("note", "basket", "trash")) assertEquals("$home?view=basket&pane=note&share=$shareId", ShellRules.shareHome(shareId, target))
        for (target in ShellRules.SHARE_TARGETS) assertTrue(ShellRules.isInternalApp(ShellRules.shareHome(shareId, target)))
    }

    @Test
    fun shareMessages() {
        assertEquals(ShellRules.ShareMessage.Get(null), ShellRules.shareMessage("share:get:"))
        assertEquals(ShellRules.ShareMessage.Get(shareId), ShellRules.shareMessage("share:get:$shareId"))
        assertEquals(ShellRules.ShareMessage.Done(shareId), ShellRules.shareMessage("share:done:$shareId"))
        assertEquals(ShellRules.ShareMessage.Back, ShellRules.shareMessage("share:back"))
        assertNull(ShellRules.shareMessage("share:get:'));alert(1)//"))
        assertNull(ShellRules.shareMessage("share:done:"))
        assertNull(ShellRules.shareMessage("bar:#fff"))
        assertNull(ShellRules.shareMessage(null))
    }

    @Test
    fun shareListJsonAndNames() {
        assertEquals("공유 파일 1", ShellRules.shareName(null, 0))
        assertEquals("a b c.pdf", ShellRules.shareName("a/b\nc.pdf", 0))
        assertEquals(200, ShellRules.shareName("가".repeat(300), 0).length)
        assertEquals("image/jpeg", ShellRules.shareMime("IMAGE/JPEG"))
        assertEquals("application/octet-stream", ShellRules.shareMime("image/*"))
        assertEquals("application/octet-stream", ShellRules.shareMime(null))
        assertEquals("\"a\\\"b\\\\c\\u003c\\u000a\"", ShellRules.jsonString("a\"b\\c<\n"))
        val json = ShellRules.shareListJson(shareId, "제목", "글", listOf(ShellRules.ShareMeta("사진.jpg", "image/jpeg", 10), ShellRules.ShareMeta("x", "application/pdf", -7)))
        assertEquals(
            "{\"id\":\"$shareId\",\"subject\":\"제목\",\"text\":\"글\",\"items\":[{\"i\":0,\"name\":\"사진.jpg\",\"type\":\"image/jpeg\",\"size\":10},{\"i\":1,\"name\":\"x\",\"type\":\"application/pdf\",\"size\":-1}]}",
            json,
        )
        val many = ShellRules.shareListJson(shareId, null, null, List(60) { ShellRules.ShareMeta("f", "text/plain", 1) })
        assertEquals(ShellRules.SHARE_MAX_ITEMS, Regex("\"i\":").findAll(many).count())
    }

    @Test
    fun shareTargets() {
        assertEquals("note", ShellRules.shareTarget("kr.or.kptu.work.ShareToNote"))
        assertEquals("task", ShellRules.shareTarget("kr.or.kptu.work.ShareToTask"))
        assertEquals("reading", ShellRules.shareTarget("kr.or.kptu.work.ShareToReadingOpen"))
        assertEquals("basket", ShellRules.shareTarget("kr.or.kptu.work.ShareToNews")) // 요청 4992: 없앤 칸
        assertEquals("reading", ShellRules.shareTarget("kr.or.kptu.work.ShareToReading"))
        assertEquals("basket", ShellRules.shareTarget("kr.or.kptu.work.MainActivity"))
        assertEquals("basket", ShellRules.shareTarget(null))
        assertEquals("basket", ShellRules.shareTarget("x.ShareToTrash"))
        val list = listOf(ShellRules.ShareMeta("a.png", "image/png", 3))
        assertTrue(ShellRules.shareListJson(shareId, null, "t", list, "note").endsWith("],\"target\":\"note\"}"))
        assertTrue(ShellRules.shareListJson(shareId, null, "t", list, "task").endsWith("],\"target\":\"task\"}"))
        assertTrue(ShellRules.shareListJson(shareId, null, "t", list, "reading").endsWith("],\"target\":\"reading\"}"))
        // 정리함·알 수 없는 값은 이전 모양 그대로(칸 없음).
        assertFalse(ShellRules.shareListJson(shareId, null, "t", list, "basket").contains("target"))
        assertFalse(ShellRules.shareListJson(shareId, null, "t", list, "\"evil").contains("target"))
    }

    @Test
    fun manifestShareAliases() {
        val manifest = java.io.File("src/main/AndroidManifest.xml").readText()
        assertTrue(manifest.contains("android:label=\"WORK ON+ 노트로 보내기\""))
        assertFalse(manifest.contains("노동조합+ 바구니"))
        for ((name, label) in listOf(ShellRules.SHARE_TO_NOTE to "WORK ON+ 노트", ShellRules.SHARE_TO_TASK to "WORK ON+ 할 일")) {
            val block = manifest.substringAfter("android:name=\".$name\"").substringBefore("</activity-alias>")
            assertTrue(name, block.contains("android:targetActivity=\".MainActivity\""))
            assertTrue(name, block.contains("android:label=\"$label\""))
            // 받는 것은 공유(SEND·SEND_MULTIPLE)뿐.
            val actions = Regex("action android:name=\"([^\"]+)\"").findAll(block).map { it.groupValues[1] }.toSet()
            assertEquals(setOf("android.intent.action.SEND", "android.intent.action.SEND_MULTIPLE"), actions)
        }
    }

    // ── 요청 5180: 밖에서 누른 웹2 주소 ──

    @Test
    fun outsideLinksAreRebuiltFromKnownNamesOnly() {
        val file = listOf("../../tests/fixtures/app-link-cases.tsv", "tests/fixtures/app-link-cases.tsv").map { java.io.File(it) }.first { it.exists() }
        val rows = file.readLines().filter { it.isNotBlank() && !it.startsWith("#") }.map { it.split("\t") }
        assertTrue(rows.size > 55)
        for ((address, want) in rows) {
            val got = when (val link = ShellRules.outsideLink(address)) {
                is ShellRules.Link.Place -> link.url
                ShellRules.Link.Home -> "home"
                ShellRules.Link.Browser -> "browser"
            }
            assertEquals(address, if (want.startsWith("?")) ShellRules.HOME + want else want, got)
            // 다시 지은 주소는 떠 있는 화면 안에서 옮길 수 있는 모양이다(통째로 다시 열지 않음).
            if (want.startsWith("?")) assertEquals(want, ShellRules.inPlaceQuery(got))
        }
        assertEquals(ShellRules.Link.Home, ShellRules.outsideLink(null))
        assertEquals(ShellRules.Link.Home, ShellRules.outsideLink(""))
        assertEquals(ShellRules.Link.Home, ShellRules.outsideLink("https://workonplus.com/work/app/?view=tasks&x=" + "a".repeat(5000)))
    }

    @Test
    fun aLinkPressedBeforeLoginIsOpenedAfterIt() {
        val note = "https://workonplus.com/work/app/?view=basket&note=00000000-0000-4000-8000-000000000011"
        assertEquals("$note&handoff=abc&reason=n1", ShellRules.homeForReturn("kptuwork://auth?handoff=abc&reason=n1", note))
        // 캘린더 연결 복귀와 모르는 주소에는 붙이지 않는다.
        assertEquals("https://workonplus.com/work/app/?google=connected", ShellRules.homeForReturn("kptuwork://auth?google=connected", note))
        assertEquals("https://workonplus.com/work/app/?handoff=abc", ShellRules.homeForReturn("kptuwork://auth?handoff=abc", "https://evil.example/work/app/?view=tasks"))
        assertEquals("https://workonplus.com/work/app/?handoff=abc", ShellRules.homeForReturn("kptuwork://auth?handoff=abc", "https://workonplus.com/work/app/?code=x"))
        assertEquals("https://workonplus.com/work/app/", ShellRules.homeForReturn("kptuwork://auth", note))
    }

    @Test
    fun theSameLinkIsHandledOnce() {
        val gate = ShellRules.LinkGate()
        assertTrue(gate.fresh("a", 1_000))
        assertFalse(gate.fresh("a", 1_500))
        assertTrue(gate.fresh("b", 1_600))
        assertTrue(gate.fresh("a", 1_700))
        assertTrue("잠시 뒤 다시 누르면 다시 연다", gate.fresh("a", 1_700 + ShellRules.REPEAT_MS))
        assertTrue(gate.mayReturn("c", 5_000))
        assertFalse("브라우저로 한 번만 돌려보낸다", gate.mayReturn("c", 5_001))
        assertFalse(gate.mayReturn("c", 5_000 + ShellRules.RETURN_MS - 1))
        assertTrue("다른 주소는 따로 센다", gate.mayReturn("d", 5_002))
        assertTrue("시간이 지나면 다시 돌려보낸다(나중의 연결·로그인 복귀)", gate.mayReturn("c", 5_000 + ShellRules.RETURN_MS))
        assertFalse(gate.mayReturn("c", 5_001 + ShellRules.RETURN_MS))
        assertTrue("시계가 뒤로 가면 옛 기억은 버린다", gate.mayReturn("c", 1_000))
    }

    @Test
    fun aWrongLinkLeavesTheOpenScreenAlone() {
        val place = ShellRules.outsideLink("https://workonplus.com/work/app/?view=basket&note=11111111-2222-3333-4444-555555555555")
        val wrong = ShellRules.outsideLink("https://workonplus.com/work/app/?view=basket&note=1")
        assertTrue(place is ShellRules.Link.Place)
        assertEquals(ShellRules.Link.Home, wrong)
        assertEquals((place as ShellRules.Link.Place).url, ShellRules.linkTarget(place, running = true))
        assertEquals(place.url, ShellRules.linkTarget(place, running = false))
        assertEquals("앱을 새로 켤 때는 첫 화면", ShellRules.HOME, ShellRules.linkTarget(wrong, running = false))
        assertNull("떠 있으면 보던 화면 그대로", ShellRules.linkTarget(wrong, running = true))
        // 로그인 복귀 값이 든 주소가 곧바로 또 오면(이미 한 번 돌려보냄) 떠 있는 화면을 바꾸지 않는다
        assertNull(ShellRules.linkTarget(ShellRules.Link.Browser, running = true))
        assertEquals(ShellRules.HOME, ShellRules.linkTarget(ShellRules.Link.Browser, running = false))
    }

    @Test
    fun activityOpensOnlyTheRebuiltAddress() {
        val main = java.io.File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        val open = main.substringAfter("private fun openLink(").substringBefore("private fun takeWaitingLink(")
        assertTrue(open.contains("val link = ShellRules.outsideLink(data)"))
        assertTrue(open.contains("val target = ShellRules.linkTarget(link, running && ShellRules.isInternalApp(webView.url))"))
        assertTrue(open.contains("if (target == null) return"))
        assertTrue(open.contains("open(target, \"link\")"))
        assertFalse(open.contains("load(data") || open.contains("open(data"))
        assertTrue(main.contains("ShellRules.isWebAddress(data) -> openLink(data!!, false, ::load)"))
        assertTrue(main.contains("openLink(data!!, true, ::openInPlace)"))
        assertFalse(main.contains("load(data!!") || main.contains("openInPlace(data!!"))
        assertTrue(main.contains("FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY"))
    }
}
