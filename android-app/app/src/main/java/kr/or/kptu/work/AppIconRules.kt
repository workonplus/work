package kr.or.kptu.work

/**
 * BRAND-복둥닷컴(2026-12-29 사용자 결정): 폰 첫 화면 아이콘을 웹 설정에서 고른 강아지 그림·바탕색으로 바꾸는 규칙.
 * 안드로이드 API를 쓰지 않아 JVM 시험 대상이다(AppIconRulesTest). 실제로 켜고 끄는 것은 AppIcon.
 *
 * - 조합마다 매니페스트에 이름(activity-alias) 하나가 미리 있고 그중 하나만 켠다(scripts/app-icon/build-phone-icons.py가 같은 표로 만든다).
 * - 웹 → 앱(허용 Origin 최상위 화면만, MainActivity 다리. 웹 쪽은 app/app-icon-model.mjs):
 *     'app-icon:state'                               할 수 있나, 지금 무엇인가
 *     'app-icon:set:{"face":"00","bg":"ink"}'        바꾸기
 *     '{"type":"app-icon","face":"00","bg":"ink"}'   바꾸기(같은 뜻의 JSON 하나)
 *     face = 00~06, bg = own(그림의 제 바탕)·ink·green·khaki·ochre·chestnut. 표에 없는 값은 거절한다.
 * - 앱 → 웹: 'app-icon:state:{"face":"00","bg":"ink"}'(지금 켜진 아이콘. 묻거나 바꾼 뒤), 'app-icon:bad'(표에 없는 값), 'app-icon:fail'(폰이 바꾸지 못함 — 앞 아이콘 그대로).
 * - 웹은 사용자 에이전트 표시(UA)로 이 기능이 있는 판(0.5.71부터)인지 안다.
 */
object AppIconRules {
    /** 웹뷰 사용자 에이전트에 붙이는 표시(아이콘 바꾸기 다리가 있음). */
    const val UA = " KPTUIcon/1"
    const val PREFIX = "app-icon:"
    const val TYPE = "app-icon"
    const val STATE = "app-icon:state"
    private const val SET = "app-icon:set:"
    const val BAD = "app-icon:bad"
    const val FAIL = "app-icon:fail"
    private const val MAX = 200

    data class Icon(val face: String, val bg: String) {
        /** 매니페스트 activity-alias 이름(패키지 앞머리 없이). */
        val alias: String get() = "Icon" + face + bg.replaceFirstChar { it.uppercaseChar() }
    }

    val FACES: List<String> = listOf("00", "01", "02", "03", "04", "05", "06")
    const val OWN = "own"
    val COLORS: List<String> = listOf("ink", "green", "khaki", "ochre", "chestnut")
    /** 크림 바탕 하나뿐인 그림. */
    private const val CREAM = "02"
    /** 제 바탕이 green과 같은 색이라 따로 두지 않는 그림. */
    private const val GREEN_OWN = "00"

    val DEFAULT = Icon("00", "ink")

    /** 있는 조합 전부(매니페스트 별칭과 같다). */
    val ALL: List<Icon> = FACES.flatMap { face ->
        when (face) {
            CREAM -> listOf(Icon(face, OWN))
            GREEN_OWN -> COLORS.map { Icon(face, it) }
            else -> (listOf(OWN) + COLORS).map { Icon(face, it) }
        }
    }

    /** 웹이 고른 그림·바탕 → 조합. 02는 어느 바탕을 골라도 크림 하나, 00의 own은 green. 표에 없는 값은 null. */
    fun pick(face: String?, bg: String?): Icon? {
        if (face !in FACES || (bg != OWN && bg !in COLORS)) return null
        val icon = when {
            face == CREAM -> Icon(CREAM, OWN)
            face == GREEN_OWN && bg == OWN -> Icon(GREEN_OWN, "green")
            else -> Icon(face!!, bg!!)
        }
        return icon.takeIf { it in ALL }
    }

    fun byAlias(alias: String?): Icon? = ALL.firstOrNull { it.alias == alias }

    /** 이 다리 글이 아이콘 바꾸기인지(다른 JSON 글은 건드리지 않는다). */
    fun isMessage(data: String): Boolean = data.startsWith(PREFIX) || (data.startsWith("{") && data.length <= MAX && json(data)?.get("type") == TYPE)

    fun ask(data: String): Icon? {
        if (data.length > MAX) return null
        val map = json(data.removePrefix(SET)) ?: return null
        if (!data.startsWith(SET) && map["type"] != TYPE) return null
        return pick(MiniJson.str(map["face"]), MiniJson.str(map["bg"]))
    }

    fun stateMessage(now: Icon): String = "$STATE:{\"face\":\"${now.face}\",\"bg\":\"${now.bg}\"}"

    private fun json(text: String): Map<String, Any?>? = MiniJson.obj(MiniJson.parse(text))

    /**
     * 지금 켜진 이름들(on)에서 남길 아이콘 하나. 하나만 켜져 있으면 그것.
     * 하나도 없으면 전에 고른 것(없으면 기본), 여럿이면(바꾸다 만 것) 전에 고른 것 → 기본이 아닌 것 → 기본 차례.
     */
    fun keep(on: Set<String>, saved: Icon?): Icon {
        val lit = ALL.filter { it.alias in on }
        return when {
            lit.size == 1 -> lit[0]
            lit.isEmpty() -> saved ?: DEFAULT
            saved != null && saved in lit -> saved
            else -> lit.firstOrNull { it != DEFAULT } ?: DEFAULT
        }
    }

    /** 이름을 켜고 끄는 자리(안드로이드 PackageManager). 시험은 메모리로 대신한다. */
    interface Switchboard {
        fun isOn(alias: String): Boolean
        fun set(alias: String, on: Boolean)
    }

    /**
     * want 하나만 켠다. 먼저 새 이름을 켜고, 켜진 것을 눈으로 확인한 뒤에만 나머지를 끈다 — 어디서 멈춰도 하나는 늘 켜져 있다.
     * @return want가 켜져 있으면 true. 켜지 못했으면 아무것도 끄지 않고 false.
     */
    fun switchTo(board: Switchboard, want: Icon): Boolean {
        if (!board.isOn(want.alias)) {
            try {
                board.set(want.alias, true)
            } catch (_: Exception) {
                return false
            }
            if (!board.isOn(want.alias)) return false
        }
        for (icon in ALL) {
            if (icon == want) continue
            try {
                if (board.isOn(icon.alias)) board.set(icon.alias, false)
            } catch (_: Exception) {
                // 옛 이름이 남으면 아이콘이 둘 보일 뿐이다. 다음에 앱을 켤 때 다시 끈다(AppIcon.check).
            }
        }
        return true
    }
}
