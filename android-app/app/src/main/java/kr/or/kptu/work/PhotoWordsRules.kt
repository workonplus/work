package kr.or.kptu.work

import java.time.Instant
import java.time.ZoneId
import java.util.Locale

/**
 * S73-132 PHOTO-찾는말 ④(설계 docs/design/photo-search-index.md 4절) → PV2(설계 docs/design/photo-clip-words.md):
 * 폰 앱이 폰 안에서(사진 뜻 모델 + 한국어 낱말 사전, 사진 속 글자 인식 — 모두 앱에 묶음) 폰 사진에 '찾는 말'을 붙여 내 작업공간 서버 표(app_photo_words)에 낱말만 넣는다.
 * 낱말 고르기 규칙은 PhotoClipRules. 여기는 진행 위치, 서버로 보낼 줄 모양·주소 검사, 작업 조건·이어 하기를 둔다(안드로이드 없이 시험).
 * 사진·작은 그림은 폰 밖으로 나가지 않는다. 서버로 가는 것은 사진 열쇠(ms:<번호>)·낱말·어디서 왔는지(label)·점수·찍은 날뿐이다.
 */
object PhotoWordsRules {
    /** 겹침 무시로 넣기(①의 unique(workspace_id, source, item_key, word)). 이미 있는 줄(사람이 지운 자동 말 = 숨긴 줄 포함)은 건드리지 않는다. */
    const val URL = WidgetRules.SUPABASE + "/rest/v1/app_photo_words?on_conflict=workspace_id,source,item_key,word"
    const val PREFER = "resolution=ignore-duplicates,return=minimal"
    /**
     * PHO3 ④: 내가 단 찾는 말 목록 읽기(내 작업공간·origin me·숨김 아님, 낱말 칸만, 최근 500개). 소유자 RLS가 다시 본다.
     * 사진 속 글자 맞추기에만 쓰고 메모리에만 둔다(폰에 저장하지 않음).
     */
    private const val MINE_PREFIX = WidgetRules.SUPABASE + "/rest/v1/app_photo_words?workspace_id=eq."
    private const val MINE_SUFFIX = "&origin=eq.me&hidden_at=is.null&select=word&order=created_at.desc&limit=500"
    const val MINE_LIMIT = 500
    fun mineUrl(workspaceId: String): String {
        require(WidgetRules.isUserId(workspaceId))
        return MINE_PREFIX + workspaceId + MINE_SUFFIX
    }
    fun isMineUrl(url: String): Boolean =
        url.startsWith(MINE_PREFIX) && url.endsWith(MINE_SUFFIX) &&
            WidgetRules.isUserId(url.substring(MINE_PREFIX.length, url.length - MINE_SUFFIX.length))
    /** 서버 답(JSON 배열 [{word}]) → 다듬은 낱말(겹침 하나로, 큰작은 글자 같게). 모양이 틀리면 빈 목록. */
    fun mineWords(body: String?): List<String> {
        val list = MiniJson.list(MiniJson.parse(body)) ?: return emptyList()
        val out = LinkedHashMap<String, String>()
        for (o in list.take(MINE_LIMIT)) {
            val w = tidyWord(MiniJson.str(MiniJson.obj(o)?.get("word"))) ?: continue
            out.putIfAbsent(w.lowercase(Locale.ROOT), w)
        }
        return out.values.toList()
    }
    /** 한 번에 보내는 줄 수(설계 4-2: 200줄씩). */
    const val BATCH = 200
    /** 한 번 돌 때 볼 사진 수와 시간(WorkManager 한 번 10분 한도 안). */
    const val PER_RUN = 300
    const val RUN_MS = 8 * 60 * 1000L
    /** 서버에 한 번 보내기 전에 인식할 사진 수(이만큼씩 보내고 진행 위치를 적는다). */
    const val CHUNK = 50
    /** 인식용 작은 그림 한 변(원본은 읽지 않는다). */
    const val THUMB = 480
    const val WORD_MAX = 30
    private val CONTROL = Regex("[\\u0000-\\u001f\\u007f]")
    private val SPACES = Regex("\\s+")
    private val ITEM_KEY = Regex("^ms:\\d{1,18}$")
    /** 어디서 왔는지: 사진 뜻 모델 clip:<훑기 판>:<사전 id> 또는 사진 속 글자 ocr:<훑기 판>(설계 4-5절). 옛 ML Kit 'mlkit:<번호>'는 더 보내지 않는다. */
    private val LABEL = Regex("^(clip:\\d{1,4}:[a-z]{1,12}-\\d{4}|ocr:\\d{1,4})$")
    private val DAY = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    /** 낱말 하나 다듬기(웹 photo-words-model.mjs tidyWord·서버 검사와 같은 규칙): 겹친 빈칸 하나로, 앞뒤 빈칸·제어 문자 없음, 1~30자. 아니면 null. */
    fun tidyWord(s: String?): String? {
        if (s == null) return null
        val w = s.replace(SPACES, " ").trim()
        return if (w.isEmpty() || CONTROL.containsMatchIn(w) || w.codePointCount(0, w.length) > WORD_MAX) null else w
    }

