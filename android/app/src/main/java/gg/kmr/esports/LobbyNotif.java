package gg.kmr.esports;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.Map;

/**
 * Lobby countdown to reveal, device side.
 *
 * The server fires ONE data-only FCM message (kind=lobby_countdown) when an
 * organizer publishes the room inside the final 20 minutes. Data-only
 * messages reach KmrMessagingService.onMessageReceived in BOTH foreground and
 * background — a message with a `notification` block would be shown by the
 * Firebase SDK itself and never get here — so this class owns the
 * presentation:
 *
 *   1. a chronometer notification counting down to the tournament start, then
 *   2. an alarm at T-5 that REPLACES it (same tag/id) with the room ID and
 *      password.
 *
 * Exact alarms need SCHEDULE_EXACT_ALARM, which Android 12+ does not grant by
 * default. When it isn't granted we fall back to an inexact alarm and run
 * catchUp() on every incoming message and on app start, so the reveal still
 * lands even if the alarm drifted or was dropped. The web page unlocks on its
 * own timer regardless — the tray is an alert, not the source of truth.
 */
public final class LobbyNotif {

    private static final String TAG = "KMRLobby";
    private static final String PREFS = "kmr_lobby";
    private static final String PENDING_PREFIX = "pending_";

    private LobbyNotif() {}

    private static String notifTag(String tournamentId) {
        return "lobby_" + tournamentId;
    }

    private static int notifId(String tournamentId) {
        // Stable per tournament so the reveal replaces the countdown instead
        // of stacking a second notification next to it.
        return tournamentId.hashCode();
    }

    /** Entry point from KmrMessagingService: persist, show, arm the alarm. */
    static void onCountdown(Context ctx, Map<String, String> data) {
        String tournamentId = data.get("tournamentId");
        long startsAtMs = num(data.get("startsAtMs"));
        long revealAtMs = num(data.get("revealAtMs"));
        if (tournamentId == null || tournamentId.isEmpty() || startsAtMs <= 0 || revealAtMs <= 0) {
            Log.w(TAG, "countdown payload missing timing fields, ignoring");
            return;
        }
        String title = str(data, "title", "Lobby countdown");
        String body = str(data, "body", "");
        String roomId = str(data, "roomId", "");
        String roomPassword = str(data, "roomPassword", "");
        String tournamentTitle = str(data, "tournamentTitle", "");

        // The device clock may be wrong (it was ~6.5h off on a real phone):
        // the chronometer and the T-5 alarm are wall-clock based, so shift
        // both instants by the difference between the server clock and ours.
        long serverNowMs = num(data.get("serverNowMs"));
        long skew = serverNowMs > 0 ? System.currentTimeMillis() - serverNowMs : 0;
        if (skew != 0) Log.i(TAG, "clock skew " + skew + "ms, compensating");
        long whenStart = startsAtMs + skew;
        long whenReveal = revealAtMs + skew;

        // Persisted so the reveal can still happen if the alarm never fires
        // (exact alarms denied, reboot, process death).
        savePending(ctx, tournamentId, whenReveal, roomId, roomPassword, tournamentTitle);
        showCountdown(ctx, tournamentId, whenStart, title, body);
        armRevealAlarm(ctx, tournamentId, whenReveal, roomId, roomPassword, tournamentTitle);
    }

