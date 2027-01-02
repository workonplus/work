package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.Base64

/**
 * 얼굴 자리 낱말(이슈 5626번, 설계 docs/design/photo-clip-words.md 17절): 앱에 든 표, 자를 자리, 낱말 고르기, 차례.
 * 시험 자료는 가짜 숫자만 쓴다. 실제 사진·얼굴 없음.
 */
class PhotoFaceWordsTest {
    private val dict = PhotoClipRules.dict(File("../../app/photo-labels/ko-dict.tsv").readText())
    private val asset = File("src/github/assets/photo-clip/face-words.json")

    private fun w(vararg v: Int) = Base64.getEncoder().encodeToString(ByteArray(v.size) { v[it].toByte() })

    private fun word(id: String, ko: String, group: String, cut: Double, weights: String) =
        """{"id":"$id","ko":"$ko","group":"$group","cut":$cut,"step":0.1,"bias":-5.0,"w":"$weights"}"""

    private fun fake(words: String, owns: String = """{"id":"clothing-0153","ko":"안경"}""") =
        PhotoFaceWordsRules.table("""{"version":3,"scale":1.6,"up":0.15,"owns":[$owns],"words":[$words]}""", dict, 4)

    private val glasses = word("person-0049", "안경 쓴 사람", "eyes", 0.9, w(100, 0, 0, 0))
    private val shades = word("clothing-0152", "선글라스", "eyes", 0.8, w(80, 60, 0, 0))
    private val hat = word("person-0050", "모자 쓴 사람", "hat", 0.9, w(0, 0, 100, 0))

    @Test
    fun theBuiltInTableIsMeasuredWordsOnly() {
        val t = PhotoFaceWordsRules.table(asset.readText(), dict, 768)
        assertTrue(t.version >= 1)
        // 걸친 물건·눈에 보이는 것만(사람의 나이·성별·인종·감정·건강 낱말 없음). 새 낱말은 재고 나서 여기에 더한다.
        val ok = setOf("안경 쓴 사람", "선글라스", "헬멧")
        for (i in t.items) assertTrue(i.word, i.word in ok)
        // 설계 문서에 낱말마다 잰 숫자가 있다.
        val doc = File("../../docs/design/photo-clip-words.md").readText().substringAfter("## 17.")
        for (i in t.items) assertTrue(i.word, doc.contains("| " + i.word + " |"))
        // 서버로 보내는 줄 모양(label·점수)이 지금 받는 모양 그대로이고, 점수는 서버 규칙의 문턱(0.01)보다 늘 높다.
        val scan = PhotoClipRules.lock(File("src/github/assets/photo-clip/lock.json").readText()).scanVersion
        val all = PhotoFaceWordsRules.words(listOf(FloatArray(t.items.size) { t.items[it].cut }), t, scan)
        assertTrue(all.isNotEmpty() && all.all { it.score >= 0.5f })
        assertTrue(PhotoWordsRules.allowedBody(PhotoWordsRules.body("00000000-0000-4000-8000-000000000001", PhotoWordsRules.rows(7, null, all))))
        // 빼는 낱말 목록(서버도 안 보임)에 든 말은 넣지 않는다.
        val off = PhotoClipRules.off(File("../../app/photo-labels/ko-dict-off.tsv").readText(), dict).map { dict[it].id }.toSet()
        assertTrue(t.items.none { it.id in off })
    }

    @Test
    fun aBrokenTableIsRefused() {
        assertNotNull(fake(glasses))
        assertTrue(runCatching { fake(word("person-0049", "안경", "eyes", 0.9, w(1, 2, 3, 4))) }.isFailure)
        assertTrue(runCatching { fake(word("person-0049", "안경 쓴 사람", "eyes", 0.9, w(1, 2, 3))) }.isFailure)
        assertTrue(runCatching { fake(word("person-0049", "안경 쓴 사람", "eyes", 0.2, w(1, 2, 3, 4))) }.isFailure)
        assertTrue(runCatching { fake("$glasses,$glasses") }.isFailure)
        assertTrue(runCatching { fake("") }.isFailure)
    }

