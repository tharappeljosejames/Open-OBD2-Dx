package in.punchev.carepro;

import org.json.JSONObject;

import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Thread-safe in-memory telemetry snapshot shared between the WebView JS engine,
 * ObdBridge keep-alive pings, and the Android Auto CarAppService screens.
 * Holds live non-PII diagnostic metrics only (never VIN, serials, or credentials).
 */
public final class VehicleTelemetryState {

    public interface Listener {
        void onTelemetryUpdated(Snapshot snap);
    }

    public static final class Snapshot {
        public final boolean connected;
        public final String modelName;
        public final double socPct;
        public final double sohPct;
        public final double packV;
        public final double powerKw;
        public final double auxV;
        public final double maxTempC;
        public final double cellSpreadMv;
        public final double speedKmh;
        public final double estRangeKm;
        public final boolean doorFl;
        public final boolean doorFr;
        public final boolean doorRl;
        public final boolean doorRr;
        public final boolean bonnet;
        public final boolean boot;
        public final boolean chargePlug;
        public final boolean drl;
        public final boolean headlamp;
        public final boolean brake;
        public final boolean reverse;
        public final boolean turnL;
        public final boolean turnR;
        public final boolean epb;
        public final long updatedAtMs;

        public Snapshot(
                boolean connected, String modelName,
                double socPct, double sohPct, double packV, double powerKw, double auxV,
                double maxTempC, double cellSpreadMv, double speedKmh, double estRangeKm,
                boolean doorFl, boolean doorFr, boolean doorRl, boolean doorRr,
                boolean bonnet, boolean boot, boolean chargePlug,
                boolean drl, boolean headlamp, boolean brake, boolean reverse,
                boolean turnL, boolean turnR, boolean epb, long updatedAtMs
        ) {
            this.connected = connected;
            this.modelName = modelName;
            this.socPct = socPct;
            this.sohPct = sohPct;
            this.packV = packV;
            this.powerKw = powerKw;
            this.auxV = auxV;
            this.maxTempC = maxTempC;
            this.cellSpreadMv = cellSpreadMv;
            this.speedKmh = speedKmh;
            this.estRangeKm = estRangeKm;
            this.doorFl = doorFl;
            this.doorFr = doorFr;
            this.doorRl = doorRl;
            this.doorRr = doorRr;
            this.bonnet = bonnet;
            this.boot = boot;
            this.chargePlug = chargePlug;
            this.drl = drl;
            this.headlamp = headlamp;
            this.brake = brake;
            this.reverse = reverse;
            this.turnL = turnL;
            this.turnR = turnR;
            this.epb = epb;
            this.updatedAtMs = updatedAtMs;
        }

        public int openCount() {
            int c = 0;
            if (doorFl) c++;
            if (doorFr) c++;
            if (doorRl) c++;
            if (doorRr) c++;
            if (bonnet) c++;
            if (boot) c++;
            return c;
        }
    }

    private static volatile Snapshot latest = new Snapshot(
            false, "Punch.ev LR", Double.NaN, Double.NaN, Double.NaN, Double.NaN, Double.NaN,
            Double.NaN, Double.NaN, 0.0, Double.NaN,
            false, false, false, false, false, false, false,
            false, false, false, false, false, false, false, 0L
    );
    private static volatile String latestRawJson = "{}";
    private static final CopyOnWriteArrayList<Listener> LISTENERS = new CopyOnWriteArrayList<>();

    private VehicleTelemetryState() {}

    public static Snapshot getLatest() {
        return latest;
    }

    public static String getLatestJson() {
        return latestRawJson;
    }

    public static void addListener(Listener l) {
        if (l != null) LISTENERS.addIfAbsent(l);
    }

    public static void removeListener(Listener l) {
        if (l != null) LISTENERS.remove(l);
    }

    private static double finiteOrNaN(JSONObject o, String key, double fallback) {
        if (o.isNull(key)) return fallback;
        double v = o.optDouble(key, fallback);
        return Double.isFinite(v) ? v : fallback;
    }

