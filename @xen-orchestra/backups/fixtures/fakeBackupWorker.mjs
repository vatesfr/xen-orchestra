// A backup worker for the tests of `runBackupWorker()`, driven by the data of its `run` message:
//
// - `onAbort`, what it does on an `abort` message:
//   - `'ignore'` (default): nothing, as a worker stuck in a step;
//   - `'result'`: sends a failure result, then disconnects, and exits;
//   - `'result-then-linger'`: sends a failure result, and disconnects only after `lingerMs`;
//   - `'heartbeat'`: sends the log `{ beat: i }` every `heartbeatMs`, `heartbeatCount` times, then nothing, as a worker
//     that merges, then gets stuck;
// - `end`, what it does once it has sent its PID:
//   - `'stay'` (default): nothing, it runs until killed or aborted;
//   - `'success'`: sends a success result, then disconnects after `lingerMs`;
//   - `'failure'`: sends a failure result, then disconnects after `lingerMs`;
//   - `'kill:<signal>'`: sends a last log, waits for it to be flushed, then kills itself with that signal;
//   - `'exit:<code>'`: sends a last log, waits for it to be flushed, then exits with that code;
// - `ignoreSigterm`: ignores SIGTERM.
//
// Every message it receives is sent back as the log `{ received: message }`.

const send = message => new Promise(resolve => process.send(message, resolve))

// the options of the `run` message used by the `abort` messages
let heartbeatCount = 0
let heartbeatMs = 0
let lingerMs = 0
let onAbort = 'ignore'

process.on('message', async message => {
  await send({ type: 'log', data: { received: message } })

  if (message.action === 'run') {
    const { end = 'stay', ignoreSigterm = false } = message.data
    ;({ heartbeatCount = 0, heartbeatMs = 0, lingerMs = 0, onAbort = 'ignore' } = message.data)

    if (ignoreSigterm) {
      process.on('SIGTERM', () => {})
    }

    await send({ type: 'log', data: { pid: process.pid } })

    if (end === 'success' || end === 'failure') {
      await send({ type: 'result', result: end === 'success' ? 'done' : { message: 'broken' }, status: end })
      setTimeout(() => process.disconnect(), lingerMs)
    } else if (end.startsWith('kill:')) {
      await send({ type: 'log', data: { last: true } })
      process.kill(process.pid, end.slice(5))
    } else if (end.startsWith('exit:')) {
      await send({ type: 'log', data: { last: true } })
      // eslint-disable-next-line n/no-process-exit
      process.exit(Number(end.slice(5)))
    }
  } else if (message.action === 'abort') {
    if (onAbort === 'result' || onAbort === 'result-then-linger') {
      await send({ type: 'result', result: { name: 'AbortError' }, status: 'failure' })
      setTimeout(() => process.disconnect(), onAbort === 'result' ? 0 : lingerMs)
    } else if (onAbort === 'heartbeat') {
      for (let i = 0; i < heartbeatCount; ++i) {
        await new Promise(resolve => setTimeout(resolve, heartbeatMs))
        await send({ type: 'log', data: { beat: i } })
      }
    }
  }
})