    @Test
    fun theCutIsASquareInsideThePhoto() {
        val t = fake(glasses)
        // 측정 스크립트 cut((100,100,50,60), 1.6, 640, 480) = (77, 73, 173, 169)와 같은 셈.
        val c = PhotoFaceWordsRules.cut(intArrayOf(100, 100, 150, 160), 1000, 1000, t)!!
        assertEquals(listOf(77, 73, 96), listOf(c.left, c.top, c.side))
        // 구석 얼굴은 안으로 밀고, 사진보다 큰 네모는 사진 짧은 변까지.
        val corner = PhotoFaceWordsRules.cut(intArrayOf(0, 0, 100, 100), 1000, 1000, t)!!
        assertEquals(listOf(0, 0, 160), listOf(corner.left, corner.top, corner.side))
        val big = PhotoFaceWordsRules.cut(intArrayOf(0, 0, 1000, 1000), 640, 480, t)!!
        assertEquals(listOf(80, 0, 480), listOf(big.left, big.top, big.side))
        assertNull(PhotoFaceWordsRules.cut(intArrayOf(5, 5, 5, 9), 640, 480, t))
        assertNull(PhotoFaceWordsRules.cut(intArrayOf(5, 5, 9), 640, 480, t))
    }

    @Test
    fun smallFacesAreSkippedAndThePhotoIsReadOnlyAsBigAsNeeded() {
        val t = fake(glasses)
        val boxes = listOf(intArrayOf(0, 0, 10, 10), intArrayOf(100, 100, 200, 200), intArrayOf(300, 300, 600, 600))
        assertEquals(listOf(300, 100), PhotoFaceWordsRules.faces(boxes, 1000, 1000, t).map { it[0] })
        assertEquals(PhotoFaceWordsRules.MAX_FACES, PhotoFaceWordsRules.faces(List(9) { boxes[1] }, 1000, 1000, t).size)
        // 4000 사진의 10% 얼굴: 자른 변 640 → 320이면 되니 긴 변 2000으로. 큰 얼굴 하나면 더 작게.
        assertEquals(2000, PhotoFaceWordsRules.readSide(listOf(boxes[1]), 4000, 4000, t))
        assertEquals(667, PhotoFaceWordsRules.readSide(listOf(boxes[2]), 4000, 4000, t))
        assertEquals(1000, PhotoFaceWordsRules.readSide(listOf(boxes[1]), 1000, 1000, t))
        assertEquals(0, PhotoFaceWordsRules.readSide(listOf(boxes[0]), 1000, 1000, t))
    }

    @Test
    fun eachWordHasItsOwnCutAndOneOfAGroupWins() {
        val t = fake("$glasses,$shades,$hat")
        val a = PhotoFaceWordsRules.scores(floatArrayOf(2f, 0f, 0f, 0f), t) // 길이와 상관없음
        assertEquals(1 / (1 + Math.exp(-5.0)), a[0].toDouble(), 1e-5)
        // 안경·선글라스 둘 다 넘으면 더 잘 맞는 하나만, 모자는 따로.
        assertEquals(listOf("안경 쓴 사람"), PhotoFaceWordsRules.words(listOf(a), t, 2).map { it.word })
        val sun = PhotoFaceWordsRules.scores(floatArrayOf(0.8f, 0.6f, 0f, 0f), t)
        assertEquals(listOf("선글라스"), PhotoFaceWordsRules.words(listOf(sun), t, 2).map { it.word })
        // 사진에 여러 얼굴: 낱말마다 한 번.
        val h = PhotoFaceWordsRules.scores(floatArrayOf(0f, 0f, 1f, 0f), t)
        val both = PhotoFaceWordsRules.words(listOf(a, a, h), t, 2)
        assertEquals(setOf("clip:2:person-0049", "clip:2:person-0050"), both.map { it.label }.toSet())
        assertEquals(2, both.size)
        // 문턱 아래·빈 얼굴은 아무 말도 없다.
        assertTrue(PhotoFaceWordsRules.words(listOf(PhotoFaceWordsRules.scores(floatArrayOf(0f, 0f, 0f, 1f), t)), t, 2).isEmpty())
        assertTrue(PhotoFaceWordsRules.words(listOf(PhotoFaceWordsRules.scores(FloatArray(4), t)), t, 2).isEmpty())
        assertTrue(PhotoFaceWordsRules.words(emptyList(), t, 2).isEmpty())
    }

