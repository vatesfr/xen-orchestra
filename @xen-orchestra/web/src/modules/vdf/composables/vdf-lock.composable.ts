import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import {
  type LockContext,
  type LockRestriction,
  useVdfLockRights,
} from '@/modules/vdf/composables/vdf-lock-rights.composable.ts'
import { useVdfLockJob, type VdfLockRequest } from '@/modules/vdf/jobs/vdf-lock.job.ts'
import { useVdfUnlockJob, type VdfUnlockRequest } from '@/modules/vdf/jobs/vdf-unlock.job.ts'
import type { VdfLockProposal, VdfVifLock } from '@/modules/vdf/utils/vdf-locking.util.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { fetchGet } from '@/shared/utils/fetch.util.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactive, ref } from 'vue'

// an interface the confirmation offers to lock
export type VdfLockTarget = LockContext & {
  device: string
  vmName: string
  networkName: string | undefined
  // proposed: what the guest reports now, IPv4 and stable IPv6 (none: the
  // user enters them)
  addresses: string[]
  // the guest's other IPv6 addresses (temporary), offered unticked
  optional: string[]
  // a relock: what it's locked to now
  lockedTo?: string[]
  // why VDF can't lock it (the agent of its host), if XAPI refuses to
  vdfUnavailable?: 'agent' | 'old-agent'
  // the host whose agent would enforce a VDF lock
  hostName?: string
}

// what the confirmation shows of the lock in progress: the VIFs locked,
// why the others failed (by VIF id), or why nothing was sent; the VIFs
// XAPI refused to lock because an SDN controller is registered (vdf#41)
export type VdfLockState = {
  restriction: LockRestriction
  // Completed requests include those still awaiting agent confirmation.
  completed: string[]
  pending: string[]
  errors: Record<string, string>
  sdnRefused: string[]
  // the VIFs of a pool known to have an SDN controller before trying
  // (vdf#41): offered a VDF lock at once, XAPI's never tried
  sdnController?: string[]
  error?: string
}

export function lockTarget(
  vif: FrontXoVif,
  {
    vmName,
    network,
    proposal,
    lockedTo,
    lock,
    vdfUnavailable,
    hostName,
  }: {
    vmName: string
    network?: FrontXoNetwork
    proposal: VdfLockProposal
    lockedTo?: string[]
    lock?: VdfVifLock
    vdfUnavailable?: 'agent' | 'old-agent'
    hostName?: string
  }
): VdfLockTarget {
  return {
    vifId: vif.id,
    networkId: vif.$network,
    vmId: vif.$VM,
    device: vif.device,
    vmName,
    networkName: network?.name_label,
    addresses: proposal.addresses,
    optional: proposal.optional,
    lockedTo,
    lock,
    vdfUnavailable,
    hostName,
    poolId: vif.$pool,
  }
}

// The VIFs XAPI is known to refuse to lock (vdf#41): those of a pool with an
// SDN controller registered, but a XAPI relock (it keeps its mode, setting
// only the addresses, which XAPI allows)
export const sdnControlledVifs = (targets: VdfLockTarget[], sdnPools: string[]) =>
  targets
    .filter(target => target.poolId !== undefined && sdnPools.includes(target.poolId) && target.lock !== 'xapi')
    .map(target => target.vifId)

// the pools among these with an SDN controller registered; a pool whose
// answer is late or fails is left out: XAPI's refusal then tells, as before
const SDN_CHECK_MS = 3000

async function sdnPools(poolIds: string[]) {
  const answers = await Promise.all(
    poolIds.map(poolId =>
      Promise.race([
        fetchGet<{ registered?: boolean }>(`plugins/vdf/pools/${poolId}/sdn_controller`).then(
          answer => answer?.registered === true,
          () => false
        ),
        new Promise<boolean>(resolve => setTimeout(() => resolve(false), SDN_CHECK_MS)),
      ])
    )
  )

  return poolIds.filter((_, index) => answers[index])
}

