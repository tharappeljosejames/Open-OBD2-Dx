package in.punchev.carepro;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import java.lang.ref.WeakReference;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Foreground service (connectedDevice) that keeps OBD2 polling & live telemetry
 * alive under aggressive OEM battery managers (MIUI/HyperOS, ColorOS, OneUI, OriginOS),
 * displays a rich persistent notification (SoC, 12V Aux, kW, Range, Date/Time, Issues)
 * with a Disconnect action, and posts high-priority charge & safety alerts.
 */
public final class ObdKeepAliveService extends Service {
    public interface DisconnectHandler {
        void onDisconnectRequested();
    }

    public static final String CH_LOGGER = "punchev_keepalive_v1";
    public static final String CH_ALERTS = "punchev_charge_alerts_v1";
    public static final int ID_LOGGER = 5401;
    public static final int ID_ALERT  = 5402;
    public static final String ACTION_START      = "in.punchev.carepro.action.START_LOGGER";
    public static final String ACTION_STOP       = "in.punchev.carepro.action.STOP_LOGGER";
    public static final String ACTION_UPDATE     = "in.punchev.carepro.action.UPDATE_LOGGER";
    public static final String ACTION_DISCONNECT = "in.punchev.carepro.action.DISCONNECT_ALL";
    public static final String EXTRA_TITLE       = "extra_title";
    public static final String EXTRA_TEXT        = "extra_text";
    public static final String EXTRA_BIG_TEXT    = "extra_big_text";

    private static volatile boolean running = false;
    private static volatile String lastTitle = null;
    private static volatile String lastText = null;
    private static volatile String lastBigText = null;
    private static volatile WeakReference<DisconnectHandler> disconnectHandlerRef = new WeakReference<>(null);

    public static boolean isRunning() {
        return running;
    }

    public static void setDisconnectHandler(DisconnectHandler handler) {
        disconnectHandlerRef = new WeakReference<>(handler);
    }

    public static void clearDisconnectHandler(DisconnectHandler handler) {
        if (handler == null || disconnectHandlerRef.get() == handler) {
            disconnectHandlerRef = new WeakReference<>(null);
        }
    }

