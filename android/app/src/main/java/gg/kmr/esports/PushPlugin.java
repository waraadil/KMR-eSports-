package gg.kmr.esports;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;

/**
 * Push notifications bridge for the KMR shell.
 *
 * Exposes one method, <code>Push.getToken()</code> — the device's FCM
 * registration token, which the web layer posts to /api/devices so the
 * backend knows where to send. Also owns the shared notification channel
 * (KmrMessagingService writes to it) and the Android 13+ POST_NOTIFICATIONS
 * prompt: a perfectly valid token is useless if the system may silently
 * discard the notification.
 */
@CapacitorPlugin(name = "Push")
public class PushPlugin extends Plugin {

    /** MUST match the channel_id the server puts on every FCM message. */
    static final String CHANNEL_ID = "kmr_updates";
    private static final String CHANNEL_NAME = "Match updates";
    private static final int REQ_POST_NOTIFICATIONS = 0x4b4d; // "KM"

    /**
     * Idempotent. Called from both this plugin and the messaging service:
     * FCM silently DROPS a notification addressed to a channel that does not
     * exist on the device, so the channel has to exist before anything is
     * sent to it. The web layer only ever registers a token after opening
     * the app, which is exactly when this runs.
     */
    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel =
            new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Tournament alerts, match reminders and results");
        nm.createNotificationChannel(channel);
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        ensureChannel(getContext());
        askNotificationPermission();

        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (!task.isSuccessful() || task.getResult() == null) {
                call.reject("FCM token unavailable", "TOKEN_UNAVAILABLE", task.getException());
                return;
            }
            JSObject out = new JSObject();
            out.put("token", task.getResult());
            call.resolve(out);
        });
    }

    /**
     * Android 13+ discards every notification unless POST_NOTIFICATIONS is
     * granted at runtime. Asked while the token is being fetched, so the
     * prompt lands in context rather than on a bare launch screen. Re-asking
     * after a denial is safe: the system stops showing the dialog by itself
     * once the user picks "don't ask again".
     */
    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return;
        Activity activity = getActivity();
        if (activity == null) return;
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED) return;
        activity.runOnUiThread(() -> ActivityCompat.requestPermissions(
            activity, new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_POST_NOTIFICATIONS));
    }
}
