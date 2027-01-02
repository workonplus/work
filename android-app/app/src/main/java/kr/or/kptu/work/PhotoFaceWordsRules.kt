package kr.or.kptu.work

/**
 * 얼굴 자리 낱말(이슈 5626번, 설계 docs/design/photo-clip-words.md 17절): 사진 전체로는 거의 못 맞추는 얼굴 둘레 물건(안경·모자 등)을
 * 사람 묶기가 이미 찾아 둔 얼굴 네모로 잘라 같은 사진 뜻 모델로 보고 찾는 말을 고르는 규칙(JVM 시험 — PhotoFaceWordsTest).
 * - 얼굴을 새로 찾지 않는다. 네모는 얼굴 줄에서 읽기만 하고(PhotoPeopleRules.seenUrl), 얼굴 줄·묶음·숫자값은 건드리지 않는다.
 * - 낱말마다 직선 판정 하나(숫자 묶음 차원만큼의 무게 + 치우침)와 문턱 하나. 공개 사진으로 재어 통과한 낱말만 표(face-words.json)에 있다.
 * - 걸친 물건처럼 눈에 보이는 것만 본다. 나이·성별·인종·감정·건강은 짐작하지 않는다.
 */
object PhotoFaceWordsRules {
    const val ASSET = "${PhotoClipRules.DIR}/face-words.json"
    /** 사진당 볼 얼굴 수(큰 것부터). */
    const val MAX_FACES = 4
    /** 얼굴 줄 읽기 한 번의 사진 수(얼굴 줄 읽기 주소의 상한과 같다). */
    const val CHUNK = PhotoPeopleRules.CHUNK
    /** 자른 그림이 이 화소보다 작으면 보지 않는다(흐려서 못 가른다). */
    const val MIN_CUT = 48
    /** 가장 작은 얼굴을 자른 그림이 이 화소쯤 되게 사진을 줄여 읽는다. */
    const val WANT_CUT = 320
    const val READ_MIN = 480
    const val READ_MAX = 2000

    /** 낱말 하나. group이 같은 낱말은 한 얼굴에 가장 잘 맞는 하나만(안경·선글라스). */
    class Item(val id: String, val word: String, val group: String, val cut: Float, val bias: Float, val weights: FloatArray)

    /** owns = 얼굴 자리가 있는 사진에서는 사진 전체로 붙이지 않는 낱말(사전 줄 번호) — 얼굴 자리 판정이 맡는다. */
    class Table(val version: Int, val scale: Float, val up: Float, val items: List<Item>, val owns: Set<Int>)

    fun table(json: String, dict: List<PhotoClipRules.Entry>, dim: Int): Table {
        val o = MiniJson.obj(MiniJson.parse(json)) ?: throw IllegalArgumentException("root")
        val version = MiniJson.num(o["version"])?.toInt() ?: throw IllegalArgumentException("version")
        require(version in 1..9999) { "version" }
        val scale = MiniJson.num(o["scale"])?.toFloat() ?: throw IllegalArgumentException("scale")
        val up = MiniJson.num(o["up"])?.toFloat() ?: throw IllegalArgumentException("up")
        require(scale in 1f..4f && up in 0f..1f) { "cut" }
        val at = HashMap<String, Int>()
        dict.forEachIndexed { i, e -> at[e.id] = i }
        fun line(id: Any?, ko: Any?): Int {
            val i = at[MiniJson.str(id) ?: ""] ?: throw IllegalArgumentException("word id")
            require(dict[i].ko == ko) { "word" }
            return i
        }
        val seen = HashSet<Int>()
        val items = (MiniJson.list(o["words"]) ?: throw IllegalArgumentException("words")).map { v ->
            val w = MiniJson.obj(v) ?: throw IllegalArgumentException("word")
            val i = line(w["id"], w["ko"])
            require(seen.add(i)) { "word twice" }
            val cut = MiniJson.num(w["cut"])?.toFloat() ?: throw IllegalArgumentException("cut")
            // 서버 규칙(app_photo_word_shown)은 점수 0.01 미만을 쓰지 않는다. 얼굴 자리 문턱은 늘 그보다 훨씬 높다.
            require(cut >= 0.5f && cut < 1f) { "cut" }
            val step = MiniJson.num(w["step"])?.toFloat() ?: throw IllegalArgumentException("step")
            val bias = MiniJson.num(w["bias"])?.toFloat() ?: throw IllegalArgumentException("bias")
            require(step > 0f && step.isFinite() && bias.isFinite()) { "step" }
            val raw = java.util.Base64.getDecoder().decode(MiniJson.str(w["w"]) ?: "")
            require(raw.size == dim) { "weights" }
            Item(dict[i].id, dict[i].ko, MiniJson.str(w["group"]) ?: throw IllegalArgumentException("group"), cut, bias, FloatArray(dim) { raw[it] * step })
        }
        val owns = (MiniJson.list(o["owns"]) ?: throw IllegalArgumentException("owns")).map { v ->
            val w = MiniJson.obj(v) ?: throw IllegalArgumentException("own")
            line(w["id"], w["ko"])
        }.toSet()
        require(items.isNotEmpty()) { "empty" }
        return Table(version, scale, up, items, owns)
    }

    // ── 자를 자리 ──

    class Square(val left: Int, val top: Int, val side: Int)

