import { createLogger } from '@xen-orchestra/log'

const { debug } = createLogger('xo:backups:enableCbt')

/**
 * Enable CBT on every disk of a VM, without ever failing the backup.
 *
 * A disk on an SR without CBT (e.g. XOSTOR) is expected and only logged, any
 * other failure is passed to `report`, e.g. as a warning of the backup task.
 *
 * @param {import('@xen-orchestra/xapi').Xapi} xapi
 * @param {string} vmRef
 * @param {(error: Error) => void} report
 */
export async function enableCbt(xapi, vmRef, report) {
  try {
    await xapi.VM_enableCbt(vmRef)
  } catch (error) {
    // every disk has been tried, the failures are aggregated
    const diskErrors = Array.isArray(error.errors) ? error.errors : [error]
    for (const diskError of diskErrors) {
      if (diskError.code === 'SR_OPERATION_NOT_SUPPORTED') {
        debug('CBT not supported by the SR', { error: diskError, vmRef })
      } else {
        report(diskError)
      }
    }
  }
}
