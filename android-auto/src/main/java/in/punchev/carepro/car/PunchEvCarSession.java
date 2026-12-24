package in.punchev.carepro.car;

import android.content.Intent;

import androidx.annotation.NonNull;
import androidx.car.app.Screen;
import androidx.car.app.Session;

/** Android Auto session returning the glanceable EV dashboard screen. */
public final class PunchEvCarSession extends Session {
    @NonNull
    @Override
    public Screen onCreateScreen(@NonNull Intent intent) {
        return new PunchEvHomeScreen(getCarContext());
    }
}
