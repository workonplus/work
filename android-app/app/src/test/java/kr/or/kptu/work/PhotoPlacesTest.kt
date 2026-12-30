package kr.or.kptu.work

import kr.or.kptu.work.PhotoPlacesRules.Entry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 사진 장소별 보기(이슈 #5455) 폰 사진 위치 모아 두기 규칙. 좌표는 모두 지어낸 값이다. */
class PhotoPlacesTest {
    private val key = "abcdefghijklmnopqrstuvwxyz012345"
    private fun media(id: Long, taken: Long, mod: Long = 100, size: Long = 10, video: Boolean = false, folder: String = "DCIM/Camera/") =
        PhoneMediaRules.Media(id, "IMG_$id.jpg", size, taken, false, taken, if (video) "video/mp4" else "image/jpeg", 40, 30, 0, video, false, folder, mod)

    @Test
    fun readsNewestFirstAndOnlyChangedPhotos() {
        val list = listOf(media(1, 1000), media(2, 3000), media(3, 2000), media(4, 4000, video = true))
        assertEquals(listOf(2L, 3L, 1L), PhotoPlacesRules.plan(list, emptyMap()).map { it.id })
        val known = mapOf(1L to Entry(100, 10, 10.0, 20.0), 2L to Entry(99, 10, 10.0, 20.0), 3L to Entry(100, 11, null, null))
        // 고친 시각이나 크기가 바뀐 것만 다시 읽는다. 다 알면 할 일이 없다.
        assertEquals(listOf(2L, 3L), PhotoPlacesRules.plan(list, known).map { it.id })
        assertEquals(2, PhotoPlacesRules.left(list, known))
        val all = list.associate { it.id to PhotoPlacesRules.entry(it, null, true, null) }
        assertTrue(PhotoPlacesRules.plan(list, all).isEmpty())
        assertEquals(0, PhotoPlacesRules.left(list, all))
    }

    @Test
    fun brokenFileIsTriedThreeTimesThenLeftAlone() {
        val m = media(1, 1000)
        var e: Entry? = null
        repeat(3) {
            assertEquals(1, PhotoPlacesRules.plan(listOf(m), if (e == null) emptyMap() else mapOf(1L to e!!)).size)
            e = PhotoPlacesRules.entry(m, null, false, e)
        }
        assertEquals(3, e!!.fails)
        assertTrue(PhotoPlacesRules.plan(listOf(m), mapOf(1L to e!!)).isEmpty())
        // 파일이 바뀌면 처음부터 다시 센다. 읽히면 실패 수가 지워진다.
        assertEquals(1, PhotoPlacesRules.entry(media(1, 1000, mod = 200), null, false, e).fails)
        assertEquals(0, PhotoPlacesRules.entry(m, doubleArrayOf(10.0, 20.0), true, e).fails)
    }

    @Test
    fun wrongCoordinatesBecomeNoPlace() {
        val m = media(1, 1000)
        assertEquals(10.5, PhotoPlacesRules.entry(m, doubleArrayOf(10.5, -20.25), true, null).lat!!, 0.0)
        assertNull(PhotoPlacesRules.entry(m, doubleArrayOf(0.0, 0.0), true, null).lat)
        assertNull(PhotoPlacesRules.entry(m, doubleArrayOf(91.0, 0.5), true, null).lat)
        assertNull(PhotoPlacesRules.entry(m, doubleArrayOf(10.0), true, null).lon)
    }

    @Test
    fun forgetsRemovedPhotosOnlyWithFullAccess() {
        val known = mapOf(1L to Entry(1, 1, null, null), 2L to Entry(1, 1, null, null))
        val list = listOf(media(1, 1000))
        assertEquals(setOf(1L), PhotoPlacesRules.prune(known, list, true).keys)
        assertEquals(setOf(1L, 2L), PhotoPlacesRules.prune(known, list, false).keys)
    }

    @Test
    fun fileRoundTripAndBrokenLines() {
        val known = mapOf(7L to Entry(5, 6, -12.345678, 123.5), 8L to Entry(5, -1, null, null, 2))
        val text = PhotoPlacesRules.encode(known)
        assertEquals(known, PhotoPlacesRules.decode(text))
        assertEquals(known, PhotoPlacesRules.decode(text + "9\t1\t1\t95.0\t10.0\t0\n10\t1\t1\t10.0\t\t0\nbad\n11\t1"))
        assertTrue(PhotoPlacesRules.decode(null).isEmpty())
        assertTrue(PhotoPlacesRules.decode("photo-places 0\n7\t5\t6\t1.0\t1.0\t0\n").isEmpty())
    }

    @Test
    fun placesAnswerMatchesTheScreen() {
        // 2027-01-24T15:30:00Z = 서울 1월 25일. 칸 차례는 docs/design/photo-more-features.md 4절 ⑤-2.
        val t = 1800804600000L
        val list = listOf(media(1, t), media(2, t), media(3, t), media(4, t, video = true))
        val known = mapOf(1L to Entry(100, 10, 10.0, -20.5), 2L to Entry(100, 10, null, null))
        val day = PhoneMediaRules.day(t)
        assertEquals(
            "{\"ok\":true,\"loc\":true,\"run\":false,\"rows\":[[\"1\",\"IMG_1.jpg\",$t,\"$day\",10.000000,-20.500000,10,40,30,false]," +
                "[\"2\",\"IMG_2.jpg\",$t,\"$day\",null,null,10,40,30,false]],\"left\":1,\"none\":1}",
            PhotoPlacesRules.placesJson(list, known, loc = true, run = false),
        )
        // 허락이 없으면 전에 읽어 둔 좌표도 넘기지 않는다.
        assertEquals("{\"ok\":true,\"loc\":false,\"run\":false,\"rows\":[],\"left\":3,\"none\":0}", PhotoPlacesRules.placesJson(list, known, loc = false, run = false))
    }

    @Test
    fun numbersUseDotInAnyLanguage() {
        val before = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.GERMANY)
            assertTrue(PhotoPlacesRules.encode(mapOf(1L to Entry(1, 1, 1.5, 2.5))).contains("1.500000\t2.500000"))
        } finally {
            java.util.Locale.setDefault(before)
        }
    }

    @Test
    fun bridgeAddressAndMessages() {
        fun req(q: String) = PhoneMediaRules.request("https://" + ShellRules.INTERNAL_HOSTS.first() + "/__phone/$key/places$q", "GET", key)
        assertEquals(PhoneMediaRules.Request.Places(), req(""))
        assertEquals(PhoneMediaRules.Request.Places(setOf("DCIM/Camera/")), req("?hide=%5B%22DCIM%2FCamera%2F%22%5D"))
        assertEquals(PhoneMediaRules.Request.Bad, req("?month=2027-01"))
        assertEquals("photos:places:{\"loc\":true,\"run\":true,\"left\":3,\"total\":9}", PhotoPlacesRules.sayMessage(true, true, 3, 9))
        assertTrue(PhoneMediaRules.stateMessage(PhoneMediaRules.Access.FULL, key, 34, places = true).endsWith(",\"places\":true}"))
        assertFalse(PhoneMediaRules.stateMessage(PhoneMediaRules.Access.FULL, key, 34).contains("places"))
        assertFalse(PhoneMediaRules.OFF_MESSAGE.contains("places"))
    }
}