    @Test
    fun onlyPhotosThePeopleScanHasSeenAreCutAndNoneIsLost() {
        val ids = (1L..10L).toList()
        val scan = PhotoPeopleRules.SCAN
        val start = PhotoWordsRules.begin(ids, PhotoWordsRules.Progress(), 1)
        // 사람 묶기가 시작 전이거나 꺼진 계정: 할 일 없음.
        assertTrue(PhotoFaceWordsRules.plan(ids, start, PhotoWordsRules.Progress()).isEmpty())
        // 사람 묶기가 10~7만 봄 → 거기까지만, 다 보면 나머지.
        val some = PhotoWordsRules.Progress(10, 7, false, scan)
        assertEquals(listOf(10L, 9L, 8L, 7L), PhotoFaceWordsRules.plan(ids, start, some))
        val p = PhotoWordsRules.advance(start, listOf(10L, 9L, 8L, 7L), ids)
        assertTrue(PhotoFaceWordsRules.plan(ids, p, some).isEmpty())
        val full = PhotoWordsRules.Progress(10, 0, true, scan)
        assertEquals(listOf(6L, 5L), PhotoFaceWordsRules.plan(ids, p, full, 2))
        // 새 사진을 사람 묶기가 아직 못 봤으면 기다리되, 남은 옛 사진은 이어 간다. 보고 나면 새 사진부터.
        assertEquals(listOf(6L, 5L), PhotoFaceWordsRules.plan(ids + 11L, p, full, 2))
        assertEquals(listOf(11L, 6L), PhotoFaceWordsRules.plan(ids + 11L, p, full.copy(hi = 11), 2))
        // 사람 묶기가 처음부터 다시 보는 중(판이 바뀜)이면 기다린다.
        assertFalse(PhotoFaceWordsRules.seen(5, full.copy(table = scan + 1)))
    }

    @Test
    fun aRefusedFaceReadSkipsOnlyTheFaceWords() {
        assertNull(PhotoFaceWordsRules.endOf(PhotoPeopleRules.Sent.Ok))
        assertEquals(PhotoWordsRules.End.Finished, PhotoFaceWordsRules.endOf(PhotoPeopleRules.Sent.Denied))
        assertEquals(PhotoWordsRules.End.Finished, PhotoFaceWordsRules.endOf(PhotoPeopleRules.Sent.Rejected))
        assertEquals(PhotoWordsRules.End.SendFailed, PhotoFaceWordsRules.endOf(PhotoPeopleRules.Sent.Failed("network")))
        assertEquals(PhotoWordsRules.End.SignedOut, PhotoFaceWordsRules.endOf(PhotoPeopleRules.Sent.SignedOut))
    }

    @Test
    fun faceRowsAreOnlyReadAndNothingIsLogged() {
        val src = File("src/main/java/kr/or/kptu/work/PhotoFaceWords.kt").readText()
        // 얼굴 줄은 읽기(GET)만, 얼굴 찾기·숫자값 모델은 부르지 않는다.
        assertEquals(1, Regex("PhotoPeopleRules\\.Ask\\(").findAll(src).count())
        assertTrue(src.contains("PhotoPeopleRules.Ask(\"GET\", null)"))
        for (no in listOf("FaceDetector", "PhotoFaceReader", "Embedder", "saveProgress", "FileOutputStream")) assertFalse(no, src.contains(no))
        for (m in Regex("Log\\.[a-z]\\((.*)\\)").findAll(src)) assertTrue(m.value, m.value.endsWith("\"face rejected \" + dropped)"))
    }
}
