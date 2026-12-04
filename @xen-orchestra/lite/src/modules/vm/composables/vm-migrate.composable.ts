import { useVmMigrateJob } from '@/jobs/vm-migrate.job.ts'
import { isVmOperationPending } from '@/libs/vm.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import {
  getVmMigrationBlocker,
  isVmMigratable,
  isVmMigrationBlocked,
  MIGRATION_OPERATIONS,
} from '@/modules/vm/utils/vm.util.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { useBlockedModal } from '@core/composables/modals/use-blocked-modal.ts'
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

  const { run, canRun, isRunning } = useVmMigrateJob(migratableVms, destinationHost)

  const isMigrationBlocked = computed(
    () => migratableVms.value.length === 0 && vms.value.some(vm => isVmMigrationBlocked(vm))
  )

  const canMigrateVms = computed(() => canRun.value || isMigrationBlocked.value)

  const isMigratingVms = computed(
    () => isRunning.value || vms.value.some(vm => isVmOperationPending(vm, MIGRATION_OPERATIONS))
  )

  const availableHosts = computed(() =>
    hosts.value.filter(host => migratableVms.value.some(vm => vm.resident_on !== host.$ref)).sort(sortByNameLabel)
  )

  const { open: openBlockedModal } = useBlockedModal()

  const { open: openMigrateModal } = useOverlay({
    component: () => import('@/components/modals/VmMigrateModal.vue'),
    events: {
      onConfirm: async host => {
        destinationHost.value = host

        if (host === undefined || !canRun.value) {
          return KEEP_OVERLAY_OPEN
        }

        await run()
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    count: migratableVms.value.length,
    availableHosts: availableHosts.value,
  }))

  function getMigrationBlockerMessage(vm: XenApiVm) {
    switch (getVmMigrationBlocker(vm)) {
      case 'in-progress':
        return t('job:vm-migrate:in-progress')
      case 'blocked-operation':
        return t('job:vm-migrate:blocked-operation')
      case 'bad-power-state':
        return t('job:vm-migrate:bad-power-state')
      default:
        return t('this-vm-cant-be-migrated')
    }
  }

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
    if (isMigrationBlocked.value) {
      return openBlockedModal({ props: { blockedOperation: 'migrate_send' } })
    }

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
          getBlockedReason: getMigrationBlockerMessage,
        },
      })
    }

    return openMigrateModal({ props })
  }

  return {
    migrateVms,
    canMigrateVms,
    isMigratingVms,
  }
}
