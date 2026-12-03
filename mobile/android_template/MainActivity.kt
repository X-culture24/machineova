package __PACKAGE__

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterFragmentActivity

/**
 * Installed by setup.sh (the android/ folder is generated, not committed).
 *
 * - FlutterFragmentActivity: works like FlutterActivity; kept so existing builds stay identical.
 * - FLAG_SECURE blocks screenshots, screen recording and casting.
 */
class MainActivity : FlutterFragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false)
        }
        super.onCreate(savedInstanceState)
    }
}
