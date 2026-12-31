import { after, beforeEach, describe, it } from 'node:test'
import { strict as assert } from 'assert'
import sinon from 'sinon'

import { DEFAULT_ENCRYPTION_ALGORITHM, _getEncryptor } from './_encryptor'
import { Disposable, pFromCallback, TimeoutError } from 'promise-toolbox'
import { getSyncedHandler } from '.'
import { rimraf } from 'rimraf'
import AbstractHandler, { NotImplementedError } from './abstract'
import fs from 'fs-extra'
import tmp from 'tmp'

const TIMEOUT = 12e5

class TestHandler extends AbstractHandler {
  constructor(remoteOverrides = {}) {
    const options = { timeout: TIMEOUT, withRetry: [] }
    super({ url: 'test://', ...remoteOverrides }, options)
    Object.defineProperty(this, 'isEncrypted', {
      get: () => false, // encryption is tested separately
    })
  }

  async _closeFile() {
    Promise(() => {})
  }
  async _getInfo() {
    Promise(() => {})
  }
  async _getSize() {
    Promise(() => {})
  }
  async _list() {
    Promise(() => {})
  }
  async _openFile() {
    Promise(() => {})
  }
  async _rename() {
    Promise(() => {})
  }
  async _rmdir() {
    Promise(() => {})
  }
}

const noop = Function.prototype

const clock = sinon.useFakeTimers()

