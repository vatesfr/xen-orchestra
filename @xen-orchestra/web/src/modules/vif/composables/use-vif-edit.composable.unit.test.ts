import { useVifEdit } from '@/modules/vif/composables/use-vif-edit.composable.ts'
import { type EditVifPayload, useXoVifEditJob } from '@/modules/vif/jobs/xo-vif-edit.job.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createVif } from '@/test/create-vif.ts'
import { itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { type MaybeRefOrGetter, type Ref, toValue } from 'vue'

const editJob = createJobStub(useXoVifEditJob)

mockOverlay()

mockXoCollections('network')

mockXoVmDeviceCollections('vif')

const VIF = createVif()

const PAYLOAD: EditVifPayload = { networkId: VIF.$network, other_config: { 'ethtool-tx': 'false' } }

beforeEach(() => {
  editJob.reset()
  overlayMock.reset()
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  vmDeviceCollectionsMock.vifs.value = [VIF]

  silenceConsoleError()
})

function mountVifEdit(vif: FrontXoVif = VIF) {
  return mountComposable(() => useVifEdit(vif)).wrapper.vm
}

function findJobArgs() {
  const [vif, payload] = editJob.use.mock.calls[0] as [MaybeRefOrGetter<FrontXoVif>, Ref<EditVifPayload | undefined>]

  return { target: toValue(vif), payload: payload.value }
}

itRunsJobFromDrawer({
  subject: 'VIF',
  createTarget: () => VIF,
  mount: mountVifEdit,
  run: editJob.run,
  findJobArgs,
  payload: PAYLOAD,
  errorMessage: 'VIF unreachable',
})

it('closes the drawer when the job fails after the VIF was recreated', async () => {
  editJob.run.mockImplementation(async () => {
    vmDeviceCollectionsMock.vifs.value = []
    throw new Error('Update failed')
  })
  mountVifEdit()

  const { events } = overlayMock.getOverlay<{ events: { onConfirm: (payload: EditVifPayload) => Promise<unknown> } }>()

  expect(await events.onConfirm(PAYLOAD)).toBeUndefined()
})
