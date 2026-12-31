import type { XoTask } from '@vates/types'

/** `[timestamp, bytes read]`, cumulative */
export type ReadSample = [timestamp: number, bytesRead: number]

export type TaskTree = Pick<XoTask, 'start' | 'status' | 'properties'> & { tasks?: TaskTree[] }

type ReadHistory = { samples: ReadSample[]; isPending: boolean }

const DEFAULT_MAX_SAMPLES = 60

function isSample(sample: unknown): sample is ReadSample {
  return Array.isArray(sample) && typeof sample[0] === 'number' && typeof sample[1] === 'number'
}

// the `bytesReadHistory` property of a task reading a source (a disk, a XVA), see `SourceReadTask` in
// `@xen-orchestra/backups`
function getOwnSamples(task: TaskTree): ReadSample[] | undefined {
  const { bytesReadHistory } = task.properties

  if (!Array.isArray(bytesReadHistory)) {
    return undefined
  }

  const samples = bytesReadHistory.filter(isSample)

  // the source started from 0 when its task started
  const first = samples[0]
  if (first !== undefined && first[1] > 0 && task.start < first[0]) {
    samples.unshift([task.start, 0])
  }

  return samples
}

/**
 * Value of a cumulative series at `time`: 0 before its first sample, linear between two samples, the last value after
 */
export function getValueAt(samples: ReadSample[], time: number): number {
  const first = samples[0]
  const last = samples.at(-1)

  if (first === undefined || last === undefined || time < first[0]) {
    return 0
  }
  if (time >= last[0]) {
    return last[1]
  }

  // samples are sorted: find the first one after `time`
  let i = 1
  while (samples[i][0] <= time) {
    i++
  }
  const [t0, v0] = samples[i - 1]
  const [t1, v1] = samples[i]

  return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0)
}

/**
 * Sums the cumulative series of the children, whose samples are not aligned
 *
 * Each child is evaluated at the times of all the samples, interpolating between its own ones.
 *
 * A child still running only knows its value up to its latest sample: the sum stops at the earliest latest sample of
 * the running children, otherwise a child not reported yet would make the curve flatten then jump.
 */
export function sumSamples(children: ReadHistory[], maxSamples = DEFAULT_MAX_SAMPLES): ReadSample[] {
  let watermark = Infinity
  for (const { samples, isPending } of children) {
    const last = samples.at(-1)
    if (isPending && last !== undefined) {
      watermark = Math.min(watermark, last[0])
    }
  }

  let times = [...new Set(children.flatMap(({ samples }) => samples.map(([time]) => time)))]
    .filter(time => time <= watermark)
    .sort((a, b) => a - b)

  // many children: resample on a regular grid
  if (times.length > maxSamples) {
    const start = times[0]
    const step = (times[times.length - 1] - start) / (maxSamples - 1)
    times = Array.from({ length: maxSamples }, (_, i) => start + i * step)
  }

  return times.map(time => [time, children.reduce((sum, { samples }) => sum + getValueAt(samples, time), 0)])
}

function consolidate(task: TaskTree, maxSamples: number): ReadHistory | undefined {
  // not `end`: a task interrupted by a restart of xo-server has none
  const isPending = task.status === 'pending'
  const ownSamples = getOwnSamples(task)

  // a task reading a source: its subtasks are not visited, so the same bytes are never counted twice
  if (ownSamples !== undefined) {
    return { samples: ownSamples, isPending }
  }

  const children = (task.tasks ?? [])
    .map(subtask => consolidate(subtask, maxSamples))
    .filter(child => child !== undefined)

  return children.length === 0 ? undefined : { samples: sumSamples(children, maxSamples), isPending }
}

/**
 * Bytes read over time from the sources (disks, XVA) of a task and its subtasks, each source counted once whatever the
 * number of targets: cumulative samples, to draw a chart
 */
export function getTaskReadSamples(task: TaskTree, { maxSamples = DEFAULT_MAX_SAMPLES } = {}): ReadSample[] {
  return consolidate(task, maxSamples)?.samples ?? []
}

/**
 * Speed (per second) of a cumulative series, averaged over a sliding window ending at each sample
 *
 * Consecutive samples can be very close (the first read blocks, already prefetched, right after the start, or the
 * samples of different sources in a consolidated series): the speed between them is meaningless. The window lasts at
 * least `minWindow`, and at least `1 / maxPoints` of the whole series, so the chart has the same smoothness whatever
 * the duration.
 *
 * At the start of the series, the window grows from `minStartWindow` to `minWindow`, averaging since the start: the
 * chart does not wait for a whole window to draw its first points, and starts at the start of the reading.
 *
 * @param opts.minWindow in milliseconds
 * @param opts.minStartWindow in milliseconds
 */
export function getSpeedSeries(
  samples: ReadSample[],
  { minWindow = 10e3, minStartWindow = 1e3, maxPoints = 30 } = {}
): { timestamp: number; value: number }[] {
  const first = samples[0]
  const last = samples.at(-1)
  if (first === undefined || last === undefined || last[0] <= first[0]) {
    return []
  }

  const window = Math.max(minWindow, (last[0] - first[0]) / maxPoints)

  const series: { timestamp: number; value: number }[] = []
  // latest sample at least `window` before the current one, or the first one while the window is growing
  let start = 0
  for (let i = 1; i < samples.length; i++) {
    const [time, value] = samples[i]
    while (start + 1 < i && time - samples[start + 1][0] >= window) {
      start++
    }

    const [startTime, startValue] = samples[start]
    if (time - startTime >= minStartWindow) {
      series.push({ timestamp: time, value: ((value - startValue) * 1e3) / (time - startTime) })
    }
  }

  return series
}