    /** Chronometer counting down to the tournament start, armed from T-20. */
    private static void showCountdown(Context ctx, String tournamentId, long startsAtMs, String title, String body) {
        PushPlugin.ensureChannel(ctx);
        String startLabel = new java.text.SimpleDateFormat("h:mm a", java.util.Locale.getDefault())
            .format(new java.util.Date(startsAtMs));
        Notification n = new NotificationCompat.Builder(ctx, PushPlugin.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(ctx, R.color.kmr_notification))
            .setContentTitle(title)
            .setContentText(body)
            // The chronometer is only one line in the collapsed view; the
            // start time is also written out so the alert is never "blank".
            .setSubText("Starts at " + startLabel)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openApp(ctx))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(startsAtMs)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .build();
        notify(ctx, tournamentId, n);
    }

    /** Reveal the credentials, replacing the countdown in place. */
    static void reveal(
        Context ctx,
        String tournamentId,
        String tournamentTitle,
        String roomId,
        String roomPassword
    ) {
        if (tournamentId == null || tournamentId.isEmpty()) return;
        PushPlugin.ensureChannel(ctx);
        String body = "Room ID: " + (roomId == null ? "" : roomId)
            + (roomPassword == null || roomPassword.isEmpty() ? "" : " · Password: " + roomPassword);
        String title = "Lobby open — "
            + (tournamentTitle == null || tournamentTitle.isEmpty() ? "join now" : tournamentTitle);
        Notification n = new NotificationCompat.Builder(ctx, PushPlugin.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(ctx, R.color.kmr_notification))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openApp(ctx))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setWhen(System.currentTimeMillis())
            .build();
        notify(ctx, tournamentId, n); // same tag/id as the countdown → swaps it out
        clearPending(ctx, tournamentId);
        cancelAlarm(ctx, tournamentId);
    }

    /** Alarm fired: reveal from the intent extras, falling back to prefs. */
    static void revealFromAlarm(Context ctx, Intent intent) {
        String tournamentId = intent.getStringExtra("tournamentId");
        if (tournamentId == null || tournamentId.isEmpty()) return;
        String title = intent.getStringExtra("tournamentTitle");
        String roomId = intent.getStringExtra("roomId");
        String roomPassword = intent.getStringExtra("roomPassword");
        if (roomId == null || roomId.isEmpty()) {
            JSONObject pending = readPending(ctx, tournamentId);
            if (pending != null) {
                roomId = pending.optString("roomId", "");
                roomPassword = pending.optString("roomPassword", "");
                title = pending.optString("tournamentTitle", title == null ? "" : title);
            }
        }
        reveal(ctx, tournamentId, title, roomId, roomPassword);
    }

    /**
     * Reveal every lobby whose T-5 already passed — the safety net for a
     * denied exact alarm or a device that was off at the trigger time.
     * Called on each incoming FCM message and on app start.
     */
    static void catchUp(Context ctx) {
        try {
            long now = System.currentTimeMillis();
            // getAll() returns a snapshot, so clearing inside reveal() is safe.
            for (Map.Entry<String, ?> e : prefs(ctx).getAll().entrySet()) {
                if (!e.getKey().startsWith(PENDING_PREFIX) || !(e.getValue() instanceof String)) continue;
                JSONObject o = new JSONObject((String) e.getValue());
                if (o.optLong("revealAtMs", Long.MAX_VALUE) <= now) {
                    reveal(
                        ctx,
                        e.getKey().substring(PENDING_PREFIX.length()),
                        o.optString("tournamentTitle"),
                        o.optString("roomId"),
                        o.optString("roomPassword")
                    );
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "catchUp failed", e);
        }
    }

    private static void armRevealAlarm(
        Context ctx,
        String tournamentId,
        long revealAtMs,
        String roomId,
        String roomPassword,
        String tournamentTitle
    ) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        Intent i = new Intent(ctx, LobbyRevealReceiver.class)
            .putExtra("tournamentId", tournamentId)
            .putExtra("tournamentTitle", tournamentTitle)
            .putExtra("roomId", roomId)
            .putExtra("roomPassword", roomPassword)
            .putExtra("revealAtMs", revealAtMs);
        // Extras are not part of PendingIntent identity — FLAG_UPDATE_CURRENT
        // refreshes them on re-publish (rotated credentials win).
        PendingIntent pi = PendingIntent.getBroadcast(
            ctx, notifId(tournamentId), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long at = Math.max(revealAtMs, System.currentTimeMillis() + 2_000);
        try {
            if (am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                // Exact alarms denied (the Android 12+ default): minutes of
                // drift are acceptable — catchUp() closes the gap later.
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException e) {
            Log.w(TAG, "exact alarm denied, using inexact", e);
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } catch (Exception ignored) {
                // catchUp() still covers this reveal.
            }
        }
    }

    private static void cancelAlarm(Context ctx, String tournamentId) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        // Intent identity ignores extras, so this matches the armed alarm.
        PendingIntent pi = PendingIntent.getBroadcast(
            ctx, notifId(tournamentId), new Intent(ctx, LobbyRevealReceiver.class),
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    private static void notify(Context ctx, String tournamentId, Notification n) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(notifTag(tournamentId), notifId(tournamentId), n);
    }

    private static PendingIntent openApp(Context ctx) {
        Intent intent = new Intent(ctx, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static void savePending(
        Context ctx, String tournamentId, long revealAtMs, String roomId, String roomPassword, String title
    ) {
        try {
            JSONObject o = new JSONObject()
                .put("revealAtMs", revealAtMs)
                .put("roomId", roomId)
                .put("roomPassword", roomPassword)
                .put("tournamentTitle", title);
            prefs(ctx).edit().putString(PENDING_PREFIX + tournamentId, o.toString()).apply();
        } catch (Exception e) {
            Log.w(TAG, "could not persist pending reveal", e);
        }
    }

    private static JSONObject readPending(Context ctx, String tournamentId) {
        try {
            String raw = prefs(ctx).getString(PENDING_PREFIX + tournamentId, null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static void clearPending(Context ctx, String tournamentId) {
        prefs(ctx).edit().remove(PENDING_PREFIX + tournamentId).apply();
    }

    private static String str(Map<String, String> data, String key, String fallback) {
        String v = data.get(key);
        return v == null || v.isEmpty() ? fallback : v;
    }

    private static long num(String v) {
        try {
            return v == null ? 0 : Long.parseLong(v);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
