import { type EditVmPayload, useXoVmEditJob } from '@/modules/vm/jobs/xo-vm-edit.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const patch = mockedExport(fetchPatch)

beforeEach(() => {
  patch.mockResolvedValue(undefined)
})

const vm = createVm({ id: 'vm-42' as FrontXoVm['id'] })

const payload: EditVmPayload = {
  nameLabel: 'web-prod-01',
  nameDescription: 'Production web frontend',
  tags: ['production', 'web'],
}

function mountEditJob(targetVm: FrontXoVm | undefined, editPayload: EditVmPayload | undefined) {
  return mountComposable(() => useXoVmEditJob(targetVm, editPayload)).wrapper.vm
}

describe('run', () => {
  it('sends the changes to the VM in a single request', async () => {
    await mountEditJob(vm, payload).run()

    expect(patch.mock.calls).toEqual([['vms/vm-42', payload]])
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: patch,
    errorMessage: 'VM unreachable',
    run: () => mountEditJob(vm, payload).run(),
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run with changes', mountJob: () => mountEditJob(vm, payload) },
    { name: 'can run with only some changes', mountJob: () => mountEditJob(vm, { tags: ['production'] }) },
    { name: 'can run before the changes are confirmed', mountJob: () => mountEditJob(vm, undefined) },
  ])

  itCannotRun([
    {
      name: 'cannot run without a VM',
      mountJob: () => mountEditJob(undefined, payload),
      errorMessage: t('job:vm-edit:missing-vm'),
    },
    {
      name: 'cannot run with an empty name',
      mountJob: () => mountEditJob(vm, { ...payload, nameLabel: '' }),
      errorMessage: t('job:arg:name-required'),
    },
  ])

  it('cannot run while the VM is being edited', () => {
    patch.mockReturnValue(new Promise(() => {}))
    const job = mountEditJob(vm, payload)

    expectJobRunning(job, t('job:edit:in-progress'))
  })
})
