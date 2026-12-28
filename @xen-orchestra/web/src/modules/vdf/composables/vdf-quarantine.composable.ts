import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import { useVdfTagPrivileges } from '@/modules/vdf/composables/vdf-tag-privileges.composable.ts'
import { type QuarantineTarget, useVdfQuarantineJob } from '@/modules/vdf/jobs/vdf-quarantine.job.ts'
import { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import { VDF_QUARANTINE_TAG } from '@/modules/vdf/types.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { MenuItemAccent } from '@core/components/menu/MenuItem.vue'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useInfoModal } from '@core/composables/modals/use-info-modal.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { type MaybeRefOrGetter, ref, shallowRef, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export function isVmQuarantined(vm: Pick<FrontXoVm, 'tags'>) {
  return vm.tags.includes(VDF_QUARANTINE_TAG)
}

// For a cross-pool selection there is no shared policy: the server decides
// separately for each VM, including legacy ACLs on its own pool.
export function useVdfQuarantine(poolId: MaybeRefOrGetter<string | undefined>) {
  const { t } = useI18n()
  const { getPoolById } = useXoPoolCollection()
  const { hasVdfAgent } = useVdfAvailability()
  const { quarantineMode } = useVdfInfo()
  const { tagUpdateLock } = useVdfTagPrivileges()
  const { lockReason } = useVdfFirewallRights(poolId)

  const targets = shallowRef<QuarantineTarget[]>([])
  const desired = ref(false)
  const { run, isRunning } = useVdfQuarantineJob(targets, desired)

  const { open: openQuarantine } = useOverlay({
    component: () => import('@/modules/vdf/components/vm/VdfQuarantineModal.vue'),
    events: { onConfirm: true, onCancel: true },
  })
  const { open: openInfoModal } = useInfoModal()

  function lock(vm: FrontXoVm, quarantined: boolean) {
    if (quarantineMode.value === undefined) {
      return t('firewall:gate:disabled')
    }

    const scope = toValue(poolId)
    if (scope !== undefined && vm.$pool !== scope) {
      return t('firewall:vm:quarantine:moved')
    }

    if (quarantined && !hasVdfAgent(vm.$pool)) {
      return t('firewall:gate:no-agent')
    }

    const permission =
      scope === undefined ? undefined : lockReason(quarantined ? 'quarantine:add' : 'quarantine:remove')
    return permission ?? (quarantineMode.value === 'tags' ? tagUpdateLock(vm) : undefined)
  }

  async function confirmQuarantine(vms: FrontXoVm[], quarantined: boolean) {
    const mode = quarantineMode.value
    if (mode === undefined || isRunning.value || vms.every(vm => lock(vm, quarantined) !== undefined)) {
      return false
    }

    const selection = vms.map(vm => ({ vm, poolId: vm.$pool, mode, lock: lock(vm, quarantined) }) as const)
    const response = await openQuarantine({
      props: {
        release: !quarantined,
        targets: selection.map(({ vm, poolId, lock }) => ({
          id: vm.id,
          name: vm.name_label,
          pool: getPoolById(poolId)?.name_label ?? poolId,
          lock,
        })),
      },
    })

    if (response.event !== 'onConfirm') {
      return false
    }

    // Keep the scope the user confirmed, even if a VM moved while the modal was open.
    desired.value = quarantined
    targets.value = selection.map(target => ({ ...target, lock: target.lock ?? lock(target.vm, quarantined) }))
    try {
      await run()
      return true
    } catch (error) {
      openInfoModal({
        props: {
          title: t('firewall:vm:quarantine:failed'),
          content: error instanceof Error ? error.message : String(error),
          icon: 'status:danger-circle',
        },
      })
      return false
    }
  }

  function action(vms: FrontXoVm[], quarantined: boolean, named = false): LeafActionItem & { accent: MenuItemAccent } {
    const blocked = vms.every(vm => lock(vm, quarantined) !== undefined)
    const hint = blocked ? lock(vms[0], quarantined) : undefined

    return {
      label: named
        ? t(quarantined ? 'firewall:vm:quarantine-vm' : 'firewall:vm:release-vm', { vm: vms[0].name_label })
        : t(quarantined ? 'firewall:vm:quarantine-action' : 'firewall:vm:release-action'),
      icon: quarantined ? 'fa:lock' : 'fa:lock-open',
      accent: quarantined ? 'danger' : 'brand',
      busy: isRunning.value && desired.value === quarantined && targets.value.some(({ vm }) => vms.includes(vm)),
      restricted: quarantineMode.value === 'tags' && vms.every(vm => tagUpdateLock(vm) !== undefined),
      disabled: blocked || isRunning.value,
      hint,
      onClick: () => {
        void confirmQuarantine(vms, quarantined)
      },
    }
  }

  const quarantineAction = (vm: FrontXoVm, { named = false } = {}) => action([vm], !isVmQuarantined(vm), named)

  function bulkQuarantineActions(vms: FrontXoVm[]) {
    return [true, false].flatMap(quarantined => {
      const changes = vms.filter(vm => isVmQuarantined(vm) !== quarantined)
      return changes.length === 0 ? [] : [action(changes, quarantined)]
    })
  }

  return { quarantineAction, bulkQuarantineActions, confirmQuarantine }
}
