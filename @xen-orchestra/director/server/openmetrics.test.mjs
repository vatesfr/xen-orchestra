import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseOpenMetrics, vmAllocations } from './openmetrics.mjs'

const SCRAPE = `# HELP xcp_vm_status VM power state
# TYPE xcp_vm_status gauge
xcp_vm_status{pool_id="p",uuid="vm-1",power_state="Running",vm_name="web-01",group_id="g-1",user_id="u-1"} 1 1797694202
xcp_vm_vcpus{pool_id="p",uuid="vm-1",power_state="Running",vm_name="web-01",group_id="g-1",user_id="u-1"} 2 1797694202
xcp_vm_memory_allocated_bytes{pool_id="p",uuid="vm-1",power_state="Running",vm_name="web-01",group_id="g-1",user_id="u-1"} 2147483648 1797694202
xcp_vm_status{pool_id="p",uuid="vm-2",power_state="Halted",vm_name="no-group"} 1 1797694202
xcp_vdi_virtual_size_bytes{sr_uuid="sr-1",vdi_uuid="vdi-1",vdi_name="system",vm_uuid="vm-1"} 21474836480
xcp_vdi_virtual_size_bytes{sr_uuid="sr-1",vdi_uuid="vdi-2",vdi_name="XO CloudConfigDrive",vm_uuid="vm-1"} 10485760
xcp_vdi_virtual_size_bytes{sr_uuid="sr-1",vdi_uuid="vdi-3",vdi_name="orphan"} 1073741824
xcp_vm_cpu_usage{uuid="vm-1",group_id="g-1"} 0.5
`

describe('parseOpenMetrics', () => {
  it('parses names, labels and values, and skips comments', () => {
    const [first] = parseOpenMetrics(SCRAPE)
    assert.deepEqual(first, {
      name: 'xcp_vm_status',
      labels: {
        pool_id: 'p',
        uuid: 'vm-1',
        power_state: 'Running',
        vm_name: 'web-01',
        group_id: 'g-1',
        user_id: 'u-1',
      },
      value: 1,
    })
  })

  it('unescapes label values', () => {
    const [sample] = parseOpenMetrics('m{a="say \\"hi\\"\\\\"} 3')
    assert.equal(sample.labels.a, 'say "hi"\\')
  })
})

describe('vmAllocations', () => {
  it('keeps the VMs of a group with their allocation and disks, without the config drive', () => {
    const vms = vmAllocations(SCRAPE)
    assert.deepEqual([...vms.keys()], ['vm-1'])
    assert.deepEqual(vms.get('vm-1'), {
      vmUuid: 'vm-1',
      vmName: 'web-01',
      groupId: 'g-1',
      userId: 'u-1',
      running: true,
      vcpus: 2,
      memoryBytes: 2147483648,
      disks: [{ vmUuid: 'vm-1', vdiUuid: 'vdi-1', srUuid: 'sr-1', bytes: 21474836480 }],
    })
  })
})
