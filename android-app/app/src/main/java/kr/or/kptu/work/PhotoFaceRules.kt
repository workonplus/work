package kr.or.kptu.work

import kotlin.math.abs
import kotlin.math.sqrt

/**
 * PHOTO-사람 ① 시험판(설계 docs/design/photo-people.md 3-2·6절): 얼굴 묶기 계산 규칙(JVM 시험 — PhotoFaceTest).
 * - 얼굴 고르기(크기·기울기·사진당 상한), 눈·코·입 점 → 112×112 정렬 수식(닮음 변환 최소제곱), 화소 → 모델 입력,
 *   숫자값 길이 맞추기·거리, 평균 연결 응집 묶기, 임계값 판정(같음·애매·아님, 둘째 후보와 차이), 결과 요약·상태 글.
 * - 시험판은 저장하지 않는다: 숫자값은 앱 메모리에만 있고 서버·파일·로그·화면 어디에도 내지 않는다. 화면(웹)에는 숫자 요약만 간다(stateMessage).
 */
object PhotoFaceRules {
    const val LOCK_ASSET = "photo-face/lock.json"
    const val MANIFEST_ASSET = "photo-face/manifest.json"
    const val MODEL_ASSET = "photo-face/face.onnx"
    const val SIDE = 112

    /**
     * 얼굴 찾기용 그림 긴 변. 원본에서 이 크기로 줄여 읽는다(더 작은 원본은 그대로). 640이던 때는 세로 사진 폭의 17%보다 작은 얼굴이 모두 빠졌다(요청 #5404).
     * 여기서 얼굴이 SHARP보다 작으면 숫자값용으로 긴 변 DETAIL까지 한 번 더 크게 읽어 그 얼굴만 자른다(detailSide).
     */
    const val FIND = 2000
    const val DETAIL = 4096
    const val SHARP = 160

    /** 원본을 읽지 못하는 사진에 쓰는 사진첩 작은 그림 긴 변. */
    const val THUMB = 640

    /** 사진당 얼굴 최대 수(쓸 수 있는 얼굴 가운데 큰 것부터). */
    const val MAX_FACES = 12

    /** 얼굴 상자 폭이 사진 폭의 이 비율보다 작으면 버림(ML Kit 최소 얼굴 크기와 같은 값). */
    const val MIN_FACE_RATIO = 0.05f

    /** 숫자값용 그림에서 얼굴 상자 변이 이 화소보다 작으면 숫자값을 만들지 않음(해상도 모자람). 앞 판과 같은 값 — 흐린 얼굴은 그대로 버린다. */
    const val MIN_CROP = 80

    /** 고개 돌림(좌우)·기울기 한도(도). 기울기는 정렬로 바로잡지만 너무 크면 점이 틀리기 쉽다. */
    const val MAX_YAW = 35f
    const val MAX_ROLL = 45f

    /** 시험 한 번에 보는 사진 수·시간 상한(최신 사진부터). */
    const val PROBE_PHOTOS = 300
    const val PROBE_MAX_MS = 8L * 60 * 1000

    /** 보이는 묶음 최소 크기(1~2장은 노이즈일 수 있어 숨김, 설계 3-2절 5). */
    const val MIN_GROUP = 3

    /** 묶기 시험 임계값(코사인 거리 = 1 - 코사인). 정답은 시험판 숫자로 정한다(설계 3-2절 4). */
    val THRESHOLDS = floatArrayOf(0.35f, 0.40f, 0.45f, 0.50f, 0.55f, 0.60f)

    /** 자동 추가 처음 값 [추정]: 같은 사람 확신 이하·애매 이하·둘째 후보와 거리 차. ④에서 시험판 숫자로 고친다. */
    const val T_SAME = 0.45f
    const val T_MAYBE = 0.60f
    const val MARGIN = 0.05f

