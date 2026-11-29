package it.tdnet.edric.tracker.core

/** Un fix GPS; ts = ora del fix in millisecondi epoch. */
data class TrackPoint(
    val ts: Long,
    val lat: Double,
    val lon: Double,
    val acc: Float?,
    val speed: Float?,
    val bearing: Float?,
    val alt: Double?,
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "ts" to ts,
        "lat" to lat,
        "lon" to lon,
        "acc" to acc,
        "speed" to speed,
        "bearing" to bearing,
        "alt" to alt,
    )
}
