package kr.or.kptu.work

/**
 * PHOTO-찾는말 ② PV2(설계 docs/design/photo-clip-words.md 3·4·5절): 사진 뜻 모델로 폰 사진에 붙일 한국어 낱말을 고르는 규칙.
 * 안드로이드 없이 시험하는 부분만 둔다: 지문표(lock.json)·모델 설명(manifest.json)·낱말 사전(ko-dict.tsv) 읽기, 낱말 숫자 묶음(float16) 풀기,
 * 사진 화소 → 모델 입력, 점수(시그모이드) → 문턱·상위 N·같은 뜻 건너뛰기, 사진 속 글자 → 낱말 거르기, 서버에 적을 줄(label 모양).
 * 사진·작은 그림·사진 숫자 묶음은 폰 밖으로 나가지 않는다. 서버로 가는 것은 낱말·label·점수뿐(PhotoWordsRules.body).
 */
object PhotoClipRules {
    const val DIR = "photo-clip"
    const val LOCK_ASSET = "$DIR/lock.json"
    const val MANIFEST_ASSET = "$DIR/manifest.json"
    const val DICT_ASSET = "ko-dict.tsv"
    /** 사진 한 장으로는 맞고 틀림을 가를 수 없어 붙이지 않는 낱말(사전은 모델 준비물과 줄 순서로 묶여 있어 따로 둔다). */
    const val OFF_ASSET = "ko-dict-off.tsv"
    /** 글자 인식 낱말의 점수(모델 점수와 섞지 않는다 — 사진 속에 그 글자가 실제로 보였다는 뜻). */
    const val OCR_SCORE = 1f

    private val HEX = Regex("^[0-9a-f]{64}$")
    private val FILE = Regex("^[a-z0-9][a-z0-9.-]{0,60}$")
    private val DICT_ID = Regex("^([a-z]+)-(\\d{4})$")
    private val DICT_KO = Regex("^[\\uAC00-\\uD7A3]+( [\\uAC00-\\uD7A3]+)*$")

    // ── 지문표(lock.json, 앱에 같이 들어감) ──

    data class Pick(val threshold: Float, val top: Int, val near: Float, val textTop: Int)

    data class Lock(
        val scanVersion: Int,
        /** 사진 숫자 묶음(닮은 사진)의 판 — 모델이 바뀔 때만 오른다. 고르기 값만 바뀐 다시 훑기에서는 숫자 묶음을 다시 만들지 않는다. */
        val lookVersion: Int,
        val method: String,
        val dictSha256: String,
        val dictCount: Int,
        val pick: Pick,
        val ocrMax: Int,
        val files: Map<String, Long>,
    ) {
        val modelAsset get() = "$DIR/" + files.keys.first { it.endsWith(".onnx") }
        val wordsAsset get() = "$DIR/words-$method.f16"
    }

    fun lock(json: String): Lock {
        val o = MiniJson.obj(MiniJson.parse(json)) ?: throw IllegalArgumentException("root")
        val v = MiniJson.num(o["scan_version"])?.toInt() ?: throw IllegalArgumentException("scan_version")
        require(v in 1..9999) { "scan_version" }
        val look = MiniJson.num(o["look_version"])?.toInt() ?: throw IllegalArgumentException("look_version")
        require(look in 1..v) { "look_version" }
        val method = MiniJson.str(o["method"]) ?: throw IllegalArgumentException("method")
        require(method in setOf("ko", "en", "mix")) { "method" }
        val dictSha = MiniJson.str(o["dict_sha256"]) ?: ""
        require(HEX.matches(dictSha)) { "dict_sha256" }
        val count = MiniJson.num(o["dict_count"])?.toInt() ?: throw IllegalArgumentException("dict_count")
        require(count in 1..100_000) { "dict_count" }
        val p = MiniJson.obj(o["pick"]) ?: throw IllegalArgumentException("pick")
        val pick = Pick(
            MiniJson.num(p["threshold"])?.toFloat() ?: throw IllegalArgumentException("threshold"),
            MiniJson.num(p["top"])?.toInt() ?: throw IllegalArgumentException("top"),
            MiniJson.num(p["near"])?.toFloat() ?: throw IllegalArgumentException("near"),
            MiniJson.num(p["text_top"])?.toInt() ?: throw IllegalArgumentException("text_top"),
        )
        require(pick.threshold > 0f && pick.threshold < 1f) { "threshold" }
        require(pick.top in 1..10) { "top" }
        require(pick.near > 0f && pick.near <= 1f) { "near" }
        require(pick.textTop in 0..50) { "text_top" }
        val ocr = MiniJson.obj(o["ocr"]) ?: throw IllegalArgumentException("ocr")
        val ocrMax = MiniJson.num(ocr["max"])?.toInt() ?: throw IllegalArgumentException("ocr.max")
        require(ocrMax in 0..10) { "ocr.max" }
        val fo = MiniJson.obj(o["files"]) ?: throw IllegalArgumentException("files")
        val files = LinkedHashMap<String, Long>()
        for ((name, spec) in fo) {
            val s = MiniJson.obj(spec) ?: throw IllegalArgumentException("file")
            require(FILE.matches(name)) { "file name" }
            require(HEX.matches(MiniJson.str(s["sha256"]) ?: "")) { "sha256 $name" }
            val bytes = MiniJson.num(s["bytes"])?.toLong() ?: throw IllegalArgumentException("bytes")
            require(bytes > 0) { "bytes" }
            files[name] = bytes
        }
        require(files.keys.count { it.endsWith(".onnx") } == 1 && "words-$method.f16" in files && "manifest.json" in files) { "files" }
        return Lock(v, look, method, dictSha, count, pick, ocrMax, files)
    }