describe('closeFile()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.closeFile({ fd: undefined, path: '' })
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('NotImplementedError', () => {
  it('is thrown by an operation the handler does not implement', async () => {
    const testHandler = new TestHandler()

    await assert.rejects(testHandler.link('a', 'b'), error => {
      assert.ok(error instanceof NotImplementedError)
      assert.equal(error.code, 'ENOTIMP')
      return true
    })
  })

  it('is never retried', () => {
    const testHandler = new TestHandler()

    assert.equal(testHandler._conditionRetry(new NotImplementedError()), false)
    assert.equal(testHandler._conditionRetry(new Error('transient')), true, 'an error without code still is')
  })
})

describe('getConfig()', () => {
  it('is undefined when not set on the remote', () => {
    assert.equal(new TestHandler().getConfig('compressionType'), undefined)
  })

  it('reads the remote-level compressionType override', () => {
    assert.equal(new TestHandler({ compressionType: 'brotli' }).getConfig('compressionType'), 'brotli')
  })

  it('defaults diskFormat to vhd when the remote does not set it', () => {
    assert.equal(new TestHandler().getConfig('diskFormat'), 'vhd')
  })

  it('defaults useVhdDirectory is undefined', () => {
    assert.equal(new TestHandler().getConfig('useVhdDirectory'), undefined)
  })

  it('reads the remote-level diskFormat', () => {
    assert.equal(new TestHandler({ diskFormat: 'hbd' }).getConfig('diskFormat'), 'hbd')
  })
})

describe('getInfo()', () => {
  it('throws in case of timeout', async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.getInfo()
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('getSize()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.getSize('')
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('list()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.list('.')
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('openFile()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.openFile('path')
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('rename()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.rename('oldPath', 'newPath')
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('rmdir()', () => {
  it(`throws in case of timeout`, async () => {
    const testHandler = new TestHandler()

    const promise = testHandler.rmdir('dir')
    clock.tick(TIMEOUT)
    await assert.rejects(promise, new TimeoutError())
  })
})

describe('encryption', () => {
  let dir
  beforeEach(async () => {
    dir = await pFromCallback(cb => tmp.dir(cb))
  })
  after(async () => {
    await rimraf(dir)
  })

  it('sync should NOT create metadata if missing (not encrypted)', async () => {
    await Disposable.use(getSyncedHandler({ url: `file://${dir}` }), noop)

    assert.deepEqual(await fs.readdir(dir), [])
  })

  it('sync should create metadata if missing (encrypted)', async () => {
    await Disposable.use(
      getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd00"` }),
      noop
    )

    assert.deepEqual(await fs.readdir(dir), ['encryption.json', 'metadata.json'])

    const encryption = JSON.parse(await fs.readFile(`${dir}/encryption.json`, 'utf-8'))
    assert.equal(encryption.algorithm, DEFAULT_ENCRYPTION_ALGORITHM)
    // encrypted , should not be parsable
    assert.rejects(async () => JSON.parse(await fs.readFile(`${dir}/metadata.json`)))
  })

  it('sync should not modify existing metadata', async () => {
    await fs.writeFile(`${dir}/encryption.json`, `{"algorithm": "none"}`)
    await fs.writeFile(`${dir}/metadata.json`, `{"random": "NOTSORANDOM"}`)

    await Disposable.use(await getSyncedHandler({ url: `file://${dir}` }), noop)

    const encryption = JSON.parse(await fs.readFile(`${dir}/encryption.json`, 'utf-8'))
    assert.equal(encryption.algorithm, 'none')
    const metadata = JSON.parse(await fs.readFile(`${dir}/metadata.json`, 'utf-8'))
    assert.equal(metadata.random, 'NOTSORANDOM')
  })

  it('should modify metadata if empty', async () => {
    await Disposable.use(getSyncedHandler({ url: `file://${dir}` }), noop)
    // nothing created without encryption

    await Disposable.use(
      getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd00"` }),
      noop
    )
    let encryption = JSON.parse(await fs.readFile(`${dir}/encryption.json`, 'utf-8'))
    assert.equal(encryption.algorithm, DEFAULT_ENCRYPTION_ALGORITHM)

    await Disposable.use(getSyncedHandler({ url: `file://${dir}` }), noop)
    encryption = JSON.parse(await fs.readFile(`${dir}/encryption.json`, 'utf-8'))
    assert.equal(encryption.algorithm, 'none')
  })

  it(
    'sync should work with encrypted',
    Disposable.wrap(async function* () {
      const encryptor = _getEncryptor(DEFAULT_ENCRYPTION_ALGORITHM, '73c1838d7d8a6088ca2317fb5f29cd91')

      await fs.writeFile(`${dir}/encryption.json`, `{"algorithm": "${DEFAULT_ENCRYPTION_ALGORITHM}"}`)
      await fs.writeFile(`${dir}/metadata.json`, encryptor.encryptData(`{"random": "NOTSORANDOM"}`))

      const handler = yield getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd91"` })

      const encryption = JSON.parse(await fs.readFile(`${dir}/encryption.json`, 'utf-8'))
      assert.equal(encryption.algorithm, DEFAULT_ENCRYPTION_ALGORITHM)
      const metadata = JSON.parse(await handler.readFile(`./metadata.json`))
      assert.equal(metadata.random, 'NOTSORANDOM')
    })
  )

  it('sync should fail when changing key on non empty remote ', async () => {
    const encryptor = _getEncryptor(DEFAULT_ENCRYPTION_ALGORITHM, '73c1838d7d8a6088ca2317fb5f29cd91')

    await fs.writeFile(`${dir}/encryption.json`, `{"algorithm": "${DEFAULT_ENCRYPTION_ALGORITHM}"}`)
    await fs.writeFile(`${dir}/metadata.json`, encryptor.encryptData(`{"random": "NOTSORANDOM"}`))

    // different key but empty remote => ok
    await Disposable.use(
      getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd00"` }),
      noop
    )

    // remote is now non empty : can't modify key anymore
    await fs.writeFile(`${dir}/nonempty.json`, 'content')
    await assert.rejects(
      Disposable.use(getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd10"` }), noop)
    )
  })

  it('sync should fail when changing algorithm', async () => {
    // encrypt with a non default algorithm
    const encryptor = _getEncryptor('aes-256-cbc', '73c1838d7d8a6088ca2317fb5f29cd91')

    await fs.writeFile(`${dir}/encryption.json`, `{"algorithm": "aes-256-gcm"}`)
    await fs.writeFile(`${dir}/metadata.json`, encryptor.encryptData(`{"random": "NOTSORANDOM"}`))

    // remote is now non empty : can't modify key anymore
    await fs.writeFile(`${dir}/nonempty.json`, 'content')

    await assert.rejects(
      Disposable.use(getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd91"` }), noop)
    )
  })

  it('sync should fail with a clear error when the key is removed from a non empty remote', async () => {
    const encryptor = _getEncryptor(DEFAULT_ENCRYPTION_ALGORITHM, '73c1838d7d8a6088ca2317fb5f29cd91')

    await fs.writeFile(`${dir}/encryption.json`, `{"algorithm": "${DEFAULT_ENCRYPTION_ALGORITHM}"}`)
    await fs.writeFile(`${dir}/metadata.json`, encryptor.encryptData(`{"random": "NOTSORANDOM"}`))
    await fs.writeFile(`${dir}/nonempty.json`, 'content')

    // no encryptionKey in the url => must not fall back to NULL_ENCRYPTOR
    await assert.rejects(Disposable.use(getSyncedHandler({ url: `file://${dir}` }), noop), {
      code: 'MISSING_ENCRYPTION_KEY',
    })
  })

  it('encrypted write returns the correct size', async () => {
    const data = '0000000000'

    await Disposable.use(
      getSyncedHandler({ url: `file://${dir}?encryptionKey="73c1838d7d8a6088ca2317fb5f29cd91"` }),
      async handler => {
        const outputDataSize = await handler.outputFile('file', data)
        const writeDataSize = await handler.writeFile('other', data)

        assert.equal(outputDataSize, await handler.getSizeOnDisk(`file`))
        assert(outputDataSize > Buffer.byteLength(data))
        assert.equal(writeDataSize, await handler.getSizeOnDisk(`other`))
        assert(writeDataSize > Buffer.byteLength(data))
      }
    )
  })
})