    /** 사진 하나에 붙일 찾는 말(낱말·어디서 왔는지·점수). */
    data class Word(val word: String, val label: String, val score: Float)

    // ── 진행 위치(이 폰의 사진 번호 기준) ──

    /**
     * 진행 위치. 사진 번호(MediaStore _ID)는 새 사진일수록 크다.
     * - 처음 한 번 전체: 시작할 때 가장 큰 번호를 hi로 잡고, 그 아래를 최신부터 내려가며(lo = 다 본 가장 작은 번호) 끝나면 full.
     * - 그 뒤 새 사진: hi보다 큰 번호를 작은 것부터 보고 hi를 올린다.
     * 서버가 받은 뒤에만 옮긴다(다시 보내도 겹침 무시라 해가 없음). table = 훑기 판(lock.json scan_version, 바뀌면 처음부터 다시 — 새 낱말만 더해짐).
     * 이 기록은 이 폰의 사진 번호에 묶인 작업 위치라 다른 기기·서버에서는 뜻이 없다(사용자 데이터가 아님). 잃으면 다시 훑을 뿐이다.
     */
    data class Progress(val hi: Long = 0L, val lo: Long = 0L, val full: Boolean = false, val table: Int = 0) {
        val started get() = table > 0
    }

    /** 시작 전이거나 훑기 판이 바뀌었으면 새로 시작한다. 사진이 없으면 바로 full. */
    fun begin(ids: List<Long>, p: Progress, tableVersion: Int): Progress {
        if (p.started && p.table == tableVersion) return p
        val max = ids.maxOrNull() ?: return Progress(0L, 0L, true, tableVersion)
        return Progress(max, max + 1, false, tableVersion)
    }

    /** 이번에 볼 사진 번호: 새 사진(작은 번호부터) 먼저, 그다음 처음 전체의 남은 것(최신부터). */
    fun plan(ids: List<Long>, p: Progress, limit: Int = PER_RUN): List<Long> {
        val newer = ids.filter { it > p.hi }.sorted()
        val older = if (p.full) emptyList() else ids.filter { it < p.lo }.sortedDescending()
        return (newer + older).take(limit.coerceAtLeast(0))
    }

    /** 서버가 받은 사진 번호(plan의 앞부분)만큼 진행 위치를 옮긴다. */
    fun advance(p: Progress, done: List<Long>, ids: List<Long>): Progress {
        var hi = p.hi
        var lo = p.lo
        for (id in done) {
            if (id > p.hi) hi = maxOf(hi, id) else if (!p.full && id < p.lo) lo = minOf(lo, id)
        }
        val full = p.full || ids.none { it < lo }
        return Progress(hi, if (full) 0L else lo, full, p.table)
    }

    /** 다 본 사진 수 / 전체 사진 수(설정 줄 'n / N장'). */
    fun counted(ids: List<Long>, p: Progress): Pair<Int, Int> {
        if (!p.started) return 0 to ids.size
        val done = ids.count { it <= p.hi && (p.full || it >= p.lo) }
        return done to ids.size
    }

    fun encode(p: Progress): String = listOf(p.hi, p.lo, if (p.full) 1 else 0, p.table).joinToString(",")

