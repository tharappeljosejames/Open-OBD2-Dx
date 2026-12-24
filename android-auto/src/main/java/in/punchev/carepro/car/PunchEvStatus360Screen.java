package in.punchev.carepro.car;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.ListTemplate;
import androidx.car.app.model.Row;
import androidx.car.app.model.SectionedItemList;
import androidx.car.app.model.Template;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

import in.punchev.carepro.VehicleTelemetryState;

/**
 * Android Auto 360° Walk-Around Status Screen (doors, bonnet, tailgate, charge flap & lights).
 * Uses Android Auto distraction-safe SectionedItemList rows refreshed live.
 */
public final class PunchEvStatus360Screen extends Screen implements VehicleTelemetryState.Listener, DefaultLifecycleObserver {

    public PunchEvStatus360Screen(@NonNull CarContext carContext) {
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

        ItemList openings = new ItemList.Builder()
                .addItem(row("Driver Door (Front Right)", s.doorFr ? "OPEN" : "Closed"))
                .addItem(row("Passenger Door (Front Left)", s.doorFl ? "OPEN" : "Closed"))
                .addItem(row("Rear Right Door", s.doorRr ? "OPEN" : "Closed"))
                .addItem(row("Rear Left Door", s.doorRl ? "OPEN" : "Closed"))
                .addItem(row("Bonnet / Frunk", s.bonnet ? "OPEN" : "Closed"))
                .addItem(row("Tailgate / Boot", s.boot ? "OPEN" : "Closed"))
                .addItem(row("CCS2 Charge Flap", s.chargePlug ? "PLUGGED IN" : "Unplugged"))
                .build();

        ItemList lights = new ItemList.Builder()
                .addItem(row("LED DRL Lightbar", s.drl ? "ON" : "Off"))
                .addItem(row("Headlamps", s.headlamp ? "ON" : "Off"))
                .addItem(row("Brake Lights + HMSL", s.brake ? "ON" : "Off"))
                .addItem(row("Turn Indicators / Hazards", (s.turnL && s.turnR) ? "HAZARD" : s.turnL ? "LEFT" : s.turnR ? "RIGHT" : "Off"))
                .addItem(row("Reverse Lamp & EPB", (s.reverse ? "Reverse ON" : "Rev Off") + " · " + (s.epb ? "EPB Set" : "EPB Off")))
                .build();

        return new ListTemplate.Builder()
                .setTitle("360° Doors, Openings & Lights")
                .setHeaderAction(Action.BACK)
                .addSectionedList(SectionedItemList.create(openings, "Doors, Bonnet, Boot & Charge Port"))
                .addSectionedList(SectionedItemList.create(lights, "Exterior Lighting & Park Brake"))
                .build();
    }

    private static Row row(String title, String state) {
        return new Row.Builder().setTitle(title).addText(state).build();
    }
}
