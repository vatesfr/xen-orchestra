import findKey from 'lodash/findKey.js'
import forEach from 'lodash/forEach.js'
import identity from 'lodash/identity.js'
import isEqual from 'lodash/isEqual.js'
import JSON5 from 'json5'
import map from 'lodash/map.js'
import mapValues from 'lodash/mapValues.js'
import mean from 'lodash/mean.js'
import sum from 'lodash/sum.js'
import uniq from 'lodash/uniq.js'
import zipWith from 'lodash/zipWith.js'
import { asyncEach } from '@vates/async-each'
import { BaseError } from 'make-error'
import { incorrectState } from 'xo-common/api-errors.js'
import { parseDateTime } from '@xen-orchestra/xapi'

export class FaultyGranularity extends BaseError {}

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

/**
 * Merge an incremental `rrd_updates` response into the previous one.
 *
 * Rows are ordered from the newest to the oldest. The update overlaps the
 * newest previous rows (`rrd_updates` includes the row at `start`): the update
 * wins. Rows older than `windowStart` are dropped to keep the same window as a
 * full fetch.
 *
 * @returns the merged response, or `undefined` if a full fetch is needed: the
 * step or the columns differ, or the host clock went backwards (its newest row
 * is older than the previous one)
 */
export function mergeRrdUpdates(previous, update, windowStart) {
  if (
    parseNumber(update.meta.step) !== parseNumber(previous.meta.step) ||
    !isEqual(update.meta.legend, previous.meta.legend) ||
    parseNumber(update.meta.end) < parseNumber(previous.data[0].t)
  ) {
    return
  }

  const data = update.data.slice()
  const oldest = data.length === 0 ? Infinity : parseNumber(data[data.length - 1].t)
  for (const row of previous.data) {
    const t = parseNumber(row.t)
    if (t < oldest && t >= windowStart) {
      data.push(row)
    }
  }

  return {
    ...update,
    meta: {
      ...update.meta,
      start: data.length === 0 ? update.meta.start : data[data.length - 1].t,
      rows: String(data.length),
    },
    data,
  }
}

const CLOCK_OFFSET_TTL = 60e3

// seconds a fetched RRD is kept after its validity (its step), so that clients
// refreshing up to every 2 minutes (e.g. the load balancer: every minute) only
// download the rows added since
const RRD_RETENTION = 130

// in low bandwidth mode, the stats of a host are refreshed at most once a
// minute: even when only the new rows are fetched, the legend is always sent
// (~80 bytes per metric, ~80 KiB for a host with 25 running VMs)
const LOW_BANDWIDTH_MIN_REFRESH_INTERVAL = 60

const getRefreshInterval = (xapi, step) =>
  xapi.lowBandwidth ? Math.max(step, LOW_BANDWIDTH_MIN_REFRESH_INTERVAL) : step

async function getServerTimestamp(xapi, hostRef) {
  return parseDateTime(await xapi.call('host.get_servertime', hostRef))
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
  //  json : last fetched RRD, to only download the rows added since
  //  timer : removes the entry when too old
  // }
  #hostCache = {}

  // cache offsets between each host's clock and ours, to avoid a
  // host.get_servertime call for every stats request (one per VM on the pool
  // dashboard)
  #clockOffsets = {}

  constructor() {
    this._statsByObject = {}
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

  _fetchRrdUpdates(xapi, host, step, start) {
    return xapi
      .getResource('/rrd_updates', {
        allowCompression: true,
        host,
        query: {
          cf: 'AVERAGE',
          host: 'true',
          interval: step,
          json: 'true',
          start,
        },
      })
      .then(response => response.body.text())
      .then(data => {
        let json
        try {
          // starting from XAPI 23.31, the response is valid JSON
          json = JSON.parse(data)
        } catch (_) {
          json = JSON5.parse(data)
        }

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
  }

  // get the RRD window starting at `windowStart`, only downloading the rows
  // added since `previous` (the last fetched RRD) when possible
  async _refreshRrd(xapi, host, step, windowStart, previous) {
    if (previous?.data?.length > 0) {
      // the two newest previous rows are fetched again: each plugin of the host
      // updates its own columns, a late one may have filled them since
      const start = Math.max(parseNumber(previous.data[0].t) - step, windowStart)
      const json = mergeRrdUpdates(previous, await this._fetchRrdUpdates(xapi, host, step, start), windowStart)
      if (json !== undefined) {
        return json
      }
    }
    return this._fetchRrdUpdates(xapi, host, step, windowStart)
  }

  _updateJsonCache(xapi, host, step, timestamp) {
    const byHost = (this.#hostCache[host.uuid] ??= {})
    const previous = byHost[step]
    clearTimeout(previous?.timer)

    // the previous RRD is not reused if the window went backwards (clock
    // change): it does not cover it
    const entry = { timestamp, json: timestamp >= previous?.timestamp ? previous.json : undefined }
    const remove = () => {
      clearTimeout(entry.timer)
      // only if it has not been updated
      if (byHost[step] === entry) {
        delete byHost[step]
      }
    }
    entry.value = this._refreshRrd(xapi, host, step, timestamp, entry.json).then(
      json => (entry.json = json),
      err => {
        remove()
        throw err
      }
    )

    // clear cache when too old
    entry.timer = setTimeout(remove, (getRefreshInterval(xapi, step) + RRD_RETENTION) * 1000)
    entry.timer.unref?.()

    byHost[step] = entry
  }

  _isCacheStale(xapi, hostUuid, step, timestamp) {
    const entry = this.#hostCache[hostUuid]?.[step]
    // cache is empty, too old, or from before a clock change
    return entry === undefined || Math.abs(timestamp - entry.timestamp) >= getRefreshInterval(xapi, step)
  }

  // Execute one http request on a XenServer for get stats
  // Return stats (Json format) or throws got exception
  _getJson(xapi, host, timestamp, step) {
    if (this._isCacheStale(xapi, host.uuid, step, timestamp)) {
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
