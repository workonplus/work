package kr.or.kptu.work

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/**
 * PHOTO-사람 ① 시험판(설계 docs/design/photo-people.md 6절 ①): 얼굴 고르기·정렬 수식·화소 입력·거리·응집 묶기·임계값·요약·상태 글.
 * 시험 자료는 합성 숫자값·합성 점만 쓴다(실제 얼굴·사진·사람 이름 없음, 묶음 이름은 '가짜사람1'처럼).
 */
class PhotoFaceTest {
    private val rnd = Random(11)

    private fun found(
        w: Float = 200f, yaw: Float = 0f, roll: Float = 0f,
        eyes: Boolean = true,
    ) = PhotoFaceRules.Found(
        100f, 100f, w, w, yaw, roll,
        if (eyes) PhotoFaceRules.Pt(260f, 180f) else null, if (eyes) PhotoFaceRules.Pt(160f, 180f) else null,
        PhotoFaceRules.Pt(210f, 220f), PhotoFaceRules.Pt(250f, 260f), PhotoFaceRules.Pt(170f, 260f),
    )

    // ── 얼굴 고르기 ──

    @Test
    fun smallTurnedEyelessAndLowResFacesAreSkipped() {
        assertNull(PhotoFaceRules.skipOf(found(), 640))
        assertEquals(PhotoFaceRules.Skip.SMALL, PhotoFaceRules.skipOf(found(w = 30f), 640))
        assertEquals(PhotoFaceRules.Skip.TURNED, PhotoFaceRules.skipOf(found(yaw = 50f), 640))
        assertEquals(PhotoFaceRules.Skip.TURNED, PhotoFaceRules.skipOf(found(roll = -60f), 640))
        assertEquals(PhotoFaceRules.Skip.NO_EYES, PhotoFaceRules.skipOf(found(eyes = false), 640))
        // 사진 폭 기준으로는 크지만 작은 그림 화소가 모자람
        assertEquals(PhotoFaceRules.Skip.LOW_RES, PhotoFaceRules.skipOf(found(w = 70f), 400))
        assertEquals(PhotoFaceRules.Skip.SMALL, PhotoFaceRules.skipOf(found(), 0))
    }

    @Test
    fun onlyTheBiggestFacesPerPhotoAreKept() {
        val many = (1..15).map { found(w = 100f + it * 10) }
        val kept = PhotoFaceRules.biggest(many)
        assertEquals(PhotoFaceRules.MAX_FACES, kept.size)
        assertEquals(250f, kept.first().width, 0f)
        assertEquals(140f, kept.last().width, 0f)
    }

    // ── 정렬 수식 ──

    @Test
    fun alignmentMapsLandmarksOntoTheTemplate() {
        // 기준 점을 30도 돌리고 2.5배 키우고 옮긴 합성 얼굴 → 정렬하면 기준 점으로 돌아와야 한다.
        val t = PhotoFaceRules.TEMPLATE
        val a = Math.toRadians(30.0)
        fun warp(x: Float, y: Float) = PhotoFaceRules.Pt(
            (2.5 * (cos(a) * x - sin(a) * y) + 300).toFloat(),
            (2.5 * (sin(a) * x + cos(a) * y) + 50).toFloat(),
        )
        val pts = (0 until 5).map { warp(t[it * 2], t[it * 2 + 1]) }
        // ML Kit 눈 순서(사람 왼쪽 = 사진 오른쪽)를 일부러 뒤집어 넣는다 — x로 다시 갈라야 한다.
        val f = PhotoFaceRules.Found(0f, 0f, 300f, 300f, 0f, 30f, pts[1], pts[0], pts[2], pts[4], pts[3])
        val m = PhotoFaceRules.align(f)!!
        for (i in 0 until 5) {
            // 30도 돌린 뒤라 x로 가른 좌우가 그대로인 점(눈)은 정확히, 전체는 오차 1화소 안.
            val p = PhotoFaceRules.apply(m, pts[i])
            assertEquals(t[i * 2], p.x, 1f)
            assertEquals(t[i * 2 + 1], p.y, 1f)
        }
        // 회전 성분은 -30도(되돌림), 크기는 1/2.5
        val scale = Math.hypot(m[0].toDouble(), m[3].toDouble())
        assertEquals(0.4, scale, 1e-3)
    }