    public static void ensureChannels(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CH_LOGGER) == null) {
            NotificationChannel log = new NotificationChannel(
                    CH_LOGGER,
                    "Live EV Trip Logger",
                    NotificationManager.IMPORTANCE_LOW
            );
            log.setDescription("Keeps Bluetooth OBD2 logging active with SoC, 12V Aux, kW, date/time, and Disconnect.");
            log.setShowBadge(false);
            nm.createNotificationChannel(log);
        }
        if (nm.getNotificationChannel(CH_ALERTS) == null) {
            NotificationChannel alert = new NotificationChannel(
                    CH_ALERTS,
                    "EV Charge & Safety Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alert.setDescription("Alerts when charging reaches your target SoC, low battery, low 12V aux, or critical fault.");
            alert.enableVibration(true);
            nm.createNotificationChannel(alert);
        }
    }

    public static void postAlert(Context ctx, String title, String body) {
        try {
            ensureChannels(ctx);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Intent tap = new Intent(ctx, MainActivity.class);
            tap.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            tap.putExtra("extra_open_cockpit", false);
            PendingIntent pi = PendingIntent.getActivity(
                    ctx, 2, tap, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification n = new Notification.Builder(ctx, CH_ALERTS)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_charging)
                    .setContentTitle(title == null ? "Punch.ev Alert" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();
            nm.notify(ID_ALERT, n);
        } catch (Throwable ignored) {}
    }

    private static String formatNow() {
        return new SimpleDateFormat("dd MMM yyyy · HH:mm:ss", Locale.getDefault()).format(new Date());
    }

    private static String[] buildFallbackContent() {
        VehicleTelemetryState.Snapshot s = VehicleTelemetryState.getLatest();
        String nowStr = formatNow();
        String shortTime = new SimpleDateFormat("dd MMM HH:mm", Locale.getDefault()).format(new Date());
        String soc = !Double.isNaN(s.socPct) ? (Math.round(s.socPct) + "%") : "--%";
        String aux = !Double.isNaN(s.auxV) ? String.format(Locale.US, "%.2fV", s.auxV) : "--V";
        String kw = !Double.isNaN(s.powerKw) ? String.format(Locale.US, "%+.1f kW", s.powerKw) : "-- kW";
        String rng = !Double.isNaN(s.estRangeKm) ? ("~" + Math.round(s.estRangeKm) + " km") : "-- km";
        String temp = !Double.isNaN(s.maxTempC) ? (Math.round(s.maxTempC) + "°C") : "--°C";
        String dv = !Double.isNaN(s.cellSpreadMv) ? (Math.round(s.cellSpreadMv) + " mV") : "-- mV";
        String title = s.connected
                ? ("Punch.ev · SoC " + soc + " · 12V " + aux)
                : "Punch.ev Care Pro · Connecting...";
        String text = "SoC " + soc + " · 12V " + aux + " · " + kw + " · " + shortTime;
        String big = "SoC: " + soc + "  |  Range: " + rng + "  |  Power: " + kw + "\n"
                + "12V Aux: " + aux + "  |  Temp: " + temp + "  |  ΔV: " + dv + "\n"
                + "Updated: " + nowStr;
        return new String[]{title, text, big};
    }

    public static Notification buildLoggerNotification(Context ctx, String title, String text, String bigText) {
        String[] fb = buildFallbackContent();
        String useTitle = (title == null || title.trim().isEmpty()) ? fb[0] : title.trim();
        String useText = (text == null || text.trim().isEmpty()) ? fb[1] : text.trim();
        String useBig = (bigText == null || bigText.trim().isEmpty()) ? (useText + "\nUpdated: " + formatNow()) : bigText.trim();

        Intent open = new Intent(ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("extra_open_cockpit", true);
        PendingIntent openPi = PendingIntent.getActivity(
                ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent disc = new Intent(ctx, ObdKeepAliveService.class);
        disc.setAction(ACTION_DISCONNECT);
        PendingIntent discPi = PendingIntent.getService(
                ctx, 1, disc, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        android.graphics.drawable.Icon discIcon = android.graphics.drawable.Icon.createWithResource(
                ctx, android.R.drawable.ic_menu_close_clear_cancel);
        Notification.Action discAct = new Notification.Action.Builder(discIcon, "Disconnect", discPi).build();

        android.graphics.drawable.Icon viewIcon = android.graphics.drawable.Icon.createWithResource(
                ctx, android.R.drawable.ic_menu_view);
        Notification.Action cockpitAct = new Notification.Action.Builder(viewIcon, "Cockpit", openPi).build();

        return new Notification.Builder(ctx, CH_LOGGER)
                .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                .setContentTitle(useTitle)
                .setContentText(useText)
                .setStyle(new Notification.BigTextStyle()
                        .setBigContentTitle(useTitle)
                        .bigText(useBig)
                        .setSummaryText("Live OBD2 · Tap for Cockpit"))
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setContentIntent(openPi)
                .addAction(discAct)
                .addAction(cockpitAct)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .build();
    }

    public static void updateIfRunning(Context ctx, String title, String text, String bigText) {
        if (ctx == null) return;
        if (title != null && !title.trim().isEmpty()) lastTitle = title.trim();
        if (text != null && !text.trim().isEmpty()) lastText = text.trim();
        if (bigText != null && !bigText.trim().isEmpty()) lastBigText = bigText.trim();
        if (!running) return;
        try {
            ensureChannels(ctx);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(ID_LOGGER, buildLoggerNotification(ctx, lastTitle, lastText, lastBigText));
            }
        } catch (Throwable ignored) {}
    }

    public static boolean hasConnectedDevicePermission(Context ctx) {
        if (Build.VERSION.SDK_INT >= 31) {
            return ctx.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) == android.content.pm.PackageManager.PERMISSION_GRANTED
                    || ctx.checkSelfPermission(android.Manifest.permission.BLUETOOTH_SCAN) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannels(this);
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_DISCONNECT.equals(action) || ACTION_STOP.equals(action)) {
            boolean shouldDisconnect = ACTION_DISCONNECT.equals(action);
            running = false;
            lastTitle = null;
            lastText = null;
            lastBigText = null;
            if (shouldDisconnect) {
                DisconnectHandler h = disconnectHandlerRef.get();
                if (h != null) {
                    try { h.onDisconnectRequested(); } catch (Throwable ignored) {}
                }
            }
            try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) {}
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(ID_LOGGER);
            } catch (Throwable ignored) {}
            stopSelf();
            return START_NOT_STICKY;
        }
        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String text = intent != null ? intent.getStringExtra(EXTRA_TEXT) : null;
        String big = intent != null ? intent.getStringExtra(EXTRA_BIG_TEXT) : null;
        if (title != null && !title.trim().isEmpty()) lastTitle = title.trim();
        if (text != null && !text.trim().isEmpty()) lastText = text.trim();
        if (big != null && !big.trim().isEmpty()) lastBigText = big.trim();

        Notification notif = buildLoggerNotification(this, lastTitle, lastText, lastBigText);
        if (ACTION_UPDATE.equals(action) && running) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(ID_LOGGER, notif);
        } else {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    if (Build.VERSION.SDK_INT >= 34 && !hasConnectedDevicePermission(this)) {
                        running = false;
                        stopSelf();
                        return START_NOT_STICKY;
                    }
                    startForeground(ID_LOGGER, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                } else {
                    startForeground(ID_LOGGER, notif);
                }
                running = true;
            } catch (Throwable t) {
                running = false;
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
