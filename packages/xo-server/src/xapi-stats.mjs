import findKey from 'lodash/findKey.js'
import forEach from 'lodash/forEach.js'
import identity from 'lodash/identity.js'
import JSON5 from 'json5'
import map from 'lodash/map.js'
import mapValues from 'lodash/mapValues.js'
import mean from 'lodash/mean.js'
import sum from 'lodash/sum.js'
import uniq from 'lodash/uniq.js'
import zipWith from 'lodash/zipWith.js'
import { asyncEach } from '@vates/async-each'
import { BaseError } from 'make-error'
import { createLogger } from '@xen-orchestra/log'
import { incorrectState } from 'xo-common/api-errors.js'
import { parseDateTime } from '@xen-orchestra/xapi'

export class FaultyGranularity extends BaseError {}

const log = createLogger('xo:xapi-stats')

// -------------------------------------------------------------------

// according to https://xapi-project.github.io/xen-api/metrics.html
// The values are stored at intervals of:
//  - 5 seconds for the past 10 minutes
//  - one minute for the past 2 hours
//  - one hour for the past week
//  - one day for the past year
const RRD_STEP_SECONDS = 5
const RRD_STEP_MINUTES = 60
const RRD_STEP_HOURS = 3600
const RRD_STEP_DAYS = 86400

const RRD_STEP_FROM_STRING = {
  seconds: RRD_STEP_SECONDS,
  minutes: RRD_STEP_MINUTES,
  hours: RRD_STEP_HOURS,
  days: RRD_STEP_DAYS,
}

// points = intervalInSeconds / step
const RRD_POINTS_PER_STEP = {
  [RRD_STEP_SECONDS]: 120,
  [RRD_STEP_MINUTES]: 120,
  [RRD_STEP_HOURS]: 168,
  [RRD_STEP_DAYS]: 366,
}

// -------------------------------------------------------------------
// Utils
// -------------------------------------------------------------------

function parseNumber(value) {
  // Starting from XAPI 23.31, numbers in the JSON payload are encoded as
  // strings to support NaN, Infinity and -Infinity
  if (typeof value === 'string') {
    const asNumber = +value
    if (isNaN(asNumber) && value !== 'NaN') {
      throw new Error('cannot parse number: ' + value)
    }
    value = asNumber
  }

  return isNaN(value) ? null : value
}

// Like parseNumber but keeps NaN as-is instead of returning null, so missing values
// can be stored in a typed array (where null would be coerced to 0). They are turned
// back into null when read, see computeValues.
function parseRrdValue(value) {
  if (typeof value === 'string') {
    const asNumber = +value
    if (isNaN(asNumber) && value !== 'NaN') {
      throw new Error('cannot parse number: ' + value)
    }
    return asNumber
  }
  return value
}

const CLOCK_OFFSET_TTL = 60e3

async function getServerTimestamp(xapi, hostRef) {
  return parseDateTime(await xapi.call('host.get_servertime', hostRef))
}

// Metrics fetched by default through the relay of an xo-proxy: strictly what
// day-to-day management displays. Others are added one by one in the
// configuration (`xapiStats.relayedMetrics`), with the names used in STATS.
const DEFAULT_RELAYED_METRICS = {
  host: ['cpus', 'load', 'memory', 'memoryFree', 'pifs'],
  vm: ['cpus', 'memory', 'memoryFree', 'vifs', 'xvds'],
}

// RegExp sources matching the RRD metrics of the selected STATS entries
function getRelayedPatterns(selection) {
  const patterns = {}
  for (const type of Object.keys(STATS)) {
    const sources = (patterns[type] = [])
    const add = entry => {
      const { test } = entry
      if (test === undefined) {
        Object.values(entry).forEach(add)
      } else if (typeof test === 'string') {
        sources.push(`^${test}$`)
      } else if (test instanceof RegExp) {
        sources.push(test.source)
      } else {
        sources.push(entry.relayPattern)
      }
    }
    for (const name of selection?.[type] ?? DEFAULT_RELAYED_METRICS[type]) {
      const entry = STATS[type][name]
      if (entry === undefined) {
        throw new Error(`unknown ${type} metric: ${name}, expected one of ${Object.keys(STATS[type]).join(', ')}`)
      }
      add(entry)
    }
  }
  return patterns
}

// -------------------------------------------------------------------
// Stats
// -------------------------------------------------------------------

/**
 * @param {{t: string, values: Float32Array}[]} dataRow
 * @param {number} legendIndex
 * @param {(value: number) => number} [transformValue]
 * @returns {(number | null)[]}
 */
