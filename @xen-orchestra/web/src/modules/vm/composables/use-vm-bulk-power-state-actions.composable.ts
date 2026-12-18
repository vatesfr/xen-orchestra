import { useVmActionModal } from '@/modules/vm/composables/use-vm-action-modal.composable.ts'
import { useVmPartialPowerStateDrawer } from '@/modules/vm/composables/use-vm-partial-power-state-drawer.composable.ts'
import {
  useVmPowerStateTargets,
  type VmPowerStateTargets,
} from '@/modules/vm/composables/use-vm-power-state-targets.composable.ts'
import { useVmResume } from '@/modules/vm/composables/use-vm-resume.composable.ts'
import { useXoVmForceRebootJob } from '@/modules/vm/jobs/xo-vm-force-reboot.job.ts'
import { useXoVmForceShutdownJob } from '@/modules/vm/jobs/xo-vm-force-shutdown.job.ts'
import { useXoVmPauseJob } from '@/modules/vm/jobs/xo-vm-pause.job.ts'
import { useXoVmRebootJob } from '@/modules/vm/jobs/xo-vm-reboot.job.ts'
import { useXoVmShutdownJob } from '@/modules/vm/jobs/xo-vm-shutdown.job.ts'
import { useXoVmStartJob } from '@/modules/vm/jobs/xo-vm-start.job.ts'
import { useXoVmSuspendJob } from '@/modules/vm/jobs/xo-vm-suspend.jobs.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import type { Job } from '@core/packages/job'
import type { VmActions } from '@core/types/object.type.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { VM_OPERATIONS } from '@vates/types'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVmBulkPowerStateActions(rawVms: MaybeRefOrGetter<FrontXoVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { openVmActionModal } = useVmActionModal()

  const { openPartialPowerStateDrawer } = useVmPartialPowerStateDrawer()

  function runOrExplainSkippedVms(targets: VmPowerStateTargets, run: () => unknown, onDrawerConfirm: () => void = run) {
    if (targets.skippedVms.value.length > 0) {
      return openPartialPowerStateDrawer(targets, onDrawerConfirm)
    }

    return run()
  }

  function runJobOrExplainSkippedVms(targets: VmPowerStateTargets, run: Job<unknown>['run']) {
    return runOrExplainSkippedVms(
      targets,
      () => run(),
      () => run({ detached: true })
    )
  }

  function confirmOrExplainSkippedVms(action: VmActions, targets: VmPowerStateTargets, run: Job<unknown>['run']) {
    const runDetached = () => run({ detached: true })

    return runOrExplainSkippedVms(
      targets,
      () => openVmActionModal(action, targets.targetedVms.value, runDetached),
      runDetached
    )
  }

  const startTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.START)
  const pauseTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.PAUSE)
  const resumeTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.RESUME)
  const suspendTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.SUSPEND)
  const rebootTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.CLEAN_REBOOT)
  const forceRebootTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.HARD_REBOOT)
  const shutdownTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.CLEAN_SHUTDOWN)
  const forceShutdownTargets = useVmPowerStateTargets(vms, VM_OPERATIONS.HARD_SHUTDOWN)

  const {
    run: startVms,
    canRun: canStartVms,
    isRunning: isStartingVms,
    errorMessage: startVmsErrorMessage,
    isRestricted: isStartVmsRestricted,
  } = useXoVmStartJob(startTargets.targetedVms)

  const {
    run: pauseVms,
    canRun: canPauseVms,
    isRunning: isPausingVms,
    errorMessage: pauseVmsErrorMessage,
    isRestricted: isPauseVmsRestricted,
  } = useXoVmPauseJob(pauseTargets.targetedVms)

  const { resumeVms, canResumeVms, isResumingVms, resumeVmsErrorMessage, isResumeVmsRestricted } = useVmResume(
    resumeTargets.targetedVms
  )

  const {
    run: suspendVms,
    canRun: canSuspendVms,
    isRunning: isSuspendingVms,
    errorMessage: suspendVmsErrorMessage,
    isRestricted: isSuspendVmsRestricted,
  } = useXoVmSuspendJob(suspendTargets.targetedVms)

  const {
    run: rebootVms,
    canRun: canRebootVms,
    isRunning: isRebootingVms,
    errorMessage: rebootVmsErrorMessage,
    isRestricted: isRebootVmsRestricted,
  } = useXoVmRebootJob(rebootTargets.targetedVms)

  const {
    run: forceRebootVms,
    canRun: canForceRebootVms,
    isRunning: isForceRebootingVms,
    errorMessage: forceRebootVmsErrorMessage,
    isRestricted: isForceRebootVmsRestricted,
  } = useXoVmForceRebootJob(forceRebootTargets.targetedVms)

  const {
    run: shutdownVms,
    canRun: canShutdownVms,
    isRunning: isShuttingDownVms,
    errorMessage: shutdownVmsErrorMessage,
    isRestricted: isShutdownVmsRestricted,
  } = useXoVmShutdownJob(shutdownTargets.targetedVms)

  const {
    run: forceShutdownVms,
    canRun: canForceShutdownVms,
    isRunning: isForceShuttingDownVms,
    errorMessage: forceShutdownVmsErrorMessage,
    isRestricted: isForceShutdownVmsRestricted,
  } = useXoVmForceShutdownJob(forceShutdownTargets.targetedVms)

  const powerStateActions = computed((): LeafActionItem[] => [
    {
      label: t('action:start'),
      icon: 'fa:play',
      onClick: () => runJobOrExplainSkippedVms(startTargets, startVms),
      disabled: !canStartVms.value,
      restricted: isStartVmsRestricted.value,
      busy: isStartingVms.value,
      hint: startTargets.getHint(startVmsErrorMessage.value),
    },
    {
      label: t('pause'),
      icon: 'fa:pause',
      onClick: () => runJobOrExplainSkippedVms(pauseTargets, pauseVms),
      disabled: !canPauseVms.value,
      restricted: isPauseVmsRestricted.value,
      busy: isPausingVms.value,
      hint: pauseTargets.getHint(pauseVmsErrorMessage.value),
    },
    {
      label: t('action:resume'),
      icon: 'fa:play',
      onClick: () => runOrExplainSkippedVms(resumeTargets, resumeVms),
      disabled: !canResumeVms.value,
      restricted: isResumeVmsRestricted.value,
      busy: isResumingVms.value,
      hint: resumeTargets.getHint(resumeVmsErrorMessage.value),
    },
    {
      label: t('action:suspend'),
      icon: 'fa:moon',
      onClick: () => runJobOrExplainSkippedVms(suspendTargets, suspendVms),
      disabled: !canSuspendVms.value,
      restricted: isSuspendVmsRestricted.value,
      busy: isSuspendingVms.value,
      hint: suspendTargets.getHint(suspendVmsErrorMessage.value),
    },
    {
      label: t('action:reboot'),
      icon: 'action:reboot',
      onClick: () => confirmOrExplainSkippedVms('reboot', rebootTargets, rebootVms),
      disabled: !canRebootVms.value,
      restricted: isRebootVmsRestricted.value,
      busy: isRebootingVms.value,
      hint: rebootTargets.getHint(rebootVmsErrorMessage.value),
    },
    {
      label: t('action:force-reboot'),
      icon: 'action:force-reboot',
      onClick: () => confirmOrExplainSkippedVms('force-reboot', forceRebootTargets, forceRebootVms),
      disabled: !canForceRebootVms.value,
      restricted: isForceRebootVmsRestricted.value,
      busy: isForceRebootingVms.value,
      hint: forceRebootTargets.getHint(forceRebootVmsErrorMessage.value),
    },
    {
      label: t('action:shutdown'),
      icon: 'action:shutdown',
      onClick: () => confirmOrExplainSkippedVms('shutdown', shutdownTargets, shutdownVms),
      disabled: !canShutdownVms.value,
      restricted: isShutdownVmsRestricted.value,
      busy: isShuttingDownVms.value,
      hint: shutdownTargets.getHint(shutdownVmsErrorMessage.value),
    },
    {
      label: t('action:force-shutdown'),
      icon: 'action:force-shutdown',
      onClick: () => confirmOrExplainSkippedVms('force-shutdown', forceShutdownTargets, forceShutdownVms),
      disabled: !canForceShutdownVms.value,
      restricted: isForceShutdownVmsRestricted.value,
      busy: isForceShuttingDownVms.value,
      hint: forceShutdownTargets.getHint(forceShutdownVmsErrorMessage.value),
    },
  ])

  return {
    powerStateActions,
  }
}
