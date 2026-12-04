package gg.kmr.esports;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Fires at T-5: swap the countdown chronometer for the room ID and password.
 *
 * An explicit-broadcast manifest receiver (targeting our own component), so
 * it is exempt from the background implicit-broadcast ban and the system can
 * deliver it from Doze via setExactAndAllowWhileIdle. The work is a single
 * notification post — far inside the receiver time budget.
 */
public class LobbyRevealReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            LobbyNotif.revealFromAlarm(context, intent);
        } catch (Exception e) {
            Log.e("KMRLobby", "reveal alarm failed", e);
        }
    }
}