    // ── 모델 설명(manifest.json, 모델을 만든 workflow가 씀) ──

    data class Manifest(val size: Int, val mean: FloatArray, val std: FloatArray, val scale: Float, val bias: Float, val dim: Int, val dictSha256: String, val dictCount: Int)

    fun manifest(json: String, lock: Lock): Manifest {
        val o = MiniJson.obj(MiniJson.parse(json)) ?: throw IllegalArgumentException("root")
        require(MiniJson.str(o["kind"]) == "photo-clip") { "kind" }
        val pp = MiniJson.obj(o["preprocess"]) ?: throw IllegalArgumentException("preprocess")
        require(MiniJson.str(pp["resize"]) == "squash" && MiniJson.str(pp["layout"]) == "NCHW") { "resize" }
        val size = MiniJson.num(pp["size"])?.toInt() ?: throw IllegalArgumentException("size")
        require(size in 1..1024) { "size" }
        val sc = MiniJson.num(pp["scale"]) ?: throw IllegalArgumentException("scale")
        require(kotlin.math.abs(sc - 1.0 / 255) < 1e-9) { "pixel scale" }
        fun three(k: String) = (MiniJson.list(pp[k]) ?: throw IllegalArgumentException(k)).map { (MiniJson.num(it) ?: throw IllegalArgumentException(k)).toFloat() }
            .also { require(it.size == 3) { k } }.toFloatArray()
        val mean = three("mean")
        val std = three("std")
        require(std.all { it > 0f }) { "std" }
        val score = MiniJson.obj(o["score"]) ?: throw IllegalArgumentException("score")
        require(MiniJson.str(score["type"]) == "sigmoid") { "score type" }
        val scale = MiniJson.num(score["scale"])?.toFloat() ?: throw IllegalArgumentException("scale")
        val bias = MiniJson.num(score["bias"])?.toFloat() ?: throw IllegalArgumentException("bias")
        require(scale > 0f && scale.isFinite() && bias.isFinite()) { "score values" }
        require(MiniJson.str(o["words_dtype"]) == "float16-le") { "words_dtype" }
        val dim = MiniJson.num(o["dim"])?.toInt() ?: throw IllegalArgumentException("dim")
        require(dim in 1..4096) { "dim" }
        val d = MiniJson.obj(o["dict"]) ?: throw IllegalArgumentException("dict")
        val dictSha = MiniJson.str(d["sha256"]) ?: ""
        val dictCount = MiniJson.num(d["count"])?.toInt() ?: -1
        // 모델을 만든 사전 = 앱에 든 지문표의 사전(줄 순서가 낱말 숫자 묶음 순서다).
        require(dictSha == lock.dictSha256 && dictCount == lock.dictCount) { "dict" }
        require(lock.files[lock.wordsAsset.removePrefix("$DIR/")] == dictCount.toLong() * dim * 2) { "words size" }
        return Manifest(size, mean, std, scale, bias, dim, dictSha, dictCount)
    }

    // ── 낱말 사전(app/photo-labels/ko-dict.tsv — 저장소 한 곳, 앱 assets로 그대로) ──

    data class Entry(val id: String, val cat: String, val ko: String)