    /**
     * ArcFace 계열 112×112 얼굴 기준 점(화면 왼쪽 눈, 오른쪽 눈, 코, 입 왼쪽, 입 오른쪽 — 공개 표준 값).
     * 여기서 왼쪽·오른쪽은 '사진에서 보이는 쪽'이다(ML Kit LEFT_EYE는 사람의 왼쪽 = 사진 오른쪽이라 x로 다시 가른다).
     */
    val TEMPLATE = floatArrayOf(
        38.2946f, 51.6963f,
        73.5318f, 51.5014f,
        56.0252f, 71.7366f,
        41.5493f, 92.3655f,
        70.7299f, 92.2041f,
    )

    data class Pt(val x: Float, val y: Float)

    /** ML Kit 한 얼굴에서 받은 값(사진 화소 단위). 점이 없으면 null. */
    data class Found(
        val left: Float, val top: Float, val width: Float, val height: Float,
        val yaw: Float, val roll: Float,
        val eyeA: Pt?, val eyeB: Pt?, val nose: Pt?, val mouthA: Pt?, val mouthB: Pt?,
    )

    /** 버린 까닭. OVER = 쓸 수 있지만 사진당 상한을 넘음. */
    enum class Skip { SMALL, TURNED, NO_EYES, LOW_RES, OVER }

    /** 이 얼굴로 숫자값을 만들까. null = 만든다. zoom = 숫자값용 그림이 찾기용 그림보다 몇 배 큰가. */
    fun skipOf(f: Found, imageWidth: Int, zoom: Float = 1f): Skip? = when {
        imageWidth <= 0 || f.width < imageWidth * MIN_FACE_RATIO -> Skip.SMALL
        abs(f.yaw) > MAX_YAW || abs(f.roll) > MAX_ROLL -> Skip.TURNED
        f.eyeA == null || f.eyeB == null -> Skip.NO_EYES
        minOf(f.width, f.height) * zoom < MIN_CROP -> Skip.LOW_RES
        else -> null
    }

    /** 사진 한 장의 얼굴 중 큰 것부터 MAX_FACES개. */
    fun biggest(faces: List<Found>): List<Found> = faces.sortedByDescending { it.width * it.height }.take(MAX_FACES)

    class Picked(val faces: List<Found>, val skips: Map<Skip, Int>)

    /** 숫자값을 만들 얼굴(먼저 못 쓰는 얼굴을 빼고, 남은 것 가운데 큰 것부터 상한까지)과 버린 까닭별 개수. */
    fun pick(found: List<Found>, imageWidth: Int, zoom: Float): Picked {
        val skips = HashMap<Skip, Int>()
        val good = found.filter { f -> skipOf(f, imageWidth, zoom).also { if (it != null) skips.merge(it, 1, Int::plus) } == null }
        val out = biggest(good)
        if (good.size > out.size) skips[Skip.OVER] = good.size - out.size
        return Picked(out, skips)
    }

    /** 원본(ow×oh)을 긴 변 side 안으로 줄인 크기. 키우지 않는다. */
    fun fit(ow: Int, oh: Int, side: Int): Pair<Int, Int> {
        val long = maxOf(ow, oh)
        if (long <= side || long <= 0) return ow to oh
        return maxOf(1, Math.round(ow.toFloat() * side / long)) to maxOf(1, Math.round(oh.toFloat() * side / long))
    }

    /**
     * 숫자값용으로 더 크게 읽을 긴 변. 0 = 찾기용 그림으로 충분(작은 얼굴이 없거나 원본이 더 크지 않음).
     * 크기 말고 다른 까닭으로 버릴 얼굴만 있으면 다시 읽지 않는다.
     */
    fun detailSide(found: List<Found>, imageWidth: Int, imageHeight: Int, originalWidth: Int, originalHeight: Int): Int {
        val target = minOf(DETAIL, maxOf(originalWidth, originalHeight))
        val now = maxOf(imageWidth, imageHeight)
        if (now <= 0 || target < now * 1.2f) return 0
        val zoom = target.toFloat() / now
        return if (found.any { minOf(it.width, it.height) < SHARP && skipOf(it, imageWidth, zoom) == null }) target else 0
    }

