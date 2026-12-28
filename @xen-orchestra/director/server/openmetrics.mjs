// Minimal OpenMetrics text parser: only what the collector needs (sample lines with labels and a value)

const LINE_RE = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+(\S+)(?:\s+(\d+))?$/
const LABEL_RE = /([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g

/**
 * @param {string} text
 * @param {(name: string) => boolean} [keep] only parse the families this returns true for
 * @returns {{ name: string, labels: Record<string, string>, value: number }[]}
 */
export function parseOpenMetrics(text, keep = () => true) {
  const samples = []
  for (const line of text.split('\n')) {
    if (line === '' || line.startsWith('#')) {
      continue
    }
    const match = LINE_RE.exec(line)
    if (match === null) {
      continue
    }
    const [, name, rawLabels = '', rawValue] = match
    if (!keep(name)) {
      continue
    }
    const labels = {}
    for (const [, key, value] of rawLabels.matchAll(LABEL_RE)) {
      labels[key] = value.replace(/\\(["\\n])/g, (_, c) => (c === 'n' ? '\n' : c))
    }
    samples.push({ name, labels, value: Number(rawValue) })
  }
  return samples
}

const VM_FAMILIES = new Set([
  'xcp_vm_status',
  'xcp_vm_vcpus',
  'xcp_vm_memory_allocated_bytes',
  'xcp_vdi_virtual_size_bytes',
])

/** VDIs that are not the tenant's disks */
const IGNORED_VDI_NAMES = new Set(['XO CloudConfigDrive'])

/**
 * Turn one scrape into the allocation of each VM that belongs to a group.
 * VMs without a group are out of accounting (périmètre v1 §7.5).
 *
 * @returns {Map<string, { vmUuid: string, vmName: string, groupId: string, userId?: string, running: boolean,
 *   vcpus: number, memoryBytes: number, disks: { vdiUuid: string, srUuid: string, bytes: number }[] }>}
 */
export function vmAllocations(text) {
  const vms = new Map()
  const vdis = []
  for (const { name, labels, value } of parseOpenMetrics(text, name => VM_FAMILIES.has(name))) {
    if (name === 'xcp_vdi_virtual_size_bytes') {
      if (labels.vm_uuid !== undefined && !IGNORED_VDI_NAMES.has(labels.vdi_name)) {
        vdis.push({ vmUuid: labels.vm_uuid, vdiUuid: labels.vdi_uuid, srUuid: labels.sr_uuid, bytes: value })
      }
      continue
    }
    const { uuid, group_id: groupId } = labels
    if (uuid === undefined || groupId === undefined) {
      continue
    }
    let vm = vms.get(uuid)
    if (vm === undefined) {
      vm = {
        vmUuid: uuid,
        vmName: labels.vm_name ?? '',
        groupId,
        userId: labels.user_id,
        running: false,
        vcpus: 0,
        memoryBytes: 0,
        disks: [],
      }
      vms.set(uuid, vm)
    }
    vm.running = labels.power_state === 'Running'
    if (name === 'xcp_vm_vcpus') {
      vm.vcpus = value
    } else if (name === 'xcp_vm_memory_allocated_bytes') {
      vm.memoryBytes = value
    }
  }
  for (const vdi of vdis) {
    vms.get(vdi.vmUuid)?.disks.push(vdi)
  }
  return vms
}
