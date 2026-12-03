package gg.kmr.esports;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Must run before super.onCreate(): the bridge (and its plugin list)
        // is built there.
        registerPlugin(GoogleSignInPlugin.class);
        super.onCreate(savedInstanceState);
        // The app is always dark (#07070c): force dark system bars with light
        // icons. auto() would pick light-on-light icons whenever the device is
        // in light mode, leaving the status bar unreadable over our dark UI.
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT));
    }
}
