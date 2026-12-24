package in.punchev.carepro;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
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
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Full-screen offline WebView shell for Punch.ev Care Pro v5.2.0.
 * Zero INTERNET permission & allowBackup=false; only local assets are loaded.
 * Shares non-PII live telemetry with Android Auto via VehicleTelemetryState.
 */
public final class MainActivity extends Activity {

    private static final String ASSET_URL = "file:///android_asset/index.html";
    private static final int REQ_FILE_CHOOSER = 5001;
    private static final int APP_BG_DARK = Color.parseColor("#070B14");
    private static final int APP_BG_LIGHT = Color.parseColor("#F4F6FA");

    private FrameLayout root;
    private WebView webView;
    private ObdBridge obdBridge;
    private ValueCallback<Uri[]> filePathCallback;
    private OnBackInvokedCallback backCallback;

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
        webView.addJavascriptInterface(obdBridge, "AndroidObd");
        webView.addJavascriptInterface(new NativeBridge(), "AndroidBridge");

        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = this::handleBackAction;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback
            );
        }

        webView.loadUrl(ASSET_URL);
        root.requestApplyInsets();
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
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return uri == null || !uri.toString().startsWith("file:///android_asset/");
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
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
            finish();
            return;
        }
        webView.evaluateJavascript("window.__onNativeBack ? window.__onNativeBack() : false", value -> {
            if (!"true".equals(value)) {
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
                String safeMime = (mime == null || mime.trim().isEmpty()) ? "application/octet-stream" : mime;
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
                        if (out == null) return false;
                        out.write(bytes);
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return true;
                } else {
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
                    if (webView == null) return;
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm == null) return;
                    String title = (jobName == null || jobName.trim().isEmpty()) ? "PunchEV_Health_Report" : jobName;
                    PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(title);
                    pm.print(title, adapter, new PrintAttributes.Builder().build());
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
            return "5.3.0";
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
                if (url == null) return false;
                String u = url.trim();
                boolean ok = u.startsWith("mailto:")
                        || u.startsWith("https://github.com/tharappeljosejames/punchev-care-pro/")
                        || u.startsWith("https://github.com/tharappeljosejames/punchev-care-pro-ai/");
                if (!ok) return false;
                Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(u));
                view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(() -> {
                    try { startActivity(view); } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        private String sanitizeFilename(String raw) {
            String base = raw == null ? "PunchEV_Export.txt" : raw.replace("\\", "_").replace("/", "_");
            base = base.replace("..", "_").replaceAll("[^A-Za-z0-9._-]", "_");
            if (base.isEmpty() || base.equals(".")) base = "PunchEV_Export.txt";
            return base.length() > 120 ? base.substring(0, 120) : base;
        }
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
