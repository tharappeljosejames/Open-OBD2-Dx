package in.punchev.carepro.car;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.CarColor;
import androidx.car.app.model.GridItem;
import androidx.car.app.model.GridTemplate;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Template;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

import in.punchev.carepro.VehicleTelemetryState;

import java.util.Locale;

/**
 * Industry-standard Android Auto glanceable EV telemetry grid (driver-distraction compliant).
 * Auto-refreshes live via VehicleTelemetryState.Listener whenever JS or ObdBridge pushes updates.
 */
public final class PunchEvHomeScreen extends Screen implements VehicleTelemetryState.Listener, DefaultLifecycleObserver {

    public PunchEvHomeScreen(@NonNull CarContext carContext) {
        super(carContext);
        getLifecycle().addObserver(this);
    }

    @Override
    public void onStart(@NonNull LifecycleOwner owner) {
        VehicleTelemetryState.addListener(this);
    }

    @Override
    public void onStop(@NonNull LifecycleOwner owner) {
        VehicleTelemetryState.removeListener(this);
    }

    @Override
    public void onTelemetryUpdated(VehicleTelemetryState.Snapshot snap) {
        invalidate();
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        VehicleTelemetryState.Snapshot s = VehicleTelemetryState.getLatest();
        String socTxt = Double.isNaN(s.socPct) ? "--%" : String.format(Locale.US, "%.0f%%", s.socPct);
        String rngTxt = Double.isNaN(s.estRangeKm) ? "-- km" : String.format(Locale.US, "~%.0f km", s.estRangeKm);
        String pwrTxt = Double.isNaN(s.powerKw) ? "-- kW" : String.format(Locale.US, "%+.1f kW", s.powerKw);
        String auxTxt = Double.isNaN(s.auxV) ? "-- V" : String.format(Locale.US, "%.2f V", s.auxV);
        String tempTxt = Double.isNaN(s.maxTempC) ? "-- °C" : String.format(Locale.US, "%.0f °C", s.maxTempC);
        String dvTxt = Double.isNaN(s.cellSpreadMv) ? "-- mV" : String.format(Locale.US, "%.0f mV", s.cellSpreadMv);
        int openCnt = s.openCount();

        ItemList.Builder list = new ItemList.Builder()
                .addItem(new GridItem.Builder()
                        .setTitle("Battery " + socTxt)
                        .setText("Range " + rngTxt)
                        .setOnClickListener(() -> getScreenManager().push(new PunchEvStatus360Screen(getCarContext())))
                        .build())
                .addItem(new GridItem.Builder()
                        .setTitle("Power " + pwrTxt)
                        .setText(s.chargePlug ? "Charger Plugged" : "Drive / Idle")
                        .build())
                .addItem(new GridItem.Builder()
                        .setTitle("12V Aux " + auxTxt)
                        .setText((!Double.isNaN(s.auxV) && s.auxV <= 12.30) ? "CRITICAL LOW" : (!Double.isNaN(s.auxV) && s.auxV < 12.40) ? "Watch Low" : "Guard OK")
                        .build())
                .addItem(new GridItem.Builder()
                        .setTitle("Pack Temp " + tempTxt)
                        .setText("Spread ΔV " + dvTxt)
                        .build())
                .addItem(new GridItem.Builder()
                        .setTitle(openCnt == 0 ? "All Closed" : openCnt + " Open!")
                        .setText("360° Doors & Boot")
                        .setOnClickListener(() -> getScreenManager().push(new PunchEvStatus360Screen(getCarContext())))
                        .build())
                .addItem(new GridItem.Builder()
                        .setTitle(lightsSummary(s))
                        .setText(s.epb ? "EPB Engaged" : "EPB Released")
                        .setOnClickListener(() -> getScreenManager().push(new PunchEvStatus360Screen(getCarContext())))
                        .build());

        String title = (s.connected ? "● " : "○ ") + s.modelName + " Care Pro";
        ActionStrip strip = new ActionStrip.Builder()
                .addAction(new Action.Builder()
                        .setTitle("360° View")
                        .setBackgroundColor(CarColor.BLUE)
                        .setOnClickListener(() -> getScreenManager().push(new PunchEvStatus360Screen(getCarContext())))
                        .build())
                .build();

        return new GridTemplate.Builder()
                .setTitle(title)
                .setHeaderAction(Action.APP_ICON)
                .setActionStrip(strip)
                .setSingleList(list.build())
                .build();
    }

    private static String lightsSummary(VehicleTelemetryState.Snapshot s) {
        if (s.headlamp) return "Headlamps ON";
        if (s.brake) return "Brake Lamps ON";
        if (s.reverse) return "Reverse Lamp ON";
        if (s.turnL && s.turnR) return "Hazards ON";
        if (s.turnL) return "Left Turn ON";
        if (s.turnR) return "Right Turn ON";
        if (s.drl) return "DRLs ON";
        return "Lights Off";
    }
}