    fun decode(s: String?): Progress {
        val parts = s?.split(",") ?: return Progress()
        if (parts.size != 4) return Progress()
        val n = parts.map { it.toLongOrNull() ?: return Progress() }
        if (n[0] < 0 || n[1] < 0 || n[2] !in 0..1 || n[3] !in 0..1_000_000) return Progress()
        return Progress(n[0], n[1], n[2] == 1L, n[3].toInt())
    }

    // ── 서버로 보낼 줄 ──

    data class Row(val itemKey: String, val word: String, val label: String, val score: Float, val takenDay: String?)

    fun itemKey(id: Long): String = "ms:$id"

    /** 찍은 날(폰 시간대). 모르면 null. */
    fun day(takenMs: Long, zone: ZoneId = ZoneId.systemDefault()): String? =
        if (takenMs <= 0L) null else Instant.ofEpochMilli(takenMs).atZone(zone).toLocalDate().toString()

    fun rows(id: Long, takenDay: String?, words: List<Word>): List<Row> = words.map { Row(itemKey(id), it.word, it.label, it.score, takenDay) }

    /** 줄 묶음 → JSON 배열(PostgREST 여러 줄 넣기는 모든 줄의 칸이 같아야 해서 taken_day는 null이라도 넣는다). */
    fun body(workspaceId: String, rows: List<Row>): String {
        require(WidgetRules.isUserId(workspaceId) && rows.size in 1..BATCH)
        return rows.joinToString(",", "[", "]") { r ->
            "{\"workspace_id\":" + ShellRules.jsonString(workspaceId) +
                ",\"source\":\"phone\",\"item_key\":" + ShellRules.jsonString(r.itemKey) +
                ",\"word\":" + ShellRules.jsonString(r.word) +
                ",\"origin\":\"auto\",\"label\":" + ShellRules.jsonString(r.label) +
                ",\"score\":" + String.format(Locale.ROOT, "%.4f", r.score.coerceIn(0f, 1f)) +
                ",\"taken_day\":" + (r.takenDay?.let(ShellRules::jsonString) ?: "null") + "}"
        }
    }

    private val FIELDS = setOf("workspace_id", "source", "item_key", "word", "origin", "label", "score", "taken_day")

    /**
     * 위젯 세션이 이 주소로 보내도 되는 본문인지(WidgetRules.allowedParts가 부름): 같은 작업공간의 폰 사진 자동 말 넣기만(label은 clip:·ocr: 모양만).
     * 내 말(origin=me)·숨기기(hidden_at)·다른 출처·다른 칸은 보내지 않는다(고치기·지우기는 화면만 한다).
     */
    fun allowedBody(body: String?): Boolean {
        val list = MiniJson.list(MiniJson.parse(body ?: return false)) ?: return false
        if (list.size !in 1..BATCH) return false
        var ws: String? = null
        for (item in list) {
            val o = MiniJson.obj(item) ?: return false
            if (o.keys != FIELDS) return false
            val w = MiniJson.str(o["workspace_id"])
            if (!WidgetRules.isUserId(w) || (ws != null && ws != w)) return false
            ws = w
            if (o["source"] != "phone" || o["origin"] != "auto") return false
            if (!ITEM_KEY.matches(MiniJson.str(o["item_key"]) ?: "")) return false
            val word = MiniJson.str(o["word"])
            if (word == null || tidyWord(word) != word) return false
            if (!LABEL.matches(MiniJson.str(o["label"]) ?: "")) return false
            val score = MiniJson.num(o["score"]) ?: return false
            if (score < 0.0 || score > 1.0) return false
            val day = o["taken_day"]
            if (day != null && !DAY.matches(MiniJson.str(day) ?: "")) return false
        }
        return true
    }

    /** 보내기 결과. Rejected = 서버가 보낸 줄 자체를 받지 않음(HTTP 400: 낱말 검사 등 — 같은 줄을 다시 보내도 또 거절된다). */
    sealed class Sent {
        object Ok : Sent()
        object SignedOut : Sent()
        data class Failed(val reason: String) : Sent()
        object Rejected : Sent()
        /** 서버가 이 계정의 쓰기를 받지 않음(HTTP 403 — 기능을 줄인 계정). 다시 보내도 같으니 되풀이하지 않고 멈춘다(이슈 5071). */
        object Denied : Sent()
    }