    /** 사전 읽기(scripts/photo-clip/build.py load_dict와 같은 규칙). 줄 순서 = 낱말 숫자 묶음 줄 순서. */
    fun dict(tsv: String): List<Entry> {
        val out = ArrayList<Entry>()
        val seenId = HashSet<String>()
        val seenKo = HashSet<String>()
        var version = false
        for (line in tsv.split('\n')) {
            val l = line.removeSuffix("\r")
            if (l.isBlank()) continue
            if (l.startsWith("#")) {
                if (Regex("^# version \\d+$").matches(l)) version = true
                continue
            }
            val p = l.split('\t')
            require(p.size == 5) { "columns" }
            val m = DICT_ID.matchEntire(p[0]) ?: throw IllegalArgumentException("id")
            require(m.groupValues[1] == p[1]) { "category" }
            require(DICT_KO.matches(p[2]) && p[2].length <= 15) { "ko" }
            require(seenId.add(p[0]) && seenKo.add(p[2])) { "duplicate" }
            out += Entry(p[0], p[1], p[2])
        }
        require(version && out.isNotEmpty()) { "version" }
        return out
    }

    /** 붙이지 않을 낱말 목록(id·낱말·까닭·대신 찾을 말) → 사전 줄 번호. 사전에 없는 줄이나 낱말이 다른 줄이 있으면 IllegalArgumentException. */
    fun off(tsv: String, dict: List<Entry>): Set<Int> {
        val at = HashMap<String, Int>()
        dict.forEachIndexed { i, e -> at[e.id] = i }
        val out = HashSet<Int>()
        for (line in tsv.split('\n')) {
            val l = line.removeSuffix("\r")
            if (l.isBlank() || l.startsWith("#")) continue
            val p = l.split('\t')
            require(p.size == 4) { "off columns" }
            val i = at[p[0]] ?: throw IllegalArgumentException("off id")
            require(dict[i].ko == p[1] && out.add(i)) { "off word" }
        }
        return out
    }

    fun sha256Hex(bytes: ByteArray): String =
        java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { String.format(java.util.Locale.ROOT, "%02x", it) }

    // ── 낱말 숫자 묶음(float16, 작은 끝 먼저) ──

    /** float16 비트 → float(IEEE 754 half). */
    fun halfToFloat(h: Int): Float {
        val sign = (h shr 15) and 1
        val exp = (h shr 10) and 0x1f
        val mant = h and 0x3ff
        val bits = when {
            exp == 0 && mant == 0 -> sign shl 31
            exp == 0 -> { // 아주 작은 수(정규화 안 된 수)
                var e = -1
                var m = mant
                while ((m and 0x400) == 0) { m = m shl 1; e++ }
                (sign shl 31) or ((127 - 15 - e) shl 23) or ((m and 0x3ff) shl 13)
            }
            exp == 0x1f -> (sign shl 31) or (0xff shl 23) or (mant shl 13)
            else -> (sign shl 31) or ((exp - 15 + 127) shl 23) or (mant shl 13)
        }
        return java.lang.Float.intBitsToFloat(bits)
    }

    /** 낱말 숫자 묶음 파일 → 낱말×dim float 배열(줄마다 길이 1로 맞춤). 크기가 다르면 IllegalArgumentException. */
    fun wordVectors(bytes: java.nio.ByteBuffer, count: Int, dim: Int): FloatArray {
        require(bytes.remaining().toLong() == count.toLong() * dim * 2) { "words size" }
        val b = bytes.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        val out = FloatArray(count * dim)
        for (i in out.indices) out[i] = halfToFloat(b.short.toInt() and 0xffff)
        for (r in 0 until count) normalize(out, r * dim, dim)
        return out
    }

    private fun normalize(v: FloatArray, off: Int, dim: Int) {
        var s = 0.0
        for (i in off until off + dim) s += v[i].toDouble() * v[i]
        val n = kotlin.math.sqrt(s).toFloat()
        if (n > 0f && n.isFinite()) for (i in off until off + dim) v[i] /= n
    }

    // ── 사진 → 모델 입력 ──

    /**
     * 모델 크기로 줄인 사진 화소(ARGB, 한 줄씩) → 모델 입력(1×3×size×size, 0~1 → (x-mean)/std). build.py prep와 같다.
     * 작은 그림 읽기(긴 변 480 안)와 정사각형으로 늘려 맞추기는 안드로이드 쪽(PhotoClip)이 한다.
     */
    fun pixels(argb: IntArray, size: Int, m: Manifest): FloatArray {
        require(size == m.size && argb.size == size * size) { "pixels" }
        val plane = size * size
        val out = FloatArray(3 * plane)
        for (i in 0 until plane) {
            val c = argb[i]
            out[i] = (((c shr 16) and 0xff) / 255f - m.mean[0]) / m.std[0]
            out[plane + i] = (((c shr 8) and 0xff) / 255f - m.mean[1]) / m.std[1]
            out[2 * plane + i] = ((c and 0xff) / 255f - m.mean[2]) / m.std[2]
        }
        return out
    }

