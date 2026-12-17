import { useVmBulkPowerStateActions } from '@/modules/vm/composables/use-vm-bulk-power-state-actions.composable.ts'
import type { useVmResume } from '@/modules/vm/composables/use-vm-resume.composable.ts'
import { useXoVmForceRebootJob } from '@/modules/vm/jobs/xo-vm-force-reboot.job.ts'
import { useXoVmForceShutdownJob } from '@/modules/vm/jobs/xo-vm-force-shutdown.job.ts'
import { useXoVmPauseJob } from '@/modules/vm/jobs/xo-vm-pause.job.ts'
import { useXoVmRebootJob } from '@/modules/vm/jobs/xo-vm-reboot.job.ts'
import { useXoVmShutdownJob } from '@/modules/vm/jobs/xo-vm-shutdown.job.ts'
import { useXoVmStartJob } from '@/modules/vm/jobs/xo-vm-start.job.ts'
import { useXoVmSuspendJob } from '@/modules/vm/jobs/xo-vm-suspend.jobs.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createJobResult, toJobComposableResult } from '@/test/create-job-result.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { confirmOpenedModal, mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import type { useActionModal } from '@core/composables/modals/use-action-modal.ts'
import { VM_POWER_STATE } from '@vates/types'
import { type MaybeRefOrGetter, reactive, toValue } from 'vue'

const JOB_NAMES = ['start', 'pause', 'resume', 'suspend', 'reboot', 'forceReboot', 'shutdown', 'forceShutdown'] as const

type JobName = (typeof JOB_NAMES)[number]

const runs = Object.fromEntries(JOB_NAMES.map(name => [name, vi.fn()])) as Record<
  JobName,
  ReturnType<typeof vi.fn<() => unknown>>
>

// The jobs and the resume composable call the REST API and open SSE subscriptions
const jobs: Record<JobName, ReturnType<typeof mockedExport>> = {
  start: mockedExport(useXoVmStartJob),
  pause: mockedExport(useXoVmPauseJob),
  resume: vi.fn(),
  suspend: mockedExport(useXoVmSuspendJob),
  reboot: mockedExport(useXoVmRebootJob),
  forceReboot: mockedExport(useXoVmForceRebootJob),
  shutdown: mockedExport(useXoVmShutdownJob),
  forceShutdown: mockedExport(useXoVmForceShutdownJob),
}

const openModal = vi.fn()

mockModule(import('@/modules/vm/composables/use-vm-resume.composable.ts'), () => ({
  useVmResume: ((vms: unknown) =>
    toJobComposableResult(jobs.resume(vms), 'resumeVms', 'isResumingVms')) as unknown as typeof useVmResume,
}))

mockModule(import('@core/composables/modals/use-action-modal.ts'), () => ({
  useActionModal: (() => ({ open: openModal })) as unknown as typeof useActionModal,
}))

// The partial power state drawer is the only overlay the composable opens directly
mockOverlay()

beforeEach(() => {
  for (const name of JOB_NAMES) {
    runs[name].mockReset()
    jobs[name].mockReset().mockReturnValue(createJobResult(runs[name]))
  }

  openModal.mockReset()
  overlayMock.reset()
})

function setJobState(name: JobName, state: Parameters<typeof createJobResult>[1]) {
  jobs[name].mockReturnValue(createJobResult(runs[name], state))
}

function getTargetedVmIds(name: JobName) {
  return toValue(jobs[name].mock.calls[0][0] as MaybeRefOrGetter<FrontXoVm[]>).map(vm => vm.id)
}

const haltedVm = createVm({ id: 'vm-halted' as FrontXoVm['id'], power_state: VM_POWER_STATE.HALTED })

const runningVm = createVm({
  id: 'vm-running' as FrontXoVm['id'],
  name_label: 'Web server',
  power_state: VM_POWER_STATE.RUNNING,
})

const runningVmWithoutGuestTools = createVm({
  id: 'vm-running-without-guest-tools' as FrontXoVm['id'],
  power_state: VM_POWER_STATE.RUNNING,
  pvDriversDetected: false,
})

const protectedRunningVm = createVm({
  id: 'vm-protected' as FrontXoVm['id'],
  power_state: VM_POWER_STATE.RUNNING,
  blockedOperations: {
    pause: 'Protected',
    suspend: 'Protected',
    clean_reboot: 'Protected',
    hard_reboot: 'Protected',
    clean_shutdown: 'Protected',
    hard_shutdown: 'Protected',
  } as FrontXoVm['blockedOperations'],
})

const pausedVm = createVm({ id: 'vm-paused' as FrontXoVm['id'], power_state: VM_POWER_STATE.PAUSED })

const suspendedVm = createVm({ id: 'vm-suspended' as FrontXoVm['id'], power_state: VM_POWER_STATE.SUSPENDED })

function findActions(vms: FrontXoVm[] = [runningVm]) {
  const { powerStateActions } = mountComposable(() => useVmBulkPowerStateActions(vms)).wrapper.vm

  const [start, pause, resume, suspend, reboot, forceReboot, shutdown, forceShutdown] = powerStateActions

  return { start, pause, resume, suspend, reboot, forceReboot, shutdown, forceShutdown }
}

function getOpenedDrawer() {
  return overlayMock.getOverlay().open
}

describe('powerStateActions', () => {
  it.each([
    { name: 'start', vm: haltedVm },
    { name: 'pause', vm: runningVm },
    { name: 'resume', vm: pausedVm },
    { name: 'suspend', vm: runningVm },
  ] as const)('runs the $name action in one click when every VM can reach its state', ({ name, vm }) => {
    const job = Promise.resolve()

    runs[name].mockReturnValue(job)

    expect(findActions([vm])[name].onClick()).toBe(job)
    expect(runs[name]).toHaveBeenCalledWith()
    expect(openModal).not.toHaveBeenCalled()
    expect(getOpenedDrawer()).not.toHaveBeenCalled()
  })

  it('reflects the state of each job', () => {
    setJobState('start', { isRunning: true })
    setJobState('pause', { canRun: false, errorMessage: 'VM must be running' })
    setJobState('resume', { canRun: false, errorMessage: 'No VMs to resume' })

    const { start, pause, resume } = findActions()

    expect(start).toMatchObject({ busy: true, disabled: false })
    expect(pause).toMatchObject({ disabled: true, hint: 'VM must be running' })
    expect(resume).toMatchObject({ disabled: true, hint: 'No VMs to resume' })
  })

  it.each(JOB_NAMES)('restricts the %s action when its job is restricted', name => {
    setJobState(name, { canRun: false, isRestricted: true })

    expect(findActions()[name].restricted).toBe(true)
  })
})

describe('targeted VMs', () => {
  const selection = [haltedVm, runningVm, runningVmWithoutGuestTools, pausedVm, suspendedVm]

  it.each([
    { name: 'start', expectedVms: [haltedVm] },
    { name: 'pause', expectedVms: [runningVm, runningVmWithoutGuestTools] },
    { name: 'suspend', expectedVms: [runningVm] },
    { name: 'reboot', expectedVms: [runningVm, pausedVm] },
    { name: 'forceReboot', expectedVms: [runningVm, runningVmWithoutGuestTools, pausedVm] },
    { name: 'shutdown', expectedVms: [runningVm] },
    { name: 'forceShutdown', expectedVms: [runningVm, runningVmWithoutGuestTools, pausedVm, suspendedVm] },
  ] as const)('hands the $name job only the VMs able to reach its final state', ({ name, expectedVms }) => {
    findActions(selection)

    expect(getTargetedVmIds(name)).toEqual(expectedVms.map(vm => vm.id))
  })

  it('hands the resume action only the paused and suspended VMs', () => {
    findActions(selection)

    expect(getTargetedVmIds('resume')).toEqual([pausedVm.id, suspendedVm.id])
  })

  it.each(['pause', 'suspend', 'reboot', 'forceReboot', 'shutdown', 'forceShutdown'] as const)(
    'leaves the VMs protected against the action out of the $name job',
    name => {
      findActions([runningVm, protectedRunningVm])

      expect(getTargetedVmIds(name)).toEqual([runningVm.id])
    }
  )
})

describe('actions requiring a confirmation', () => {
  const confirmedActions = [
    { name: 'reboot', action: 'reboot' },
    { name: 'forceReboot', action: 'force-reboot' },
    { name: 'shutdown', action: 'shutdown' },
    { name: 'forceShutdown', action: 'force-shutdown' },
  ] as const

  it.each(confirmedActions)('asks to confirm the $action of the only VM selected', ({ name, action }) => {
    findActions([runningVm])[name].onClick()

    expect(openModal.mock.calls[0][0].props).toStrictEqual({
      accent: 'info',
      action,
      object: 'vm',
      vmCount: 1,
      icon: 'status:info-picto',
    })
    expect(runs[name]).not.toHaveBeenCalled()
  })

  it.each(confirmedActions)(
    'asks to confirm the $action of several VMs without typing their number',
    ({ name, action }) => {
      findActions([runningVm, createVm({ id: 'vm-2' as FrontXoVm['id'] })])[name].onClick()

      expect(openModal.mock.calls[0][0].props).toStrictEqual({
        accent: 'info',
        action,
        object: 'vm',
        vmCount: 2,
        icon: 'status:info-picto',
      })
    }
  )

  it.each(confirmedActions)('waits for the confirmation of the $action', ({ name }) => {
    const confirmation = Promise.resolve()

    openModal.mockReturnValue(confirmation)

    expect(findActions()[name].onClick()).toBe(confirmation)
  })

  it.each(confirmedActions)('runs the $action in the background once confirmed', ({ name }) => {
    findActions()[name].onClick()

    confirmOpenedModal([{ open: openModal }])

    expect(runs[name]).toHaveBeenCalledWith({ detached: true })
  })
})

describe('skipped VMs', () => {
  const partialCases = [
    {
      name: 'start',
      targetedVm: haltedVm,
      skippedVm: runningVm,
      title: 'partial-start',
      skipSummary: 'n-vms-not-in-compatible-power-state',
      reasonLabel: 'vm-skip-reason:power-state',
      targetedSummary: 'only-n-of-total-vms-will-be-started',
      confirmLabel: 'action:start-n-vms',
    },
    {
      name: 'pause',
      targetedVm: runningVm,
      skippedVm: haltedVm,
      title: 'partial-pause',
      skipSummary: 'n-vms-not-in-compatible-power-state',
      reasonLabel: 'vm-skip-reason:power-state',
      targetedSummary: 'only-n-of-total-vms-will-be-paused',
      confirmLabel: 'action:pause-n-vms',
    },
    {
      name: 'resume',
      targetedVm: pausedVm,
      skippedVm: runningVm,
      title: 'partial-resume',
      skipSummary: 'n-vms-not-in-compatible-power-state',
      reasonLabel: 'vm-skip-reason:power-state',
      targetedSummary: 'only-n-of-total-vms-will-be-resumed',
      confirmLabel: 'action:resume-n-vms',
    },
    {
      name: 'suspend',
      targetedVm: runningVm,
      skippedVm: runningVmWithoutGuestTools,
      title: 'partial-suspension',
      skipSummary: 'n-vms-missing-vm-tools',
      reasonLabel: 'vm-tools-missing',
      targetedSummary: 'only-n-of-total-vms-will-be-suspended',
      confirmLabel: 'action:suspend-n-vms',
    },
    {
      name: 'reboot',
      targetedVm: runningVm,
      skippedVm: runningVmWithoutGuestTools,
      title: 'partial-reboot',
      skipSummary: 'n-vms-missing-vm-tools',
      reasonLabel: 'vm-tools-missing',
      targetedSummary: 'only-n-of-total-vms-will-be-rebooted',
      confirmLabel: 'action:reboot-n-vms',
    },
    {
      name: 'forceReboot',
      targetedVm: runningVm,
      skippedVm: protectedRunningVm,
      title: 'partial-force-reboot',
      skipSummary: 'n-vms-protected-against-action',
      reasonLabel: 'job:vm-force-reboot:blocked-operation',
      targetedSummary: 'only-n-of-total-vms-will-be-force-rebooted',
      confirmLabel: 'action:force-reboot-n-vms',
    },
    {
      name: 'shutdown',
      targetedVm: runningVm,
      skippedVm: protectedRunningVm,
      title: 'partial-shutdown',
      skipSummary: 'n-vms-protected-against-action',
      reasonLabel: 'job:vm-shutdown:blocked-operation',
      targetedSummary: 'only-n-of-total-vms-will-be-shut-down',
      confirmLabel: 'action:shutdown-n-vms',
    },
    {
      name: 'forceShutdown',
      targetedVm: runningVm,
      skippedVm: haltedVm,
      title: 'partial-force-shutdown',
      skipSummary: 'n-vms-not-in-compatible-power-state',
      reasonLabel: 'vm-skip-reason:power-state',
      targetedSummary: 'only-n-of-total-vms-will-be-force-shut-down',
      confirmLabel: 'action:force-shutdown-n-vms',
    },
  ] as const

  type DrawerProps = {
    actionableVms: FrontXoVm[]
    blockedVms: FrontXoVm[]
    getBlockedReason: (vm: FrontXoVm) => string | undefined
  }

  function getDrawerProps() {
    return getOpenedDrawer().mock.calls[0][0].props as DrawerProps
  }

  it.each(partialCases)(
    'explains why some VMs are skipped before the $name action',
    ({ name, targetedVm, skippedVm, title, skipSummary, targetedSummary, confirmLabel }) => {
      findActions([targetedVm, skippedVm])[name].onClick()

      expect(getOpenedDrawer()).toHaveBeenCalledWith({
        props: {
          title: t(title),
          summary: [t(skipSummary, { n: 1 }), t(targetedSummary, { n: 1, total: 2 })],
          actionableVms: [targetedVm],
          blockedVms: [skippedVm],
          actionableLabel: t('ready-vms'),
          blockedLabel: t('skipped-vms'),
          confirmLabel: t(confirmLabel, { n: 1 }),
          getBlockedReason: expect.any(Function),
        },
        events: { onConfirm: expect.any(Function) },
      })
      expect(openModal).not.toHaveBeenCalled()
      expect(runs[name]).not.toHaveBeenCalled()
    }
  )

  it.each(partialCases)(
    'gives the reason each VM is skipped from the $name action',
    ({ name, targetedVm, skippedVm, reasonLabel }) => {
      findActions([targetedVm, skippedVm])[name].onClick()

      // The drawer gets its props from the overlay store, which hands it reactive copies of the VMs
      const { actionableVms, blockedVms, getBlockedReason } = reactive(getDrawerProps())

      expect(getBlockedReason(blockedVms[0])).toBe(t(reasonLabel))
      expect(getBlockedReason(actionableVms[0])).toBeUndefined()
    }
  )

  it('sums up the skipped VMs by reason, in a fixed order', () => {
    findActions([runningVmWithoutGuestTools, runningVm, protectedRunningVm, haltedVm, suspendedVm]).shutdown.onClick()

    expect(getOpenedDrawer().mock.calls[0][0].props.summary).toEqual([
      t('n-vms-not-in-compatible-power-state', { n: 2 }),
      t('n-vms-protected-against-action', { n: 1 }),
      t('n-vms-missing-vm-tools', { n: 1 }),
      t('only-n-of-total-vms-will-be-shut-down', { n: 1, total: 5 }),
    ])
  })

  it.each(partialCases)('waits for the drawer before the $name action', ({ name, targetedVm, skippedVm }) => {
    const actions = findActions([targetedVm, skippedVm])

    const decision = Promise.resolve()

    getOpenedDrawer().mockReturnValue(decision)

    expect(actions[name].onClick()).toBe(decision)
  })

  it.each(partialCases.filter(({ name }) => name !== 'resume'))(
    'runs the $name action on the other VMs in the background once confirmed',
    ({ name, targetedVm, skippedVm }) => {
      findActions([targetedVm, skippedVm])[name].onClick()

      overlayMock.confirmOpened()

      expect(runs[name]).toHaveBeenCalledExactlyOnceWith({ detached: true })
      expect(openModal).not.toHaveBeenCalled()
    }
  )

  it('resumes the other VMs once confirmed', () => {
    findActions([pausedVm, runningVm]).resume.onClick()

    overlayMock.confirmOpened()

    expect(runs.resume).toHaveBeenCalledExactlyOnceWith()
  })
})

describe('protected VMs', () => {
  const protectedHaltedVm = createVm({
    id: 'vm-protected-halted' as FrontXoVm['id'],
    power_state: VM_POWER_STATE.HALTED,
    blockedOperations: { start: 'Protected' } as FrontXoVm['blockedOperations'],
  })

  const protectedPausedVm = createVm({
    id: 'vm-protected-paused' as FrontXoVm['id'],
    power_state: VM_POWER_STATE.PAUSED,
    blockedOperations: { unpause: 'Protected' } as FrontXoVm['blockedOperations'],
  })

  it.each([
    { name: 'start', selection: [protectedHaltedVm, runningVm], reasonLabel: 'job:vm-start:blocked-operation' },
    { name: 'pause', selection: [protectedRunningVm, haltedVm], reasonLabel: 'job:vm-pause:blocked-operation' },
    { name: 'resume', selection: [protectedPausedVm, haltedVm], reasonLabel: 'job:vm-resume:blocked-operation' },
    { name: 'suspend', selection: [protectedRunningVm, haltedVm], reasonLabel: 'job:vm-suspend:blocked-operation' },
    { name: 'reboot', selection: [protectedRunningVm, haltedVm], reasonLabel: 'job:vm-reboot:blocked-operation' },
    {
      name: 'forceReboot',
      selection: [protectedRunningVm, haltedVm],
      reasonLabel: 'job:vm-force-reboot:blocked-operation',
    },
    { name: 'shutdown', selection: [protectedRunningVm, haltedVm], reasonLabel: 'job:vm-shutdown:blocked-operation' },
    {
      name: 'forceShutdown',
      selection: [protectedRunningVm, haltedVm],
      reasonLabel: 'job:vm-force-shutdown:blocked-operation',
    },
  ] as const)(
    'explains that the $name action is blocked when every VM able to reach the state is protected',
    ({ name, selection, reasonLabel }) => {
      setJobState(name, { canRun: false, errorMessage: 'No VMs' })

      expect(findActions([...selection])[name]).toMatchObject({ disabled: true, hint: t(reasonLabel) })
    }
  )
})

describe('guest tools', () => {
  const guestToolsActions = ['suspend', 'reboot', 'shutdown'] as const

  it('explains that guest tools are missing when no VM able to reach the state has them', () => {
    // The jobs are left without VMs, so they cannot run
    for (const name of guestToolsActions) {
      setJobState(name, { canRun: false, errorMessage: 'No VMs' })
    }

    const actions = findActions([runningVmWithoutGuestTools, haltedVm])

    for (const name of guestToolsActions) {
      expect(actions[name]).toMatchObject({ disabled: true, hint: t('vm-tools-missing') })
    }
  })

  it('explains why the job cannot run when some VMs have guest tools', () => {
    setJobState('reboot', { canRun: false, errorMessage: 'Reboot in progress…' })

    const { reboot } = findActions([runningVm, runningVmWithoutGuestTools])

    expect(reboot).toMatchObject({ disabled: true, hint: 'Reboot in progress…' })
  })

  it('explains why the job cannot run when no VM is able to reach the state', () => {
    setJobState('shutdown', { canRun: false, errorMessage: 'No VMs to shutdown' })

    const { shutdown } = findActions([haltedVm])

    expect(shutdown).toMatchObject({ disabled: true, hint: 'No VMs to shutdown' })
  })

  it('keeps the actions available while some VMs have guest tools', () => {
    const actions = findActions([runningVm, runningVmWithoutGuestTools])

    for (const name of guestToolsActions) {
      expect(actions[name]).toMatchObject({ disabled: false, hint: undefined })
    }
  })
})
