# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ---- KMR eSports release rules ----

# Capacitor's JS bridge calls Java methods BY NAME from page JavaScript
# (MessageHandler, CapacitorHttp/Cookies) — renaming or stripping them would
# silently kill the native bridge in release builds.
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Readable stack traces for release crash reports.
-keepattributes SourceFile,LineNumberTable

# FCM resolves the messaging service BY NAME from the merged manifest — an R8
# rename or strip would kill background push with no error anywhere.
-keep class gg.kmr.esports.KmrMessagingService { *; }
