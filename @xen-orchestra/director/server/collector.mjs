// Showback collection: scrape XO OpenMetrics, account the time each allocation was held, hour by hour
import { config } from './config.mjs'
import { currentGrid, pool } from './db.mjs'
import { vmAllocations } from './openmetrics.mjs'
import { rate, tierFromTags } from './rating.mjs'
import { asService, scrapeMetrics } from './xo.mjs'

const HOUR = 3600_000

async function tierBySr() {
  const tiers = new Map()
  for (const sr of await asService('/srs?fields=id,uuid,tags')) {
    try {
      const tier = tierFromTags(sr.tags ?? [])
      if (tier !== undefined) {
        tiers.set(sr.uuid ?? sr.id, tier)
      }
    } catch (error) {
      // an SR with two tiers is an error, never silently priced (périmètre v1 §5.1)
      console.warn('collector: SR ignored', { sr: sr.id, error: error.message })
    }
  }
  return tiers
}

/** Split [from, to) on hour boundaries */
function* hourSlices(from, to) {
  let start = from
  while (start < to) {
    const hour = Math.floor(start / HOUR) * HOUR
    const end = Math.min(to, hour + HOUR)
    yield { hour: new Date(hour), hours: (end - start) / HOUR }
    start = end
  }
}

async function account(client, state, from, to, tiers, grid) {
  for (const { hour, hours } of hourSlices(from, to)) {
    const { vcpuHours, memoryGibHours, storageGibHours, cost } = rate(state, hours, tiers, grid.rates)
    await client.query(
      `INSERT INTO usage_hourly AS u (hour, vm_uuid, group_id, user_id, vm_name, grid_version, running_hours, vcpu_hours, memory_gib_hours, storage_gib_hours, cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (hour, vm_uuid) DO UPDATE SET
         vm_name = EXCLUDED.vm_name,
         running_hours = u.running_hours + EXCLUDED.running_hours,
         vcpu_hours = u.vcpu_hours + EXCLUDED.vcpu_hours,
         memory_gib_hours = u.memory_gib_hours + EXCLUDED.memory_gib_hours,
         cost = u.cost + EXCLUDED.cost,
         storage_gib_hours = (
           SELECT coalesce(jsonb_object_agg(k, coalesce((u.storage_gib_hours->>k)::float8, 0) + coalesce((EXCLUDED.storage_gib_hours->>k)::float8, 0)), '{}')
           FROM jsonb_object_keys(u.storage_gib_hours || EXCLUDED.storage_gib_hours) AS k
         )`,
      [
        hour,
        state.vmUuid,
        state.groupId,
        state.userId ?? null,
        state.vmName,
        grid.version,
        state.running ? hours : 0,
        vcpuHours,
        memoryGibHours,
        storageGibHours,
        cost,
      ]
    )
  }
}

export async function collectOnce(now = Date.now()) {
  const [vms, tiers, grid] = await Promise.all([
    scrapeMetrics().then(vmAllocations),
    tierBySr(),
    currentGrid(new Date(now)),
  ])
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query('SELECT vm_uuid, seen_at, state FROM vm_last_state FOR UPDATE')
    const last = new Map(rows.map(row => [row.vm_uuid, row]))

    // the state seen at the previous scrape is held until now; a long gap is capped
    for (const { vm_uuid: vmUuid, seen_at: seenAt, state } of last.values()) {
      const from = seenAt.getTime()
      const to = Math.min(now, from + config.maxGapSeconds * 1000)
      if (to > from) {
        await account(client, state, from, to, tiers, grid)
      }
      if (!vms.has(vmUuid)) {
        await client.query('DELETE FROM vm_last_state WHERE vm_uuid = $1', [vmUuid])
      }
    }
    for (const vm of vms.values()) {
      await client.query(
        `INSERT INTO vm_last_state (vm_uuid, seen_at, state) VALUES ($1, $2, $3)
         ON CONFLICT (vm_uuid) DO UPDATE SET seen_at = EXCLUDED.seen_at, state = EXCLUDED.state`,
        [vm.vmUuid, new Date(now), vm]
      )
    }
    await client.query('COMMIT')
    return { vms: vms.size, accounted: last.size }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export function startCollector() {
  const run = async () => {
    try {
      const result = await collectOnce()
      console.info('collector: done', result)
    } catch (error) {
      console.error('collector: failed', error)
    }
  }
  run()
  return setInterval(run, config.collectIntervalSeconds * 1000)
}
