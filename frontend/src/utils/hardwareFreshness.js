export const HARDWARE_STALE_AFTER_MS = 10000

export function parseServerReceivedAt(reading) {
  const value = reading?.server_received_at
  if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

export function isHardwareReadingStale(reading, nowMs = Date.now(), thresholdMs = HARDWARE_STALE_AFTER_MS) {
  if (!reading) return false
  const receivedAt = parseServerReceivedAt(reading)
  if (!receivedAt) return true
  return nowMs - receivedAt.getTime() > thresholdMs
}
