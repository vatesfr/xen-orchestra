import { useLocalBackupRepositoryDetailsForm } from '@/modules/backup-repository/form/details/use-local-backup-repository-details-form.ts'
import { buildLocalBackupRepositoryDetailsPayload } from '@/modules/backup-repository/utils/xo-backup-repository-details-payload.util.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { VALID_BACKUP_REPOSITORY_DETAILS } from '@/test/backup-repository-details.ts'
import { PROXY_ID } from '@/test/create-proxy.ts'
import { itBuildsPayload, itIsInvalid, itIsValid, itResets } from '@/test/form-cases.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { type MaybeRefOrGetter, nextTick, ref } from 'vue'

const PATH = VALID_BACKUP_REPOSITORY_DETAILS.file.path

function mountLocalForm(path = '', proxy?: MaybeRefOrGetter<FrontXoProxy['id'] | undefined>) {
  return mountFilledFormComposable(() => useLocalBackupRepositoryDetailsForm(proxy), { path })
}

describe('bindings', () => {
  it('gives no hint on the path when no proxy is selected', () => {
    expect(mountLocalForm().bindings.path.info).toBeUndefined()
  })

  it('hints that the path is absolute on the proxy host when a proxy is selected', () => {
    const result = mountLocalForm('', PROXY_ID)

    expect(result.bindings.path.info).toBe(result.t('path-must-be-absolute-on-proxy-host'))
  })

  it('follows the selected proxy', async () => {
    const proxy = ref<FrontXoProxy['id']>()
    const result = mountLocalForm('', proxy)

    proxy.value = PROXY_ID
    await nextTick()

    expect(result.bindings.path.info).toBe(result.t('path-must-be-absolute-on-proxy-host'))
  })
})

describe('validate', () => {
  itIsInvalid([
    {
      name: 'rejects an empty path and reports it on the field',
      mountForm: () => mountLocalForm(),
      errors: { path: requiredMessage() },
    },
  ])

  itIsValid([{ name: 'accepts a filled path', mountForm: () => mountLocalForm(PATH), withoutErrors: ['path'] }])
})

describe('buildPayload', () => {
  itBuildsPayload(() => mountLocalForm(PATH), buildLocalBackupRepositoryDetailsPayload)
})

describe('reset', () => {
  itResets('empties the path and clears its error', {
    mountForm: () => mountLocalForm(),
    edit: { path: PATH },
    formData: { path: '' },
    clearedErrors: ['path'],
  })
})
