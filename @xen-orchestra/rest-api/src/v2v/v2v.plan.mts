import type { HypervVm, HypervVmDisk, XoNetwork, XoSr, XoVmTemplate } from '@vates/types'

import type { V2vStartBody, V2vStartVm } from './v2v.type.mjs'

/** what the import of one VM will be given */
export type V2vVmPlan = {
  id: string
  name: string
  sr: XoSr['id']
  network: XoNetwork['id']
  /** overrides `sr`, by disk key */
  disks: Record<string, XoSr['id']>
  /** overrides `network`, by NIC key */
  nics: Record<string, XoNetwork['id']>
  template: XoVmTemplate['id']
  stopSource: boolean
  docking: boolean
  startVm: boolean
}

export type V2vProblem = { vm?: string; field?: string; message: string }

/**
 * What the planning reads of a VM of the source, whatever its platform. A raw VMware VM is one as it is; a Hyper-V
 * VM is adapted by `toPlannableHypervVm`
 */
export type V2vPlannableVm = {
  id: string
  name?: string
  powerState?: 'poweredOff' | 'poweredOn' | 'suspended'
  /** the flags of the raw VMware disks */
  disks?: readonly { key: string; rdm: boolean; encrypted: boolean }[]
  /** what the import of its platform cannot do with this VM, whatever the launch asks for */
  problems?: readonly Omit<V2vProblem, 'vm'>[]
  /** set when the import of its platform cannot dock the guest: the reason to report when it is asked for */
  dockingRefusal?: string
}

// only the first reason: the next ones follow from it (a pass-through disk has no file, so no format)
function findHypervDiskProblem({ key, isPassThrough, isShared, format, error }: HypervVmDisk): string | undefined {
  if (isPassThrough) {
    return `the disk ${key} is a pass-through disk, which cannot be imported`
  }
  if (error !== undefined) {
    return `the disk ${key} cannot be read by the host: ${error}`
  }
  if (isShared) {
    return `the disk ${key} is shared, which cannot be imported`
  }
  if (format !== 'vhdx') {
    return `the disk ${key} is not a VHDX file (${format ?? 'unknown format'}): convert it with Convert-VHD`
  }
}

/**
 * Finds what the import from Hyper-V refuses: the explorer hides nothing, it is up to its caller
 */
export function toPlannableHypervVm({ id, name, state, powerState, disks }: HypervVm): V2vPlannableVm {
  const problems: Omit<V2vProblem, 'vm'>[] = []
  // `Saved`, `Paused`…: neither running nor stopped
  if (powerState === 'suspended') {
    problems.push({ message: `the VM is ${state.toLowerCase()}: start it or shut it down before importing it` })
  }
  if (disks.length === 0) {
    problems.push({ field: 'disks', message: 'the VM has no disk' })
  }
  for (const disk of disks) {
    const message = findHypervDiskProblem(disk)
    if (message !== undefined) {
      problems.push({ field: 'disks', message })
    }
  }
  return { id, name, powerState, problems, dockingRefusal: 'docking is not supported for a Hyper-V source yet' }
}

/**
 * Checks a launch against the source and what the import supports, before anything is started.
 *
 * As in XO5, the XCP-ng side is not checked: neither the pool of the SRs, networks and templates, nor
 * the imports already running, nor the existing imports. The UI only offers valid choices, and the
 * import resumes a partial import by itself, or imports the VM again.
 *
 * The keys of `disks` and `nics` are checked by the import, before it does anything.
 *
 * Every problem is reported at once, so that a list can be fixed in one go.
 */
export function planMigration(
  body: Readonly<V2vStartBody>,
  /** VMs of the source, by id */
  sourceVms: ReadonlyMap<string, V2vPlannableVm>
): { plans: V2vVmPlan[]; problems: V2vProblem[] } {
  const { defaults } = body
  const problems: V2vProblem[] = []
  const plans: V2vVmPlan[] = []

  const seen = new Set<string>()
  for (const vm of body.vms) {
    const problemCount = problems.length
    const plan = planVm(vm)
    if (plan !== undefined && problems.length === problemCount) {
      plans.push(plan)
    }
  }
  return { plans, problems }

  function planVm(vm: Readonly<V2vStartVm>): V2vVmPlan | undefined {
    const { id } = vm
    const report = (message: string, field?: string) => problems.push({ vm: id, field, message })

    if (seen.has(id)) {
      report('the VM is listed more than once')
      return
    }
    seen.add(id)

    const sourceVm = sourceVms.get(id)
    if (sourceVm === undefined) {
      report('no such VM on the source')
      return
    }

    // options the import cannot honour yet: refused rather than silently ignored
    if (vm.tags !== undefined && vm.tags.length > 0) {
      report('setting tags is not supported yet', 'tags')
    }
    if (vm.keepMac === false) {
      report('the MAC addresses are always kept for now', 'keepMac')
    }

    const stopSource = vm.stopSource ?? defaults.stopSource ?? false
    const docking = vm.docking ?? defaults.docking ?? false
    const startVm = vm.startVm ?? defaults.startVm ?? false
    // the guest is only docked, and the VM only started, once its import is complete: it would silently not be
    const isPartial = !stopSource && sourceVm.powerState !== 'poweredOff'
    if (docking && sourceVm.dockingRefusal !== undefined) {
      report(sourceVm.dockingRefusal, 'docking')
    } else if (docking && isPartial) {
      report('the guest can only be docked by a complete import: stop the source, or use stopSource', 'docking')
    }
    if (startVm && isPartial) {
      report('the VM can only be started after a complete import: stop the source, or use stopSource', 'startVm')
    }

    for (const { field, message } of sourceVm.problems ?? []) {
      report(message, field)
    }
    for (const disk of sourceVm.disks ?? []) {
      if (disk.rdm) {
        report(`the disk ${disk.key} is a raw device mapping, which cannot be imported`, 'disks')
      }
      if (disk.encrypted) {
        report(`the disk ${disk.key} is encrypted, which cannot be imported`, 'disks')
      }
    }

    return {
      id,
      name: sourceVm.name ?? id,
      sr: defaults.sr as XoSr['id'],
      network: defaults.network as XoNetwork['id'],
      disks: (vm.disks ?? {}) as Record<string, XoSr['id']>,
      nics: (vm.nics ?? {}) as Record<string, XoNetwork['id']>,
      template: (vm.template ?? defaults.template) as XoVmTemplate['id'],
      stopSource,
      docking,
      startVm,
    }
  }
}