    /** 찾기용 그림에서 찾은 점·상자를 z배 큰 그림의 것으로. */
    fun scaled(f: Found, z: Float): Found {
        fun p(x: Pt?) = x?.let { Pt(it.x * z, it.y * z) }
        return f.copy(left = f.left * z, top = f.top * z, width = f.width * z, height = f.height * z, eyeA = p(f.eyeA), eyeB = p(f.eyeB), nose = p(f.nose), mouthA = p(f.mouthA), mouthB = p(f.mouthB))
    }

    /** 자를 자리(그림 화소)와 절반 줄이기 횟수, 줄인 조각에서 112×112로 보내는 변환. */
    class Cut(val left: Int, val top: Int, val width: Int, val height: Int, val halves: Int, val matrix: FloatArray)

    /**
     * 큰 얼굴을 한 번에 112로 줄이면 화소를 건너뛰어 결이 깨진다(숫자값이 흔들린다). 얼굴 둘레만 떼어 절반씩 줄인 뒤 마지막만 정렬 변환으로 줄이게 나눈다.
     * 그림 밖이면 null.
     */
    fun cut(m: FloatArray, imageWidth: Int, imageHeight: Int): Cut? {
        val det = m[0] * m[0] + m[3] * m[3]
        if (det <= 0f || det.isNaN() || imageWidth <= 0 || imageHeight <= 0) return null
        // 112 상자 네 귀를 그림으로 되돌린 자리 + 둘레 2화소.
        val xs = ArrayList<Float>(4)
        val ys = ArrayList<Float>(4)
        for (c in listOf(Pt(0f, 0f), Pt(SIDE.toFloat(), 0f), Pt(0f, SIDE.toFloat()), Pt(SIDE.toFloat(), SIDE.toFloat()))) {
            val dx = c.x - m[2]
            val dy = c.y - m[5]
            xs += (m[0] * dx + m[3] * dy) / det
            ys += (m[1] * dx + m[4] * dy) / det
        }
        var halves = 0
        var scale = sqrt(det)
        while (scale <= 0.5f && halves < 6) { scale *= 2f; halves++ }
        val step = 1 shl halves
        val l = (Math.floor(xs.min().toDouble()).toInt() - 2 * step).coerceIn(0, imageWidth)
        val t = (Math.floor(ys.min().toDouble()).toInt() - 2 * step).coerceIn(0, imageHeight)
        val r = (Math.ceil(xs.max().toDouble()).toInt() + 2 * step).coerceIn(0, imageWidth)
        val b = (Math.ceil(ys.max().toDouble()).toInt() + 2 * step).coerceIn(0, imageHeight)
        val w = (r - l) / step * step
        val h = (b - t) / step * step
        if (w <= 0 || h <= 0) return null
        val k = step.toFloat()
        val o = apply(m, Pt(l.toFloat(), t.toFloat()))
        return Cut(l, t, w, h, halves, floatArrayOf(m[0] * k, m[1] * k, o.x, m[3] * k, m[4] * k, o.y))
    }

    /**
     * 눈·코·입 점 → 112×112 기준 점으로 보내는 닮음 변환(회전·크기·옮김) 최소제곱.
     * 답은 [a, -b, tx, b, a, ty] (android.graphics.Matrix.setValues 앞 여섯 칸과 같은 순서). 눈 두 점은 꼭 있어야 한다.
     * 쓸 수 있는 점만 쓴다: 눈 둘(필수) + 코 + 입 양쪽(둘 다 있을 때).
     */
    fun align(f: Found): FloatArray? {
        val ea = f.eyeA ?: return null
        val eb = f.eyeB ?: return null
        val (el, er) = if (ea.x <= eb.x) ea to eb else eb to ea
        val src = ArrayList<Pt>(5)
        val dst = ArrayList<Pt>(5)
        src += el; dst += Pt(TEMPLATE[0], TEMPLATE[1])
        src += er; dst += Pt(TEMPLATE[2], TEMPLATE[3])
        f.nose?.let { src += it; dst += Pt(TEMPLATE[4], TEMPLATE[5]) }
        val ma = f.mouthA
        val mb = f.mouthB
        if (ma != null && mb != null) {
            val (ml, mr) = if (ma.x <= mb.x) ma to mb else mb to ma
            src += ml; dst += Pt(TEMPLATE[6], TEMPLATE[7])
            src += mr; dst += Pt(TEMPLATE[8], TEMPLATE[9])
        }
        return similarity(src, dst)
    }

