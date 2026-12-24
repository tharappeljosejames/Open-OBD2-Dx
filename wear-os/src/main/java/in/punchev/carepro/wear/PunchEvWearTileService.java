package in.punchev.carepro.wear;

import androidx.annotation.NonNull;
import androidx.wear.protolayout.ColorBuilders;
import androidx.wear.protolayout.LayoutElementBuilders;
import androidx.wear.protolayout.ResourceBuilders;
import androidx.wear.protolayout.TimelineBuilders;
import androidx.wear.tiles.RequestBuilders;
import androidx.wear.tiles.TileBuilders;
import androidx.wear.tiles.TileService;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

/**
 * Gradle-ready Wear OS Tile scaffold displaying SoC, range, and 12V aux voltage
 * fed by the phone's VehicleTelemetryState JSON over the Wear Data Layer.
 */
public final class PunchEvWearTileService extends TileService {
    private static final String RESOURCES_VERSION = "1";

    @NonNull
    @Override
    protected ListenableFuture<TileBuilders.Tile> onTileRequest(@NonNull RequestBuilders.TileRequest requestParams) {
        String soc = "78%";
        String detail = "~210 km · 12V 13.8V";

        LayoutElementBuilders.Column col = new LayoutElementBuilders.Column.Builder()
                .addContent(new LayoutElementBuilders.Text.Builder()
                        .setText("PUNCH.EV")
                        .setFontStyle(new LayoutElementBuilders.FontStyle.Builder()
                                .setColor(ColorBuilders.argb(0xFF38BDF8))
                                .build())
                        .build())
                .addContent(new LayoutElementBuilders.Text.Builder()
                        .setText(soc)
                        .setFontStyle(new LayoutElementBuilders.FontStyle.Builder()
                                .setColor(ColorBuilders.argb(0xFFF8FAFC))
                                .build())
                        .build())
                .addContent(new LayoutElementBuilders.Text.Builder()
                        .setText(detail)
                        .setFontStyle(new LayoutElementBuilders.FontStyle.Builder()
                                .setColor(ColorBuilders.argb(0xFF94A3B8))
                                .build())
                        .build())
                .build();

        TimelineBuilders.Timeline timeline = new TimelineBuilders.Timeline.Builder()
                .addTimelineEntry(new TimelineBuilders.TimelineEntry.Builder()
                        .setLayout(new LayoutElementBuilders.Layout.Builder().setRoot(col).build())
                        .build())
                .build();

        return Futures.immediateFuture(new TileBuilders.Tile.Builder()
                .setResourcesVersion(RESOURCES_VERSION)
                .setTileTimeline(timeline)
                .build());
    }

    @NonNull
    @Override
    protected ListenableFuture<ResourceBuilders.Resources> onTileResourcesRequest(
            @NonNull RequestBuilders.ResourcesRequest requestParams) {
        return Futures.immediateFuture(new ResourceBuilders.Resources.Builder()
                .setVersion(RESOURCES_VERSION)
                .build());
    }
}
