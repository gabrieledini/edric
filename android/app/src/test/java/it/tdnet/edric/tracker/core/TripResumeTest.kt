package it.tdnet.edric.tracker.core

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class TripResumeTest {
    private val rome = ZoneId.of("Europe/Rome")
    private fun at(iso: String): Instant = LocalDateTime.parse(iso).atZone(rome).toInstant()
    private val started = at("2026-11-30T08:00:00").toEpochMilli()

    @Test fun resumesKilledTripSameDayInsideWindow() =
        assertTrue(TripResume.shouldResume("t1", started, recording = false, now = at("2026-11-30T09:00:00")))

    @Test fun noResumeWhenAlreadyRecording() =
        assertFalse(TripResume.shouldResume("t1", started, recording = true, now = at("2026-11-30T09:00:00")))

    @Test fun noResumeWithoutActiveTrip() =
        assertFalse(TripResume.shouldResume(null, started, recording = false, now = at("2026-11-30T09:00:00")))

    @Test fun noResumeAfterWindowCloses() =
        assertFalse(TripResume.shouldResume("t1", started, recording = false, now = at("2026-11-30T20:00:00")))

    @Test fun noResumeOnAnotherDay() =
        assertFalse(TripResume.shouldResume("t1", started, recording = false, now = at("2026-12-01T09:00:00")))
}