    /** 점 짝(src → dst) 닮음 변환 최소제곱. 점이 한 곳에 몰려 있으면 null. */
    fun similarity(src: List<Pt>, dst: List<Pt>): FloatArray? {
        require(src.size == dst.size && src.size >= 2)
        val n = src.size
        val sx = src.sumOf { it.x.toDouble() } / n
        val sy = src.sumOf { it.y.toDouble() } / n
        val dx = dst.sumOf { it.x.toDouble() } / n
        val dy = dst.sumOf { it.y.toDouble() } / n
        var ss = 0.0
        var pa = 0.0
        var pb = 0.0
        for (i in 0 until n) {
            val px = src[i].x - sx
            val py = src[i].y - sy
            val qx = dst[i].x - dx
            val qy = dst[i].y - dy
            ss += px * px + py * py
            pa += px * qx + py * qy
            pb += px * qy - py * qx
        }
        if (ss < 1e-6) return null
        val a = pa / ss
        val b = pb / ss
        val tx = dx - (a * sx - b * sy)
        val ty = dy - (b * sx + a * sy)
        return floatArrayOf(a.toFloat(), (-b).toFloat(), tx.toFloat(), b.toFloat(), a.toFloat(), ty.toFloat())
    }

    /** 변환 m으로 점 하나 옮기기(시험·검산용). */
    fun apply(m: FloatArray, p: Pt): Pt = Pt(m[0] * p.x + m[1] * p.y + m[2], m[3] * p.x + m[4] * p.y + m[5])

    /** 모델 입력 모양(manifest.json). */
    data class Input(val layout: String, val mean: FloatArray, val std: FloatArray, val dim: Int, val name: String = "")

    /** manifest.json → 입력 모양. 112×112·RGB·NCHW/NHWC·출력 길이만 받는다. */
    fun manifest(json: String): Input {
        val o = MiniJson.obj(MiniJson.parse(json)) ?: throw IllegalArgumentException("root")
        require(MiniJson.str(o["kind"]) == "photo-face") { "kind" }
        val i = MiniJson.obj(o["input"]) ?: throw IllegalArgumentException("input")
        require(MiniJson.num(i["size"])?.toInt() == SIDE) { "size" }
        require(MiniJson.str(i["order"]) == "RGB") { "order" }
        val layout = MiniJson.str(i["layout"]) ?: ""
        require(layout == "NCHW" || layout == "NHWC") { "layout" }
        fun three(k: String): FloatArray {
            val l = MiniJson.list(i[k]) ?: throw IllegalArgumentException(k)
            require(l.size == 3) { k }
            return FloatArray(3) { (MiniJson.num(l[it]) ?: throw IllegalArgumentException(k)).toFloat() }
        }
        val std = three("std")
        require(std.all { it > 0f }) { "std" }
        val dim = MiniJson.num(MiniJson.obj(o["output"])?.get("dim"))?.toInt() ?: throw IllegalArgumentException("dim")
        require(dim in listOf(128, 192, 256, 512)) { "dim" }
        val name = MiniJson.str(i["name"]) ?: ""
        require(name.matches(Regex("[A-Za-z0-9_.:/-]{0,64}"))) { "name" }
        return Input(layout, three("mean"), std, dim, name)
    }

    /** 112×112 ARGB 화소 → 모델 입력(0~1로 나눈 뒤 (x-mean)/std). */
    fun pixels(px: IntArray, input: Input): FloatArray {
        val n = SIDE * SIDE
        require(px.size == n)
        val out = FloatArray(n * 3)
        for (i in 0 until n) {
            val c = px[i]
            val r = ((c shr 16) and 0xff) / 255f
            val g = ((c shr 8) and 0xff) / 255f
            val b = (c and 0xff) / 255f
            val v = floatArrayOf((r - input.mean[0]) / input.std[0], (g - input.mean[1]) / input.std[1], (b - input.mean[2]) / input.std[2])
            if (input.layout == "NCHW") {
                out[i] = v[0]; out[n + i] = v[1]; out[2 * n + i] = v[2]
            } else {
                out[i * 3] = v[0]; out[i * 3 + 1] = v[1]; out[i * 3 + 2] = v[2]
            }
        }
        return out
    }

