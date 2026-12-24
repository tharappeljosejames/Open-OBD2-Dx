package in.punchev.carepro;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothSocket;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native Classic Bluetooth (SPP RFCOMM) and Bluetooth Low Energy (GATT UART)
 * bridge for Punch.ev Care Pro v5.4.2 WebView.
 *
 * Enforces the same strict read-only OBD2 command allowlist as the JavaScript
 * transport layer (defense in depth), plus native idle ATRV heartbeat,
 * bounded PARTIAL_WAKE_LOCK, and BLE CONNECTION_PRIORITY_HIGH to prevent drops.
 */
public final class ObdBridge {

    public static final int REQ_BT_PERMS = 4001;
    private static final long KEEPALIVE_IDLE_MS = 15000L;
    private static final long KEEPALIVE_CHECK_SEC = 5L;
    private static final long WAKELOCK_TIMEOUT_MS = 60L * 60L * 1000L; // 60 min max safety bound
    private static final int MAX_RX_BUF_CHARS = 65536;
    private static final long BLE_SCAN_THROTTLE_MS = 400L;
    private static final int BLE_SCAN_MAX_DEVICES = 120;

    private static final UUID SPP_UUID =
            UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private static final UUID CCCD_UUID =
            UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private static final String[][] BLE_PROFILES = new String[][]{
            {"vLinker MC-IOS (18F0)", "000018f0-0000-1000-8000-00805f9b34fb", "00002af1-0000-1000-8000-00805f9b34fb", "00002af0-0000-1000-8000-00805f9b34fb"},
            {"vLinker / ELM (E781)", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "bef8d6c9-36e1-4688-b7f5-ea07361b26a8", "bef8d6c9-36e1-4688-b7f5-ea07361b26a8"},
            {"Generic ELM (FFF0)", "0000fff0-0000-1000-8000-00805f9b34fb", "0000fff2-0000-1000-8000-00805f9b34fb", "0000fff1-0000-1000-8000-00805f9b34fb"},
            {"Generic ELM (FFE0)", "0000ffe0-0000-1000-8000-00805f9b34fb", "0000ffe1-0000-1000-8000-00805f9b34fb", "0000ffe1-0000-1000-8000-00805f9b34fb"}
    };

    private static final Set<String> ALWAYS_BLOCKED_SIDS = new HashSet<>(Arrays.asList(
            "2E", "11", "28", "34", "35", "36", "37", "27", "04"
    ));
    private static final Set<String> READONLY_BLOCKED_SIDS = new HashSet<>(Arrays.asList(
            "2E", "11", "28", "34", "35", "36", "37", "2F", "31", "14", "27", "04"
    ));
    private static final Set<String> BLOCKED_CMDS = new HashSet<>(Arrays.asList(
            "22349A", "223436", "22125B", "22354B", "223590",
            "227283", "224222", "224428", "225246", "22722D"
    ));
    private static final Set<String> DANGEROUS_RIDS = new HashSet<>(Arrays.asList(
            "2002", "FF00", "200A"
    ));
    private static final Pattern CTRL_PATTERN = Pattern.compile("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F\\r\\n]");
    private static final Pattern AT_PATTERN = Pattern.compile("^(AT|ST)[A-Z0-9]+$");
    private static final Pattern HEX_PATTERN = Pattern.compile("^[0-9A-F]{2,64}$");
    private static final Pattern UDS_SAFE_PATTERN = Pattern.compile(
            "^(10(01|03)|3E(00|80)|22[0-9A-F]{4}1?|1902[0-9A-F]{2}|1904[0-9A-F]{6}(01|FF))$"
    );
    private static final Pattern OBD_NAME_PATTERN = Pattern.compile(
            "(vlinker|vgate|obd|elm|v-?link|ios-vlink|android-vlink|carista|tonwon)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ATRV_VOLT_PATTERN = Pattern.compile(
            "(?:^|[^0-9A-Za-z.])(\\d{1,2}(?:\\.\\d{1,2})?)\\s*[Vv]\\b"
    );
    private static final Pattern ATRV_PLAIN_PATTERN = Pattern.compile(
            "^\\s*(\\d{1,2}(?:\\.\\d{1,2})?)\\s*$"
    );

    private final Activity activity;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioExec = Executors.newSingleThreadExecutor();
    private final ExecutorService connExec = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService keepAliveExec = Executors.newSingleThreadScheduledExecutor();
    private final ConcurrentHashMap<String, Long> bleScanLastEmitMs = new ConcurrentHashMap<>();
    private PowerManager.WakeLock wakeLock;

    private BluetoothAdapter adapter;
    private volatile BluetoothLeScanner leScanner;
    private volatile ScanCallback scanCallback;
    private volatile Runnable stopScanRunnable;

    private final AtomicLong connEpoch = new AtomicLong(0);
    private volatile long lastIoAtMs = 0;
    private volatile boolean isBleMode = false;
    private volatile boolean isConnected = false;
    private volatile boolean expertMode = false;
    private volatile String lastAddr = "";
    private volatile String lastName = "";

