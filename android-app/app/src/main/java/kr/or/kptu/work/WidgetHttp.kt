package kr.or.kptu.work

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * 위젯 로그인·읽기 요청 한 건. 본문은 JSON 글(POST만).
 * APP-위젯빠른쓰기 [사진]: parts가 있으면 multipart 본문(basket-files 올리기 하나만, WidgetRules.allowedParts가 모양을 고정).
 */
data class WidgetRequest(
    val method: String,
    val url: String,
    val headers: Map<String, String>,
    val body: String? = null,
    val parts: List<WidgetPart>? = null,
    /**
     * APP-뒤에서올리기: true면 본문을 보내기 시작한 뒤에는 HTTP 도구가 저절로 다시 보내지 않는다(같은 파일이 두 번 올라가지 않게).
     * 다시 보낼지는 부른 곳이 정한다(BackUploadRules). 위젯 [사진] 등 기존 요청은 지금처럼 false.
     */
    val once: Boolean = false,
    /** 요청 4992: 서버가 바깥 글을 읽는 동안 기다리는 요청(읽기 시간 한도를 올리기와 같게). */
    val slow: Boolean = false,
)

/** multipart 칸 하나: 글 칸(value) 또는 파일 칸(file·fileName·type). */
data class WidgetPart(
    val name: String,
    val value: String? = null,
    val file: File? = null,
    val fileName: String? = null,
    val type: String? = null,
)

data class WidgetResponse(val status: Int, val body: String)

/** APP-뒤에서받기 ①: 바이트 답(cloud-files media). 200·206일 때만 bytes가 찬다. contentRange = 서버 Content-Range 머리글. */
class WidgetBytes(val status: Int, val bytes: ByteArray, val contentRange: String?)

/**
 * APP-뒤에서올리기: 올리기(multipart) 본문을 다 보낸 뒤에 난 네트워크 오류. 서버가 이미 저장했을 수 있다(결과 모름).
 * IOException의 한 갈래라, 따로 잡지 않는 곳(위젯 [사진] 등)에서는 지금처럼 보통 네트워크 오류로 다룬다.
 */
class WidgetSentException : IOException("sent")

/** 위젯이 쓰는 HTTP 도구. 시험에서는 가짜로 바꾼다. 네트워크 오류는 IOException(다 보낸 뒤면 WidgetSentException). */
fun interface WidgetHttp {
    @Throws(IOException::class)
    fun send(request: WidgetRequest): WidgetResponse

    /**
     * APP-뒤에서받기 ①: 바이트로 받는다(JSON 본문 POST, Range 머리글). max바이트를 넘으면 IOException(조각 크기를 넘는 답을 받지 않는다).
     * 기본은 막힘(위젯 읽기·시험의 가짜 도구는 받기를 하지 않는다). OkHttpWidgetHttp가 채운다.
     */
    @Throws(IOException::class)
    fun download(request: WidgetRequest, max: Long): WidgetBytes = throw IOException("download")

    /**
     * 요청 #4954: 원드라이브가 준 직접 받기 주소에서 [start, end] 바이트를 GET(Range). 로그인 머리글·apikey는 싣지 않는다(토큰 없이 읽는 주소).
     * 주소 규칙은 부른 곳이 BackDownRules.isDirectUrl로 먼저 본다. 기본은 막힘. OkHttpWidgetHttp가 채운다.
     */
    @Throws(IOException::class)
    fun direct(url: String, start: Long, end: Long): WidgetBytes = throw IOException("direct")

    /**
     * APP-뒤에서올리기 ②(요청 #4226 ②, BackPut.kt): 클라우드 이어 올리기 주소에 파일 [start, end) 구간 한 조각을 PUT(Content-Range).
     * 로그인 머리글·apikey는 싣지 않는다(토큰 없이 조각을 받는 주소). 주소 규칙은 부른 곳이 BackPutRules.isUploadUrl로 먼저 본다.
     * 기본은 막힘(위젯 읽기·시험의 가짜 도구는 올리기를 하지 않는다). OkHttpWidgetHttp가 채운다.
     */
    @Throws(IOException::class)
    fun put(url: String, file: File, start: Long, end: Long, total: Long): WidgetResponse = throw IOException("put")
}