    /** 좌우 뒤집은 화소(같은 얼굴 거리 검산용). */
    fun mirror(px: IntArray): IntArray = IntArray(px.size) { i -> val y = i / SIDE; val x = i % SIDE; px[y * SIDE + (SIDE - 1 - x)] }

    /** 길이 1로(L2). 길이가 0이면 null(쓰지 않음). */
    fun unit(v: FloatArray): FloatArray? {
        var s = 0.0
        for (x in v) s += x * x
        if (s < 1e-12 || s.isNaN()) return null
        val k = (1.0 / sqrt(s)).toFloat()
        return FloatArray(v.size) { v[it] * k }
    }

    /** 코사인 거리(길이 1끼리 = 1 - 내적). 0 = 같음, 2 = 반대. */
    fun dist(a: FloatArray, b: FloatArray): Float {
        require(a.size == b.size)
        var d = 0f
        for (i in a.indices) d += a[i] * b[i]
        return 1f - d
    }

    /**
     * 평균 연결 응집 묶기: 묶음 사이 평균 거리가 t 이하인 동안 가장 가까운 두 묶음을 합친다.
     * 답은 얼굴마다 묶음 번호(0부터, 묶음 크기 큰 순서). 얼굴 수 N에 N² 메모리·N³ 이하 계산(시험판 상한 안에서 충분).
     */
    fun cluster(vecs: List<FloatArray>, t: Float): IntArray {
        val n = vecs.size
        if (n == 0) return IntArray(0)
        val d = Array(n) { i -> FloatArray(n) { j -> if (i == j) 0f else dist(vecs[i], vecs[j]) } }
        val size = IntArray(n) { 1 }
        val alive = BooleanArray(n) { true }
        val root = IntArray(n) { it }
        while (true) {
            var bi = -1
            var bj = -1
            var best = Float.MAX_VALUE
            for (i in 0 until n) {
                if (!alive[i]) continue
                val row = d[i]
                for (j in i + 1 until n) {
                    if (alive[j] && row[j] < best) { best = row[j]; bi = i; bj = j }
                }
            }
            if (bi < 0 || best > t) break
            // bj를 bi로 합친다(Lance–Williams 평균 연결).
            val si = size[bi].toFloat()
            val sj = size[bj].toFloat()
            for (k in 0 until n) {
                if (!alive[k] || k == bi || k == bj) continue
                val v = (d[bi][k] * si + d[bj][k] * sj) / (si + sj)
                d[bi][k] = v; d[k][bi] = v
            }
            size[bi] += size[bj]
            alive[bj] = false
            for (k in 0 until n) if (root[k] == bj) root[k] = bi
        }
        // 묶음 번호를 크기 큰 순서(같으면 먼저 나온 얼굴)로 0부터.
        val order = root.distinct().sortedWith(compareByDescending<Int> { r -> root.count { it == r } }.thenBy { r -> root.indexOfFirst { it == r } })
        val no = order.withIndex().associate { (i, r) -> r to i }
        return IntArray(n) { no.getValue(root[it]) }
    }

    enum class Judge { SAME, MAYBE, NONE }

    /** 가장 가까운 사람 거리 d1·둘째 d2(없으면 null)로 자동 추가·확인 대기·안 붙임(설계 3-2절 8, 보수적 기본). */
    fun judge(d1: Float, d2: Float?, tSame: Float = T_SAME, tMaybe: Float = T_MAYBE, margin: Float = MARGIN): Judge = when {
        d1 > tMaybe -> Judge.NONE
        d1 <= tSame && (d2 == null || d2 - d1 >= margin) -> Judge.SAME
        else -> Judge.MAYBE
    }

    /** 임계값 하나의 묶기 결과 요약(숫자만). photos = 크기 MIN_GROUP 이상 묶음에 든 사진 수(같은 사진 겹치면 한 번). */
    data class Groups(val t: Float, val groups: Int, val photos: Int, val biggest: Int)

