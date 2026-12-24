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

/**
 * Opt-in foreground service (connectedDevice) that keeps OBD2 polling & live
 * telemetry logging alive under aggressive OEM battery managers (MIUI/HyperOS,
 * ColorOS, OneUI, OriginOS), and posts live EV status + charge-target alerts.
 */
public final class ObdKeepAliveService extends Service {
    public static final String CH_LOGGER = "punchev_keepalive_v1";
    public static final String CH_ALERTS = "punchev_charge_alerts_v1";
    public static final int ID_LOGGER = 5401;
    public static final int ID_ALERT  = 5402;
    public static final String ACTION_START  = "in.punchev.carepro.action.START_LOGGER";
    public static final String ACTION_STOP   = "in.punchev.carepro.action.STOP_LOGGER";
    public static final String ACTION_UPDATE = "in.punchev.carepro.action.UPDATE_LOGGER";
    public static final String EXTRA_TEXT    = "extra_text";

    private static volatile boolean running = false;

    public static boolean isRunning() {
        return running;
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
            log.setDescription("Keeps Bluetooth OBD2 logging active with SoC, kW, and 12V status.");
            log.setShowBadge(false);
            nm.createNotificationChannel(log);
        }
        if (nm.getNotificationChannel(CH_ALERTS) == null) {
            NotificationChannel alert = new NotificationChannel(
                    CH_ALERTS,
                    "EV Charge & Safety Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alert.setDescription("Alerts when charging reaches your target SoC, low battery, or low 12V aux.");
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

    private Notification buildLoggerNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
                this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stop = new Intent(this, ObdKeepAliveService.class);
        stop.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(
                this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        android.graphics.drawable.Icon stopIcon = android.graphics.drawable.Icon.createWithResource(
                this, android.R.drawable.ic_menu_close_clear_cancel);
        Notification.Action stopAct = new Notification.Action.Builder(stopIcon, "Stop", stopPi).build();

        return new Notification.Builder(this, CH_LOGGER)
                .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                .setContentTitle("Punch.ev Care Pro · Logging Active")
                .setContentText(text == null || text.isEmpty() ? "Monitoring OBD2 telemetry & 12V aux" : text)
                .setContentIntent(openPi)
                .addAction(stopAct)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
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
        if (ACTION_STOP.equals(action)) {
            running = false;
            try { stopForeground(STOP_FOREGROUND_REMOVE); } catch (Throwable ignored) {}
            stopSelf();
            return START_NOT_STICKY;
        }
        String text = intent != null ? intent.getStringExtra(EXTRA_TEXT) : null;
        if (text == null || text.isEmpty()) {
            VehicleTelemetryState.Snapshot s = VehicleTelemetryState.getLatest();
            text = (!Double.isNaN(s.socPct) ? ("SoC " + Math.round(s.socPct) + "% · ") : "")
                    + (!Double.isNaN(s.auxV) ? ("12V " + String.format(java.util.Locale.US, "%.2fV", s.auxV)) : "Standby");
        }
        Notification notif = buildLoggerNotification(text);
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
