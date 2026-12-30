const test = require('node:test')
const assert = require('node:assert/strict')
const { LATEST_READING_SORT } = require('../controllers/hardwareController')
const { BOOT_KEYS, LEGACY_KEYS, ensureHardwareBootIndex } = require('../services/hardwareBootIndex')

test('latest reading query orders by server receipt time and stable id descending', () => {
  assert.deepEqual(LATEST_READING_SORT, { serverReceivedAt: -1, _id: -1 })
})

test('boot-aware migration creates the new unique key and removes only the old pair key', async () => {
  const actions = []
  const collection = {
    async indexes() {
      return [
        { name: '_id_', key: { _id: 1 }, unique: true },
        { name: 'deviceId_1_esp32TimestampMs_1', key: LEGACY_KEYS, unique: true },
      ]
    },
    async createIndex(keys, options) { actions.push({ action: 'create', keys, options }) },
    async dropIndex(name) { actions.push({ action: 'drop', name }) },
  }
  const result = await ensureHardwareBootIndex(collection)
  assert.equal(result.bootIndexReady, true)
  assert.equal(result.legacyUniqueIndexRemoved, true)
  assert.deepEqual(actions.map((item) => item.action), ['create', 'drop'])
  assert.deepEqual(actions[0].keys, BOOT_KEYS)
  assert.equal(actions[0].options.unique, true)
  assert.equal(actions[1].name, 'deviceId_1_esp32TimestampMs_1')
})
