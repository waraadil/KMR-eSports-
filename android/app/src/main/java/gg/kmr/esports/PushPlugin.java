package gg.kmr.esports;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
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
    /** One-shot: the channel settings below are applied exactly once. */
    private static final String KEY_CHANNEL_CONFIGURED = "channel_configured";

    @Override
    public void load() {
        // App start: reveal any lobby whose T-5 passed while the app was dead
        // and the (possibly inexact) alarm never fired.
        LobbyNotif.catchUp(getContext());
    }

    /**
     * Called from both this plugin and the messaging service: FCM silently
     * DROPS a notification addressed to a channel that does not exist, so the
     * channel has to be on the device before anything is sent to it.
     *
     * IMPORTANCE_HIGH only decides whether a heads-up MAY be shown — the sound
     * and vibration come from the channel itself, and a channel created
     * without them is silent forever after. Android also locks a channel's
     * behaviour once created and only lets the app update the fields it owns,
     * so the settings are re-applied exactly once (tracked in prefs) rather
     * than skipped whenever the channel already exists: the first version of
     * this channel shipped silent, and a plain existence check would have
     * kept it that way on already-installed devices. After that the user's
     * own tweaks (including muting) are left alone.
     */
    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        SharedPreferences prefs = context.getSharedPreferences("kmr_push", Context.MODE_PRIVATE);
        boolean alreadyConfigured = prefs.getBoolean(KEY_CHANNEL_CONFIGURED, false);
        if (alreadyConfigured && nm.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = nm.getNotificationChannel(CHANNEL_ID);
        if (channel == null) {
            channel = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH);
        }
        channel.setDescription("Tournament alerts, match reminders and results");
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 250, 150, 250});
        channel.enableLights(true);
        channel.setLightColor(0xFFD8FF3E); // brand volt
        channel.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        nm.createNotificationChannel(channel);
        prefs.edit().putBoolean(KEY_CHANNEL_CONFIGURED, true).apply();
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
