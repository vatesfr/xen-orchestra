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

describe('validate', () => {
  it('rejects an empty name', async () => {
    const result = mountEditForm()
    result.formData.name = ''

    expect(await result.validate()).toBe(false)
  })

  it('accepts the unchanged proxy', async () => {
    expect(await mountEditForm().validate()).toBe(true)
  })
})

describe('payload', () => {
  it('is empty when nothing changed', () => {
    expect(mountEditForm().payload).toEqual({})
  })

  it('contains only the changed fields', () => {
    const result = mountEditForm()
    result.formData.name = 'proxy-site-c'
    result.formData.address = '10.0.3.20:443'

    expect(result.payload).toEqual({ name: 'proxy-site-c', address: '10.0.3.20:443' })
  })

  it('removes the address and the VM with null when their fields are emptied', () => {
    const result = mountEditForm()
    result.formData.address = ''
    result.formData.vmUuid = ''

    expect(result.payload).toEqual({ address: null, vmUuid: null })
  })

  it('sets a VM on a proxy which had none', () => {
    const result = mountEditForm(createProxy({ address: '10.0.1.20:443', vmUuid: undefined }))
    result.formData.vmUuid = VM_UUID

    expect(result.payload).toEqual({ vmUuid: VM_UUID })
  })
})
