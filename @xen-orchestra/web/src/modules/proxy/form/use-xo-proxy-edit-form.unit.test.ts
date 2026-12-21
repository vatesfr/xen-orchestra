import { useXoProxyEditForm } from '@/modules/proxy/form/use-xo-proxy-edit-form.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoVmCollection()

beforeEach(() => {
  vmCollectionMock.reset()
})

const VM_UUID = 'vm-1' as NonNullable<FrontXoProxy['vmUuid']>

const proxy = createProxy({ name: 'proxy-site-b', address: '10.0.1.20:443', vmUuid: VM_UUID })

function mountEditForm(source: FrontXoProxy = proxy) {
  return mountComposable(() => useXoProxyEditForm(source)).wrapper.vm
}

describe('formData', () => {
  it('starts from the proxy, with an empty string for a missing VM', () => {
    const result = mountEditForm(createProxy({ name: 'proxy-dr', vmUuid: undefined }))

    expect({ ...result.formData }).toEqual({ name: 'proxy-dr', vmUuid: '' })
  })
})

describe('validateAndBuildPayload', () => {
  it('gives no payload when the name is empty', async () => {
    const result = mountEditForm()
    result.formData.name = ''

    expect(await result.validateAndBuildPayload()).toBeUndefined()
  })

  it('gives an empty payload when nothing changed', async () => {
    expect(await mountEditForm().validateAndBuildPayload()).toEqual({})
  })

  it('contains only the changed fields', async () => {
    const result = mountEditForm()
    result.formData.name = 'proxy-site-c'

    expect(await result.validateAndBuildPayload()).toEqual({ name: 'proxy-site-c' })
  })

  it('removes the VM with null when no VM is selected and an address is set', async () => {
    const result = mountEditForm()
    result.formData.vmUuid = ''

    expect(await result.validateAndBuildPayload()).toEqual({ vmUuid: null })
  })

  it('gives no payload when no VM is selected and the proxy has no address', async () => {
    const result = mountEditForm(createProxy({ address: undefined, vmUuid: VM_UUID }))
    result.formData.vmUuid = ''

    expect(await result.validateAndBuildPayload()).toBeUndefined()
    expect(result.vmSelectBindings.error).toMatchObject({ content: t('vm-required') })
  })

  it('sets a VM on a proxy which had none', async () => {
    const result = mountEditForm(createProxy({ address: '10.0.1.20:443', vmUuid: undefined }))
    result.formData.vmUuid = VM_UUID

    expect(await result.validateAndBuildPayload()).toEqual({ vmUuid: VM_UUID })
  })
})
