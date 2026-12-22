import { DiskSmallerBlock } from '@xen-orchestra/disk-transform'
import { CLUSTER_SIZE } from '@xen-orchestra/qcow2'
import { getVdiFormat } from './_incrementalVm.mjs'

export function estimateDiskTransferSize(disk, vdi) {
  const format = getVdiFormat(vdi)

  let transferSize = 0
  if (format === 'qcow2') {
    const qcow2disk = new DiskSmallerBlock(disk, CLUSTER_SIZE)

    transferSize = qcow2disk.getBlockIndexesCount() * qcow2disk.getBlockSize()
  } else {
    transferSize = disk.getBlockIndexesCount() * disk.getBlockSize()
  }

  return transferSize
}
