import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { useNewVmRestrictions } from '@/modules/vm/composables/use-new-vm-restrictions.composable.ts'
import type { FrontXoVmTemplate } from '@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVmTemplate } from '@/test/create-vm-template.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const pool = createPool({ id: 'pool-1' as FrontXoPool['id'] })
const otherPool = createPool({ id: 'pool-2' as FrontXoPool['id'] })

const template = createVmTemplate({ id: 'template-1' as FrontXoVmTemplate['id'] })
const otherTemplate = createVmTemplate({ id: 'template-2' as FrontXoVmTemplate['id'] })

const iso = createVdi({ id: 'iso-1' as FrontXoVdi['id'] })
const otherIso = createVdi({ id: 'iso-2' as FrontXoVdi['id'] })

const host = createHost({ id: 'host-1' as FrontXoHost['id'] })
const otherHost = createHost({ id: 'host-2' as FrontXoHost['id'] })

function mountRestrictions() {
  return mountComposable(() => useNewVmRestrictions()).wrapper.vm
}

describe('for an admin', () => {
  it('restricts nothing', () => {
    const restrictions = mountRestrictions()

    expect(restrictions.isNewVmPoolRestricted(pool)).toBe(false)
    expect(restrictions.isNewVmTemplateRestricted(template)).toBe(false)
    expect(restrictions.isNewVmIsoRestricted(iso)).toBe(false)
    expect(restrictions.isNewVmAffinityHostRestricted(host)).toBe(false)
  })
})

describe('isNewVmPoolRestricted', () => {
  it('is true only for the pools the user cannot create a VM on', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${pool.id}` })])

    const restrictions = mountRestrictions()

    expect(restrictions.isNewVmPoolRestricted(pool)).toBe(false)
    expect(restrictions.isNewVmPoolRestricted(otherPool)).toBe(true)
  })
})

describe('isNewVmTemplateRestricted', () => {
  it('is true only for the templates the user cannot instantiate', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'vm-template', action: 'instantiate', selector: `id:${template.id}` }),
    ])

    const restrictions = mountRestrictions()

    expect(restrictions.isNewVmTemplateRestricted(template)).toBe(false)
    expect(restrictions.isNewVmTemplateRestricted(otherTemplate)).toBe(true)
  })
})

describe('isNewVmIsoRestricted', () => {
  it('is true only for the ISOs the user cannot boot a VM on', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'vdi', action: 'boot', selector: `id:${iso.id}` })])

    const restrictions = mountRestrictions()

    expect(restrictions.isNewVmIsoRestricted(iso)).toBe(false)
    expect(restrictions.isNewVmIsoRestricted(otherIso)).toBe(true)
  })
})

describe('isNewVmAffinityHostRestricted', () => {
  it('is true only for the hosts the user cannot run a VM on', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'host', action: 'allow-vm', selector: `id:${host.id}` })])

    const restrictions = mountRestrictions()

    expect(restrictions.isNewVmAffinityHostRestricted(host)).toBe(false)
    expect(restrictions.isNewVmAffinityHostRestricted(otherHost)).toBe(true)
  })
})
