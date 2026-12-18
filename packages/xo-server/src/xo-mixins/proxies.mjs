import assert from 'assert'
import contentType from 'content-type'
import cookie from 'cookie'
import isEmpty from 'lodash/isEmpty.js'
import omit from 'lodash/omit.js'
import parseSetCookie from 'set-cookie-parser'
import pumpify from 'pumpify'
import some from 'lodash/some.js'
import split2 from 'split2'
import { Agent } from 'undici'
import { compileTemplate } from '@xen-orchestra/template'
import { createLogger } from '@xen-orchestra/log'
import { decorateWith } from '@vates/decorate-with'
import { defer } from 'golike-defer'
import { format, parse } from 'json-rpc-peer'
import { incorrectState, invalidParameters, noSuchObject, objectAlreadyExists } from 'xo-common/api-errors.js'
import { parseDuration } from '@vates/parse-duration'
import { readChunk, readChunkStrict } from '@vates/read-chunk'
import { Readable } from 'node:stream'
import { Ref } from 'xen-api'
import { synchronized } from 'decorator-synchronized'
import { retry, timeout } from 'promise-toolbox'

import Collection from '../collection/redis.mjs'
import patch from '../patch.mjs'
import { debounceWithKey, REMOVE_CACHE_ENTRY } from '../_pDebounceWithKey.mjs'
import { extractIpFromVmNetworks } from '../_extractIpFromVmNetworks.mjs'
import { generateToken } from '../utils.mjs'

const PROXY_UNREACHABLE = 'PROXY_UNREACHABLE'

const CONNECTION_LOST_CODES = ['ECONNRESET', 'UND_ERR_SOCKET']

const UPDATER_STATE_RETRY_DELAY = 5e3

const DEBOUNCE_TIME_PROXY_STATE = 60000
const DEBOUNCE_TIME_PROXY_LICENSE = 24 * 60 * 60 * 1000

const synchronizedWrite = synchronized()

const log = createLogger('xo:proxy')

// the url embedded the authentication token, it is no longer exposed
//
// the field is kept as a message that doesn't parse as a URL: a script still using it as one fails, and the message
// points to the cause
const PROXY_URL_REMOVED_MESSAGE =
  'proxy.url is no longer exposed by Xen Orchestra because it contained the proxy authentication token, see the Xen Orchestra changelog'

function deprecatedAddProxyUrl(proxy) {
  delete proxy.authenticationToken
  proxy.url = PROXY_URL_REMOVED_MESSAGE
}

async function addProxyVersion(proxy) {
  try {
    const versionInfo = await this.callProxyMethod(proxy.id, 'system.getServerVersion')

    proxy.version = versionInfo
  } catch (error) {
    log.debug('addProxyVersion', { error, proxy })
  }
}

async function addProxyLicense(proxy) {
  try {
    proxy.license = await this.getProxyLicense(proxy.id)
  } catch (error) {
    log.debug('addProxyLicense', { error, proxy })
  }
}

function throwProxyAlreadyRegistered(proxy, message) {
  try {
    objectAlreadyExists({ objectId: proxy.id, objectType: 'proxy' })
  } catch (error) {
    error.message = message
    throw error
  }
}

async function populateProxy(proxy) {
  deprecatedAddProxyUrl(proxy)
  await addProxyVersion.call(this, proxy)
  await addProxyLicense.call(this, proxy)
  return proxy
}

export default class Proxy {
  constructor(app) {
    this._app = app

    this._agents = new Map()
    const rules = {
      '{date}': (date = new Date()) => date.toISOString(),
    }
    app.config.watch('xo-proxy', xoProxyConf => {
      this._generateDefaultProxyName = compileTemplate(xoProxyConf.proxyName, rules)
      this._generateDefaultVmName = compileTemplate(xoProxyConf.vmName, rules)
    })

    app.hooks.on('clean', () => this._db.rebuildIndexes())
    app.hooks.on('core started', () => {
      const db = (this._db = new Collection({
        connection: app._redis,
        indexes: ['address', 'vmUuid'],
        namespace: 'proxy',
        crypto: app.cryptoCredentials,
      }))
      app.hooks.emit('registerCollection', { collection: db, type: 'proxy', decorate: populateProxy.bind(this) })

      return app.addConfigManager(
        'proxies',
        () => db.get(),
        proxies => db.update(proxies)
      )
    })
  }

