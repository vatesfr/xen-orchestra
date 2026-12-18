import PoolNewVmButton from '@/modules/pool/components/actions/new-vm/PoolNewVmButton.vue'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { IK_IN_MENU } from '@core/utils/injection-keys.util.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('pool')

const POOL = createPool()

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [POOL]
})

function mountButton({ isInMenu = false } = {}) {
  return mount(PoolNewVmButton, {
    props: { poolId: POOL.id },
    global: createGlobalTestConfig({ provide: { [IK_IN_MENU as symbol]: isInMenu } }),
  })
}

describe('outside of a menu', () => {
  it('links to the creation of a VM on the pool', () => {
    const wrapper = mountButton()

    expect(wrapper.text()).toBe(t('new-vm'))
    expect(wrapper.get('a').attributes('href')).toBe(`/vm/new?poolid=${POOL.id}`)
    expect(wrapper.attributes('aria-disabled')).toBeUndefined()
  })

  it('is restricted, without link, for a user without the privilege to create a VM on the pool', async () => {
    currentUserMock.setAdmin(false)

    const wrapper = mountButton()

    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.attributes('aria-disabled')).toBe('true')
    expect(await findTooltipContent(wrapper.element)).toBe(t('permission-required'))
  })

  it('is restricted for a user allowed to create a VM on another pool only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${OTHER_POOL_ID}` }),
    ]

    const wrapper = mountButton()

    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('is restricted for a user allowed to create a VM on pools of another name only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: 'name_label:Prod' }),
    ]

    const wrapper = mountButton()

    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('is restricted for a pool missing from the collection, for a user without any privilege to create a VM', () => {
    currentUserMock.setAdmin(false)
    xoCollectionsMock.pools.value = []

    const wrapper = mountButton()

    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('links to the creation for a user with the privilege to create a VM on the pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${POOL.id}` }),
    ]

    const wrapper = mountButton()

    expect(wrapper.find('a').exists()).toBe(true)
    expect(wrapper.attributes('aria-disabled')).toBeUndefined()
  })
})

describe('in a menu', () => {
  it('is a menu item to create a VM', () => {
    const menuItem = mountButton({ isInMenu: true }).getComponent(MenuItem)

    expect(menuItem.text()).toBe(t('new-vm'))
    expect(menuItem.props('restricted')).toBe(false)
  })

  it('is restricted for a user without the privilege to create a VM on the pool', () => {
    currentUserMock.setAdmin(false)

    const menuItem = mountButton({ isInMenu: true }).getComponent(MenuItem)

    expect(menuItem.props('restricted')).toBe(true)
  })
})
