package it.tdnet.edric.tracker.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class RecordingWindowTest {
    private val rome = ZoneId.of("Europe/Rome")
    private fun at(iso: String): Instant = LocalDateTime.parse(iso).atZone(rome).toInstant()

    @Test fun openAtSevenOnMonday() = assertTrue(RecordingWindow.isOpen(at("2026-11-30T07:00:00")))
    @Test fun closedJustBeforeSeven() = assertFalse(RecordingWindow.isOpen(at("2026-11-30T06:59:59")))
    @Test fun openAt1959() = assertTrue(RecordingWindow.isOpen(at("2026-11-30T19:59:59")))
    @Test fun closedAtTwenty() = assertFalse(RecordingWindow.isOpen(at("2026-11-30T20:00:00")))
    @Test fun openFridayNoon() = assertTrue(RecordingWindow.isOpen(at("2026-12-04T12:00:00")))
    @Test fun closedSaturday() = assertFalse(RecordingWindow.isOpen(at("2026-12-05T12:00:00")))
    @Test fun closedSunday() = assertFalse(RecordingWindow.isOpen(at("2026-12-06T12:00:00")))

    @Test fun mondayAfterDstUsesSummerOffset() {
        // 2026-03-30 07:00 Roma = 05:00 UTC
        assertTrue(RecordingWindow.isOpen(Instant.parse("2026-03-30T05:00:00Z")))
        assertTrue(RecordingWindow.isOpen(Instant.parse("2026-03-30T06:30:00Z")))
        assertFalse(RecordingWindow.isOpen(Instant.parse("2026-03-30T04:59:00Z")))
    }

    @Test fun closeOfIsTwentySameDay() =
        assertEquals(at("2026-11-30T20:00:00"), RecordingWindow.closeOf(at("2026-11-30T10:00:00")))

    @Test fun closeOfNullWhenClosed() = assertNull(RecordingWindow.closeOf(at("2026-12-05T10:00:00")))

    @Test fun zoneIsRome() = assertEquals(rome, RecordingWindow.ZONE)
}
