package kr.or.kptu.work

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * PHOTO-찾는말 ② PV2(설계 docs/design/photo-clip-words.md): 사진 뜻 모델로 낱말 고르기.
 * - 앱에 넣는 모델 파일의 지문표(lock.json)·크기·사전 지문, 플레이 판에는 모델 없음, 라이선스 글.
 * - 가짜 사진 몇 장 → 가짜 모델(숫자 묶음) → 문턱·상위 N·같은 뜻 건너뛰기 → 낱말, 글이 있을 법한 사진만 글자 인식 → 숫자·메일·주소 거르기.
 * 시험 자료는 가짜 낱말·가짜 사진(화소 숫자)만 쓴다. 실제 사진·사용자 자료 없음.
 */
class PhotoClipTest {
    private val lockFile = File("src/github/assets/photo-clip/lock.json")
    private val dictFile = File("../../app/photo-labels/ko-dict.tsv")

    // ── 앱에 넣는 모델 파일 ──

    @Test
    fun lockPinsTheChosenModelFilesAndTheDictionary() {
        val lock = PhotoClipRules.lock(lockFile.readText())
        val raw = MiniJson.obj(MiniJson.parse(lockFile.readText()))!!
        // 사용자 결정 2026-12-08: SigLIP 2 B/16-224 fp16(8비트 판은 정확도가 절반이라 쓰지 않음), 낱말 숫자 묶음은 측정이 가장 좋았던 mix.
        assertEquals("siglip2-b16-224", raw["model"])
        assertEquals("fp16", raw["precision"])
        assertEquals("mix", lock.method)
        assertEquals("photo-clip/vision-fp16.onnx", lock.modelAsset)
        assertEquals("photo-clip/words-mix.f16", lock.wordsAsset)
        assertTrue(lock.scanVersion >= 1)
        // 크기: 모델 약 178MB, 낱말 숫자 묶음 = 사전 줄 수 × 768 × 2바이트.
        assertTrue(lock.files.getValue("vision-fp16.onnx") in 150L * 1024 * 1024..200L * 1024 * 1024)
        assertEquals(lock.dictCount.toLong() * 768 * 2, lock.files.getValue("words-mix.f16"))
        // 모든 파일에 지문(SHA-256)이 적혀 있다(lock()이 64자 16진수만 받는다).
        for (spec in MiniJson.obj(raw["files"])!!.values) assertTrue(Regex("^[0-9a-f]{64}$").matches(MiniJson.str(MiniJson.obj(spec)!!["sha256"])!!))
        // 사전: 모델을 만든 때의 사전과 지문·줄 수가 같다(줄 순서 = 낱말 숫자 묶음 순서). 사전을 바꾸면 이 시험이 모델 다시 만들기를 요구한다.
        val dictBytes = dictFile.readBytes()
        assertEquals(lock.dictSha256, PhotoClipRules.sha256Hex(dictBytes))
        val dict = PhotoClipRules.dict(dictBytes.toString(Charsets.UTF_8))
        assertEquals(lock.dictCount, dict.size)
        assertTrue(dict.any { it.cat == "text" })
        for (e in dict) assertEquals(e.ko, PhotoWordsRules.tidyWord(e.ko))
        // 고르기 값(설계 15절, 공개 사진 2,000장으로 고른 문턱): 0.01 이상, 사진당 최대 8개, 글자 낱말 최대 8개.
        assertEquals(0.01f, lock.pick.threshold)
        // 고르기 값만 바뀌었으니 사진은 다시 훑되(2) 모델이 같은 닮은 사진 숫자 묶음은 다시 만들지 않는다(1).
        assertEquals(2, lock.scanVersion)
        assertEquals(1, lock.lookVersion)
        // 붙이지 않을 낱말: 모두 사전에 있고, 글자 인식을 부르는 분류(text)는 빠지지 않는다.
        val off = PhotoClipRules.off(File("../../app/photo-labels/ko-dict-off.tsv").readText(), dict)
        assertTrue(off.size >= 200)
        assertTrue(off.none { dict[it].cat == "text" })
        assertEquals(8, lock.pick.top)
        assertEquals(8, lock.ocrMax)
    }

