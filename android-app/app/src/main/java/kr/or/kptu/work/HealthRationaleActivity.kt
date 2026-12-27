package kr.or.kptu.work

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

/**
 * HLTH-걷기(요청 4321번, 설계 docs/design/health-steps.md 2-1절): Health Connect가 요구하는 '권한을 왜 쓰나요' 화면.
 * Health Connect 권한 화면의 개인정보 링크(안드로이드 13 이하 ACTION_SHOW_PERMISSIONS_RATIONALE,
 * 14 이상 VIEW_PERMISSION_USAGE + HEALTH_PERMISSIONS)가 이 화면을 연다. 화면을 그리지 않고
 * 개인정보 처리방침의 건강 숫자 절(고정 주소)을 브라우저로 연 뒤 닫는다. 받은 의도의 값은 읽지 않는다.
 */
class HealthRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(HealthRules.PRIVACY_URL)).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: Exception) {
        }
        finish()
    }
}