const computeValues = (dataRow, legendIndex, transformValue = identity) =>
  dataRow.map(({ values }) => {
    const value = values[legendIndex]

    // missing/NaN values are stored as NaN (see parseRrdValue) and exposed as null
    if (Number.isNaN(value)) {
      return null
    }

    return transformValue(value)
  })

const combineStats = (stats, path, combineValues) => zipWith(...map(stats, path), (...values) => combineValues(values))

const testMetric = (test, type) =>
  typeof test === 'string' ? test === type : typeof test === 'function' ? test(type) : test.exec(type)

const findMetric = (metrics, metricType) => {
  let testResult
  let metric

  forEach(metrics, (current, key) => {
    if (current.test === undefined) {
      const newValues = findMetric(current, metricType)

      metric = newValues.metric
      if (metric !== undefined) {
        testResult = newValues.testResult
        return false
      }
    } else if ((testResult = testMetric(current.test, metricType))) {
      metric = current
      return false
    }
  })

  return { metric, testResult }
}

// -------------------------------------------------------------------

// The metrics:
//  test: can be a function, regexp or string, default to: currentKey
//  getPath: default to: () => currentKey
//  transformValue: default to: identity
const STATS = {
  host: {
    load: {
      test: 'loadavg',
    },
    memoryFree: {
      test: 'memory_free_kib',
      transformValue: value => value * 1024,
    },
    memory: {
      test: 'memory_total_kib',
      transformValue: value => value * 1024,
    },
    cpus: {
      test: /^cpu(\d+)$/,
      getPath: matches => ['cpus', matches[1]],
      transformValue: value => value * 1e2,
    },
    pifs: {
      rx: {
        test: /^pif_eth(\d+)_rx$/,
        getPath: matches => ['pifs', 'rx', matches[1]],
      },
      tx: {
        test: /^pif_eth(\d+)_tx$/,
        getPath: matches => ['pifs', 'tx', matches[1]],
      },
    },
    iops: {
      r: {
        test: /^iops_read_(\w+)$/,
        getPath: matches => ['iops', 'r', matches[1]],
      },
      w: {
        test: /^iops_write_(\w+)$/,
        getPath: matches => ['iops', 'w', matches[1]],
      },
      total: {
        test: /^iops_total_(\w+)$/,
        getPath: matches => ['iops', 'total', matches[1]],
      },
    },
    ioThroughput: {
      r: {
        test: /^io_throughput_read_(\w+)$/,
        getPath: matches => ['ioThroughput', 'r', matches[1]],
        transformValue: value => value * 2 ** 20,
      },
      w: {
        test: /^io_throughput_write_(\w+)$/,
        getPath: matches => ['ioThroughput', 'w', matches[1]],
        transformValue: value => value * 2 ** 20,
      },
      total: {
        test: /^io_throughput_total_(\w+)$/,
        getPath: matches => ['ioThroughput', 'total', matches[1]],
        transformValue: value => value * 2 ** 20, // MiB/s to bytes/s
      },
    },
    latency: {
      r: {
        test: /^read_latency_(\w+)$/,
        getPath: matches => ['latency', 'r', matches[1]],
        transformValue: value => value / 1e3,
      },
      w: {
        test: /^write_latency_(\w+)$/,
        getPath: matches => ['latency', 'w', matches[1]],
        transformValue: value => value / 1e3,
      },
      total: {
        test: /^latency_(\w+)$/,
        getPath: matches => ['latency', 'total', matches[1]],
        transformValue: value => value / 1e3,
      },
    },
    iowait: {
      test: /^iowait_(\w+)$/,
      getPath: matches => ['iowait', matches[1]],
    },
    hostload: {
      test: 'hostload',
    },
    memoryReclaimed: {
      test: 'memory_reclaimed',
      transformValue: value => value * 1024, // KiB to bytes
    },
    memoryReclaimedMax: {
      test: 'memory_reclaimed_max',
      transformValue: value => value * 1024, // KiB to bytes
    },
    runningVcpus: {
      test: 'running_vcpus',
    },
    pifsAggr: {
      rx: {
        test: 'pif_aggr_rx',
        getPath: () => ['pifsAggr', 'rx'],
      },
      tx: {
        test: 'pif_aggr_tx',
        getPath: () => ['pifsAggr', 'tx'],
      },
    },
  },
  vm: {
    memoryFree: {
      test: 'memory_internal_free',
      transformValue: value => value * 1024,
    },
    memory: {
      test: metricType => metricType.endsWith('memory'),
      relayPattern: 'memory$',
    },
    memoryTarget: {
      test: 'memory_target',
    },
    cpus: {
      test: /^cpu(\d+)$/,
      getPath: matches => ['cpus', matches[1]],
      transformValue: value => value * 1e2,
    },
    cpuUsage: {
      test: 'cpu_usage',
      transformValue: value => value * 1e2,
    },
    runstateFullrun: {
      test: 'runstate_fullrun',
      transformValue: value => value * 1e2,
    },
    runstateFullContention: {
      test: 'runstate_full_contention',
      transformValue: value => value * 1e2,
    },
    runstatePartialRun: {
      test: 'runstate_partial_run',
      transformValue: value => value * 1e2,
    },
    runstatePartialContention: {
      test: 'runstate_partial_contention',
      transformValue: value => value * 1e2,
    },
    runstateConcurrencyHazard: {
      test: 'runstate_concurrency_hazard',
      transformValue: value => value * 1e2,
    },
    runstateBlocked: {
      test: 'runstate_blocked',
      transformValue: value => value * 1e2,
    },
    vifs: {
      rx: {
        test: /^vif_(\d+)_rx$/,
        getPath: matches => ['vifs', 'rx', matches[1]],
      },
      tx: {
        test: /^vif_(\d+)_tx$/,
        getPath: matches => ['vifs', 'tx', matches[1]],
      },
    },
    vifErrors: {
      rx: {
        test: /^vif_(\d+)_rx_errors$/,
        getPath: matches => ['vifErrors', 'rx', matches[1]],
      },
      tx: {
        test: /^vif_(\d+)_tx_errors$/,
        getPath: matches => ['vifErrors', 'tx', matches[1]],
      },
    },
    xvds: {
      r: {
        test: /^vbd_xvd(.)_read$/,
        getPath: matches => ['xvds', 'r', matches[1]],
      },
      w: {
        test: /^vbd_xvd(.)_write$/,
        getPath: matches => ['xvds', 'w', matches[1]],
      },
    },
    iops: {
      r: {
        test: /^vbd_xvd(.)_iops_read$/,
        getPath: matches => ['iops', 'r', matches[1]],
      },
      w: {
        test: /^vbd_xvd(.)_iops_write$/,
        getPath: matches => ['iops', 'w', matches[1]],
      },
      total: {
        test: /^vbd_xvd(.)_iops_total$/,
        getPath: matches => ['iops', 'total', matches[1]],
      },
    },
    // value in ms converted to seconds to be consistent with other vbd values
    vbdLatency: {
      r: {
        test: /^vbd_xvd(.)_read_latency$/,
        getPath: matches => ['vbdLatency', 'r', matches[1]],
        transformValue: value => value / 1e3, // µs to ms
      },
      w: {
        test: /^vbd_xvd(.)_write_latency$/,
        getPath: matches => ['vbdLatency', 'w', matches[1]],
        transformValue: value => value / 1e3, // µs to ms
      },
    },
    ioThroughput: {
      r: {
        test: /^vbd_xvd(.)_io_throughput_read$/,
        getPath: matches => ['ioThroughput', 'r', matches[1]],
        transformValue: value => value * 2 ** 20,
      },
      w: {
        test: /^vbd_xvd(.)_io_throughput_write$/,
        getPath: matches => ['ioThroughput', 'w', matches[1]],
        transformValue: value => value * 2 ** 20,
      },
      total: {
        test: /^vbd_xvd(.)_io_throughput_total$/,
        getPath: matches => ['ioThroughput', 'total', matches[1]],
        transformValue: value => value * 2 ** 20,
      },
    },
    vbdAvgLatency: {
      test: /^vbd_xvd(.)_latency$/,
      getPath: matches => ['vbdAvgLatency', matches[1]],
      transformValue: value => value / 1e3, // µs to ms (for xo-web formatTime)
    },
    vbdIowait: {
      test: /^vbd_xvd(.)_iowait$/,
      getPath: matches => ['vbdIowait', matches[1]],
      transformValue: value => value * 1e2,
    },
    vbdInflight: {
      test: /^vbd_xvd(.)_inflight$/,
      getPath: matches => ['vbdInflight', matches[1]],
    },
    vbdAvgquSz: {
      test: /^vbd_xvd(.)_avgqu_sz$/,
      getPath: matches => ['vbdAvgquSz', matches[1]],
    },
  },
}

