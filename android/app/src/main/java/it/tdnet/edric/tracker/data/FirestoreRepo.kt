package it.tdnet.edric.tracker.data

import android.os.Build
import android.util.Log
import com.google.android.gms.tasks.Task
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import it.tdnet.edric.tracker.BuildConfig
import it.tdnet.edric.tracker.core.Ids
import it.tdnet.edric.tracker.core.TrackPoint
import java.util.concurrent.atomic.AtomicInteger

/**
 * Scritture su Firestore sotto spaces/{spaceKey}. Tutte "fire and forget": la cache offline
 * di Firestore conserva le scritture e le invia al ritorno della rete.
 */
class FirestoreRepo(
    private val db: FirebaseFirestore,
    private val spaceKey: String,
    private val uidProvider: () -> String?,
) {
    private val pending = AtomicInteger(0)

    /** Scritture non ancora confermate dal server. */
    val pendingWrites: Int get() = pending.get()

    /** Ora dell'ultimo batch confermato dal server (ms), o null. */
    @Volatile var lastBatchAckAt: Long? = null
        private set

    /** Chiamato quando cambia [pendingWrites] o [lastBatchAckAt]. */
    @Volatile var onChange: (() -> Unit)? = null

    private fun coll(name: String) = db.collection("spaces").document(spaceKey).collection(name)

    private fun track(what: String, task: Task<Void>, onSuccess: () -> Unit = {}) {
        pending.incrementAndGet()
        onChange?.invoke()
        task.addOnCompleteListener {
            pending.decrementAndGet()
            if (it.isSuccessful) onSuccess() else Log.w(TAG, "Scrittura $what fallita", it.exception)
            onChange?.invoke()
        }
    }

    private fun uidOrNull(what: String): String? =
        uidProvider().also { if (it == null) Log.w(TAG, "Nessun utente autenticato: $what non scritto") }

    fun upsertDevice(deviceId: String, label: String) {
        val uid = uidOrNull("device") ?: return
        val data = mapOf(
            "label" to label,
            "manufacturer" to Build.MANUFACTURER.replaceFirstChar { it.uppercase() },
            "model" to Build.MODEL,
            "androidVersion" to Build.VERSION.RELEASE,
            "appVersion" to BuildConfig.VERSION_NAME,
            "uid" to uid,
            "updatedAt" to FieldValue.serverTimestamp(),
        )
        track("device", coll("devices").document(deviceId).set(data, SetOptions.merge()))
    }

    fun startTrip(tripId: String, deviceId: String, label: String, startedAt: Long) {
        val uid = uidOrNull("trip") ?: return
        val data = mapOf(
            "deviceId" to deviceId,
            "uid" to uid,
            "label" to label,
            "startedAt" to startedAt,
            "stoppedAt" to null,
        )
        track("trip", coll("trips").document(tripId).set(data))
    }

    fun stopTrip(tripId: String, stoppedAt: Long) {
        uidOrNull("stopTrip") ?: return
        track("stopTrip", coll("trips").document(tripId).update("stoppedAt", stoppedAt))
    }

    fun writeBatch(deviceId: String, tripId: String, points: List<TrackPoint>, sentAt: Long) {
        if (points.isEmpty()) return
        val uid = uidOrNull("batch") ?: return
        val data = mapOf(
            "deviceId" to deviceId,
            "uid" to uid,
            "tripId" to tripId,
            "firstTs" to points.first().ts,
            "lastTs" to points.last().ts,
            "points" to points.map { it.toMap() },
            "sentAt" to sentAt,
            "receivedAt" to FieldValue.serverTimestamp(),
        )
        track("batch", coll("batches").document(Ids.batch(deviceId, points.first().ts)).set(data)) {
            lastBatchAckAt = System.currentTimeMillis()
        }
    }

    fun writeHeartbeat(deviceId: String, ts: Long, status: Map<String, Any?>) {
        val uid = uidOrNull("heartbeat") ?: return
        val data = status + mapOf("deviceId" to deviceId, "uid" to uid, "ts" to ts)
        track("heartbeat", coll("heartbeats").document(Ids.event(deviceId, ts)).set(data))
    }

    fun writeEvent(deviceId: String, ts: Long, type: String, extra: Map<String, Any?> = emptyMap()) {
        val uid = uidOrNull("event") ?: return
        val data = extra + mapOf("deviceId" to deviceId, "uid" to uid, "ts" to ts, "type" to type)
        track("event", coll("events").document(Ids.event(deviceId, ts)).set(data))
    }

    private companion object {
        const val TAG = "FirestoreRepo"
    }
}
