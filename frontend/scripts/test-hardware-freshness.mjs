import assert from 'node:assert/strict'
import { isHardwareReadingStale, parseServerReceivedAt } from '../src/utils/hardwareFreshness.js'

const now = Date.parse('2026-12-28T12:00:20.000Z')
assert.equal(isHardwareReadingStale({ server_received_at: '2026-12-28T12:00:15.000Z' }, now), false)
assert.equal(isHardwareReadingStale({ server_received_at: '2026-12-28T12:00:09.999Z' }, now), true)
assert.equal(isHardwareReadingStale({ server_received_at: '2026-12-28T17:00:15.000+05:00' }, now), false)
assert.equal(isHardwareReadingStale({ server_received_at: 'not-a-date' }, now), true)
assert.equal(isHardwareReadingStale({ timestamp_ms: 2000 }, now), true)
assert.equal(parseServerReceivedAt({ server_received_at: '2026-12-28T17:00:15.000+05:00' }).toISOString(), '2026-12-28T12:00:15.000Z')
console.log('PASS server receipt freshness uses absolute UTC instants and marks missing/invalid receipt times stale')
