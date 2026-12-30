package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** BRAND-복둥닷컴: 새 주소를 먼저 열고, 아직 열리지 않았으면 앞 주소를 쓰다가, 옮기면 새 주소로 돌아온다. */
class HomeSwitchTest {
    private val new = "https://bokdoong.com/work/app/"
    private val last = "https://workonplus.com/work/app/"

    @Test
    fun opensTheNewAddressFirst() {
        val s = HomeSwitch()
        assertEquals("https://bokdoong.com", s.origin)
        assertEquals(new, s.open(ShellRules.HOME))
        assertEquals("$new?view=tasks#x", s.open("$last?view=tasks#x"))
        assertEquals("$new?view=tasks", s.follow("https://desk.bokdoong.com/work/app/?view=tasks"))
        assertNull(s.follow("$new?view=tasks"))
        // 새 주소의 맨 앞(/)은 블로그라 앱 첫 화면으로 연다.
        assertEquals(new, s.follow("https://bokdoong.com/"))
        // 앱 주소가 아니면 건드리지 않는다.
        for (other in listOf("https://bokdoong.com/s/abc", "https://workonplus.com/work/about/", "https://evil.example/work/app/", "https://workonplus.github.io/work/app/")) assertNull(other, s.follow(other))
    }

    @Test
    fun beforeTheMoveTheNoticeSendsToTheLastAddress() {
        val s = HomeSwitch()
        // 새 주소에 뜬 안내 한 장의 단추가 앞 주소를 가리킨다.
        assertEquals("$last?view=tasks", s.notice("$new?view=tasks", "$last?view=tasks", 1_000))
        assertTrue(s.last)
        assertEquals("https://workonplus.com", s.origin)
        // 로그인에서 돌아오는 것·알림·위젯도 앞 주소로 간다.
        assertEquals("$last?handoff=abc", s.open(ShellRules.homeForReturn("kptuwork://auth?handoff=abc")))
        assertEquals("$last?view=basket", s.open(PushRules.openUrl("/work/app/?view=basket")))
        assertNull(s.follow("$last?view=home"))
        assertEquals("$last?view=home", s.follow("https://nojoplus.com/work/app/?view=home"))
        // 옮기기가 끝나 앞 주소가 새 주소로 넘기면 바로 따라간다.
        assertNull(s.follow("$new?view=home"))
        assertFalse(s.last)
        assertEquals("$new?view=home", s.open("$last?view=home"))
    }

    @Test
    fun afterTheMoveTheLastAddressNoticeSendsBack() {
        val s = HomeSwitch()
        s.notice(new, last, 0)
        assertEquals("$new?view=tasks", s.notice("$last?view=tasks", "$new?view=tasks", 5_000))
        assertFalse(s.last)
    }

    @Test
    fun neverLoopsAndNeverLeavesTheTwoAddresses() {
        val s = HomeSwitch()
        assertEquals(last, s.notice(new, last, 1_000))
        assertEquals(new, s.notice(last, new, 2_000))
        assertNull(s.notice(new, last, 3_000)) // 서로를 가리켜도 1분에 두 번까지
        assertEquals(last, s.notice(new, last, 70_000))
        val t = HomeSwitch()
        for (go in listOf(null, "", "https://evil.example/work/app/", "https://workonplus.com.evil.example/work/app/", "http://workonplus.com/work/app/", "https://workonplus.com/s/a", "https://nojoplus.com/work/app/", "javascript:alert(1)", new)) assertNull(go, t.notice(new, go, 1_000))
        assertNull(t.notice("https://workonplus.github.io/work/app/", last, 1_000))
        assertFalse(t.last)
    }

    @Test
    fun missingPageFallsBackOnlyOnTheNewAddress() {
        val s = HomeSwitch()
        assertNull(s.missing(new, 500, 0)) // 잠깐의 서버 고장은 그대로(당겨서 새로고침)
        assertNull(s.missing("https://bokdoong.com/s/abc", 404, 0))
        assertEquals("$last?view=tasks", s.missing("$new?view=tasks", 404, 0))
        assertNull(s.missing(new, 404, 1))
        assertEquals(last, HomeSwitch().missing("$new?handoff=abc", 404, 0))
    }

    @Test
    fun noticeButtonMatchesTheServerPage() {
        // 안내 한 장은 body > main > .card > a.go 하나다(cloudflare/bokdoong-router.mjs). 모양이 바뀌면 여기서 알린다.
        val router = listOf("../../cloudflare/bokdoong-router.mjs", "cloudflare/bokdoong-router.mjs").map(::File).first { it.exists() }.readText()
        assertTrue(router.contains("</head><body><main><div class=\"card\">'"))
        assertTrue(router.contains("<a class=\"go\" href="))
        assertTrue(HomeSwitch.NOTICE_SCRIPT.contains("body>main>.card>a.go"))
        // 화면을 여는 자리는 모두 이 규칙을 지난다.
        val main = File("src/main/java/kr/or/kptu/work/MainActivity.kt").readText()
        assertFalse(main.contains("loadUrl(ShellRules."))
        assertFalse(main.contains("movedToHome"))
    }
}
