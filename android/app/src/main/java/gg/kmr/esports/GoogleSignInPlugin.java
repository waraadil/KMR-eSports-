package gg.kmr.esports;

import android.app.Activity;
import android.content.Intent;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes;
import com.google.android.gms.common.api.ApiException;

/**
 * Native Google Sign-In for the KMR shell.
 *
 * Shows the phone's own account picker (Google Play services) instead of
 * bouncing the user through a browser. Resolves with a Google ID token that
 * the web backend verifies against Google's JWKS (/api/auth/google/token).
 */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    private static final String TAG = "KMRGoogle";

    @PluginMethod
    public void signIn(PluginCall call) {
        String serverClientId = call.getString("serverClientId");
        Log.d(TAG, "signIn called, serverClientId="
            + (serverClientId == null ? "null" : (serverClientId.isEmpty() ? "empty" : "set")));
        if (serverClientId == null || serverClientId.isEmpty()) {
            call.reject("serverClientId is required");
            return;
        }

        GoogleSignInOptions options = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(serverClientId)
            .requestEmail()
            .build();
        GoogleSignInClient client = GoogleSignIn.getClient(getContext(), options);

        startActivityForResult(call, client.getSignInIntent(), "signInResult");
    }

    @ActivityCallback
    private void signInResult(PluginCall call, ActivityResult result) {
        int code = result.getResultCode();
        boolean hasData = result.getData() != null;
        Log.d(TAG, "activity result: resultCode=" + code + " hasData=" + hasData
            + " (OK=" + Activity.RESULT_OK + ")");
        if (call == null) {
            Log.w(TAG, "activity result arrived but the saved PluginCall is gone");
            return;
        }
        // A result without an intent means the system truly aborted; otherwise
        // parse the intent — Google carries the real status code inside it even
        // when the activity reports RESULT_CANCELED (e.g. a package + SHA-1
        // that matches no registered OAuth client surfaces here as 12501).
        if (!hasData) {
            call.reject("Sign-in was cut short by the system (result=" + code + ", data=false)", "CANCELLED");
            return;
        }
        try {
            GoogleSignInAccount account =
                GoogleSignIn.getSignedInAccountFromIntent(result.getData()).getResult(ApiException.class);
            if (account == null) {
                call.reject("Google returned no account (result=" + code + ")", "CANCELLED");
                return;
            }
            String idToken = account.getIdToken();
            Log.d(TAG, "account resolved: email=" + account.getEmail() + " tokenLen="
                + (idToken == null ? -1 : idToken.length()) + " resultCode=" + code);
            if (idToken == null) {
                call.reject("Google did not return an ID token");
                return;
            }
            JSObject out = new JSObject();
            out.put("idToken", idToken);
            call.resolve(out);
        } catch (ApiException e) {
            Log.w(TAG, "ApiException status=" + e.getStatusCode() + " message=" + e.getMessage());
            if (e.getStatusCode() == GoogleSignInStatusCodes.SIGN_IN_CANCELLED) {
                call.reject("Sign-in was cut short by Google (status12501 — usually means this app's package + SHA-1 is not registered as an OAuth client)", "CANCELLED");
            } else if (e.getStatusCode() == GoogleSignInStatusCodes.SIGN_IN_FAILED) {
                call.reject("Google sign-in failed (status12500 — Google rejected the sign-in configuration)", "CANCELLED");
            } else {
                call.reject("Google sign-in failed (" + e.getStatusCode() + ")");
            }
        } catch (Exception e) {
            Log.e(TAG, "unexpected failure", e);
            call.reject("Google sign-in failed: " + e.getMessage());
        }
    }
}
