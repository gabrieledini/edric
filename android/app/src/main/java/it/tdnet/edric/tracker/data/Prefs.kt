package it.tdnet.edric.tracker.data

import android.content.Context
import java.util.UUID

/** Stato persistente dell'app (sopravvive a kill e riavvii). */
class Prefs(ctx: Context) {
    private val sp = ctx.getSharedPreferences("edric", Context.MODE_PRIVATE)

    /** UUID generato al primo accesso, stabile finché l'app non viene disinstallata. */
    val deviceId: String
        get() = sp.getString(K_DEVICE, null)
            ?: UUID.randomUUID().toString().also { sp.edit().putString(K_DEVICE, it).commit() }

    var label: String
        get() = sp.getString(K_LABEL, "") ?: ""
        set(v) { sp.edit().putString(K_LABEL, v.trim()).apply() }

    var activeTripId: String?
        get() = sp.getString(K_TRIP, null)
        set(v) { sp.edit().putString(K_TRIP, v).commit() }

    var tripStartedAt: Long
        get() = sp.getLong(K_TRIP_START, 0L)
        set(v) { sp.edit().putLong(K_TRIP_START, v).commit() }

    var lastExitCheckTs: Long
        get() = sp.getLong(K_EXIT_CHECK, 0L)
        set(v) { sp.edit().putLong(K_EXIT_CHECK, v).apply() }

    private companion object {
        const val K_DEVICE = "deviceId"
        const val K_LABEL = "label"
        const val K_TRIP = "activeTripId"
        const val K_TRIP_START = "tripStartedAt"
        const val K_EXIT_CHECK = "lastExitCheckTs"
    }
}
