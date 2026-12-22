import filter from 'lodash/filter.js'
import find from 'lodash/find.js'
import keyBy from 'lodash/keyBy.js'
import mapValues from 'lodash/mapValues.js'
import pickBy from 'lodash/pickBy.js'
import semver from 'semver'
import some from 'lodash/some.js'
import unzip from 'unzipper'
import { asyncEach } from '@vates/async-each'
import { Readable } from 'node:stream'
import { createLogger } from '@xen-orchestra/log'
import { decorateObject } from '@vates/decorate-with'
import { defer as deferrable } from 'golike-defer'
import { pRetry, timeout } from 'promise-toolbox'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'

import ensureArray from '../../_ensureArray.mjs'
import { debounceWithKey, REMOVE_CACHE_ENTRY } from '../../_pDebounceWithKey.mjs'
import { listRpuPlanChange, noopRpuRecorder, noRpuResume } from '../../_rpuRecovery.mjs'
import { rpuCheck } from '../../_rpuPrecheck.mjs'
import { forEach, mapFilter, parseXml } from '../../utils.mjs'

import { classifyHostUpdateFailure, getHostUpdateFailureMessage, isUpdaterBusyError } from '../_hostUpdateFailure.mjs'
import { getLinstorIssues, truncateLinstorIssues, waitLinstorHealthy } from '../_linstorHealth.mjs'
import { isHostRunning, useUpdateSystem } from '../utils.mjs'
import { incorrectState, notImplemented } from 'xo-common/api-errors.js'

// TOC -------------------------------------------------------------------------

// # HELPERS
//    _isXcp
//    _ejectToolsIsos
//    _getXenUpdates           Map of Objects
// # LIST
//    _listXcpUpdates          XCP available updates - Array of Objects
//    _listXsUpdates           XS >= 8.4 available updates - Array of Objects
//    _fetchXsUpdatesEndpoint  XS >= 8.4 fetch `/updates` endpoint
//    _listPatches             XS patches (installed or not) - Map of Objects
//    _listInstalledPatches    XS installed patches on the host - Map of Booleans
//    _listInstallablePatches  XS (host, requested patches) → sorted patches that are not installed and not conflicting - Array of Objects
//    listMissingPatches       HL: installable patches (XS) or updates (XCP) - Array of Objects
//    findPatches              HL: get XS patches IDs from names
// # INSTALL
//    _xcpUpdate               XCP yum update
//    _legacyUploadPatch       XS legacy upload
//    _uploadPatch             XS upload on a dedicated VDI
//    installPatches           HL: install patches (XS) or yum update (XCP) on hosts

// HELPERS ---------------------------------------------------------------------

const PENDING_GUIDANCES_LEVEL = {
  mandatory: 0,
  recommended: 1,
  full: 2,
}

const ENABLE_HOST_TIMEOUT = 60e3

// between the attempts to update a host whose packages could not be downloaded:
// the host stays evacuated in the meantime
const HOST_UPDATE_RETRY_DELAYS = [5 * 60e3, 10 * 60e3, 30 * 60e3]

const log = createLogger('xo:xapi')

const _isXcp = host => host.software_version.product_brand === 'XCP-ng'
const _isXs = host => host.software_version.product_brand === 'XenServer'
const _isXsWithCdnUpdates = host => _isXs(host) && semver.gt(host.software_version.product_version, '8.3.0')

// The guidances of the updates of a host, as listed by the updates endpoint of
// XenServer, when they restart its VMs. Empty otherwise
const listGuidancesRestartingVms = ({ guidance: { full, mandatory, recommended } }) => {
  const guidances = [...full, ...mandatory, ...recommended]
  return ['RestartVM', 'RestartDeviceModel'].some(guidance => guidances.includes(guidance)) ? guidances : []
}

/**
 * Whether a rolling pool update keeps a recovery record: only when the pool's
 * master runs XCP-ng or XenServer 8.4+, older XenServer and CH run it without
 * one.
 *
 * @param {{ software_version: { product_brand: string, product_version: string } }} host - master of the pool
 * @returns {boolean}
 */
export const supportsRpuRecovery = host => _isXcp(host) || _isXsWithCdnUpdates(host)

const LISTING_DEBOUNCE_TIME_MS = 60000

// the update an interrupted attempt started outlives xo-server on the host: a
// resumed attempt waits for it, as long as an update may last (`hostUpdateTimeout`)
const UPDATER_BUSY_DELAY = 10e3

async function _listMissingPatches(hostId) {
  const host = this.getObject(hostId)
  return _isXcp(host)
    ? this._listXcpUpdates(host)
    : _isXs(host) && semver.gt(host.software_version.product_version, '8.3.0')
      ? this._listXsUpdates(host)
      : // TODO: list paid patches of free hosts as well so the UI can show them
        this._listInstallablePatches(host)
}

const listMissingPatches = debounceWithKey(_listMissingPatches, LISTING_DEBOUNCE_TIME_MS, hostId => hostId)

// the packages a rolling pool update updates on every host of a pool with
// LINSTOR before the first reboot, in that order
// the precheck feeds a page: it does not wait as long as the run for a LINSTOR
// which does not answer
const PRECHECK_LINSTOR_TIMEOUT = 30e3

const LINSTOR_PACKAGES = ['xcp-ng-xapi-plugins', 'xcp-ng-linstor', 'linstor-satellite', 'linstor-controller']

// the members left outdated under a master which is up to date
const listOutdatedMembers = (master, hasMissingPatchesByHost) =>
  hasMissingPatchesByHost[master.uuid] ? [] : Object.keys(pickBy(hasMissingPatchesByHost))

// =============================================================================

