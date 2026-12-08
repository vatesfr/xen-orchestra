'use strict'

const assert = require('node:assert').strict
const { AsyncLocalStorage } = require('node:async_hooks')

function alreadyEnded() {
  throw new Error('task has already ended')
}

const serializeErrors = errors => (Array.isArray(errors) ? errors.map(serializeError) : errors)

// Create a serializable object from an error.
//
// Otherwise some fields might be non-enumerable and missing from logs.
const serializeError = error => {
  return error instanceof Error
    ? {
        ...error, // Copy enumerable properties.
        cause: error.cause,
        code: error.code,
        errors: serializeErrors(error.errors), // supports AggregateError
        message: error.message,
        name: error.name,
        stack: error.stack,
      }
    : error
}

exports.serializeError = serializeError

// define a read-only, non-enumerable, non-configurable property
function define(object, property, value) {
  Object.defineProperty(object, property, { value })
}

const noop = Function.prototype

// aborts `controller` when `signal` is aborted, right away if it already is
//
// `signal.aborted` must be checked: the abort event of an already aborted signal is never dispatched again
function followSignal(signal, controller) {
  if (signal.aborted) {
    controller.abort(signal.reason)
  } else {
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true })
  }
}

const FAILURE = 'failure'
const PENDING = 'pending'
const SUCCESS = 'success'
exports.STATUS = { FAILURE, PENDING, SUCCESS }

// stored in the global context so that various versions of the library can interact.
const asyncStorageKey = '@vates/task@0'
const asyncStorage = global[asyncStorageKey] ?? (global[asyncStorageKey] = new AsyncLocalStorage())

const getTask = () => asyncStorage.getStore()

class Task {
  static get abortSignal() {
    const task = getTask()
    if (task !== undefined) {
      return task._abortController.signal
    }
  }

  // signal of the current task that stops its cleanup, see `abortCleanup()`
  static get cleanupSignal() {
    const task = getTask()
    if (task !== undefined) {
      return task._cleanupController?.signal
    }
  }

  static run(...args) {
    let opts = args[0]
    let fn
    if (typeof opts === 'object') {
      args.shift()
      fn = args[0]
    } else {
      fn = opts
      opts = undefined
    }
    args.shift()

    const thisArg = this !== Task ? this : undefined

    if (typeof fn !== 'function') {
      fn = this[fn]
    }

    return new Task(opts).run(() => fn.apply(thisArg, args))
  }

  static wrap(opts, fn) {
    // compatibility with @decorateWith
    if (typeof fn !== 'function') {
      ;[fn, opts] = [opts, fn]
    }

    return function taskRun() {
      return Task.run(typeof opts === 'function' ? opts.apply(this, arguments) : opts, () => fn.apply(this, arguments))
    }
  }

  // These properties should not be used outside the class
  //
  // To ensure compatibility between multiple versions of this lib, they are kept public for now
  _abortController = new AbortController()
  _cleanupController = new AbortController()
  _onProgress
  _skipSubtasksAfterAbort = false

  get id() {
    // Use a compact, sortable, string representation of the creation date,
    // and add a random part to differentiate tasks created at the same time
    //
    // Due to the padding, dates are sortable up to 5188-04-22T11:04:28.415Z
    return (this.id = Date.now().toString(36).padStart(9, '0') + '-' + Math.random().toString(36).slice(2))
  }
  set id(value) {
    define(this, 'id', value)
  }

  #startData

  #status = PENDING
  get status() {
    return this.#status
  }