  _getAgent(timeout) {
    let agent = this._agents.get(timeout)
    if (agent === undefined) {
      agent = new Agent({
        connect: { rejectUnauthorized: false },
        headersTimeout: timeout,
        bodyTimeout: timeout,
      })
      this._agents.set(timeout, agent)
    }
    return agent
  }

  async _getChannel() {
    const PLACEHOLDER = '{xoChannel}'
    let channel = this._app.config.get('xo-proxy.channel')
    const i = channel.indexOf(PLACEHOLDER)
    if (i !== -1) {
      const xoChannel = await this._app.getCurrentChannel()
      channel = channel.slice(0, i) + xoChannel + channel.slice(i + PLACEHOLDER.length)
    }
    return channel
  }

  async _throwIfRegistered(address, vmUuid) {
    if (address != null) {
      const proxy = await this._db.first({ address })
      if (proxy !== undefined) {
        throwProxyAlreadyRegistered(proxy, `A proxy with the address (${address}) is already registered`)
      }
    }
    if (vmUuid != null) {
      const proxy = await this._db.first({ vmUuid })
      if (proxy !== undefined) {
        throwProxyAlreadyRegistered(proxy, `A proxy with the vm (${vmUuid}) is already registered`)
      }
    }
  }

  @synchronizedWrite
  async registerProxy({ address, authenticationToken, name = this._generateDefaultProxyName(), vmUuid }) {
    if (address === undefined && vmUuid === undefined) {
      throw invalidParameters('at least one of address and vmUuid must be defined')
    }

    if (authenticationToken === undefined) {
      authenticationToken = await generateToken()
    }

    await this._throwIfRegistered(address, vmUuid)

    const { id } = await this._db.add({
      address,
      authenticationToken,
      name,
      vmUuid,
    })
    return id
  }

  async unregisterProxy(id) {
    const { vmUuid } = await this._getProxy(id)

    await this._db.remove(id)

    if (vmUuid !== undefined) {
      // waiting the unbind of the license in order to be available at the end of the method call
      await this._app
        .unbindLicense?.({
          boundObjectId: vmUuid,
          productId: this._app.config.get('xo-proxy.licenseProductId'),
        })
        .catch(log.warn)
      this.getProxyLicense(REMOVE_CACHE_ENTRY, id)
    }
  }

  async destroyProxy(id) {
    const { vmUuid } = await this._getProxy(id)
    if (vmUuid !== undefined) {
      try {
        await this._app.getXapiObject(vmUuid).$destroy()
      } catch (error) {
        if (!noSuchObject.is(error)) {
          throw error
        }
      }
    }
    return this.unregisterProxy(id)
  }

  async _getProxy(id) {
    const proxy = await this._db.first(id)
    if (proxy === undefined) {
      throw noSuchObject(id, 'proxy')
    }
    return proxy
  }

  async getProxy(id) {
    const proxy = await this._getProxy(id)
    await populateProxy.call(this, proxy)

    return proxy
  }

  // unlike getProxy, does not contact the appliance to avoid waiting for timeout when unreachable
  async getProxyVmUuid(id) {
    const { vmUuid } = await this._getProxy(id)
    return vmUuid
  }

  async getAllProxies() {
    const proxies = await this._db.get()
    await Promise.all(proxies.map(proxy => populateProxy.call(this, proxy)))
    return proxies
  }

  // requireAddressOrVm is opt-in: deployProxy removes the VM of a proxy before setting the new one
  @synchronizedWrite
  async updateProxy(id, { address, authenticationToken, name, vmUuid }, { requireAddressOrVm = false } = {}) {
    const proxy = await this._getProxy(id)
    await this._throwIfRegistered(
      proxy.address !== address ? address : undefined,
      proxy.vmUuid !== vmUuid ? vmUuid : undefined
    )

    patch(proxy, { address, authenticationToken, name, vmUuid })
    if (requireAddressOrVm && (address !== undefined || vmUuid !== undefined) && !proxy.address && !proxy.vmUuid) {
      throw invalidParameters('at least one of address and vmUuid must be kept')
    }
    await this._db.update(proxy)

    if (vmUuid !== undefined) {
      this.getProxyLicense(REMOVE_CACHE_ENTRY, id)
    }

    await populateProxy.call(this, proxy)
    return proxy
  }