    public static void updateFromJson(String json) {
        if (json == null || json.trim().isEmpty()) return;
        try {
            JSONObject o = new JSONObject(json);
            String modelName = o.isNull("modelName") ? "Punch.ev LR" : o.optString("modelName", "Punch.ev LR");
            if (modelName == null || modelName.trim().isEmpty()) modelName = "Punch.ev LR";
            Snapshot s = new Snapshot(
                    o.optBoolean("connected", false),
                    modelName,
                    finiteOrNaN(o, "socPct", Double.NaN),
                    finiteOrNaN(o, "sohPct", Double.NaN),
                    finiteOrNaN(o, "packV", Double.NaN),
                    finiteOrNaN(o, "powerKw", Double.NaN),
                    finiteOrNaN(o, "auxV", Double.NaN),
                    finiteOrNaN(o, "maxTempC", Double.NaN),
                    finiteOrNaN(o, "cellSpreadMv", Double.NaN),
                    finiteOrNaN(o, "speedKmh", 0.0),
                    finiteOrNaN(o, "estRangeKm", Double.NaN),
                    o.optBoolean("doorFl", false),
                    o.optBoolean("doorFr", false),
                    o.optBoolean("doorRl", false),
                    o.optBoolean("doorRr", false),
                    o.optBoolean("bonnet", false),
                    o.optBoolean("boot", false),
                    o.optBoolean("chargePlug", false),
                    o.optBoolean("drl", false),
                    o.optBoolean("headlamp", false),
                    o.optBoolean("brake", false),
                    o.optBoolean("reverse", false),
                    o.optBoolean("turnL", false),
                    o.optBoolean("turnR", false),
                    o.optBoolean("epb", false),
                    System.currentTimeMillis()
            );
            latest = s;
            latestRawJson = json;
            notifyListeners(s);
        } catch (Throwable ignored) {}
    }

    public static void updateAuxVoltage(double auxV) {
        if (!Double.isFinite(auxV) || auxV < 6.0 || auxV > 18.0) return;
        Snapshot p = latest;
        if (!p.connected) return;
        Snapshot s = new Snapshot(
                true, p.modelName, p.socPct, p.sohPct, p.packV, p.powerKw, auxV,
                p.maxTempC, p.cellSpreadMv, p.speedKmh, p.estRangeKm,
                p.doorFl, p.doorFr, p.doorRl, p.doorRr, p.bonnet, p.boot, p.chargePlug,
                p.drl, p.headlamp, p.brake, p.reverse, p.turnL, p.turnR, p.epb,
                System.currentTimeMillis()
        );
        latest = s;
        try {
            JSONObject o = new JSONObject(latestRawJson);
            o.put("auxV", auxV);
            latestRawJson = o.toString();
        } catch (Throwable ignored) {}
        notifyListeners(s);
    }

    public static void markDisconnected() {
        Snapshot p = latest;
        Snapshot s = new Snapshot(
                false, p.modelName, p.socPct, p.sohPct, p.packV, p.powerKw, p.auxV,
                p.maxTempC, p.cellSpreadMv, 0.0, p.estRangeKm,
                p.doorFl, p.doorFr, p.doorRl, p.doorRr, p.bonnet, p.boot, p.chargePlug,
                p.drl, p.headlamp, p.brake, p.reverse, p.turnL, p.turnR, p.epb,
                System.currentTimeMillis()
        );
        latest = s;
        try {
            JSONObject o = new JSONObject(latestRawJson);
            o.put("connected", false);
            o.put("speedKmh", 0.0);
            latestRawJson = o.toString();
        } catch (Throwable ignored) {
            latestRawJson = "{\"connected\":false,\"speedKmh\":0}";
        }
        notifyListeners(s);
    }

    private static void notifyListeners(Snapshot s) {
        for (Listener l : LISTENERS) {
            try { l.onTelemetryUpdated(s); } catch (Throwable ignored) {}
        }
    }
}