// -------------------------------------------------------------------

// RRD
// json: {
//   meta: {
//     start: Number,
//     step: Number,
//     end: Number,
//     rows: Number,
//     columns: Number,
//     legend: String[rows]
//   },
//   data: Item[columns] // Item = { t: Number, values: Number[rows] }
// }

export default class XapiStats {
  // hostCache => host uid => granularity =>  {
  //  timestamp
  //  value : promise or value
  // }
  #hostCache = {}

  // cache offsets between each host's clock and ours, to avoid a
  // host.get_servertime call for every stats request (one per VM on the pool
  // dashboard)
  #clockOffsets = {}

  #getRelayedMetrics

  constructor({ getRelayedMetrics } = {}) {
    this._statsByObject = {}
    this.#getRelayedMetrics = getRelayedMetrics
  }

  _fetchRrdUpdates(xapi, host, step, timestamp) {
    const direct = () =>
      xapi
        .getResource('/rrd_updates', {
          host,
          query: {
            cf: 'AVERAGE',
            host: 'true',
            interval: step,
            json: 'true',
            start: timestamp,
          },
        })
        .then(response => response.body.text())
        .then(data => {
          try {
            // starting from XAPI 23.31, the response is valid JSON
            return JSON.parse(data)
          } catch (_) {
            return JSON5.parse(data)
          }
        })

    if (!xapi.relayed) {
      return direct()
    }

    // the proxy fetches the RRD next to the host and only returns the metrics
    // we use: one round trip, a fraction of the size
    return xapi
      .relayCall('rrd_updates', {
        address: host.address,
        metrics: getRelayedPatterns(this.#getRelayedMetrics?.()),
        start: timestamp,
        step,
      })
      .catch(error => {
        log.warn('rrd_updates through the relay failed, falling back to a direct request', { error })
        return direct()
      })
  }

  async _getServerTimestamp(xapi, host) {
    const cached = this.#clockOffsets[host.uuid]
    if (cached !== undefined && Date.now() - cached.at < CLOCK_OFFSET_TTL) {
      return Math.floor((Date.now() + cached.offset) / 1e3)
    }

    const serverTimestamp = await getServerTimestamp(xapi, host.$ref)
    this.#clockOffsets[host.uuid] = { at: Date.now(), offset: serverTimestamp * 1e3 - Date.now() }
    return serverTimestamp
  }

  _updateJsonCache(xapi, host, step, timestamp) {
    const hostUuid = host.uuid
    this.#hostCache[hostUuid] = this.#hostCache[hostUuid] ?? {}
    const promise = this._fetchRrdUpdates(xapi, host, step, timestamp)
      .then(json => {
        const rows = json.data
        if (Array.isArray(rows)) {
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i]
            const { values } = row
            const floats = new Float32Array(values.length)
            for (let j = 0; j < values.length; j++) {
              floats[j] = parseRrdValue(values[j])
            }
            row.values = floats
          }
        }

        return json
      })
      .catch(err => {
        delete this.#hostCache[hostUuid][step]
        throw err
      })

