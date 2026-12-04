import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob'
import { createLogger } from '@xen-orchestra/log'
import { pTimeout } from 'promise-toolbox'
import { parse } from 'xo-remote-parser'
import { join, split } from './path'
import RemoteHandlerAbstract from './abstract'
import copyStreamToBuffer from './_copyStreamToBuffer'
import lockedError from './_lockedError.js'
import { randomUUID } from 'node:crypto'
import { PassThrough, Transform, pipeline } from 'stream'

createLogger('xo:fs:azure')
const MAX_BLOCK_SIZE = 1024 * 1024 * 4000 // 4000 MiB
const MIN_BLOCK_SIZE = 1024 * 1024 * 4 // 4 MiB, default max block size
const MAX_BLOCK_COUNT = 50000
const AZURE_BATCH_MAX_REQUEST = 256 // BATCH_MAX_REQUEST constant from Azure
const { debug, warn, info } = createLogger('xo:fs:azure')

// how long the lease of a lock lasts without being renewed, in seconds: the longest finite lease Azure allows, as an
// infinite one would outlive a holder which crashed, and block the path until someone breaks it by hand
export const LEASE_DURATION = 60

// how often a holder renews the lease of its lock: 4 renewals per lease, so that a holder survives a few slow or
// failed requests without losing its lock
export const RENEW_INTERVAL = 15e3

// how long a renewal, or a reacquisition, waits for its requests: a hung one counts as a failed one, and the next
// renewal must still run before the lease expires, so RENEW_INTERVAL + RENEW_TIMEOUT + RENEW_INTERVAL < LEASE_DURATION
// (15 s + 20 s + 15 s < 60 s)
export const RENEW_TIMEOUT = 20e3

// leases the blob, creating it first, or throws `lockedError(path)`
//
// The holder of the lock deletes the blob when it releases it: when that happens between the upload and the
// acquisition, one more attempt. Losing a second race means another contender got it.
async function takeLease(blobClient, leaseClient, path) {
  for (let attempt = 0; attempt < 2; ++attempt) {
    try {
      await blobClient.upload('', 0, { conditions: { ifNoneMatch: '*' } })
    } catch (error) {
      // 409: the blob exists; 412: it exists and is leased, and a write without the lease ID is refused
      if (error.statusCode !== 409 && error.statusCode !== 412) {
        throw error
      }
    }

    try {
      await leaseClient.acquireLease(LEASE_DURATION)
      return
    } catch (error) {
      // 409: another lease is active
      if (error.statusCode === 409) {
        throw lockedError(path)
      }
      // 404: the blob was deleted since the upload
      if (error.statusCode !== 404) {
        throw error
      }
    }
  }
  throw lockedError(path)
}

export default class AzureHandler extends RemoteHandlerAbstract {
  #container
  #dir
  #blobServiceClient
  #containerClient
  #immutable = false

  getConfig(key) {
    if (key === 'useVhdDirectory') {
      return true // compatibility layer
    }
    return super.getConfig(key)
  }
  constructor(remote, _opts) {
    super(remote, _opts)
    const { username, path, password, host, protocol } = parse(remote.url)
    const credential = new StorageSharedKeyCredential(username, password)

    // if azurite, we need to put the username in url
    // if azure, we only need the host. Until now, it is {username}.blob.core.windows.net
    // const url = remote.url.startsWith('azure:') ? `${protocol}://${host}` : `${protocol}://${host}/${username}`
    const url = this.type === 'azure' ? `${protocol}://${host}` : `${protocol}://${host}/${username}`

    info('Connecting to Azure blob storage...')
    this.#blobServiceClient = new BlobServiceClient(url, credential)

    const parts = split(path)
    this.#container = parts.shift() // in azurite, container = first component after host, only lowercase allowed
    this.#dir = join(...parts)
    this.#containerClient = this.#blobServiceClient.getContainerClient(this.#container)
  }

  get type() {
    return this._remote.url.startsWith('azure:') ? 'azure' : 'azurite'
  }

