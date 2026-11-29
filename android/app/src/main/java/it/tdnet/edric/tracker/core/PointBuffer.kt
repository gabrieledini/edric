package it.tdnet.edric.tracker.core

/** Raccoglie i punti e decide quando inviarli: a [maxPoints] punti o dopo [maxAgeMs] dal primo. */
class PointBuffer(val maxPoints: Int = 5, val maxAgeMs: Long = 300_000) {
    private val points = mutableListOf<TrackPoint>()
    private var firstAddedAt: Long = 0

    val size: Int get() = points.size

    /** Aggiunge un punto; se il buffer è pieno restituisce il batch da inviare e si svuota. */
    fun add(p: TrackPoint, nowMs: Long): List<TrackPoint>? {
        if (points.isEmpty()) firstAddedAt = nowMs
        points.add(p)
        return if (points.size >= maxPoints) drain() else null
    }

    fun dueForFlush(nowMs: Long): Boolean = points.isNotEmpty() && nowMs - firstAddedAt >= maxAgeMs

    fun drain(): List<TrackPoint> {
        val out = points.toList()
        points.clear()
        return out
    }
}

/** Un fix è fresco se non è più vecchio di [maxAgeMs] rispetto a ora (FusedLocation può consegnare fix in cache). */
fun isFresh(fixTs: Long, nowMs: Long, maxAgeMs: Long = 120_000): Boolean = nowMs - fixTs <= maxAgeMs
