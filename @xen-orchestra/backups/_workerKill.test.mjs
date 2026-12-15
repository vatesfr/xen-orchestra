import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { parseDuration } from '@vates/parse-duration'

import { formatDelay, getKillDelay, workerKilledInfo } from './_workerKill.mjs'

// like the config of xo-server and of the proxy: `getDuration()` throws on a value it cannot parse
const configWith = value => ({
  getDuration(key) {
    assert.equal(key, 'backups.workerKillDelay')
    return parseDuration(value)
  },
})

describe('getKillDelay()', () => {
  it('reads backups.workerKillDelay', () => {
    assert.equal(getKillDelay(configWith('90s')), 90e3)
    assert.equal(getKillDelay(configWith('5 min')), 5 * 60e3)
  })

  it('gives no delay for 0, which disables the kill', () => {
    assert.equal(getKillDelay(configWith(0)), undefined)
  })

  it('gives 5 minutes for an invalid value, one under 1 minute or one out of the range of setTimeout()', () => {
    for (const value of ['5 minuts', -1, 59e3, 2 ** 31]) {
      assert.equal(getKillDelay(configWith(value)), 5 * 60e3, `with ${value}`)
    }
  })
})

describe('formatDelay()', () => {
  it('writes the delay in words', () => {
    assert.equal(formatDelay(5 * 60e3), '5 minutes')
    assert.equal(formatDelay(2e3), '2 seconds')
  })

  it('writes in seconds a delay that words would round', () => {
    assert.equal(formatDelay(90e3), '90 seconds')
  })
})

describe('workerKilledInfo()', () => {
  it('gives the info recorded on the run task before the kill', () => {
    assert.deepEqual(workerKilledInfo(5 * 60e3), {
      message: 'backup worker killed: nothing received from it for 5 minutes after the skip of the cleanup',
      data: { type: 'workerKilled', delay: 5 * 60e3 },
    })
  })
})
