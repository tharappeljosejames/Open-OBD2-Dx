package in.punchev.carepro.car;

import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.Session;
import androidx.car.app.validation.HostValidator;

/**
 * Android Auto / Android Automotive OS entry point (IOT category).
 * Displays live EV telemetry (SoC, range, power, 12V aux, cell spread) and
 * 360-degree openings & exterior lighting status pushed by VehicleTelemetryState.
 *
 * NOTE: Google Play restricts arbitrary WebViews / interactive 3D canvases inside
 * Android Auto IOT apps; use official Car App templates for head-unit projection,
 * and the in-app Coolwalk Car Cockpit mode for full interactive 360° orbit on
 * mounted phones / aftermarket Android head units.
 */
public final class PunchEvCarAppService extends CarAppService {

    @NonNull
    @Override
    public HostValidator createHostValidator() {
        boolean debuggable = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debuggable) {
            return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
        }
        return new HostValidator.Builder(getApplicationContext())
                .addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample)
                .build();
    }

    @NonNull
    @Override
    public Session onCreateSession() {
        return new PunchEvCarSession();
    }
}
