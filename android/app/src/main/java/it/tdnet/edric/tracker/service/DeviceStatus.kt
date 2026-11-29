package it.tdnet.edric.tracker.service

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.BatteryManager
import android.os.PowerManager
import androidx.core.content.ContextCompat

/** Stato del telefono per heartbeat e checklist: batteria, permessi, GPS, ottimizzazione batteria. */
object DeviceStatus {
    fun locationPermission(ctx: Context): String {
        fun granted(p: String) = ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED
        return when {
            !granted(Manifest.permission.ACCESS_FINE_LOCATION) -> "none"
            granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION) -> "background"
            else -> "foreground"
        }
    }

    fun batteryOptimizationIgnored(ctx: Context): Boolean =
        ctx.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(ctx.packageName)

    fun collect(ctx: Context): Map<String, Any?> {
        val bm = ctx.getSystemService(BatteryManager::class.java)
        val lm = ctx.getSystemService(LocationManager::class.java)
        return mapOf(
            "battery" to bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY),
            "charging" to bm.isCharging,
            "locationPermission" to locationPermission(ctx),
            "gpsEnabled" to lm.isLocationEnabled,
            "batteryOptimizationIgnored" to batteryOptimizationIgnored(ctx),
        )
    }
}
