import { useXoProxyStatus } from '@/modules/proxy/composables/use-xo-proxy-status.composable.ts'
import type { XoProxyEditPayload, XoProxyUpgradeOptions } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { useXoProxyDeleteJob } from '@/modules/proxy/jobs/xo-proxy-delete.job.ts'
import { useXoProxyEditJob } from '@/modules/proxy/jobs/xo-proxy-edit.job.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const confirmModal = () => import('@/modules/proxy/components/modal/ProxyConfirmModal.vue')

export function useXoProxyActions(rawProxy: MaybeRefOrGetter<FrontXoProxy>) {
  const proxy = toComputed(rawProxy)

  const { t } = useI18n()

  const editPayload = ref<XoProxyEditPayload>()

  const {
    run: runEdit,
    canRun: canEdit,
    isRunning: isEditing,
    errorMessage: editErrorMessage,
  } = useXoProxyEditJob(proxy, editPayload)

  const { open: openEditDrawer } = useOverlay({
    component: () => import('@/modules/proxy/components/drawer/ProxyEditDrawer.vue'),
    events: {
      onConfirm: async (payload: XoProxyEditPayload) => {
        editPayload.value = payload

        try {
          await runEdit()
        } catch (error) {
          console.error(`Error when editing the proxy ${proxy.value.id}`, error)

          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const editDrawerProps = reactiveComputed(() => ({ proxy: proxy.value }))

  const upgradeOptions = ref<Omit<XoProxyUpgradeOptions, 'force'>>({})

  const {
    run: runUpgrade,
    canRun: canUpgrade,
    isRunning: isUpgrading,
    errorMessage: upgradeErrorMessage,
  } = useXoProxyUpgradeJob(proxy, upgradeOptions)

  const { open: openRunningJobsModal } = useOverlay({
    component: confirmModal,
    events: {
      onConfirm: () => upgrade({ ignoreRunningJobs: true }),
      onCancel: true,
    },
  })

  function upgrade(options: Omit<XoProxyUpgradeOptions, 'force'>) {
    upgradeOptions.value = options

    runUpgrade({
      detached: true,
      onSuccess: ({ hasRunningBackupJobs }) => {
        if (hasRunningBackupJobs) {
          openRunningJobsModal({
            props: {
              accent: 'danger',
              icon: 'status:danger-picto',
              title: t('modal:proxy-running-jobs-title', { name: proxy.value.name }),
              message: t('modal:proxy-running-jobs-message'),
              confirmLabel: t('action:upgrade-anyway'),
            },
          })
        }
      },
    })
  }

  const { open: openUpgradeModal } = useOverlay({
    component: confirmModal,
    events: {
      onConfirm: () => upgrade({}),
      onCancel: true,
    },
  })

  const {
    run: runForceUpgrade,
    canRun: canForceUpgrade,
    isRunning: isForceUpgrading,
    errorMessage: forceUpgradeErrorMessage,
  } = useXoProxyUpgradeJob(proxy, { force: true })

  const { open: openForceUpgradeModal } = useOverlay({
    component: confirmModal,
    events: {
      onConfirm: () => runForceUpgrade({ detached: true }),
      onCancel: true,
    },
  })

  const {
    run: runDelete,
    canRun: canDelete,
    isRunning: isDeleting,
    errorMessage: deleteErrorMessage,
  } = useXoProxyDeleteJob(proxy)

  const { open: openDeleteModal } = useDeleteModal()

  const editAction = computed(
    (): LeafActionItem => ({
      label: t('action:edit'),
      icon: 'action:edit',
      onClick: () => openEditDrawer({ props: editDrawerProps }),
      disabled: !canEdit.value,
      busy: isEditing.value,
      hint: editErrorMessage.value,
    })
  )

  const upgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:upgrade'),
      icon: 'fa:arrow-up',
      onClick: () =>
        openUpgradeModal({
          props: {
            accent: 'info',
            icon: 'status:info-picto',
            title: t('modal:proxy-upgrade-title', { name: proxy.value.name }),
            message: t('modal:proxy-upgrade-message'),
            confirmLabel: t('action:upgrade'),
          },
        }),
      disabled: !canUpgrade.value,
      busy: isUpgrading.value,
      hint: upgradeErrorMessage.value,
    })
  )

  const forceUpgradeAction = computed(
    (): LeafActionItem => ({
      label: t('action:force-upgrade'),
      icon: 'action:force',
      onClick: () =>
        openForceUpgradeModal({
          props: {
            accent: 'danger',
            icon: 'status:danger-picto',
            title: t('modal:proxy-force-upgrade-title', { name: proxy.value.name }),
            message: t('modal:proxy-force-upgrade-message'),
            confirmLabel: t('action:force-upgrade'),
          },
        }),
      disabled: !canForceUpgrade.value,
      busy: isForceUpgrading.value,
      hint: forceUpgradeErrorMessage.value,
    })
  )

  const deleteAction = computed(
    (): LeafActionItem => ({
      label: t('action:delete'),
      icon: 'action:delete',
      accent: 'danger',
      separator: true,
      onClick: () =>
        openDeleteModal({
          props: {
            accent: 'danger',
            subject: proxy.value.name,
            description:
              proxy.value.vmUuid === undefined
                ? t('modal:proxy-delete-message-no-vm')
                : t('modal:proxy-delete-message'),
            confirmLabel: t('action:delete'),
          },
          events: {
            onConfirm: () => runDelete({ detached: true }),
          },
        }),
      disabled: !canDelete.value,
      busy: isDeleting.value,
      hint: deleteErrorMessage.value,
    })
  )

  const { updatesState } = useXoProxyStatus(proxy)

  const isUpgradeAvailable = computed(() => updatesState.value === 'upgrade-available')

  const moreActions = computed(() => [forceUpgradeAction.value, deleteAction.value])

  const rowActions = computed(() => [
    editAction.value,
    ...(isUpgradeAvailable.value ? [upgradeAction.value] : []),
    forceUpgradeAction.value,
    deleteAction.value,
  ])

  return {
    editAction,
    upgradeAction,
    forceUpgradeAction,
    deleteAction,
    moreActions,
    rowActions,
    isUpgradeAvailable,
  }
}
