package gg.kmr.esports;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Push display half of delivery.
 *
 * When the app is in the BACKGROUND the Firebase SDK puts a `notification`
 * message straight onto the system tray itself and never calls this class.
 * `onMessageReceived` only runs when the app is in the FOREGROUND — except
 * for DATA-only messages (the lobby countdown), which arrive here in both
 * states and are rendered by this process on purpose.
 *
 * Because the two notification-message paths are mutually exclusive there is
 * no double-post.
 */
public class KmrMessagingService extends FirebaseMessagingService {

    private static final String TAG = "KMRPush";

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        if (data != null && !data.isEmpty()) {
            // Safety net first: reveal any lobby whose T-5 passed while the
            // app was dead and the (possibly inexact) alarm was missed.
            LobbyNotif.catchUp(this);
            if ("lobby_countdown".equals(data.get("kind"))) {
                // Data-only: FCM never displays these itself — we own the
                // chronometer notification and the T-5 reveal alarm.
                LobbyNotif.onCountdown(this, data);
                return;
            }
        }
        RemoteMessage.Notification notification = message.getNotification();
        if (notification == null) return; // unknown data-only payload: nothing to display
        String body = notification.getBody();
        if (body == null || body.isEmpty()) return;
        String title = notification.getTitle();
        show(title == null || title.isEmpty() ? "KMR eSports" : title, body);
    }

    /**
     * FCM rotated the token. There is no web session in this process, so the
     * fresh token is picked up on the next app launch (the web layer
     * re-registers on every mount) and the stale row is pruned by the
     * backend after the next send to it fails.
     */
    @Override
    public void onNewToken(String token) {
        Log.d(TAG, "FCM token rotated: " + token.substring(0, Math.min(16, token.length())) + "…");
    }

    private void show(String title, String body) {
        PushPlugin.ensureChannel(this);

        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification notification = new NotificationCompat.Builder(this, PushPlugin.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(this, R.color.kmr_notification))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(contentIntent)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .build();

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), notification);
        }
    }
}
