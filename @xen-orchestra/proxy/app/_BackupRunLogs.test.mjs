import assert from 'node:assert/strict'
import test from 'node:test'

import { BackupRunLogs } from './_BackupRunLogs.mjs'

const { describe, it, mock } = test

const collect = async iterable => {
  const values = []
  for await (const value of iterable) {
    values.push(value)
  }
  return values
}

// a runner whose events and end are driven by the test
const createRunner = () => {
  let onLog, resolveRun, rejectRun
  const runner = (args, onLog_) => {
    onLog = onLog_
    return new Promise((resolve, reject) => {
      resolveRun = resolve
      rejectRun = reject
    })
  }
  return {
    runner,
    emit: event => onLog(event),
    end: () => resolveRun(),
    fail: error => rejectRun(error),
  }
}

const tick = () => new Promise(resolve => setImmediate(resolve))

const start = { type: 'start', id: 'run', timestamp: 0 }
const end = { type: 'end', id: 'run', timestamp: 1, status: 'success' }

describe('BackupRunLogs', () => {
  it('streams the events of a run to its first client', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit, end: endRun } = createRunner()

    const events = runLogs.start('job', runner, {})
    emit(start)
    emit(end)
    endRun()

    assert.deepEqual(await collect(events), [start, end])
    runLogs.clear()
  })

  it('goes on keeping the events of a run whose client left, and replays them from where it was', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit, end: endRun } = createRunner()

    const first = runLogs.start('job', runner, {})
    emit(start)
    assert.deepEqual((await first.next()).value, start)
    // the client lost the stream
    await first.return()

    const info = { type: 'info', id: 'run', message: 'still running' }
    emit(info)
    await tick()

    const watched = runLogs.watch('job', 1)
    assert.deepEqual((await watched.next()).value, { type: 'watching', nEvents: 2 })
    emit(end)
    endRun()

    assert.deepEqual(await collect(watched), [info, end])
    runLogs.clear()
  })

  it('answers at once when a client watches a run without new events', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit, end: endRun } = createRunner()

    runLogs.start('job', runner, {})
    emit(start)

    const watched = runLogs.watch('job', 1)
    assert.deepEqual((await watched.next()).value, { type: 'watching', nEvents: 1 })

    endRun()
    assert.deepEqual(await collect(watched), [])
    runLogs.clear()
  })

  it('does not keep nor stream a property which keeps its value', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit, end: endRun } = createRunner()

    const events = runLogs.start('job', runner, {})
    const progress = value => ({ type: 'property', id: 'run', name: 'progress', value })
    emit(start)
    emit(progress(10))
    emit(progress(10))
    emit(progress(20))
    emit(end)
    endRun()

    assert.deepEqual(await collect(events), [start, progress(10), progress(20), end])
    assert.deepEqual(await collect(runLogs.watch('job')), [
      { type: 'watching', nEvents: 4 },
      start,
      progress(10),
      progress(20),
      end,
    ])
    runLogs.clear()
  })

  it('streams the error of a run which failed', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, fail } = createRunner()

    const events = runLogs.start('job', runner, {})
    fail(new Error('job is already running'))

    await assert.rejects(collect(events), { message: 'job is already running' })
    runLogs.clear()
  })

  it('keeps the events of a running job when it is started again', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit } = createRunner()

    runLogs.start('job', runner, {})
    emit(start)

    // the proxy refuses to run the same job twice
    const second = runLogs.start(
      'job',
      async () => {
        throw new Error('job is already running')
      },
      {}
    )
    await assert.rejects(collect(second), { message: 'job is already running' })

    const watched = runLogs.watch('job')
    assert.deepEqual((await watched.next()).value, { type: 'watching', nEvents: 1 })
    assert.deepEqual((await watched.next()).value, start)
    runLogs.clear()
  })

  it('forgets an ended run after the retention', async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
      const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
      const { runner, emit, end: endRun } = createRunner()

      await collect(
        (() => {
          const events = runLogs.start('job', runner, {})
          emit(start)
          emit(end)
          endRun()
          return events
        })()
      )
      await tick()

      mock.timers.tick(60e3 - 1)
      assert.notEqual(runLogs.watch('job'), undefined)
      mock.timers.tick(1)
      assert.equal(runLogs.watch('job'), undefined)
    } finally {
      mock.timers.reset()
    }
  })

  it('identifies a run by the id given by its client', async () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    const { runner, emit } = createRunner()

    runLogs.start('job', runner, {}, { runJobId: 'run-1' })
    emit(start)

    const watched = runLogs.watch('job')
    assert.deepEqual((await watched.next()).value, { type: 'watching', nEvents: 1, runJobId: 'run-1' })
    runLogs.clear()
  })

  it('does not know a job which never ran', () => {
    const runLogs = new BackupRunLogs({ getRetention: () => 60e3 })
    assert.equal(runLogs.watch('job'), undefined)
  })
})
