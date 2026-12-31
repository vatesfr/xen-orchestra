import assert from 'assert'
import getStream from 'get-stream'
import { asyncEach } from '@vates/async-each'
import { coalesceCalls } from '@vates/coalesce-calls'
import { createLogger } from '@xen-orchestra/log'
import { fromCallback, fromEvent, ignoreErrors, pRetry } from 'promise-toolbox'
import { limitConcurrency } from 'limit-concurrency-decorator'
import { parse } from 'xo-remote-parser'
import { pipeline } from 'stream'
import { randomBytes, randomUUID } from 'crypto'
import { synchronized } from 'decorator-synchronized'

import { withTimeout } from './utils'
import { basename, dirname, normalize as normalizePath } from './path'
import { createChecksumStream, validChecksumOfReadStream } from './checksum'
import { DEFAULT_ENCRYPTION_ALGORITHM, UNENCRYPTED_ALGORITHM, _getEncryptor } from './_encryptor'

const { info, warn } = createLogger('xo:fs:abstract')
export class NotImplementedError extends Error {
  constructor(message = 'Not implemented') {
    super(message)
    this.name = 'NotImplementedError'
    this.code = 'ENOTIMP'
  }
}

const checksumFile = file => file + '.checksum'
const computeRate = (hrtime, size) => {
  const seconds = hrtime[0] + hrtime[1] / 1e9
  return size / seconds
}

const getDataSize = data => {
  if (Array.isArray(data)) {
    return data.reduce((size, buffer) => size + Buffer.byteLength(buffer), 0)
  }

  return Buffer.byteLength(data)
}

const DEFAULT_TIMEOUT = 12e5 // 20 min
const DEFAULT_MAX_PARALLEL_OPERATIONS = 10

// size of the chunks of the file streams, same as the backup streams: with the 64 KiB of Node, each chunk costs a
// round trip to the thread pool, which limits a sequential read to about 1.5 GB/s
const DEFAULT_HIGH_WATER_MARK = 10 * 1024 * 1024

const ENCRYPTION_DESC_FILENAME = 'encryption.json'
const ENCRYPTION_METADATA_FILENAME = 'metadata.json'

// value of a remote option the remote URL does not set
const CONFIG_DEFAULTS = {
  diskFormat: 'vhd',
}

const WITH_LIMIT = [
  'closeFile',
  'copy',
  'getInfo',
  'getSizeOnDisk',
  'getLinkCount',
  'link',
  'list',
  'mkdir',
  'openFile',
  'outputFile',
  'read',
  'readFile',
  'rename',
  'rmdir',
  'truncate',
  'unlink',
  'write',
  'writeFile',
]

const WITH_RETRY = {
  _closeFile: {},
  _copy: {},
  _getInfo: {},
  _getLinkCount: {},
  _getSize: {},
  _link: {},
  _list: {},
  _mkdir: {},
  _openFile: {},
  _read: {},
  _readFile: {},
  _rename: {},
  _rmdir: {},
  _truncate: {},
  _unlink: {},
  _write: {},
  _writeFile: {
    updateArguments(error, [file, data, options]) {
      options = options ?? {}
      if (options.flags === 'wx' && error.code !== 'EEXIST') {
        options.flags = 'w'
      }
      return [file, data, options]
    },
  },
}

const WITH_TIMEOUT = [
  '_closeFile',
  '_createReadStream',
  '_getInfo',
  '_getLinkCount',
  '_getSize',
  '_link',
  '_list',
  '_rename',
  '_copy',
  '_rmdir',
  '_closeFile',
  '_openFile',
  '_createOutputStream',
]

const ignoreEnoent = error => {
  if (error == null || error.code !== 'ENOENT') {
    throw error
  }
}

const noop = Function.prototype

class PrefixWrapper {
  #prefix

  constructor(handler, prefix) {
    this.#prefix = prefix

    // cannot be a private field because used by methods dynamically added
    // outside of the class
    this._handler = handler
  }

  get type() {
    return this._handler.type
  }

