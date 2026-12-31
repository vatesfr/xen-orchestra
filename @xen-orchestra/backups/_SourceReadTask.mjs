import { Task } from '@vates/task'
import { MeteredDisk } from '@xen-orchestra/disk-transform'

const SPEED_INTERVAL = 5e3

// enough for a chart, small enough to be emitted every interval
const HISTORY_SIZE = 20

/**
 * Reports the reading of a source (a disk, a XVA) in its own task, child of the current task
 *
 * A source is read once, even when it is consumed by multiple writers, but from the async context of the writer
 * pulling the next block: the task is held here instead of relying on the current task
 *
 * Its lifecycle follows the source: started on the first read, ended when the source is exhausted, fails or is closed
 * early. A source never read (a step failing before the transfer, a disk without blocks) leaves no task
 *
 * The current reading speed, in bytes per second, is reported in the `speed` property every 5 seconds: it is 0 when
 * the source is stalled. The total number of bytes read is reported in the `bytesRead` property at the end, to compute
 * the average speed
 *
 * When the number of bytes to read is known, the `progress` property (a percentage) is reported with the speed
 *
 * The bytes read over time are reported with the speed in the `bytesReadHistory` property, to draw a chart: samples
 * (`[timestamp, bytesRead]`) covering the whole reading, at most `HISTORY_SIZE`, followed by the current value. The
 * interval between samples starts at the speed interval and doubles when the history is full: every other sample is
 * dropped, which loses resolution, not volume, as the values are cumulative
 *
 * Implements `ReadMeter` from `@xen-orchestra/disk-transform`
 */
export class SourceReadTask {
  #bytesRead = 0
  #bytesReadSinceLastSpeed = 0
  #bytesToRead
  #history = []
  #historyInterval = SPEED_INTERVAL
  #lastHistoryBytesRead
  #lastProgress
  #lastSpeed
  #speedInterval
  #task

  /**
   * @param {string} name of the task
   */
  constructor(name) {
    // created here to be a child of the current task, only started on the first read
    this.#task = new Task({ properties: { name } })
  }

  /**
   * @param {number} length number of bytes the source will produce
   */
  setBytesToRead(length) {
    this.#bytesToRead = length
  }

  /**
   * @param {number} length number of bytes read
   */
  onRead(length) {
    if (this.#speedInterval === undefined) {
      this.#task.start()
      this.#reportProgress()
      // on a timer instead of on read: a stalled source must report a speed of 0, not its last one
      this.#speedInterval = setInterval(() => this.#reportSpeed(), SPEED_INTERVAL)
      // must not keep the process alive if the source is never ended
      this.#speedInterval.unref()
    }

    // late reads, after the end, are never reported
    this.#bytesRead += length
    this.#bytesReadSinceLastSpeed += length
  }

  #reportSpeed() {
    const speed = Math.round((this.#bytesReadSinceLastSpeed * 1e3) / SPEED_INTERVAL)
    this.#bytesReadSinceLastSpeed = 0
    // a source stalled for a long time must not emit an event every interval
    if (speed !== this.#lastSpeed) {
      this.#lastSpeed = speed
      this.#task.set('speed', speed)
    }
    this.#reportProgress()
    this.#reportHistory()
  }

  /**
   * @param {boolean} [isFinal] always emits, the history then ends at the end of the reading
   */
  #reportHistory(isFinal = false) {
    const now = Date.now()
    const bytesRead = this.#bytesRead
    const sample = [now, bytesRead]

    const last = this.#history.at(-1)
    if (last === undefined || now - last[0] >= this.#historyInterval) {
      this.#history.push(sample)
      if (this.#history.length > HISTORY_SIZE) {
        // keep every other sample, and always the latest one
        this.#history = this.#history.filter((_, i, history) => i % 2 === 0 || i === history.length - 1)
        this.#historyInterval *= 2
      }
    }

    // a source stalled for a long time must not emit an event every interval: its flat part is recorded in the
    // history, emitted once the source resumes
    if (isFinal || bytesRead !== this.#lastHistoryBytesRead) {
      this.#lastHistoryBytesRead = bytesRead
      // a copy, ending with the current value: the history is updated after being emitted
      const history = this.#history.at(-1)[0] === now ? this.#history.slice(0, -1) : this.#history.slice()
      history.push(sample)
      this.#task.set('bytesReadHistory', history)
    }
  }

  /**
   * @param {number} [progress] defaults to the progress of the bytes read, never 100 before the end
   */
  #reportProgress(progress) {
    const bytesToRead = this.#bytesToRead
    if (!(bytesToRead > 0)) {
      return
    }
    progress ??= Math.min(99, Math.floor((this.#bytesRead * 100) / bytesToRead))
    if (progress !== this.#lastProgress) {
      this.#lastProgress = progress
      this.#task.set('progress', progress)
    }
  }

  /**
   * A source closed early is not a failure: its consumers stopped, they report their own errors
   *
   * @param {unknown} [error]
   */
  onEnd(error) {
    const task = this.#task
    // never started or already ended
    if (this.#speedInterval === undefined || task.status !== 'pending') {
      return
    }
    clearInterval(this.#speedInterval)
    task.set('bytesRead', this.#bytesRead)
    this.#reportHistory(true)
    if (error === undefined) {
      // the UI shows the progress of an ended task: a success is complete, even a source producing less than expected
      this.#reportProgress(100)
      task.success()
    } else {
      task.failure(error)
    }
  }
}

/**
 * Reports the reading of a disk of an incremental export in its own task, child of the current task
 *
 * The returned `MeteredDisk` only exposes the generic `Disk` interface: source specific methods (`useNbd()` for
 * example) must be called before
 *
 * @param {import('@xen-orchestra/disk-transform').Disk} disk
 * @param {{ name_label: string }} vdi
 */
export function meterDisk(disk, vdi) {
  return new MeteredDisk(disk, new SourceReadTask(`read disk ${vdi.name_label}`))
}