    // ── 점수·고르기 ──

    /** 사진 숫자 묶음 × 낱말 숫자 묶음 → 낱말마다 '맞을 확률'(시그모이드(배율 × 코사인 + 치우침)). */
    fun scores(image: FloatArray, words: FloatArray, dim: Int, m: Manifest): FloatArray {
        require(image.size == dim && words.size % dim == 0) { "dim" }
        val img = image.copyOf()
        normalize(img, 0, dim)
        val n = words.size / dim
        val out = FloatArray(n)
        for (r in 0 until n) {
            var dot = 0f
            val off = r * dim
            for (k in 0 until dim) dot += img[k] * words[off + k]
            out[r] = (1.0 / (1.0 + kotlin.math.exp(-(m.scale * dot + m.bias).toDouble()))).toFloat()
        }
        return out
    }

    data class Picked(val index: Int, val score: Float)

    /**
     * 문턱 이상, 점수 높은 순으로 최대 top개. 이미 고른 낱말과 숫자 묶음이 아주 가까운(코사인 > near) 낱말은 건너뛴다(같은 뜻 둘 붙지 않게, 점수 높은 쪽만).
     * off = 붙이지 않을 낱말(사전 줄 번호) — 고르기 전에 빼서 빈자리를 다음 말이 채운다.
     */
    fun pick(scores: FloatArray, words: FloatArray, dim: Int, p: Pick, off: Set<Int> = emptySet()): List<Picked> {
        val order = scores.indices.filter { it !in off && !scores[it].isNaN() && scores[it] >= p.threshold }.sortedByDescending { scores[it] }
        val out = ArrayList<Picked>()
        for (i in order) {
            if (out.size >= p.top) break
            if (out.any { cos(words, dim, it.index, i) > p.near }) continue
            out += Picked(i, scores[i])
        }
        return out
    }

    private fun cos(words: FloatArray, dim: Int, a: Int, b: Int): Float {
        var s = 0f
        for (k in 0 until dim) s += words[a * dim + k] * words[b * dim + k]
        return s
    }

    /** 글자 인식을 돌릴 사진인지: 점수 상위 textTop개(문턱 없이) 안에 글자 분류(text: 간판·메뉴판·영수증·문서 등) 낱말이 있다. */
    fun needsText(scores: FloatArray, dict: List<Entry>, textTop: Int): Boolean {
        if (textTop <= 0) return false
        return scores.indices.sortedByDescending { scores[it] }.take(textTop).any { dict[it].cat == "text" }
    }

    // ── 사진 속 글자 → 낱말 ──

    private val EMAIL = Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+")
    private val URLISH = Regex("(?i)(https?://|www\\.)\\S+|\\b[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.(com|net|org|kr|co|io|me|ly|gl|info|biz)\\b\\S*")
    private val PHONEISH = Regex("(?<![0-9A-Za-z\\uAC00-\\uD7A3])\\+?\\d[\\d ()./-]{6,}\\d(?![0-9A-Za-z\\uAC00-\\uD7A3])")
    private val SPLIT = Regex("[^0-9A-Za-z\\uAC00-\\uD7A3]+")
    private val LETTER = Regex("[A-Za-z\\uAC00-\\uD7A3]")
    private val LONG_DIGITS = Regex("\\d{5,}")
    private val BLANKS = Regex("\\s+")
    /** PHO3 ④: 사진 속 글자에서 찾은 '내가 예전에 단 말'은 사진마다 이만큼까지. */
    const val MINE_MAX = 5

    /**
     * PHO3 ④(요청 #4092): 사진 속 글자 인식 결과에 내가 예전에 단 찾는 말(mine)이 들어 있으면 그 말을 그대로 돌려준다.
     * 띄어쓰기·큰작은 글자는 무시하고 맞춘다('가짜 공원' 글자 = '가짜공원' 말). 2자 이상·글자(한글·영문) 하나 이상·숫자 5자리 이상 아님만.
     * 긴 말 먼저, 같은 말(띄어쓰기·글자 크기만 다름)은 한 번, 최대 max개. 글은 폰 밖으로 나가지 않고 맞은 내 말만 서버로 간다.
     */
    fun mineHits(text: String, mine: List<String>, max: Int = MINE_MAX): List<String> {
        if (max <= 0 || mine.isEmpty() || text.isBlank()) return emptyList()
        val flat = BLANKS.replace(text, "").lowercase(java.util.Locale.ROOT)
        val out = ArrayList<String>()
        val seen = HashSet<String>()
        for (w in mine.sortedByDescending { BLANKS.replace(it, "").length }) {
            val key = BLANKS.replace(w, "").lowercase(java.util.Locale.ROOT)
            if (key.length < 2 || !LETTER.containsMatchIn(key) || LONG_DIGITS.containsMatchIn(key) || !seen.add(key)) continue
            if (PhotoWordsRules.tidyWord(w) == null || !flat.contains(key)) continue
            out += PhotoWordsRules.tidyWord(w)!!
            if (out.size >= max) break
        }
        return out
    }

