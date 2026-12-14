import uniqBy from 'lodash/uniqBy'

export function resolveIpConflict(candidates, holder) {
  // XO deletes the IPs it doesn't find on its VMs anymore: taking an IP created
  // by a user would end up deleting it
  if (holder === undefined) {
    return { reason: 'Already exists in Netbox without being assigned' }
  }

  if (!holder.managed) {
    return { reason: 'Already assigned to an object not managed by XO' }
  }

  candidates = candidates.filter(candidate => candidate.vm !== holder.vm)
  if (candidates.length === 0) {
    return { owner: holder }
  }

  const running = uniqBy(
    [holder, ...candidates].filter(claimant => claimant.running),
    'vm'
  )
  if (running.length === 1) {
    return { owner: running[0], reason: 'Assigned to the only running VM', expected: true }
  }

  return {
    owner: holder,
    reason: 'Kept on the VM already holding it',
    expected: running.length === 0,
  }
}
