package it.tdnet.edric.tracker.core

import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

/** Finestra in cui la registrazione è ammessa: lunedì–venerdì, 07:00 inclusa – 20:00 esclusa, ora di Roma. */
object RecordingWindow {
    val ZONE: ZoneId = ZoneId.of("Europe/Rome")
    private val OPEN: LocalTime = LocalTime.of(7, 0)
    private val CLOSE: LocalTime = LocalTime.of(20, 0)
    private val WEEKEND = setOf(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY)

    fun isOpen(at: Instant): Boolean {
        val local = at.atZone(ZONE)
        if (local.dayOfWeek in WEEKEND) return false
        val time = local.toLocalTime()
        return !time.isBefore(OPEN) && time.isBefore(CLOSE)
    }

    /** Le 20:00 dello stesso giorno se la finestra è aperta, altrimenti null. */
    fun closeOf(at: Instant): Instant? =
        if (!isOpen(at)) null
        else at.atZone(ZONE).toLocalDate().atTime(CLOSE).atZone(ZONE).toInstant()
}