    /**
     * 글자 인식 결과 글 → 찾는 말(설계 5절): 메일·주소(URL)·전화번호 모양은 통째로 먼저 지우고, 한글·영문·숫자 조각으로 나눈 뒤
     * 2~15자, 글자(한글·영문)가 하나 이상, 숫자가 5자리 넘게 이어지지 않은 것만. 영문은 작은 글자로. 여러 번 나온 것·긴 것 먼저 최대 max개.
     * 카드·전화·계좌 번호 같은 숫자 줄은 서버에 가지 않는다.
     */
    fun ocrWords(text: String, max: Int): List<String> {
        if (max <= 0) return emptyList()
        val clean = PHONEISH.replace(URLISH.replace(EMAIL.replace(text, " "), " "), " ")
        val count = LinkedHashMap<String, Int>()
        for (raw in clean.split(SPLIT)) {
            val w = raw.lowercase(java.util.Locale.ROOT)
            if (w.length !in 2..15 || !LETTER.containsMatchIn(w) || LONG_DIGITS.containsMatchIn(w)) continue
            count[w] = (count[w] ?: 0) + 1
        }
        return count.entries.sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenByDescending { it.key.length })
            .map { it.key }.take(max)
    }

    // ── 서버에 적을 낱말 ──

    fun clipLabel(scanVersion: Int, id: String) = "clip:$scanVersion:$id"
    fun ocrLabel(scanVersion: Int) = "ocr:$scanVersion"

    /** 고른 낱말(사전 대표 낱말) + 글자 낱말(같은 낱말이면 하나만). label은 어디서 왔는지(clip:<판>:<사전 id> / ocr:<판>). */
    fun words(picked: List<Picked>, dict: List<Entry>, ocr: List<String>, scanVersion: Int): List<PhotoWordsRules.Word> {
        val out = LinkedHashMap<String, PhotoWordsRules.Word>()
        for (p in picked) {
            val e = dict[p.index]
            val w = PhotoWordsRules.tidyWord(e.ko) ?: continue
            if (w !in out) out[w] = PhotoWordsRules.Word(w, clipLabel(scanVersion, e.id), p.score.coerceIn(0f, 1f))
        }
        for (t in ocr) {
            val w = PhotoWordsRules.tidyWord(t) ?: continue
            if (w !in out) out[w] = PhotoWordsRules.Word(w, ocrLabel(scanVersion), OCR_SCORE)
        }
        return out.values.toList()
    }

    /** 사진 하나 훑기(모델 실행만 바깥에서 넣음 — 시험은 가짜 모델로 돈다). encode = 모델 입력 → 사진 숫자 묶음, text = 글자 인식(필요할 때만 부름), off = 붙이지 않을 낱말, seen = 사진 숫자 묶음을 받을 곳(닮은 사진 찾기, PHO5). */
    fun scan(
        input: FloatArray,
        encode: (FloatArray) -> FloatArray,
        text: () -> String?,
        words: FloatArray,
        dict: List<Entry>,
        lock: Lock,
        m: Manifest,
        mine: List<String> = emptyList(),
        off: Set<Int> = emptySet(),
        seen: ((FloatArray) -> Unit)? = null,
    ): List<PhotoWordsRules.Word> {
        val image = encode(input)
        // PHO5 ⑤: 같은 사진 숫자 묶음을 '닮은 사진' 찾기에도 쓴다(다시 계산하지 않게 넘겨줌). 폰 밖으로는 PhotoLooks가 길이 1 float16으로만 보낸다.
        seen?.invoke(image)
        val s = scores(image, words, m.dim, m)
        val picked = pick(s, words, m.dim, lock.pick, off)
        // PHO3 ④: 글자를 읽은 사진은 그 글에 든 '내가 단 말'을 먼저(글자 낱말 상한과 따로) 더한다.
        val raw = if (lock.ocrMax > 0 && needsText(s, dict, lock.pick.textTop)) text().orEmpty() else null
        val ocr = if (raw == null) emptyList() else mineHits(raw, mine) + ocrWords(raw, lock.ocrMax)
        return words(picked, dict, ocr, lock.scanVersion)
    }
}