    /**
     * 얼굴 네모(0~1000, 얼굴 줄의 box) → 너비·높이 w×h 그림에서 자를 정사각형. 한 변 = 얼굴 긴 변 × scale, 모자가 들어오게 up만큼 위로,
     * 그림 밖으로 나가면 안으로 민다. 측정(scripts/photo-clip/faces.py cut)과 같은 셈이다. 모양이 틀리면 null.
     */
    fun cut(box: IntArray, w: Int, h: Int, t: Table): Square? {
        if (box.size != 4 || w <= 0 || h <= 0 || box[2] <= box[0] || box[3] <= box[1] || box.any { it !in 0..1000 }) return null
        val fw = (box[2] - box[0]) / 1000f * w
        val fh = (box[3] - box[1]) / 1000f * h
        val long = maxOf(fw, fh)
        val side = minOf(Math.round(long * t.scale), w, h)
        if (side <= 0) return null
        val cx = box[0] / 1000f * w + fw / 2
        val cy = box[1] / 1000f * h + fh / 2 - long * t.up
        return Square(Math.round(cx - side / 2f).coerceIn(0, w - side), Math.round(cy - side / 2f).coerceIn(0, h - side), side)
    }

    /** 볼 얼굴: 원본 크기 기준으로 자를 만큼 큰 것만, 큰 것부터 MAX_FACES개. */
    fun faces(boxes: List<IntArray>, w: Int, h: Int, t: Table): List<IntArray> =
        boxes.mapNotNull { b -> cut(b, w, h, t)?.takeIf { it.side >= MIN_CUT }?.let { b to it.side } }.sortedByDescending { it.second }.take(MAX_FACES).map { it.first }

    /** 사진을 읽을 긴 변(원본보다 키우지 않는다): 볼 얼굴 가운데 가장 작은 것이 WANT_CUT 화소쯤 되게. 볼 얼굴이 없으면 0. */
    fun readSide(boxes: List<IntArray>, w: Int, h: Int, t: Table): Int {
        val small = faces(boxes, w, h, t).mapNotNull { cut(it, w, h, t)?.side }.minOrNull() ?: return 0
        val long = maxOf(w, h)
        return Math.round(long.toFloat() * WANT_CUT / small).coerceIn(READ_MIN, READ_MAX).coerceAtMost(long)
    }

    // ── 판정 ──

    /** 얼굴 하나의 숫자 묶음 → 낱말마다 맞을 확률(표 차례). */
    fun scores(vec: FloatArray, t: Table): FloatArray {
        var sum = 0.0
        for (x in vec) sum += x.toDouble() * x
        val norm = Math.sqrt(sum)
        return FloatArray(t.items.size) { k ->
            val item = t.items[k]
            require(item.weights.size == vec.size) { "dim" }
            var z = 0.0
            for (i in vec.indices) z += vec[i].toDouble() * item.weights[i]
            if (norm > 0.0) (1.0 / (1.0 + Math.exp(-(z / norm + item.bias)))).toFloat() else 0f
        }
    }

    /** 얼굴들의 점수 → 사진에 붙일 찾는 말(낱말마다 한 번, 점수는 가장 높은 얼굴 것). 한 얼굴에서 같은 묶음(group)은 가장 높은 하나만. */
    fun words(faces: List<FloatArray>, t: Table, scanVersion: Int): List<PhotoWordsRules.Word> {
        val best = LinkedHashMap<Int, Float>()
        for (s in faces) {
            val on = t.items.indices.filter { s[it] >= t.items[it].cut }
            for (same in on.groupBy { t.items[it].group }.values) {
                val k = same.maxByOrNull { s[it] } ?: continue
                best.merge(k, s[k], ::maxOf)
            }
        }
        return best.entries.sortedByDescending { it.value }.map { (k, v) -> PhotoWordsRules.Word(t.items[k].word, PhotoClipRules.clipLabel(scanVersion, t.items[k].id), v.coerceIn(0f, 1f)) }
    }

    // ── 차례 ──

    /** 사람 묶기가 이 사진을 이미 봤나(얼굴 줄이 있으면 서버에 있다). */
    fun seen(id: Long, people: PhotoWordsRules.Progress): Boolean =
        people.started && people.table == PhotoPeopleRules.SCAN && id <= people.hi && (people.full || id >= people.lo)

    /** 이번에 얼굴 자리를 볼 사진: 찾는 말과 같은 차례(새 사진 먼저, 그다음 최신부터)로, 사람 묶기가 아직 안 본 사진 앞에서 멈춘다(다음 실행이 이어 본다). */
    fun plan(ids: List<Long>, p: PhotoWordsRules.Progress, people: PhotoWordsRules.Progress, limit: Int = PhotoWordsRules.PER_RUN): List<Long> {
        val all = PhotoWordsRules.plan(ids, p, Int.MAX_VALUE)
        val newer = all.takeWhile { it > p.hi }
        // 새 사진이 막혀도 처음 전체의 남은 것은 이어 간다.
        return (newer.takeWhile { seen(it, people) } + all.drop(newer.size).takeWhile { seen(it, people) }).take(limit.coerceAtLeast(0))
    }

    /** 얼굴 줄 읽기 답 → 이번 실행의 끝 모양(null = 계속). 사람 묶기가 꺼진 계정의 거절은 얼굴 낱말만 건너뛴다(찾는 말 전체를 쉬게 하지 않는다). */
    fun endOf(sent: PhotoPeopleRules.Sent): PhotoWordsRules.End? = when (sent) {
        PhotoPeopleRules.Sent.Ok -> null
        PhotoPeopleRules.Sent.SignedOut -> PhotoWordsRules.End.SignedOut
        is PhotoPeopleRules.Sent.Failed -> PhotoWordsRules.End.SendFailed
        else -> PhotoWordsRules.End.Finished
    }
}
