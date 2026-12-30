package kr.or.kptu.work

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle

/** 폰 첫 화면 아이콘 바꾸기의 안드로이드 부분. 무엇을 켤지·차례는 AppIconRules(시험으로 고정). */
object AppIcon {
    private const val PREFS = "app_icon"
    private const val KEY = "alias"

    private class Aliases(context: Context) : AppIconRules.Switchboard {
        private val pm = context.packageManager
        private val pkg = context.packageName

        // 이름의 앞머리는 코드 패키지(namespace)다. 플레이 판도 같다.
        private fun name(alias: String) = ComponentName(pkg, "kr.or.kptu.work.$alias")

        override fun isOn(alias: String): Boolean = when (pm.getComponentEnabledSetting(name(alias))) {
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
            PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> alias == AppIconRules.DEFAULT.alias // 매니페스트 처음 값
            else -> false
        }

        override fun set(alias: String, on: Boolean) = pm.setComponentEnabledSetting(
            name(alias),
            if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP,
        )
    }

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun on(board: Aliases): Set<String> = AppIconRules.ALL.map { it.alias }.filter(board::isOn).toSet()

    /** 고른 아이콘으로. 이미 그것 하나만 켜져 있으면 아무것도 하지 않는다. @return 켜져 있으면 true. */
    @Synchronized
    fun use(context: Context, want: AppIconRules.Icon): Boolean {
        val app = context.applicationContext
        val board = Aliases(app)
        if (on(board) != setOf(want.alias) && !AppIconRules.switchTo(board, want)) return false
        prefs(app).edit().putString(KEY, want.alias).apply()
        return true
    }

    /** 앱을 켤 때·새 판으로 바뀐 뒤: 켜진 이름이 꼭 하나가 되게 맞춘다. */
    @Synchronized
    fun check(context: Context) {
        val app = context.applicationContext
        val lit = on(Aliases(app))
        if (lit.size != 1) use(app, AppIconRules.keep(lit, AppIconRules.byAlias(prefs(app).getString(KEY, null))))
    }

    /** 지금 켜진 아이콘. */
    fun now(context: Context): AppIconRules.Icon = AppIconRules.keep(on(Aliases(context.applicationContext)), null)

    /** 지금 켜진 아이콘의 그림(최근 앱 목록에 같은 그림을 보이려고). */
    fun drawable(context: Context): Int = context.packageManager.getActivityInfo(
        ComponentName(context.packageName, "kr.or.kptu.work." + now(context).alias), PackageManager.MATCH_DISABLED_COMPONENTS,
    ).iconResource
}

/**
 * 첫 화면 아이콘이 여는 문(그리지 않음). MainActivity를 자기 이름으로 열고 닫힌다.
 * 아이콘 이름을 끄면 안드로이드가 그 이름으로 연 화면 묶음을 닫는데, 보던 화면은 이 문이 연 MainActivity 묶음이라 그대로 남는다.
 * 이미 떠 있으면 보던 화면이 앞으로 온다(MainActivity는 singleTask, 이 의도에는 값이 없어 화면을 바꾸지 않는다).
 */
class LaunchActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(
            Intent(this, MainActivity::class.java).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        finish()
    }
}