  async upgradeProxyAppliance(id, { force = false, ignoreRunningJobs = force }) {
    if (!ignoreRunningJobs) {
      const stream = await this.callProxyMethod(id, 'backup.listRunningJobs', undefined, { assertType: 'iterator' })
      const ids = []
      for await (const id of stream) {
        ids.push(id)
      }
      if (ids.length !== 0) {
        throw incorrectState({ actual: ids, expected: [], object: 'runningJobs' })
      }
    }

    if (force) {
      // reboot upgrade (only available if the VM is known)
      await this.updateProxyAppliance(id, { upgrade: true })
    } else {
      // quick API upgrade
      const timeout = this._app.config.getDuration('xo-proxy.xoaUpgradeTimeout')
      try {
        await this.callProxyMethod(id, 'appliance.updater.upgrade', undefined, { timeout })
      } catch (error) {
        // the proxy restarts at the end of a successful upgrade, before answering
        if (!CONNECTION_LOST_CODES.includes(error.cause?.code) || !(await this._isProxyUpToDate(id, timeout))) {
          throw error
        }
      }
    }

    this.getProxyApplianceUpdaterState(REMOVE_CACHE_ENTRY, id)
  }

  async _isProxyUpToDate(id, timeout) {
    const deadline = Date.now() + timeout
    const { state } = await retry(() => this.callProxyMethod(id, 'appliance.updater.getState'), {
      delay: UPDATER_STATE_RETRY_DELAY,
      retries: Infinity,
      when: error => error.code === PROXY_UNREACHABLE && Date.now() < deadline,
    })
    return state === 'xoa-up-to-date'
  }

  async updateProxyAppliance(id, { httpProxy, register = false, upgrade = false, xoaPassword }) {
    let credentials
    if (register) {
      const { registrationEmail: email, registrationToken } = await this._app.getApplianceRegistration()
      credentials = JSON.stringify({ email, registrationToken })
    }

    const { vmUuid } = await this._getProxy(id)
    const xapi = this._app.getXapi(vmUuid)
    await xapi.getObject(vmUuid).update_xenstore_data({
      'vm-data/system-account-xoa-password': xoaPassword,
      'vm-data/xoa-updater-channel': upgrade ? JSON.stringify(await this._getChannel()) : undefined,
      'vm-data/xoa-updater-credentials': credentials,
      'vm-data/xoa-updater-proxy-url': httpProxy && JSON.stringify(httpProxy),
    })

    try {
      await xapi.rebootVm(vmUuid)
    } catch (error) {
      if (error.code !== 'VM_BAD_POWER_STATE') {
        throw error
      }

      await xapi.startVm(vmUuid)
    }

    await xapi._waitObjectState(vmUuid, vm => extractIpFromVmNetworks(vm.$guest_metrics?.networks) !== undefined)
  }

  @decorateWith(debounceWithKey, DEBOUNCE_TIME_PROXY_STATE, id => id, false)
  async getProxyApplianceUpdaterState(id) {
    try {
      // ensure the updater is using the expected channel otherwise the state will not be correct
      await this.callProxyMethod(id, 'appliance.updater.configure', { channel: await this._getChannel() })
    } catch (error) {
      // getState would fail the same way, after waiting for another timeout
      if (error.code === PROXY_UNREACHABLE) {
        throw error
      }
      log.warn('failed to set proxy updater channel', { error })
    }

    return this.callProxyMethod(id, 'appliance.updater.getState')
  }

  @decorateWith(debounceWithKey, DEBOUNCE_TIME_PROXY_LICENSE, id => id, false)
  async getProxyLicense(id) {
    const { vmUuid } = await this._getProxy(id)
    const licenses = await this._app.getLicenses?.()
    return licenses?.find(
      license =>
        license.productId === this._app.config.get('xo-proxy.licenseProductId') && license.boundObjectId === vmUuid
    )
  }