    @Test
    fun alignmentNeedsTwoEyesAndSpreadPoints() {
        assertNull(PhotoFaceRules.align(found(eyes = false)))
        val p = PhotoFaceRules.Pt(5f, 5f)
        assertNull(PhotoFaceRules.similarity(listOf(p, p), listOf(PhotoFaceRules.Pt(0f, 0f), PhotoFaceRules.Pt(1f, 1f))))
        // 눈 두 점만 있어도 된다(코·입 없음).
        val eyesOnly = PhotoFaceRules.Found(0f, 0f, 200f, 200f, 0f, 0f, PhotoFaceRules.Pt(40f, 50f), PhotoFaceRules.Pt(80f, 50f), null, null, null)
        val m = PhotoFaceRules.align(eyesOnly)!!
        val l = PhotoFaceRules.apply(m, PhotoFaceRules.Pt(40f, 50f))
        assertEquals(PhotoFaceRules.TEMPLATE[0], l.x, 0.6f)
    }

    // ── 모델 입력 ──

    private val manifestJson = """{"kind":"photo-face","model":{"key":"sface"},
        "input":{"name":"image","layout":"NCHW","size":112,"order":"RGB","mean":[0.5,0.5,0.5],"std":[0.5,0.5,0.5]},
        "output":{"name":"embedding","dim":128}}"""

    @Test
    fun manifestIsCheckedAndPixelsAreNormalizedPerLayout() {
        val nchw = PhotoFaceRules.manifest(manifestJson)
        assertEquals(128, nchw.dim)
        assertEquals("image", nchw.name)
        val px = IntArray(112 * 112) { 0xff000000.toInt() }
        px[0] = 0xffff8000.toInt() // 빨강 255, 초록 128, 파랑 0
        val a = PhotoFaceRules.pixels(px, nchw)
        val n = 112 * 112
        assertEquals(1f, a[0], 1e-6f)
        assertEquals((128 / 255f - 0.5f) / 0.5f, a[n], 1e-6f)
        assertEquals(-1f, a[2 * n], 1e-6f)
        val nhwc = PhotoFaceRules.manifest(manifestJson.replace("NCHW", "NHWC"))
        val b = PhotoFaceRules.pixels(px, nhwc)
        assertEquals(1f, b[0], 1e-6f)
        assertEquals(-1f, b[2], 1e-6f)
        for (bad in listOf(manifestJson.replace("112", "96"), manifestJson.replace("RGB", "BGR"), manifestJson.replace("128", "100"),
            manifestJson.replace("photo-face", "photo-clip"), manifestJson.replace("\"std\":[0.5,0.5,0.5]", "\"std\":[0,1,1]"))) {
            assertTrue(runCatching { PhotoFaceRules.manifest(bad) }.isFailure)
        }
    }

    @Test
    fun mirrorFlipsLeftAndRight() {
        val px = IntArray(112 * 112) { it }
        val m = PhotoFaceRules.mirror(px)
        assertEquals(111, m[0])
        assertEquals(112 + 111, m[112])
        assertArrayEquals(px, PhotoFaceRules.mirror(m))
    }

    // ── 거리·묶기 ──

    private fun unitVec(seed: FloatArray) = PhotoFaceRules.unit(seed)!!

    /** 합성 '사람' 중심 하나 둘레에 흩어진 숫자값 n개(가짜사람1 같은 묶음). */
    private fun people(centers: Int, each: Int, spread: Float): Pair<List<FloatArray>, IntArray> {
        val dim = 128
        val cs = (0 until centers).map { unitVec(FloatArray(dim) { rnd.nextFloat() * 2 - 1 }) }
        val v = ArrayList<FloatArray>()
        val truth = ArrayList<Int>()
        for ((c, center) in cs.withIndex()) repeat(each) {
            v += unitVec(FloatArray(dim) { center[it] + (rnd.nextFloat() * 2 - 1) * spread })
            truth += c
        }
        return v to truth.toIntArray()
    }

    @Test
    fun unitAndDistance() {
        val a = unitVec(floatArrayOf(3f, 4f))
        assertEquals(0.6f, a[0], 1e-6f)
        assertEquals(0f, PhotoFaceRules.dist(a, a), 1e-6f)
        assertEquals(2f, PhotoFaceRules.dist(a, floatArrayOf(-0.6f, -0.8f)), 1e-6f)
        assertNull(PhotoFaceRules.unit(FloatArray(4)))
        assertNull(PhotoFaceRules.unit(floatArrayOf(Float.NaN, 1f)))
    }

