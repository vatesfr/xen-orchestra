// @ts-check
/**
 * @typedef {import('@xen-orchestra/disk-transform').DiskBlock} DiskBlock
 * @typedef {import('@xen-orchestra/disk-transform').Disk} Disk
 */

import {
  DiskLargerBlock,
  DiskPassthrough,
  RandomAccessDisk,
  ReadAhead,
  TimeoutDisk,
} from '@xen-orchestra/disk-transform'
import { createLogger } from '@xen-orchestra/log'
import { Task } from '@vates/task'
import { XapiVhdCbtSource } from './XapiVhdCbt.mjs'
import { XapiStreamNbdSource } from './XapiStreamNbd.mjs'
import { XapiVhdStreamSource } from './XapiVhdStreamSource.mjs'
import { XapiProgressHandler } from './XapiProgress.mjs'
import { XapiQcow2StreamSource } from './XapiQcow2StreamSource.mjs'
import { VDI_FORMAT_QCOW2, VDI_FORMAT_VHD, VHD_MAX_SIZE } from '../index.mjs'

const { debug, info, warn } = createLogger('xo:xapi:xapi-disks')

// `signal.throwIfAborted()` is not available on Node 14
/**
 * @param {AbortSignal} [signal]
 */
const throwIfAborted = signal => {
  if (signal?.aborted) {
    throw signal.reason
  }
}

/**
 * Meta class that handles the fallback logic when trying to export a disk from xapi.
 * Uses NBD, change block tracking, and stream export depending on capabilities.
 */
export class XapiDiskSource extends DiskPassthrough {
  /** @type {string} */
  #vdiRef

  /** @type {string | undefined} */
  #baseRef

  /** @type {boolean} */
  #preferNbd

  /** @type {number} */
  #nbdConcurrency

  /** @type {any} */
  #xapi // @todo do a better type here

  /** @type {number} */
  #blockSize
  #useNbd = false
  #useCbt = false
  /** @type {number} */
  #timeout

  /** @type {boolean} */
  #onlyListChangedBlocks = false

  /** @type {AbortSignal | undefined} */
  #signal

  #abortListenerAdded = false
  #closing = false
  /** @type {string | undefined} */
  #exportFormat
  /**
   * @param {Object} params
   * @param {any} params.xapi
   * @param {string} params.vdiRef
   * @param {string} [params.baseRef]
   * @param {boolean} [params.preferNbd=true]
   * @param {number} [params.nbdConcurrency=2]
   * @param {number} [params.blockSize=2*1024*1024]
   * @param {number} [params.timeout=20*60*1000]
   * @param {boolean} [params.onlyListChangedBlocks=false] When true, skips NBD client creation; only getBlockIndexes() may be called, readBlock() will throw.
   * @param {AbortSignal} [params.signal] once aborted, the XAPI export is cancelled, no more block is read and the
   *   source is closed
   * @param {'vhd'|'qcow2'} [params.exportFormat] Forces the export format instead of deriving it
   *   from the VDI's `sm_config['image-format']`. XAPI converts on the fly, so either format can be
   *   requested for any VDI. Intended for tests that need to exercise both of our stream readers
   *   without provisioning one SR per image format.
   */
  constructor({
    xapi,
    vdiRef,
    baseRef,
    preferNbd = xapi._preferNbd,
    nbdConcurrency = 2,
    blockSize = 2 * 1024 * 1024,
    timeout = 20 * 60 * 1000,
    onlyListChangedBlocks = false,
    signal,
    exportFormat,
  }) {
    super(undefined)
    if (exportFormat !== undefined && exportFormat !== VDI_FORMAT_VHD && exportFormat !== VDI_FORMAT_QCOW2) {
      throw new Error(
        `unsupported exportFormat ${JSON.stringify(exportFormat)}, expected ${VDI_FORMAT_VHD} or ${VDI_FORMAT_QCOW2}`
      )
    }
    this.#baseRef = baseRef
    this.#blockSize = blockSize
    this.#nbdConcurrency = nbdConcurrency
    this.#preferNbd = preferNbd
    this.#timeout = timeout
    this.#vdiRef = vdiRef
    this.#xapi = xapi
    this.#onlyListChangedBlocks = onlyListChangedBlocks
    this.#signal = signal
    this.#exportFormat = exportFormat
  }

  /**
   * Stops serving blocks once the signal is aborted.
   *
   * @returns {Promise<AsyncGenerator<import('@xen-orchestra/disk-transform').DiskBlock>>}
   */
  async buildDiskBlockGenerator() {
    const signal = this.#signal
    const generator = await super.buildDiskBlockGenerator()
    if (signal === undefined) {
      return generator
    }

    return (async function* () {
      throwIfAborted(signal)
      try {
        for await (const block of generator) {
          throwIfAborted(signal)
          yield block
        }
        throwIfAborted(signal)
      } catch (error) {
        // a read in progress ended by the close of the source fails with a stream error: report the abort instead
        throwIfAborted(signal)
        throw error
      }
    })()
  }

