import { useXoVmEditTagsJob } from '@/modules/vm/jobs/xo-vm-edit-tags.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchDelete, fetchPut } from '@/shared/utils/fetch.util.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itReportsRunning } from '@/test/job-cases.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { TagSelectChanges } from '@core/components/tag-select/VtsTagSelect.vue'

const put = mockedExport(fetchPut)
const remove = mockedExport(fetchDelete)

beforeEach(() => {
  put.mockResolvedValue(undefined)
  remove.mockResolvedValue(undefined)
})

const vm = createVm({ id: 'vm-42' as FrontXoVm['id'], tags: ['production', 'web'] })

const failure = new Error('VM unreachable')

function mountEditTagsJob(targetVm: FrontXoVm, changes: TagSelectChanges | undefined) {
  return mountComposable(() => useXoVmEditTagsJob(targetVm, changes)).wrapper.vm
}

describe('run', () => {
  it('adds the added tags and removes the removed ones', async () => {
    await mountEditTagsJob(vm, { added: ['db', 'analytics'], removed: ['web'] }).run()

    expect(put.mock.calls).toEqual([['vms/vm-42/tags/db'], ['vms/vm-42/tags/analytics']])
    expect(remove.mock.calls).toEqual([['vms/vm-42/tags/web']])
  })

  it('encodes the tags in the URL', async () => {
    await mountEditTagsJob(vm, { added: ['xo:no-bak=Not/needed?'], removed: ['a b'] }).run()

    expect(put).toHaveBeenCalledWith('vms/vm-42/tags/xo%3Ano-bak%3DNot%2Fneeded%3F')
    expect(remove).toHaveBeenCalledWith('vms/vm-42/tags/a%20b')
  })

  it('still applies the other changes when one of them fails', async () => {
    silenceConsoleError()
    put.mockImplementation(path => (path === 'vms/vm-42/tags/db' ? Promise.reject(failure) : Promise.resolve()))

    await mountEditTagsJob(vm, { added: ['db', 'analytics'], removed: ['web'] }).run()

    expect(put.mock.calls).toEqual([['vms/vm-42/tags/db'], ['vms/vm-42/tags/analytics']])
    expect(remove.mock.calls).toEqual([['vms/vm-42/tags/web']])
  })

  it('does not reject when a change fails, and logs the failure instead', async () => {
    const consoleError = silenceConsoleError()
    remove.mockRejectedValue(failure)

    const results = await mountEditTagsJob(vm, { added: [], removed: ['web'] }).run()

    expect(results).toEqual([{ status: 'rejected', reason: failure }])
    expect(consoleError).toHaveBeenCalledWith(failure)
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run with tag changes', mountJob: () => mountEditTagsJob(vm, { added: ['db'], removed: ['web'] }) },
    {
      name: 'can remove a whitespace-only tag set from elsewhere',
      mountJob: () => mountEditTagsJob(vm, { added: [], removed: ['   '] }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without changes',
      mountJob: () => mountEditTagsJob(vm, undefined),
      errorMessage: t('job:arg:missing-payload'),
    },
    {
      name: 'cannot run with an empty tag',
      mountJob: () => mountEditTagsJob(vm, { added: ['db', ''], removed: [] }),
      errorMessage: t('job:vm-edit-tags:missing-tag'),
    },
  ])

  itReportsRunning([
    {
      name: 'cannot run while the tags are being edited',
      request: put,
      mountJob: () => mountEditTagsJob(vm, { added: ['db'], removed: [] }),
      errorMessage: t('job:edit:in-progress'),
    },
  ])
})
