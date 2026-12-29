import { rmdir } from 'node:fs/promises'
import { createLogger } from '@xen-orchestra/log'
import { getHandler } from '@xen-orchestra/fs'
import { toSmbLocation } from '@xen-orchestra/hyperv-explorer'
import { format } from 'xo-remote-parser'

const { warn } = createLogger('xo:mixins:hyperv:smb')

// what mount.cifs is given when the account has no domain, same as a SMB remote
const DEFAULT_DOMAIN = 'WORKGROUP'

/**
 * The url of the SMB remote of a share, read with the account used for WinRM.
 *
 * @param {object} params
 * @param {string} params.host
 * @param {string} params.share
 * @param {string} params.username - `user` or `DOMAIN\user`, `.\user` being a local account
 * @param {string} params.password
 * @returns {string}
 */
export function toSmbUrl({ host, share, username, password }) {
  const separator = username.indexOf('\\')
  const domain = separator === -1 ? '.' : username.slice(0, separator)
  return format({
    type: 'smb',
    host,
    path: share,
    username: username.slice(separator + 1),
    password,
    domain: domain === '.' ? DEFAULT_DOMAIN : domain,
  })
}

/**
 * Whether this xo-server can mount a SMB share: `@xen-orchestra/fs` only has a SMB handler when `mount.cifs`
 * could be run when it was loaded.
 *
 * @returns {{ status: 'success' } | { status: 'error', error: string }}
 */
export function checkSmb() {
  try {
    // nothing is mounted before `sync()`
    getHandler({ url: toSmbUrl({ host: 'host', share: 'share', username: 'user', password: 'password' }) })
    return { status: 'success' }
  } catch (error) {
    return {
      status: 'error',
      error: `SMB shares cannot be mounted (${error.message}): install cifs-utils (mount.cifs), then restart xo-server`,
    }
  }
}

/**
 * @typedef {object} MountedFile
 * @property {object} handler - handler of `@xen-orchestra/fs` on the share
 * @property {string} path - path of the file in the share
 */

/**
 * Mounts, read-only, the shares serving the files of a Hyper-V host: one mount per share.
 *
 * @param {object} params
 * @param {string} params.host - address the import connects to, the files on its drives are read on its
 *   administrative shares
 * @param {string} params.username
 * @param {string} params.password
 * @param {ReadonlyArray<string>} params.paths - Windows paths of the files to read
 * @param {object} [params.remoteOptions] - `remoteOptions` of the configuration (`mountsDir`, `useSudo`, …)
 * @returns {Promise<{ value: (windowsPath: string) => MountedFile, dispose: () => Promise<void> }>} a disposable of
 *   what locates a file in the mounts, which throws `HYPERV_SHARE_NOT_MOUNTED` for a file of another share
 * @throws {Error & { code: 'HYPERV_SMB_MOUNT_FAILED' }}
 */
export async function mountShares({ host, username, password, paths, remoteOptions }) {
  const handlers = new Map()
  const locate = windowsPath => {
    const location = toSmbLocation(windowsPath, host)
    // the names of a host and of a share are case insensitive
    return { ...location, device: `//${location.host}/${location.share}`.toLowerCase() }
  }

  const dispose = async () => {
    for (const [device, handler] of handlers) {
      try {
        await handler.forget()
        // the handler leaves its mount point behind, which has a random name here.
        // Also tells when the share is still mounted: `forget` ignores a failed umount
        await rmdir(handler.getRealPath())
      } catch (error) {
        warn('failed to unmount a share of the Hyper-V host', { error, device, mountPoint: handler.getRealPath() })
      }
    }
    handlers.clear()
  }

  try {
    for (const windowsPath of paths) {
      const { device, host: smbHost, share } = locate(windowsPath)
      if (handlers.has(device)) {
        continue
      }
      try {
        // without id: its own mount point, an import running at the same time has its own mounts
        const handler = getHandler(
          { url: toSmbUrl({ host: smbHost, share, username, password }) },
          { ...remoteOptions, readOnly: true }
        )
        // before it is mounted: a failed mount is cleaned up with the others
        handlers.set(device, handler)
        await handler.sync()
      } catch (cause) {
        /** @type {Error & { code?: string }} */
        const error = new Error(`cannot mount ${device} to read ${windowsPath}: ${cause.message}`, { cause })
        error.code = 'HYPERV_SMB_MOUNT_FAILED'
        Object.assign(error, { host: smbHost, share })
        throw error
      }
    }
  } catch (error) {
    await dispose()
    throw error
  }

  return {
    dispose,
    value: windowsPath => {
      const { device, path } = locate(windowsPath)
      const handler = handlers.get(device)
      if (handler === undefined) {
        /** @type {Error & { code?: string }} */
        const error = new Error(
          `${windowsPath} is on ${device}, which was not among the shares of the VM when they were mounted`
        )
        error.code = 'HYPERV_SHARE_NOT_MOUNTED'
        throw error
      }
      return { handler, path }
    },
  }
}