  /**
   * Create a disk source using stream export + NBD.
   * On failure, fall back to a full export.
   *
   * @returns {Promise<Disk>}
   */
  async #openNbdStream() {
    const xapi = this.#xapi
    const vdiRef = this.#vdiRef
    /**
     * @type {XapiStreamNbdSource|undefined}
     */
    let source
    let streamSource
    try {
      // we will only use the stream for block list
      streamSource = await this.#openExportStream({ onlyListChangedBlocks: true })
      if (streamSource === undefined) {
        throw new Error(`Can't open stream source`)
      }
      source = new XapiStreamNbdSource(streamSource, {
        vdiRef,
        xapi,
        nbdConcurrency: this.#nbdConcurrency,
        onlyListChangedBlocks: this.#onlyListChangedBlocks,
      })
      await source.init()
      this.#useNbd = true

      return await this.#formatSourceDisk(source, 'NBD')
    } catch (err) {
      // init probaby failed, so nothing to close , but better safe than sorry
      await source?.close().catch(warn)

      if (/** @type {NodeJS.ErrnoException} */ (err).code === 'NO_NBD_AVAILABLE') {
        const warningMessage = `can't connect through NBD, fall back to stream export`
        // @ts-ignore Task.warning is a static alias set up dynamically, not visible to TS
        Task.warning(warningMessage)
        warn(warningMessage, err)
        // reopen the stream with the block data
        return this.#openExportStream()
      }
      throw err
    }
  }

  async #getPreferedExportFormat() {
    const xapi = this.#xapi
    const vdiRef = this.#vdiRef

    // An explicit format wins over whatever the storage holds: XAPI is responsible for emitting the
    // requested format, and forcing it is the only way to exercise both of our stream readers
    // against a single SR.
    if (this.#exportFormat !== undefined) {
      return this.#exportFormat
    }

    try {
      const sm_config = await xapi.getField('VDI', vdiRef, 'sm_config')
      let exportFormat = sm_config['image-format']
      if (exportFormat !== undefined) {
        return exportFormat
      }
      // there is a bug in sm that does not apply the image format to snapshot
      // but a disk chain will always have the same image-format
      const snaphotRef = await xapi.getField('VDI', vdiRef, 'snapshot_of')
      if (snaphotRef) {
        const sourceSmConfig = await xapi.getField('VDI', snaphotRef, 'sm_config')
        exportFormat = sourceSmConfig['image-format']
        if (exportFormat !== undefined) {
          return exportFormat
        }
      }
    } catch (error) {
      // it can fail on suspend image
      debug(`Couldn't get image-format of ${this.#vdiRef}`, error)
    }

    const size = await xapi.getField('VDI', vdiRef, 'virtual_size')
    return size > VHD_MAX_SIZE ? VDI_FORMAT_QCOW2 : VDI_FORMAT_VHD
  }

  /**
   * Create a disk source using stream export.
   * On failure, fall back to a full export.
   *
   * @returns {Promise<Disk>}
   */
  async #openExportStream({ onlyListChangedBlocks = this.#onlyListChangedBlocks } = {}) {
    const xapi = this.#xapi
    const baseRef = this.#baseRef
    const vdiRef = this.#vdiRef
    let source

    const exportFormat = await this.#getPreferedExportFormat()
    try {
      if (exportFormat === VDI_FORMAT_QCOW2) {
        info('export through qcow2')
        source = new XapiQcow2StreamSource({ vdiRef, baseRef, xapi, signal: this.#signal })
      } else {
        info('export through vhd')
        source = new XapiVhdStreamSource({ vdiRef, baseRef, xapi, signal: this.#signal })
      }
      await source.init()
      if (source.getBlockSize() < this.#blockSize) {
        if (!onlyListChangedBlocks && baseRef !== undefined) {
          // enlarging blocks needs to fill gaps from the parent chain (see DiskLargerBlock's
          // isDifferencing branch), but XapiQcow2StreamSource doesn't implement instantiateParent()
          // yet: safe when onlyListChangedBlocks (readBlock() is never called, only used for
          // hasBlock/getBlockIndexes metadata by XapiStreamNbdSource), unsafe otherwise.
          throw new Error(`Can't change the block size of a differencing disk through xapi export`)
        }
        if (!(source instanceof RandomAccessDisk)) {
          // XapiQcow2StreamSource is a RandomAccessDisk but only when reading forward
          throw new Error(`can't adapt ${source.constructor.name}'s block size: not random access`)
        }
        source = new DiskLargerBlock(source, this.#blockSize)
      }
      source = new TimeoutDisk(source, this.#timeout)
    } catch (error) {
      // init probaby failed, so nothing to close , but better safe than sorry
      await source?.close().catch(warn)
      // an abort is not a failed delta: no fallback
      throwIfAborted(this.#signal)
      if (baseRef !== undefined) {
        const warningMessage = `can't compute delta ${vdiRef} from ${baseRef}, fall back to a full`
        // @ts-ignore Task.warning is a static alias set up dynamically, not visible to TS
        Task.warning(warningMessage)
        warn(warningMessage, { error })
        this.#baseRef = undefined
        return this.#openExportStream()
      } else {
        throw error
      }
    }
    return source
  }

  /**
   *
   * @param {RandomAccessDisk} source
   * @param {string} exportMethod
   * @returns {Promise<TimeoutDisk>}
   */
  async #formatSourceDisk(source, exportMethod) {
    const xapi = this.#xapi
    const vdiRef = this.#vdiRef
    let formattedSource = source
    if (formattedSource.getBlockSize() < this.#blockSize) {
      formattedSource = new DiskLargerBlock(source, this.#blockSize)
    } else if (formattedSource.getBlockSize() > this.#blockSize) {
      throw new Error(
        `Smaller block size is not implemented, source is ${formattedSource.getBlockSize()}, asked for  ${this.#blockSize}`
      )
    }
    const readAhead = new ReadAhead(formattedSource)
    const label = await xapi.getField('VDI', vdiRef, 'name_label')
    // manually create an export task for NBD since xapi xan't do it automatically
    readAhead.addProgressHandler(
      new XapiProgressHandler(xapi, `Exporting content of VDI ${label} through ${exportMethod}`)
    )
    // wraps the ReadAhead's block generator, not the raw NBD source: see #openNbdStream for why
    // TimeoutDisk must sit outside ReadAhead.
    return new TimeoutDisk(readAhead, this.#timeout)
  }

  /**
   * Create a disk source using NBD and CBT.
   * On failure, fall back to stream + NBD.
   *
   * @returns {Promise<Disk>}
   */
  async #openNbdCbt() {
    const xapi = this.#xapi
    const baseRef = this.#baseRef
    const vdiRef = this.#vdiRef
    /**
     * @type {RandomAccessDisk}
     */
    const source = new XapiVhdCbtSource({
      vdiRef,
      baseRef,
      xapi,
      nbdConcurrency: this.#nbdConcurrency,
      onlyListChangedBlocks: this.#onlyListChangedBlocks,
    })
    try {
      await source.init()
      this.#useNbd = true
      this.#useCbt = true
      return await this.#formatSourceDisk(source, 'NBD+CBT')
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'CBT_DISABLED') {
        info('Error in openNbdCBT', error)
      }
      // init probaby failed, so nothing to close , but better safe than sorry
      await source?.close().catch(warn)
      // an abort is not a CBT failure: no fallback
      throwIfAborted(this.#signal)

      // A lot of things can go wrong with CBT:
      // Not enabled on the baseRef,
      // Not enabled on the VDI,
      // Disabled/enabled in between,
      // SR not supporting it,
      // Plus the standard failures.

      // Try without CBT on failure.
      return this.#openNbdStream()
    }
  }

  /**
   * Once open, the source is closed as soon as the signal is aborted, whatever the source (stream export or NBD): this
   * destroys the export stream or disconnects the NBD clients, which ends a read in progress. It is registered once the
   * source is open, not when the first block is read: an abort between the two would otherwise leave the source open.
   *
   * DiskPassthrough opens the source only once, but this is called by each consumer of this disk.
   *
   * @returns {Promise<void>}
   */
  async init() {
    await super.init()

    const signal = this.#signal
    if (signal === undefined) {
      return
    }
    if (signal.aborted) {
      await this.#closeOnAbort()
      // stop here instead of going on with the other disks
      throw signal.reason
    }
    // added once, and never after a close: it would never be removed
    if (this.#abortListenerAdded || this.#closing) {
      return
    }
    this.#abortListenerAdded = true
    const onAbort = () => this.#closeOnAbort()
    signal.addEventListener('abort', onAbort, { once: true })
    this.#removeAbortListener = () => signal.removeEventListener('abort', onAbort)
  }

  #removeAbortListener = () => {}

  /**
   * A failing close must not replace the abort reason
   *
   * @returns {Promise<void>}
   */
  #closeOnAbort() {
    return this.close().catch(error =>
      warn('error while closing an aborted disk source', { vdiRef: this.#vdiRef, error })
    )
  }

  /**
   * DiskPassthrough waits for a pending opening and closes the source only once
   *
   * @returns {Promise<void>}
   */
  async close() {
    this.#closing = true
    this.#removeAbortListener()
    await super.close()
  }

  /**
   * This disk can be shared by several consumers (e.g. the writers of a backup job), each of them initializing it:
   * DiskPassthrough opens it only once, opening it again would start another export on the host.
   *
   * @returns {Promise<Disk>}
   */
  async openSource() {
    let source
    if (this.#preferNbd) {
      if (this.#baseRef !== undefined) {
        source = await this.#openNbdCbt()
      } else {
        // Pure CBT/NBD is not available for base:
        // The base incremental needs the block list to work efficiently.
        source = await this.#openNbdStream()
      }
    } else {
      source = await this.#openExportStream()
    }
    return source
  }

  useNbd() {
    return this.#useNbd
  }

  useCbt() {
    return this.#useCbt
  }
}
