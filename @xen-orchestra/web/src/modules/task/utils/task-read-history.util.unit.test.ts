import {
  getSpeedSeries,
  getTaskReadSamples,
  getValueAt,
  sumSamples,
  type ReadSample,
  type TaskTree,
} from '@/modules/task/utils/task-read-history.util.ts'
import { describe, expect, it } from 'vitest'

function createTask({ start = 0, status = 'success', properties = {}, tasks }: Partial<TaskTree> = {}): TaskTree {
  return { start, status, properties, tasks }
}

function createSource(bytesReadHistory: ReadSample[], { start = 0, status = 'success' }: Partial<TaskTree> = {}) {
  return createTask({ start, status, properties: { bytesReadHistory } })
}

describe('getValueAt', () => {
  const samples: ReadSample[] = [
    [10, 100],
    [20, 300],
  ]

  it('is 0 before the first sample', () => {
    expect(getValueAt(samples, 5)).toBe(0)
  })

  it('interpolates between two samples', () => {
    expect(getValueAt(samples, 15)).toBe(200)
  })

  it('keeps the last value after the last sample', () => {
    expect(getValueAt(samples, 50)).toBe(300)
  })
})

describe('sumSamples', () => {
  it('sums children whose samples are not aligned', () => {
    const a = {
      isPending: false,
      samples: [
        [0, 0],
        [10, 100],
        [20, 200],
      ] as ReadSample[],
    }
    const b = {
      isPending: false,
      samples: [
        [5, 0],
        [15, 50],
      ] as ReadSample[],
    }

    expect(sumSamples([a, b])).toEqual([
      [0, 0],
      [5, 50],
      [10, 125],
      [15, 200],
      [20, 250],
    ])
  })

  it('stops at the earliest latest sample of the running children', () => {
    const running = {
      isPending: true,
      samples: [
        [0, 0],
        [10, 100],
      ] as ReadSample[],
    }
    const ahead = {
      isPending: true,
      samples: [
        [0, 0],
        [12, 120],
      ] as ReadSample[],
    }
    const ended = {
      isPending: false,
      samples: [
        [0, 0],
        [5, 50],
      ] as ReadSample[],
    }

    const samples = sumSamples([running, ahead, ended])

    expect(samples.at(-1)).toEqual([10, 100 + 100 + 50])
  })

  it('resamples on a regular grid when there are too many samples', () => {
    const children = Array.from({ length: 10 }, (_, i) => ({
      isPending: false,
      samples: [
        [i, 0],
        [100 + i, 10],
      ] as ReadSample[],
    }))

    const samples = sumSamples(children, 5)

    expect(samples.map(([time]) => time)).toEqual([0, 27.25, 54.5, 81.75, 109])
    expect(samples.at(-1)).toEqual([109, 100])
  })
})

describe('getTaskReadSamples', () => {
  it('is empty when no source reports its history', () => {
    expect(getTaskReadSamples(createTask({ tasks: [createTask()] }))).toEqual([])
  })

  it('starts the history of a source from 0 at the start of its task', () => {
    const source = createSource(
      [
        [2_000, 50],
        [20_000, 200],
      ],
      { start: 1_000 }
    )

    expect(getTaskReadSamples(source)).toEqual([
      [1_000, 0],
      [2_000, 50],
      [20_000, 200],
    ])
  })

  it('sums the sources of the subtasks', () => {
    // backup VM > export > disks
    const root = createTask({
      tasks: [
        createTask({
          tasks: [
            createSource([
              [0, 0],
              [10_000, 1_000],
            ]),
            createSource([
              [0, 0],
              [10_000, 2_000],
            ]),
          ],
        }),
      ],
    })

    expect(getTaskReadSamples(root)).toEqual([
      [0, 0],
      [10_000, 3_000],
    ])
  })

  it('stops at the latest sample of a source still running', () => {
    const root = createTask({
      tasks: [
        createSource(
          [
            [0, 0],
            [5_000, 500],
          ],
          { status: 'pending' }
        ),
        createSource([
          [0, 0],
          [10_000, 1_000],
        ]),
      ],
    })

    expect(getTaskReadSamples(root).at(-1)).toEqual([5_000, 500 + 500])
  })

  it('does not count twice the subtasks of a source', () => {
    const source = createSource([
      [0, 0],
      [10_000, 1_000],
    ])
    source.tasks = [
      createSource([
        [0, 0],
        [10_000, 1_000],
      ]),
    ]

    expect(getTaskReadSamples(source).at(-1)).toEqual([10_000, 1_000])
  })

  it('ignores malformed samples', () => {
    const source = createTask({ properties: { bytesReadHistory: [[0, 0], 'foo', [10_000, 1_000]] } })

    expect(getTaskReadSamples(source)).toEqual([
      [0, 0],
      [10_000, 1_000],
    ])
  })
})

describe('getSpeedSeries', () => {
  it('computes the speed between consecutive samples with a small window', () => {
    expect(
      getSpeedSeries(
        [
          [0, 0],
          [2_000, 1_000],
          [4_000, 1_000],
          [5_000, 2_000],
        ],
        { minWindow: 1, maxPoints: Infinity }
      )
    ).toEqual([
      { timestamp: 2_000, value: 500 },
      { timestamp: 4_000, value: 0 },
      { timestamp: 5_000, value: 1_000 },
    ])
  })

  it('smooths a burst right after the start', () => {
    // 100 MB prefetched in 10 ms, then 10 MB/s for 60 s
    const samples: ReadSample[] = [
      [0, 0],
      [10, 100e6],
      ...Array.from({ length: 12 }, (_, i): ReadSample => [(i + 1) * 5_000, 100e6 + (i + 1) * 50e6]),
    ]

    const speeds = getSpeedSeries(samples).map(({ value }) => value)

    // no 10 GB/s spike: the sample right after the start is skipped, the burst is averaged since the start
    expect(Math.max(...speeds)).toBeLessThan(50e6)
    expect(speeds.at(-1)).toBe(10e6)
  })

  it('averages since the start while the window is growing', () => {
    expect(
      getSpeedSeries([
        [0, 0],
        [1_000, 500],
        [2_000, 2_000],
      ])
    ).toEqual([
      { timestamp: 1_000, value: 500 },
      { timestamp: 2_000, value: 1_000 },
    ])
  })

  it('draws a point for each sample from the first one', () => {
    // a source sampled every 5 s: a point at 5 s, a line at 10 s, then the sliding window
    const samples: ReadSample[] = [
      [0, 0],
      [5_000, 100e6],
      [10_000, 150e6],
      [15_000, 300e6],
    ]

    expect(getSpeedSeries(samples)).toEqual([
      { timestamp: 5_000, value: 20e6 },
      { timestamp: 10_000, value: 15e6 },
      { timestamp: 15_000, value: 20e6 },
    ])
  })

  it('ignores a series without duration', () => {
    expect(
      getSpeedSeries([
        [0, 0],
        [0, 10],
      ])
    ).toEqual([])
  })
})
