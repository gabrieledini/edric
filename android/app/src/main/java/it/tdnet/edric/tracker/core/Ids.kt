package it.tdnet.edric.tracker.core

/** ID deterministici dei documenti Firestore: un reinvio sovrascrive lo stesso documento. */
object Ids {
    fun batch(deviceId: String, firstTs: Long): String = "${deviceId}_$firstTs"
    fun event(deviceId: String, ts: Long): String = "${deviceId}_$ts"
}