  @decorateWith(defer)
  async _createProxyVm($defer, srId, licenseId, { httpProxy, networkId, networkConfiguration }) {
    const app = this._app
    const xoProxyConf = app.config.get('xo-proxy')

    const namespace = xoProxyConf.namespace
    const {
      [namespace]: { xva },
    } = await app.getResourceCatalog()
    const xapi = app.getXapi(srId)
    let sourceStream
    try {
      sourceStream = await app.requestResource({
        id: xva.id,
        namespace,
        version: xva.version,
      })
    } catch (error) {
      const newErr = new Error('Error while building the proxy VM source stream', { cause: error })
      throw newErr
    }

    // ensure source is readable
    try {
      const chunk = await readChunkStrict(sourceStream, 1024)
      sourceStream.unshift(chunk)
    } catch (error) {
      const newErr = new Error('Error while reading proxy VM from source  ', { cause: error })
      throw newErr
    }

    const vmRef = await xapi.VM_import(sourceStream, srId && app.getObject(srId, 'SR')._xapiRef)
    const vm = await xapi._getOrWaitObject(vmRef)

    $defer.onFailure(() => xapi.VM_destroy(vm.$ref))

    const arg = { licenseId, boundObjectId: vm.uuid }
    await app.bindLicense(arg)
    $defer.onFailure(() => app.unbindLicense(arg))

    if (networkId !== undefined) {
      await Promise.all([
        ...vm.VIFs.map(vif => xapi.deleteVif(vif)),
        xapi.VIF_create({ network: xapi.getObject(networkId).$ref, VM: vm.$ref }),
      ])
    }

    const date = new Date()
    const proxyAuthenticationToken = await generateToken()

    const [password, { registrationToken, registrationEmail: email }] = await Promise.all([
      generateToken(10),
      app.getApplianceRegistration(),
    ])
    const xenstoreData = {
      // will be removed by xoa-first-run
      'vm-data/system-account-xoa-password': password,

      // will be removed by xo-proxy
      'vm-data/xo-proxy-authenticationToken': JSON.stringify(proxyAuthenticationToken),

      // will be removed by xoa-updater
      'vm-data/xoa-updater-credentials': JSON.stringify({
        email,
        registrationToken,
      }),
      'vm-data/xoa-updater-channel': JSON.stringify(await this._getChannel()),
    }
    if (httpProxy !== undefined) {
      // will be removed by xoa-updater
      xenstoreData['vm-data/xoa-updater-proxy-url'] = JSON.stringify(httpProxy)
    }
    if (networkConfiguration !== undefined) {
      // will be removed by xoa-first-run
      xenstoreData['vm-data/ip'] = networkConfiguration.ip
      xenstoreData['vm-data/gateway'] = networkConfiguration.gateway
      xenstoreData['vm-data/netmask'] = networkConfiguration.netmask
      xenstoreData['vm-data/dns'] = networkConfiguration.dns
    }
    await Promise.all([
      vm.add_tags(xoProxyConf.vmTag),
      vm.set_name_label(this._generateDefaultVmName(date)),
      vm.update_xenstore_data(xenstoreData),
    ])

    await xapi.startVm(vm.$id)

    return {
      date,
      proxyAuthenticationToken,
      vm,
    }
  }