    fun summarize(labels: IntArray, photoOf: IntArray, t: Float): Groups {
        require(labels.size == photoOf.size)
        val sizes = HashMap<Int, Int>()
        for (l in labels) sizes[l] = (sizes[l] ?: 0) + 1
        val big = sizes.filterValues { it >= MIN_GROUP }.keys
        val photos = labels.indices.filter { labels[it] in big }.map { photoOf[it] }.toSet().size
        return Groups(t, big.size, photos, sizes.values.maxOrNull() ?: 0)
    }

    /** 시험 한 번의 숫자 결과(사진·얼굴·숫자값 원본은 들지 않는다). */
    data class Report(
        val model: Boolean,
        val photos: Int,
        val total: Int,
        val withFace: Int,
        val faces: Int,
        val kept: Int,
        val skipped: Map<Skip, Int>,
        val msDetect: Long,
        val msEmbed: Long,
        val msTotal: Long,
        val batteryStart: Int,
        val batteryEnd: Int,
        val chargeUsedMah: Int,
        val modelBytes: Long,
        val apkBytes: Long,
        val flip: Float,
        val other: Float,
        val groups: List<Groups>,
        val stop: String,
    )

    /** 사진 한 장당 평균 ms(사진 0장이면 0). */
    fun perPhoto(ms: Long, photos: Int): Long = if (photos <= 0) 0 else ms / photos

    /** 5천 장 추정 분(사진당 평균으로). */
    fun estimateMinutes(msPerPhoto: Long, photos: Int = 5000): Long = msPerPhoto * photos / 60000

    private fun f2(v: Float): String = if (v.isNaN() || v.isInfinite()) "null" else String.format(java.util.Locale.ROOT, "%.3f", v)

    /** 'face:probe:{…}' 상태 글 — 숫자·정해진 낱말만(사진 이름·번호·숫자값 없음). */
    fun stateMessage(state: String, done: Int, total: Int, r: Report?): String {
        require(state in STATES)
        val sb = StringBuilder("face:probe:{\"state\":\"").append(state).append("\",\"done\":").append(done.coerceAtLeast(0))
            .append(",\"total\":").append(total.coerceAtLeast(0))
        if (r != null) {
            val per = perPhoto(r.msTotal, r.photos)
            sb.append(",\"model\":").append(r.model)
                .append(",\"photos\":").append(r.photos).append(",\"withFace\":").append(r.withFace)
                .append(",\"faces\":").append(r.faces).append(",\"kept\":").append(r.kept)
                .append(",\"skip\":{").append(Skip.entries.joinToString(",") { "\"${it.name.lowercase()}\":${r.skipped[it] ?: 0}" }).append("}")
                .append(",\"msPhoto\":").append(per)
                .append(",\"msDetect\":").append(perPhoto(r.msDetect, r.photos))
                .append(",\"msEmbed\":").append(if (r.kept > 0) r.msEmbed / r.kept else 0)
                .append(",\"min5000\":").append(estimateMinutes(per))
                .append(",\"battery\":[").append(r.batteryStart).append(",").append(r.batteryEnd).append("]")
                .append(",\"mah\":").append(r.chargeUsedMah)
                .append(",\"modelMb\":").append(f2(r.modelBytes / 1048576f))
                .append(",\"apkMb\":").append(f2(r.apkBytes / 1048576f))
                .append(",\"flip\":").append(f2(r.flip)).append(",\"other\":").append(f2(r.other))
                .append(",\"groups\":[").append(r.groups.joinToString(",") { "{\"t\":${f2(it.t)},\"n\":${it.groups},\"photos\":${it.photos},\"big\":${it.biggest}}" }).append("]")
                .append(",\"stop\":\"").append(if (r.stop in STOPS) r.stop else "error").append("\"")
        }
        return sb.append("}").toString()
    }

    val STATES = listOf("ready", "running", "done", "access", "busy")
    val STOPS = listOf("all", "limit", "time", "error", "access")
    const val NONE_MESSAGE = "face:probe:none"
}
