package it.tdnet.edric.tracker.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PointBufferTest {
    private fun p(ts: Long) = TrackPoint(ts, 43.77, 11.25, 5f, 10f, 0f, 50.0)

    @Test fun returnsBatchOnFifthPoint() {
        val buf = PointBuffer()
        for (i in 0 until 4) assertNull(buf.add(p(i * 60_000L), i * 60_000L))
        val batch = buf.add(p(240_000L), 240_000L)
        assertEquals(listOf(0L, 60_000L, 120_000L, 180_000L, 240_000L), batch!!.map { it.ts })
        assertEquals(0, buf.size)
    }

    @Test fun dueForFlushAfterFiveMinutesFromFirstAdd() {
        val buf = PointBuffer()
        assertFalse(buf.dueForFlush(1_000_000L))
        buf.add(p(0), 1_000L)
        buf.add(p(60_000), 61_000L)
        assertFalse(buf.dueForFlush(1_000L + 299_999L))
        assertTrue(buf.dueForFlush(1_000L + 300_000L))
    }

    @Test fun ageRestartsAfterFlush() {
        val buf = PointBuffer()
        buf.add(p(0), 0L)
        buf.drain()
        buf.add(p(400_000), 400_000L)
        assertFalse(buf.dueForFlush(600_000L))
    }

    @Test fun drainEmptyReturnsEmptyList() = assertEquals(emptyList<TrackPoint>(), PointBuffer().drain())

    @Test fun drainReturnsAndClears() {
        val buf = PointBuffer()
        buf.add(p(0), 0L)
        buf.add(p(60_000), 60_000L)
        assertEquals(2, buf.drain().size)
        assertEquals(0, buf.size)
    }

    @Test fun freshness() {
        val now = 10_000_000L
        assertTrue(isFresh(now - 120_000, now))
        assertFalse(isFresh(now - 120_001, now))
        assertTrue(isFresh(now + 5_000, now))
    }

    @Test fun trackPointToMapKeys() {
        val m = p(42).toMap()
        assertEquals(setOf("ts", "lat", "lon", "acc", "speed", "bearing", "alt"), m.keys)
        assertEquals(42L, m["ts"])
    }

    @Test fun trackPointNullableFields() {
        val m = TrackPoint(1, 0.0, 0.0, null, null, null, null).toMap()
        assertNull(m["acc"])
        assertNull(m["alt"])
    }
}
