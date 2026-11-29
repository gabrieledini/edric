package it.tdnet.edric.tracker.core

import java.time.Instant

/** Decide se riprendere alla riapertura dell'app un viaggio rimasto attivo ma senza servizio in esecuzione. */
object TripResume {
    fun shouldResume(activeTripId: String?, tripStartedAt: Long, recording: Boolean, now: Instant): Boolean {
        if (activeTripId == null || recording || !RecordingWindow.isOpen(now)) return false
        val zone = RecordingWindow.ZONE
        return Instant.ofEpochMilli(tripStartedAt).atZone(zone).toLocalDate() == now.atZone(zone).toLocalDate()
    }
}