    @Test
    fun modelIsBuiltIntoTheGithubAppOnlyAndNeverCommitted() {
        val gradle = File("build.gradle").readText()
        // 받은 모델 폴더를 github 판 assets로, 압축 없이(메모리 지도로 바로 연다).
        assertTrue(gradle.contains("assets.srcDir('../photo-clip-assets')"))
        assertTrue(gradle.contains("noCompress.addAll(['onnx', 'f16'])"))
        assertTrue(gradle.contains("githubImplementation 'com.microsoft.onnxruntime:onnxruntime-android:"))
        assertTrue(gradle.contains("githubImplementation 'com.google.mlkit:text-recognition-korean:"))
        // 옛 ML Kit 이미지 라벨링은 뺐다.
        assertFalse(gradle.contains("image-labeling"))
        // 빌드가 지문을 확인한다(없거나 다르면 멈춤).
        assertTrue(gradle.contains("dependsOn checkPhotoClipAssets"))
        // 큰 모델 파일은 저장소에 없다(받는 폴더는 git에서 빠짐).
        assertTrue(File("../../.gitignore").readText().contains("android-app/photo-clip-assets/"))
        val committed = File("src").walkTopDown().filter { it.isFile && (it.name.endsWith(".onnx") || it.name.endsWith(".f16")) }.toList()
        assertTrue(committed.toString(), committed.isEmpty())
        // 플레이 판은 빈 판(모델·실행기 없음).
        val play = File("src/play/java/kr/or/kptu/work/PhotoClip.kt").readText()
        assertTrue(play.contains("fun open(context: Context): PhotoClip? = null"))
        assertFalse(play.contains("onnxruntime"))
        assertFalse(File("src/main/java/kr/or/kptu/work/PhotoClip.kt").exists())
        // 라이선스 글을 앱에 넣는다.
        assertTrue(File("src/github/assets/photo-clip/LICENSE-siglip2.txt").readText().contains("Apache License"))
        assertTrue(File("src/github/assets/photo-clip/LICENSE-onnxruntime.txt").readText().contains("MIT License"))
    }

    @Test
    fun workerUsesTheBuiltInModelAndLogsNoContent() {
        val worker = File("src/main/java/kr/or/kptu/work/PhotoWords.kt").readText()
        assertTrue(worker.contains("PhotoClip.open(ctx)"))
        assertTrue(worker.contains("clip.lock.scanVersion") || worker.contains("lock.scanVersion"))
        assertFalse(worker.contains("ImageLabeling"))
        // 새 모델은 옛 진행 위치와 따로 — 처음부터 다시 훑어 더한다(옛 자동 말은 그대로).
        assertTrue(worker.contains("KEY_PROGRESS = \"progress_clip\""))
        val clip = File("src/github/java/kr/or/kptu/work/PhotoClip.kt").readText()
        // 모델 내려받기 없음(앱에 들어 있음). 네트워크 주소가 없다.
        assertFalse(clip.contains("http"))
        assertTrue(clip.contains("openFd"))
        for (src in listOf(worker, clip)) {
            val logs = Regex("Log\\.[a-z]\\([^,]*,([^)]*)\\)").findAll(src).map { it.groupValues[1] }.toList()
            assertTrue(logs.isNotEmpty())
            for (m in logs) assertFalse(m, Regex("\\b(word|words|text|label|labels|rows|found|scores|input)\\b").containsMatchIn(m))
        }
    }

    // ── float16 ──

