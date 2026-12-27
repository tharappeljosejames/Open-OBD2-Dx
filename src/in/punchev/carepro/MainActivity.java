package in.punchev.carepro;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Full-screen WebView shell for Punch.ev Care Pro v6.1.0.
 * Serves bundled assets over virtual HTTPS origin (https://appassets.androidplatform.net/)
 * without AndroidX bloat. User-authenticated online mode (OFF by default, HTTPS-only,
 * allowBackup=false). Shares non-PII live telemetry with Android Auto via VehicleTelemetryState.
 */
public final class MainActivity extends Activity {

    public static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String ASSET_URL = "https://" + ASSET_HOST + "/";
    private static final String ALLOWED_GITHUB_PREFIX = "/tharappeljosejames/Open-OBD2-Dx";
    private static final Set<String> ALLOWED_EXTERNAL_HOSTS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
            "punchev-care-online-766034899684.asia-east1.run.app",
            "punchev-care-online-gjlnez5tnq-de.a.run.app"
    )));
    private static final Pattern SAFE_ASSET_PATH_RE = Pattern.compile("^[A-Za-z0-9/_.-]+$");
    private static final Pattern SAFE_MAILTO_RE = Pattern.compile(
            "^mailto:[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}(\\?[A-Za-z0-9=&%._~+\\-]*)?$",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern SAFE_PKCE_PARAM_RE = Pattern.compile("^[A-Za-z0-9_-]{16,128}$");
    private static final int REQ_FILE_CHOOSER = 5001;
    private static final int REQ_NOTIF_PERMS = 5402;
    private static final int APP_BG_DARK = 0xFF070B14;
    private static final int APP_BG_LIGHT = 0xFFF4F6FA;

    private FrameLayout root;
    private WebView webView;
    private WebView printWebView;
    private ObdBridge obdBridge;
    private ValueCallback<Uri[]> filePathCallback;
    private OnBackInvokedCallback backCallback;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile String pendingSpeakText = null;
    private volatile String pendingLaunchTarget = null;
    private volatile String pendingAuthCode = null;
    private volatile String pendingAuthState = null;
    private volatile String authIdToken = null;
    private volatile boolean pageLoaded = false;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        root = new FrameLayout(this);
        root.setBackgroundColor(APP_BG_DARK);

        // Clean edge-to-edge safe inset padding on Android 15 (targetSdk 35) and earlier
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets sys = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                v.setPadding(sys.left, sys.top, sys.right, sys.bottom);
            } else {
                applyLegacyInsets(v, insets);
            }
            return insets;
        });

        webView = new WebView(this);
        webView.setBackgroundColor(APP_BG_DARK);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        configureWebView();

        obdBridge = new ObdBridge(this, webView);
        ObdKeepAliveService.setDisconnectHandler(notifDisconnectHandler);
        webView.addJavascriptInterface(obdBridge, "AndroidObd");
        webView.addJavascriptInterface(new NativeBridge(), "AndroidBridge");

        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = this::handleBackAction;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback
            );
        }

        captureLaunchIntent(getIntent());
        webView.loadUrl(ASSET_URL);
        root.requestApplyInsets();
    }

    private final ObdKeepAliveService.DisconnectHandler notifDisconnectHandler = this::handleNotificationDisconnect;

    private void handleNotificationDisconnect() {
        ObdBridge bridge = obdBridge;
        if (bridge != null) {
            bridge.disconnectWithReason("Disconnected from notification");
        }
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__obdOnDisconnect && window.__obdOnDisconnect('Disconnected from notification');",
                        null
                );
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureLaunchIntent(intent);
        dispatchPendingLaunch();
    }

    private void captureLaunchIntent(Intent intent) {
        if (intent == null) return;
        String dataStr = intent.getDataString();
        if (dataStr != null && !dataStr.isEmpty()) {
            String[] authCb = parseAuthCallback(dataStr);
            if (authCb != null) {
                pendingAuthCode = authCb[0];
                pendingAuthState = authCb[1];
                return;
            }
        }
        if (intent.getBooleanExtra("extra_open_cockpit", false)) {
            pendingLaunchTarget = "cockpit";
        } else if (intent.getBooleanExtra("extra_start_demo", false)) {
            pendingLaunchTarget = "demo";
        } else {
            String tab = intent.getStringExtra("extra_open_tab");
            if (tab != null && !tab.trim().isEmpty()) {
                pendingLaunchTarget = tab.trim();
            }
        }
    }

    private void dispatchPendingLaunch() {
        if (!pageLoaded || webView == null) return;
        String authCode = pendingAuthCode;
        String authState = pendingAuthState;
        if (authCode != null && authState != null) {
            pendingAuthCode = null;
            pendingAuthState = null;
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.__onlineAuthCallback && window.__onlineAuthCallback('" + authCode + "','" + authState + "');",
                            null
                    );
                }
            });
        }
        String target = pendingLaunchTarget;
        if (target == null) return;
        pendingLaunchTarget = null;
        String safe = target.replaceAll("[^A-Za-z0-9_]", "");
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.__v54HandleLaunch && window.__v54HandleLaunch('" + safe + "');",
                        null
                );
            }
        });
    }

    @SuppressWarnings("deprecation")
    private static void applyLegacyInsets(View v, WindowInsets insets) {
        v.setPadding(
                insets.getSystemWindowInsetLeft(),
                insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),
                insets.getSystemWindowInsetBottom()
        );
    }

    @SuppressWarnings("deprecation")
    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setAllowFileAccessFromFileURLs(false);
        ws.setAllowUniversalAccessFromFileURLs(false);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setSupportZoom(false);
        ws.setTextZoom(100);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return null;
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if (!"https".equalsIgnoreCase(scheme) || !ASSET_HOST.equalsIgnoreCase(host)) {
                    return null;
                }
                int port = uri.getPort();
                if (port != -1 && port != 443) {
                    return makeErrorResponse(403, "Forbidden");
                }
                String safePath = resolveSafeAssetPath(uri.getEncodedPath());
                if (safePath == null) {
                    return makeErrorResponse(403, "Forbidden");
                }
                String mime = mimeForAssetPath(safePath);
                if (mime == null) {
                    return makeErrorResponse(404, "Not Found");
                }
                String enc = encodingForMime(mime);
                try {
                    InputStream stream = getAssets().open(safePath);
                    Map<String, String> headers = new HashMap<>();
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Cache-Control", "no-store");
                    return new WebResourceResponse(mime, enc, 200, "OK", headers, stream);
                } catch (IOException notFound) {
                    return makeErrorResponse(404, "Not Found");
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return true;
                Uri uri = request.getUrl();
                int port = uri.getPort();
                boolean sameOrigin = "https".equalsIgnoreCase(uri.getScheme())
                        && ASSET_HOST.equalsIgnoreCase(uri.getHost())
                        && (port == -1 || port == 443);
                return !sameOrigin;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageLoaded = true;
                dispatchPendingLaunch();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                if (isFinishing() || isDestroyed()) {
                    result.cancel();
                    return true;
                }
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Punch.ev Care Pro")
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                if (isFinishing() || isDestroyed()) {
                    result.cancel();
                    return true;
                }
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Confirm")
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setNegativeButton("Cancel", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                if (isFinishing() || isDestroyed()) {
                    result.cancel();
                    return true;
                }
                EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue == null ? "" : defaultValue);
                input.setSelection(input.getText().length());
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(message)
                        .setView(input)
                        .setPositiveButton("Save", (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton("Cancel", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.setType("*/*");
                    intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "application/octet-stream", "text/plain", "*/*"});
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Throwable t) {
                    Intent fallback = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    fallback.addCategory(Intent.CATEGORY_OPENABLE);
                    fallback.setType("*/*");
                    try {
                        startActivityForResult(fallback, REQ_FILE_CHOOSER);
                        return true;
                    } catch (Throwable t2) {
                        filePathCallback = null;
                        callback.onReceiveValue(null);
                        return false;
                    }
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == ObdBridge.REQ_BT_PERMS && obdBridge != null) {
            obdBridge.onPermissionsResult(grantResults);
        }
    }

    private void handleBackAction() {
        if (webView == null) {
            if (!isFinishing() && !isDestroyed()) finish();
            return;
        }
        webView.evaluateJavascript("window.__onNativeBack ? window.__onNativeBack() : false", value -> {
            if (!"true".equals(value) && !isFinishing() && !isDestroyed()) {
                finish();
            }
        });
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBackAction();
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            try { getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback); } catch (Throwable ignored) {}
        }
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (obdBridge != null) {
            obdBridge.shutdown();
            obdBridge = null;
        }
        authIdToken = null;
        pendingAuthCode = null;
        pendingAuthState = null;
        ObdKeepAliveService.clearDisconnectHandler(notifDisconnectHandler);
        try {
            if (ObdKeepAliveService.isRunning()) {
                Intent stopSvc = new Intent(this, ObdKeepAliveService.class);
                stopSvc.setAction(ObdKeepAliveService.ACTION_STOP);
                startService(stopSvc);
            }
        } catch (Throwable ignored) {}
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Throwable ignored) {}
            tts = null;
            ttsReady = false;
        }
        if (printWebView != null) {
            try { printWebView.destroy(); } catch (Throwable ignored) {}
            printWebView = null;
        }
        if (webView != null) {
            if (root != null) root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /** Utility bridge for Downloads saving, clipboard copy, print/PDF, and screen wake lock. */
    private final class NativeBridge {

        @JavascriptInterface
        public boolean saveFile(String filename, String mime, String content) {
            try {
                String safeName = sanitizeFilename(filename);
                String safeMime = (mime == null || mime.trim().isEmpty()) ? "application/octet-stream" : mime.trim();
                byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);

                if (Build.VERSION.SDK_INT >= 29) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/PunchEV");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            try { resolver.delete(uri, null, null); } catch (Throwable ignored) {}
                            return false;
                        }
                        out.write(bytes);
                    } catch (Throwable writeErr) {
                        try { resolver.delete(uri, null, null); } catch (Throwable ignored) {}
                        return false;
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return true;
                } else {
                    if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                        return false;
                    }
                    File dir = new File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "PunchEV"
                    );
                    if (!dir.exists() && !dir.mkdirs()) return false;
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                    return true;
                }
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("Punch.ev Health Report", text == null ? "" : text));
                    }
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void printPage(String jobName) {
            runOnUiThread(() -> {
                try {
                    if (webView == null || isFinishing() || isDestroyed()) return;
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) return;
                    String title = sanitizeFilename(jobName == null || jobName.trim().isEmpty() ? "PunchEV_Diagnostic_Summary" : jobName.trim());
                    PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(title);
                    pm.print(title, adapter, new PrintAttributes.Builder().build());
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void printHtml(String jobName, String htmlContent) {
            if (htmlContent == null || htmlContent.trim().isEmpty()) return;
            final String title = sanitizeFilename(jobName == null || jobName.trim().isEmpty() ? "PunchEV_Service_Pack" : jobName.trim());
            final String html = htmlContent;
            runOnUiThread(() -> {
                try {
                    if (isFinishing() || isDestroyed()) return;
                    if (printWebView != null) {
                        try { printWebView.destroy(); } catch (Throwable ignored) {}
                        printWebView = null;
                    }
                    WebView pv = new WebView(MainActivity.this);
                    WebSettings pws = pv.getSettings();
                    pws.setJavaScriptEnabled(false);
                    pws.setAllowFileAccess(false);
                    pws.setAllowContentAccess(false);
                    pv.setWebViewClient(new WebViewClient() {
                        @Override
                        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                            return true;
                        }

                        @Override
                        public void onPageFinished(WebView view, String url) {
                            try {
                                if (isFinishing() || isDestroyed()) return;
                                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                                if (pm != null) {
                                    PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(title);
                                    pm.print(title, adapter, new PrintAttributes.Builder().build());
                                }
                            } catch (Throwable ignored) {}
                        }
                    });
                    printWebView = pv;
                    pv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean on) {
            runOnUiThread(() -> {
                if (on) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void setTheme(boolean isLight) {
            runOnUiThread(() -> applySystemBarTheme(isLight));
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "6.1.0";
        }

        @JavascriptInterface
        public void speakAlert(String text) {
            if (text == null || text.trim().isEmpty()) return;
            final String msg = text.trim();
            runOnUiThread(() -> {
                try {
                    if (isFinishing() || isDestroyed()) return;
                    if (tts == null) {
                        pendingSpeakText = msg;
                        tts = new TextToSpeech(MainActivity.this, status -> {
                            TextToSpeech engine = tts;
                            if (status == TextToSpeech.SUCCESS && engine != null && !isFinishing() && !isDestroyed()) {
                                try { engine.setLanguage(Locale.getDefault()); } catch (Throwable ignored) {}
                                ttsReady = true;
                                String queued = pendingSpeakText;
                                pendingSpeakText = null;
                                if (queued != null && !queued.isEmpty()) {
                                    try { engine.speak(queued, TextToSpeech.QUEUE_FLUSH, null, "v54"); } catch (Throwable ignored) {}
                                }
                            }
                        });
                    } else if (ttsReady) {
                        tts.speak(msg, TextToSpeech.QUEUE_FLUSH, null, "v54");
                    } else {
                        pendingSpeakText = msg;
                    }
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public boolean setKeepAliveService(boolean enable) {
            if (enable && Build.VERSION.SDK_INT >= 34 && !ObdKeepAliveService.hasConnectedDevicePermission(MainActivity.this)) {
                runOnUiThread(() -> {
                    try {
                        requestPermissions(new String[]{
                                Manifest.permission.BLUETOOTH_CONNECT,
                                Manifest.permission.BLUETOOTH_SCAN
                        }, ObdBridge.REQ_BT_PERMS);
                    } catch (Throwable ignored) {}
                });
                return false;
            }
            runOnUiThread(() -> {
                try {
                    if (enable && Build.VERSION.SDK_INT >= 33
                            && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERMS);
                    }
                    Intent svc = new Intent(MainActivity.this, ObdKeepAliveService.class);
                    if (enable) {
                        svc.setAction(ObdKeepAliveService.ACTION_START);
                        startForegroundService(svc);
                    } else {
                        svc.setAction(ObdKeepAliveService.ACTION_STOP);
                        if (ObdKeepAliveService.isRunning()) {
                            startService(svc);
                        } else {
                            stopService(svc);
                        }
                    }
                } catch (Throwable ignored) {}
            });
            return true;
        }

        @JavascriptInterface
        public void updateLiveNotification(String text) {
            ObdKeepAliveService.updateIfRunning(MainActivity.this, null, text == null ? "" : text, null);
        }

        @JavascriptInterface
        public void updateLiveNotificationRich(String title, String shortText, String bigText) {
            ObdKeepAliveService.updateIfRunning(
                    MainActivity.this,
                    title == null ? "" : title,
                    shortText == null ? "" : shortText,
                    bigText == null ? "" : bigText
            );
        }

        @JavascriptInterface
        public void notifyChargeAlert(String title, String body) {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 33
                            && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERMS);
                    }
                    ObdKeepAliveService.postAlert(MainActivity.this, title, body);
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public boolean isKeepAliveRunning() {
            return ObdKeepAliveService.isRunning();
        }

        @JavascriptInterface
        public void updateCarTelemetry(String json) {
            VehicleTelemetryState.updateFromJson(json);
        }

        @JavascriptInterface
        public String getCarTelemetryJson() {
            return VehicleTelemetryState.getLatestJson();
        }

        @JavascriptInterface
        public boolean shareText(String title, String text) {
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                if (title != null && !title.trim().isEmpty()) {
                    send.putExtra(Intent.EXTRA_SUBJECT, title.trim());
                }
                send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                Intent chooser = Intent.createChooser(send, (title == null || title.trim().isEmpty()) ? "Share to AI App" : title.trim());
                runOnUiThread(() -> {
                    try { startActivity(chooser); } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openExternalUrl(String url) {
            try {
                if (!isAllowedExternalUrl(url)) return false;
                Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    try { startActivity(view); } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openAuthBrowser(String url) {
            try {
                if (url == null || !url.trim().toLowerCase(Locale.US).startsWith("https://")) return false;
                if (!isAllowedExternalUrl(url)) return false;
                final Uri parsed = Uri.parse(url.trim());
                runOnUiThread(() -> {
                    try {
                        Intent view = new Intent(Intent.ACTION_VIEW, parsed);
                        view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        Bundle ctExtras = new Bundle();
                        ctExtras.putBinder("android.support.customtabs.extra.SESSION", null);
                        view.putExtras(ctExtras);
                        startActivity(view);
                    } catch (Throwable ctErr) {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_VIEW, parsed);
                            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(fallback);
                        } catch (Throwable ignored) {}
                    }
                });
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public void setAuthToken(String token) {
            if (token == null) {
                authIdToken = null;
                return;
            }
            String clean = token.trim();
            if (clean.isEmpty() || clean.length() > 8192) {
                authIdToken = null;
                return;
            }
            authIdToken = clean;
        }

        @JavascriptInterface
        public String getAuthToken() {
            String tok = authIdToken;
            return tok == null ? "" : tok;
        }

        @JavascriptInterface
        public void clearAuthToken() {
            authIdToken = null;
        }

        private String sanitizeFilename(String raw) {
            String base = raw == null ? "PunchEV_Export.txt" : raw.replace("\\", "_").replace("/", "_");
            base = base.replace("..", "_").replaceAll("[^A-Za-z0-9._-]", "_");
            while (base.startsWith(".")) base = base.substring(1);
            if (base.isEmpty()) base = "PunchEV_Export.txt";
            return base.length() > 120 ? base.substring(0, 120) : base;
        }
    }

    /** Strict parser for punchev://auth/callback?code=...&state=... (rejects dupes/invalid params). */
    public static String[] parseAuthCallback(String uriStr) {
        if (uriStr == null) return null;
        String u = uriStr.trim();
        if (u.isEmpty() || u.length() > 1024) return null;
        for (int i = 0; i < u.length(); i++) {
            char ch = u.charAt(i);
            if (ch < 0x20 || ch == 0x7F) return null;
        }
        try {
            URI uri = new URI(u);
            if (!"punchev".equalsIgnoreCase(uri.getScheme())) return null;
            if (!"auth".equalsIgnoreCase(uri.getHost())) return null;
            if (!"/callback".equals(uri.getPath())) return null;
            if (uri.getPort() != -1 || uri.getRawUserInfo() != null) return null;
            String rawQuery = uri.getRawQuery();
            if (rawQuery == null || rawQuery.isEmpty()) return null;
            String code = null;
            String state = null;
            for (String part : rawQuery.split("&")) {
                int eq = part.indexOf('=');
                if (eq <= 0 || eq == part.length() - 1) continue;
                String k = URLDecoder.decode(part.substring(0, eq), "UTF-8");
                String v = URLDecoder.decode(part.substring(eq + 1), "UTF-8");
                if ("code".equals(k)) {
                    if (code != null) return null;
                    code = v;
                } else if ("state".equals(k)) {
                    if (state != null) return null;
                    state = v;
                }
            }
            if (code == null || state == null) return null;
            if (!SAFE_PKCE_PARAM_RE.matcher(code).matches() || !SAFE_PKCE_PARAM_RE.matcher(state).matches()) {
                return null;
            }
            return new String[]{code, state};
        } catch (Exception badUri) {
            return null;
        }
    }

    /** Exact pinned allowlist for external browser/email intents (no wildcards). */
    public static boolean isAllowedExternalUrl(String url) {
        if (url == null) return false;
        String u = url.trim();
        if (u.isEmpty() || u.length() > 4096) return false;
        for (int i = 0; i < u.length(); i++) {
            char ch = u.charAt(i);
            if (ch < 0x20 || ch == 0x7F) return false;
        }
        String lower = u.toLowerCase(Locale.US);
        if (lower.startsWith("mailto:")) {
            if (u.contains(";")) return false;
            return SAFE_MAILTO_RE.matcher(u).matches();
        }
        if (!lower.startsWith("https://")) return false;
        try {
            URI uri = new URI(u);
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (uri.getRawUserInfo() != null) return false;
            int port = uri.getPort();
            if (port != -1 && port != 443) return false;
            String host = uri.getHost();
            if (host == null) return false;
            String hostLower = host.toLowerCase(Locale.US);
            if (ALLOWED_EXTERNAL_HOSTS.contains(hostLower)) {
                return true;
            }
            if ("github.com".equals(hostLower)) {
                String rawPath = uri.getRawPath();
                if (rawPath == null) return false;
                if (rawPath.contains("\\") || rawPath.contains("..") || rawPath.toLowerCase(Locale.US).contains("%2e")) {
                    return false;
                }
                return rawPath.equals(ALLOWED_GITHUB_PREFIX)
                        || rawPath.startsWith(ALLOWED_GITHUB_PREFIX + "/");
            }
            return false;
        } catch (Exception badUri) {
            return false;
        }
    }

    /** Strict path-traversal guard mapping virtual HTTPS request paths into assets/. */
    public static String resolveSafeAssetPath(String rawEncodedPath) {
        if (rawEncodedPath == null || rawEncodedPath.isEmpty()) return "index.html";
        if (rawEncodedPath.indexOf('\0') >= 0) return null;
        String lowerEnc = rawEncodedPath.toLowerCase(Locale.US);
        if (lowerEnc.contains("%00") || lowerEnc.contains("%5c") || lowerEnc.contains("%2e")) {
            return null;
        }
        String decoded;
        try {
            decoded = URLDecoder.decode(rawEncodedPath, "UTF-8");
        } catch (Exception e) {
            return null;
        }
        if (decoded.indexOf('\0') >= 0 || decoded.indexOf('\\') >= 0) return null;
        String p = decoded;
        while (p.startsWith("/")) p = p.substring(1);
        if (p.isEmpty()) return "index.html";
        if (p.contains("//") || p.startsWith(".") || p.endsWith("/")) return null;
        if (!SAFE_ASSET_PATH_RE.matcher(p).matches()) return null;
        for (String seg : p.split("/")) {
            if (seg.isEmpty() || ".".equals(seg) || "..".equals(seg)) return null;
        }
        return p;
    }

    public static String mimeForAssetPath(String safePath) {
        if (safePath == null) return null;
        String lower = safePath.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".txt")) return "text/plain";
        return null;
    }

    private static String encodingForMime(String mime) {
        if (mime == null) return null;
        if (mime.startsWith("text/") || "application/javascript".equals(mime)
                || "application/json".equals(mime) || "image/svg+xml".equals(mime)) {
            return "UTF-8";
        }
        return null;
    }

    private static WebResourceResponse makeErrorResponse(int code, String reason) {
        byte[] body = reason.getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse("text/plain", "UTF-8", code, reason,
                Collections.singletonMap("X-Content-Type-Options", "nosniff"),
                new ByteArrayInputStream(body));
    }

    private void applySystemBarTheme(boolean isLight) {
        int bg = isLight ? APP_BG_LIGHT : APP_BG_DARK;
        if (root != null) root.setBackgroundColor(bg);
        if (webView != null) webView.setBackgroundColor(bg);
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                int mask = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                ctrl.setSystemBarsAppearance(isLight ? mask : 0, mask);
            }
            if (Build.VERSION.SDK_INT < 35) {
                applyLegacyBarColors(bg);
            }
        } else {
            applyLegacyBarColors(bg);
            applyLegacyLightFlags(isLight);
        }
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyBarColors(int bg) {
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
    }

    @SuppressWarnings("deprecation")
    private void applyLegacyLightFlags(boolean isLight) {
        View decor = getWindow().getDecorView();
        int flags = decor.getSystemUiVisibility();
        int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= 27) {
            mask |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(isLight ? (flags | mask) : (flags & ~mask));
    }
}