    @Test
    fun averageLinkageRecoversSyntheticPeople() {
        val (v, truth) = people(centers = 4, each = 6, spread = 0.08f)
        val labels = PhotoFaceRules.cluster(v, 0.45f)
        // 같은 가짜 사람은 같은 묶음, 다른 가짜 사람은 다른 묶음
        for (i in v.indices) for (j in v.indices) assertEquals(truth[i] == truth[j], labels[i] == labels[j])
        assertEquals(4, labels.distinct().size)
        // 임계값이 0이면 모두 따로, 2를 넘으면 하나로
        assertEquals(v.size, PhotoFaceRules.cluster(v, 0f).distinct().size)
        assertEquals(1, PhotoFaceRules.cluster(v, 2.1f).distinct().size)
        assertEquals(0, PhotoFaceRules.cluster(emptyList(), 0.5f).size)
    }

    @Test
    fun clusterNumbersAreBiggestFirst() {
        val (a, _) = people(1, 2, 0.05f)
        val (b, _) = people(1, 5, 0.05f)
        val labels = PhotoFaceRules.cluster(a + b, 0.3f)
        assertEquals(0, labels[2]) // 5개짜리가 0번
        assertEquals(1, labels[0])
    }

    @Test
    fun summaryCountsOnlyGroupsOfThreeAndDistinctPhotos() {
        val labels = intArrayOf(0, 0, 0, 0, 1, 1, 1, 2, 2, 3)
        // 0번 묶음 얼굴 넷 중 둘이 같은 사진(가족 사진 속 같은 사람이 두 번 찍힌 것처럼)
        val photo = intArrayOf(10, 10, 11, 12, 20, 21, 22, 30, 31, 40)
        val s = PhotoFaceRules.summarize(labels, photo, 0.45f)
        assertEquals(2, s.groups)
        assertEquals(6, s.photos)
        assertEquals(4, s.biggest)
    }

    // ── 임계값 판정 ──

    @Test
    fun judgeIsConservative() {
        assertEquals(PhotoFaceRules.Judge.SAME, PhotoFaceRules.judge(0.30f, null))
        assertEquals(PhotoFaceRules.Judge.SAME, PhotoFaceRules.judge(0.30f, 0.40f))
        // 둘째 후보가 너무 가까우면 확인 대기
        assertEquals(PhotoFaceRules.Judge.MAYBE, PhotoFaceRules.judge(0.30f, 0.33f))
        // 경계: T_SAME 정확히는 같음, 넘으면 애매, T_MAYBE 넘으면 안 붙임
        assertEquals(PhotoFaceRules.Judge.SAME, PhotoFaceRules.judge(PhotoFaceRules.T_SAME, null))
        assertEquals(PhotoFaceRules.Judge.MAYBE, PhotoFaceRules.judge(PhotoFaceRules.T_SAME + 0.01f, null))
        assertEquals(PhotoFaceRules.Judge.MAYBE, PhotoFaceRules.judge(PhotoFaceRules.T_MAYBE, null))
        assertEquals(PhotoFaceRules.Judge.NONE, PhotoFaceRules.judge(PhotoFaceRules.T_MAYBE + 0.01f, null))
        assertTrue(PhotoFaceRules.T_SAME < PhotoFaceRules.T_MAYBE)
        assertTrue(PhotoFaceRules.THRESHOLDS.any { it == PhotoFaceRules.T_SAME })
    }

    // ── 상한·추정 ──

    @Test
    fun limitsAndEstimates() {
        assertEquals(300, PhotoFaceRules.PROBE_PHOTOS)
        assertEquals(8L * 60 * 1000, PhotoFaceRules.PROBE_MAX_MS)
        assertEquals(0, PhotoFaceRules.perPhoto(1000, 0))
        assertEquals(250, PhotoFaceRules.perPhoto(75000, 300))
        assertEquals(20, PhotoFaceRules.estimateMinutes(240))
    }

    // ── 상태 글: 숫자만 ──