    // clear cache when too old
    setTimeout(
      () => {
        // only if it has not been updated
        if (this.#hostCache[hostUuid]?.[step]?.timestamp === timestamp) {
          delete this.#hostCache[hostUuid][step]
        }
      },
      (step + 1) * 1000
    )

    this.#hostCache[hostUuid][step] = {
      timestamp,
      value: promise,
    }
  }

  _isCacheStale(hostUuid, step, timestamp) {
    const byHost = this.#hostCache[hostUuid]?.[step]
    // cache is empty or too old
    return byHost === undefined || byHost.timestamp + step <= timestamp
  }

  // Execute one http request on a XenServer for get stats
  // Return stats (Json format) or throws got exception
  _getJson(xapi, host, timestamp, step) {
    if (this._isCacheStale(host.uuid, step, timestamp)) {
      this._updateJsonCache(xapi, host, step, timestamp)
    }
    return this.#hostCache[host.uuid][step].value
  }

  async _getAndUpdateStats(xapi, { host, uuid, granularity }) {
    const step = granularity === undefined ? RRD_STEP_SECONDS : RRD_STEP_FROM_STRING[granularity]

    if (step === undefined) {
      throw new FaultyGranularity(
        `Unknown granularity: '${granularity}'. Use 'seconds', 'minutes', 'hours', or 'days'.`
      )
    }

    const currentTimeStamp = await this._getServerTimestamp(xapi, host)

    const maxDuration = step * RRD_POINTS_PER_STEP[step]

    // To avoid crossing over the boundary, we ask for one less step
    const optimumTimestamp = currentTimeStamp - maxDuration + step
    const json = await this._getJson(xapi, host, optimumTimestamp, step)
    const actualStep = parseNumber(json.meta.step)

    if (actualStep !== step) {
      throw new FaultyGranularity(`Unable to get the true granularity: ${actualStep}`)
    }
    let stepStats
    if (json.data.length > 0) {
      // fetched data is organized from the newest to the oldest
      // but this implementation requires it in the other direction
      const data = [...json.data]
      data.reverse()
      json.meta.legend.forEach((legend, index) => {
        const [, type, uuidInStat, metricType] = /^AVERAGE:([^:]+):(.+):(.+)$/.exec(legend)

        const metrics = STATS[type]
        if (metrics === undefined) {
          return
        }
        if (uuidInStat !== uuid) {
          return
        }

        const { metric, testResult } = findMetric(metrics, metricType)
        if (metric === undefined) {
          return
        }

        const endTimestamp = parseNumber(json.meta.end)
        if (stepStats === undefined || stepStats.endTimestamp !== endTimestamp) {
          stepStats = {
            endTimestamp,
            interval: actualStep,
            stats: {},
          }
        }

        const path = metric.getPath !== undefined ? metric.getPath(testResult) : [findKey(metrics, metric)]

        const lastKey = path.length - 1
        let metricStats = stepStats.stats
        path.forEach((property, key) => {
          if (key === lastKey) {
            metricStats[property] = computeValues(data, index, metric.transformValue)
            return
          }
          metricStats = metricStats[property] = metricStats[property] ?? {}
        })
      })
    }
    return (
      stepStats ?? {
        endTimestamp: currentTimeStamp,
        interval: step,
        stats: {},
      }
    )
  }

  getHostStats(xapi, hostId, granularity) {
    const host = xapi.getObject(hostId)
    return this._getAndUpdateStats(xapi, {
      host,
      uuid: host.uuid,
      granularity,
    })
  }

  async getPoolStats(xapi, granularity) {
    const hosts = xapi.objects.indexes.type.host ?? {}
    const hostsStats = {}

    await asyncEach(Object.keys(hosts), async hostId => {
      try {
        const stats = await this.getHostStats(xapi, hostId, granularity)
        hostsStats[hostId] = stats
      } catch (error) {
        hostsStats[hostId] = { error }
      }
    })

    return hostsStats
  }

  async getVmStats(xapi, vmId, granularity) {
    const vm = xapi.getObject(vmId)
    const host = vm.$resident_on
    if (!host) {
      throw incorrectState({
        actual: host,
        expected: '<host-uuid>',
        object: vm,
        property: 'resident_on',
      })
    }

    return this._getAndUpdateStats(xapi, {
      host,
      uuid: vm.uuid,
      granularity,
    })
  }

  async getSrStats(xapi, srId, granularity) {
    const sr = xapi.getObject(srId)

    const hostsStats = {}
    await Promise.all(
      map(uniq(map(sr.$PBDs, 'host')), hostId =>
        this.getHostStats(xapi, hostId, granularity).then(stats => {
          hostsStats[xapi.getObject(hostId).name_label] = stats
        })
      )
    )

    const srShortUUID = sr.uuid.slice(0, 8)
    return {
      interval: hostsStats[Object.keys(hostsStats)[0]].interval,
      endTimestamp: Math.max(...map(hostsStats, 'endTimestamp')),
      localTimestamp: Math.min(...map(hostsStats, 'localTimestamp')),
      stats: {
        iops: {
          r: combineStats(hostsStats, `stats.iops.r[${srShortUUID}]`, sum),
          w: combineStats(hostsStats, `stats.iops.w[${srShortUUID}]`, sum),
        },
        ioThroughput: {
          r: combineStats(hostsStats, `stats.ioThroughput.r[${srShortUUID}]`, sum),
          w: combineStats(hostsStats, `stats.ioThroughput.w[${srShortUUID}]`, sum),
        },
        latency: {
          r: combineStats(hostsStats, `stats.latency.r[${srShortUUID}]`, mean),
          w: combineStats(hostsStats, `stats.latency.w[${srShortUUID}]`, mean),
        },
        iowait: mapValues(hostsStats, `stats.iowait[${srShortUUID}]`),
      },
    }
  }
}
