// Keeps the task events of the backup runs started with `streamLogs`, so that a client which lost the stream of a run
// (network failure, XO restarted…) can follow it again from where it was, instead of seeing it interrupted while the
// proxy goes on running it.
//
// A run can be identified by the id given by the client which started it (`runJobId` for XO): after a restart, XO
// follows again only the run it started, not a later one.
//
// The events are numbered from 0, in the order they are streamed: a client which received `n` events follows the run
// again from the `n`-th one.
//
// A `property` event which does not change the value of the property (e.g. a progress emitted again after a delay)
// is neither kept nor streamed: it would not change the task log rebuilt by the client, and the runs of long
// transfers would otherwise keep thousands of them.

const isPrimitive = value => value === null || (typeof value !== 'object' && typeof value !== 'function')

class Run {
  // id given by the client which started the run, if any
  runJobId
  #ended = false
  #error
  #events = []
  // last primitive value of each property, by task and name
  #properties = new Map()
  // resolve functions of the followers waiting for the next event or for the end
  #waiters = []

  get ended() {
    return this.#ended
  }

  get nEvents() {
    return this.#events.length
  }

  push(event) {
    if (this.#ended) {
      return
    }
    if (event?.type === 'property') {
      const key = event.id + '\0' + event.name
      const { value } = event
      if (isPrimitive(value) && this.#properties.has(key) && Object.is(this.#properties.get(key), value)) {
        return
      }
      if (isPrimitive(value)) {
        this.#properties.set(key, value)
      } else {
        this.#properties.delete(key)
      }
    }
    this.#events.push(event)
    this.#wakeUp()
  }

  end(error) {
    if (this.#ended) {
      return
    }
    this.#ended = true
    this.#error = error
    this.#properties.clear()
    this.#wakeUp()
  }

  #wakeUp() {
    const waiters = this.#waiters
    this.#waiters = []
    waiters.forEach(resolve => resolve())
  }

  // yields the events from the `since`-th one, then the next ones until the end of the run
  async *follow(since = 0) {
    let i = since
    while (true) {
      const events = this.#events
      while (i < events.length) {
        yield events[i++]
      }
      if (this.#ended) {
        if (this.#error !== undefined) {
          throw this.#error
        }
        return
      }
      await new Promise(resolve => this.#waiters.push(resolve))
    }
  }
}

export class BackupRunLogs {
  // returns how long an ended run is kept, so that a client which lost the stream just before the end still gets it
  #getRetention
  // runs by job id: the proxy runs a job only once at a time
  #runs = new Map()
  #timers = new Set()

  /**
   * @param {object} opts
   * @param {() => number} opts.getRetention read when a run ends, the configuration can change in the meantime
   */
  constructor({ getRetention }) {
    this.#getRetention = getRetention
  }

  /**
   * Starts `runner(args, onLog)` and returns its events, from the first one.
   *
   * The run goes on, and its events are kept, if the returned iterator is not consumed until the end.
   *
   * @param {string|undefined} jobId
   * @param {(args: object, onLog: (event: object) => void) => Promise<unknown>} runner
   * @param {object} args
   * @param {object} [opts]
   * @param {string} [opts.runJobId] id of the run for the client which starts it, returned by `watch()`
   */
  start(jobId, runner, args, { runJobId } = {}) {
    const run = new Run()
    run.runJobId = runJobId

    // a run which is still going on keeps its events: the runner refuses to run the same job twice, and this attempt
    // only streams its error
    const previous = jobId === undefined ? undefined : this.#runs.get(jobId)
    const register = jobId !== undefined && (previous === undefined || previous.ended)
    if (register) {
      this.#runs.set(jobId, run)
    }

    new Promise(resolve => resolve(runner(args, event => run.push(event))))
      .then(
        () => run.end(),
        error => run.end(error)
      )
      .then(() => {
        if (register) {
          this.#forgetLater(jobId, run)
        }
      })

    return run.follow(0)
  }

  /**
   * Returns the events of the current or last run of a job, from the `since`-th one, then the next ones until its end.
   *
   * The first value is `{ type: 'watching', nEvents, runJobId }`, sent at once even when there is no new event,
   * `nEvents` being the number of events of the run so far, and `runJobId` the id given when it started, if any. It is
   * not an event of the run.
   *
   * @param {string} jobId
   * @param {number} [since]
   * @returns {AsyncIterableIterator<object>|undefined} `undefined` if the job has no known run
   */
  watch(jobId, since = 0) {
    const run = this.#runs.get(jobId)
    if (run === undefined) {
      return
    }
    return (async function* () {
      const header = { type: 'watching', nEvents: run.nEvents }
      if (run.runJobId !== undefined) {
        header.runJobId = run.runJobId
      }
      yield header
      yield* run.follow(since)
    })()
  }

  #forgetLater(jobId, run) {
    const timer = setTimeout(() => {
      this.#timers.delete(timer)
      if (this.#runs.get(jobId) === run) {
        this.#runs.delete(jobId)
      }
    }, this.#getRetention())
    timer.unref?.()
    this.#timers.add(timer)
  }

  clear() {
    this.#timers.forEach(clearTimeout)
    this.#timers.clear()
    this.#runs.clear()
  }
}