    private fun report() = PhotoFaceRules.Report(
        model = true, photos = 300, total = 300, withFace = 120, faces = 200, kept = 150,
        skipped = mapOf(PhotoFaceRules.Skip.SMALL to 30, PhotoFaceRules.Skip.TURNED to 20),
        msDetect = 45000, msEmbed = 3000, msTotal = 60000, batteryStart = 80, batteryEnd = 79, chargeUsedMah = 25,
        modelBytes = 5 * 1048576L, apkBytes = 250 * 1048576L, flip = 0.12f, other = 0.9f,
        groups = listOf(PhotoFaceRules.Groups(0.45f, 7, 90, 30)), stop = "limit",
    )

    @Test
    fun stateMessageCarriesOnlyNumbers() {
        val msg = PhotoFaceRules.stateMessage("done", 300, 300, report())
        assertTrue(msg.startsWith("face:probe:{"))
        val o = MiniJson.obj(MiniJson.parse(msg.removePrefix("face:probe:")))!!
        assertEquals("done", o["state"])
        assertEquals(200.0, o["msPhoto"])
        assertEquals(20.0, o["msEmbed"])
        assertEquals(16.0, o["min5000"])
        assertEquals("limit", o["stop"])
        assertEquals(30.0, MiniJson.obj(o["skip"])!!["small"])
        val g = MiniJson.obj(MiniJson.list(o["groups"])!![0])!!
        assertEquals(7.0, g["n"])
        // 낱말 값은 정해진 것만: state·stop. 그 밖의 글자 값(사진 이름·사람 이름·숫자값 묶음)이 없다.
        val strings = o.filterValues { it is String }.keys
        assertEquals(setOf("state", "stop"), strings)
        assertFalse(msg.contains("ms:"))
        // 모르는 끝 모양은 error로, 모르는 상태는 거절
        assertTrue(PhotoFaceRules.stateMessage("done", 1, 1, report().copy(stop = "가짜사람1")).contains("\"stop\":\"error\""))
        assertTrue(runCatching { PhotoFaceRules.stateMessage("odd", 0, 0, null) }.isFailure)
        assertEquals("face:probe:{\"state\":\"ready\",\"done\":0,\"total\":0}", PhotoFaceRules.stateMessage("ready", -1, -2, null))
        // 숫자가 아닌 거리(얼굴 없음)는 null
        assertTrue(PhotoFaceRules.stateMessage("done", 0, 0, report().copy(flip = Float.NaN)).contains("\"flip\":null"))
    }

    // ── 앱에 넣는 것·안 넣는 것 ──

    @Test
    fun faceModelLockAndFlavorSplit() {
        val lock = MiniJson.obj(MiniJson.parse(File("src/github/assets/photo-face/lock.json").readText()))!!
        assertEquals("sface", lock["model"])
        assertTrue((lock["release"] as String).startsWith("photo-face-"))
        val files = MiniJson.obj(lock["files"])!!
        assertTrue(files.isEmpty() || files.keys == setOf("face.onnx", "manifest.json"))
        // 플레이 판에는 시험판이 없다(빈 판), github 판만 얼굴 찾기 라이브러리를 넣는다.
        val play = File("src/play/java/kr/or/kptu/work/PhotoFaceProbe.kt").readText()
        assertTrue(play.contains("available: Boolean = false"))
        assertFalse(play.contains("mlkit"))
        val gradle = File("build.gradle").readText()
        assertTrue(gradle.contains("githubImplementation 'com.google.mlkit:face-detection:"))
        assertFalse(gradle.contains("    implementation 'com.google.mlkit:face-detection"))
    }

    @Test
    fun probeDoesNotStoreSendOrLogFaceData() {
        val src = File("src/github/java/kr/or/kptu/work/PhotoFaceProbe.kt").readText()
        // 서버·파일·설정 저장소에 쓰지 않는다(숫자값은 메모리에만).
        for (bad in listOf("WidgetHttp", "OkHttp", "/rest/v1", "getSharedPreferences", "FileOutputStream", "writeText", "writeBytes", "noBackupFilesDir", "Notification")) {
            assertFalse("시험판에 $bad", src.contains(bad))
        }
        // 로그에는 오류 종류 이름만 남긴다.
        Regex("""Log\.\w\(TAG, ([^)]*)\)""").findAll(src).forEach { m ->
            assertTrue(m.value, m.groupValues[1].contains("javaClass.simpleName"))
        }
        // 사진은 사람 묶기와 같은 한 곳에서 읽는다(시험 숫자와 실제 모으기가 갈리지 않게).
        assertTrue(src.contains("PhotoFaceReader.read("))
    }
}
