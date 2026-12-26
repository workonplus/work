package kr.or.kptu.work

/**
 * PHOTO-더하기 ⑤ 사진 속 글자 꺼내기(요청 #4180 ①-5, 0.5.67, 설계 docs/design/photo-more-features.md 5절): 사진 한 장의 글을 폰 안에서 읽어 웹 화면에 돌려주는 다리.
 *
 * - 웹(app/phone-photos.js readText)이 사진 하나를 부탁한다. n = 웹이 정한 부탁 번호(늦게 온 옛 답을 가리려고 그대로 돌려준다).
 *     'photos:text:<n>:id:<폰 사진 번호>'   폰 사진 — 앱이 사진첩의 원본을 읽는다(동영상·접근 허용 밖이면 none)
 *     'photos:text:<n>:data:<base64>'       폰에 없는 사진 — 화면이 이미 받아 보고 있는 그림
 * - 답: 'photos:textdone:{"n","ok","text","error"}'. 글이 없으면 ok:true·빈 글.
 * - error: ""(성공) | "none"(그 사진이 없거나 접근 밖) | "busy"(앞 사진을 읽는 중) | "big"(그림이 너무 큼) | "failed"(읽기 실패).
 * - 사진도 글도 폰 밖으로 보내지 않고, 저장하지 않고, 로그에 남기지 않는다. 글자 인식은 앱에 묶인 모델(찾는 말 만들기와 같은 것)이라 네트워크를 쓰지 않는다.
 */
object PhotoTextRules {
    const val PREFIX = "photos:text:"

    /** 글자를 읽을 그림의 긴 변. 작은 글자가 살아 있으면서 메모리가 넘치지 않는 크기(3200×2400이면 약 31MB). */
    const val MAX_SIDE = 3200

    /** 웹이 넘기는 그림 한 장의 바이트 한도(화면에 보이는 큰 그림은 보통 1MB 안쪽). */
    const val BYTES_MAX = 8 * 1024 * 1024

    /** 돌려주는 글 길이 한도(책 한 쪽이 약 1,500자). */
    const val TEXT_MAX = 20_000

    /** 한 장을 기다리는 한도. */
    const val WAIT_SECONDS = 30L

    sealed class Message {
        abstract val n: Int

        data class Id(override val n: Int, val id: Long) : Message()

        /** base64 글 그대로. 푸는 것은 화면 실이 아닌 곳에서 bytes로 한다. */
        class Data(override val n: Int, val base64: String) : Message()

        data class Bad(override val n: Int, val error: String) : Message()
    }

    /** 이 다리 말이 아니면 null. 모양이 틀리면 Bad. */
    fun message(data: String?): Message? {
        if (data == null || !data.startsWith(PREFIX)) return null
        val a = data.indexOf(':', PREFIX.length)
        val n = if (a > 0) number(data.substring(PREFIX.length, a), 9)?.toInt() else null
        if (n == null) return Message.Bad(0, "failed")
        return when {
            data.startsWith("id:", a + 1) -> number(data.substring(a + 4), 18)?.let { Message.Id(n, it) } ?: Message.Bad(n, "none")
            data.startsWith("data:", a + 1) -> {
                val size = data.length - (a + 6)
                when {
                    size <= 0 -> Message.Bad(n, "failed")
                    size > (BYTES_MAX + 2) / 3 * 4 -> Message.Bad(n, "big")
                    else -> Message.Data(n, data.substring(a + 6))
                }
            }
            else -> Message.Bad(n, "failed")
        }
    }

    private fun number(s: String, digits: Int): Long? = if (s.length in 1..digits && s.all { it in '0'..'9' }) s.toLongOrNull() else null

    /** base64 → 바이트. 모양이 틀리면 null. */
    fun bytes(base64: String): ByteArray? = try {
        java.util.Base64.getDecoder().decode(base64).takeIf { it.isNotEmpty() && it.size <= BYTES_MAX }
    } catch (_: IllegalArgumentException) {
        null
    }

    /** 그림을 읽을 크기: 긴 변이 MAX_SIDE를 넘으면 비율대로 줄인다. 키우지는 않는다. */
    fun fit(width: Int, height: Int): Pair<Int, Int> {
        val long = maxOf(width, height)
        if (long <= MAX_SIDE || long <= 0) return width to height
        return maxOf(1, (width.toLong() * MAX_SIDE / long).toInt()) to maxOf(1, (height.toLong() * MAX_SIDE / long).toInt())
    }

    /** 읽은 글 다듬기: 줄바꿈은 그대로, 보이지 않는 글자는 빼고, 줄 끝 빈칸·이어진 빈 줄만 줄인다. */
    fun clean(text: String): String {
        val lines = text.replace("\r\n", "\n").replace('\r', '\n').split('\n')
            .map { line -> line.filter { it == '\t' || !it.isISOControl() }.trimEnd() }
        val out = StringBuilder()
        var blank = 0
        for (line in lines) {
            if (line.isEmpty()) {
                blank++
                continue
            }
            if (out.isNotEmpty()) out.append(if (blank > 0) "\n\n" else "\n")
            blank = 0
            out.append(line)
        }
        if (out.length <= TEXT_MAX) return out.toString()
        // 두 칸짜리 글자(그림 글자 등)의 가운데를 자르지 않는다.
        val end = if (Character.isHighSurrogate(out[TEXT_MAX - 1])) TEXT_MAX - 1 else TEXT_MAX
        return out.substring(0, end)
    }

    fun doneMessage(n: Int, ok: Boolean, text: String = "", error: String = ""): String =
        "photos:textdone:{\"n\":$n,\"ok\":$ok,\"text\":" + ShellRules.jsonString(if (ok) clean(text) else "") +
            ",\"error\":" + ShellRules.jsonString(error.filter { it in 'a'..'z' }.take(20)) + "}"
}