  async deployProxy(srId, licenseId, { httpProxy, networkConfiguration, networkId, proxyId } = {}) {
    const app = this._app
    const xoProxyConf = app.config.get('xo-proxy')

    const redeploy = proxyId !== undefined
    if (redeploy) {
      const { vmUuid } = await this._getProxy(proxyId)
      if (vmUuid !== undefined) {
        try {
          await app.getXapiObject(vmUuid).$destroy()
        } catch (error) {
          if (!noSuchObject.is(error)) {
            throw error
          }
        }
        await Promise.all([
          app
            .unbindLicense({
              boundObjectId: vmUuid,
              productId: xoProxyConf.licenseProductId,
            })
            .catch(log.warn),
          this.updateProxy(proxyId, {
            vmUuid: null,
          }),
        ])
      }
    }

    let { date, proxyAuthenticationToken, vm } = await this._createProxyVm(srId, licenseId, {
      httpProxy,
      networkConfiguration,
      networkId,
    })

    if (redeploy) {
      await this.updateProxy(proxyId, {
        authenticationToken: proxyAuthenticationToken,
        vmUuid: vm.uuid,
      })
      this.getProxyLicense(REMOVE_CACHE_ENTRY, proxyId)
    } else {
      proxyId = await this.registerProxy({
        authenticationToken: proxyAuthenticationToken,
        name: this._generateDefaultProxyName(date),
        vmUuid: vm.uuid,
      })
    }

    const xapi = app.getXapi(srId)

    // ensure appliance has an IP address
    const vmNetworksTimeout = parseDuration(xoProxyConf.vmNetworksTimeout)
    vm = await timeout.call(
      xapi._waitObjectState(vm.$id, _ => Ref.isNotEmpty(_.guest_metrics)),
      vmNetworksTimeout
    )
    await timeout.call(
      xapi._waitObjectState(vm.guest_metrics, guest_metrics =>
        networkConfiguration === undefined
          ? !isEmpty(guest_metrics.networks)
          : some(guest_metrics.networks, ip => ip === networkConfiguration.ip)
      ),
      vmNetworksTimeout
    )

    // wait for the appliance to be upgraded
    const xoaUpgradeTimeout = parseDuration(xoProxyConf.xoaUpgradeTimeout)
    await timeout.call(
      xapi._waitObjectState(vm.$id, ({ xenstore_data }) => xenstore_data['vm-data/xoa-updater-channel'] === undefined),
      xoaUpgradeTimeout
    )

    await this.checkProxyHealth(proxyId)

    return proxyId
  }

  async checkProxyHealth(id) {
    await this.callProxyMethod(id, 'system.getServerVersion')
  }

  // enum assertType {iterator, scalar, stream}
  async callProxyMethod(
    id,
    method,
    params,
    { assertType = 'scalar', timeout = this._app.config.getDuration('xo-proxy.callTimeout') } = {}
  ) {
    const proxy = await this._getProxy(id)

    const url = new URL('https://localhost/api/v1')
    const headers = {
      'Content-Type': 'application/json',
      Cookie: cookie.serialize('authenticationToken', proxy.authenticationToken),
    }
    if (assertType !== 'scalar') {
      // the proxy streams ndjson and binary responses incrementally; a compressor
      // buffers them (brotli emits nothing until its window fills), so the response
      // headers are never flushed and `headersTimeout` fires
      headers['Accept-Encoding'] = 'identity'
    }
    const request = {
      body: format.request(0, method, params),
      headers,
      method: 'POST',
      dispatcher: this._getAgent(timeout),
    }

    if (proxy.address !== undefined) {
      url.host = proxy.address
    } else {
      const vm = this._app.getXapi(proxy.vmUuid).getObjectByUuid(proxy.vmUuid)

      const address = extractIpFromVmNetworks(vm.$guest_metrics?.networks)
      if (address === undefined) {
        const error = new Error('cannot get the proxy address')
        error.code = PROXY_UNREACHABLE
        error.proxy = omit(proxy, 'authenticationToken')
        throw error
      }

      url.hostname = address.includes(':') ? `[${address}]` : address
    }

    let response
    try {
      response = await fetch(url, request)
    } catch (error) {
      error.code = PROXY_UNREACHABLE
      throw error
    }
    if (!response.ok) {
      await response.body?.cancel() // free the socket
      throw new Error(`${response.status} ${response.statusText}`)
    }

    const authenticationToken = parseSetCookie(response.headers.getSetCookie(), {
      map: true,
    }).authenticationToken?.value
    if (authenticationToken !== undefined) {
      await this.updateProxy(id, { authenticationToken })
    }

    const stream = Readable.fromWeb(response.body)

    const responseType = contentType.parse(response.headers.get('content-type'))?.type
    if (responseType === 'application/octet-stream') {
      if (assertType !== 'stream') {
        stream.destroy()
        throw new Error(`expect the result to be ${assertType}`)
      }
      return stream
    }

    assert.strictEqual(responseType, 'application/json')

    const lines = pumpify.obj(stream, split2(JSON.parse))
    const firstLine = await readChunk(lines)

    const result = parse.result(firstLine)
    const isIterator = result.$responseType === 'ndjson'
    if (assertType !== (isIterator ? 'iterator' : 'scalar')) {
      lines.destroy()
      throw new Error(`expect the result to be ${assertType}`)
    }

    if (isIterator) {
      return lines
    }
    lines.destroy()
    return result
  }
}
