package it.tdnet.edric.tracker.core

import org.junit.Assert.assertEquals
import org.junit.Test

class IdsTest {
    @Test fun batchId() = assertEquals("dev1_1700000000000", Ids.batch("dev1", 1_700_000_000_000L))
    @Test fun eventId() = assertEquals("dev1_5", Ids.event("dev1", 5L))
}
