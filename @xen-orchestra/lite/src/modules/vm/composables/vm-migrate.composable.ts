import { useVmMigrateJob } from '@/jobs/vm-migrate.job.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmMigrationBlockerMessage } from '@/modules/vm/composables/vm-migration-blocker-message.composable.ts'
import { isVmMigratable, MIGRATION_OPERATIONS } from '@/modules/vm/utils/vm.util.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { sortByNameLabel } from '@core/utils/sort-by-name-label.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVmMigrate(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { records: hosts } = useHostStore().subscribe()

  const migratableVms = computed(() => vms.value.filter(vm => isVmMigratable(vm)))

  const nonMigratableVms = computed(() => vms.value.filter(vm => !isVmMigratable(vm)))

  const destinationHost = ref<XenApiHost>()

  const { run, canRun: canMigrateVms, isRunning, errorMessage } = useVmMigrateJob(migratableVms, destinationHost)

  const { getVmMigrationBlockerMessage } = useVmMigrationBlockerMessage()

  const migrateVmsErrorMessage = computed(() => {
    if (vms.value.length === 0 || migratableVms.value.length > 0) {
      return errorMessage.value
    }

    const blockerMessages = new Set(vms.value.map(vm => getVmMigrationBlockerMessage(vm)))

    return blockerMessages.size === 1 ? [...blockerMessages][0] : t('no-selected-vm-can-be-migrated')
  })

  const isMigratingVms = computed(
    () => isRunning.value || vms.value.some(vm => isVmOperationPending(vm, MIGRATION_OPERATIONS))
  )

  const availableHosts = computed(() =>
    hosts.value.filter(host => migratableVms.value.some(vm => vm.resident_on !== host.$ref)).sort(sortByNameLabel)
  )

  const { open: openMigrateModal } = useOverlay({
    component: () => import('@/components/modals/VmMigrateModal.vue'),
    events: {
      onConfirm: host => {
        destinationHost.value = host

        if (host === undefined || !canMigrateVms.value) {
          return KEEP_OVERLAY_OPEN
        }

        run({ detached: true })
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    count: migratableVms.value.length,
    availableHosts: availableHosts.value,
  }))

  const { open: openPartialMigrationDrawer } = useOverlay({
    component: () => import('@/modules/vm/components/drawer/VmPartialActionDrawer.vue'),
    events: {
      onConfirm: () => {
        void openMigrateModal({ props })
      },
      onCancel: true,
    },
  })

  function migrateVms() {
    if (nonMigratableVms.value.length > 0) {
      return openPartialMigrationDrawer({
        props: {
          title: t('partial-migration'),
          summary: [
            t('n-vms-cannot-be-migrated', { n: nonMigratableVms.value.length }),
            t('only-n-of-total-vms-will-be-migrated', { n: migratableVms.value.length, total: vms.value.length }),
          ],
          actionableVms: migratableVms.value,
          blockedVms: nonMigratableVms.value,
          actionableLabel: t('migratable-vms'),
          blockedLabel: t('non-migratable-vms'),
          confirmLabel: t('action:migrate-n-vms', { n: migratableVms.value.length }),
          getBlockedReason: getVmMigrationBlockerMessage,
        },
      })
    }

    return openMigrateModal({ props })
  }

  return {
    migrateVms,
    canMigrateVms,
    isMigratingVms,
    migrateVmsErrorMessage,
  }
}