  // necessary to remove the prefix from the path with `prependDir` option
  async list(dir, opts) {
    const entries = await this._handler.list(this._resolve(dir), opts)
    if (opts != null && opts.prependDir) {
      const n = this.#prefix.length
      entries.forEach((entry, i, entries) => {
        entries[i] = entry.slice(n)
      })
    }
    return entries
  }

  async link(existingPath, newPath) {
    return this._handler.link(this._resolve(existingPath), this._resolve(newPath))
  }

  rename(oldPath, newPath) {
    return this._handler.rename(this._resolve(oldPath), this._resolve(newPath))
  }

  // cannot be a private method because used by methods dynamically added
  // outside of the class
  _resolve(path) {
    return this.#prefix + normalizePath(path)
  }
}

export default class RemoteHandlerAbstract {
  #rawEncryptor

  get #encryptor() {
    if (this.#rawEncryptor === undefined) {
      throw new Error(`Can't access to encryptor before remote synchronization`)
    }
    return this.#rawEncryptor
  }

  getConfig(key) {
    const value = this._remote[key]
    if (value === undefined && key === 'diskFormat') {
      // handle legacy
      return this._remote.useVhdDirectory ? 'vhdDirectory' : 'vhd'
    }
    return value ?? CONFIG_DEFAULTS[key]
  }

  constructor(remote, options = {}) {
    if (remote.url === 'test://') {
      this._remote = remote
    } else {
      this._remote = { ...remote, ...parse(remote.url) }
      if (this._remote.type !== this.type) {
        throw new Error('Incorrect remote type')
      }
    }
    ;({
      highWaterMark: this._highWaterMark = DEFAULT_HIGH_WATER_MARK,
      timeout: this._timeout = DEFAULT_TIMEOUT,
      withLimit: this._withLimit = WITH_LIMIT,
      withTimeout: this._withTimeout = WITH_TIMEOUT,
      withRetry: this._withRetry = WITH_RETRY,
    } = options)

    this.#applySafeGuards(options)
  }

  _conditionRetry(error) {
    return ![
      'EEXIST',
      'EISDIR',
      'EMLINK',
      'ENOTEMPTY',
      'ENOENT',
      'ENOTDIR',
      'ENOTIMP',
      'ENOTSUP',
      'EPERM',
      'SystemInUse',
      'ERR_ASSERTION',
    ].includes(error?.code)
  }

  #applySafeGuards(options) {
    const sharedLimit = limitConcurrency(options.maxParallelOperations ?? DEFAULT_MAX_PARALLEL_OPERATIONS)

    this._forget = coalesceCalls(this._forget)
    this._sync = coalesceCalls(this._sync)

    this._withLimit.forEach(functionName => {
      if (this[functionName] !== undefined) {
        this[functionName] = sharedLimit(this[functionName])
      }
    })

    this._withTimeout.forEach(functionName => {
      if (this[functionName] !== undefined) {
        this[functionName] = withTimeout(this[functionName], DEFAULT_TIMEOUT)
      }
    })

    Object.entries(this._withRetry).forEach(([functionName, retryOpts]) => {
      if (this[functionName] !== undefined) {
        // adding the retry on the top level method won't
        // cover when _functionName are called internally
        this[functionName] = pRetry.wrap(this[functionName], {
          delays: [100, 200, 500, 1000, 2000],
          // these errors should not change on retry
          when: err => this._conditionRetry(err),
          onRetry(error) {
            warn('retrying method on fs ', {
              method: functionName,
              attemptNumber: this.attemptNumber,
              delay: this.delay,
              error,
              file: this.arguments?.[0],
              retryOpts,
            })
            if (retryOpts.updateArguments) {
              warn('updating arguments ', {
                method: functionName,
                attemptNumber: this.attemptNumber,
              })
              this.arguments = retryOpts.updateArguments(error, this.arguments)
            }
          },
        })
      }
    })
  }

  // Public members
  //
  // Should not be called directly because:
  // - some concurrency limits may be applied which may lead to deadlocks
  // - some preprocessing may be applied on parameters that should not be done multiple times (e.g. prefixing paths)

  get type() {
    throw new NotImplementedError()
  }

  addPrefix(prefix) {
    prefix = normalizePath(prefix)
    return prefix === '/' ? this : new PrefixWrapper(this, prefix)
  }

  async createReadStream(file, { checksum = false, ignoreMissingChecksum = false, ...options } = {}) {
    if (options.end !== undefined || options.start !== undefined) {
      assert.strictEqual(this.isEncrypted, false, `Can't read part of a file when encryption is active ${file}`)
    }
    if (typeof file === 'string') {
      file = normalizePath(file)
    }

    let stream = await this._createReadStream(file, { ...options, highWaterMark: this._highWaterMark })
    // detect early errors
    await fromEvent(stream, 'readable')

    if (checksum) {
      try {
        const path = typeof file === 'string' ? file : file.path
        const checksum = await this._readFile(checksumFile(path), { flags: 'r' })

        const { length } = stream
        stream = validChecksumOfReadStream(stream, String(checksum).trim())
        stream.length = length
      } catch (error) {
        if (!(ignoreMissingChecksum && error.code === 'ENOENT')) {
          throw error
        }
      }
    }

    if (this.isEncrypted) {
      stream = this.#encryptor.decryptStream(stream)
    }

    // try to add the length prop if missing and not a range stream
    if (stream.length === undefined && options.end === undefined && options.start === undefined) {
      try {
        if (this.isEncrypted) {
          stream.maxStreamLength = await this.getSizeOnDisk(file)
        } else {
          stream.length = await this._getSize(file)
        }
      } catch (error) {
        // ignore errors
      }
    }

    return stream
  }

  /**
   * write a stream to a file using a temporary file
   * on immutable remote it won't use a temp file since it won't be able to delete /rename it
   *
   * @param {string} path
   * @param {ReadableStream} input
   * @param {object} [options]
   * @param {boolean|string} [options.checksum=true] - whether to compute and store the checksum of the stored data,
   *   or this checksum itself when it is already known (an unencrypted file copied from another remote): it is then
   *   stored as is, without reading the data
   * @param {number} [options.dirMode]
   * @param {(this: RemoteHandlerAbstract, path: string) => Promise<undefined>} [options.validator] Function that will be called before the data is commited to the remote, if it fails, file should not exist
   */
  async outputStream(path, input, { checksum = true, dirMode, maxStreamLength, streamLength, validator } = {}) {
    path = normalizePath(path)
    const knownChecksum = typeof checksum === 'string' ? checksum : undefined
    if (knownChecksum !== undefined) {
      // the checksum is the one of the stored data, which are different once encrypted
      assert.strictEqual(this.isEncrypted, false, `a known checksum can't be used on an encrypted remote for ${path}`)
    }
    let checksumStream
    info('will output stream ', { path, streamLength, maxStreamLength, isEncrypted: this.isEncrypted })
    if (this.isEncrypted) {
      info('stream is encrypted', { path, streamLength, maxStreamLength })
      const overhead = this.#encryptor.ivLength + this.#encryptor.authTagLength
      if (streamLength !== undefined) streamLength += overhead
      if (maxStreamLength !== undefined) maxStreamLength += overhead
      info('stream is updated ', { path, streamLength, maxStreamLength, overhead })
    }
    input = this.#encryptor.encryptStream(input)
    if (checksum === true) {
      checksumStream = createChecksumStream()
      pipeline(input, checksumStream, noop)
      input = checksumStream
    }
    await this._outputStream(path, input, {
      dirMode,
      maxStreamLength,
      streamLength,
      validator,
    })
    if (checksum) {
      // using _outputFile means the checksum will NOT be encrypted
      // it is by design to allow checking of encrypted files without the key
      await this._outputFile(checksumFile(path), knownChecksum ?? (await checksumStream.checksum), {
        dirMode,
        flags: 'wx',
      })
    }
  }

  // Free the resources possibly dedicated to put the remote at work, when it
  // is no longer needed
  //
  // FIXME: Some handlers are implemented based on system-wide mechanisms (such
  // as mount), forgetting them might breaking other processes using the same
  // remote.
  @synchronized()
  async forget() {
    await this._forget()
  }

  async getInfo() {
    return this._getInfo()
  }

  // returns the real size occupied by an unencrypted file
  // encrypted files have metadata and padding that blur the real size
  async getSize(file) {
    assert.strictEqual(this.isEncrypted, false, `Can't compute size of an encrypted file ${file}`)
    return this.getSizeOnDisk(file)
  }

  async __getLinkCount(file) {
    return this._getLinkCount(normalizePath(file)).catch(error => {
      if (error.code === 'ENOENT') {
        return 0
      }
      throw error
    })
  }

  async getSizeOnDisk(file) {
    return this._getSize(typeof file === 'string' ? normalizePath(file) : file)
  }

  async #link(existingPath, newPath, createTree = true) {
    try {
      await this._link(existingPath, newPath)
    } catch (error) {
      // ENOENT can be a missing target directory OR a missing source
      if (error.code === 'ENOENT' && createTree) {
        await this._mktree(dirname(newPath))
        return this.#link(existingPath, newPath, false)
      }
      throw error
    }
  }

  async __link(existingPath, newPath) {
    return this.#link(normalizePath(existingPath), normalizePath(newPath))
  }

  async __list(dir, { filter, ignoreMissing = false, prependDir = false } = {}) {
    try {
      const virtualDir = normalizePath(dir)
      dir = normalizePath(dir)

      let entries = await this._list(dir)
      if (filter !== undefined) {
        entries = entries.filter(filter)
      }

      if (prependDir) {
        entries.forEach((entry, i) => {
          entries[i] = virtualDir + '/' + entry
        })
      }

      return entries
    } catch (error) {
      if (ignoreMissing && error?.code === 'ENOENT') {
        return []
      }
      throw error
    }
  }

  async lock(path) {
    path = normalizePath(path)
    return { dispose: await this._lock(path) }
  }

  async mktree(dir, { mode } = {}) {
    await this._mktree(normalizePath(dir), { mode })
  }

  // data can be an array of buffers, the file is then their concatenation
  async outputFile(file, data, { dirMode, flags = 'wx' } = {}) {
    // the encrypted parts are not concatenated when the handler can write them as is
    let encryptedData = this._writesBufferArrays
      ? this.#encryptor.encryptDataParts(data)
      : this.#encryptor.encryptData(data)
    if (Array.isArray(encryptedData) && !this._writesBufferArrays) {
      encryptedData = Buffer.concat(encryptedData)
    }
    await this._outputFile(normalizePath(file), encryptedData, { dirMode, flags })
    return getDataSize(encryptedData)
  }

  async read(file, buffer, position) {
    assert.strictEqual(this.isEncrypted, false, `Can't read part of an encrypted file ${file}`)
    return this._read(typeof file === 'string' ? normalizePath(file) : file, buffer, position)
  }

  async __readFile(file, { flags = 'r' } = {}) {
    const data = await this._readFile(normalizePath(file), { flags })
    return this.#encryptor.decryptData(data)
  }

  async #rename(oldPath, newPath, { checksum }, createTree = true) {
    try {
      let p = this._rename(oldPath, newPath)
      if (checksum) {
        p = Promise.all([p, this._rename(checksumFile(oldPath), checksumFile(newPath))])
      }
      await p
    } catch (error) {
      // ENOENT can be a missing target directory OR a missing source
      if (error.code === 'ENOENT' && createTree) {
        await this._mktree(dirname(newPath))
        return this.#rename(oldPath, newPath, { checksum }, false)
      }
      throw error
    }
  }

  __rename(oldPath, newPath, { checksum = false } = {}) {
    return this.#rename(normalizePath(oldPath), normalizePath(newPath), { checksum })
  }

  async __copy(oldPath, newPath, { checksum = false } = {}) {
    oldPath = normalizePath(oldPath)
    newPath = normalizePath(newPath)

    let p = this._copy(oldPath, newPath)
    if (checksum) {
      p = Promise.all([p, this._copy(checksumFile(oldPath), checksumFile(newPath))])
    }
    return p
  }

  async rmdir(dir) {
    await this._rmdir(normalizePath(dir)).catch(ignoreEnoent)
  }

  async rmtree(dir) {
    await this._rmtree(normalizePath(dir))
  }

  // Asks the handler to sync the state of the effective remote with its
  // metadata
  //
  // This method MUST ALWAYS be called before using the handler.
  @synchronized()
  async sync() {
    await this._sync()
    try {
      await this.#checkMetadata()
    } catch (error) {
      await this._forget()
      throw error
    }
  }

  async #canWriteMetadata() {
    const list = await this.__list('/', {
      filter: e => !e.startsWith('.') && e !== ENCRYPTION_DESC_FILENAME && e !== ENCRYPTION_METADATA_FILENAME,
    })
    return list.length === 0
  }

  async #createMetadata() {
    const encryptionAlgorithm = this._remote.encryptionKey === undefined ? 'none' : DEFAULT_ENCRYPTION_ALGORITHM
    this.#rawEncryptor = _getEncryptor(encryptionAlgorithm, this._remote.encryptionKey)

    await Promise.all([
      this._writeFile(normalizePath(ENCRYPTION_DESC_FILENAME), JSON.stringify({ algorithm: encryptionAlgorithm }), {
        flags: 'w',
      }), // not encrypted
      this.__writeFile(ENCRYPTION_METADATA_FILENAME, `{"random":"${randomUUID()}"}`, { flags: 'w' }), // encrypted
    ])
  }

  async #checkMetadata() {
    let encryptionAlgorithm = 'none'
    let data
    try {
      // this file is not encrypted
      data = await this._readFile(normalizePath(ENCRYPTION_DESC_FILENAME))
      const json = JSON.parse(data)
      encryptionAlgorithm = json.algorithm
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
      encryptionAlgorithm = this._remote.encryptionKey === undefined ? 'none' : DEFAULT_ENCRYPTION_ALGORITHM
    }

    try {
      this.#rawEncryptor = _getEncryptor(encryptionAlgorithm, this._remote.encryptionKey)
      // this file is encrypted
      const data = await this.__readFile(ENCRYPTION_METADATA_FILENAME)
      JSON.parse(data)
    } catch (error) {
      // can be enoent, bad algorithm, or broken json ( bad key or algorithm)
      if (encryptionAlgorithm !== 'none') {
        if (await this.#canWriteMetadata()) {
          // any other error , but on empty remote => update with remote settings

          info('will update metadata of this remote')
          return this.#createMetadata()
        } else {
          // to add a new encrypted fs remote, the remote directory must be empty; otherwise, metadata.json is not created
          if (error.code === 'ENOENT' && error.path.includes('metadata.json')) {
            throw new Error('Remote directory must be empty.')
          }

          warn(
            `The encryptionKey settings of this remote does not match the key used to create it. You won't be able to read any data from this remote`,
            { error }
          )
          // will probably send a ERR_OSSL_EVP_BAD_DECRYPT if key is incorrect
          throw error
        }
      }
    }
  }

  async test() {
    const SIZE = 1024 * 1024 * 10
    const testFileName = normalizePath(`${Date.now()}.test`)
    const data = await fromCallback(randomBytes, SIZE)
    let step = 'write'
    try {
      const writeStart = process.hrtime()
      await this._outputFile(testFileName, data, { flags: 'wx' })
      const writeDuration = process.hrtime(writeStart)

      step = 'read'
      const readStart = process.hrtime()
      const read = await this._readFile(testFileName, { flags: 'r' })
      const readDuration = process.hrtime(readStart)

      if (!data.equals(read)) {
        throw new Error('output and input did not match')
      }
      return {
        success: true,
        writeRate: computeRate(writeDuration, SIZE),
        readRate: computeRate(readDuration, SIZE),
      }
    } catch (error) {
      warn(`error while testing the remote at step ${step}`, { error })
      return {
        success: false,
        step,
        file: testFileName,
        error,
      }
    } finally {
      ignoreErrors.call(this._unlink(testFileName))
    }
  }

  async truncate(file, len) {
    await this._truncate(file, len)
  }

  async __unlink(file, { checksum = true } = {}) {
    file = normalizePath(file)

    if (checksum) {
      ignoreErrors.call(this._unlink(checksumFile(file)))
    }

    await this._unlink(file).catch(ignoreEnoent)
  }

  async write(file, buffer, position) {
    assert.strictEqual(this.isEncrypted, false, `Can't write part of a file with encryption ${file}`)
    await this._write(typeof file === 'string' ? normalizePath(file) : file, buffer, position)
  }

  async __writeFile(file, data, { flags = 'wx' } = {}) {
    const encryptedData = this.#encryptor.encryptData(data)
    await this._writeFile(normalizePath(file), encryptedData, { flags })
    return getDataSize(encryptedData)
  }

  // Methods that can be called by private methods to avoid parallel limit on public methods

  async __closeFile(fd) {
    await this._closeFile(fd.fd)
  }

  async __mkdir(dir, { mode } = {}) {
    dir = normalizePath(dir)

    try {
      await this._mkdir(dir, { mode })
    } catch (error) {
      if (error == null || error.code !== 'EEXIST') {
        throw error
      }

      // this operation will throw if it's not already a directory
      await this._list(dir)
    }
  }

  async __openFile(path, flags) {
    path = normalizePath(path)

    return {
      fd: await this._openFile(path, flags),
      path,
    }
  }

  async _closeFile(fd) {
    throw new NotImplementedError()
  }

  async _createOutputStream(file, { dirMode, ...options } = {}) {
    try {
      return await this._createWriteStream(file, { ...options, highWaterMark: this._highWaterMark })
    } catch (error) {
      if (typeof file !== 'string' || error.code !== 'ENOENT') {
        throw error
      }
    }

    await this._mktree(dirname(file), { mode: dirMode })
    return this._createOutputStream(file, options)
  }

  async _createReadStream(file, options) {
    throw new NotImplementedError()
  }

  // createWriteStream takes highWaterMark as option even if it's not documented.
  // Source: https://stackoverflow.com/questions/55026306/how-to-set-writeable-highwatermark
  async _createWriteStream(file, options) {
    throw new NotImplementedError()
  }

  // called to finalize the remote
  async _forget() {}

  async _getInfo() {
    return {}
  }

  async _lock(path) {
    return () => Promise.resolve()
  }

  async _getLinkCount(path) {
    throw new NotImplementedError()
  }

  async _getSize(file) {
    throw new NotImplementedError()
  }

  async _link(existingPath, newPath) {
    throw new NotImplementedError()
  }

  async _list(dir) {
    throw new NotImplementedError()
  }

  async _mkdir(dir) {
    throw new NotImplementedError()
  }

  async _mktree(dir, { mode } = {}) {
    try {
      return await this.__mkdir(dir, { mode })
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
    }

    await this._mktree(dirname(dir), { mode })
    return this._mktree(dir, { mode })
  }

  async _openFile(path, flags) {
    throw new NotImplementedError()
  }

  async _outputFile(file, data, { dirMode, flags }) {
    try {
      return await this._writeFile(file, data, { flags })
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error
      }
    }

    await this._mktree(dirname(file), { mode: dirMode })
    return this._outputFile(file, data, { flags })
  }

  async _outputStream(path, input, { dirMode, validator }) {
    const tmpPath = this.isImmutable() ? path : `${dirname(path)}/.${Date.now()}.${basename(path)}`
    const output = await this._createOutputStream(tmpPath, {
      dirMode,
      flags: 'wx',
    })
    try {
      await fromCallback(pipeline, input, output)
      if (validator !== undefined) {
        await validator.call(this, tmpPath)
      }
      if (!this.isImmutable()) {
        await this.__rename(tmpPath, path)
      }
    } catch (error) {
      // this may fail on immutable
      await this.__unlink(tmpPath)
      throw error
    }
  }

  _read(file, buffer, position) {
    throw new NotImplementedError()
  }

  _readFile(file, options) {
    return this._createReadStream(file, { ...options, highWaterMark: this._highWaterMark }).then(getStream.buffer)
  }

  async _rename(oldPath, newPath) {
    throw new NotImplementedError()
  }
  async _copy(oldPath, newPath) {
    throw new NotImplementedError()
  }

  async _rmdir(dir) {
    throw new NotImplementedError()
  }

  async _rmtree(dir) {
    try {
      return await this._rmdir(dir)
    } catch (error) {
      if (error.code !== 'ENOTEMPTY') {
        throw error
      }
    }

    const files = await this._list(dir)
    await asyncEach(
      files,
      file =>
        this._unlink(`${dir}/${file}`).catch(error => {
          // Unlink dir behavior is not consistent across platforms
          // https://github.com/nodejs/node-v0.x-archive/issues/5791
          if (error.code === 'EISDIR' || error.code === 'EPERM') {
            return this._rmtree(`${dir}/${file}`).catch(rmTreeError => {
              if (rmTreeError.code === 'ENOTDIR') {
                // this was really a EPERM error, maybe with immutable backups
                throw error
              }
              throw rmTreeError
            })
          }
          throw error
        }),
      // real unlink concurrency will be 2**max directory depth
      { concurrency: 2 }
    )
    return this._rmtree(dir)
  }

  // called to initialize the remote
  async _sync() {}

  async _unlink(file) {
    throw new NotImplementedError()
  }

  async _write(file, buffer, position) {
    const isPath = typeof file === 'string'
    if (isPath) {
      file = await this.__openFile(file, 'r+')
    }
    try {
      return await this._writeFd(file, buffer, position)
    } finally {
      if (isPath) {
        await this.__closeFile(file)
      }
    }
  }

  async _writeFd(fd, buffer, position) {
    throw new NotImplementedError()
  }

  async _writeFile(file, data, options) {
    throw new NotImplementedError()
  }

  // whether _writeFile accepts an array of buffers (written one after the other, without concatenating them)
  get _writesBufferArrays() {
    return false
  }

  get isEncrypted() {
    return this.#encryptor.id !== 'NULL_ENCRYPTOR'
  }

  get encryptionAlgorithm() {
    return this.#encryptor?.algorithm ?? UNENCRYPTED_ALGORITHM
  }

  isImmutable() {
    return this._remote.immutable === true
  }
}