// Locking an interface (vdf#15), alone or a group's at once: one
// confirmation listing them, addresses editable. It stays open until every
// interface is locked: one that fails shows its error in its row, the
// others are locked anyway, and confirming again retries the failed ones.
// One XAPI refuses to lock because an SDN controller is registered is
// offered a VDF lock instead (vdf#41), where its host's agent supports it:
// confirming again locks it with VDF. Where the plugin says beforehand that
// the pool has a controller, that offer comes at once, without the XAPI
// lock that fails after setting the addresses (and replugs the VIF).
export function useVdfLock() {
  const checkRights = useVdfLockRights()
  const requests = ref<VdfLockRequest[]>([])

  const { run, isRunning } = useVdfLockJob(requests)

  const { open } = useOverlay({
    component: () => import('@/modules/vdf/components/vm/VdfLockModal.vue'),
    events: { onConfirm: (confirmed: VdfLockRequest[]) => confirmed, onCancel: true },
  })

  // Return applied locks only. A successful VDF request can still be
  // waiting for its host to report enforcement.
  async function confirmLock(targets: VdfLockTarget[], { group }: { group?: string } = {}) {
    const poolIds = [...new Set(targets.flatMap(target => (target.poolId === undefined ? [] : [target.poolId])))]
    const { refresh, restriction } = checkRights(targets)
    const [controlled] = await Promise.all([sdnPools(poolIds), refresh()])
    const byId = new Map(targets.map(target => [target.vifId, target]))
    const state = reactive<VdfLockState>({
      restriction,
      completed: [],
      pending: [],
      errors: {},
      sdnRefused: [],
      sdnController: sdnControlledVifs(targets, controlled),
    })

    await open({
      props: { targets, group, state },
      events: {
        onConfirm: async confirmed => {
          state.error = undefined
          await refresh()
          // Keep the user's choice of route. A permission failure must
          // never switch a request from PATCH to VDF or vice versa.
          requests.value = confirmed.flatMap(request => {
            const target = byId.get(request.vifId)
            if (
              !target ||
              state.completed.includes(request.vifId) ||
              restriction(target, request.withVdf ? 'vdf' : request.xapiLocked ? 'relock' : 'xapi')
            ) {
              return []
            }
            return [{ ...request, expectedNetworkId: target.networkId }]
          })
          if (!requests.value.length) {
            return KEEP_OVERLAY_OPEN
          }

          try {
            const { failures, pending } = await run()

            state.pending.push(...pending)
            state.errors = Object.fromEntries([...failures].map(([vifId, failure]) => [vifId, failure.message]))
            state.completed.push(...requests.value.map(request => request.vifId).filter(vifId => !failures.has(vifId)))

            for (const [vifId, failure] of failures) {
              if (
                failure.kind === 'sdn-controller' &&
                byId.get(vifId)?.lock !== 'xapi' &&
                !state.sdnRefused.includes(vifId)
              ) {
                state.sdnRefused.push(vifId)
              }
            }

            return failures.size > 0 || state.pending.length > 0 || requests.value.length !== confirmed.length
              ? KEEP_OVERLAY_OPEN
              : confirmed
          } catch (error) {
            state.error = error instanceof Error ? error.message : String(error)

            return KEEP_OVERLAY_OPEN
          }
        },
      },
    })

    return state.completed.filter(id => !state.pending.includes(id))
  }

  return { confirmLock, isLocking: isRunning }
}

// an interface VDF locks, to unlock
export type VdfUnlockTarget = LockContext & {
  device: string
  vmName: string
  // what it's locked to
  allowed: string[]
}

// Removing a VDF lock (vdf#41), after a confirmation: the interface may
// then use any address. Its allowed addresses stay (XAPI ignores them on
// an unlocked interface, and a later lock proposes them), unless the user
// clears them. Resolves to whether it was unlocked; a failure shows in the
// confirmation, which stays open.
export function useVdfUnlock() {
  const checkRights = useVdfLockRights()
  const requests = ref<VdfUnlockRequest[]>([])

  const { run, isRunning } = useVdfUnlockJob(requests)

  const { open } = useOverlay({
    component: () => import('@/modules/vdf/components/vm/VdfUnlockModal.vue'),
    events: { onConfirm: (clear: boolean) => clear, onCancel: true },
  })

  async function confirmUnlock(target: VdfUnlockTarget) {
    const { refresh, restriction } = checkRights([target])
    await refresh()
    const state = reactive<{ error?: string; restriction: LockRestriction }>({ restriction })
    let isUnlocked = false

    await open({
      props: { target, state },
      events: {
        onConfirm: async clear => {
          await refresh()
          if (restriction(target, 'unlock')) {
            return KEEP_OVERLAY_OPEN
          }
          requests.value = [{ vifId: target.vifId, clear, expectedNetworkId: target.networkId }]
          state.error = undefined

          try {
            await run()
            isUnlocked = true

            return clear
          } catch (error) {
            state.error = error instanceof Error ? error.message : String(error)

            return KEEP_OVERLAY_OPEN
          }
        },
      },
    })

    return isUnlocked
  }

  return { confirmUnlock, isUnlocking: isRunning }
}