  /**
   * Make sure a given path is a folder path
   * @param {string} path String to format
   * @returns add / at the end of path to allow azure to understand it is a "folder"
   */
  #ensureIsDir(path) {
    return path === '.' ? '' : path.endsWith('/') ? path : `${path}/`
  }

  /**
   * As Azure does not have prefix option in every methods
   * we need to add the path everywhere it is needed
   * @param {*} path relative path or blob name
   * @returns absolute path in container
   */
  #makeFullPath(path) {
    // safety check to avoid adding #dir multiple times
    // as some methods are used outside this class
    if (!path.startsWith(this.#dir) || !path.substring('/').startsWith(this.#dir)) {
      const prefixedPath = path.startsWith('/') ? path.substring(1) : path
      return `${this.#ensureIsDir(this.#dir)}${prefixedPath}`
    } else {
      return path
    }
  }

  /**
   *
   * @param {string} dir
   * @returns true if dir is not empty
   */
  async #isNotEmptyDir(dir) {
    const prefix = this.#ensureIsDir(dir)
    const iterator = this.#containerClient.listBlobsFlat({ prefix }).byPage({ maxPageSize: 1 })

    const { value } = await iterator.next()
    return (value?.segment?.blobItems?.length ?? 0) > 0
  }

  /**
   * Create container if it does not exist
   */
  async _sync() {
    await this.#containerClient.createIfNotExists()
    try {
      const { hasImmutabilityPolicy, hasLegalHold } = await this.#containerClient.getProperties()
      if (hasImmutabilityPolicy || hasLegalHold) {
        info('Azure container has immutability policy, switching to immutable mode')
        this.#immutable = true
      }
    } catch (error) {
      if (error.statusCode === 403) {
        // no privilege to read container properties — stay conservative, assume immutability
        warn('Azure user lacks privilege to check immutability policy, assuming immutable')
        this.#immutable = true
      } else {
        throw error
      }
    }
    await super._sync()
  }

  isImmutable() {
    return this.#immutable || super.isImmutable()
  }

  /**
   * upload file from a stream
   * @param {string} path destination file
   * @param {object} input stream
   * @param {*} param2 details given by stream input
   */
  async _outputStream(path, input, { streamLength, maxStreamLength = streamLength, validator }) {
    const blobClient = this.#containerClient.getBlockBlobClient(this.#makeFullPath(path))
    let blockSize
    if (maxStreamLength === undefined) {
      warn(`Writing ${path} to a azure blob storage without a max size set will cut it to 50GB`, { path })
      blockSize = MIN_BLOCK_SIZE
    } else {
      const minBlockSize = Math.ceil(maxStreamLength / MAX_BLOCK_COUNT) // Minimal possible block size for the block count allowed
      const adjustedMinSize = Math.max(minBlockSize, MIN_BLOCK_SIZE) // Block size must be larger than minimum block size allowed
      blockSize = Math.min(adjustedMinSize, MAX_BLOCK_SIZE) // Block size must be smaller than max block size allowed
    }

    const MAX_SIZE = MAX_BLOCK_COUNT * blockSize

    let readCounter = 0

    const streamCutter = new Transform({
      transform(chunk, encoding, callback) {
        readCounter += chunk.length
        if (readCounter > MAX_SIZE) {
          callback(new Error(`read ${readCounter} bytes, maximum size allowed  is ${MAX_SIZE} `))
        } else {
          callback(null, chunk)
        }
      },
    })

    const body = new PassThrough()
    pipeline(input, streamCutter, body, () => {})

    await blobClient.uploadStream(body, blockSize, 5, {
      onProgress: ev => {},
      abortSignal: undefined,
    })

    if (validator !== undefined) {
      try {
        await validator.call(this, path)
      } catch (error) {
        await this.__unlink(path)
        throw error
      }
    }
  }

  /**
   * List all blobs inside a folder
   * @param {string} path folder name inside container and #dir
   * @returns list of blobs in folder container/#dir
   */
  async _list(path) {
    const fullPath = this.#makeFullPath(this.#ensureIsDir(path))
    try {
      const result = []
      for await (const item of this.#containerClient.listBlobsByHierarchy('/', { prefix: fullPath })) {
        let strippedName = item.name
        if (item.name.startsWith(fullPath)) {
          strippedName = item.name.substring(fullPath.length)
        }
        result.push(strippedName.endsWith('/') ? strippedName.slice(0, -1) : strippedName)
      }
      return result
    } catch (e) {
      if (e.statusCode === 404) {
        const enoentError = new Error(`ENOENT: No such file or directory from list ${path}`)
        enoentError.code = 'ENOENT'
        enoentError.path = path
        enoentError.cause = e
        throw enoentError
      }
      throw e
    }
  }

  /**
   * uploads a file to a blob
   * @param {string} file file name
   * @param {*} data file content
   */
  async _writeFile(file, data) {
    const blobClient = this.#containerClient.getBlockBlobClient(this.#makeFullPath(file))
    await blobClient.upload(data, Buffer.byteLength(data))
  }

  async _createReadStream(file) {
    try {
      const blobClient = this.#containerClient.getBlobClient(this.#makeFullPath(file))
      const response = await blobClient.download()
      return await response.readableStreamBody
    } catch (e) {
      if (e.name === 'RestError' && e.code === 'BlobNotFound') {
        const error = new Error(`ENOENT: no such file '${file}'`, e)
        error.code = 'ENOENT'
        error.path = file
        throw error
      }
    }
  }

  async _unlink(file) {
    file = this.#makeFullPath(file)
    if (await this.#isNotEmptyDir(file)) {
      const error = new Error(`EISDIR: illegal operation on a directory, unlink '${file}'`)
      error.code = 'EISDIR'
      error.path = file
      throw error
    }
    try {
      const blobClient = this.#containerClient.getBlobClient(this.#makeFullPath(file))
      await blobClient.delete()
    } catch (e) {
      if (e.name === 'RestError' && ![400, 404].includes(e.statusCode)) {
        throw e
      }
    }
  }

  async rename(oldPath, newPath) {
    await this._copy(oldPath, newPath)
    await this._unlink(oldPath)
  }

  async _copy(oldPath, newPath) {
    const error = new Error(`ENOENT: no such file '${oldPath}'`)
    error.code = 'ENOENT'
    error.path = oldPath
    try {
      const sourceBlob = this.#containerClient.getBlobClient(this.#makeFullPath(oldPath))
      const exists = await sourceBlob.exists()
      if (!exists) {
        throw error
      }
      const destinationBlob = this.#containerClient.getBlobClient(this.#makeFullPath(newPath))
      await destinationBlob.beginCopyFromURL(sourceBlob.url, { requiresSync: true })
    } catch (e) {
      if (e.statusCode === 404) {
        throw error
      }
      throw e
    }
  }

  async _getSize(file) {
    if (typeof file !== 'string') {
      file = file.fd
    }
    file = this.#makeFullPath(file)
    const blobClient = this.#containerClient.getBlobClient(file)
    try {
      const properties = await blobClient.getProperties()
      return properties.contentLength
    } catch (e) {
      // a HEAD response has no body, so there is no BlobNotFound code to match
      if (e.name === 'RestError' && e.statusCode === 404) {
        const error = new Error(`ENOENT: no such file '${file}'`, { cause: e })
        error.code = 'ENOENT'
        error.path = file
        throw error
      }
      throw e
    }
  }

  async _read(file, buffer, position = 0) {
    if (typeof file !== 'string') {
      file = file.fd
    }
    file = this.#makeFullPath(file)
    try {
      const blobClient = this.#containerClient.getBlobClient(file)
      const downloadResponse = await blobClient.download(position, buffer.length)
      const bytesRead = await copyStreamToBuffer(downloadResponse.readableStreamBody, buffer)
      return { bytesRead, buffer }
    } catch (e) {
      if (e.statusCode === 404) {
        if (await this.#isNotEmptyDir(file)) {
          const error = new Error(`${file} is a directory`)
          error.code = 'EISDIR'
          error.path = file
          throw error
        }
      }
      throw e
    }
  }

  async _mkdir(path) {
    const blobClient = this.#containerClient.getBlobClient(this.#makeFullPath(path))
    if (await blobClient.exists()) {
      const error = new Error(`ENOTDIR: file already exists, mkdir '${path}'`)
      error.code = 'ENOTDIR'
      error.path = path
      throw error
    }
  }

  async _openFile(path, flags) {
    return path
  }

  async _closeFile(fd) {}

  /**
   * Delete recursively a given folder
   * @param {string} path
   */
  async _rmtree(path) {
    // Create an iterator with all blobs inside a folder and its subfolder
    const blobIterator = this.#containerClient.listBlobsFlat({ prefix: this.#makeFullPath(this.#ensureIsDir(path)) })

    // create a batch client with a maximum number
    // of instructions given by AZURE_BATCH_MAX_REQUEST
    const blobBatchClient = this.#containerClient.getBlobBatchClient()
    let batch = blobBatchClient.createBatch()
    for await (const urlOrBlobClient of blobIterator) {
      await batch.deleteBlob(this.#containerClient.getBlobClient(urlOrBlobClient.name))

      // if the batch limit is reached, we send it and recreate a new one
      if (batch.batchRequest.operationCount >= AZURE_BATCH_MAX_REQUEST - 1) {
        await blobBatchClient.submitBatch(batch)
        batch = blobBatchClient.createBatch()
      }
    }

    // send the last batch as it can be between 0 and AZURE_BATCH_MAX_REQUEST
    if (batch.batchRequest.operationCount > 0) {
      await blobBatchClient.submitBatch(batch)
    }
  }

  // Locks with a blob lease, Azure's own lock on a blob: Azure enforces its expiry, so there is no clock to compare,
  // and a renewal writes nothing, where rewriting the blob would leave a copy every time on accounts with versioning
  // or soft delete. An acquisition does leave one copy per lock taken, as the blob is created then deleted on release:
  // a lease needs a blob to hold it.
  //
  // The requests are sent with the blob client directly, not through the handler's methods: those go through the
  // handler's concurrency limit, and a renewal queued behind long uploads would let the lease expire.
  //
  // As with `LocalHandler#_lock()`, losing the lock while holding it is only logged, and the release function never
  // rejects. A renewal which finds the lease gone takes the lock back, and the lock is given up only when another
  // holder has it: any other error is a failed request, and the next renewal tries again.
  async _lock(path) {
    // `<path>.lock`, the name of the local lock directory: the listings skip it already
    const blobClient = this.#containerClient.getBlockBlobClient(this.#makeFullPath(`${path}.lock`))

    // Azure requires a GUID. Proposing it, rather than letting Azure pick one, makes the retry of the SDK harmless
    // when the response of an acquisition is lost: acquiring with the ID of the active lease succeeds
    const leaseId = randomUUID()
    const leaseClient = blobClient.getBlobLeaseClient(leaseId)

    await takeLease(blobClient, leaseClient, path)

    let lastRenewal = Date.now()
    let lost = false
    let released = false
    let renewing = Promise.resolve()
    let timeout

    async function renew() {
      try {
        await pTimeout.call(leaseClient.renewLease(), RENEW_TIMEOUT)
        lastRenewal = Date.now()
        return
      } catch (error) {
        // 404: the blob is gone; 409: it is leased to someone else
        if (error.statusCode !== 404 && error.statusCode !== 409) {
          // a failed request is not a lost lock: it is lost only if the lease expires and someone takes it, which the
          // next successful request finds out; it repeats every interval while Azure fails, hence debug
          debug('lock could not be renewed', { error, path, sinceLastRenewal: Date.now() - lastRenewal })
          return
        }
      }

      warn('lock compromised', { path })
      try {
        await pTimeout.call(takeLease(blobClient, leaseClient, path), RENEW_TIMEOUT)
        lastRenewal = Date.now()
        info('compromised lock was reacquired', { path })
      } catch (error) {
        lost = error.code === 'ELOCKED'
        warn('compromised lock could not be reacquired', { error, path })
      }
    }

    function schedule() {
      timeout = setTimeout(() => {
        renewing = renew().then(() => {
          if (!released && !lost) {
            schedule()
          }
        })
      }, RENEW_INTERVAL)
      timeout.unref()
    }

    schedule()

    return async () => {
      released = true
      clearTimeout(timeout)

      try {
        // a renewal in flight which found the blob deleted would take the lock again
        await renewing
        // only deletes the blob while the lease is ours: after a lost lock, it is someone else's
        await blobClient.delete({ conditions: { leaseId } })
      } catch (error) {
        // 404: the blob is gone; 412: it is not leased to `leaseId`
        if (error.statusCode !== 404 && error.statusCode !== 412) {
          warn('lock could not be released', { error, path })
        }
      }
    }
  }
}
