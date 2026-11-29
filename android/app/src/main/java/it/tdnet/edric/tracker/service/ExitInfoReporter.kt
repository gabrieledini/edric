package it.tdnet.edric.tracker.service

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import it.tdnet.edric.tracker.data.FirestoreRepo
import it.tdnet.edric.tracker.data.Prefs

/** Registra come eventi `process_exit` le chiusure del processo avvenute dall'ultimo controllo (Android 11+). */
object ExitInfoReporter {
    fun report(ctx: Context, prefs: Prefs, repo: FirestoreRepo) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        val am = ctx.getSystemService(ActivityManager::class.java)
        val since = prefs.lastExitCheckTs
        val exits = am.getHistoricalProcessExitReasons(ctx.packageName, 0, 10)
            .filter { it.timestamp > since }
            .sortedBy { it.timestamp }
        if (since == 0L) {
            // Primo avvio: non riportare la storia precedente all'installazione del prototipo.
            prefs.lastExitCheckTs = exits.lastOrNull()?.timestamp ?: System.currentTimeMillis()
            return
        }
        for (e in exits) {
            repo.writeEvent(
                prefs.deviceId, e.timestamp, "process_exit",
                mapOf(
                    "reason" to reasonName(e.reason),
                    "description" to e.description,
                    "timestamp" to e.timestamp,
                    "importance" to e.importance,
                ),
            )
        }
        exits.lastOrNull()?.let { prefs.lastExitCheckTs = it.timestamp }
    }

    private fun reasonName(reason: Int): String = when (reason) {
        ApplicationExitInfo.REASON_ANR -> "ANR"
        ApplicationExitInfo.REASON_CRASH -> "CRASH"
        ApplicationExitInfo.REASON_CRASH_NATIVE -> "CRASH_NATIVE"
        ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "DEPENDENCY_DIED"
        ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "EXCESSIVE_RESOURCE_USAGE"
        ApplicationExitInfo.REASON_EXIT_SELF -> "EXIT_SELF"
        ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "INITIALIZATION_FAILURE"
        ApplicationExitInfo.REASON_LOW_MEMORY -> "LOW_MEMORY"
        ApplicationExitInfo.REASON_OTHER -> "OTHER"
        ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "PERMISSION_CHANGE"
        ApplicationExitInfo.REASON_SIGNALED -> "SIGNALED"
        ApplicationExitInfo.REASON_USER_REQUESTED -> "USER_REQUESTED"
        ApplicationExitInfo.REASON_USER_STOPPED -> "USER_STOPPED"
        ApplicationExitInfo.REASON_FREEZER -> "FREEZER"
        ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE -> "PACKAGE_STATE_CHANGE"
        ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "PACKAGE_UPDATED"
        else -> "UNKNOWN_$reason"
    }
}
