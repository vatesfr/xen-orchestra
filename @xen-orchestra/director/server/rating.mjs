// Showback rating: turn allocated resources over a duration into quantities and a cost, with a versioned grid

const GIB = 1024 ** 3

/**
 * @param {{ running: boolean, vcpus: number, memoryBytes: number, disks: { srUuid: string, bytes: number }[] }} vm
 * @param {number} hours duration the allocation was held
 * @param {Map<string, string>} tierBySr tier name of each SR (SRs without a tier are "unpriced")
 * @param {{ vcpuHour: number, memoryGibHour: number, storageGibHour: Record<string, number> }} rates
 */
export function rate(vm, hours, tierBySr, rates) {
  // compute is counted while the VM runs, disks while they exist (périmètre v1 §7.3)
  const vcpuHours = vm.running ? vm.vcpus * hours : 0
  const memoryGibHours = vm.running ? (vm.memoryBytes / GIB) * hours : 0

  const storageGibHours = {}
  for (const disk of vm.disks) {
    const tier = tierBySr.get(disk.srUuid) ?? 'unpriced'
    storageGibHours[tier] = (storageGibHours[tier] ?? 0) + (disk.bytes / GIB) * hours
  }

  let cost = vcpuHours * rates.vcpuHour + memoryGibHours * rates.memoryGibHour
  for (const [tier, gibHours] of Object.entries(storageGibHours)) {
    // an unpriced tier is never counted as zero silently: it is kept as a quantity without a cost
    if (rates.storageGibHour[tier] !== undefined) {
      cost += gibHours * rates.storageGibHour[tier]
    }
  }

  return { vcpuHours, memoryGibHours, storageGibHours, cost }
}

/** Tier of an SR from its tags, `director:tier=<name>`. Two tier tags on one SR are an error. */
export function tierFromTags(tags) {
  const tiers = tags.filter(tag => tag.startsWith('director:tier=')).map(tag => tag.slice('director:tier='.length))
  if (tiers.length > 1) {
    throw new Error(`SR has several tiers: ${tiers.join(', ')}`)
  }
  return tiers[0]
}
