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

/**
 * Foreground half of push delivery.
 *
 * When the app is in the BACKGROUND the Firebase SDK puts a `notification`
 * message straight onto the system tray itself and never calls this class.
 * `onMessageReceived` only runs when the app is in the FOREGROUND (or for
 * data-only messages) — so without posting the notification here the user
 * would see nothing while the app is open, which is exactly when a test
 * push is fired.
 *
 * Because the two paths are mutually exclusive there is no double-post.
 */
public class KmrMessagingService extends FirebaseMessagingService {

    private static final String TAG = "KMRPush";

    @Override
    public void onMessageReceived(RemoteMessage message) {
        RemoteMessage.Notification notification = message.getNotification();
        if (notification == null) return; // data-only: nothing to display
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
