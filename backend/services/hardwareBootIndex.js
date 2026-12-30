const LEGACY_KEYS = { deviceId: 1, esp32TimestampMs: 1 }
const BOOT_KEYS = { deviceId: 1, bootId: 1, esp32TimestampMs: 1 }
const BOOT_INDEX_NAME = 'deviceId_1_bootId_1_esp32TimestampMs_1'

function sameKeys(actual, expected) {
  if (!actual) return false
  const actualKeys = Object.keys(actual)
  const expectedKeys = Object.keys(expected)
  return actualKeys.length === expectedKeys.length && expectedKeys.every((key) => actual[key] === expected[key])
}

async function ensureHardwareBootIndex(collection) {
  let indexes
  try {
    indexes = await collection.indexes()
  } catch (error) {
    if (error?.code !== 26 && error?.codeName !== 'NamespaceNotFound') throw error
    indexes = []
  }

  const bootIndexExists = indexes.some((index) => index.unique && sameKeys(index.key, BOOT_KEYS))
  if (!bootIndexExists) {
    await collection.createIndex(BOOT_KEYS, { unique: true, name: BOOT_INDEX_NAME })
  }

  const oldIndexes = indexes.filter((index) => index.unique && sameKeys(index.key, LEGACY_KEYS))
  for (const index of oldIndexes) {
    await collection.dropIndex(index.name)
  }
  return { bootIndexReady: true, legacyUniqueIndexRemoved: oldIndexes.length > 0 }
}

module.exports = { LEGACY_KEYS, BOOT_KEYS, BOOT_INDEX_NAME, ensureHardwareBootIndex }