const methods = {
  // raw { uuid: patch } map translated from updates.ops.xenserver.com/xenserver/updates.xml
  // FIXME: should be static
  async _getXenUpdates() {
    const response = await this.xo.httpRequest('https://updates.ops.xenserver.com/xenserver/updates.xml')

    const data = parseXml(Buffer.from(await response.arrayBuffer())).patchdata

    const patches = { __proto__: null }
    forEach(data.patches.patch, patch => {
      patches[patch.uuid] = {
        date: patch.timestamp,
        description: patch['name-description'],
        documentationUrl: patch.url,
        guidance: patch['after-apply-guidance'],
        name: patch['name-label'],
        url: patch['patch-url'],
        id: patch.uuid,
        uuid: patch.uuid,
        conflicts: ensureArray(patch.conflictingpatches).map(patch => patch.conflictingpatch.uuid),
        requirements: ensureArray(patch.requiredpatches).map(patch => patch.requiredpatch.uuid),
        paid: patch['update-stream'] === 'premium',
        upgrade: /^(XS|CH)\d{2,}$/.test(patch['name-label']),
        // TODO: what does it mean, should we handle it?
        // version: patch.version,
      }
      if (patches[patch.uuid].conflicts[0] === undefined) {
        patches[patch.uuid].conflicts.length = 0
      }
      if (patches[patch.uuid].requirements[0] === undefined) {
        patches[patch.uuid].requirements.length = 0
      }
    })

    const resolveVersionPatches = function (uuids) {
      const versionPatches = { __proto__: null }

      forEach(ensureArray(uuids), ({ uuid }) => {
        versionPatches[uuid] = patches[uuid]
      })

      return versionPatches
    }

    const versions = { __proto__: null }
    let latestVersion
    forEach(data.serverversions.version, version => {
      versions[version.value] = {
        date: version.timestamp,
        name: version.name,
        id: version.value,
        documentationUrl: version.url,
        patches: resolveVersionPatches(version.patch),
      }

      if (version.latest) {
        latestVersion = versions[version.value]
      }
    })

    return {
      patches,
      latestVersion,
      versions,
    }
  },

  // eject all ISOs from all the host's VMs when installing patches
  // if hostRef is not specified: eject ISOs on all the pool's VMs
  async _ejectToolsIsos(hostRef) {
    return Promise.all(
      mapFilter(this.objects.all, vm => {
        if (vm.$type !== 'vm' || (hostRef && vm.resident_on !== hostRef)) {
          return
        }

        const shouldEjectCd = some(vm.$VBDs, vbd => {
          const vdi = vbd.$VDI

          return vdi && vdi.is_tools_iso
        })

        if (shouldEjectCd) {
          return this.ejectCdFromVm(vm.$id)
        }
      })
    )
  },

  // LIST ----------------------------------------------------------------------

  // list all yum updates available for a XCP-ng host
  // (hostObject) → { uuid: patchObject }
  async _listXcpUpdates(host) {
    const result = JSON.parse(
      await pRetry(() => this.call('host.call_plugin', host.$ref, 'updater.py', 'check_update', {}), {
        delay: 2000,
        tries: 10,
        when: isUpdaterBusyError,
        onRetry() {
          log.warn('updater plugin busy, retrying check_update', {
            attempt: this.attemptNumber,
            delay: this.delay,
            host: host.uuid,
          })
        },
      })
    )

    if (result.error != null) {
      throw new Error(result.error)
    }

    return result
  },

  // A resumed attempt lists again rather than from the cache. The updater may
  // still run the update of the interrupted attempt (patches or LINSTOR
  // packages), which an automatic resume right after a restart of xo-server
  // always meets: wait for its end
  async _listMissingPatchesOnResume(hostId) {
    const deadline = Date.now() + this._hostUpdateTimeout
    return pRetry(
      async () => {
        await this.listMissingPatches(REMOVE_CACHE_ENTRY, hostId)
        return this.listMissingPatches(hostId)
      },
      {
        delay: UPDATER_BUSY_DELAY,
        tries: Infinity,
        when: error => isUpdaterBusyError(error) && Date.now() < deadline,
      }
    )
  },

  /**
   * fetch XS >= 8.4 updates
   * @param {Host} host
   * @returns {Promise<{
   * hosts: Array<{
   *  ref: String,
   *  guidance: {
   *    mandatory: Array<String>,
   *    recommended: Array<String>,
   *    full: Array<String>
   *  },
   *  RPMS: Array<String>,
   *  updates: Array<String>,
   *  livepatches: Array<{
   *    component: String,
   *    base_build_id: String,
   *    base_release: String,
   *    to_version: String,
   *    to_release: String
   *  }>
   * }>,
   * updates: Array<{
   *  id: String,
   *  summary: String,
   *  description: String,
   *  "special-info": String,
   *  URL: String,
   *  type: String,
   *  issued: String,
   *  severity: String,
   *  livepatches: Array,
   *  guidance: {
   *    mandatory: Array<String>,
   *    recommended: Array<String>,
   *    full: Array<String>
   *  },
   *  title: String,
   * }>,
   * hash: String
   * }>}
   */
  async _fetchXsUpdatesEndpoint(host) {
    const { xo } = this

    const serverId = xo.getXenServerIdByObject({ $pool: host.$pool.uuid, id: host.uuid })
    const server = await xo.getXenServerWithCredentials(serverId)

    const url = new URL(`http://${server.host}/updates`)
    url.protocol = this._url.protocol
    const opts = {
      headers: { Authorization: `Basic ${Buffer.from(`${server.username}:${server.password}`).toString('base64')}` },
      rejectUnauthorized: !this._allowUnauthorized,
    }

    const resp = await xo.httpRequest(url, opts)
    return resp.json()
  },

  // List updates for XS >= 8.4
  async _listXsUpdates(host) {
    const xsUpdates = await this._fetchXsUpdatesEndpoint(host)
    const updateById = keyBy(xsUpdates.updates, 'id')

    const updatesInfo = xsUpdates.hosts.find(_host => _host.ref === host.$ref)
    if (updatesInfo === undefined) {
      throw new Error(`Host ref: ${host.$ref} match no hosts`)
    }

    const hostUpdates = updatesInfo.updates.map(updateId => {
      const update = updateById[updateId]

      const guidances = new Set(Object.values(update.guidance).flat())

      // issued date are in invalid format: '20240926T08:30:08Z'
      // add - to respect the ISO 8601 format
      const formattedDate = update.issued.replace(/^(\d{4})(\d{2})(\d{2})T/, '$1-$2-$3T')

      // Sometimes the update description can be an empty string.
      // So I add the update summary to always have some context
      const description = `${update.summary}\n${update.description}`

      return {
        date: formattedDate,
        description,
        documentationUrl: update.URL === 'None' ? undefined : update.URL,
        guidance: Array.from(guidances).join(', '),
        name: update.id,
      }
    })

    return hostUpdates
  },

  // list all patches provided by Citrix for this host version regardless
  // of if they're installed or not
  // ignores upgrade patches
  // (hostObject) → { uuid: patchObject }
  async _listPatches(host) {
    const versions = (await this._getXenUpdates()).versions

    const hostVersions = host.software_version
    const version = versions[hostVersions.product_version] || versions[hostVersions.product_version_text]

    return version ? pickBy(version.patches, patch => !patch.upgrade) : {}
  },

  // list patches installed on the host
  // (hostObject) → { uuid: boolean }
  _listInstalledPatches(host) {
    const installed = { __proto__: null }

    // Legacy XS patches
    if (!useUpdateSystem(host)) {
      forEach(host.$patches, hostPatch => {
        installed[hostPatch.$pool_patch.uuid] = true
      })
      return installed
    }
    // ----------

    forEach(host.$updates, update => {
      // ignore packs
      if (update.name_label.startsWith('XS')) {
        installed[update.uuid] = true
      }
    })

    return installed
  },

  // TODO: handle upgrade patches
  // (hostObject, [ patchId ]) → [ patchObject ]
  async _listInstallablePatches(host, requestedPatches) {
    const all = await this._listPatches(host)
    const installed = this._listInstalledPatches(host)

    let getAll = false
    if (requestedPatches === undefined) {
      getAll = true
      requestedPatches = Object.keys(all)
    }
    const freeHost = this.pool.$master.license_params.sku_type === 'free'
    // We assume:
    // - no conflict transitivity (If A conflicts with B and B with C, Citrix should tell us explicitly that A conflicts with C)
    // - no requirements transitivity (If A requires B and B requires C, Citrix should tell us explicitly that A requires C)
    // - sorted requirements (If A requires B and C, then C cannot require B)
    // For each requested patch:
    // - throw if not found
    // - throw if already installed
    // - ignore if already in installable (may have been added because of requirements)
    // - if paid patch on free host: either ignore (listing all the patches) or throw (patch is requested)
    // - throw if conflicting patches installed
    // - throw if conflicting patches in installable
    // - throw if one of the requirements is not found
    // - push its required patches in installable
    // - push it in installable
    const installable = []
    forEach(requestedPatches, id => {
      const patch = all[id]
      if (patch === undefined) {
        throw new Error(`patch not found: ${id}`)
      }

      if (installed[id] !== undefined) {
        if (getAll) {
          return
        }
        throw new Error(`patch already installed: ${patch.name} (${id})`)
      }

      if (find(installable, { id }) !== undefined) {
        return
      }

      if (patch.paid && freeHost) {
        if (getAll) {
          return
        }
        throw new Error(`requested patch ${patch.name} (${id}) requires a XenServer license`)
      }

      let conflictId
      if ((conflictId = find(patch.conflicts, conflictId => installed[conflictId] !== undefined)) !== undefined) {
        if (getAll) {
          log.debug(`patch ${patch.name} (${id}) conflicts with installed patch ${conflictId}`)
          return
        }
        throw new Error(`patch ${patch.name} (${id}) conflicts with installed patch ${conflictId}`)
      }

      if ((conflictId = find(patch.conflicts, conflictId => find(installable, { id: conflictId }))) !== undefined) {
        if (getAll) {
          log.debug(`patches ${id} and ${conflictId} conflict with eachother`)
          return
        }
        throw new Error(`patches ${id} and ${conflictId} conflict with eachother`)
      }

      // add requirements
      forEach(patch.requirements, id => {
        const requiredPatch = all[id]
        if (requiredPatch === undefined) {
          throw new Error(`required patch ${id} not found`)
        }
        if (!installed[id] && find(installable, { id }) === undefined) {
          if (requiredPatch.paid && freeHost) {
            throw new Error(`required patch ${requiredPatch.name} (${id}) requires a XenServer license`)
          }
          installable.push(requiredPatch)
        }
      })

      // add itself
      installable.push(patch)
    })

    return installable
  },

  // high level
  listMissingPatches,

  // convenient method to find which patches should be installed from a
  // list of patch names
  // e.g.: compare the installed patches of 2 hosts by their
  // names (XS..E...) then find the patches global ID
  // [ names ] → [ IDs ]
  async findPatches(names) {
    const all = await this._listPatches(this.pool.$master)
    return filter(all, patch => names.includes(patch.name)).map(patch => patch.id)
  },

  // INSTALL -------------------------------------------------------------------

  async _xcpUpdate(hosts) {
    if (hosts === undefined) {
      hosts = Object.values(this.objects.indexes.type.host)
    }

    // XCP-ng hosts need to be updated one at a time starting with the pool master
    // https://github.com/vatesfr/xen-orchestra/issues/4468
    hosts = hosts.sort(({ $ref }) => ($ref === this.pool.master ? -1 : 1))
    for (const host of hosts) {
      // With throw in case of error with XCP-ng>=8.2.1
      const result = await timeout.call(
        this.callAsync('host.call_plugin', host.$ref, 'updater.py', 'update', {}),
        this._hostUpdateTimeout
      )

      // Defined and different than 0 in case of error with XCP-ng<8.2.1
      const { exit } = result
      if (exit !== undefined && exit !== 0) {
        throw new Error(result.stderr)
      }

      // `stdout` may be undefined depending on the XCP-ng version, always log
      // a meaningful end-of-install line (this step can last >15 minutes)
      log.debug(`patches installed on host ${host.uuid}`, { stdout: result.stdout })
      await host.update_other_config('rpm_patch_installation_time', String(Date.now() / 1000))
    }
  },

  // Legacy XS patches: upload a patch on a pool before installing it
  async _legacyUploadPatch(uuid, xsCredentials) {
    // check if the patch has already been uploaded
    try {
      return this.getObjectByUuid(uuid)
    } catch (e) {}

    log.debug(`legacy downloading patch ${uuid}`)

    const patchInfo = (await this._getXenUpdates()).patches[uuid]
    if (!patchInfo) {
      throw new Error('no such patch ' + uuid)
    }

    const { username, apikey } = xsCredentials
    const response = await this.xo.httpRequest(patchInfo.url, { auth: `${username}:${apikey}` })
    let stream = Readable.fromWeb(response.body)
    stream = await new Promise((resolve, reject) => {
      const PATCH_RE = /\.xsupdate$/
      stream
        .pipe(unzip.Parse())
        .on('entry', entry => {
          if (PATCH_RE.test(entry.path)) {
            entry.length = entry.vars.uncompressedSize
            resolve(entry)
          } else {
            entry.autodrain()
          }
        })
        .on('error', reject)
    })

    const patchRef = await this.putResource(stream, '/pool_patch_upload', {
      task: this.task_create('Patch upload', patchInfo.name),
    })

    return this._getOrWaitObject(patchRef)
  },
  // ----------

  // upload patch on a VDI on a shared SR
  async _uploadPatch($defer, uuid, xsCredentials) {
    log.debug(`downloading patch ${uuid}`)

    const patchInfo = (await this._getXenUpdates()).patches[uuid]
    if (!patchInfo) {
      throw new Error('no such patch ' + uuid)
    }

    const { username, apikey } = xsCredentials
    const response = await this.xo.httpRequest(patchInfo.url, { auth: `${username}:${apikey}` })
    let stream = Readable.fromWeb(response.body)
    stream = await new Promise((resolve, reject) => {
      stream
        .pipe(unzip.Parse())
        .on('entry', entry => {
          entry.length = entry.vars.uncompressedSize
          resolve(entry)
        })
        .on('error', reject)
    })

    const sr = this.findAvailableSr(stream.length)
    if (sr === undefined) {
      return
    }

    const vdi = await this.createTemporaryVdiOnSr(
      stream,
      sr,
      '[XO] Patch ISO',
      'small temporary VDI to store a patch ISO'
    )
    $defer(() => vdi.$destroy())

    return vdi
  },

  async _poolWideInstall($defer, patches, xsCredentials) {
    // New XS patching system: https://support.citrix.com/article/CTX473972/upcoming-changes-in-xencenter
    if (xsCredentials?.username === undefined || xsCredentials?.apikey === undefined) {
      throw new Error('XenServer credentials not found. See https://docs.xen-orchestra.com/updater#xenserver-updates')
    }

    // Legacy XS patches
    if (!useUpdateSystem(this.pool.$master)) {
      // for each patch: pool_patch.pool_apply
      for (const p of patches) {
        const [patch] = await Promise.all([
          this._legacyUploadPatch(p.uuid, xsCredentials),
          this._ejectToolsIsos(this.pool.$master.$ref),
        ])

        await this.call('pool_patch.pool_apply', patch.$ref)
      }
      return
    }
    // ----------

    // for each patch: pool_update.introduce → pool_update.pool_apply
    for (const p of patches) {
      const [vdi] = await Promise.all([this._uploadPatch($defer, p.uuid, xsCredentials), this._ejectToolsIsos()])
      if (vdi === undefined) {
        throw new Error('patch could not be uploaded')
      }

      const updateRef = await this.call('pool_update.introduce', vdi.$ref)

      // Checks for license restrictions (and other conditions?)
      await Promise.all(
        filter(this.objects.all, { $type: 'host' }).map(host => this.call('pool_update.precheck', updateRef, host.$ref))
      )

      log.debug(`installing patch ${p.uuid}`)
      await this.call('pool_update.pool_apply', updateRef)
    }
  },

  async _hostInstall(patches, host) {
    throw new Error('single host install not implemented')
    // Legacy XS patches
    // for each patch: pool_patch.apply
    // ----------
    // for each patch: pool_update.introduce → pool_update.apply
  },

  // high level
  // install specified patches on specified hosts
  //
  // no hosts specified: pool-wide install (only the pool master installed patches will be considered)
  // no patches specified: install either the pool master's missing patches (no hosts specified) or each host's missing patches
  //
  // patches will be ignored for XCP (always updates completely)
  // patches that are already installed will be ignored (XS only)
  //
  // xsHash is the hash returned by `xe pool-sync-updates` (only for XS >= 8.4)
  //
  // XS pool-wide optimization only works when no hosts are specified
  // it may install more patches that specified if some of them require other patches
  async installPatches({ patches, hosts, xsCredentials, xsHash } = {}) {
    const master = this.pool.$master
    // XCP
    if (_isXcp(master)) {
      return this._xcpUpdate(hosts)
    }

    // XS >= 8.4
    if (_isXsWithCdnUpdates(master)) {
      return this.xsCdnUpdate(hosts, xsHash)
    }

    // XS
    // TODO: assert consistent time
    const poolWide = hosts === undefined
    if (poolWide) {
      log.debug('patches that were requested to be installed', patches)
      const installablePatches = await this._listInstallablePatches(this.pool.$master, patches)

      log.debug(
        'patches that will actually be installed',
        installablePatches.map(patch => patch.uuid)
      )

      return this._poolWideInstall(installablePatches, xsCredentials)
    }

    // for each host
    // get installable patches
    // filter patches that should be installed
    // sort patches
    // host-by-host install
    throw new Error('non pool-wide install not implemented')
  },

  async xsCdnUpdate(hosts, hash) {
    if (hosts === undefined) {
      hosts = Object.values(this.objects.indexes.type.host)
    }

    if (hash === undefined) {
      hash = (await this._fetchXsUpdatesEndpoint(hosts[0])).hash
    }

    // Hosts need to be updated one at a time starting with the pool master
    hosts = hosts.sort(({ $ref }) => ($ref === this.pool.master ? -1 : 1))

    for (const host of hosts) {
      await timeout.call(this.callAsync('host.apply_updates', host.$ref, hash), this._hostUpdateTimeout)
    }

    // recall the method to delete the cache entry after applying updates
    await this._fetchXsUpdatesEndpoint(REMOVE_CACHE_ENTRY, hosts[0])
  },

  async _getPendingGuidances(object, level = PENDING_GUIDANCES_LEVEL.full) {
    const record = await this.getRecord(object.$type, object.$ref)
    const pendingGuidances = new Set()

    if (level >= PENDING_GUIDANCES_LEVEL.mandatory && record.pending_guidances.length > 0) {
      pendingGuidances.add(...record.pending_guidances)
    }

    if (level >= PENDING_GUIDANCES_LEVEL.recommended && record.pending_guidances_recommended.length > 0) {
      pendingGuidances.add(...record.pending_guidances_recommended)
    }

    if (level >= PENDING_GUIDANCES_LEVEL.full && record.pending_guidances_full.length > 0) {
      pendingGuidances.add(...record.pending_guidances_full)
    }

    return Array.from(pendingGuidances)
  },

  async _pendingGuidancesGuard(object, level) {
    const pendingGuidances = await this._getPendingGuidances(object, level)

    if (pendingGuidances.length > 0) {
      throw incorrectState({
        actual: pendingGuidances,
        expected: [],
        object: object.uuid,
        property: 'pending_guidances(_recommended|_full)',
      })
    }
  },

  // for now, only handle VM's pending guidances
  async _applyPendingGuidances(vm, pendingGuidances) {
    if (pendingGuidances.length === 0) {
      return
    }

    if (pendingGuidances.includes('restart_vm')) {
      return this.VM_reboot(vm.$ref, { bypassBlockedOperation: true })
    }

    if (pendingGuidances.includes('restart_device_model')) {
      try {
        return await this.callAsync('VM.restart_device_models', vm.$ref)
      } catch (error) {
        log.debug(`restart_device_models failed on ${vm.uuid}. Going to reboot the VM`, error)
        return this.VM_reboot(vm.$ref, { bypassBlockedOperation: true })
      }
    }

    log.error(`Pending guidances not implemented: ${pendingGuidances.join(',')}`)
    throw notImplemented()
  },

  // A plugin too old to check the health of LINSTOR does not block the run: it
  // goes on without that check, as it did before the check existed
  _ignoreMissingLinstorHealthCheck(error) {
    if (error.code !== 'UNKNOWN_XENAPI_PLUGIN_FUNCTION') {
      throw error
    }
    log.warn(`the health of LINSTOR cannot be checked on pool ${this.pool.uuid}`, { error })
  },

  // The issues of LINSTOR, none when its health cannot be checked
  async _listLinstorIssues(options) {
    try {
      return await getLinstorIssues(this, options)
    } catch (error) {
      this._ignoreMissingLinstorHealthCheck(error)
      return []
    }
  },

  // Refuses a pool whose LINSTOR is not healthy
  async _assertLinstorHealthy() {
    const issues = await this._listLinstorIssues()
    if (issues.length > 0) {
      throw incorrectState({
        actual: truncateLinstorIssues(issues),
        expected: [],
        object: this.pool.uuid,
        property: 'linstorHealth',
      })
    }
  },

  // Unlike `_assertLinstorHealthy`, for a LINSTOR the run itself disturbed: it
  // recovers on its own
  async _waitLinstorHealthy(properties) {
    await Task.run({ properties: { name: 'Waiting for LINSTOR to be healthy', ...properties } }, () =>
      waitLinstorHealthy(this, { timeout: this._restartHostTimeout }).catch(error =>
        this._ignoreMissingLinstorHealthCheck(error)
      )
    )
  },

  async _updateLinstorPackages() {
    const hosts = Object.values(this.objects.indexes.type.host)
    const steps = LINSTOR_PACKAGES.map(packages => ['updater.py', 'update', { packages }])
    // the two looks for the controller, the steps above, then the restart of
    // the satellites
    const nOperations = (steps.length + 3) * hosts.length
    let operationDone = 0

    const callPluginOnAllHost = async (plugin, fn, args) => {
      const results = []
      for (const host of hosts) {
        results.push(await this.call('host.call_plugin', host.$ref, plugin, fn, args))
        operationDone++
        task.set('progress', Math.round((operationDone / nOperations) * 100))
      }
      return results
    }

    // the controller only runs on one host, which is the only one where it has
    // to be stopped to be started again with its new version. The plugin
    // answers with a Python boolean, anything else is refused
    const findControllerHosts = async () => {
      try {
        const hasController = await callPluginOnAllHost('linstor-manager', 'hasControllerRunning', {})
        hasController.forEach((answer, i) => {
          if (answer !== 'True' && answer !== 'False') {
            throw new Error(
              `unexpected answer of linstor-manager hasControllerRunning on host ${hosts[i].uuid}: ${answer}`
            )
          }
        })
        const controllerHosts = hosts.filter((_, i) => hasController[i] === 'True')
        if (controllerHosts.length > 1) {
          throw incorrectState({
            actual: controllerHosts.map(host => host.uuid),
            expected: 'at most one host',
            object: this.pool.uuid,
            property: 'linstorControllerHosts',
          })
        }
        if (controllerHosts.length === 0) {
          log.warn(`no running LINSTOR controller found on pool ${this.pool.uuid}`)
        }
        return controllerHosts
      } catch (error) {
        if (error.code !== 'UNKNOWN_XENAPI_PLUGIN_FUNCTION') {
          throw error
        }
        // a plugin too old to tell, which this update replaces: the controller
        // is stopped on every host, as it was before it was looked for
        log.warn(`the LINSTOR controller cannot be looked for on pool ${this.pool.uuid}`, { error })
        return hosts
      }
    }

    const task = new Task({ properties: { name: 'Updating LINSTOR packages', progress: 0 } })
    return task.run(async () => {
      // looked for before anything is changed: a failure leaves the pool as it
      // was
      await findControllerHosts()

      for (const [plugin, fn, args] of steps) {
        await callPluginOnAllHost(plugin, fn, args)
      }

      // looked for again: drbd-reactor may have moved the controller to
      // another host during the updates
      const controllerHosts = await findControllerHosts()
      for (const host of controllerHosts) {
        await this.call('host.call_plugin', host.$ref, 'service.py', 'stop_service', { service: 'linstor-controller' })
      }
      await callPluginOnAllHost('service.py', 'restart_service', { service: 'linstor-satellite' })

      // the first host must not be evacuated while the volumes are not all
      // back
      await this._waitLinstorHealthy()

      // not redundant: ends the task at 100 even when there is no host to iterate on
      task.set('progress', 100)
    })
  },

  // XAPI refuses until the end of the host startup, which comes after its
  // agent started. A call which hangs fails instead of stalling the caller
  _enableHostOnceBooted(hostId) {
    return pRetry(() => timeout.call(this.enableHost(hostId), ENABLE_HOST_TIMEOUT), {
      delay: 5e3,
      tries: 60,
      when: { code: 'HOST_STILL_BOOTING' },
    })
  },

  // What `rollingPoolUpdate` checks before it touches a host or LINSTOR, as
  // the checks of the precheck of a rolling pool update. Changes nothing and
  // creates no task. A check which does not apply to the pool is absent
  async getRollingUpdatePrecheck() {
    const master = this.pool.$master
    const poolObject = { type: 'pool', id: this.pool.uuid }
    const checks = await this.getRollingRebootPrecheck()

    const hosts = Object.values(this.objects.indexes.type.host)

    // the patches of a host which is not running cannot be listed. A host
    // whose listing fails is reported, and left out of the checks which need
    // its patches
    const missingPatchesByHost = {}
    const unlistedHosts = []
    await asyncEach(hosts.filter(isHostRunning), async host => {
      try {
        missingPatchesByHost[host.uuid] = await this.listMissingPatches(host.uuid)
      } catch (error) {
        unlistedHosts.push({ type: 'host', id: host.uuid, reason: error.message })
      }
    })
    checks.push(rpuCheck('missingPatchesListing', 'blocking', unlistedHosts))
    const hasMissingPatchesByHost = mapValues(missingPatchesByHost, missingPatches => missingPatches.length > 0)
    const toObjects = hostIds => hostIds.map(id => ({ type: 'host', id }))

    // only for XS >= 8.4, as in the start
    if (_isXsWithCdnUpdates(master)) {
      const xsUpdatesResult = await this._fetchXsUpdatesEndpoint(master)
      const runningVms = filter(this.objects.indexes.type.VM, { power_state: 'Running', is_control_domain: false })
      const pendingGuidances = []
      await asyncEach([...hosts, ...runningVms], async object => {
        const guidances = await this._getPendingGuidances(object)
        if (guidances.length > 0) {
          pendingGuidances.push({ type: object.$type, id: object.uuid, reason: guidances.join(', ') })
        }
      })
      checks.push(
        rpuCheck(
          'vmRestartGuidances',
          'blocking',
          toObjects(
            xsUpdatesResult.hosts.filter(host => listGuidancesRestartingVms(host).length > 0).map(host => host.uuid)
          ),
          'rebootVm'
        ),
        rpuCheck('pendingGuidances', 'blocking', pendingGuidances)
      )
    }

    // not checked without the patches of the master
    if (supportsRpuRecovery(master) && master.uuid in missingPatchesByHost) {
      checks.push(
        rpuCheck(
          'partiallyUpdatedPool',
          'blocking',
          toObjects(listOutdatedMembers(master, hasMissingPatchesByHost)),
          'acceptCurrentStateAsBaseline'
        )
      )
    }

    if (some(this.objects.indexes.type.SR, { type: 'linstor' })) {
      // as in the start: with no host to update, the state of LINSTOR changes
      // nothing to the run
      let issues = []
      if (some(hasMissingPatchesByHost)) {
        try {
          issues = truncateLinstorIssues(await this._listLinstorIssues({ timeout: PRECHECK_LINSTOR_TIMEOUT }))
        } catch (error) {
          // the start refuses a LINSTOR which cannot be checked: it is a
          // blocking check, not a failure of the precheck
          issues = [error.message]
        }
      }
      checks.push(
        rpuCheck(
          'linstorHealth',
          'blocking',
          issues.map(reason => ({ ...poolObject, reason }))
        ),
        rpuCheck(
          'linstorPackages',
          'info',
          toObjects(
            Object.keys(
              pickBy(missingPatchesByHost, missingPatches =>
                missingPatches.some(({ name }) => LINSTOR_PACKAGES.includes(name))
              )
            )
          )
        )
      )
    }

    return checks
  },

  async rollingPoolUpdate(
    $defer,
    parentTask,
    {
      xsCredentials,
      acceptCurrentStateAsBaseline = false,
      force = false,
      rebootVm = force,
      shutdownPinnedVms = false,
      recorder = noopRpuRecorder,
      // see `rollingPoolReboot`
      resume = noRpuResume,
    } = {}
  ) {
    const master = this.pool.$master
    const isXcp = _isXcp(master)
    const isXsWithCdnUpdates = _isXsWithCdnUpdates(master)
    const supportsRecovery = supportsRpuRecovery(master)
    const hosts = Object.values(this.objects.indexes.type.host)

    // a pool without recovery runs with a no-op recorder: nothing to label
    if (supportsRecovery) {
      recorder.setVariant(isXcp ? 'xcp' : 'xs-cdn')
    }

    // a host forgotten or ejected since the previous attempt has nothing left
    // to do
    const unfinishedHosts = pickBy(
      resume.unfinishedHosts,
      (_, hostId) => this.getObject(hostId, undefined) !== undefined
    )

    // a host the previous attempt was rebooting may not be back yet. XAPI
    // reports it live before refreshing its `boot_time`, read below, and still
    // live until it goes down: wait for the agent of the new boot too. A host
    // not live without restarting (lost heartbeat), or whose reboot never
    // started, never gets a new agent: the resume fails on the timeout, the
    // next one goes on with the host live and its reboot step reset
    await asyncEach(Object.entries(unfinishedHosts), async ([hostId, { agentStartedAtBeforeUpdate, rebooting }]) => {
      const { metrics, other_config } = this.getObject(hostId)
      const rebootPending = rebooting && +other_config.boot_time <= +agentStartedAtBeforeUpdate
      if (this.getObject(metrics, undefined)?.live && !rebootPending) {
        return
      }
      const agentStartTime = other_config.agent_start_time
      await timeout.call(
        (async () => {
          await this._waitObjectState(metrics, metrics => metrics.live)
          await this._waitObjectState(hostId, host => host.other_config.agent_start_time !== agentStartTime)
        })(),
        this._restartHostTimeout,
        new Error(`Host ${hostId} took too long to restart`)
      )
    })

    // A host this run already patched has the pending guidances of that update
    // until it reboots: only the mandatory ones, the only ones XenServer
    // requires to be cleared, are checked, before and after the reboots
    const pendingGuidancesLevel = object =>
      resume.patchedHostIds.has(object.uuid) ? PENDING_GUIDANCES_LEVEL.mandatory : PENDING_GUIDANCES_LEVEL.full

    let xsHash

    // only for XS >= 8.4
    if (isXsWithCdnUpdates) {
      // the listings are cached: the previous attempt may have changed them
      if (resume.hostsStarted) {
        await this._fetchXsUpdatesEndpoint(REMOVE_CACHE_ENTRY, master)
      }
      const xsUpdatesResult = await this._fetchXsUpdatesEndpoint(master)
      xsHash = xsUpdatesResult.hash
      if (!rebootVm) {
        // warn the user if RPU will reboot some VMs
        xsUpdatesResult.hosts.forEach(host => {
          const guidances = listGuidancesRestartingVms(host)
          if (guidances.length > 0) {
            throw incorrectState({
              actual: guidances,
              expected: [],
              object: host.uuid,
              property: 'guidance',
            })
          }
        })
      }

      // DO NOT UPDATE if some pending guidances are present https://docs.xenserver.com/en-us/xenserver/8/update/apply-updates-using-xe#before-you-start
      const runningVms = filter(this.objects.indexes.type.VM, { power_state: 'Running', is_control_domain: false })
      await asyncEach([...hosts, ...runningVms], obj => this._pendingGuidancesGuard(obj, pendingGuidancesLevel(obj)))
    }

    const hasMissingPatchesByHost = {}
    const subtask = new Task({ properties: { name: `Listing missing patches`, total: hosts.length, progress: 0 } })
    await subtask.run(async () => {
      let done = 0
      await asyncEach(hosts, async host => {
        const hostUuid = host.uuid
        await Task.run(
          {
            properties: {
              name: `Listing missing patches for host ${hostUuid}`,
              hostId: hostUuid,
              hostName: host.name_label,
            },
          },
          async () => {
            const missingPatches =
              resume !== noRpuResume
                ? await this._listMissingPatchesOnResume(hostUuid)
                : await this.listMissingPatches(hostUuid)
            hasMissingPatchesByHost[hostUuid] = missingPatches.length > 0
          }
        )
        done++
        subtask.set('progress', Math.round((done * 100) / hosts.length))
      })
    })

    // patches released since the first attempt may concern a host it did not
    // plan to update, or one a previous attempt finished: such a host is
    // updated, and installs only the patches it is missing now
    const addedHostIds = listRpuPlanChange({
      patchInventory: resume.patchInventory,
      hasMissingPatchesByHost,
      doneHostIds: resume.doneHostIds,
    })
    recorder.setPatchInventory(hasMissingPatchesByHost, addedHostIds)
    if (addedHostIds.length > 0) {
      log.info(`the plan of the rolling pool update of pool ${this.pool.uuid} changed`, { addedHostIds })
      parentTask.set('planChange', { addedHostIds })
    }

    // a current master over outdated members is a pool left half updated, by
    // an interrupted run or by hand: the operator must accept that state as
    // the baseline of this run rather than have it silently completed. A pool
    // without recovery is not checked, as before recovery existed
    if (supportsRecovery && !acceptCurrentStateAsBaseline) {
      const outdatedHosts = listOutdatedMembers(master, hasMissingPatchesByHost)
      if (outdatedHosts.length > 0) {
        throw incorrectState({
          actual: outdatedHosts,
          expected: [],
          object: this.pool.uuid,
          property: 'partiallyUpdatedPool',
        })
      }
    }

    // also checked by the reboot, but the LINSTOR packages are updated before it
    this._assertNoInvalidHvmSerial()

    // the LINSTOR packages are updated on every host and the XOSTOR services
    // restarted before the first reboot. That restart must not happen for a
    // run refused by one of the guards above, nor when no host needs an update,
    // nor again once a host started with them
    const needsUpdate = some(hasMissingPatchesByHost)
    const hasLinstor = some(this.objects.indexes.type.SR, { type: 'linstor' })

    // an unfinished host the run patched and which did not reboot since: only
    // its reboot is left. boot_time, unlike agent_start_time, is not changed by
    // a toolstack restart
    const needsRebootOnly = hostId => {
      // may have been forgotten while its patches were listed
      const host = this.getObject(hostId, undefined)
      return (
        host !== undefined &&
        !hasMissingPatchesByHost[hostId] &&
        resume.patchedHostIds.has(hostId) &&
        +host.other_config.boot_time <= +unfinishedHosts[hostId].agentStartedAtBeforeUpdate
      )
    }

    // with no host left to update or reboot, the state of LINSTOR changes
    // nothing to the run
    const checksLinstor = hasLinstor && (needsUpdate || Object.keys(unfinishedHosts).some(needsRebootOnly))
    // LINSTOR is not waited for again after a host which is not handled again:
    // the wait below, before the first host of this attempt, stands for it
    const settleLinstorHealth = hostId => {
      if (checksLinstor && resume !== noRpuResume) {
        recorder.stepObserved(hostId, 'linstorHealth')
      } else {
        recorder.stepNotNeeded(hostId, 'linstorHealth')
      }
    }
    if (checksLinstor) {
      // the previous attempt may have stopped while LINSTOR was recovering from
      // what it did, a restart of its services or the reboot of a host: it is
      // waited for. On a first attempt, an unhealthy LINSTOR is not the doing
      // of the run: it is refused before any host or LINSTOR service is
      // touched. The backup schedules, the load balancer and WLB are already
      // disabled by then: the caller restores them when the run fails
      if (resume !== noRpuResume) {
        await this._waitLinstorHealthy()
      } else {
        await this._assertLinstorHealthy()
      }
    }
    if (hasLinstor) {
      // the hosts a previous attempt rebooted without seeing LINSTOR recover
      resume.linstorUnverifiedHostIds.forEach(settleLinstorHealth)
      // once a host started, the packages were handled by a previous attempt
      if (needsUpdate && !resume.hostsStarted) {
        recorder.linstorStep('running')
        try {
          await this._updateLinstorPackages()
        } catch (error) {
          recorder.linstorStep('failed')
          throw error
        }
        recorder.linstorStep('observed-succeeded')
      } else {
        recorder.linstorStep('not-needed')
      }
    }

    // what is left on the hosts a previous attempt did not finish: the ones it
    // left disabled are enabled again, with no missing patches, the update is
    // not installed again, and the reboot only happens if the run patched the
    // host and it did not reboot since. Like on a first attempt, a host patched
    // outside of the run is not rebooted
    const doneHostIds = new Set(resume.doneHostIds)
    for (const hostId of addedHostIds) {
      if (doneHostIds.delete(hostId)) {
        recorder.reopenHost(hostId)
      }
    }
    const rebootOnlyHostIds = new Set()
    for (const [hostId, { enabledBeforeUpdate }] of Object.entries(unfinishedHosts)) {
      const host = this.getObject(hostId, undefined)
      // forgotten while its patches were listed: nothing left to do
      if (host === undefined) {
        continue
      }
      // left disabled by the previous attempt, whatever is left to do on it: a
      // host handled before it, such as a master with patches released since,
      // must be able to evacuate its VMs to it. Its evacuation disables it
      // again when it is handled
      if (!host.enabled && enabledBeforeUpdate !== false) {
        await Task.run({ properties: { name: 'Enabling host', hostId, hostName: host.name_label } }, () =>
          this._enableHostOnceBooted(hostId)
        )
      }
      if (hasMissingPatchesByHost[hostId]) {
        continue
      }
      if (needsRebootOnly(hostId)) {
        rebootOnlyHostIds.add(hostId)
        continue
      }
      for (const name of ['evacuate', 'update', 'reboot', 'enable']) {
        recorder.stepObserved(hostId, name)
      }
      settleLinstorHealth(hostId)
      doneHostIds.add(hostId)
    }

    await Task.run({ properties: { name: `Updating and rebooting` } }, async () => {
      await this.rollingPoolReboot(parentTask, {
        xsCredentials,
        shutdownPinnedVms,
        recorder,
        resume: { ...resume, doneHostIds },
        // the next host must not be evacuated while the volumes of this one are
        // resynchronizing
        // a failure is recorded by the reboot, as the one of the host
        afterHostIsBack: hasLinstor
          ? async host => {
              recorder.stepRunning(host.uuid, 'linstorHealth')
              await this._waitLinstorHealthy({ hostId: host.uuid, hostName: host.name_label })
              recorder.stepObserved(host.uuid, 'linstorHealth')
            }
          : undefined,
        beforeEvacuateVms: () => {
          // On XS < 8.4 and CH, start by installing patches on all hosts
          if (!isXcp && !isXsWithCdnUpdates) {
            return Task.run({ properties: { name: `Installing XS patches` } }, () =>
              this.installPatches({ xsCredentials })
            )
          }
        },
        beforeRebootHost: async (host, { enabled }) => {
          const hostId = host.uuid
          const hostName = host.name_label
          if (rebootOnlyHostIds.has(hostId)) {
            recorder.stepObserved(hostId, 'update')
            return
          }
          if (!isXcp && !isXsWithCdnUpdates) {
            return
          }

          recorder.stepRunning(hostId, 'update')
          try {
            await Task.run({ properties: { name: `Installing patches`, hostId, hostName } }, () =>
              pRetry(() => this.installPatches({ hosts: [host], xsHash }), {
                delays: HOST_UPDATE_RETRY_DELAYS,
                when: error => classifyHostUpdateFailure(error) === 'download-failed',
                onRetry(error) {
                  log.warn('packages of a host could not be downloaded, retrying', { error, hostId, delay: this.delay })
                  Task.warning(
                    `The packages could not be downloaded, new attempt in ${Math.round(this.delay / 60e3)} minutes`
                  )
                },
              })
            )
          } catch (error) {
            const failure = classifyHostUpdateFailure(error)
            let hostState
            if (failure === 'download-failed') {
              if (resume.patchedHostIds.has(hostId)) {
                // the previous attempt may have installed packages: the host
                // still has to reboot, it does not receive VMs before that
                hostState = 'previous-attempt'
              } else {
                recorder.stepPending(hostId, 'update')
                hostState = enabled ? 'enabled' : 'already-disabled'
                if (enabled) {
                  try {
                    await Task.run({ properties: { name: 'Enabling host', hostId, hostName } }, () =>
                      this._enableHostOnceBooted(hostId)
                    )
                  } catch (error) {
                    log.warn('host could not be enabled after its failed update', { error, hostId })
                    hostState = 'enable-failed'
                  }
                }
              }
            }
            throw new Error(getHostUpdateFailureMessage(hostName, failure, hostState), { cause: error })
          }
          recorder.stepObserved(hostId, 'update')
        },
        ignoreHost: host => {
          return !hasMissingPatchesByHost[host.uuid] && !rebootOnlyHostIds.has(host.uuid)
        },
        // until it reboots, a host the run patched runs its former hypervisor,
        // which XAPI refuses as the destination of the VMs of an up-to-date
        // master: its reboot, the end of the work of the previous attempt,
        // comes before the master. Only a host with nothing left to install:
        // installing on it before the master would make it newer
        rebootFirst: host => rebootOnlyHostIds.has(host.uuid),
      })
    })

    // Ensure no more pending guidances on hosts and apply them to running VMs
    if (isXsWithCdnUpdates) {
      await Promise.all(
        hosts.map(async host => {
          try {
            await this._pendingGuidancesGuard(host, pendingGuidancesLevel(host))
          } catch (error) {
            log.debug(`host: ${host.uuid} has pending guidances even after a reboot!`)
            throw error
          }
        })
      )

      const runningVms = filter(this.objects.indexes.type.VM, { power_state: 'Running', is_control_domain: false })
      if (runningVms.length > 0) {
        const subtask = new Task({
          properties: { name: 'Apply VMs pending guidances', total: runningVms.length, progress: 0 },
        })
        await subtask.run(async () => {
          let done = 0
          await asyncEach(
            runningVms,
            async vm => {
              const pendingGuidances = await this._getPendingGuidances(vm)
              await Task.run({ properties: { name: 'Apply pending guidances', vmId: vm.uuid, pendingGuidances } }, () =>
                this._applyPendingGuidances(vm, pendingGuidances)
              )
              done++
              subtask.set('progress', Math.round((done * 100) / runningVms.length))
            },
            { stopOnError: false }
          )
        })
      }
    }
  },
}

export default decorateObject(methods, {
  _getXenUpdates: [
    debounceWithKey,
    24 * 60 * 60 * 1000,
    function () {
      return this
    },
  ],

  _fetchXsUpdatesEndpoint: [debounceWithKey, LISTING_DEBOUNCE_TIME_MS, host => host.$pool.uuid],

  _poolWideInstall: deferrable,

  rollingPoolUpdate: deferrable,
})
