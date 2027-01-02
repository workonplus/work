package kr.or.kptu.work

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.os.SystemClock
import android.util.Log

/**
 * 얼굴 자리 낱말(이슈 5626번, 설계 docs/design/photo-clip-words.md 17절, 규칙은 PhotoFaceWordsRules): 찾는 말 만들기(PhotoWordsWorker)의 같은 실행 안에서,
 * 이미 연 사진 뜻 모델로 사람 묶기가 찾아 둔 얼굴 자리를 잘라 안경·모자 같은 말을 더 붙인다. 조건(배터리 부족 아님·한 번 300장·8분)도 그 작업의 것 그대로다.
 * - 얼굴 자리는 서버의 얼굴 줄에서 네모만 읽는다(사람 묶기가 쓰는 읽기 주소 그대로). 얼굴 줄을 쓰거나 고치지 않는다.
 * - 자른 그림과 숫자 묶음은 메모리에만 있고 바로 버린다. 서버로 가는 것은 낱말뿐이고, 사람이 지운 말은 서버가 다시 붙이지 않는다(다른 자동 말과 같은 길).
 */
object PhotoFaceWords {
    private const val PREFS = "photo_words"
    /** 진행 위치(이 폰의 사진 번호 기준 작업 위치). 찾는 말의 것과 따로 — 사람 묶기가 뒤따라오는 사진을 놓치지 않게. */
    private const val KEY_PROGRESS = "progress_face"

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun progress(context: Context): PhotoWordsRules.Progress = PhotoWordsRules.decode(prefs(context).getString(KEY_PROGRESS, null))

    private fun save(context: Context, p: PhotoWordsRules.Progress) {
        prefs(context).edit().putString(KEY_PROGRESS, PhotoWordsRules.encode(p)).apply()
    }

    /** 볼 얼굴 자리가 남았나(큰 모델을 열기 전에). */
    fun pending(context: Context, ids: List<Long>, version: Int): Boolean =
        version > 0 && PhotoFaceWordsRules.plan(ids, PhotoWordsRules.begin(ids, progress(context), version), PhotoPeople.progress(context), 1).isNotEmpty()

    /** 사진들의 얼굴 네모. 한 실행 안에서 한 번만 읽는다(찾는 말과 얼굴 자리 낱말이 함께 씀). */
    class Boxes(private val session: WidgetSession) {
        private val got = HashMap<Long, List<IntArray>>()

        fun load(ids: List<Long>): PhotoPeopleRules.Sent {
            for (part in ids.filter { it !in got }.chunked(PhotoFaceWordsRules.CHUNK)) {
                val reply = session.people(PhotoPeopleRules.Ask("GET", null) { PhotoPeopleRules.seenUrl(it, part) to null })
                val sent = PhotoPeopleRules.sent(reply)
                if (sent != PhotoPeopleRules.Sent.Ok) return sent
                val faces = PhotoPeopleRules.seenFaces(reply.body) ?: return PhotoPeopleRules.Sent.Failed("shape")
                for (id in part) got[id] = faces[id].orEmpty().map { it.box }
            }
            return PhotoPeopleRules.Sent.Ok
        }

        /** 모르면 빈 목록(사진 전체만 보는 지금 그대로). */
        fun of(id: Long): List<IntArray> = got[id].orEmpty()
    }

    fun pass(
        ctx: Context, clip: PhotoClip, session: WidgetSession, list: List<PhoneMediaRules.Media>, boxes: Boxes, until: Long, stopped: () -> Boolean,
    ): PhotoWordsRules.End {
        val table = clip.faces ?: return PhotoWordsRules.End.Finished
        val ids = list.map { it.id }
        val byId = list.associateBy { it.id }
        val people = PhotoPeople.progress(ctx)
        var p = PhotoWordsRules.begin(ids, progress(ctx), table.version)
        save(ctx, p)
        for (chunk in PhotoFaceWordsRules.plan(ids, p, people).chunked(PhotoFaceWordsRules.CHUNK)) {
            if (stopped() || SystemClock.elapsedRealtime() > until) break
            PhotoFaceWordsRules.endOf(boxes.load(chunk))?.let { return it }
            val done = ArrayList<Long>()
            val rows = ArrayList<PhotoWordsRules.Row>()
            for (id in chunk) {
                if (stopped() || SystemClock.elapsedRealtime() > until) break
                val m = byId.getValue(id)
                val faces = boxes.of(id)
                // 읽지 못한 사진(지워짐·깨짐)은 건너뛴다(다음에 막히지 않게).
                val words = if (faces.isEmpty()) null else WidgetGuard.get { look(ctx, clip, table, m, faces) }
                if (words != null) rows += PhotoWordsRules.rows(id, PhotoWordsRules.day(m.takenMs), words)
                done += id
            }
            if (done.isEmpty()) break
            val (sent, dropped) = PhotoWordsRules.sendTolerant(rows) { session.sendPhotoWords(it) }
            if (dropped > 0) Log.w(PhotoWords.TAG, "face rejected " + dropped)
            if (sent != PhotoWordsRules.Sent.Ok) return PhotoWordsRules.endOf(sent, ids, p)
            p = PhotoWordsRules.advance(p, done, ids)
            save(ctx, p)
            if (done.size < chunk.size) break
        }
        return if (PhotoFaceWordsRules.plan(ids, p, people, 1).isEmpty()) PhotoWordsRules.End.Finished else PhotoWordsRules.End.Leftover
    }

    /** 사진 하나: 원본을 필요한 만큼만 줄여 한 번 읽고 얼굴마다 잘라 본다. */
    private fun look(ctx: Context, clip: PhotoClip, t: PhotoFaceWordsRules.Table, m: PhoneMediaRules.Media, boxes: List<IntArray>): List<PhotoWordsRules.Word> {
        var faces = emptyList<IntArray>()
        val photo = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.contentResolver, PhoneMedia.uriOf(m))) { d, info, _ ->
            val w = info.size.width
            val h = info.size.height
            faces = PhotoFaceWordsRules.faces(boxes, w, h, t)
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            d.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            val (tw, th) = PhotoFaceRules.fit(w, h, PhotoFaceWordsRules.readSide(boxes, w, h, t).coerceAtLeast(1))
            d.setTargetSize(tw, th)
        }
        try {
            val scores = faces.mapNotNull { PhotoFaceWordsRules.cut(it, photo.width, photo.height, t) }.map { c ->
                var piece = Bitmap.createBitmap(photo, c.left, c.top, c.side, c.side)
                try {
                    // 한 번에 크게 줄이면 화소를 건너뛴다 — 작은 그림 크기(480)까지는 절반씩.
                    while (piece.width > PhotoWordsRules.THUMB) {
                        val half = Bitmap.createScaledBitmap(piece, piece.width / 2, piece.height / 2, true)
                        if (piece !== photo) piece.recycle()
                        piece = half
                    }
                    PhotoFaceWordsRules.scores(clip.look(piece), t)
                } finally {
                    if (piece !== photo) piece.recycle()
                }
            }
            return PhotoFaceWordsRules.words(scores, t, clip.lock.scanVersion)
        } finally {
            photo.recycle()
        }
    }
}