    /**
     * 요청 #3653: 한 묶음이 거절(400)되면 그 묶음 전체를 끝없이 다시 보내며 진행이 멈추던 길을 막는다.
     * 거절되면 사진 하나씩, 그래도 거절되면 줄 하나씩 보내고, 거절된 줄만 버린다(다른 줄·다른 사진은 저장).
     * 서버·인터넷 실패(Failed)·로그인 풀림(SignedOut)은 그대로 멈춘다(받은 데까지만 진행). 돌려주는 값: 결과, 버린 줄 수.
     */
    fun sendTolerant(rows: List<Row>, send: (List<Row>) -> Sent): Pair<Sent, Int> {
        val all = send(rows)
        if (all != Sent.Rejected) return all to 0
        var dropped = 0
        for (photo in rows.groupBy { it.itemKey }.values) {
            when (val one = send(photo)) {
                Sent.Ok -> {}
                Sent.Rejected -> for (row in photo) {
                    when (val r = send(listOf(row))) {
                        Sent.Ok -> {}
                        Sent.Rejected -> dropped++
                        else -> return r to dropped
                    }
                }
                else -> return one to dropped
            }
        }
        return Sent.Ok to dropped
    }

    // ── 설정 줄(웹 phone-photo-words-line.js)에 보내는 상태 ──

    /** 'words:state:{…}' 글. ready = ok(만들 수 있음)·signin(위젯 로그인 필요)·access(사진 접근 허용 필요). */
    fun stateMessage(on: Boolean, ready: String, done: Int, total: Int, last: Last? = null): String {
        require(ready in setOf("ok", "signin", "access"))
        val tail = if (last == null) "" else ",\"last\":\"${last.end.code}\",\"at\":${last.atMs.coerceAtLeast(0L)}"
        return "words:state:{\"on\":$on,\"ready\":\"$ready\",\"done\":${done.coerceAtLeast(0)},\"total\":${total.coerceAtLeast(0)}$tail}"
    }

    // ── 멈춤 기록(요청 #3653): 마지막으로 한 번 돈 끝 모양·시각. 설정 줄에 한 줄로 보여 멈춘 까닭을 폰에서 바로 안다. 사진·낱말은 없다. ──

    data class Last(val end: End, val atMs: Long)

    fun encodeLast(l: Last): String = l.end.code + "," + l.atMs

    fun decodeLast(s: String?): Last? {
        val parts = s?.split(",") ?: return null
        if (parts.size != 2) return null
        val end = End.entries.firstOrNull { it.code == parts[0] } ?: return null
        val at = parts[1].toLongOrNull()?.takeIf { it > 0L } ?: return null
        return Last(end, at)
    }

    /** 이 기능이 없는 판(플레이 판 = 폰 사진 보기 없음)이 보내는 글. 웹은 줄을 그리지 않는다. */
    const val NONE_MESSAGE = "words:state:none"

    /**
     * 뒤 작업 조건(설계 4-2): 배터리 부족 아님 + 인터넷 연결. 주기 6시간.
     * 충전 중·기기 쉼 조건은 두지 않는다(사용자 결정 2026-12-02 "충전 상태가 아니어도 그냥 항상 하게").
     * 한 번에 몰리지 않게 한 번 실행은 PER_RUN장·RUN_MS까지만 그대로 — 하루 최대 약 4번 × 300장.
     * PhotoWords.kt가 이 값대로 WorkManager 조건을 만든다(시험이 값을 고정).
     */
    data class Conditions(val batteryNotLow: Boolean, val network: Boolean, val periodHours: Long)

    val CONDITIONS = Conditions(batteryNotLow = true, network = true, periodHours = 6L)

    // ── 이어 하기·재시도(CC-v82: 한 번 돈 뒤 6시간을 그냥 기다려 늘다가 멈추던 문제) ──

    /** 이어 하기 작업 이름(한 번짜리, 한 번에 하나). 6시간 주기 작업 'photo-words'와 별개다. */
    const val MORE_WORK = "photo-words-more"
    /** 남은 사진이 있으면 이만큼 뒤에 바로 이어 한다(분). */
    const val MORE_DELAY_MIN = 1L
    /** 실패 뒤 다시 시도 간격의 시작(분, 지수로 늘어난다). */
    const val BACKOFF_MIN = 5L

