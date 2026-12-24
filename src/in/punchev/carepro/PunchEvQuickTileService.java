package in.punchev.carepro;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/**
 * Android Quick Settings Tile showing live EV SoC% and launching the
 * revamped Digital Cockpit with a single tap.
 */
public final class PunchEvQuickTileService extends TileService {
    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile == null) return;
        VehicleTelemetryState.Snapshot s = VehicleTelemetryState.getLatest();
        tile.setLabel(!Double.isNaN(s.socPct) ? ("Punch.ev " + Math.round(s.socPct) + "%") : "Car Cockpit");
        if (Build.VERSION.SDK_INT >= 29) {
            tile.setSubtitle(!Double.isNaN(s.auxV) ? String.format(java.util.Locale.US, "12V %.2fV", s.auxV) : "360° & HUD");
        }
        tile.setState(s.connected ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        Intent intent = new Intent(this, MainActivity.class);
        intent.putExtra("extra_open_cockpit", true);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (Build.VERSION.SDK_INT >= 34) {
            PendingIntent pi = PendingIntent.getActivity(
                    this, 5409, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            startActivityAndCollapse(pi);
        } else {
            launchLegacy(intent);
        }
    }

    @SuppressWarnings("deprecation")
    private void launchLegacy(Intent intent) {
        startActivityAndCollapse(intent);
    }
}
