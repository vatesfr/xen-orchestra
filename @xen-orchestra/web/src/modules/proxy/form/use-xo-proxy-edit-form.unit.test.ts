import { useXoProxyEditForm } from '@/modules/proxy/form/use-xo-proxy-edit-form.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createProxy } from '@/test/create-proxy.ts'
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
  it('starts from the proxy, with empty strings for a missing address or VM', () => {
    const result = mountEditForm(createProxy({ name: 'proxy-dr', address: undefined, vmUuid: VM_UUID }))

    expect({ ...result.formData }).toEqual({ name: 'proxy-dr', address: '', vmUuid: VM_UUID })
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
    result.formData.address = '10.0.3.20:443'

    expect(await result.validateAndBuildPayload()).toEqual({ name: 'proxy-site-c', address: '10.0.3.20:443' })
  })

  it('removes the address with null when its field is emptied and a VM is selected', async () => {
    const result = mountEditForm()
    result.formData.address = ''

    expect(await result.validateAndBuildPayload()).toEqual({ address: null })
  })

  it('removes the VM with null when no VM is selected and an address is set', async () => {
    const result = mountEditForm()
    result.formData.vmUuid = ''

    expect(await result.validateAndBuildPayload()).toEqual({ vmUuid: null })
  })

  it('gives no payload when both the address and the VM are emptied', async () => {
    const result = mountEditForm()
    result.formData.address = ''
    result.formData.vmUuid = ''

    expect(await result.validateAndBuildPayload()).toBeUndefined()
  })

  it('sets a VM on a proxy which had none', async () => {
    const result = mountEditForm(createProxy({ address: '10.0.1.20:443', vmUuid: undefined }))
    result.formData.vmUuid = VM_UUID

    expect(await result.validateAndBuildPayload()).toEqual({ vmUuid: VM_UUID })
  })
})