/**
 * OkHttp로 보낸다(설계 4절 '확인 필요'의 답).
 * 자바 표준 HttpURLConnection은 Origin을 '제한 머리글'로 보고 소리 없이 버린다(JVM에서 시험으로 확인, WidgetHttpTest).
 * 안드로이드의 HttpURLConnection은 내부가 달라 보낼 수 있지만 JVM 시험으로 증명할 수 없다.
 * OkHttp는 JVM과 안드로이드에서 같은 코드로 Origin을 그대로 보내므로 단위 시험이 실제 동작을 확인한다. 서버는 바꾸지 않는다.
 * 쿠키·캐시는 쓰지 않는다(폰에 응답을 남기지 않음, 결정 W-D2).
 */
class OkHttpWidgetHttp(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build(),
) : WidgetHttp {
    override fun send(request: WidgetRequest): WidgetResponse {
        val builder = Request.Builder().url(request.url)
        request.headers.forEach { (k, v) -> builder.header(k, v) }
        val parts = request.parts
        val tracked = if (parts != null) Tracked(multipart(parts), request.once) else null
        when (request.method) {
            "GET" -> builder.get()
            "POST" -> builder.post(tracked ?: (request.body ?: "").toRequestBody(JSON))
            // PHO5 ⑤: 닮은 사진 줄 다시 적기·옛 판 숫자 묶음 지우기만(본문 없음, 주소는 WidgetRules.allowed가 고정).
            "DELETE" -> if (request.body == null && parts == null) builder.delete() else throw IOException("method")
            // PHOTO-사람 ③ 묶기 뒷정리: 얼굴 줄의 상태·연결 칸 고치기만(JSON 본문, 주소·본문 모양은 WidgetRules.allowedParts가 고정).
            "PATCH" -> if (parts == null) builder.patch((request.body ?: throw IOException("method")).toRequestBody(JSON)) else throw IOException("method")
            else -> throw IOException("method")
        }
        // 사진 올리기는 몇 MB라 시간 한도를 넉넉히(읽기·로그인 요청은 그대로 짧게).
        val c = if (parts != null || request.slow) upload else client
        try {
            c.newCall(builder.build()).execute().use { res ->
                val text = res.body?.string() ?: ""
                return WidgetResponse(res.code, if (text.length > MAX_BODY) text.substring(0, MAX_BODY) else text)
            }
        } catch (e: IOException) {
            // 본문을 다 보낸 뒤의 끊김·시간 초과는 서버가 이미 받았을 수 있다. 부른 곳이 '결과 모름'으로 다룰 수 있게 갈래를 나눈다.
            if (tracked?.sent == true) throw WidgetSentException()
            throw e
        }
    }

    override fun download(request: WidgetRequest, max: Long): WidgetBytes {
        if (request.method != "POST" || request.parts != null || request.body == null) throw IOException("method")
        val builder = Request.Builder().url(request.url)
        request.headers.forEach { (k, v) -> builder.header(k, v) }
        builder.post(request.body.toRequestBody(JSON))
        return take(builder.build(), max)
    }

    override fun direct(url: String, start: Long, end: Long): WidgetBytes {
        if (start < 0 || end < start || !url.startsWith("https://")) throw IOException("range")
        return take(Request.Builder().url(url).header("Range", "bytes=$start-$end").get().build(), end - start + 1)
    }

    /** 한 조각 받기: 200·206의 바이트만, max를 넘으면 IOException. */
    private fun take(request: Request, max: Long): WidgetBytes {
        downClient.newCall(request).execute().use { res ->
            // 403은 까닭 글(작은 JSON)을 앞 2000바이트까지만 함께 준다 — 부른 쪽이 '계정 전체의 거절'인지 읽어 남은 파일을 묻지 않게(받은 글은 기록하지 않는다).
            if (res.code == 403) return WidgetBytes(403, try { res.peekBody(2000L).bytes() } catch (_: IOException) { ByteArray(0) }, null)
            if (res.code != 200 && res.code != 206) return WidgetBytes(res.code, ByteArray(0), null)
            val body = res.body ?: return WidgetBytes(res.code, ByteArray(0), null)
            val len = body.contentLength()
            if (len > max) throw IOException("too_long")
            val out = java.io.ByteArrayOutputStream(if (len in 1..max) len.toInt() else 64 * 1024)
            val buf = ByteArray(64 * 1024)
            body.byteStream().use { input ->
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    if (out.size() + n > max) throw IOException("too_long")
                    out.write(buf, 0, n)
                }
            }
            return WidgetBytes(res.code, out.toByteArray(), res.header("Content-Range"))
        }
    }

    override fun put(url: String, file: File, start: Long, end: Long, total: Long): WidgetResponse {
        if (start < 0 || end <= start || end > total || !url.startsWith("https://")) throw IOException("range")
        val len = end - start
        val body = object : RequestBody() {
            override fun contentType() = OCTET
            override fun contentLength() = len
            // 보내기 시작한 뒤의 연결 오류에서 OkHttp가 같은 조각을 저절로 다시 보내지 않는다(다시 보낼지는 BackPutRules가 정함).
            override fun isOneShot() = true
            override fun writeTo(sink: BufferedSink) {
                java.io.RandomAccessFile(file, "r").use { raf ->
                    raf.seek(start)
                    val buf = ByteArray(64 * 1024)
                    var left = len
                    while (left > 0) {
                        val n = raf.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                        if (n < 0) throw IOException("short")
                        sink.write(buf, 0, n)
                        left -= n
                    }
                }
            }
        }
        val req = Request.Builder().url(url).header("Content-Range", "bytes $start-${end - 1}/$total").put(body).build()
        putClient.newCall(req).execute().use { res ->
            val text = res.body?.string() ?: ""
            return WidgetResponse(res.code, if (text.length > MAX_BODY) text.substring(0, MAX_BODY) else text)
        }
    }

    /** 올리기 조각(5MB): 느린 폰 회선에서도 한 조각이 끝나게 넉넉히. 쿠키·캐시 없음, 넘김 따라가지 않음(client 설정 그대로). */
    private val putClient: OkHttpClient by lazy {
        client.newBuilder()
            .writeTimeout(90, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .callTimeout(5, TimeUnit.MINUTES)
            .build()
    }

    /** 받기(조각 4MB): 서버가 클라우드에서 끌어오는 시간까지 넉넉히. 한 조각이 2분을 넘으면 끊고 그 자리부터 다시. */
    private val downClient: OkHttpClient by lazy {
        client.newBuilder()
            .readTimeout(60, TimeUnit.SECONDS)
            .callTimeout(2, TimeUnit.MINUTES)
            .build()
    }

    /** 올리기 본문을 감싸 '다 보냈는지'만 적는다(내용은 건드리지 않음). */
    private class Tracked(private val inner: RequestBody, private val once: Boolean) : RequestBody() {
        @Volatile
        var sent = false
            private set

        override fun contentType() = inner.contentType()

        override fun contentLength() = inner.contentLength()

        /** once면 보내기 시작한 뒤의 연결 오류에서 OkHttp가 같은 본문을 저절로 다시 보내지 않는다. */
        override fun isOneShot() = once

        override fun writeTo(sink: BufferedSink) {
            sent = false
            inner.writeTo(sink)
            sent = true
        }
    }

    private val upload: OkHttpClient by lazy {
        client.newBuilder()
            .writeTimeout(60, TimeUnit.SECONDS)
            .readTimeout(90, TimeUnit.SECONDS)
            .callTimeout(5, TimeUnit.MINUTES)
            .build()
    }

    private fun multipart(parts: List<WidgetPart>): MultipartBody {
        val b = MultipartBody.Builder().setType(MultipartBody.FORM)
        for (p in parts) {
            val f = p.file
            if (f != null) b.addFormDataPart(p.name, p.fileName ?: f.name, f.asRequestBody((p.type ?: "application/octet-stream").toMediaType()))
            else b.addFormDataPart(p.name, p.value ?: "")
        }
        return b.build()
    }

    private companion object {
        val JSON = "application/json".toMediaType()
        val OCTET = "application/octet-stream".toMediaType()
        const val MAX_BODY = 2_000_000
    }
}