// from implementation methods, which names start with `__`, create public
// accessors on which external behaviors can be added (e.g. concurrency limits, path rewriting)
{
  const proto = RemoteHandlerAbstract.prototype
  for (const method of Object.getOwnPropertyNames(proto)) {
    if (method.startsWith('__')) {
      const publicName = method.slice(2)

      assert(!Object.hasOwn(proto, publicName))

      Object.defineProperty(proto, publicName, Object.getOwnPropertyDescriptor(proto, method))
    }
  }
}

function createPrefixWrapperMethods() {
  const pPw = PrefixWrapper.prototype
  const pRha = RemoteHandlerAbstract.prototype

  const {
    defineProperty,
    getOwnPropertyDescriptor,
    prototype: { hasOwnProperty },
  } = Object

  Object.getOwnPropertyNames(pRha).forEach(name => {
    let descriptor, value
    if (
      hasOwnProperty.call(pPw, name) ||
      name[0] === '_' ||
      typeof (value = (descriptor = getOwnPropertyDescriptor(pRha, name)).value) !== 'function'
    ) {
      return
    }

    descriptor.value = function () {
      let path
      if (arguments.length !== 0 && typeof (path = arguments[0]) === 'string') {
        arguments[0] = this._resolve(path)
      }
      return value.apply(this._handler, arguments)
    }

    defineProperty(pPw, name, descriptor)
  })
}
createPrefixWrapperMethods()
