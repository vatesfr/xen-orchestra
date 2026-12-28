import type { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import type { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import VmsBulkActions from '@/modules/vm/components/list/VmsBulkActions.vue'
import type { useVmBulkPowerStateActions } from '@/modules/vm/composables/use-vm-bulk-power-state-actions.composable.ts'
import type { useVmDelete } from '@/modules/vm/composables/use-vm-delete.composable.ts'
import { useVmEdit } from '@/modules/vm/composables/use-vm-edit.composable.ts'
import { useXoVmSnapshotJob } from '@/modules/vm/jobs/xo-vm-snapshot.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createActionItem } from '@/test/create-action-item.ts'
import { createJobResult, createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockModule, mockedExport } from '@/test/spy-on-module.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsTableBulkActions, { type TableBulkAction } from '@core/components/table/VtsTableBulkActions.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { type MaybeRefOrGetter, ref, toValue } from 'vue'

mockXoCollections('pool', 'host')
mockOverlay()
mockModule(import('@/modules/vdf/remote-resources/use-vdf-info.ts'), () => ({
  useVdfInfo: (() => ({
    quarantineMode: ref('dedicated'),
    info: ref({ techPreview: true }),
    isVdfInfoReady: ref(true),
    hasVdfInfoError: ref(false),
  })) as unknown as typeof useVdfInfo,
}))
mockModule(import('@/modules/vdf/remote-resources/use-vdf-published-policy.ts'), () => ({
  useVdfPublishedPolicy: (() => ({
    publishedPolicy: ref({ canEdit: true }),
    publishedPolicyError: ref(),
  })) as unknown as typeof useVdfPublishedPolicy,
}))

const useSnapshotJob = mockedExport(useXoVmSnapshotJob)

const vmEdit = createJobStub(useVmEdit, result => toJobComposableResult(result, 'editVm', 'isEditingVm'))

const snapshot = vi.fn()
const deleteVms = vi.fn()
const useDelete = vi.fn()
const powerStateActions = [] as ActionItem[]

// The jobs and composables call the REST API and open SSE subscriptions
mockModule(import('@/modules/vm/composables/use-vm-bulk-power-state-actions.composable.ts'), () => ({
  useVmBulkPowerStateActions: (() => ({
    powerStateActions: ref(powerStateActions),
  })) as unknown as typeof useVmBulkPowerStateActions,
}))

mockModule(import('@/modules/vm/composables/use-vm-delete.composable.ts'), () => ({
  useVmDelete: ((vms: unknown) =>
    toJobComposableResult(useDelete(vms), 'deleteVms', 'isDeletingVms')) as unknown as typeof useVmDelete,
}))

beforeEach(() => {
  xoCollectionsMock.reset()
  overlayMock.reset()
  snapshot.mockReset()
  vmEdit.reset()
  deleteVms.mockReset()
  useSnapshotJob.mockReturnValue(createJobResult(snapshot))
  useDelete.mockReset().mockReturnValue(createJobResult(deleteVms))
  powerStateActions.splice(0, Infinity, createActionItem({ label: 'Start' }), createActionItem({ label: 'Pause' }))
})

const firstVm = createVm({ id: 'vm-1' as FrontXoVm['id'] })
const secondVm = createVm({ id: 'vm-2' as FrontXoVm['id'] })

function mountBulkActions(vms: FrontXoVm[] = [firstVm]) {
  return mount(VmsBulkActions, {
    props: { vms },
    global: createGlobalTestConfig(),
  })
}

function findActions(wrapper: ReturnType<typeof mountBulkActions>) {
  const [changeState, editAction, snapshotAction, deleteAction] = wrapper
    .getComponent(VtsTableBulkActions)
    .props('actions') as [TableBulkAction, TableBulkAction, TableBulkAction, TableBulkAction]

  return { changeState, editAction, snapshotAction, deleteAction }
}

function getEditedVm() {
  return toValue(vmEdit.use.mock.calls[0][0] as MaybeRefOrGetter<FrontXoVm | undefined>)
}

function getJobVmIds(useJob: typeof useSnapshotJob) {
  return toValue(useJob.mock.calls[0][0] as MaybeRefOrGetter<FrontXoVm[]>).map(vm => vm.id)
}

it('pins the change state menu and delete, so they collapse last', () => {
  const { changeState, snapshotAction, deleteAction } = findActions(mountBulkActions())

  expect([changeState.pinned, snapshotAction.pinned, deleteAction.pinned]).toEqual([true, undefined, true])
})

describe('without selection', () => {
  it('disables the change state menu and explains why', () => {
    const { changeState } = findActions(mountBulkActions([]))

    expect(changeState).toMatchObject({ disabled: true, hint: t('no-vm-selected') })
  })

  it('explains why snapshot and delete cannot run', () => {
    useSnapshotJob.mockReturnValue(createJobResult(snapshot, { canRun: false, errorMessage: 'No VMs to snapshot' }))
    useDelete.mockReturnValue(createJobResult(deleteVms, { canRun: false, errorMessage: 'No VMs to delete' }))

    const { snapshotAction, deleteAction } = findActions(mountBulkActions([]))

    expect(snapshotAction).toMatchObject({ disabled: true, hint: t('no-vm-selected') })
    expect(deleteAction).toMatchObject({ disabled: true, hint: t('no-vm-selected') })
  })
})

describe('with a selection', () => {
  it('lists the power state actions in the change state menu', () => {
    const { changeState } = findActions(mountBulkActions())

    expect(changeState).toMatchObject({ disabled: false, hint: undefined, children: powerStateActions })
  })

  it('snapshots and deletes the whole selection', () => {
    mountBulkActions([firstVm, secondVm])

    expect(getJobVmIds(useSnapshotJob)).toEqual([firstVm.id, secondVm.id])
    expect(getJobVmIds(useDelete)).toEqual([firstVm.id, secondVm.id])
  })

  it('runs snapshot and delete in one click', () => {
    const { snapshotAction, deleteAction } = findActions(mountBulkActions())

    snapshotAction.onClick?.()
    deleteAction.onClick?.()

    expect(snapshot).toHaveBeenCalledOnce()
    expect(deleteVms).toHaveBeenCalledOnce()
  })

  it('reflects the state of the snapshot and delete jobs', () => {
    useSnapshotJob.mockReturnValue(
      createJobResult(snapshot, { canRun: false, isRunning: true, errorMessage: 'Snapshot in progress…' })
    )
    useDelete.mockReturnValue(createJobResult(deleteVms, { canRun: false, errorMessage: 'VM deletion is blocked' }))

    const { snapshotAction, deleteAction } = findActions(mountBulkActions())

    expect(snapshotAction).toMatchObject({ busy: true, disabled: true, hint: 'Snapshot in progress…' })
    expect(deleteAction).toMatchObject({ disabled: true, hint: 'VM deletion is blocked', accent: 'danger' })
  })

  it('restricts snapshot and delete when their jobs are restricted', () => {
    useSnapshotJob.mockReturnValue(createJobResult(snapshot, { canRun: false, isRestricted: true }))
    useDelete.mockReturnValue(createJobResult(deleteVms, { canRun: false, isRestricted: true }))

    const { snapshotAction, deleteAction } = findActions(mountBulkActions())

    expect(snapshotAction.restricted).toBe(true)
    expect(deleteAction.restricted).toBe(true)
  })
})

describe('edit', () => {
  it('offers to edit right after the change state menu', () => {
    const { editAction } = findActions(mountBulkActions())

    expect(editAction).toMatchObject({ label: t('action:edit'), icon: 'action:edit' })
  })

  it('explains why a VM cannot be edited without selection', () => {
    vmEdit.setState({ canRun: false, errorMessage: 'No VM to edit' })

    const { editAction } = findActions(mountBulkActions([]))

    expect(getEditedVm()).toBeUndefined()
    expect(editAction).toMatchObject({ disabled: true, hint: t('no-vm-selected') })
  })

  it('edits the selected VM when only one is selected', () => {
    const { editAction } = findActions(mountBulkActions([firstVm]))

    editAction.onClick?.()

    expect(getEditedVm()).toEqual(firstVm)
    expect(editAction).toMatchObject({ disabled: false, hint: undefined })
    expect(vmEdit.run).toHaveBeenCalledOnce()
  })

  it('asks to select only one VM when several are selected', () => {
    vmEdit.setState({ canRun: false, errorMessage: 'No VM to edit' })

    const { editAction } = findActions(mountBulkActions([firstVm, secondVm]))

    expect(getEditedVm()).toBeUndefined()
    expect(editAction).toMatchObject({ disabled: true, hint: t('select-only-one-vm') })
  })

  it('restricts edit when the edition of the selected VM is restricted', () => {
    vmEdit.setState({ isRestricted: true })

    expect(findActions(mountBulkActions()).editAction.restricted).toBe(true)
  })

  it('reflects the state of the edit job', () => {
    vmEdit.setState({ canRun: false, isRunning: true, errorMessage: 'Edit in progress' })

    const { editAction } = findActions(mountBulkActions())

    expect(editAction).toMatchObject({ busy: true, disabled: true, hint: 'Edit in progress' })
  })
})

it('confirms one mixed-pool quarantine and leaves already quarantined VMs alone', async () => {
  const managed = { otherConfig: { 'vdf:policy': '{}' } }
  xoCollectionsMock.pools.value = [createPool(managed), createPool({ ...managed, id: OTHER_POOL_ID })]
  const third = createVm({ id: 'vm-3' as FrontXoVm['id'], tags: ['vdf:quarantine'] })
  mockedExport(fetchPost).mockResolvedValue({ changed: true })
  const wrapper = mountBulkActions([firstVm, { ...secondVm, $pool: OTHER_POOL_ID }, third])
  const actions = wrapper.getComponent(VtsTableBulkActions).props('actions') ?? []
  expect(actions.some(action => action.label === t('firewall:vm:release-action'))).toBe(true)
  const modal = overlayMock.getOverlay()
  modal.open.mockResolvedValue({ event: 'onConfirm' })
  actions.find(action => action.label === t('firewall:vm:quarantine-action'))?.onClick?.()
  await flushPromises()
  expect(modal.open).toHaveBeenCalledOnce()
  expect(modal.open.mock.calls[0][0].props.targets).toHaveLength(2)
  expect(mockedExport(fetchPost).mock.calls).toEqual([
    ['plugins/vdf/pools/pool-789/actions/set_quarantine', { vm: 'vm-1', quarantined: true }],
    ['plugins/vdf/pools/pool-2/actions/set_quarantine', { vm: 'vm-2', quarantined: true }],
  ])
})