    /** 한 번 돈 끝 모양. code = 설정 줄로 보내는 이름(웹 phone-photo-words-line.js LAST와 같음). */
    enum class End(val code: String) {
        /** 스위치 꺼짐·모델 못 읽음·사진 접근/로그인 필요: 사용자가 앱에서 고쳐야 풀린다(앱을 열면 다시 건다). 위젯 로그인이 없으면 조용히 멈춘다(사용자 결정 2026-12-08). */
        Blocked("blocked"),
        /** 사진 목록을 못 읽음: 잠깐 문제일 수 있어 다시 시도. */
        ListFailed("list"),
        /** 서버 저장 실패(서버·인터넷): 다시 시도. */
        SendFailed("send"),
        /** 로그인 풀림: 사용자가 로그인해야 풀린다. */
        SignedOut("signout"),
        /** 이번 몫을 마쳤고 볼 사진이 더 없다. */
        Finished("done"),
        /** 이번 몫(장수·시간 한도)을 마쳤고 볼 사진이 남았다. */
        Leftover("more"),
        /** 사진 뜻 모델을 못 엶(메모리 부족 등 잠깐 문제일 수 있음): 다시 시도(요청 #3653 — 전에는 6시간을 기다렸다). */
        ModelFailed("model"),
        /** 뜻밖의 오류(메모리 부족 포함): 다시 시도(요청 #3653 — 전에는 작업이 '실패'로 끝나 이어 하기·다시 시도가 둘 다 끊겼다). */
        Crashed("error"),
        /** 서버가 이 계정의 쓰기를 받지 않음(403): 다시 시도·이어 하기 없이 멈추고 DENIED_REST_MS 동안 쉰다(쉬는 동안은 Blocked). */
        Denied("denied"),
        /** 다른 찾는 말 작업이 이미 돌고 있음: 그쪽이 이어 하기를 맡는다(모델을 두 번 올리거나 진행 위치를 서로 덮어쓰지 않게). 기록하지 않는다. */
        Busy("busy"),
    }

    /** verdict: Success = 이번 실행은 정상 끝, Retry = 조금 뒤(지수 간격) 다시. chain = 바로 이어 하는 한 번짜리 작업을 건다. */
    enum class Verdict { Success, Retry }
    data class Decision(val verdict: Verdict, val chain: Boolean)

    /** 끝 모양 → 다음 일. 남았으면 반드시 이어 하기가 걸리고, 일시 실패는 반드시 다시 시도로 이어진다. */
    fun decide(end: End): Decision = when (end) {
        End.Blocked, End.SignedOut, End.Finished, End.Busy, End.Denied -> Decision(Verdict.Success, false)
        End.ListFailed, End.SendFailed, End.ModelFailed, End.Crashed -> Decision(Verdict.Retry, false)
        End.Leftover -> Decision(Verdict.Success, true)
    }

    /** 이번 실행 뒤 끝 모양: 못 보낸 것이 있으면 실패, 아니면 남은 사진이 있는지로. */
    fun endOf(sent: Sent?, ids: List<Long>, p: Progress): End = when (sent) {
        is Sent.Failed, Sent.Rejected -> End.SendFailed
        Sent.SignedOut -> End.SignedOut
        Sent.Denied -> End.Denied
        else -> if (plan(ids, p, 1).isEmpty()) End.Finished else End.Leftover
    }

    /**
     * 서버가 거절(403)한 뒤 쉬는 동안: 사진을 훑지도 서버에 보내지도 않는다(6시간 주기·앱 열 때 걸리는 작업이 같은 거절을 되풀이하지 않게).
     * 기간이 지나면 한 번 다시 해 본다(그사이 계정이 다시 열렸을 수 있다). 스위치를 직접 켜면 바로 풀린다. 폰 시계가 뒤로 갔으면 쉬지 않는다.
     */
    const val DENIED_REST_MS = 7L * 24 * 60 * 60 * 1000

    fun resting(deniedAtMs: Long, nowMs: Long): Boolean = deniedAtMs > 0L && nowMs >= deniedAtMs && nowMs - deniedAtMs < DENIED_REST_MS
}