  // `skipSubtasksAfterAbort` (root task only, inherited by its subtasks): a subtask created after the abort is
  // aborted right away, so the steps of an aborted task are skipped.
  //
  // `cleanup`: this subtask does not follow the abort of its parent, so that it still runs after an abort: it follows
  // its parent's cleanup signal instead, until the cleanup itself is stopped (see `abortCleanup()`).
  /**
   * @param {object} [opts]
   * @param {object} [opts.properties]
   * @param {(event: object) => void} [opts.onProgress]
   * @param {boolean} [opts.cleanup]
   * @param {boolean} [opts.skipSubtasksAfterAbort]
   */
  constructor({ properties, onProgress, cleanup = false, skipSubtasksAfterAbort = false } = {}) {
    this.#startData = { properties }

    // the parent signal this task's abort follows, once its own listener is registered
    let parentSignal
    if (onProgress !== undefined) {
      this._onProgress = onProgress
      this._skipSubtasksAfterAbort = skipSubtasksAfterAbort
    } else {
      const parent = getTask()
      if (parent !== undefined) {
        // `_skipSubtasksAfterAbort` is missing on a task created by an older version of this library
        this._skipSubtasksAfterAbort = parent._skipSubtasksAfterAbort === true

        // `_cleanupController` is missing on a task created by an older version of this library
        const parentCleanupSignal = parent._cleanupController?.signal
        if (parentCleanupSignal !== undefined) {
          followSignal(parentCleanupSignal, this._cleanupController)
        }

        parentSignal = cleanup ? parentCleanupSignal : parent._abortController.signal

        this._onProgress = parent._onProgress
        this.#startData.parentId = parent.id
      } else {
        this._onProgress = noop
      }
    }

    const { signal } = this._abortController
    signal.addEventListener('abort', () => {
      if (this.status === PENDING) {
        this.#maybeStart()

        this.#emit('abortionRequested', { reason: signal.reason })

        if (!this.#running) {
          this.#endedByAbort = true
          this.#end(FAILURE, signal.reason)
        }
      }
    })

    if (parentSignal !== undefined) {
      if (this._skipSubtasksAfterAbort) {
        // after the listener above: a task created under an aborted parent is aborted, and ended, right away (its
        // `run()` then rejects without calling its function), as if its parent had been aborted just after its creation
        followSignal(parentSignal, this._abortController)
      } else {
        parentSignal.addEventListener('abort', () => {
          this._abortController.abort(parentSignal.reason)
        })
      }
    }
  }

  abort(reason) {
    this._abortController.abort(reason)
  }

  // Stops the cleanup of the task: aborts its cleanup signal, hence the cleanup signal of its subtasks and the abort
  // signal of its running cleanup subtasks.
  //
  // It does not abort the task itself: call `abort()` first to do both.
  abortCleanup(reason) {
    this._cleanupController.abort(reason)
  }

  #emit(type, data) {
    assert.equal(this.#startData, undefined, 'task has not started yet')

    data.id = this.id
    data.timestamp = Date.now()
    data.type = type
    this._onProgress(data)
  }

  #end(status, result) {
    assert.equal(this.#status, PENDING)
    assert.equal(this.#running, false)

    if (result instanceof Error && result.toJSON === undefined) {
      result = serializeError(result)
    }

    this.#emit('end', { status, result })
    this._onProgress = alreadyEnded
    this.#status = status
  }

  failure(error) {
    this.#end(FAILURE, error)
  }

  info(message, data) {
    this.#emit('info', { data, message })
  }

  #maybeStart() {
    if (this.#startData !== undefined) {
      this.start()
    }
  }

  async run(fn) {
    const result = await this.runInside(fn)
    if (this.status === PENDING) {
      this.#end(SUCCESS, result)
    }
    return result
  }

  #endedByAbort = false
  #running = false
  async runInside(fn) {
    // aborted before it could run, either directly or because it was created under an aborted parent
    if (this.#endedByAbort) {
      throw this._abortController.signal.reason
    }

    assert.equal(this.status, PENDING)
    assert.equal(this.#running, false)
    this.#running = true

    this.#maybeStart()

    try {
      const result = await asyncStorage.run(this, fn, this)
      this.#running = false
      return result
    } catch (result) {
      this.#running = false
      this.#end(FAILURE, result)
      throw result
    }
  }

  set(name, value) {
    assert.equal(this.status, PENDING)

    this.#emit('property', { name, value })
  }

  start() {
    const startData = this.#startData
    assert.notEqual(startData, undefined, 'task has already started')

    this.#startData = undefined
    this.#emit('start', startData)
  }

  success(result) {
    this.#end(SUCCESS, result)
  }

  warning(message, data) {
    assert.equal(this.status, PENDING)

    this.#emit('warning', { data, message })
  }

  wrap(fn) {
    const task = this
    return function taskRun() {
      return task.run(() => fn.apply(this, arguments))
    }
  }

  wrapInside(fn) {
    const task = this
    return function taskRunInside() {
      return task.runInside(() => fn.apply(this, arguments))
    }
  }
}
exports.Task = Task

// setup static aliases
for (const name of ['info', 'set', 'warning']) {
  const method = Task.prototype[name]
  Task[name] = function () {
    const task = getTask()
    if (task !== undefined) {
      return method.apply(task, arguments)
    }
  }
}