    // Classic BT state
    private volatile BluetoothSocket classicSocket;
    private volatile InputStream classicIn;
    private volatile OutputStream classicOut;

    // BLE state
    private volatile BluetoothGatt gatt;
    private volatile BluetoothGattCharacteristic bleTx;
    private volatile BluetoothGattCharacteristic bleRx;
    private volatile int bleWriteChunk = 20;
    private final Object bleWaitLock = new Object();
    private final StringBuilder bleBuf = new StringBuilder();
    private volatile boolean bleWritePending = false;
    private volatile int bleWriteStatus = BluetoothGatt.GATT_SUCCESS;
    private volatile boolean bleWaitingPrompt = false;
    private volatile boolean bleConnecting = false;
    private volatile long bleConnectEpoch = 0;
    private volatile String bleDeviceName = "BLE OBD2";

    public ObdBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        BluetoothManager bm = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
        if (bm != null) {
            this.adapter = bm.getAdapter();
        }
        try {
            PowerManager pm = (PowerManager) activity.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PunchEV:BtKeepAlive");
                wakeLock.setReferenceCounted(false);
            }
        } catch (Throwable ignored) {}
        keepAliveExec.scheduleWithFixedDelay(this::maybeSendKeepAlive, KEEPALIVE_CHECK_SEC, KEEPALIVE_CHECK_SEC, TimeUnit.SECONDS);
    }

    /** Strict ATRV parser rejecting hex/NRC noise (e.g. "7F 22 31", "NO DATA", "00"). Returns NaN if invalid. */
    public static double parseAtrvVoltage(String raw) {
        if (raw == null) return Double.NaN;
        String clean = raw.replace("\r", "\n").replaceAll("(?i)\\bATRV\\b", "").trim();
        if (clean.isEmpty()) return Double.NaN;
        Matcher mv = ATRV_VOLT_PATTERN.matcher(clean);
        while (mv.find()) {
            try {
                double v = Double.parseDouble(mv.group(1));
                if (v >= 6.0 && v <= 18.0) return v;
            } catch (NumberFormatException ignored) {}
        }
        for (String ln : clean.split("\\n+")) {
            Matcher mp = ATRV_PLAIN_PATTERN.matcher(ln);
            if (mp.matches()) {
                try {
                    double v = Double.parseDouble(mp.group(1));
                    if (v >= 6.0 && v <= 18.0) return v;
                } catch (NumberFormatException ignored) {}
            }
        }
        return Double.NaN;
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(WAKELOCK_TIMEOUT_MS);
            }
        } catch (Throwable ignored) {}
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Throwable ignored) {}
    }

    private void markConnected(String name, String addr, boolean ble) {
        isConnected = true;
        isBleMode = ble;
        lastIoAtMs = System.currentTimeMillis();
        if (name != null) lastName = name;
        if (addr != null) lastAddr = addr;
        acquireWakeLock();
    }

    private void maybeSendKeepAlive() {
        if (!isConnected) return;
        final long myEpoch = connEpoch.get();
        if (System.currentTimeMillis() - lastIoAtMs < KEEPALIVE_IDLE_MS) return;
        try {
            ioExec.execute(() -> {
                if (myEpoch != connEpoch.get() || !isConnected) return;
                if (System.currentTimeMillis() - lastIoAtMs < KEEPALIVE_IDLE_MS) return;
                String safeCmd = assertSafeCommand("ATRV", false);
                if (isBleMode) {
                    sendBleCmdInternal("__KA__", safeCmd, 1500, myEpoch, true);
                } else {
                    sendClassicCmdInternal("__KA__", safeCmd, 1500, myEpoch, true);
                }
            });
        } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public boolean isNativeConnected() {
        return isConnected;
    }

    @JavascriptInterface
    public String getLastDeviceJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("mode", isBleMode ? "ble" : "classic");
            o.put("address", lastAddr == null ? "" : lastAddr);
            o.put("name", lastName == null ? "" : lastName);
            return o.toString();
        } catch (Throwable t) {
            return "{}";
        }
    }

    @JavascriptInterface
    public void setExpertMode(boolean enabled) {
        this.expertMode = enabled;
    }

    @JavascriptInterface
    public boolean isExpertMode() {
        return this.expertMode;
    }

    /** Strict read-only default overload. */
    public static String assertSafeCommand(String rawCmd) {
        return assertSafeCommand(rawCmd, false);
    }

    /**
     * Exact mirror of JS assertSafeCommand (defense in depth).
     * Even when expert=true, bootloader flashing (34-37), ECU reset (11),
     * WriteData (2E), CommControl (28), SecurityAccess (27), gun lock (3436),
     * secret keys, and dangerous 0x31 routines (4Fxx/2002/FF00/200A) remain
     * permanently blocked.
     */
    public static String assertSafeCommand(String rawCmd, boolean expert) {
        String raw = rawCmd == null ? "" : rawCmd;
        if (CTRL_PATTERN.matcher(raw).find()) {
            throw new SecurityException("SAFETY BLOCK: Control characters or embedded newlines are not allowed.");
        }
        String c = raw.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        if (c.isEmpty()) return "";
        if (c.startsWith("AT") || c.startsWith("ST")) {
            if (!AT_PATTERN.matcher(c).matches() || c.length() > 24) {
                throw new SecurityException("SAFETY BLOCK: Malformed adapter command (" + c + ").");
            }
            return c;
        }
        if (c.length() < 2) {
            throw new SecurityException("SAFETY BLOCK: Truncated command (" + c + ").");
        }
        String sid = c.substring(0, 2);
        if (ALWAYS_BLOCKED_SIDS.contains(sid)) {
            throw new SecurityException("SAFETY BLOCK: Service 0x" + sid + " is permanently blocked for vehicle safety.");
        }
        if ("22".equals(sid) && c.length() >= 6 && BLOCKED_CMDS.contains(c.substring(0, 6))) {
            throw new SecurityException("SAFETY BLOCK: Unsafe/secret/stalling register " + c + " blocked.");
        }
        if (!expert) {
            if (READONLY_BLOCKED_SIDS.contains(sid)) {
                throw new SecurityException("SAFETY BLOCK: Service 0x" + sid + " requires Expert Mode (currently Read-Only Locked).");
            }
            if (!UDS_SAFE_PATTERN.matcher(c).matches()) {
                throw new SecurityException("SAFETY BLOCK: Only read-only 0x22, 0x19 02/04 DTC reads, 1001/1003, and 3E00/3E80 permitted (" + c + ").");
            }
            return c;
        }
        // Expert Mode checks (still blocks HV gun lock, bootloader/flashing routines & non-hex payloads)
        if (!HEX_PATTERN.matcher(c).matches() || (c.length() % 2 != 0 && !c.matches("^22[0-9A-F]{4}1$"))) {
            throw new SecurityException("SAFETY BLOCK: Malformed hex diagnostic command (" + c + ").");
        }
        if ("2F".equals(sid) && c.length() >= 6 && "3436".equals(c.substring(2, 6))) {
            throw new SecurityException("SAFETY BLOCK: HV Charging Gun Lock (2F 3436) is permanently blocked.");
        }
        if ("31".equals(sid) && c.length() >= 8) {
            String rid = c.substring(4, 8);
            if (rid.startsWith("4F") || DANGEROUS_RIDS.contains(rid)) {
                throw new SecurityException("SAFETY BLOCK: Dangerous RoutineControl 0x31 " + rid + " is permanently blocked.");
            }
        }
        return c;
    }

    @JavascriptInterface
    public boolean hasBtPermissions() {
        if (Build.VERSION.SDK_INT >= 31) {
            return activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                    && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
        }
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestBtPermissions() {
        mainHandler.post(() -> {
            if (hasBtPermissions()) {
                evalJs("window.__obdOnPermResult && window.__obdOnPermResult(true, '');");
                return;
            }
            if (Build.VERSION.SDK_INT >= 31) {
                activity.requestPermissions(new String[]{
                        Manifest.permission.BLUETOOTH_CONNECT,
                        Manifest.permission.BLUETOOTH_SCAN
                }, REQ_BT_PERMS);
            } else {
                activity.requestPermissions(new String[]{
                        Manifest.permission.ACCESS_FINE_LOCATION
                }, REQ_BT_PERMS);
            }
        });
    }

    public void onPermissionsResult(int[] grantResults) {
        boolean allGranted = grantResults != null && grantResults.length > 0;
        if (allGranted) {
            for (int r : grantResults) {
                if (r != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
        }
        String msg = allGranted ? "" : "Permission denied. Enable Nearby Devices (or Location on Android 8-11) in App Settings.";
        evalJs("window.__obdOnPermResult && window.__obdOnPermResult(" + allGranted + ", " + JSONObject.quote(msg) + ");");
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String listPairedClassicBt() {
        try {
            if (!hasBtPermissions()) {
                return "{\"error\":\"Bluetooth permission not granted.\"}";
            }
            if (adapter == null) {
                return "{\"error\":\"This device does not support Bluetooth.\"}";
            }
            if (!adapter.isEnabled()) {
                return "{\"error\":\"Bluetooth is turned OFF. Turn on Bluetooth in Android Settings and try again.\"}";
            }
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            JSONArray arr = new JSONArray();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    String name = d.getName();
                    if (name == null || name.trim().isEmpty()) name = "Bluetooth Device";
                    JSONObject o = new JSONObject();
                    o.put("name", name);
                    o.put("address", d.getAddress());
                    o.put("isObd", OBD_NAME_PATTERN.matcher(name).find());
                    arr.put(o);
                }
            }
            return arr.toString();
        } catch (Throwable t) {
            return "{\"error\":" + JSONObject.quote("Could not list paired devices: " + t.getMessage()) + "}";
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public String startBleScan() {
        try {
            if (!hasBtPermissions()) return "Bluetooth permission not granted.";
            if (adapter == null) return "This device does not support Bluetooth.";
            if (!adapter.isEnabled()) return "Bluetooth is turned OFF. Enable Bluetooth and tap Rescan.";
            stopBleScan();
            bleScanLastEmitMs.clear();
            leScanner = adapter.getBluetoothLeScanner();
            if (leScanner == null) return "BLE scanner unavailable on this device.";
            scanCallback = new ScanCallback() {
                @Override
                public void onScanResult(int callbackType, ScanResult result) {
                    if (result == null || result.getDevice() == null) return;
                    try {
                        BluetoothDevice d = result.getDevice();
                        String addr = d.getAddress();
                        if (addr == null || addr.isEmpty()) return;
                        long now = System.currentTimeMillis();
                        Long prev = bleScanLastEmitMs.get(addr);
                        if (prev != null && now - prev < BLE_SCAN_THROTTLE_MS) return;
                        if (prev == null && bleScanLastEmitMs.size() >= BLE_SCAN_MAX_DEVICES) return;
                        bleScanLastEmitMs.put(addr, now);
                        String name = d.getName();
                        if ((name == null || name.isEmpty()) && result.getScanRecord() != null) {
                            name = result.getScanRecord().getDeviceName();
                        }
                        if (name == null || name.trim().isEmpty()) name = "BLE Device";
                        JSONObject o = new JSONObject();
                        o.put("name", name);
                        o.put("address", addr);
                        o.put("rssi", result.getRssi());
                        o.put("isObd", OBD_NAME_PATTERN.matcher(name).find());
                        evalJs("window.__obdOnBleDevice && window.__obdOnBleDevice(" + o.toString() + ");");
                    } catch (Throwable ignored) {}
                }

                @Override
                public void onScanFailed(int errorCode) {
                    stopBleScan();
                }
            };
            ScanSettings settings = new ScanSettings.Builder()
                    .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                    .build();
            leScanner.startScan(null, settings, scanCallback);
            stopScanRunnable = this::stopBleScan;
            mainHandler.postDelayed(stopScanRunnable, 20000L);
            return "OK";
        } catch (Throwable t) {
            return "Could not start BLE scan: " + t.getMessage();
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public synchronized void stopBleScan() {
        Runnable r = stopScanRunnable;
        stopScanRunnable = null;
        if (r != null) {
            mainHandler.removeCallbacks(r);
        }
        BluetoothLeScanner scanner = leScanner;
        ScanCallback cb = scanCallback;
        scanCallback = null;
        try {
            if (scanner != null && cb != null && hasBtPermissions()) {
                scanner.stopScan(cb);
            }
        } catch (Throwable ignored) {}
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void connectClassicBt(String address) {
        stopBleScan();
        disconnectInternal(false);
        final long myEpoch = connEpoch.incrementAndGet();
        final String normAddr = address == null ? "" : address.trim().toUpperCase(Locale.ROOT);
        connExec.execute(() -> {
            BluetoothSocket sock = null;
            try {
                if (!hasBtPermissions()) throw new SecurityException("Bluetooth permission required.");
                if (adapter == null || !adapter.isEnabled()) throw new IOException("Bluetooth is turned OFF.");
                if (!BluetoothAdapter.checkBluetoothAddress(normAddr)) {
                    throw new IllegalArgumentException("Invalid Bluetooth address.");
                }
                BluetoothDevice dev = adapter.getRemoteDevice(normAddr);
                String name = dev.getName();
                if (name == null || name.trim().isEmpty()) name = "Classic BT OBD2";
                try { adapter.cancelDiscovery(); } catch (Throwable ignored) {}

                // Try secure SPP, then insecure SPP, then direct RFCOMM channel 1 fallback
                Exception lastErr = null;
                try {
                    sock = dev.createRfcommSocketToServiceRecord(SPP_UUID);
                    sock.connect();
                } catch (Exception e1) {
                    lastErr = e1;
                    closeQuietly(sock);
                    sock = null;
                    try {
                        sock = dev.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                        sock.connect();
                    } catch (Exception e2) {
                        lastErr = e2;
                        closeQuietly(sock);
                        sock = null;
                        try {
                            Method m = dev.getClass().getMethod("createRfcommSocket", int.class);
                            sock = (BluetoothSocket) m.invoke(dev, 1);
                            if (sock != null) sock.connect();
                        } catch (Exception e3) {
                            lastErr = e3;
                            closeQuietly(sock);
                            sock = null;
                        }
                    }
                }
                if (sock == null || !sock.isConnected()) {
                    throw new IOException("Could not open RFCOMM socket" + (lastErr != null ? ": " + lastErr.getMessage() : ""));
                }
                if (myEpoch != connEpoch.get()) {
                    closeQuietly(sock);
                    return;
                }
                classicSocket = sock;
                classicIn = sock.getInputStream();
                classicOut = sock.getOutputStream();
                markConnected(name, normAddr, false);
                emitConnectResult(true, name, "");
            } catch (Throwable t) {
                closeQuietly(sock);
                if (myEpoch == connEpoch.get()) {
                    emitConnectResult(false, "", t.getMessage() != null ? t.getMessage() : "Classic BT connect failed");
                }
            }
        });
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    public void connectBle(String address) {
        stopBleScan();
        disconnectInternal(false);
        final long myEpoch = connEpoch.incrementAndGet();
        final String normAddr = address == null ? "" : address.trim().toUpperCase(Locale.ROOT);
        bleConnectEpoch = myEpoch;
        bleConnecting = true;
        connExec.execute(() -> {
            try {
                if (!hasBtPermissions()) throw new SecurityException("Bluetooth permission required.");
                if (adapter == null || !adapter.isEnabled()) throw new IOException("Bluetooth is turned OFF.");
                if (!BluetoothAdapter.checkBluetoothAddress(normAddr)) {
                    throw new IllegalArgumentException("Invalid Bluetooth address.");
                }
                BluetoothDevice dev = adapter.getRemoteDevice(normAddr);
                String name = dev.getName();
                bleDeviceName = (name == null || name.trim().isEmpty()) ? "BLE OBD2" : name;
                lastAddr = normAddr;
                lastName = bleDeviceName;
                isBleMode = true;
                bleTx = null;
                bleRx = null;
                bleWriteChunk = 20;
                synchronized (bleWaitLock) {
                    bleBuf.setLength(0);
                    bleWritePending = false;
                    bleWaitingPrompt = false;
                }
                BluetoothGattCallback cb = new BleGattCb(myEpoch);
                BluetoothGatt g = dev.connectGatt(activity, false, cb, BluetoothDevice.TRANSPORT_LE);
                if (g == null) throw new IOException("connectGatt returned null");
                if (myEpoch != connEpoch.get()) {
                    try { g.close(); } catch (Throwable ignored) {}
                    return;
                }
                gatt = g;
            } catch (Throwable t) {
                if (myEpoch == connEpoch.get()) {
                    bleConnecting = false;
                    emitConnectResult(false, "", t.getMessage() != null ? t.getMessage() : "BLE connect failed");
                }
            }
        });
    }

    @JavascriptInterface
    public void sendCmd(String reqId, String rawCmd, int timeoutMs) {
        final int safeTimeout = Math.max(250, Math.min(12000, timeoutMs));
        final String cmd;
        try {
            cmd = assertSafeCommand(rawCmd, expertMode);
        } catch (SecurityException se) {
            emitResp(reqId, "", false, se.getMessage());
            return;
        }
        final long myEpoch = connEpoch.get();
        ioExec.execute(() -> {
            if (myEpoch != connEpoch.get() || !isConnected) {
                emitResp(reqId, "", false, "Bluetooth adapter disconnected");
                return;
            }
            if (isBleMode) {
                sendBleCmdInternal(reqId, cmd, safeTimeout, myEpoch, false);
            } else {
                sendClassicCmdInternal(reqId, cmd, safeTimeout, myEpoch, false);
            }
        });
    }

    private void sendClassicCmdInternal(String reqId, String cmd, int timeoutMs, long myEpoch, boolean isKeepAlive) {
        try {
            InputStream in = classicIn;
            OutputStream out = classicOut;
            if (in == null || out == null) {
                emitResp(reqId, "", false, "Classic BT stream closed");
                return;
            }
            // Drain any stale bytes left before sending a fresh command
            int avail = in.available();
            if (avail > 0) {
                byte[] drain = new byte[Math.min(avail, 2048)];
                while (in.available() > 0) {
                    if (in.read(drain) <= 0) break;
                }
            }
            out.write((cmd + "\r").getBytes(StandardCharsets.US_ASCII));
            out.flush();

            StringBuilder sb = new StringBuilder();
            byte[] buf = new byte[512];
            long deadline = System.currentTimeMillis() + timeoutMs;
            while (System.currentTimeMillis() < deadline && myEpoch == connEpoch.get() && isConnected) {
                BluetoothSocket sock = classicSocket;
                if (sock == null || !sock.isConnected()) throw new IOException("Classic BT socket closed");
                if (in.available() > 0) {
                    int n = in.read(buf);
                    if (n < 0) throw new IOException("Stream EOF");
                    for (int i = 0; i < n; i++) {
                        char ch = (char) (buf[i] & 0xFF);
                        if (ch == '\0') continue;
                        if (ch == '>') {
                            lastIoAtMs = System.currentTimeMillis();
                            String outStr = sb.toString().trim();
                            if (isKeepAlive) {
                                handleKeepAliveAtrv(outStr);
                            } else {
                                emitResp(reqId, outStr, false, "");
                            }
                            return;
                        }
                        if (sb.length() < MAX_RX_BUF_CHARS) {
                            sb.append(ch);
                        }
                    }
                } else {
                    Thread.sleep(4);
                }
            }
            if (myEpoch != connEpoch.get() || !isConnected) {
                if (!isKeepAlive) emitResp(reqId, "", false, "Bluetooth disconnected");
                return;
            }
            String partial = sb.toString().trim();
            if (!isKeepAlive || !partial.isEmpty()) {
                lastIoAtMs = System.currentTimeMillis();
            }
            if (!isKeepAlive) {
                emitResp(reqId, partial.isEmpty() ? "NO DATA" : partial, true, "");
            }
        } catch (Throwable t) {
            if (myEpoch == connEpoch.get()) {
                disconnectInternal(true, "Classic BT connection dropped: " + t.getMessage(), false);
                if (!isKeepAlive) {
                    emitResp(reqId, "", false, "Classic BT I/O error: " + t.getMessage());
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private void sendBleCmdInternal(String reqId, String cmd, int timeoutMs, long myEpoch, boolean isKeepAlive) {
        try {
            BluetoothGatt g = gatt;
            BluetoothGattCharacteristic tx = bleTx;
            if (g == null || tx == null) {
                if (!isKeepAlive) emitResp(reqId, "", false, "BLE UART disconnected");
                return;
            }
            byte[] payload = (cmd + "\r").getBytes(StandardCharsets.US_ASCII);
            synchronized (bleWaitLock) {
                bleBuf.setLength(0);
                bleWaitingPrompt = true;
            }
            int chunk = Math.max(20, bleWriteChunk);
            for (int off = 0; off < payload.length; off += chunk) {
                if (myEpoch != connEpoch.get() || !isConnected) {
                    throw new IOException("BLE disconnected");
                }
                int end = Math.min(payload.length, off + chunk);
                byte[] part = Arrays.copyOfRange(payload, off, end);
                int props = tx.getProperties();
                int writeType = (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                        ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                        : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
                synchronized (bleWaitLock) {
                    bleWritePending = true;
                    bleWriteStatus = BluetoothGatt.GATT_SUCCESS;
                }
                boolean started;
                if (Build.VERSION.SDK_INT >= 33) {
                    int rc = g.writeCharacteristic(tx, part, writeType);
                    started = (rc == 0);
                } else {
                    started = writeCharLegacy(g, tx, part, writeType);
                }
                if (!started) {
                    synchronized (bleWaitLock) { bleWritePending = false; }
                    throw new IOException("BLE write failed to start");
                }
                long wEnd = System.currentTimeMillis() + 1200;
                synchronized (bleWaitLock) {
                    while (bleWritePending && System.currentTimeMillis() < wEnd && myEpoch == connEpoch.get() && isConnected) {
                        bleWaitLock.wait(25);
                    }
                    boolean timedOutWrite = bleWritePending;
                    int wStat = bleWriteStatus;
                    bleWritePending = false;
                    if (myEpoch != connEpoch.get() || !isConnected) {
                        throw new IOException("BLE disconnected");
                    }
                    if (timedOutWrite) {
                        throw new IOException("BLE write timed out");
                    }
                    if (wStat != BluetoothGatt.GATT_SUCCESS) {
                        throw new IOException("BLE write rejected (status " + wStat + ")");
                    }
                }
            }

            long deadline = System.currentTimeMillis() + timeoutMs;
            synchronized (bleWaitLock) {
                while (myEpoch == connEpoch.get() && isConnected) {
                    int pIdx = bleBuf.indexOf(">");
                    if (pIdx >= 0) {
                        lastIoAtMs = System.currentTimeMillis();
                        String resp = bleBuf.substring(0, pIdx).trim();
                        bleBuf.delete(0, pIdx + 1);
                        bleWaitingPrompt = false;
                        if (isKeepAlive) {
                            handleKeepAliveAtrv(resp);
                        } else {
                            emitResp(reqId, resp, false, "");
                        }
                        return;
                    }
                    long rem = deadline - System.currentTimeMillis();
                    if (rem <= 0) break;
                    bleWaitLock.wait(Math.min(rem, 40));
                }
                bleWaitingPrompt = false;
                if (myEpoch != connEpoch.get() || !isConnected) {
                    if (!isKeepAlive) emitResp(reqId, "", false, "BLE disconnected");
                    return;
                }
                String partial = bleBuf.toString().trim();
                bleBuf.setLength(0);
                if (!isKeepAlive || !partial.isEmpty()) {
                    lastIoAtMs = System.currentTimeMillis();
                }
                if (!isKeepAlive) {
                    emitResp(reqId, partial.isEmpty() ? "NO DATA" : partial, true, "");
                }
            }
        } catch (Throwable t) {
            synchronized (bleWaitLock) {
                bleWaitingPrompt = false;
                bleWritePending = false;
            }
            if (myEpoch == connEpoch.get()) {
                disconnectInternal(true, "BLE connection dropped: " + t.getMessage(), false);
                if (!isKeepAlive) {
                    emitResp(reqId, "", false, "BLE I/O error: " + t.getMessage());
                }
            }
        }
    }

    private void handleKeepAliveAtrv(String raw) {
        if (!isConnected) return;
        double v = parseAtrvVoltage(raw);
        if (!Double.isNaN(v)) {
            VehicleTelemetryState.updateAuxVoltage(v);
            evalJs("window.__obdOnKeepAliveAtrv && window.__obdOnKeepAliveAtrv(" + JSONObject.quote(raw) + ");");
        }
    }

    @JavascriptInterface
    public void disconnect() {
        stopBleScan();
        disconnectInternal(false);
    }

    void disconnectWithReason(String reason) {
        stopBleScan();
        disconnectInternal(true, reason == null || reason.isEmpty() ? "Disconnected from notification" : reason, false);
    }

    public void shutdown() {
        stopBleScan();
        disconnectInternal(false, "Shutdown", true);
        keepAliveExec.shutdownNow();
        ioExec.shutdownNow();
        connExec.shutdownNow();
    }

    private void disconnectInternal(boolean notifyJs) {
        disconnectInternal(notifyJs, "Bluetooth disconnected", false);
    }

    @SuppressLint("MissingPermission")
    private void disconnectInternal(boolean notifyJs, String reason, boolean immediateClose) {
        connEpoch.incrementAndGet();
        boolean wasConn = isConnected || bleConnecting;
        isConnected = false;
        bleConnecting = false;
        expertMode = false;
        releaseWakeLock();
        VehicleTelemetryState.markDisconnected();
        synchronized (bleWaitLock) {
            bleWritePending = false;
            bleWaitingPrompt = false;
            bleWaitLock.notifyAll();
        }
        closeQuietly(classicIn);
        closeQuietly(classicOut);
        closeQuietly(classicSocket);
        classicIn = null;
        classicOut = null;
        classicSocket = null;
        BluetoothGatt g = gatt;
        gatt = null;
        bleTx = null;
        bleRx = null;
        if (g != null) {
            try {
                if (hasBtPermissions()) g.disconnect();
            } catch (Throwable ignored) {}
            if (immediateClose || ioExec.isShutdown()) {
                try { g.close(); } catch (Throwable ignored) {}
            } else {
                mainHandler.postDelayed(() -> {
                    try { g.close(); } catch (Throwable ignored) {}
                }, 80L);
            }
        }
        if (notifyJs && wasConn) {
            evalJs("window.__obdOnDisconnect && window.__obdOnDisconnect(" + JSONObject.quote(reason) + ");");
        }
    }

    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    private static boolean writeCharLegacy(BluetoothGatt g, BluetoothGattCharacteristic tx, byte[] part, int writeType) {
        tx.setWriteType(writeType);
        tx.setValue(part);
        return g.writeCharacteristic(tx);
    }

    @SuppressLint("MissingPermission")
    @SuppressWarnings("deprecation")
    private static boolean writeDescLegacy(BluetoothGatt g, BluetoothGattDescriptor cccd, byte[] val) {
        cccd.setValue(val);
        return g.writeDescriptor(cccd);
    }

    private void emitConnectResult(boolean ok, String name, String err) {
        evalJs("window.__obdOnConnectResult && window.__obdOnConnectResult("
                + ok + "," + JSONObject.quote(name == null ? "" : name) + ","
                + JSONObject.quote(err == null ? "" : err) + ");");
    }

    private void emitResp(String reqId, String resp, boolean timedOut, String err) {
        evalJs("window.__obdOnResp && window.__obdOnResp("
                + JSONObject.quote(reqId) + "," + JSONObject.quote(resp == null ? "" : resp) + ","
                + timedOut + "," + JSONObject.quote(err == null ? "" : err) + ");");
    }

    private void evalJs(String js) {
        mainHandler.post(() -> {
            try {
                webView.evaluateJavascript(js, null);
            } catch (Throwable ignored) {}
        });
    }

    private static void closeQuietly(java.io.Closeable c) {
        if (c == null) return;
        try { c.close(); } catch (Throwable ignored) {}
    }

    private final class BleGattCb extends BluetoothGattCallback {
        private final long myEpoch;

        BleGattCb(long epoch) {
            this.myEpoch = epoch;
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (myEpoch != connEpoch.get()) return;
            if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                try {
                    if (!g.requestMtu(247)) {
                        g.discoverServices();
                    }
                } catch (Throwable t) {
                    try { g.discoverServices(); } catch (Throwable ignored) {}
                }
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                boolean duringConnect = bleConnecting && bleConnectEpoch == myEpoch;
                disconnectInternal(!duringConnect, "BLE adapter disconnected (status " + status + ")", false);
                if (duringConnect) {
                    emitConnectResult(false, "", "BLE device disconnected during setup (status " + status + ")");
                }
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
            if (myEpoch != connEpoch.get()) return;
            if (status == BluetoothGatt.GATT_SUCCESS && mtu >= 23) {
                bleWriteChunk = Math.max(20, Math.min(240, mtu - 3));
            }
            try { g.discoverServices(); } catch (Throwable t) {
                disconnectInternal(false);
                emitConnectResult(false, "", "BLE service discovery failed: " + t.getMessage());
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            if (myEpoch != connEpoch.get()) return;
            if (status != BluetoothGatt.GATT_SUCCESS) {
                disconnectInternal(false);
                emitConnectResult(false, "", "BLE service discovery error (" + status + ")");
                return;
            }
            BluetoothGattCharacteristic tx = null;
            BluetoothGattCharacteristic rx = null;
            for (String[] p : BLE_PROFILES) {
                BluetoothGattService svc = g.getService(UUID.fromString(p[1]));
                if (svc != null) {
                    BluetoothGattCharacteristic cTx = svc.getCharacteristic(UUID.fromString(p[2]));
                    BluetoothGattCharacteristic cRx = p[2].equals(p[3])
                            ? cTx
                            : svc.getCharacteristic(UUID.fromString(p[3]));
                    if (cTx != null && cRx != null) {
                        tx = cTx;
                        rx = cRx;
                        break;
                    }
                }
            }
            if (tx == null || rx == null) {
                for (BluetoothGattService svc : g.getServices()) {
                    BluetoothGattCharacteristic cTx = null;
                    BluetoothGattCharacteristic cRx = null;
                    for (BluetoothGattCharacteristic c : svc.getCharacteristics()) {
                        int props = c.getProperties();
                        if (cTx == null && ((props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                                || (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0)) {
                            cTx = c;
                        }
                        if (cRx == null && ((props & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0
                                || (props & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0)) {
                            cRx = c;
                        }
                    }
                    if (cTx != null && cRx != null) {
                        tx = cTx;
                        rx = cRx;
                        break;
                    }
                }
            }
            if (tx == null || rx == null) {
                disconnectInternal(false);
                emitConnectResult(false, "", "No compatible OBD2 BLE UART service found on this adapter.");
                return;
            }
            bleTx = tx;
            bleRx = rx;
            try {
                g.setCharacteristicNotification(rx, true);
                BluetoothGattDescriptor cccd = rx.getDescriptor(CCCD_UUID);
                if (cccd == null) {
                    bleConnecting = false;
                    try { g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH); } catch (Throwable ignored) {}
                    markConnected(bleDeviceName, lastAddr, true);
                    emitConnectResult(true, bleDeviceName, "");
                    return;
                }
                int props = rx.getProperties();
                byte[] val = (props & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0
                        ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE;
                boolean ok;
                if (Build.VERSION.SDK_INT >= 33) {
                    ok = g.writeDescriptor(cccd, val) == 0;
                } else {
                    ok = writeDescLegacy(g, cccd, val);
                }
                if (!ok) {
                    bleConnecting = false;
                    try { g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH); } catch (Throwable ignored) {}
                    markConnected(bleDeviceName, lastAddr, true);
                    emitConnectResult(true, bleDeviceName, "");
                }
            } catch (Throwable t) {
                disconnectInternal(false);
                emitConnectResult(false, "", "BLE notify setup failed: " + t.getMessage());
            }
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor descriptor, int status) {
            if (myEpoch != connEpoch.get() || !bleConnecting) return;
            bleConnecting = false;
            if (status == BluetoothGatt.GATT_SUCCESS) {
                try { g.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH); } catch (Throwable ignored) {}
                markConnected(bleDeviceName, lastAddr, true);
                emitConnectResult(true, bleDeviceName, "");
            } else {
                disconnectInternal(false);
                emitConnectResult(false, "", "BLE notification descriptor failed (" + status + ")");
            }
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic ch, int status) {
            synchronized (bleWaitLock) {
                bleWriteStatus = status;
                bleWritePending = false;
                bleWaitLock.notifyAll();
            }
        }

        @SuppressWarnings("deprecation")
        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic ch) {
            if (Build.VERSION.SDK_INT < 33 && ch != null) {
                handleNotify(ch.getValue());
            }
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic ch, byte[] value) {
            if (Build.VERSION.SDK_INT >= 33) {
                handleNotify(value);
            }
        }

        private void handleNotify(byte[] data) {
            if (data == null || data.length == 0 || myEpoch != connEpoch.get()) return;
            String chunk = new String(data, StandardCharsets.US_ASCII).replace("\0", "");
            synchronized (bleWaitLock) {
                if (bleWaitingPrompt) {
                    if (bleBuf.length() + chunk.length() <= MAX_RX_BUF_CHARS) {
                        bleBuf.append(chunk);
                    }
                    if (chunk.indexOf('>') >= 0) {
                        bleWaitLock.notifyAll();
                    }
                }
            }
        }
    }
}