    @Test
    fun halfFloatsDecodeExactly() {
        val cases = mapOf(
            0x0000 to 0f, 0x3c00 to 1f, 0xc000 to -2f, 0x3800 to 0.5f, 0x7bff to 65504f,
            0x0400 to 6.1035156e-5f, 0x0001 to 5.9604645e-8f, 0x0200 to 3.0517578e-5f, 0x3555 to 0.33325195f,
        )
        for ((h, f) in cases) assertEquals("0x" + h.toString(16), f, PhotoClipRules.halfToFloat(h), 0f)
        assertEquals(Float.POSITIVE_INFINITY, PhotoClipRules.halfToFloat(0x7c00))
        assertTrue(PhotoClipRules.halfToFloat(0x7e00).isNaN())
        assertEquals(java.lang.Float.floatToIntBits(-0f), java.lang.Float.floatToIntBits(PhotoClipRules.halfToFloat(0x8000)))
    }

    private fun halfBytes(vararg v: Int): ByteBuffer {
        val b = ByteBuffer.allocate(v.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (x in v) b.putShort(x.toShort())
        b.flip()
        return b
    }

    @Test
    fun wordVectorsAreReadInDictionaryOrderAndNormalized() {
        // 낱말 2개 × 2칸: (1, 0), (3, 4) → (0.6, 0.8)
        val w = PhotoClipRules.wordVectors(halfBytes(0x3c00, 0x0000, 0x4200, 0x4400), 2, 2)
        assertEquals(listOf(1f, 0f, 0.6f, 0.8f), w.toList())
        assertTrue(runCatching { PhotoClipRules.wordVectors(halfBytes(0x3c00, 0x0000, 0x4200), 2, 2) }.isFailure)
    }

    // ── 모델 설명 ──

    private val fakeSha = "a".repeat(64)

    private fun fakeLock(threshold: Float = 0.001f, top: Int = 3, near: Float = 0.9f, textTop: Int = 2, ocrMax: Int = 4, scan: Int = 7, count: Int = 5, dim: Int = 4) =
        PhotoClipRules.lock(
            """{"scan_version":$scan,"look_version":1,"method":"mix","dict_sha256":"$fakeSha","dict_count":$count,
            "pick":{"threshold":$threshold,"top":$top,"near":$near,"text_top":$textTop},"ocr":{"max":$ocrMax},
            "files":{"vision-fp16.onnx":{"sha256":"${"b".repeat(64)}","bytes":100},"words-mix.f16":{"sha256":"${"c".repeat(64)}","bytes":${count * dim * 2}},
            "manifest.json":{"sha256":"${"d".repeat(64)}","bytes":10}}}""",
        )

    private fun fakeManifest(lock: PhotoClipRules.Lock, size: Int = 2, dim: Int = 4, dictSha: String = fakeSha, resize: String = "squash") = PhotoClipRules.manifest(
        """{"kind":"photo-clip","preprocess":{"size":$size,"mean":[0.5,0.5,0.5],"std":[0.5,0.5,0.5],"resize":"$resize","thumb":480,"layout":"NCHW","scale":${1.0 / 255}},
        "score":{"type":"sigmoid","scale":10.0,"bias":-10.0},"dict":{"version":1,"sha256":"$dictSha","count":${lock.dictCount},"ids_in_order":true},
        "files":{},"words_dtype":"float16-le","dim":$dim}""",
        lock,
    )

    @Test
    fun manifestMustMatchTheLockAndThePhonePreprocessing() {
        val lock = fakeLock()
        val m = fakeManifest(lock, size = 32)
        assertEquals(32, m.size)
        assertEquals(10f, m.scale)
        assertEquals(-10f, m.bias)
        // 다른 사전으로 만든 모델·폰과 다른 전처리·낱말 숫자 묶음 크기가 다르면 쓰지 않는다.
        assertTrue(runCatching { fakeManifest(lock, size = 32, dictSha = "e".repeat(64)) }.isFailure)
        assertTrue(runCatching { fakeManifest(lock, size = 32, resize = "short_side_center_crop") }.isFailure)
        assertTrue(runCatching { fakeManifest(lock, size = 32, dim = 8) }.isFailure)
        // 지문표 모양: 지문 없는 파일·고르기 값 범위 밖은 거절.
        assertTrue(runCatching { PhotoClipRules.lock(lockFile.readText().replace(Regex("\"sha256\": \"[0-9a-f]{64}\""), "\"sha256\": \"\"")) }.isFailure)
        assertTrue(runCatching { fakeLock(top = 11) }.isFailure)
        assertTrue(runCatching { fakeLock(threshold = 1.5f) }.isFailure)
        assertTrue(runCatching { PhotoClipRules.lock(lockFile.readText().replace("\"look_version\": 1,", "")) }.isFailure)
    }

    @Test
    fun pixelsBecomeNormalizedChannelPlanes() {
        val m = fakeManifest(fakeLock(), size = 2)
        // 2×2: 빨강, 초록, 파랑, 흰색(ARGB)
        val px = intArrayOf(0xffff0000.toInt(), 0xff00ff00.toInt(), 0xff0000ff.toInt(), 0xffffffff.toInt())
        val x = PhotoClipRules.pixels(px, 2, m)
        // NCHW: R 판 4칸, G 판 4칸, B 판 4칸. 0 → -1, 255 → 1.
        assertEquals(listOf(1f, -1f, -1f, 1f, -1f, 1f, -1f, 1f, -1f, -1f, 1f, 1f), x.toList())
        assertTrue(runCatching { PhotoClipRules.pixels(px, 3, m) }.isFailure)
    }

    // ── 가짜 사진 → 낱말 ──

    private val fakeDict = PhotoClipRules.dict(
        "# version 1\n" +
            "food-0001\tfood\t가짜사과\tfake apple\t\n" +
            "food-0002\tfood\t가짜능금\tfake apple two\t\n" +
            "food-0003\tfood\t가짜과일\tfake fruit\t\n" +
            "text-0001\ttext\t가짜간판\tfake sign\t\n" +
            "animal-0001\tanimal\t가짜개\tfake dog\t\n",
    )

    // 낱말 숫자 묶음(dim 4): 사과·능금은 거의 같은 뜻(코사인 0.995), 과일은 사과와 반쯤, 간판·개는 따로.
    private val fakeWords: FloatArray = run {
        val rows = listOf(
            floatArrayOf(1f, 0f, 0f, 0f),
            floatArrayOf(0.995f, 0.0999f, 0f, 0f),
            floatArrayOf(0.6f, 0.8f, 0f, 0f),
            floatArrayOf(0f, 0f, 1f, 0f),
            floatArrayOf(0f, 0f, 0f, 1f),
        )
        val b = ByteBuffer.allocate(5 * 4 * 2).order(ByteOrder.LITTLE_ENDIAN)
        for (r in rows) for (v in r) b.putShort(floatToHalf(v))
        b.flip()
        PhotoClipRules.wordVectors(b, 5, 4)
    }

    private fun floatToHalf(f: Float): Short {
        // 시험용(0~1 사이 정규 수만): 지수·가수 자르기.
        if (f == 0f) return 0
        val bits = java.lang.Float.floatToIntBits(f)
        val exp = ((bits shr 23) and 0xff) - 127 + 15
        val mant = (bits shr 13) and 0x3ff
        return ((exp shl 10) or mant).toShort()
    }

    /** 가짜 모델: 사진 화소 첫 칸(R 판 첫 값)으로 어떤 사진인지 알아 정해진 숫자 묶음을 낸다. */
    private fun fakeEncoder(input: FloatArray): FloatArray = when {
        input[0] > 0.5f -> floatArrayOf(1f, -0.1f, 0f, 0.1f) // 빨간 사진 → 사과 쪽
        input[0] > -0.5f -> floatArrayOf(0.1f, 0f, 0.95f, 0f) // 회색 사진 → 간판 쪽
        else -> floatArrayOf(-0.3f, -0.2f, -0.9f, -0.3f) // 검은 사진 → 아무것도 아님
    }

    private fun photo(color: Int, size: Int = 2) = IntArray(size * size) { color }

    @Test
    fun fakePhotosBecomeKoreanWordsWithLabelsAndTextOnlyWhenNeeded() {
        val lock = fakeLock()
        val m = fakeManifest(lock, size = 2)
        var textCalls = 0
        val sign = { textCalls++; "영업시간 오전 오전 010-1234-5678 a@b.com www.example.com 카드 1234-5678-9012-3456 OPEN 12345678 가" }
        fun scan(c: Int) = PhotoClipRules.scan(PhotoClipRules.pixels(photo(c), 2, m), ::fakeEncoder, sign, fakeWords, fakeDict, lock, m)

        // 빨간 사진: 사과(가장 높음) — 능금은 같은 뜻이라 건너뜀 — 과일. 글자 인식은 돌지 않음.
        val red = scan(0xffff0000.toInt())
        assertEquals(listOf("가짜사과", "가짜과일"), red.map { it.word })
        assertEquals(listOf("clip:7:food-0001", "clip:7:food-0003"), red.map { it.label })
        assertTrue(red[0].score > red[1].score && red.all { it.score in 0f..1f })
        assertEquals(0, textCalls)

        // 회색 사진: 간판 → 글자 인식 → 메일·주소·전화·카드·긴 숫자·한 글자 버림, 여러 번 나온 말 먼저, 영문은 작은 글자.
        val grey = scan(0xff808080.toInt())
        assertEquals(1, textCalls)
        assertEquals("가짜간판", grey[0].word)
        assertEquals("clip:7:text-0001", grey[0].label)
        val ocr = grey.filter { it.label == "ocr:7" }
        assertEquals(listOf("오전", "영업시간", "open", "카드"), ocr.map { it.word })
        assertTrue(ocr.all { it.score == PhotoClipRules.OCR_SCORE })
        for (w in grey) assertFalse(w.word, Regex("\\d{4}|@|example|com").containsMatchIn(w.word))

        // 검은 사진: 문턱을 넘는 낱말 없음 → 아무것도 붙이지 않는다.
        assertTrue(scan(0xff000000.toInt()).isEmpty())
        assertEquals(1, textCalls)

        // 서버로 보낼 줄: 위젯 세션이 보내도 되는 모양 그대로.
        val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
        val body = PhotoWordsRules.body(ws, PhotoWordsRules.rows(9L, "2026-12-08", red + grey))
        assertTrue(PhotoWordsRules.allowedBody(body))
    }

    @Test
    fun wordsThatAPhotoCannotShowAreLeftOutBeforePicking() {
        val line = "food-0001\t가짜사과\twork\t가짜과일"
        val off = PhotoClipRules.off("# 설명\n$line\n", fakeDict)
        assertEquals(setOf(0), off)
        val scores = floatArrayOf(0.5f, 0.0001f, 0.2f, 0.1f, 0.3f)
        // 상위 2개: 빠진 낱말의 자리를 다음 말이 채운다.
        assertEquals(listOf(4, 2), PhotoClipRules.pick(scores, fakeWords, 4, PhotoClipRules.Pick(0.001f, 2, 0.9f, 0), off).map { it.index })
        val lock = fakeLock()
        val m = fakeManifest(lock, size = 2)
        val words = PhotoClipRules.scan(PhotoClipRules.pixels(photo(0xffff0000.toInt()), 2, m), ::fakeEncoder, { null }, fakeWords, fakeDict, lock, m, off = off)
        assertTrue(words.isNotEmpty() && words.none { it.word == "가짜사과" })
        // 사전과 어긋난 목록은 쓰지 않는다.
        assertTrue(runCatching { PhotoClipRules.off(line.replace("가짜사과", "가짜배"), fakeDict) }.isFailure)
        assertTrue(runCatching { PhotoClipRules.off(line.replace("0001", "0999"), fakeDict) }.isFailure)
        assertTrue(runCatching { PhotoClipRules.off("$line\n$line", fakeDict) }.isFailure)
        // 앱이 목록을 실제로 읽어 넘긴다.
        val clip = File("src/github/java/kr/or/kptu/work/PhotoClip.kt").readText()
        assertTrue(clip.contains("PhotoClipRules.OFF_ASSET") && clip.contains("mine, if (hasFace && faces != null) off + faces.owns else off, seen)"))
        // 닮은 사진 숫자 묶음은 훑기 판이 아니라 모델 판을 쓴다(다시 훑기가 숫자 묶음을 다시 올리지 않게).
        for (f in listOf("PhotoWords.kt", "PhotoLooks.kt")) {
            val src = File("src/main/java/kr/or/kptu/work/$f").readText()
            assertTrue(src.contains("lock.lookVersion)"))
            assertFalse(src.contains("modelVer(lock.scanVersion") || src.contains("modelVer(clip.lock.scanVersion"))
        }
    }

    @Test
    fun pickKeepsThresholdTopAndSkipsSameMeaning() {
        val scores = floatArrayOf(0.5f, 0.49f, 0.2f, 0.0009f, 0.3f)
        // 문턱 0.001 아래(간판)는 빠지고, 능금은 사과와 같은 뜻이라 건너뛴다.
        assertEquals(listOf(0, 4, 2), PhotoClipRules.pick(scores, fakeWords, 4, PhotoClipRules.Pick(0.001f, 8, 0.9f, 0)).map { it.index })
        // 상위 N개까지.
        assertEquals(listOf(0, 4), PhotoClipRules.pick(scores, fakeWords, 4, PhotoClipRules.Pick(0.001f, 2, 0.9f, 0)).map { it.index })
        // 같은 뜻 문턱을 1로 두면 건너뛰지 않는다.
        assertEquals(listOf(0, 1, 4), PhotoClipRules.pick(scores, fakeWords, 4, PhotoClipRules.Pick(0.001f, 3, 1f, 0)).map { it.index })
        assertTrue(PhotoClipRules.needsText(floatArrayOf(0.1f, 0f, 0f, 0.05f, 0f), fakeDict, 2))
        assertFalse(PhotoClipRules.needsText(floatArrayOf(0.1f, 0f, 0f, 0.05f, 0f), fakeDict, 1))
        assertFalse(PhotoClipRules.needsText(floatArrayOf(0f, 0f, 0f, 1f, 0f), fakeDict, 0))
    }

    @Test
    fun textWordsDropNumbersMailsAddressesAndPhones() {
        val t = "Tel 02-123-4567 / 010 1234 5678 · me@mail.co.kr https://x.y/z?q=1 shop.co.kr 계좌 110-123-456789 " +
            "3층 A동 1234 B1 가 abcdefghijklmnopq 메뉴 메뉴 메뉴 Coffee"
        val w = PhotoClipRules.ocrWords(t, 8)
        assertEquals("메뉴", w[0])
        assertTrue(w.containsAll(listOf("3층", "a동", "coffee", "계좌", "b1", "tel")))
        for (bad in listOf("02", "123", "4567", "010", "1234", "5678", "me", "mail", "co", "kr", "x", "shop", "110", "456789", "가", "abcdefghijklmnopq")) {
            assertFalse(bad, bad in w)
        }
        assertEquals(2, PhotoClipRules.ocrWords(t, 2).size)
        assertTrue(PhotoClipRules.ocrWords(t, 0).isEmpty())
        assertTrue(PhotoClipRules.ocrWords("", 8).isEmpty())
    }

    /** PHO5 ⑤(요청 #4092 ④): 찾는 말을 고른 그 사진 숫자 묶음을 '닮은 사진' 찾기에 그대로 넘긴다(다시 계산하지 않게). 낱말은 그대로. */
    @Test
    fun scanHandsTheSamePhotoVectorToLooks() {
        val lock = fakeLock()
        val m = fakeManifest(lock, size = 2)
        val got = ArrayList<FloatArray>()
        val words = PhotoClipRules.scan(PhotoClipRules.pixels(photo(0xffff0000.toInt()), 2, m), ::fakeEncoder, { null }, fakeWords, fakeDict, lock, m) { got += it }
        assertEquals(listOf("가짜사과", "가짜과일"), words.map { it.word })
        assertEquals(1, got.size)
        assertEquals(listOf(1f, -0.1f, 0f, 0.1f), got[0].toList())
    }

    /** PHO3 ④(요청 #4092): 사진 속 글자에 내가 예전에 단 말이 들어 있으면 그 말을 자동 말(ocr:)로 — 띄어쓰기·글자 크기 무시, 글자 읽은 사진만. */
    @Test
    fun textHitsMyOwnWordsOnlyOnTextPhotos() {
        val lock = fakeLock()
        val m = fakeManifest(lock, size = 2)
        val sign = { "가짜 공원 입구 · 오늘의 Menu 영업시간" }
        val mine = listOf("가짜공원", "menu", "가짜바다", "가", "12345", "가짜공원 ")
        fun scan(c: Int) = PhotoClipRules.scan(PhotoClipRules.pixels(photo(c), 2, m), ::fakeEncoder, sign, fakeWords, fakeDict, lock, m, mine)
        // 회색 사진(간판 → 글자 읽음): 내 말 '가짜공원'(띄어 쓴 글자와 맞음)·'menu'(큰 글자 Menu와 맞음)가 ocr 자동 말로, 글자 낱말 상한과 따로.
        val grey = scan(0xff808080.toInt())
        val ocr = grey.filter { it.label == "ocr:7" }.map { it.word }
        assertTrue(ocr.containsAll(listOf("가짜공원", "menu")))
        assertFalse("가짜바다" in ocr)
        assertEquals(1, ocr.count { it == "가짜공원" })
        // 빨간 사진(글자 안 읽음): 내 말도 붙지 않는다.
        assertTrue(scan(0xffff0000.toInt()).none { it.label == "ocr:7" })
        // 규칙: 한 글자·숫자 줄·없는 말 빼고, 긴 말 먼저, 최대 개수.
        assertEquals(listOf("가짜공원", "menu"), PhotoClipRules.mineHits("가짜 공원 MENU 가 12345", mine))
        assertEquals(listOf("가짜공원"), PhotoClipRules.mineHits("가짜공원 menu", mine, 1))
        assertTrue(PhotoClipRules.mineHits("", mine).isEmpty())
        assertTrue(PhotoClipRules.mineHits("가짜공원", emptyList()).isEmpty())
        // 서버로 보낼 줄 모양은 그대로(위젯 세션 허용 검사 통과).
        val body = PhotoWordsRules.body("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", PhotoWordsRules.rows(9L, "2026-12-11", grey))
        assertTrue(PhotoWordsRules.allowedBody(body))
    }

    /** PHO3 ④: 내 말 목록 읽기는 정해진 주소 하나(GET, 내 작업공간 id만)만 위젯 세션이 보낸다. */
    @Test
    fun myWordsUrlIsTheOnlyAllowedRead() {
        val ws = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
        val url = PhotoWordsRules.mineUrl(ws)
        assertTrue(WidgetRules.allowed("GET", url))
        assertFalse(WidgetRules.allowed("POST", url))
        assertFalse(WidgetRules.allowed("DELETE", url))
        for (bad in listOf(url.replace(ws, "x"), url + "&word=eq.a", url.replace("origin=eq.me", "origin=eq.auto"), url.replace("select=word", "select=*"))) {
            assertFalse(bad, WidgetRules.allowed("GET", bad))
        }
        assertEquals(listOf("가짜공원", "Menu"), PhotoWordsRules.mineWords("""[{"word":"가짜공원"},{"word":"Menu"},{"word":"menu"},{"word":" "},{"x":1},{"word":"${"가".repeat(31)}"}]"""))
        assertTrue(PhotoWordsRules.mineWords("not json").isEmpty())
        assertTrue(PhotoWordsRules.mineWords(null).isEmpty())
    }
}
