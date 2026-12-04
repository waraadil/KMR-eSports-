package gg.kmr.esports;

import android.graphics.Color;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Never trap the user behind the splash, even on a dead network. */
    private static final long SPLASH_MAX_HOLD_MS = 5000;
    /** Let the initial loadUrl leave the starting gate before checking. */
    private static final long SPLASH_MIN_HOLD_MS = 400;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Branded splash: keep the dark #07070C + hexagon system splash on
        // screen while the WebView fetches the app from the server. Must run
        // before super.onCreate() (official core-splashscreen pattern).
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        final long startedAt = SystemClock.uptimeMillis();

        // Must run before super.onCreate(): the bridge (and its plugin list)
        // is built there.
        registerPlugin(GoogleSignInPlugin.class);
        registerPlugin(PushPlugin.class);
        super.onCreate(savedInstanceState);

        // NOTE: setKeepOnScreenCondition must come AFTER super.onCreate().
        // It calls findViewById(android.R.id.content), and AppCompatActivity
        // routes findViewById through the AppCompat delegate, which throws
        // "You need to use a Theme.AppCompat theme" while the activity is
        // still on the SplashScreen launch theme. BridgeActivity applies its
        // AppCompat theme during super.onCreate(), so it is safe here.
        splash.setKeepOnScreenCondition(() -> {
            final long elapsed = SystemClock.uptimeMillis() - startedAt;
            if (elapsed > SPLASH_MAX_HOLD_MS) return false;
            if (elapsed < SPLASH_MIN_HOLD_MS) return true;
            Bridge bridge = getBridge();
            if (bridge == null || bridge.getWebView() == null) return true;
            // Dismiss once the initial page has finished loading — the web
            // intro (AppIntro) takes over right after.
            return bridge.getWebView().getProgress() < 100;
        });

        // The app is always dark (#07070c): force dark system bars with light
        // icons. auto() would pick light-on-light icons whenever the device is
        // in light mode, leaving the status bar unreadable over our dark UI.
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT));
    }
}
